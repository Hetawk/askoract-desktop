use std::{
    collections::VecDeque,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU8, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use cpal::{
    Device, SampleFormat, Stream, StreamConfig,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};
use zeroize::Zeroizing;

use super::{
    AudioProbe, SPEECH_INPUT_SPARK, SPEECH_LANGUAGE_EN, SPEECH_LANGUAGE_FR, SPEECH_LANGUAGE_ZH,
    SPARK_VOICE_BASE_URL, WorkerControl, emit_heard, emit_level, emit_partial, emit_state,
    emit_transcript, emit_turn_ended, emit_wake_triggered,
    filter::{
        VadGate, clean_whisper_text, is_prompt_echo, match_wake_phrase, rms_to_meter_level,
        sanitize_heard_hint, wake_segment_worth_decoding,
    },
};

pub const MODE_WAKE: u8 = 0;
pub const MODE_TURN: u8 = 1;

const SAMPLE_RATE: u32 = 16_000;
const MAX_QUEUED_SECONDS: usize = 30;
const TICK_MS: u64 = 100;
const PRE_ROLL_MS: usize = 500;
const WAKE_HANGOVER_FRAMES: usize = 4;
const WAKE_SILENCE_CHUNKS: usize = 3;
const WAKE_MIN_MS: usize = 450;
/// Long enough for a single-breath "Hey Acuract, what should we ask next?".
const WAKE_MAX_MS: usize = 3_200;
const WAKE_OVERLAP_MS: usize = 550;
/// After a decode that produced only silence phantoms, skip further wake
/// decodes for this long so idle noise cannot spin Whisper.
const WAKE_PHANTOM_HOLD_MS: u64 = 1_500;
const TURN_CHUNK_SILENCE_CHUNKS: usize = 6;
const TURN_MIN_CHUNK_MS: usize = 450;
const TURN_MAX_CHUNK_MS: usize = 5_000;
const TURN_AUTO_END_SILENCE_MS: u64 = 2_400;
/// Idle wait after opening a turn (Talk / wake / follow-up) with no speech yet.
/// Keep aligned with the UI follow-up window (~15–30s) so post-reply listening
/// does not snap back to wake before the clinician can continue.
const TURN_IDLE_TIMEOUT_MS: u64 = 22_000;
/// Interim (partial) decode cadence while the user keeps talking in a turn.
/// Tuned for ChatGPT-voice-style live words without flooding the tiny model.
const PARTIAL_MIN_MS: usize = 550;
const PARTIAL_GROWTH_MS: usize = 350;
const PARTIAL_INTERVAL_MS: u64 = 700;

/// Whisper biases toward the prompt's vocabulary. "Acuract" (Ah-KYUR-akt) is a
/// coined agent name that `ggml-tiny` may hear as "accurate" / "a cure act".
///
/// Keep this a short glossary entry — not a spoken prefix of the utterance —
/// so Whisper does not swallow the wake tokens on single-breath commands.
pub const WAKE_PROMPT_DEFAULT: &str = "Glossary: Acuract.";
pub const TURN_PROMPT: &str = "AskOrAct clinical assistant.";
const MAX_PROMPT_CHARS: usize = 96;
const MAX_PROMPT_TOKENS: usize = 64;

type AudioBuffer = Arc<Mutex<Zeroizing<Vec<f32>>>>;

/// Per-decode Whisper settings. Kept as plain data so the prompt and the
/// silence-hallucination guards are unit-testable without a model.
#[derive(Debug, Clone, PartialEq)]
pub struct DecodeSettings {
    pub initial_prompt: String,
    /// `Some("en")` for wake decoding; `None` auto-detects for turns.
    pub language: Option<&'static str>,
    pub single_segment: bool,
    /// Higher = more willing to drop a segment as "no speech".
    pub no_speech_thold: f32,
    pub suppress_blank: bool,
    pub suppress_nst: bool,
}

/// Strip NULs/control characters and cap the length so a custom wake phrase
/// can never break prompt tokenization.
pub fn sanitize_prompt(text: &str) -> String {
    let cleaned: String = text
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(MAX_PROMPT_CHARS).collect()
}

/// Wake-mode prompt: a glossary entry for the configured wake phrase.
pub fn wake_initial_prompt(wake_phrase: Option<&str>) -> String {
    let phrase = wake_phrase.map(sanitize_prompt).filter(|p| !p.is_empty());
    match phrase {
        Some(p) if !p.eq_ignore_ascii_case("hey acuract") => {
            sanitize_prompt(&format!("Glossary: {p}."))
        }
        _ => WAKE_PROMPT_DEFAULT.to_owned(),
    }
}

pub fn wake_decode_settings(wake_phrase: Option<&str>) -> DecodeSettings {
    DecodeSettings {
        initial_prompt: wake_initial_prompt(wake_phrase),
        language: Some("en"),
        single_segment: true,
        no_speech_thold: 0.5,
        suppress_blank: true,
        suppress_nst: true,
    }
}

pub fn turn_decode_settings() -> DecodeSettings {
    turn_decode_settings_for(SPEECH_LANGUAGE_EN)
}

/// Whisper language code for the user's speech language (English, Chinese, French).
pub fn whisper_language(speech_language: u8) -> &'static str {
    match speech_language {
        SPEECH_LANGUAGE_ZH => "zh",
        SPEECH_LANGUAGE_FR => "fr",
        _ => "en",
    }
}

pub fn turn_decode_settings_for(speech_language: u8) -> DecodeSettings {
    let language = whisper_language(speech_language);
    DecodeSettings {
        // The English product prompt would pull Chinese or French speech toward English.
        initial_prompt: if language == "en" {
            TURN_PROMPT.to_owned()
        } else {
            String::new()
        },
        // Pin the chosen language for short interim clips. Auto-detect on ~0.5–1s
        // audio often returns empty/phantoms, which left Listening with no live words.
        language: Some(language),
        single_segment: true,
        no_speech_thold: 0.45,
        suppress_blank: true,
        suppress_nst: true,
    }
}

