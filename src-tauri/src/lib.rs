mod voice;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(voice::VoiceCaptureState::default())
        .invoke_handler(tauri::generate_handler![
            voice::has_local_whisper_model,
            voice::install_local_whisper_model,
            voice::start_voice_capture,
            voice::stop_voice_capture
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
