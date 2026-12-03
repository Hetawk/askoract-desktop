const MIN_SPEECH_RMS: f32 = 0.011;
const MAX_SPEECH_RMS: f32 = 0.038;
const MIN_SPEECH_PEAK: f32 = 0.022;
const MIN_NOISE_FLOOR: f32 = 0.0015;
const MAX_NOISE_FLOOR: f32 = 0.015;
/// Speech must stay above threshold for this many consecutive ~100 ms frames
/// before it counts. Clicks, keyboard taps and door thumps are shorter.
const MIN_ONSET_FRAMES: usize = 3;
/// Upper bound for the threshold learned from false triggers, so real speech
/// can always cross it.
const MAX_LEARNED_THRESHOLD: f32 = 0.024;
/// Per-frame decay of the learned threshold (~0.7 after 10 s of 100 ms frames).
const LEARNED_DECAY: f32 = 0.9965;

pub fn frame_rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum_sq: f64 = samples
        .iter()
        .map(|sample| {
            let v = f64::from(*sample);
            v * v
        })
        .sum();
    (sum_sq / samples.len() as f64).sqrt() as f32
}

pub fn frame_peak(samples: &[f32]) -> f32 {
    samples
        .iter()
        .fold(0.0_f32, |peak, sample| peak.max(sample.abs()))
}

/// Map linear RMS energy into a 0..=100 perceptual meter scale so quiet room
/// ambience stays near 0..6 and conversational speech lands in 25..90.
pub fn rms_to_meter_level(rms: f32) -> u8 {
    if !rms.is_finite() || rms <= 0.0012 {
        return 0;
    }
    let db = 20.0 * rms.log10();
    let normalized = ((db + 56.0) / 44.0).clamp(0.0, 1.0);
    (normalized * 100.0).round() as u8
}

#[derive(Debug, Clone)]
pub struct VadGate {
    noise_floor: f32,
    /// Extra threshold learned from decodes that produced no real speech.
    learned_threshold: f32,
    hangover_frames: usize,
    remaining_hangover: usize,
    consecutive_voiced: usize,
    last_voiced: bool,
}

impl VadGate {
    pub fn new(hangover_frames: usize) -> Self {
        Self {
            noise_floor: 0.0025,
            learned_threshold: 0.0,
            hangover_frames,
            remaining_hangover: 0,
            consecutive_voiced: 0,
            last_voiced: false,
        }
    }

    pub fn speech_threshold(&self) -> f32 {
        (self.noise_floor * 3.2)
            .clamp(MIN_SPEECH_RMS, MAX_SPEECH_RMS)
            .max(self.learned_threshold)
    }

    #[allow(dead_code)]
    pub fn noise_floor(&self) -> f32 {
        self.noise_floor
    }

    /// Whether the most recent frame was itself above threshold (not just
    /// carried by hangover). Used to count real voiced frames per segment.
    pub fn last_frame_voiced(&self) -> bool {
        self.last_voiced
    }

    /// A decode of a gated segment produced nothing real (silence phantom such
    /// as "Thank you."). Raise the bar slightly toward that segment's loudness
    /// so the same ambient noise stops re-triggering Whisper. The boost is
    /// capped and decays on its own, so normal speech always gets through.
    pub fn note_false_trigger(&mut self, segment_rms: f32) {
        if !segment_rms.is_finite() || segment_rms <= 0.0 {
            return;
        }
        let target = (segment_rms * 1.25).clamp(MIN_SPEECH_RMS, MAX_LEARNED_THRESHOLD);
        self.learned_threshold = self.learned_threshold.max(target);
    }