/// Prompt tokens cached per worker. `set_initial_prompt` in whisper-rs leaks a
/// `CString` on every call; passing pre-tokenized prompt tokens is the same
/// thing to whisper.cpp (it tokenizes `initial_prompt` the same way) without
/// that per-decode leak.
#[derive(Default)]
struct PromptCache {
    text: String,
    tokens: Vec<i32>,
}

impl PromptCache {
    fn tokens_for(&mut self, context: &WhisperContext, prompt: &str) -> &[i32] {
        if self.text != prompt {
            self.tokens = context.tokenize(prompt, MAX_PROMPT_TOKENS).unwrap_or_default();
            self.text = prompt.to_owned();
        }
        &self.tokens
    }
}

/// Decoder for the idle wake window (English, prompt = wake phrase).
#[derive(Default)]
struct WakeDecoder {
    cache: PromptCache,
}

impl WakeDecoder {
    /// Returns `(raw_text, prompt)`; the prompt lets callers reject echoes.
    fn decode(
        &mut self,
        context: &WhisperContext,
        pcm: &[f32],
        wake_phrase: Option<&str>,
    ) -> Result<(String, String), &'static str> {
        let settings = wake_decode_settings(wake_phrase);
        let tokens = self.cache.tokens_for(context, &settings.initial_prompt);
        let raw = transcribe_with_options(context, pcm, &settings, tokens)?;
        Ok((raw, settings.initial_prompt))
    }
}

/// Decoder for an active turn (auto language, prompt = product context).
struct TurnDecoder {
    settings: DecodeSettings,
    cache: PromptCache,
}

impl TurnDecoder {
    fn new() -> Self {
        Self {
            settings: turn_decode_settings(),
            cache: PromptCache::default(),
        }
    }

    /// Decode and drop silence phantoms plus parroted prompts.
    fn decode_clean(
        &mut self,
        context: &WhisperContext,
        pcm: &[f32],
        speech_language: u8,
    ) -> Result<Option<String>, &'static str> {
        if self.settings.language != Some(whisper_language(speech_language)) {
            self.settings = turn_decode_settings_for(speech_language);
        }
        let tokens = self.cache.tokens_for(context, &self.settings.initial_prompt);
        let raw = transcribe_with_options(context, pcm, &self.settings, tokens)?;
        if is_prompt_echo(&raw, &self.settings.initial_prompt) {
            return Ok(None);
        }
        Ok(clean_whisper_text(&raw))
    }
}

fn whisper_verbose() -> bool {
    std::env::var("ASKORACT_WHISPER_VERBOSE").is_ok_and(|v| v == "1")
}

/// whisper.cpp/ggml print hundreds of lines per decode to stderr. Route them
/// into whisper-rs' (disabled) logging hooks unless verbose output is asked for.
fn init_whisper_logging() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        if !whisper_verbose() {
            whisper_rs::install_logging_hooks();
        }
    });
}

/// Concise one-line voice events. Transcript text is only printed when
/// `ASKORACT_WHISPER_VERBOSE=1` so spoken content never lands in normal logs.
macro_rules! voice_log {
    ($($arg:tt)*) => {
        eprintln!("[voice] {}", format_args!($($arg)*))
    };
}

pub fn probe_default_input_device() -> AudioProbe {
    let host = cpal::default_host();
    let Some(device) = host.default_input_device() else {
        return AudioProbe {
            available: false,
            device_name: None,
            error_code: Some("microphone_unavailable".to_owned()),
        };
    };
    let device_name = device
        .name()
        .ok()
        .filter(|name| !name.trim().is_empty());
    match device.default_input_config() {
        Ok(_) => AudioProbe {
            available: true,
            device_name,
            error_code: None,
        },
        Err(_) => AudioProbe {
            available: false,
            device_name,
            error_code: Some("microphone_permission_denied".to_owned()),
        },
    }
}

