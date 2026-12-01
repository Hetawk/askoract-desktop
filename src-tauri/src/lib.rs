mod voice;

use tauri::webview::{PermissionKind, PermissionResponse};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(voice::VoiceCaptureState::default())
        // Allow Camera/Microphone prompts initiated by explicit UI actions
        // (getUserMedia / push-to-talk). OS privacy toggles still apply.
        .on_permission_request(|_webview, kind| match kind {
            PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .invoke_handler(tauri::generate_handler![
            voice::has_local_whisper_model,
            voice::install_local_whisper_model,
            voice::start_voice_capture,
            voice::stop_voice_capture
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
