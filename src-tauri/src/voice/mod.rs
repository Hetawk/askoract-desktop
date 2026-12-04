mod capture;
pub mod filter;
mod model;

use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, AtomicU8, Ordering},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use std::time::Duration;

use capture::{MODE_TURN, MODE_WAKE};

pub const SPEECH_INPUT_TINY: u8 = 0;
pub const SPEECH_INPUT_SPARK: u8 = 1;
pub const SPEECH_LANGUAGE_EN: u8 = 0;
pub const SPEECH_LANGUAGE_FR: u8 = 1;
pub const SPEECH_LANGUAGE_ZH: u8 = 2;
const SPARK_VOICE_BASE_URL: &str = "http://127.0.0.1:18802";

pub struct WorkerControl {
    pub mode: AtomicU8,
    pub wake_paused: AtomicBool,
    pub keep_wake_alive: AtomicBool,
    pub shutdown: AtomicBool,
    pub wake_phrase: Mutex<String>,
    pub speech_input_model: Arc<AtomicU8>,
    pub speech_language: Arc<AtomicU8>,
}

impl WorkerControl {
    fn new(
        initial_mode: u8,
        keep_wake_alive: bool,
        wake_phrase: String,
        speech_input_model: Arc<AtomicU8>,
        speech_language: Arc<AtomicU8>,
    ) -> Self {
        Self {
            mode: AtomicU8::new(initial_mode),
            wake_paused: AtomicBool::new(false),
            keep_wake_alive: AtomicBool::new(keep_wake_alive),
            shutdown: AtomicBool::new(false),
            wake_phrase: Mutex::new(wake_phrase),
            speech_input_model,
            speech_language,
        }
    }
}

#[derive(Clone)]
pub struct VoiceCaptureState {
    worker: Arc<Mutex<Option<Arc<WorkerControl>>>>,
    last_error: Arc<Mutex<Option<String>>>,
    device_name: Arc<Mutex<Option<String>>>,
    wake_status: Arc<Mutex<String>>,
    speech_input_model: Arc<AtomicU8>,
    speech_language: Arc<AtomicU8>,
}

impl Default for VoiceCaptureState {
    fn default() -> Self {
        Self {
            worker: Arc::new(Mutex::new(None)),
            last_error: Arc::new(Mutex::new(None)),
            device_name: Arc::new(Mutex::new(None)),
            wake_status: Arc::new(Mutex::new("stopped".to_owned())),
            speech_input_model: Arc::new(AtomicU8::new(SPEECH_INPUT_TINY)),
            speech_language: Arc::new(AtomicU8::new(SPEECH_LANGUAGE_EN)),
        }
    }
}