pub fn run_voice_worker(
    app: &tauri::AppHandle,
    model_path: &Path,
    control: &Arc<WorkerControl>,
    initial_mode: u8,
    device_slot: &Mutex<Option<String>>,
    wake_status_slot: &Mutex<String>,
) -> Result<(), &'static str> {
    let host = cpal::default_host();
    let device = host
        .default_input_device()
        .ok_or("microphone_unavailable")?;
    let device_name = device
        .name()
        .ok()
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| "Default Microphone".to_owned());
    if let Ok(mut slot) = device_slot.lock() {
        *slot = Some(device_name.clone());
    }

    let supported_config = device
        .default_input_config()
        .map_err(|_| "microphone_permission_denied")?;
    let sample_format = supported_config.sample_format();
    let config: StreamConfig = supported_config.into();
    let channels = config.channels as usize;
    let sample_rate = config.sample_rate.0;
    if channels == 0 || sample_rate == 0 {
        return Err("microphone_configuration_invalid");
    }

    init_whisper_logging();
    let context = WhisperContext::new_with_params(
        model_path.to_string_lossy().as_ref(),
        WhisperContextParameters::default(),
    )
    .map_err(|_| "model_load_failed")?;
    let mut wake_decoder = WakeDecoder::default();
    let mut turn_decoder = TurnDecoder::new();
    let mut spark_client = None;
    voice_log!("worker started mode={}", if initial_mode == MODE_TURN { "turn" } else { "wake" });

    let max_queued_samples = sample_rate as usize * MAX_QUEUED_SECONDS;
    let audio_buffer = Arc::new(Mutex::new(Zeroizing::new(Vec::with_capacity(
        sample_rate as usize * 4,
    ))));
    let stream_error = Arc::new(AtomicBool::new(false));
    let buffer_overflow = Arc::new(AtomicBool::new(false));

    let stream = build_input_stream(
        &device,
        &config,
        sample_format,
        channels,
        Arc::clone(&audio_buffer),
        Arc::clone(control),
        Arc::clone(&stream_error),
        max_queued_samples,
        Arc::clone(&buffer_overflow),
    )?;
    stream.play().map_err(|_| "microphone_permission_denied")?;

    let mut current_mode = initial_mode;
    if current_mode == MODE_TURN {
        set_wake_status(wake_status_slot, "active_turn");
        emit_state(app, "listening")?;
        let _ = emit_level(app, 0, false, &device_name, "active_turn", None);
    } else {
        set_wake_status(wake_status_slot, "listening");
        let _ = emit_level(app, 0, false, &device_name, "listening", None);
    }

    let pre_roll_cap = (sample_rate as usize * PRE_ROLL_MS / 1_000).max(1);
    let wake_min_samples = (sample_rate as usize * WAKE_MIN_MS / 1_000).max(1);
    let wake_max_samples = (sample_rate as usize * WAKE_MAX_MS / 1_000).max(wake_min_samples);
    let wake_overlap_samples = (sample_rate as usize * WAKE_OVERLAP_MS / 1_000).min(pre_roll_cap * 2);
    let turn_min_samples = (sample_rate as usize * TURN_MIN_CHUNK_MS / 1_000).max(1);
    let turn_max_samples = (sample_rate as usize * TURN_MAX_CHUNK_MS / 1_000).max(turn_min_samples);

    let mut vad = VadGate::new(WAKE_HANGOVER_FRAMES);
    let mut pre_roll: VecDeque<f32> = VecDeque::with_capacity(pre_roll_cap);
    let mut wake_segment = Zeroizing::new(Vec::<f32>::new());
    let mut wake_had_speech = false;
    let mut wake_silence_ticks: usize = 0;
    let mut wake_voiced_frames: usize = 0;
    let mut wake_rms_sum: f32 = 0.0;
    let mut wake_hold_until = Instant::now();
    let partial_min_samples = (sample_rate as usize * PARTIAL_MIN_MS / 1_000).max(1);
    let partial_growth_samples = (sample_rate as usize * PARTIAL_GROWTH_MS / 1_000).max(1);

    let mut turn_segment = Zeroizing::new(Vec::<f32>::new());
    let mut turn_segment_has_speech = false;
    let mut turn_silence_ticks: usize = 0;
    let mut last_partial_at = Instant::now();
    let mut last_partial_len: usize = 0;
    let mut turn_started_at = Instant::now();
    let mut last_speech_at: Option<Instant> = None;
    let mut heard_any_turn_speech = false;
    let mut last_reported_wake_state = if current_mode == MODE_TURN {
        "active_turn"
    } else {
        "listening"
    };

    while !control.shutdown.load(Ordering::Acquire) {
        thread::sleep(Duration::from_millis(TICK_MS));

        if buffer_overflow.load(Ordering::Acquire) {
            control.shutdown.store(true, Ordering::Release);
            return Err("transcription_overloaded");
        }
        if stream_error.load(Ordering::Acquire) {
            control.shutdown.store(true, Ordering::Release);
            return Err("microphone_capture_failed");
        }

        let tick_samples = {
            let mut buffered = audio_buffer
                .lock()
                .map_err(|_| "audio_buffer_unavailable")?;
            Zeroizing::new(std::mem::take(&mut **buffered))
        };

        let (speech_active, tick_rms, level) = if tick_samples.is_empty() {
            (false, 0.0, 0)
        } else {
            vad.observe(&tick_samples)
        };

        let desired_mode = control.mode.load(Ordering::Acquire);
        let wake_paused = control.wake_paused.load(Ordering::Acquire);

        // Handle explicit transitions requested from UI commands.
        if current_mode == MODE_WAKE && desired_mode == MODE_TURN {
            wake_segment.clear();
            wake_had_speech = false;
            wake_silence_ticks = 0;
            wake_voiced_frames = 0;
            wake_rms_sum = 0.0;
            turn_segment.clear();
            turn_segment.extend(pre_roll.iter().copied());
            turn_segment_has_speech = speech_active;
            turn_silence_ticks = 0;
            last_partial_at = Instant::now();
            last_partial_len = 0;
            turn_started_at = Instant::now();
            last_speech_at = speech_active.then(Instant::now);
            heard_any_turn_speech = speech_active;
            current_mode = MODE_TURN;
            set_wake_status(wake_status_slot, "active_turn");
            emit_state(app, "listening")?;
        } else if current_mode == MODE_TURN && desired_mode == MODE_WAKE {
            finish_turn(
                app,
                &context,
                &mut turn_decoder,
                &mut turn_segment,
                turn_segment_has_speech,
                turn_min_samples,
                sample_rate,
                &control.speech_input_model,
                &control.speech_language,
                &mut spark_client,
            )?;
            turn_segment_has_speech = false;
            turn_silence_ticks = 0;
            heard_any_turn_speech = false;
            last_speech_at = None;
            pre_roll.clear();
            if !control.keep_wake_alive.load(Ordering::Acquire) {
                control.shutdown.store(true, Ordering::Release);
                break;
            }
            current_mode = MODE_WAKE;
            let next_status = if wake_paused { "paused" } else { "listening" };
            set_wake_status(wake_status_slot, next_status);
        }

        let wake_state_label = if current_mode == MODE_TURN {
            "active_turn"
        } else if wake_paused {
            "paused"
        } else {
            "listening"
        };
        if wake_state_label != last_reported_wake_state {
            last_reported_wake_state = wake_state_label;
            set_wake_status(wake_status_slot, wake_state_label);
        }
        let _ = emit_level(
            app,
            if current_mode == MODE_WAKE && wake_paused {
                level.min(rms_to_meter_level(0.002))
            } else {
                level
            },
            speech_active,
            &device_name,
            wake_state_label,
            None,
        );

        if current_mode == MODE_WAKE {
            if wake_paused {
                wake_segment.clear();
                wake_had_speech = false;
                wake_silence_ticks = 0;
                push_pre_roll(&mut pre_roll, &tick_samples, pre_roll_cap);
                continue;
            }

            if speech_active {
                if wake_segment.is_empty() {
                    wake_segment.extend(pre_roll.iter().copied());
                }
                wake_segment.extend_from_slice(&tick_samples);
                wake_had_speech = true;
                wake_silence_ticks = 0;
                if vad.last_frame_voiced() {
                    wake_voiced_frames += 1;
                    wake_rms_sum += tick_rms;
                }
            } else if wake_had_speech {
                wake_silence_ticks += 1;
                if wake_silence_ticks <= 2 {
                    wake_segment.extend_from_slice(&tick_samples);
                }
            }

            let hit_pause = wake_had_speech
                && wake_silence_ticks >= WAKE_SILENCE_CHUNKS
                && wake_segment.len() >= wake_min_samples;
            let hit_max = wake_had_speech && wake_segment.len() >= wake_max_samples;

            if hit_pause || hit_max {
                let segment = Zeroizing::new(std::mem::take(&mut *wake_segment));
                let voiced_frames = std::mem::take(&mut wake_voiced_frames);
                let rms_sum = std::mem::take(&mut wake_rms_sum);
                wake_had_speech = false;
                wake_silence_ticks = 0;

                if hit_max && segment.len() > wake_overlap_samples {
                    pre_roll.clear();
                    for sample in &segment[segment.len() - wake_overlap_samples..] {
                        pre_roll.push_back(*sample);
                    }
                }

                // Idle-noise guard: only decode segments with enough genuinely
                // voiced frames, and not while cooling down after a phantom.
                let held = Instant::now() < wake_hold_until;
                if !held && wake_segment_worth_decoding(voiced_frames, segment.len(), wake_min_samples)
                {
                    let pcm = Zeroizing::new(resample_linear(&segment, sample_rate, SAMPLE_RATE));
                    let phrase = control
                        .wake_phrase
                        .lock()
                        .ok()
                        .map(|p| p.clone())
                        .filter(|p| !p.trim().is_empty());
                    let (raw_text, prompt) =
                        wake_decoder.decode(&context, &pcm, phrase.as_deref())?;
                    let echo = is_prompt_echo(&raw_text, &prompt);
                    let matched = if echo {
                        None
                    } else {
                        match_wake_phrase(&raw_text, phrase.as_deref())
                    };
                    let verbose = whisper_verbose();

                    if let Some(trailing) = matched {
                        if verbose {
                            voice_log!("wake heard={raw_text:?} matched=true trailing_chars={}", trailing.chars().count());
                        } else {
                            voice_log!("wake matched=true trailing_chars={}", trailing.chars().count());
                        }
                        pre_roll.clear();
                        vad.reset_hangover();
                        // Active turn must capture immediately — never inherit a
                        // UI TTS/feedback pause that would discard spoken audio.
                        control.wake_paused.store(false, Ordering::Release);
                        control.mode.store(MODE_TURN, Ordering::Release);
                        current_mode = MODE_TURN;
                        last_reported_wake_state = "active_turn";
                        set_wake_status(wake_status_slot, "active_turn");
                        turn_segment.clear();
                        turn_segment_has_speech = false;
                        turn_silence_ticks = 0;
                        last_partial_at = Instant::now();
                        last_partial_len = 0;
                        turn_started_at = Instant::now();
                        last_speech_at = Some(Instant::now());
                        heard_any_turn_speech = !trailing.is_empty();
                        emit_wake_triggered(
                            app,
                            if trailing.is_empty() {
                                None
                            } else {
                                Some(trailing)
                            },
                        )?;
                        continue;
                    }

                    // Not the wake phrase: tell the UI what was heard (phantoms
                    // like "Thank you." are filtered) so the mic never looks dead.
                    let hint = if echo { None } else { sanitize_heard_hint(&raw_text) };
                    if let Some(text) = hint {
                        if verbose {
                            voice_log!("wake heard={raw_text:?} matched=false");
                        } else {
                            voice_log!("wake matched=false heard_chars={}", text.chars().count());
                        }
                        emit_heard(app, text)?;
                    } else {
                        voice_log!("wake ignored phantom/empty decode");
                        vad.note_false_trigger(rms_sum / voiced_frames.max(1) as f32);
                        wake_hold_until =
                            Instant::now() + Duration::from_millis(WAKE_PHANTOM_HOLD_MS);
                    }
                }
            }

            push_pre_roll(&mut pre_roll, &tick_samples, pre_roll_cap);
        } else {
            // MODE_TURN
            // While the UI is busy (TTS / feedback), hold idle/auto-end timers so
            // a deferred follow-up window is not burned by speaker echo — but do
            // NOT discard audio. Talk, barge-in, and wake already opened this turn
            // and must keep streaming live partials (0.1.8 cleared the buffer and
            // produced Listening UI with an empty live transcript).
            if wake_paused && !turn_segment_has_speech && !heard_any_turn_speech {
                turn_started_at = Instant::now();
                last_speech_at = None;
            }

            if speech_active {
                if turn_segment.is_empty() {
                    turn_segment.extend(pre_roll.iter().copied());
                }
                turn_segment.extend_from_slice(&tick_samples);
                turn_segment_has_speech = true;
                turn_silence_ticks = 0;
                last_speech_at = Some(Instant::now());
                heard_any_turn_speech = true;
            } else if turn_segment_has_speech {
                turn_silence_ticks += 1;
                if turn_silence_ticks <= 2 {
                    turn_segment.extend_from_slice(&tick_samples);
                }
            }

            let hit_chunk_pause = turn_segment_has_speech
                && turn_silence_ticks >= TURN_CHUNK_SILENCE_CHUNKS
                && turn_segment.len() >= turn_min_samples;
            let hit_chunk_max = turn_segment_has_speech && turn_segment.len() >= turn_max_samples;

            if hit_chunk_pause || hit_chunk_max {
                let segment = Zeroizing::new(std::mem::take(&mut *turn_segment));
                turn_segment_has_speech = false;
                turn_silence_ticks = 0;
                last_partial_len = 0;
                transcribe_turn_chunk(
                    app,
                    &context,
                    &mut turn_decoder,
                    &segment,
                    sample_rate,
                    &control.speech_input_model,
                    &control.speech_language,
                    &mut spark_client,
                )?;
            } else if turn_segment_has_speech
                && control.speech_input_model.load(Ordering::Acquire) != SPEECH_INPUT_SPARK
                && turn_segment.len() >= partial_min_samples
                && turn_segment.len() >= last_partial_len + partial_growth_samples
                && last_partial_at.elapsed() >= Duration::from_millis(PARTIAL_INTERVAL_MS)
            {
                // Still talking: show an interim transcript of the growing
                // chunk so the Live transcript never looks stuck.
                last_partial_len = turn_segment.len();
                let pcm = Zeroizing::new(resample_linear(&turn_segment, sample_rate, SAMPLE_RATE));
                match turn_decoder.decode_clean(
                    &context,
                    &pcm,
                    control.speech_language.load(Ordering::Acquire),
                )? {
                    Some(text) => {
                        if whisper_verbose() {
                            voice_log!(
                                "partial chars={} samples={}",
                                text.chars().count(),
                                turn_segment.len()
                            );
                        }
                        emit_partial(app, text)?;
                    }
                    None => {
                        if whisper_verbose() {
                            voice_log!(
                                "partial empty/filtered samples={}",
                                turn_segment.len()
                            );
                        }
                    }
                }
                last_partial_at = Instant::now();
            }

            // Do not auto-end while the UI still holds wake_paused and the user
            // has not spoken yet — the follow-up window starts after the reply.
            let auto_end_silence = !wake_paused
                && heard_any_turn_speech
                && !turn_segment_has_speech
                && last_speech_at
                    .is_some_and(|t| t.elapsed() >= Duration::from_millis(TURN_AUTO_END_SILENCE_MS));
            let idle_timeout = !wake_paused
                && !heard_any_turn_speech
                && !turn_segment_has_speech
                && turn_started_at.elapsed() >= Duration::from_millis(TURN_IDLE_TIMEOUT_MS);

            if auto_end_silence || idle_timeout {
                finish_turn(
                    app,
                    &context,
                    &mut turn_decoder,
                    &mut turn_segment,
                    turn_segment_has_speech,
                    turn_min_samples,
                    sample_rate,
                    &control.speech_input_model,
                    &control.speech_language,
                    &mut spark_client,
                )?;
                turn_segment_has_speech = false;
                turn_silence_ticks = 0;
                heard_any_turn_speech = false;
                last_speech_at = None;
                pre_roll.clear();
                control.mode.store(MODE_WAKE, Ordering::Release);
                if !control.keep_wake_alive.load(Ordering::Acquire) {
                    control.shutdown.store(true, Ordering::Release);
                    break;
                }
                current_mode = MODE_WAKE;
                let next_status = if wake_paused { "paused" } else { "listening" };
                last_reported_wake_state = next_status;
                set_wake_status(wake_status_slot, next_status);
                continue;
            }

            push_pre_roll(&mut pre_roll, &tick_samples, pre_roll_cap);
        }
    }

    if current_mode == MODE_TURN {
        let _ = finish_turn(
            app,
            &context,
            &mut turn_decoder,
            &mut turn_segment,
            turn_segment_has_speech,
            turn_min_samples,
            sample_rate,
            &control.speech_input_model,
            &control.speech_language,
            &mut spark_client,
        );
    }

    drop(stream);
    set_wake_status(wake_status_slot, "stopped");
    Ok(())
}

