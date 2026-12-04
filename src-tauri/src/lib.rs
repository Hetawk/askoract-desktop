mod conversation_store;
mod voice;
#[cfg(windows)]
mod windows_media;

use tauri::Manager;
use tauri::webview::{PermissionKind, PermissionResponse};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(voice::VoiceCaptureState::default())
        // Fallback when WebView2's default is "ask". When the default is
        // "deny", PermissionRequested never fires — see windows_media grant.
        .on_permission_request(|_webview, kind| match kind {
            PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .setup(|app| {
            let store = conversation_store::init_store(app.handle())?;
            app.manage(store);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.with_webview(|webview| {
                    #[cfg(windows)]
                    windows_media::grant_camera_and_microphone(&webview);
                    #[cfg(not(windows))]
                    let _ = webview;
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            voice::get_spark_voice_models,
            voice::set_speech_input_preferences,
            voice::synthesize_spark_speech,
            voice::has_local_whisper_model,
            voice::install_local_whisper_model,
            voice::start_voice_capture,
            voice::stop_voice_capture,
            voice::start_wake_listening,
            voice::stop_wake_listening,
            voice::set_wake_paused,
            voice::get_audio_diagnostics,
            voice::open_privacy_settings,
            conversation_store::list_conversation_turns,
            conversation_store::save_conversation_turn,
            conversation_store::clear_conversation_turns
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
