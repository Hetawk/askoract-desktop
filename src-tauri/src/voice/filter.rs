const MIN_SPEECH_RMS: f32 = 0.0085;
const MAX_SPEECH_RMS: f32 = 0.038;
const MIN_SPEECH_PEAK: f32 = 0.016;
const MIN_NOISE_FLOOR: f32 = 0.0015;
const MAX_NOISE_FLOOR: f32 = 0.015;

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
    hangover_frames: usize,
    remaining_hangover: usize,
}

impl VadGate {
    pub fn new(hangover_frames: usize) -> Self {
        Self {
            noise_floor: 0.0025,
            hangover_frames,
            remaining_hangover: 0,
        }
    }

    pub fn speech_threshold(&self) -> f32 {
        (self.noise_floor * 2.8).clamp(MIN_SPEECH_RMS, MAX_SPEECH_RMS)
    }

    #[allow(dead_code)]
    pub fn noise_floor(&self) -> f32 {
        self.noise_floor
    }

    /// Inspect one short frame (typically ~100ms) and return whether speech is
    /// considered active (including trailing hangover frames).
    pub fn observe(&mut self, samples: &[f32]) -> (bool, f32, u8) {
        let rms = frame_rms(samples);
        let peak = frame_peak(samples);
        let level = rms_to_meter_level(rms);
        let threshold = self.speech_threshold();

        if rms >= threshold && peak >= MIN_SPEECH_PEAK {
            self.remaining_hangover = self.hangover_frames;
            return (true, rms, level);
        }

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
    }
}

const KNOWN_HALLUCINATIONS: &[&str] = &[
    "you",
    "thank you",
    "thank you very much",
    "thanks",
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

const GREETING_TOKENS: &[&str] = &["hey", "hi", "ok", "okay", "a", "eh", "hay", "ey", "ay"];

const WAKE_TARGET_VARIANTS: &[&str] = &[
    "askoract",
    "askoraxt",
    "askorax",
    "askoracked",
    "askorack",
    "askoracts",
    "askoractt",
    "askreact",
    "askoreact",
    "askorreact",
    "askorrect",
    "askcorrect",
    "askforact",
    "askouract",
    "askoact",
    "askallact",
    "askact",
    "ascorrect",
    "escoract",
    "oscaract",
    "askorart",
    "askoratt",
    "askit",
    "askart",
    "askoret",
];

fn is_wake_target_joined(joined: &str) -> bool {
    if WAKE_TARGET_VARIANTS.contains(&joined) {
        return true;
    }
    (6..=12).contains(&joined.len()) && levenshtein(joined, "askoract") <= 2
}

fn clean_trailing_after_wake(raw_after: &str) -> String {
    let trimmed = raw_after
        .trim_start_matches(|c: char| {
            matches!(c, ',' | '.' | '!' | '?' | ':' | ';' | '-' | '–' | '—') || c.is_whitespace()
        })
        .trim();
    clean_whisper_text(trimmed).unwrap_or_default()
}

/// Detect `"Hey AskOrAct"` (or a custom wake phrase) in Whisper output,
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
        if !needle_words.is_empty() && needle_words != ["hey", "askoract"] {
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
        if GREETING_TOKENS.contains(&spans[i].norm.as_str()) {
            let target_start = if i + 1 < spans.len() && spans[i + 1].norm == "there" {
                i + 2
            } else {
                i + 1
            };
            for len in [3_usize, 2, 1] {
                if target_start + len <= spans.len() {
                    let joined: String = spans[target_start..target_start + len]
                        .iter()
                        .map(|s| s.norm.as_str())
                        .collect();
                    if is_wake_target_joined(&joined) {
                        let end_byte = spans[target_start + len - 1].end_byte;
                        return Some(clean_trailing_after_wake(&collapsed[end_byte..]));
                    }
                }
            }
        }

        // If Whisper clipped the initial "Hey" and heard the unique brand word directly.
        if spans[i].norm == "askoract"
            || ((7..=10).contains(&spans[i].norm.len())
                && levenshtein(&spans[i].norm, "askoract") <= 1)
        {
            let end_byte = spans[i].end_byte;
            return Some(clean_trailing_after_wake(&collapsed[end_byte..]));
        }
    }

    None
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
        let (active, _, level) = vad.observe(&speech);
        assert!(active);
        assert!(level > 20);

        // Hangover keeps speech active briefly after drop.
        assert!(vad.observe(&quiet).0);
        assert!(vad.observe(&quiet).0);
        assert!(vad.observe(&quiet).0);
        assert!(!vad.observe(&quiet).0);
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
        assert_eq!(match_wake_phrase("Hey AskOrAct.", None), Some(String::new()));
        assert_eq!(
            match_wake_phrase("Hey ask or act, what should we check first?", None),
            Some("what should we check first?".to_owned())
        );
        assert_eq!(match_wake_phrase("A ask or act", None), Some(String::new()));
        assert_eq!(match_wake_phrase("Hey ask-o-react!", None), Some(String::new()));
        assert_eq!(match_wake_phrase("Hey ask correct", None), Some(String::new()));
        assert_eq!(match_wake_phrase("AskOrAct, help me review", None), Some("help me review".to_owned()));
        assert_eq!(match_wake_phrase("[BLANK_AUDIO] Hey AskOrAct", None), Some(String::new()));

        // Must NOT false-trigger on regular speech without greeting.
        assert_eq!(match_wake_phrase("Should we ask or act now?", None), None);
        assert_eq!(match_wake_phrase("Hey doctor please review this.", None), None);
        assert_eq!(match_wake_phrase("Thank you.", None), None);
    }

    #[test]
    fn matches_custom_wake_phrase_when_configured() {
        assert_eq!(
            match_wake_phrase("Computer check status", Some("Computer")),
            Some("check status".to_owned())
        );
        assert_eq!(match_wake_phrase("Hey AskOrAct", Some("Computer")), None);
    }
}