fn finish_turn(
    app: &tauri::AppHandle,
    context: &WhisperContext,
    decoder: &mut TurnDecoder,
    turn_segment: &mut Zeroizing<Vec<f32>>,
    turn_segment_has_speech: bool,
    min_samples: usize,
    sample_rate: u32,
    speech_input_model: &AtomicU8,
    speech_language: &AtomicU8,
    spark_client: &mut Option<reqwest::blocking::Client>,
) -> Result<(), &'static str> {
    let remaining = Zeroizing::new(std::mem::take(&mut **turn_segment));
    if turn_segment_has_speech && remaining.len() >= min_samples {
        emit_state(app, "transcribing")?;
        transcribe_turn_chunk(
            app,
            context,
            decoder,
            &remaining,
            sample_rate,
            speech_input_model,
            speech_language,
            spark_client,
        )?;
    }
    emit_turn_ended(app)
}

/// Decode one finished chunk and emit it as final transcript text. Mid-turn
/// chunks keep the UI in "listening" so status does not flicker.
fn transcribe_turn_chunk(
    app: &tauri::AppHandle,
    context: &WhisperContext,
    decoder: &mut TurnDecoder,
    samples: &[f32],
    sample_rate: u32,
    speech_input_model: &AtomicU8,
    speech_language: &AtomicU8,
    spark_client: &mut Option<reqwest::blocking::Client>,
) -> Result<(), &'static str> {
    let pcm = Zeroizing::new(resample_linear(samples, sample_rate, SAMPLE_RATE));
    let transcript = if speech_input_model.load(Ordering::Acquire) == SPEECH_INPUT_SPARK {
        emit_state(app, "transcribing")?;
        transcribe_spark_whisper(&pcm, speech_language.load(Ordering::Acquire), spark_client)?
    } else {
        decoder.decode_clean(context, &pcm, speech_language.load(Ordering::Acquire))?
    };
    match transcript {
        Some(clean) => emit_transcript(app, clean)?,
        None => emit_state(app, "listening")?,
    }
    Ok(())
}