pub struct AudioProbe {
    pub available: bool,
    pub device_name: Option<String>,
    pub error_code: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDiagnostics {
    pub mic_available: bool,
    pub mic_device_name: Option<String>,
    pub mic_error: Option<String>,
    pub model_installed: bool,
    pub model_filename: &'static str,
    pub wake_engine: &'static str,
    pub wake_state: String,
    pub last_error: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct VoiceLevelEvent {
    level: u8,
    speech_active: bool,
    device_name: String,
    wake_state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    error_code: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct VoiceHeardEvent {
    text: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct VoiceUpdate {
    state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error_code: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    progress: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    wake_triggered: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    turn_ended: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    partial: Option<bool>,
}

impl VoiceUpdate {
    fn state(state: &'static str) -> Self {
        Self {
            state,
            text: None,
            error_code: None,
            progress: None,
            wake_triggered: None,
            turn_ended: None,
            partial: None,
        }
    }

    fn model_progress(progress: u8) -> Self {
        Self {
            state: "installing_model",
            text: None,
            error_code: None,
            progress: Some(progress),
            wake_triggered: None,
            turn_ended: None,
            partial: None,
        }
    }

    fn transcript(text: String) -> Self {
        Self {
            state: "listening",
            text: Some(text),
            error_code: None,
            progress: None,
            wake_triggered: None,
            turn_ended: None,
            partial: None,
        }
    }

    /// Interim text for the chunk still being spoken; replaced by the next
    /// partial and superseded by the final `transcript` for that chunk.
    fn partial_transcript(text: String) -> Self {
        Self {
            state: "listening",
            text: Some(text),
            error_code: None,
            progress: None,
            wake_triggered: None,
            turn_ended: None,
            partial: Some(true),
        }
    }

    fn wake_triggered(trailing_text: Option<String>) -> Self {
        Self {
            state: "listening",
            text: trailing_text,
            error_code: None,
            progress: None,
            wake_triggered: Some(true),
            turn_ended: None,
            partial: None,
        }
    }

    fn turn_ended() -> Self {
        Self {
            state: "idle",
            text: None,
            error_code: None,
            progress: None,
            wake_triggered: None,
            turn_ended: Some(true),
            partial: None,
        }
    }

    fn error(error_code: &'static str) -> Self {
        Self {
            state: "error",
            text: None,
            error_code: Some(error_code),
            progress: None,
            wake_triggered: None,
            turn_ended: None,
            partial: None,
        }
    }
}

fn emit_update(app: &AppHandle, update: VoiceUpdate) -> Result<(), &'static str> {
    app.emit("voice-update", update)
        .map_err(|_| "event_delivery_failed")
}

pub(super) fn emit_level(
    app: &AppHandle,
    level: u8,
    speech_active: bool,
    device_name: &str,
    wake_state: &str,
    error_code: Option<&str>,
) -> Result<(), &'static str> {
    app.emit(
        "voice-level",
        VoiceLevelEvent {
            level,
            speech_active,
            device_name: device_name.to_owned(),
            wake_state: wake_state.to_owned(),
            error_code: error_code.map(str::to_owned),
        },
    )
    .map_err(|_| "event_delivery_failed")
}

fn model_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|_| "app_data_unavailable".to_owned())?
        .join(model::MODEL_FILENAME);
    Ok(path)
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SparkVoice {
    pub id: String,
    pub language: String,
}

#[derive(Deserialize)]
struct SparkVoiceModelsResponse {
    speech_to_text: String,
    text_to_speech: String,
    voices: Vec<SparkVoice>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SparkVoiceModels {
    pub speech_to_text: String,
    pub text_to_speech: String,
    pub voices: Vec<SparkVoice>,
}

#[tauri::command]
pub async fn get_spark_voice_models() -> Result<SparkVoiceModels, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let client = reqwest::blocking::Client::builder()
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(5))
            .build()
            .map_err(|_| "spark_voice_client_failed".to_owned())?;
        let response = client
            .get(format!("{SPARK_VOICE_BASE_URL}/v1/models"))
            .send()
            .map_err(|error| {
                if error.is_timeout() {
                    "spark_voice_timeout".to_owned()
                } else {
                    "spark_voice_unavailable".to_owned()
                }
            })?
            .error_for_status()
            .map_err(|_| "spark_voice_unavailable".to_owned())?;
        let body = response
            .bytes()
            .map_err(|_| "spark_voice_invalid_response".to_owned())?;
        let models: SparkVoiceModelsResponse = serde_json::from_slice(&body)
            .map_err(|_| "spark_voice_invalid_response".to_owned())?;
        Ok(SparkVoiceModels {
            speech_to_text: models.speech_to_text,
            text_to_speech: models.text_to_speech,
            voices: models.voices,
        })
    })
    .await
    .map_err(|_| "spark_voice_worker_failed".to_owned())?
}

#[tauri::command]
pub async fn synthesize_spark_speech(text: String, voice: String) -> Result<Vec<u8>, String> {
    if text.trim().is_empty() || text.chars().count() > 4_000 {
        return Err("spark_speech_text_invalid".to_owned());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let body = serde_json::to_vec(&serde_json::json!({ "text": text, "voice": voice }))
            .map_err(|_| "spark_speech_request_invalid".to_owned())?;
        let client = reqwest::blocking::Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(90))
            .build()
            .map_err(|_| "spark_voice_client_failed".to_owned())?;
        let response = client
            .post(format!("{SPARK_VOICE_BASE_URL}/v1/audio/speech"))
            .header("Content-Type", "application/json")
            .body(body)
            .send()
            .map_err(|error| {
                if error.is_timeout() {
                    "spark_speech_timeout".to_owned()
                } else {
                    "spark_voice_unavailable".to_owned()
                }
            })?
            .error_for_status()
            .map_err(|_| "spark_speech_failed".to_owned())?;
        let is_wav = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.starts_with("audio/wav"));
        if !is_wav {
            return Err("spark_speech_invalid_response".to_owned());
        }
        let bytes = response
            .bytes()
            .map_err(|_| "spark_speech_invalid_response".to_owned())?;
        if bytes.is_empty() || bytes.len() > 8 * 1024 * 1024 {
            return Err("spark_speech_invalid_response".to_owned());
        }
        Ok(bytes.to_vec())
    })
    .await
    .map_err(|_| "spark_voice_worker_failed".to_owned())?
}

