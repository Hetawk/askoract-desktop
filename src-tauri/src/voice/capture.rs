use std::{
    collections::VecDeque,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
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
    AudioProbe, WorkerControl, emit_level, emit_state, emit_transcript, emit_turn_ended,
    emit_wake_triggered,
    filter::{VadGate, clean_whisper_text, match_wake_phrase, rms_to_meter_level},
};

pub const MODE_WAKE: u8 = 0;
pub const MODE_TURN: u8 = 1;

const SAMPLE_RATE: u32 = 16_000;
const MAX_QUEUED_SECONDS: usize = 30;
const TICK_MS: u64 = 100;
const PRE_ROLL_MS: usize = 350;
const WAKE_HANGOVER_FRAMES: usize = 4;
const WAKE_SILENCE_CHUNKS: usize = 3;
const WAKE_MIN_MS: usize = 450;
const WAKE_MAX_MS: usize = 2_200;
const WAKE_OVERLAP_MS: usize = 550;
const TURN_CHUNK_SILENCE_CHUNKS: usize = 6;
const TURN_MIN_CHUNK_MS: usize = 450;
const TURN_MAX_CHUNK_MS: usize = 5_000;
const TURN_AUTO_END_SILENCE_MS: u64 = 2_400;
const TURN_IDLE_TIMEOUT_MS: u64 = 10_000;

type AudioBuffer = Arc<Mutex<Zeroizing<Vec<f32>>>>;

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

    let context = WhisperContext::new_with_params(
        model_path.to_string_lossy().as_ref(),
        WhisperContextParameters::default(),
    )
    .map_err(|_| "model_load_failed")?;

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

    let mut turn_segment = Zeroizing::new(Vec::<f32>::new());
    let mut turn_segment_has_speech = false;
    let mut turn_silence_ticks: usize = 0;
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

        let (speech_active, _rms, level) = if tick_samples.is_empty() {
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
            turn_segment.clear();
            turn_segment.extend(pre_roll.iter().copied());
            turn_segment_has_speech = speech_active;
            turn_silence_ticks = 0;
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
                &mut turn_segment,
                turn_segment_has_speech,
                turn_min_samples,
                sample_rate,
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
                wake_had_speech = false;
                wake_silence_ticks = 0;

                if hit_max && segment.len() > wake_overlap_samples {
                    pre_roll.clear();
                    for sample in &segment[segment.len() - wake_overlap_samples..] {
                        pre_roll.push_back(*sample);
                    }
                }

                let pcm = Zeroizing::new(resample_linear(&segment, sample_rate, SAMPLE_RATE));
                let raw_text = transcribe_with_options(&context, &pcm, Some("en"), true)?;
                let phrase = control
                    .wake_phrase
                    .lock()
                    .ok()
                    .map(|p| p.clone())
                    .filter(|p| !p.trim().is_empty());

                if let Some(trailing) = match_wake_phrase(&raw_text, phrase.as_deref()) {
                    pre_roll.clear();
                    vad.reset_hangover();
                    control.mode.store(MODE_TURN, Ordering::Release);
                    current_mode = MODE_TURN;
                    last_reported_wake_state = "active_turn";
                    set_wake_status(wake_status_slot, "active_turn");
                    turn_segment.clear();
                    turn_segment_has_speech = false;
                    turn_silence_ticks = 0;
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
            }

            push_pre_roll(&mut pre_roll, &tick_samples, pre_roll_cap);
        } else {
            // MODE_TURN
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
                transcribe_turn_chunk(app, &context, &segment, sample_rate)?;
            }

            let auto_end_silence = heard_any_turn_speech
                && !turn_segment_has_speech
                && last_speech_at
                    .is_some_and(|t| t.elapsed() >= Duration::from_millis(TURN_AUTO_END_SILENCE_MS));
            let idle_timeout = !heard_any_turn_speech
                && !turn_segment_has_speech
                && turn_started_at.elapsed() >= Duration::from_millis(TURN_IDLE_TIMEOUT_MS);

            if auto_end_silence || idle_timeout {
                finish_turn(
                    app,
                    &context,
                    &mut turn_segment,
                    turn_segment_has_speech,
                    turn_min_samples,
                    sample_rate,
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
            &mut turn_segment,
            turn_segment_has_speech,
            turn_min_samples,
            sample_rate,
        );
    }

    drop(stream);
    set_wake_status(wake_status_slot, "stopped");
    Ok(())
}

fn finish_turn(
    app: &tauri::AppHandle,
    context: &WhisperContext,
    turn_segment: &mut Zeroizing<Vec<f32>>,
    turn_segment_has_speech: bool,
    min_samples: usize,
    sample_rate: u32,
) -> Result<(), &'static str> {
    let remaining = Zeroizing::new(std::mem::take(&mut **turn_segment));
    if turn_segment_has_speech && remaining.len() >= min_samples {
        transcribe_turn_chunk(app, context, &remaining, sample_rate)?;
    }
    emit_turn_ended(app)
}

fn transcribe_turn_chunk(
    app: &tauri::AppHandle,
    context: &WhisperContext,
    samples: &[f32],
    sample_rate: u32,
) -> Result<(), &'static str> {
    emit_state(app, "transcribing")?;
    let pcm = Zeroizing::new(resample_linear(samples, sample_rate, SAMPLE_RATE));
    let raw = transcribe_with_options(context, &pcm, None, false)?;
    if let Some(clean) = clean_whisper_text(&raw) {
        emit_transcript(app, clean)?;
    } else {
        emit_state(app, "listening")?;
    }
    Ok(())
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

pub fn transcribe_with_options(
    context: &WhisperContext,
    pcm: &[f32],
    language: Option<&str>,
    single_segment: bool,
) -> Result<String, &'static str> {
    let mut state = context.create_state().map_err(|_| "transcription_failed")?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    if let Some(lang) = language {
        if lang != "en" {
            params.set_language(Some(lang));
        }
    } else {
        params.set_language(None);
    }
    params.set_single_segment(single_segment);
    params.set_suppress_blank(true);
    params.set_suppress_nst(true);
    params.set_no_speech_thold(0.6);
    params.set_no_context(true);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    params.set_n_threads(4);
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
    let raw = transcribe_with_options(&context, pcm_16k, Some("en"), true)?;
    let cleaned = clean_whisper_text(&raw);
    let wake_trailing = match_wake_phrase(&raw, wake_phrase);
    Ok((cleaned, wake_trailing))
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let wav1 = std::path::PathBuf::from(&temp).join("askoract_wake_probe1.wav");
        let wav2 = std::path::PathBuf::from(&temp).join("askoract_wake_probe2.wav");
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