fn transcribe_spark_whisper(
    pcm: &[f32],
    language: u8,
    client: &mut Option<reqwest::blocking::Client>,
) -> Result<Option<String>, &'static str> {
    let language = match language {
        SPEECH_LANGUAGE_EN => "en",
        SPEECH_LANGUAGE_FR => "fr",
        SPEECH_LANGUAGE_ZH => "zh-CN",
        _ => return Err("speech_language_invalid"),
    };
    if pcm.is_empty() || pcm.len() > SAMPLE_RATE as usize * 30 {
        return Err("spark_whisper_audio_invalid");
    }

    if client.is_none() {
        *client = Some(
            reqwest::blocking::Client::builder()
                .connect_timeout(Duration::from_secs(5))
                .timeout(Duration::from_secs(60))
                .build()
                .map_err(|_| "spark_whisper_unavailable")?,
        );
    }
    let client = client.as_ref().ok_or("spark_whisper_unavailable")?;
    let audio = encode_spark_audio(pcm);

    let response = client
        .post(format!("{SPARK_VOICE_BASE_URL}/v1/audio/transcriptions"))
        .header("Content-Type", "application/octet-stream")
        .header("X-Speech-Language", language)
        .body(audio.to_vec())
        .send()
        .map_err(|error| {
            if error.is_timeout() {
                "spark_whisper_timeout"
            } else {
                "spark_whisper_unavailable"
            }
        })?;
    if !response.status().is_success() {
        return Err("spark_whisper_failed");
    }
    let body = response
        .bytes()
        .map_err(|_| "spark_whisper_invalid_response")?;
    if body.len() > 16_384 {
        return Err("spark_whisper_invalid_response");
    }
    let payload: serde_json::Value =
        serde_json::from_slice(&body).map_err(|_| "spark_whisper_invalid_response")?;
    let text = payload
        .get("text")
        .and_then(serde_json::Value::as_str)
        .ok_or("spark_whisper_invalid_response")?;
    Ok(clean_whisper_text(text))
}