    /// Inspect one short frame (typically ~100ms) and return whether speech is
    /// considered active (including trailing hangover frames). Speech only
    /// becomes active after [`MIN_ONSET_FRAMES`] consecutive voiced frames.
    pub fn observe(&mut self, samples: &[f32]) -> (bool, f32, u8) {
        let rms = frame_rms(samples);
        let peak = frame_peak(samples);
        let level = rms_to_meter_level(rms);
        let threshold = self.speech_threshold();

        self.learned_threshold *= LEARNED_DECAY;
        if self.learned_threshold < MIN_SPEECH_RMS {
            self.learned_threshold = 0.0;
        }

        let voiced = rms >= threshold && peak >= MIN_SPEECH_PEAK;
        self.last_voiced = voiced;

        if voiced {
            self.consecutive_voiced += 1;
            let continuing = self.remaining_hangover > 0;
            if continuing || self.consecutive_voiced >= MIN_ONSET_FRAMES {
                self.remaining_hangover = self.hangover_frames;
                return (true, rms, level);
            }
            // Still confirming onset: not speech yet.
            return (false, rms, level);
        }

        self.consecutive_voiced = 0;

        if self.remaining_hangover > 0 {
            self.remaining_hangover -= 1;
            return (true, rms, level);
        }

        // Adapt noise floor only while clearly in quiet non-speech.
        if rms < threshold * 0.85 {
            let clamped = rms.clamp(MIN_NOISE_FLOOR, MAX_NOISE_FLOOR);
            self.noise_floor = (self.noise_floor * 0.92 + clamped * 0.08)
                .clamp(MIN_NOISE_FLOOR, MAX_NOISE_FLOOR);
        }

        (false, rms, level)
    }

    pub fn reset_hangover(&mut self) {
        self.remaining_hangover = 0;
        self.consecutive_voiced = 0;
    }
}

/// Minimum number of genuinely voiced ~100 ms frames a wake segment needs
/// before Whisper is asked to decode it ("Hey Acuract" is ~1 s).
pub const WAKE_MIN_VOICED_FRAMES: usize = 4;

/// Gate for idle wake decoding: tiny noise bursts never reach Whisper.
pub fn wake_segment_worth_decoding(voiced_frames: usize, segment_samples: usize, min_samples: usize) -> bool {
    voiced_frames >= WAKE_MIN_VOICED_FRAMES && segment_samples >= min_samples
}

const KNOWN_HALLUCINATIONS: &[&str] = &[
    "you",
    "thank you",
    "thank you very much",
    "thank you so much",
    "thank you thank you",
    "thanks",
    "i m sorry",
    "see you in the next video",
    "we ll be right back",
    "so",
    "the end",
    "thanks for watching",
    "thank you for watching",
    "thank you for listening",
    "see you next time",
    "see you soon",
    "see you later",
    "bye",
    "bye bye",
    "byebye",
    "goodbye",
    "good bye",
    "subscribe",
    "please subscribe",
    "like and subscribe",
    "music",
    "music playing",
    "silence",
    "inaudible",
    "blank audio",
    "gunshot",
    "applause",
    "laughter",
    "subtitles by",
    "captions by",
    "amara org",
    "uh",
    "um",
    "ah",
    "hmm",
    "oh",
    "mm",
    "mhm",
    "mbc",
];

const PAREN_TAG_KEYWORDS: &[&str] = &[
    "music",
    "music playing",
    "applause",
    "laughter",
    "laughing",
    "silence",
    "blank_audio",
    "blank audio",
    "gunshot",
    "inaudible",
    "sigh",
    "cough",
    "panting",
    "groan",
    "footsteps",
    "bell",
    "buzz",
    "static",
    "wind",
    "noise",
    "foreign",
    "speaking foreign language",
];