fn speech_input_model_code(value: &str) -> Result<u8, String> {
    match value {
        "whisper-tiny" => Ok(SPEECH_INPUT_TINY),
        "whisper-base-spark" => Ok(SPEECH_INPUT_SPARK),
        _ => Err("speech_input_model_invalid".to_owned()),
    }
}

fn speech_language_code(value: &str) -> Result<u8, String> {
    match value {
        "en" => Ok(SPEECH_LANGUAGE_EN),
        "fr" => Ok(SPEECH_LANGUAGE_FR),
        "zh-CN" => Ok(SPEECH_LANGUAGE_ZH),
        _ => Err("speech_language_invalid".to_owned()),
    }
}

fn set_speech_preferences(
    state: &VoiceCaptureState,
    speech_input_model: Option<&str>,
    speech_language: Option<&str>,
) -> Result<(), String> {
    let model = speech_input_model
        .map(speech_input_model_code)
        .transpose()?
        .unwrap_or_else(|| state.speech_input_model.load(Ordering::Acquire));
    let language = speech_language
        .map(speech_language_code)
        .transpose()?
        .unwrap_or_else(|| state.speech_language.load(Ordering::Acquire));
    state.speech_input_model.store(model, Ordering::Release);
    state.speech_language.store(language, Ordering::Release);
    Ok(())
}

#[tauri::command]
pub fn set_speech_input_preferences(
    state: State<'_, VoiceCaptureState>,
    speech_input_model: String,
    speech_language: String,
) -> Result<(), String> {
    set_speech_preferences(
        &state,
        Some(&speech_input_model),
        Some(&speech_language),
    )
}

fn spawn_worker(
    app: AppHandle,
    state: &VoiceCaptureState,
    model_path: std::path::PathBuf,
    control: Arc<WorkerControl>,
    initial_mode: u8,
) {
    let worker_slot = Arc::clone(&state.worker);
    let last_error_slot = Arc::clone(&state.last_error);
    let device_slot = Arc::clone(&state.device_name);
    let wake_status_slot = Arc::clone(&state.wake_status);

    if let Ok(mut err) = last_error_slot.lock() {
        *err = None;
    }

    let worker_control = Arc::clone(&control);
    tauri::async_runtime::spawn_blocking(move || {
        let result = capture::run_voice_worker(
            &app,
            &model_path,
            &worker_control,
            initial_mode,
            &device_slot,
            &wake_status_slot,
        );
        worker_control.shutdown.store(true, Ordering::Release);
        if let Ok(mut guard) = worker_slot.lock() {
            if guard
                .as_ref()
                .is_some_and(|current| Arc::ptr_eq(current, &worker_control))
            {
                *guard = None;
            }
        }
        if let Err(error_code) = result {
            if let Ok(mut err) = last_error_slot.lock() {
                *err = Some(error_code.to_owned());
            }
            if let Ok(mut status) = wake_status_slot.lock() {
                *status = "unavailable".to_owned();
            }
            let device = device_slot
                .lock()
                .ok()
                .and_then(|d| d.clone())
                .unwrap_or_default();
            let _ = emit_level(&app, 0, false, &device, "unavailable", Some(error_code));
            let _ = emit_update(&app, VoiceUpdate::error(error_code));
        } else {
            if let Ok(mut status) = wake_status_slot.lock() {
                *status = "stopped".to_owned();
            }
            // Tell the UI the mic is no longer open (e.g. Direct talk after a turn).
            let device = device_slot
                .lock()
                .ok()
                .and_then(|d| d.clone())
                .unwrap_or_default();
            let _ = emit_level(&app, 0, false, &device, "stopped", None);
            let _ = emit_update(&app, VoiceUpdate::state("idle"));
        }
    });
}

#[tauri::command]
pub fn has_local_whisper_model(app: AppHandle) -> Result<bool, String> {
    let path = model_path(&app)?;
    Ok(model::is_model_file_present(&path))
}

#[tauri::command]
pub async fn install_local_whisper_model(app: AppHandle) -> Result<(), String> {
    let path = model_path(&app)?;
    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        model::install_model(&path, |progress| {
            emit_update(&progress_app, VoiceUpdate::model_progress(progress)).map_err(str::to_owned)
        })
    })
    .await
    .map_err(|_| "model_install_worker_failed".to_owned())?
}