fn encode_spark_audio(pcm: &[f32]) -> Zeroizing<Vec<u8>> {
    let mut audio = Zeroizing::new(Vec::with_capacity(pcm.len() * 4));
    for sample in pcm {
        audio.extend_from_slice(&sample.to_le_bytes());
    }
    audio
}

fn push_pre_roll(pre_roll: &mut VecDeque<f32>, samples: &[f32], capacity: usize) {
    if samples.is_empty() || capacity == 0 {
        return;
    }
    let slice = if samples.len() > capacity {
        &samples[samples.len() - capacity..]
    } else {
        samples
    };
    let overflow = pre_roll.len().saturating_add(slice.len()).saturating_sub(capacity);
    for _ in 0..overflow {
        pre_roll.pop_front();
    }
    pre_roll.extend(slice.iter().copied());
}

fn set_wake_status(slot: &Mutex<String>, value: &str) {
    if let Ok(mut guard) = slot.lock() {
        *guard = value.to_owned();
    }
}

/// Run one Whisper decode with the anti-hallucination settings.
/// `prompt_tokens` are the pre-tokenized `settings.initial_prompt`.
pub fn transcribe_with_options(
    context: &WhisperContext,
    pcm: &[f32],
    settings: &DecodeSettings,
    prompt_tokens: &[i32],
) -> Result<String, &'static str> {
    let mut state = context.create_state().map_err(|_| "transcription_failed")?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    match settings.language {
        Some("en") => {} // FullParams already defaults to English.
        other => params.set_language(other),
    }
    if !prompt_tokens.is_empty() {
        params.set_tokens(prompt_tokens);
    }
    params.set_single_segment(settings.single_segment);
    params.set_suppress_blank(settings.suppress_blank);
    params.set_suppress_nst(settings.suppress_nst);
    params.set_no_speech_thold(settings.no_speech_thold);
    // Greedy, no temperature fallback: fallbacks are where "Thank you." comes from.
    params.set_temperature(0.0);
    params.set_temperature_inc(0.0);
    params.set_no_context(true);
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    let threads = thread::available_parallelism().map_or(4, |n| n.get().clamp(2, 4));
    params.set_n_threads(threads as i32);
    state
        .full(params, pcm)
        .map_err(|_| "transcription_failed")?;
    Ok(state
        .as_iter()
        .map(|segment| segment.to_string())
        .collect::<String>()
        .trim()
        .to_owned())
}
fn build_input_stream(
    device: &Device,
    config: &StreamConfig,
    sample_format: SampleFormat,
    channels: usize,
    audio_buffer: AudioBuffer,
    control: Arc<WorkerControl>,
    stream_error: Arc<AtomicBool>,
    max_buffer_samples: usize,
    buffer_overflow: Arc<AtomicBool>,
) -> Result<Stream, &'static str> {
    match sample_format {
        SampleFormat::F32 => {
            let buffer = Arc::clone(&audio_buffer);
            let ctrl = Arc::clone(&control);
            let error = Arc::clone(&stream_error);
            let overflow = Arc::clone(&buffer_overflow);
            device
                .build_input_stream(
                    config,
                    move |data: &[f32], _| {
                        append_mono(
                            &buffer,
                            downmix_f32(data, channels),
                            &ctrl.shutdown,
                            &error,
                            max_buffer_samples,
                            &overflow,
                        )
                    },
                    move |_| {
                        stream_error.store(true, Ordering::Release);
                        control.shutdown.store(true, Ordering::Release);
                    },
                    None,
                )
                .map_err(|_| "microphone_stream_unavailable")
        }
        SampleFormat::I16 => {
            let buffer = Arc::clone(&audio_buffer);
            let ctrl = Arc::clone(&control);
            let error = Arc::clone(&stream_error);
            let overflow = Arc::clone(&buffer_overflow);
            device
                .build_input_stream(
                    config,
                    move |data: &[i16], _| {
                        append_mono(
                            &buffer,
                            downmix_i16(data, channels),
                            &ctrl.shutdown,
                            &error,
                            max_buffer_samples,
                            &overflow,
                        )
                    },
                    move |_| {
                        stream_error.store(true, Ordering::Release);
                        control.shutdown.store(true, Ordering::Release);
                    },
                    None,
                )
                .map_err(|_| "microphone_stream_unavailable")
        }
        SampleFormat::U16 => {
            let buffer = Arc::clone(&audio_buffer);
            let ctrl = Arc::clone(&control);
            let error = Arc::clone(&stream_error);
            let overflow = Arc::clone(&buffer_overflow);
            device
                .build_input_stream(
                    config,
                    move |data: &[u16], _| {
                        append_mono(
                            &buffer,
                            downmix_u16(data, channels),
                            &ctrl.shutdown,
                            &error,
                            max_buffer_samples,
                            &overflow,
                        )
                    },
                    move |_| {
                        stream_error.store(true, Ordering::Release);
                        control.shutdown.store(true, Ordering::Release);
                    },
                    None,
                )
                .map_err(|_| "microphone_stream_unavailable")
        }
        _ => Err("microphone_format_unsupported"),
    }
}