fn strip_delimited_noise_markers(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let chars: Vec<char> = raw.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        if ch == '[' {
            if let Some(rel_end) = chars[i + 1..].iter().position(|c| *c == ']') {
                i += rel_end + 2;
                out.push(' ');
                continue;
            }
        }
        if ch == '(' {
            if let Some(rel_end) = chars[i + 1..].iter().position(|c| *c == ')') {
                let inner: String = chars[i + 1..i + 1 + rel_end].iter().collect();
                let normalized = inner.trim().to_ascii_lowercase();
                if PAREN_TAG_KEYWORDS.iter().any(|kw| normalized == *kw) {
                    i += rel_end + 2;
                    out.push(' ');
                    continue;
                }
            }
        }
        if ch == '*' {
            if let Some(rel_end) = chars[i + 1..].iter().position(|c| *c == '*') {
                let inner: String = chars[i + 1..i + 1 + rel_end].iter().collect();
                let normalized = inner.trim().to_ascii_lowercase();
                if PAREN_TAG_KEYWORDS.iter().any(|kw| normalized == *kw) {
                    i += rel_end + 2;
                    out.push(' ');
                    continue;
                }
            }
        }
        if ch == '♪' || ch == '♫' {
            i += 1;
            out.push(' ');
            continue;
        }
        out.push(ch);
        i += 1;
    }
    out
}

fn normalize_alnum_words(text: &str) -> Vec<String> {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|part| !part.is_empty())
        .map(str::to_owned)
        .collect()
}

fn is_repetitive_hallucination(words: &[String]) -> bool {
    if words.len() >= 3 && words.iter().all(|w| w == &words[0]) {
        return true;
    }
    if words.len() >= 4 && words.len() % 2 == 0 {
        let pair = (&words[0], &words[1]);
        if words
            .chunks_exact(2)
            .all(|chunk| &chunk[0] == pair.0 && &chunk[1] == pair.1)
            && KNOWN_HALLUCINATIONS.contains(&format!("{} {}", pair.0, pair.1).as_str())
        {
            return true;
        }
    }
    false
}

/// Strip Whisper bracket/sound markers and reject known silence hallucinations.
pub fn clean_whisper_text(raw: &str) -> Option<String> {
    let stripped = strip_delimited_noise_markers(raw);
    let collapsed = stripped.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed
        .trim_matches(|c: char| matches!(c, ',' | '-' | '–' | '—' | ':' | ';') || c.is_whitespace())
        .trim();

    if trimmed.is_empty() {
        return None;
    }

    let words = normalize_alnum_words(trimmed);
    if words.is_empty() {
        return None;
    }

    let normalized = words.join(" ");
    if KNOWN_HALLUCINATIONS.contains(&normalized.as_str()) {
        return None;
    }
    if is_repetitive_hallucination(&words) {
        return None;
    }
    if normalized.starts_with("subtitles by ")
        || normalized.starts_with("captions by ")
        || normalized.contains("amara org")
    {
        return None;
    }

    Some(trimmed.to_owned())
}

#[derive(Debug, Clone)]
struct WordSpan {
    norm: String,
    end_byte: usize,
}

fn extract_word_spans(text: &str) -> Vec<WordSpan> {
    let mut spans = Vec::new();
    let mut current = String::new();
    for (byte_idx, ch) in text.char_indices() {
        if ch.is_alphanumeric() {
            for lower in ch.to_lowercase() {
                current.push(lower);
            }
        } else if !current.is_empty() {
            spans.push(WordSpan {
                norm: std::mem::take(&mut current),
                end_byte: byte_idx,
            });
        }
    }
    if !current.is_empty() {
        spans.push(WordSpan {
            norm: current,
            end_byte: text.len(),
        });
    }
    spans
}

