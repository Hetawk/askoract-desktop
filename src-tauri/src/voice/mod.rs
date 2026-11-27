mod capture;
mod model;

use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct VoiceCaptureState {
    stop_signal: Mutex<Option<Arc<AtomicBool>>>,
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
}

impl VoiceUpdate {
    fn state(state: &'static str) -> Self {
        Self {
            state,
            text: None,
            error_code: None,
            progress: None,
        }
    }

    fn model_progress(progress: u8) -> Self {
        Self {
            state: "installing_model",
            text: None,
            error_code: None,
            progress: Some(progress),
        }
    }

    fn transcript(text: String) -> Self {
        Self {
            state: "listening",
            text: Some(text),
            error_code: None,
            progress: None,
        }
    }

    fn error(error_code: &'static str) -> Self {
        Self {
            state: "error",
            text: None,
            error_code: Some(error_code),
            progress: None,
        }
    }
}

fn emit_update(app: &AppHandle, update: VoiceUpdate) -> Result<(), &'static str> {
    app.emit("voice-update", update)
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
pub fn start_voice_capture(
    app: AppHandle,
    state: State<'_, VoiceCaptureState>,
) -> Result<(), String> {
    let model_path = model_path(&app)?;
    if !model::is_model_file_present(&model_path) {
        return Err("model_missing".to_owned());
    }

    let stop_signal = Arc::new(AtomicBool::new(false));
    {
        let mut current = state
            .stop_signal
            .lock()
            .map_err(|_| "voice_state_unavailable".to_owned())?;
        if current
            .as_ref()
            .is_some_and(|active| !active.load(Ordering::Acquire))
        {
            return Err("voice_session_already_active".to_owned());
        }
        *current = Some(Arc::clone(&stop_signal));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let result = capture::run_capture(&app, &model_path, &stop_signal);
        stop_signal.store(true, Ordering::Release);
        if let Err(error_code) = result {
            let _ = emit_update(&app, VoiceUpdate::error(error_code));
        } else {
            let _ = emit_update(&app, VoiceUpdate::state("idle"));
        }
    });

    Ok(())
}

#[tauri::command]
pub fn stop_voice_capture(state: State<'_, VoiceCaptureState>) -> Result<(), String> {
    let current = state
        .stop_signal
        .lock()
        .map_err(|_| "voice_state_unavailable".to_owned())?;
    if let Some(stop_signal) = current.as_ref() {
        stop_signal.store(true, Ordering::Release);
    }
    Ok(())
}

pub(super) fn emit_state(app: &AppHandle, state: &'static str) -> Result<(), &'static str> {
    emit_update(app, VoiceUpdate::state(state))
}

pub(super) fn emit_transcript(app: &AppHandle, text: String) -> Result<(), &'static str> {
    emit_update(app, VoiceUpdate::transcript(text))
}