fn append_mono(
    audio_buffer: &AudioBuffer,
    mut samples: Vec<f32>,
    stop_signal: &AtomicBool,
    stream_error: &AtomicBool,
    max_buffer_samples: usize,
    buffer_overflow: &AtomicBool,
) {
    match audio_buffer.lock() {
        Ok(mut buffered) => {
            if buffered.len().saturating_add(samples.len()) > max_buffer_samples {
                buffer_overflow.store(true, Ordering::Release);
                stop_signal.store(true, Ordering::Release);
            } else {
                buffered.extend_from_slice(&samples);
            }
        }
        Err(_) => {
            stream_error.store(true, Ordering::Release);
            stop_signal.store(true, Ordering::Release);
        }
    }
    samples.fill(0.0);
}

fn downmix_f32(samples: &[f32], channels: usize) -> Vec<f32> {
    samples
        .chunks_exact(channels)
        .map(|frame| frame.iter().sum::<f32>() / channels as f32)
        .collect()
}

fn downmix_i16(samples: &[i16], channels: usize) -> Vec<f32> {
    samples
        .chunks_exact(channels)
        .map(|frame| {
            frame
                .iter()
                .map(|sample| *sample as f32 / i16::MAX as f32)
                .sum::<f32>()
                / channels as f32
        })
        .collect()
}

fn downmix_u16(samples: &[u16], channels: usize) -> Vec<f32> {
    samples
        .chunks_exact(channels)
        .map(|frame| {
            frame
                .iter()
                .map(|sample| (*sample as f32 / u16::MAX as f32) * 2.0 - 1.0)
                .sum::<f32>()
                / channels as f32
        })
        .collect()
}

fn resample_linear(input: &[f32], input_rate: u32, output_rate: u32) -> Vec<f32> {
    if input_rate == output_rate {
        return input.to_vec();
    }
    if input.is_empty() || input_rate == 0 || output_rate == 0 {
        return Vec::new();
    }

    let output_len = input.len() * output_rate as usize / input_rate as usize;
    (0..output_len)
        .map(|index| {
            let source_position = index as f64 * input_rate as f64 / output_rate as f64;
            let left = source_position.floor() as usize;
            let right = (left + 1).min(input.len() - 1);
            let fraction = (source_position - left as f64) as f32;
            input[left] + (input[right] - input[left]) * fraction
        })
        .collect()
}