#[tauri::command]
pub fn start_wake_listening(
    app: AppHandle,
    state: State<'_, VoiceCaptureState>,
    wake_phrase: Option<String>,
    speech_input_model: Option<String>,
    speech_language: Option<String>,
) -> Result<(), String> {
    let model_path = model_path(&app)?;
    if !model::is_model_file_present(&model_path) {
        if let Ok(mut status) = state.wake_status.lock() {
            *status = "unavailable".to_owned();
        }
        return Err("model_missing".to_owned());
    }
    set_speech_preferences(
        &state,
        speech_input_model.as_deref(),
        speech_language.as_deref(),
    )?;

    let phrase = wake_phrase
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| filter::DEFAULT_WAKE_PHRASE.to_owned());

    let mut current = state
        .worker
        .lock()
        .map_err(|_| "voice_state_unavailable".to_owned())?;
    if let Some(existing) = current.as_ref() {
        if !existing.shutdown.load(Ordering::Acquire) {
            if let Ok(mut p) = existing.wake_phrase.lock() {
                *p = phrase;
            }
            existing.keep_wake_alive.store(true, Ordering::Release);
            existing.wake_paused.store(false, Ordering::Release);
            return Ok(());
        }
    }

    let control = Arc::new(WorkerControl::new(
        MODE_WAKE,
        true,
        phrase,
        Arc::clone(&state.speech_input_model),
        Arc::clone(&state.speech_language),
    ));
    *current = Some(Arc::clone(&control));
    drop(current);

    spawn_worker(app, &state, model_path, control, MODE_WAKE);
    Ok(())
}

