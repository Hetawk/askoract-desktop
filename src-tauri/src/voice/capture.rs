use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::Duration,
};

use cpal::{
    Device, SampleFormat, Stream, StreamConfig,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};
use zeroize::Zeroizing;

use super::{emit_state, emit_transcript};

const SAMPLE_RATE: u32 = 16_000;
const TRANSCRIPTION_CHUNK_SECONDS: usize = 5;
const MAX_QUEUED_SECONDS: usize = 30;

type AudioBuffer = Arc<Mutex<Zeroizing<Vec<f32>>>>;

pub fn run_capture(
    app: &tauri::AppHandle,
    model_path: &std::path::Path,
    stop_signal: &Arc<AtomicBool>,
) -> Result<(), &'static str> {
    let context = WhisperContext::new_with_params(
        model_path.to_string_lossy().as_ref(),
        WhisperContextParameters::default(),
    )
    .map_err(|_| "model_load_failed")?;

    let host = cpal::default_host();
    let device = host
        .default_input_device()
        .ok_or("microphone_unavailable")?;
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

    let max_queued_samples = sample_rate as usize * MAX_QUEUED_SECONDS;
    let audio_buffer = Arc::new(Mutex::new(Zeroizing::new(Vec::with_capacity(
        max_queued_samples,
    ))));
    let stream_error = Arc::new(AtomicBool::new(false));
    let buffer_overflow = Arc::new(AtomicBool::new(false));
    let stream = build_input_stream(
        &device,
        &config,
        sample_format,
        channels,
        Arc::clone(&audio_buffer),
        Arc::clone(stop_signal),
        Arc::clone(&stream_error),
        max_queued_samples,
        Arc::clone(&buffer_overflow),
    )?;
    stream.play().map_err(|_| "microphone_permission_denied")?;
    emit_state(app, "listening")?;

    let chunk_size = sample_rate as usize * TRANSCRIPTION_CHUNK_SECONDS;
    while !stop_signal.load(Ordering::Acquire) {
        thread::sleep(Duration::from_millis(100));
        if buffer_overflow.load(Ordering::Acquire) {
            stop_signal.store(true, Ordering::Release);
            return Err("transcription_overloaded");
        }
        if stream_error.load(Ordering::Acquire) {
            stop_signal.store(true, Ordering::Release);
            return Err("microphone_capture_failed");
        }

        let chunk = {
            let mut buffered = audio_buffer
                .lock()
                .map_err(|_| "audio_buffer_unavailable")?;
            if buffered.len() < chunk_size {
                None
            } else {
                Some(std::mem::take(&mut **buffered))
            }
        };
        if let Some(samples) = chunk {
            transcribe_and_emit(app, &context, samples, sample_rate)?;
        }
    }

    let remaining = {
        let mut buffered = audio_buffer
            .lock()
            .map_err(|_| "audio_buffer_unavailable")?;
        Some(std::mem::take(&mut **buffered))
    };
    if let Some(samples) = remaining {
        if samples.len() >= sample_rate as usize {
            transcribe_and_emit(app, &context, samples, sample_rate)?;
        }
    }

    drop(stream);
    Ok(())
}

fn build_input_stream(
    device: &Device,
    config: &StreamConfig,
    sample_format: SampleFormat,
    channels: usize,
    audio_buffer: AudioBuffer,
    stop_signal: Arc<AtomicBool>,
    stream_error: Arc<AtomicBool>,
    max_buffer_samples: usize,
    buffer_overflow: Arc<AtomicBool>,
) -> Result<Stream, &'static str> {
    match sample_format {
        SampleFormat::F32 => {
            let buffer = Arc::clone(&audio_buffer);
            let stop = Arc::clone(&stop_signal);
            let error = Arc::clone(&stream_error);
            let overflow = Arc::clone(&buffer_overflow);
            device
                .build_input_stream(
                    config,
                    move |data: &[f32], _| {
                        append_mono(
                            &buffer,
                            downmix_f32(data, channels),
                            &stop,
                            &error,
                            max_buffer_samples,
                            &overflow,
                        )
                    },
                    move |_| {
                        stream_error.store(true, Ordering::Release);
                        stop_signal.store(true, Ordering::Release);
                    },
                    None,
                )
                .map_err(|_| "microphone_stream_unavailable")
        }
        SampleFormat::I16 => {
            let buffer = Arc::clone(&audio_buffer);
            let stop = Arc::clone(&stop_signal);
            let error = Arc::clone(&stream_error);
            let overflow = Arc::clone(&buffer_overflow);
            device
                .build_input_stream(
                    config,
                    move |data: &[i16], _| {
                        append_mono(
                            &buffer,
                            downmix_i16(data, channels),
                            &stop,
                            &error,
                            max_buffer_samples,
                            &overflow,
                        )
                    },
                    move |_| {
                        stream_error.store(true, Ordering::Release);
                        stop_signal.store(true, Ordering::Release);
                    },
                    None,
                )
                .map_err(|_| "microphone_stream_unavailable")
        }
        SampleFormat::U16 => {
            let buffer = Arc::clone(&audio_buffer);
            let stop = Arc::clone(&stop_signal);
            let error = Arc::clone(&stream_error);
            let overflow = Arc::clone(&buffer_overflow);
            device
                .build_input_stream(
                    config,
                    move |data: &[u16], _| {
                        append_mono(
                            &buffer,
                            downmix_u16(data, channels),
                            &stop,
                            &error,
                            max_buffer_samples,
                            &overflow,
                        )
                    },
                    move |_| {
                        stream_error.store(true, Ordering::Release);
                        stop_signal.store(true, Ordering::Release);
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

fn transcribe_and_emit(
    app: &tauri::AppHandle,
    context: &WhisperContext,
    samples: Vec<f32>,
    sample_rate: u32,
) -> Result<(), &'static str> {
    let samples = Zeroizing::new(samples);
    emit_state(app, "transcribing")?;
    let pcm = Zeroizing::new(resample_linear(&samples, sample_rate, SAMPLE_RATE));
    let text = transcribe(context, &pcm)?;
    if !text.is_empty() {
        emit_transcript(app, text)?;
    }
    emit_state(app, "listening")
}

fn transcribe(context: &WhisperContext, pcm: &[f32]) -> Result<String, &'static str> {
    let mut state = context.create_state().map_err(|_| "transcription_failed")?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(None);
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
}