#[cfg(test)]
pub fn evaluate_pcm_wake_or_turn(
    model_path: &Path,
    pcm_16k: &[f32],
    wake_phrase: Option<&str>,
) -> Result<(Option<String>, Option<String>), &'static str> {
    let context = WhisperContext::new_with_params(
        model_path.to_string_lossy().as_ref(),
        WhisperContextParameters::default(),
    )
    .map_err(|_| "model_load_failed")?;
    let (raw, prompt) = WakeDecoder::default().decode(&context, pcm_16k, wake_phrase)?;
    if is_prompt_echo(&raw, &prompt) {
        return Ok((None, None));
    }
    let cleaned = clean_whisper_text(&raw);
    let wake_trailing = match_wake_phrase(&raw, wake_phrase);
    Ok((cleaned, wake_trailing))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spark_audio_payload_uses_little_endian_float32_samples() {
        let payload = encode_spark_audio(&[0.5, -0.25]);
        let mut expected = Vec::new();
        expected.extend_from_slice(&0.5f32.to_le_bytes());
        expected.extend_from_slice(&(-0.25f32).to_le_bytes());
        assert_eq!(&*payload, &expected);
    }

    #[test]
    fn wake_mode_uses_the_wake_phrase_as_initial_prompt() {
        let settings = wake_decode_settings(None);
        assert_eq!(settings.initial_prompt, "Glossary: Acuract.");
        assert_eq!(settings.initial_prompt, WAKE_PROMPT_DEFAULT);
        assert_eq!(wake_decode_settings(Some("Hey Acuract")).initial_prompt, WAKE_PROMPT_DEFAULT);
        assert_eq!(settings.language, Some("en"));
        assert!(settings.single_segment);
    }

    #[test]
    fn real_wake_speech_is_never_mistaken_for_a_prompt_echo() {
        assert!(!is_prompt_echo("Hey Acuract.", WAKE_PROMPT_DEFAULT));
        assert!(!is_prompt_echo("Hey Acuract, what should we ask next?", WAKE_PROMPT_DEFAULT));
        assert!(!is_prompt_echo("Hey accurate", WAKE_PROMPT_DEFAULT));
        assert!(is_prompt_echo("Glossary: Acuract.", WAKE_PROMPT_DEFAULT));
        assert!(is_prompt_echo("AskOrAct clinical assistant.", TURN_PROMPT));
    }

    #[test]
    fn turn_mode_follows_the_chosen_speech_language() {
        let zh = turn_decode_settings_for(SPEECH_LANGUAGE_ZH);
        assert_eq!(zh.language, Some("zh"));
        assert!(zh.initial_prompt.is_empty());
        assert_eq!(turn_decode_settings_for(SPEECH_LANGUAGE_FR).language, Some("fr"));
        assert_eq!(turn_decode_settings_for(SPEECH_LANGUAGE_EN).language, Some("en"));
        assert_eq!(whisper_language(99), "en");
    }

    #[test]
    fn turn_mode_uses_the_product_prompt_and_pinned_english() {
        let settings = turn_decode_settings();
        assert_eq!(settings.initial_prompt, "AskOrAct clinical assistant.");
        // Short interim clips need a pinned language; auto-detect often returns empty.
        assert_eq!(settings.language, Some("en"));
        assert!(settings.single_segment);
    }

    #[test]
    fn decode_settings_suppress_silence_hallucinations() {
        for settings in [wake_decode_settings(None), turn_decode_settings()] {
            assert!(settings.suppress_blank);
            assert!(settings.suppress_nst);
            assert!(
                (0.4..=0.7).contains(&settings.no_speech_thold),
                "no_speech_thold {} should drop silence without eating quiet speech",
                settings.no_speech_thold
            );
        }
        // Turn interim decode is slightly more willing to keep quiet speech.
        assert!(turn_decode_settings().no_speech_thold <= wake_decode_settings(None).no_speech_thold);
    }

    #[test]
    fn custom_wake_phrase_prompt_is_sanitized_and_capped() {
        assert_eq!(wake_initial_prompt(Some("Computer")), "Glossary: Computer.");
        assert_eq!(wake_initial_prompt(Some("  ")), WAKE_PROMPT_DEFAULT);
        let nasty = wake_initial_prompt(Some("Hey\0 Robot\n\tnow"));
        assert!(!nasty.contains('\0'));
        assert!(!nasty.contains('\n'));
        let long = wake_initial_prompt(Some(&"x".repeat(500)));
        assert!(long.chars().count() <= MAX_PROMPT_CHARS);
        assert_eq!(sanitize_prompt("a\0b"), "a b");
    }

    #[test]
    fn resamples_to_whisper_rate() {
        let input = vec![0.0, 1.0, 0.0, -1.0];
        let result = resample_linear(&input, 32_000, 16_000);

        assert_eq!(result.len(), 2);
        assert_eq!(result[0], 0.0);
        assert_eq!(result[1], 0.0);
    }

    #[test]
    fn preserves_samples_when_rates_match() {
        let input = vec![0.25, -0.5];
        assert_eq!(resample_linear(&input, 16_000, 16_000), input);
    }

    #[test]
    fn downmixes_stereo_to_mono() {
        assert_eq!(downmix_f32(&[1.0, -1.0, 0.5, 0.5], 2), vec![0.0, 0.5]);
    }

    #[test]
    fn pre_roll_retains_latest_samples_up_to_capacity() {
        let mut ring = VecDeque::with_capacity(4);
        push_pre_roll(&mut ring, &[1.0, 2.0, 3.0], 4);
        push_pre_roll(&mut ring, &[4.0, 5.0, 6.0], 4);
        let collected: Vec<f32> = ring.into_iter().collect();
        assert_eq!(collected, vec![3.0, 4.0, 5.0, 6.0]);
    }

    #[test]
    fn silence_is_blocked_by_vad_and_filtered_if_whisper_hallucinates() {
        // If ggml-tiny.bin is installed locally, verify real Whisper inference
        // on 1.5s of quiet ambient noise produces no accepted transcript or wake.
        let Ok(appdata) = std::env::var("APPDATA") else {
            return;
        };
        let model = std::path::PathBuf::from(appdata)
            .join("com.askoract.desktop")
            .join("ggml-tiny.bin");
        if !model.is_file() {
            return;
        }
        let quiet = vec![0.0002_f32; 16_000 * 2];
        let mut vad = VadGate::new(3);
        assert!(!vad.observe(&quiet[..1600]).0);
        let (cleaned, wake) = evaluate_pcm_wake_or_turn(&model, &quiet, None).expect("whisper ok");
        assert_eq!(cleaned, None);
        assert_eq!(wake, None);
    }

    fn read_pcm16_wav_16k(path: &std::path::Path) -> Option<Vec<f32>> {
        let bytes = std::fs::read(path).ok()?;
        let data_pos = bytes.windows(4).position(|w| w == b"data")?;
        if data_pos + 8 > bytes.len() {
            return None;
        }
        let size = u32::from_le_bytes(bytes[data_pos + 4..data_pos + 8].try_into().ok()?) as usize;
        let payload = bytes.get(data_pos + 8..bytes.len().min(data_pos + 8 + size))?;
        Some(
            payload
                .chunks_exact(2)
                .map(|pair| i16::from_le_bytes([pair[0], pair[1]]) as f32 / i16::MAX as f32)
                .collect(),
        )
    }

    #[test]
    fn real_whisper_wake_pipeline_detects_synthesized_wake_wav_when_present() {
        let (Ok(appdata), Ok(temp)) = (std::env::var("APPDATA"), std::env::var("TEMP")) else {
            return;
        };
        let model = std::path::PathBuf::from(appdata)
            .join("com.askoract.desktop")
            .join("ggml-tiny.bin");
        // Optional live probes for "Hey Acuract" (Ah-KYUR-akt). Drop
        // acuract_wake_probe{1,2}.wav under %TEMP% to exercise ggml-tiny end-to-end.
        let wav1 = std::path::PathBuf::from(&temp).join("acuract_wake_probe1.wav");
        let wav2 = std::path::PathBuf::from(&temp).join("acuract_wake_probe2.wav");
        if !model.is_file() || !wav1.is_file() || !wav2.is_file() {
            return;
        }
        let pcm1 = read_pcm16_wav_16k(&wav1).expect("wav1");
        let pcm2 = read_pcm16_wav_16k(&wav2).expect("wav2");
        let mut vad = VadGate::new(3);
        assert!(pcm1.chunks(1600).any(|c| vad.observe(c).0), "vad triggers on speech");
        let (cleaned1, wake1) = evaluate_pcm_wake_or_turn(&model, &pcm1, None).expect("whisper1");
        let (cleaned2, wake2) = evaluate_pcm_wake_or_turn(&model, &pcm2, None).expect("whisper2");
        eprintln!("probe1 cleaned={cleaned1:?} wake={wake1:?}");
        eprintln!("probe2 cleaned={cleaned2:?} wake={wake2:?}");
        assert!(wake1.is_some(), "expected wake1 match, got {cleaned1:?}");
        assert!(wake2.is_some(), "expected wake2 match, got {cleaned2:?}");
    }
}