#[tauri::command]
pub fn stop_wake_listening(state: State<'_, VoiceCaptureState>) -> Result<(), String> {
    let current = state
        .worker
        .lock()
        .map_err(|_| "voice_state_unavailable".to_owned())?;
    if let Some(control) = current.as_ref() {
        control.keep_wake_alive.store(false, Ordering::Release);
        if control.mode.load(Ordering::Acquire) == MODE_WAKE {
            control.shutdown.store(true, Ordering::Release);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_wake_paused(state: State<'_, VoiceCaptureState>, paused: bool) -> Result<(), String> {
    let current = state
        .worker
        .lock()
        .map_err(|_| "voice_state_unavailable".to_owned())?;
    if let Some(control) = current.as_ref() {
        control.wake_paused.store(paused, Ordering::Release);
    }
    Ok(())
}

#[tauri::command]
pub fn start_voice_capture(
    app: AppHandle,
    state: State<'_, VoiceCaptureState>,
    speech_input_model: Option<String>,
    speech_language: Option<String>,
) -> Result<(), String> {
    let model_path = model_path(&app)?;
    if !model::is_model_file_present(&model_path) {
        return Err("model_missing".to_owned());
    }
    set_speech_preferences(
        &state,
        speech_input_model.as_deref(),
        speech_language.as_deref(),
    )?;

    let mut current = state
        .worker
        .lock()
        .map_err(|_| "voice_state_unavailable".to_owned())?;
    if let Some(existing) = current.as_ref() {
        if !existing.shutdown.load(Ordering::Acquire) {
            if existing.mode.load(Ordering::Acquire) == MODE_TURN {
                return Err("voice_session_already_active".to_owned());
            }
            // Talk / follow-up must capture immediately even if the UI had
            // paused wake for TTS or feedback loading.
            existing.wake_paused.store(false, Ordering::Release);
            existing.mode.store(MODE_TURN, Ordering::Release);
            return Ok(());
        }
    }

    let control = Arc::new(WorkerControl::new(
        MODE_TURN,
        false,
        filter::DEFAULT_WAKE_PHRASE.to_owned(),
        Arc::clone(&state.speech_input_model),
        Arc::clone(&state.speech_language),
    ));
    *current = Some(Arc::clone(&control));
    drop(current);

    spawn_worker(app, &state, model_path, control, MODE_TURN);
    Ok(())
}

#[tauri::command]
pub fn stop_voice_capture(state: State<'_, VoiceCaptureState>) -> Result<(), String> {
    let current = state
        .worker
        .lock()
        .map_err(|_| "voice_state_unavailable".to_owned())?;
    if let Some(control) = current.as_ref() {
        if control.keep_wake_alive.load(Ordering::Acquire) {
            control.mode.store(MODE_WAKE, Ordering::Release);
        } else {
            control.shutdown.store(true, Ordering::Release);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_audio_diagnostics(
    app: AppHandle,
    state: State<'_, VoiceCaptureState>,
) -> Result<AudioDiagnostics, String> {
    let probe = capture::probe_default_input_device();
    let installed = model_path(&app)
        .map(|p| model::is_model_file_present(&p))
        .unwrap_or(false);
    let active_device = probe.device_name.or_else(|| {
        state
            .device_name
            .lock()
            .ok()
            .and_then(|d| d.clone())
    });
    let wake_state = if !installed || !probe.available {
        "unavailable".to_owned()
    } else {
        state
            .wake_status
            .lock()
            .map(|s| s.clone())
            .unwrap_or_else(|_| "stopped".to_owned())
    };
    let last_error = state
        .last_error
        .lock()
        .ok()
        .and_then(|e| e.clone())
        .or(probe.error_code.clone());

    Ok(AudioDiagnostics {
        mic_available: probe.available,
        mic_device_name: active_device,
        mic_error: probe.error_code,
        model_installed: installed,
        model_filename: model::MODEL_FILENAME,
        wake_engine: if installed && probe.available {
            "local-whisper"
        } else {
            "unavailable"
        },
        wake_state,
        last_error,
    })
}

pub fn privacy_settings_uri(target: &str) -> Option<&'static str> {
    #[cfg(target_os = "windows")]
    {
        match target {
            "camera" => Some("ms-settings:privacy-webcam"),
            "microphone" => Some("ms-settings:privacy-microphone"),
            _ => None,
        }
    }
    #[cfg(target_os = "macos")]
    {
        match target {
            "camera" => Some("x-apple.systempreferences:com.apple.preference.security?Privacy_Camera"),
            "microphone" => {
                Some("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone")
            }
            _ => None,
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = target;
        None
    }
}

#[tauri::command]
pub fn open_privacy_settings(target: String) -> Result<(), String> {
    let Some(uri) = privacy_settings_uri(target.trim()) else {
        return Err("invalid_privacy_settings_target".to_owned());
    };

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(uri)
            .spawn()
            .map_err(|_| "open_settings_failed".to_owned())?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(uri)
            .spawn()
            .map_err(|_| "open_settings_failed".to_owned())?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Err("unsupported_platform".to_owned())
}

pub(super) fn emit_state(app: &AppHandle, state: &'static str) -> Result<(), &'static str> {
    emit_update(app, VoiceUpdate::state(state))
}

pub(super) fn emit_transcript(app: &AppHandle, text: String) -> Result<(), &'static str> {
    emit_update(app, VoiceUpdate::transcript(text))
}

pub(super) fn emit_partial(app: &AppHandle, text: String) -> Result<(), &'static str> {
    emit_update(app, VoiceUpdate::partial_transcript(text))
}

/// Wake-listening feedback: speech was decoded but was not the wake phrase.
/// `text` is already phantom-filtered, sanitized and length-capped.
pub(super) fn emit_heard(app: &AppHandle, text: String) -> Result<(), &'static str> {
    app.emit("voice-heard", VoiceHeardEvent { text })
        .map_err(|_| "event_delivery_failed")
}

pub(super) fn emit_wake_triggered(
    app: &AppHandle,
    trailing_text: Option<String>,
) -> Result<(), &'static str> {
    emit_update(app, VoiceUpdate::wake_triggered(trailing_text))
}

pub(super) fn emit_turn_ended(app: &AppHandle) -> Result<(), &'static str> {
    emit_update(app, VoiceUpdate::turn_ended())
}

#[cfg(test)]
mod tests {
    use super::{
        SPEECH_INPUT_SPARK, SPEECH_INPUT_TINY, SPEECH_LANGUAGE_EN, SPEECH_LANGUAGE_FR,
        SPEECH_LANGUAGE_ZH, privacy_settings_uri, speech_input_model_code, speech_language_code,
    };

    #[test]
    fn speech_preferences_accept_only_supported_models_and_languages() {
        assert_eq!(speech_input_model_code("whisper-tiny"), Ok(SPEECH_INPUT_TINY));
        assert_eq!(
            speech_input_model_code("whisper-base-spark"),
            Ok(SPEECH_INPUT_SPARK)
        );
        assert!(speech_input_model_code("unknown").is_err());
        assert_eq!(speech_language_code("en"), Ok(SPEECH_LANGUAGE_EN));
        assert_eq!(speech_language_code("fr"), Ok(SPEECH_LANGUAGE_FR));
        assert_eq!(speech_language_code("zh-CN"), Ok(SPEECH_LANGUAGE_ZH));
        assert!(speech_language_code("de").is_err());
    }

    #[test]
    fn privacy_settings_allows_only_camera_and_microphone() {
        assert_eq!(privacy_settings_uri("http://evil.com"), None);
        assert_eq!(privacy_settings_uri("shell:calc"), None);
        #[cfg(target_os = "windows")]
        {
            assert_eq!(
                privacy_settings_uri("camera"),
                Some("ms-settings:privacy-webcam")
            );
            assert_eq!(
                privacy_settings_uri("microphone"),
                Some("ms-settings:privacy-microphone")
            );
        }
    }
}