fn levenshtein(a: &str, b: &str) -> usize {
    let a_chars: Vec<char> = a.chars().collect();
    let b_chars: Vec<char> = b.chars().collect();
    if a_chars.is_empty() {
        return b_chars.len();
    }
    if b_chars.is_empty() {
        return a_chars.len();
    }
    let mut prev: Vec<usize> = (0..=b_chars.len()).collect();
    let mut curr = vec![0; b_chars.len() + 1];
    for (i, &ac) in a_chars.iter().enumerate() {
        curr[0] = i + 1;
        for (j, &bc) in b_chars.iter().enumerate() {
            let cost = usize::from(ac != bc);
            curr[j + 1] = (prev[j + 1] + 1)
                .min(curr[j] + 1)
                .min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[b_chars.len()]
}

const GREETING_TOKENS: &[&str] = &[
    "hey", "hi", "ok", "okay", "a", "eh", "hay", "ey", "ay", "he", "hei", "hello",
];

/// Default hands-free wake phrase (agent name Acuract; product brand AskOrAct).
pub const DEFAULT_WAKE_PHRASE: &str = "Hey Acuract";

const WAKE_TARGET_VARIANTS: &[&str] = &[
    "acuract",
    "accuract",
    "accurate",
    "acurakt",
    "akuract",
    "akurakt",
    "acureact",
    "occuract",
    "acorrect",
    "accureact",
    "acuracked",
    "acuracts",
    "akuracked",
    "ahcureact",
    "uhcureact",
    "acurect",
    "accurakt",
];

/// Greetings Whisper-tiny reliably produces for "Hey". These need a strong
/// target match before they count (a bare "he"/"a" is common in conversation).
const WEAK_GREETING_TOKENS: &[&str] = &["he", "a", "eh", "ey", "ay"];

/// Consonant skeleton of "acuract" (vowels dropped, voiced/unvoiced and
/// c/k/x sounds folded together, repeats collapsed): Ah-KYUR-akt / uh-cure-act.
const WAKE_TARGET_SKELETON: &str = "krkt";

/// Skeletons of sound-alikes that sit a step off the exact target.
/// "accurate" → `krt`; "a cure act" / "occur act" share `krkt` via Exact.
const WAKE_ALIAS_SKELETONS: &[&str] = &["krt", "krkts", "krktk"];

/// Reduce text to a rough consonant skeleton so that "a cure act",
/// "accurate", and "occur act" can be compared by sound rather than
/// by spelling. Not a general phonetic algorithm: tuned for the wake word.
fn phonetic_skeleton(text: &str) -> String {
    let mut s: String = text
        .chars()
        .filter(|c| c.is_ascii_alphabetic())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    for (from, to) in [("ck", "k"), ("ph", "f"), ("qu", "k"), ("x", "ks")] {
        s = s.replace(from, to);
    }
    let mut out = String::with_capacity(s.len());
    let mut last: Option<char> = None;
    for ch in s.chars() {
        let mapped = match ch {
            'a' | 'e' | 'i' | 'o' | 'u' | 'y' | 'w' | 'h' => {
                last = None;
                continue;
            }
            'c' | 'q' | 'g' => 'k',
            'd' => 't',
            'b' => 'p',
            'z' => 's',
            'v' => 'f',
            other => other,
        };
        if last != Some(mapped) {
            out.push(mapped);
            last = Some(mapped);
        }
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum WakeMatch {
    /// Known spelling variant, or identical consonant skeleton.
    Exact,
    /// Known sound-alike skeleton (e.g. "accurate" → `krt`).
    Alias,
    /// Within a small edit distance; only trusted after a strong greeting.
    Near,
}

/// Score how well `joined` (one to four concatenated words) sounds like
/// "acuract". `None` means "not the wake word".
fn score_wake_target(joined: &str) -> Option<WakeMatch> {
    if joined.len() < 6 || joined.len() > 16 {
        return None;
    }
    if joined == "acuract" || WAKE_TARGET_VARIANTS.contains(&joined) {
        return Some(WakeMatch::Exact);
    }
    let skeleton = phonetic_skeleton(joined);
    if skeleton == WAKE_TARGET_SKELETON {
        return Some(WakeMatch::Exact);
    }
    if WAKE_ALIAS_SKELETONS.contains(&skeleton.as_str()) {
        return Some(WakeMatch::Alias);
    }
    if joined.len() <= 12 && levenshtein(joined, "acuract") <= 2 {
        // "askoract" (old product wake) is edit-distance 3 from "acuract" and
        // must stay off; spelling Near covers close agent-name misspellings only.
        return Some(WakeMatch::Near);
    }
    // Do not fuzzy-match skeletons within edit distance 1: "askoract" → `skrkt`
    // is one deletion from `krkt` and would false-wake on the old phrase.
    None
}

fn clean_trailing_after_wake(raw_after: &str) -> String {
    let trimmed = raw_after
        .trim_start_matches(|c: char| {
            matches!(c, ',' | '.' | '!' | '?' | ':' | ';' | '-' | '–' | '—') || c.is_whitespace()
        })
        .trim();
    clean_whisper_text(trimmed).unwrap_or_default()
}

/// Detect `"Hey Acuract"` (or a custom wake phrase) in Whisper output,
/// tolerating common tiny-model splits/misspellings, and return any trailing
/// utterance spoken in the same segment.
pub fn match_wake_phrase(raw: &str, custom_phrase: Option<&str>) -> Option<String> {
    let cleaned = strip_delimited_noise_markers(raw);
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return None;
    }
    let spans = extract_word_spans(&collapsed);
    if spans.is_empty() {
        return None;
    }

    if let Some(phrase) = custom_phrase {
        let needle_words = normalize_alnum_words(phrase);
        if !needle_words.is_empty() && needle_words != ["hey", "acuract"] {
            if spans.len() >= needle_words.len() {
                for start in 0..=spans.len() - needle_words.len() {
                    if spans[start..start + needle_words.len()]
                        .iter()
                        .zip(&needle_words)
                        .all(|(span, needle)| span.norm == *needle)
                    {
                        let end_byte = spans[start + needle_words.len() - 1].end_byte;
                        return Some(clean_trailing_after_wake(&collapsed[end_byte..]));
                    }
                }
            }
            return None;
        }
    }

    for i in 0..spans.len() {
        let greeting = spans[i].norm.as_str();
        if GREETING_TOKENS.contains(&greeting) {
            let weak = WEAK_GREETING_TOKENS.contains(&greeting);
            let target_start = if i + 1 < spans.len() && spans[i + 1].norm == "there" {
                i + 2
            } else {
                i + 1
            };
            // Best (strongest, then shortest) candidate of 1..=4 words so the
            // first word of a follow-on command is not swallowed.
            let mut best: Option<(WakeMatch, usize)> = None;
            for len in 1_usize..=4 {
                if target_start + len > spans.len() {
                    break;
                }
                let joined: String = spans[target_start..target_start + len]
                    .iter()
                    .map(|s| s.norm.as_str())
                    .collect();
                let Some(score) = score_wake_target(&joined) else {
                    continue;
                };
                if weak && score == WakeMatch::Near {
                    continue;
                }
                if best.is_none_or(|(prev, _)| score < prev) {
                    best = Some((score, len));
                }
            }
            if let Some((_, len)) = best {
                let end_byte = spans[target_start + len - 1].end_byte;
                return Some(clean_trailing_after_wake(&collapsed[end_byte..]));
            }
        }

        // Bare agent name (direct invocation). Keep this tight so common words
        // like "accurate" only wake after a greeting, not mid-sentence.
        if spans[i].norm == "acuract"
            || ((7..=9).contains(&spans[i].norm.len())
                && spans[i].norm != "accurate"
                && levenshtein(&spans[i].norm, "acuract") <= 1)
        {
            let end_byte = spans[i].end_byte;
            return Some(clean_trailing_after_wake(&collapsed[end_byte..]));
        }
    }

    None
}

/// Longest "Heard …" hint shown in the UI, in characters.
pub const MAX_HEARD_HINT_CHARS: usize = 72;

/// Sanitize a decoded-but-not-woken transcript for the on-screen "Heard …"
/// hint: drops silence phantoms ("Thank you."), control characters and
/// anything with fewer than two letters/digits, collapses whitespace and caps
/// the length. `None` means "show nothing".
pub fn sanitize_heard_hint(raw: &str) -> Option<String> {
    let cleaned = clean_whisper_text(raw)?;
    let printable: String = cleaned
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let collapsed = printable.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().filter(|c| c.is_alphanumeric()).count() < 2 {
        return None;
    }
    if collapsed.chars().count() <= MAX_HEARD_HINT_CHARS {
        return Some(collapsed);
    }
    let mut capped: String = collapsed.chars().take(MAX_HEARD_HINT_CHARS - 1).collect();
    capped.truncate(capped.trim_end().len());
    capped.push('…');
    Some(capped)
}

/// Whisper sometimes parrots its `initial_prompt` on near-silence. A transcript
/// that is exactly the prompt (ignoring case/punctuation) is never real speech.
pub fn is_prompt_echo(raw: &str, prompt: &str) -> bool {
    let heard = normalize_alnum_words(raw);
    !heard.is_empty() && heard == normalize_alnum_words(prompt)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rms_and_meter_level_distinguish_silence_from_speech() {
        let silence = vec![0.0004_f32; 1600];
        let speech: Vec<f32> = (0..1600)
            .map(|i| 0.08 * ((i as f32 * 0.15).sin()))
            .collect();
        let silence_rms = frame_rms(&silence);
        let speech_rms = frame_rms(&speech);
        assert_eq!(rms_to_meter_level(silence_rms), 0);
        assert!(rms_to_meter_level(speech_rms) >= 40);
    }

    #[test]
    fn vad_gate_ignores_quiet_noise_and_triggers_on_speech() {
        let mut vad = VadGate::new(3);
        let quiet = vec![0.0012_f32; 1600];
        for _ in 0..8 {
            let (active, _, _) = vad.observe(&quiet);
            assert!(!active);
        }

        let speech: Vec<f32> = (0..1600)
            .map(|i| 0.05 * ((i as f32 * 0.22).sin()))
            .collect();
        // Onset needs consecutive voiced frames, then speech turns active.
        assert!(!vad.observe(&speech).0);
        assert!(!vad.observe(&speech).0);
        let (active, _, level) = vad.observe(&speech);
        assert!(active);
        assert!(level > 20);

        // Hangover keeps speech active briefly after drop.
        assert!(vad.observe(&quiet).0);
        assert!(vad.observe(&quiet).0);
        assert!(vad.observe(&quiet).0);
        assert!(!vad.observe(&quiet).0);
    }

    fn tone(amplitude: f32) -> Vec<f32> {
        (0..1600)
            .map(|i| amplitude * ((i as f32 * 0.22).sin()))
            .collect()
    }

    #[test]
    fn vad_gate_never_activates_on_idle_room_noise() {
        let mut vad = VadGate::new(4);
        // Typical quiet-room hiss plus the occasional faint rustle.
        let hiss = tone(0.006);
        let rustle = tone(0.014);
        for tick in 0..200 {
            let frame = if tick % 17 == 0 { &rustle } else { &hiss };
            assert!(!vad.observe(frame).0, "tick {tick} must stay silent");
        }
    }

    #[test]
    fn vad_gate_rejects_short_bursts_like_taps_and_clicks() {
        let mut vad = VadGate::new(4);
        let hiss = tone(0.004);
        let click = tone(0.2);
        for _ in 0..10 {
            vad.observe(&hiss);
        }
        // One or two loud frames are not speech.
        assert!(!vad.observe(&click).0);
        assert!(!vad.observe(&click).0);
        assert!(!vad.observe(&hiss).0);
        // And the onset counter restarts after a quiet frame.
        assert!(!vad.observe(&click).0);
        assert!(!vad.observe(&click).0);
        assert!(!vad.observe(&hiss).0);
    }

    #[test]
    fn vad_gate_learns_from_false_triggers_but_never_blocks_real_speech() {
        let mut vad = VadGate::new(4);
        let base = vad.speech_threshold();
        let ambient = tone(0.03);
        assert!(vad.clone().observe(&ambient).1 >= base);
        // Whisper decoded this segment and found only a silence phantom.
        vad.note_false_trigger(frame_rms(&ambient));
        assert!(vad.speech_threshold() > base);
        assert!(vad.speech_threshold() <= MAX_LEARNED_THRESHOLD);
        for tick in 0..6 {
            assert!(
                !vad.observe(&ambient).0,
                "same ambient level no longer triggers (tick {tick})"
            );
        }

        // Clearly louder conversational speech still passes.
        let speech = tone(0.12);
        vad.observe(&speech);
        vad.observe(&speech);
        assert!(vad.observe(&speech).0);
    }

    #[test]
    fn wake_decode_requires_enough_voiced_frames() {
        let min = 7_200;
        assert!(!wake_segment_worth_decoding(0, 16_000, min));
        assert!(!wake_segment_worth_decoding(WAKE_MIN_VOICED_FRAMES - 1, 16_000, min));
        assert!(!wake_segment_worth_decoding(WAKE_MIN_VOICED_FRAMES, 3_000, min));
        assert!(wake_segment_worth_decoding(WAKE_MIN_VOICED_FRAMES, 16_000, min));
    }

    #[test]
    fn filters_whisper_silence_hallucinations_and_markers() {
        assert_eq!(clean_whisper_text("[BLANK_AUDIO]"), None);
        assert_eq!(clean_whisper_text("[GUNSHOT]"), None);
        assert_eq!(clean_whisper_text("See you next time!"), None);
        assert_eq!(clean_whisper_text("Thank you."), None);
        assert_eq!(clean_whisper_text("Thanks for watching."), None);
        assert_eq!(clean_whisper_text("(music playing)"), None);
        assert_eq!(clean_whisper_text("♪ ♪"), None);
        assert_eq!(clean_whisper_text("you you you"), None);
        assert_eq!(
            clean_whisper_text("[MUSIC] Please check the referral context."),
            Some("Please check the referral context.".to_owned())
        );
    }

    #[test]
    fn matches_wake_phrase_variants_and_preserves_trailing_turn() {
        assert_eq!(match_wake_phrase("Hey Acuract.", None), Some(String::new()));
        assert_eq!(
            match_wake_phrase("Hey a cure act, what should we check first?", None),
            Some("what should we check first?".to_owned())
        );
        assert_eq!(match_wake_phrase("Hey accurate", None), Some(String::new()));
        assert_eq!(match_wake_phrase("Hello Acuract!", None), Some(String::new()));
        assert_eq!(match_wake_phrase("Hi Acuract", None), Some(String::new()));
        assert_eq!(
            match_wake_phrase("Acuract, help me review", None),
            Some("help me review".to_owned())
        );
        assert_eq!(match_wake_phrase("[BLANK_AUDIO] Hey Acuract", None), Some(String::new()));

        assert_eq!(match_wake_phrase("Should we ask or act now?", None), None);
        assert_eq!(match_wake_phrase("Hey doctor please review this.", None), None);
        assert_eq!(match_wake_phrase("Thank you.", None), None);
    }

    #[test]
    fn matches_pronunciation_and_common_mishearings() {
        // Ah-KYUR-akt / uh-cure-act style splits and near-spellings.
        for heard in [
            "Hey Acuract",
            "hey acuract",
            "Hey accurate",
            "Hey, a cure act",
            "hey a cur act",
            "Hey occur act",
            "hey uh cure act",
            "hey ah cure act",
            "hi accurate",
            "okay acuract",
            "hay acuract",
            "Hey aku react",
            "Acuract",
        ] {
            assert_eq!(
                match_wake_phrase(heard, None),
                Some(String::new()),
                "should wake on {heard:?}"
            );
        }
        assert_eq!(
            match_wake_phrase("cure act", None),
            None,
            "incomplete name without greeting stays off"
        );
    }

    #[test]
    fn single_breath_command_strips_wake_phrase_and_keeps_the_rest() {
        assert_eq!(
            match_wake_phrase("Hey Acuract, what should we ask next?", None),
            Some("what should we ask next?".to_owned())
        );
        assert_eq!(
            match_wake_phrase("Hey accurate, what should we ask next?", None),
            Some("what should we ask next?".to_owned())
        );
        assert_eq!(
            match_wake_phrase("Hey a cure act. Summarize the referral question.", None),
            Some("Summarize the referral question.".to_owned())
        );
        assert_eq!(
            match_wake_phrase("Hey Acuract what should we check", None),
            Some("what should we check".to_owned())
        );
        assert_eq!(
            match_wake_phrase("Hey Acuract. Thank you.", None),
            Some(String::new())
        );
    }

    #[test]
    fn wake_matcher_rejects_normal_conversation_and_phantoms() {
        for heard in [
            "Thank you.",
            "Thank you very much.",
            "See you next time.",
            "See you later!",
            "Thanks for watching.",
            "He acts in the play.",
            "He said he would ask me later.",
            "Hey, how are you doing today?",
            "Hey doctor, please review this.",
            "Hey, ask me anything.",
            "Hey, scarecrow",
            "I want to act on that.",
            "Should we ask or act now?",
            "He acts as the chair.",
            "A cat sat on the mat.",
            "Hey AskOrAct",
            "That answer is accurate.",
            "accurate",
            "",
            "   ",
        ] {
            assert_eq!(match_wake_phrase(heard, None), None, "must not wake on {heard:?}");
        }
    }

    #[test]
    fn phonetic_skeleton_folds_sound_alikes() {
        assert_eq!(phonetic_skeleton("acuract"), "krkt");
        assert_eq!(phonetic_skeleton("accurate"), "krt");
        assert_eq!(phonetic_skeleton("acureact"), "krkt");
        assert_eq!(phonetic_skeleton("occuract"), "krkt");
        assert_eq!(phonetic_skeleton("akuract"), "krkt");
    }

    #[test]
    fn heard_hint_hides_phantoms_and_caps_length() {
        assert_eq!(sanitize_heard_hint("Thank you."), None);
        assert_eq!(sanitize_heard_hint("[BLANK_AUDIO]"), None);
        assert_eq!(sanitize_heard_hint(" . "), None);
        assert_eq!(sanitize_heard_hint("x"), None);
        assert_eq!(
            sanitize_heard_hint("  Hey,\n a\tcure  act  "),
            Some("Hey, a cure act".to_owned())
        );
        let long = (0..60).map(|i| format!("word{i}")).collect::<Vec<_>>().join(" ");
        let hint = sanitize_heard_hint(&long).expect("long speech still hints");
        assert!(hint.chars().count() <= MAX_HEARD_HINT_CHARS);
        assert!(hint.ends_with('…'));
    }

    #[test]
    fn prompt_echo_is_detected_ignoring_case_and_punctuation() {
        assert!(is_prompt_echo("Glossary: Acuract.", "Glossary: Acuract."));
        assert!(is_prompt_echo(" glossary, acuract ", "Glossary: Acuract."));
        assert!(!is_prompt_echo("Hey Acuract", "Glossary: Acuract."));
        assert!(!is_prompt_echo("", "Glossary: Acuract."));
    }

    #[test]
    fn matches_custom_wake_phrase_when_configured() {
        assert_eq!(
            match_wake_phrase("Computer check status", Some("Computer")),
            Some("check status".to_owned())
        );
        assert_eq!(match_wake_phrase("Hey Acuract", Some("Computer")), None);
    }
}
