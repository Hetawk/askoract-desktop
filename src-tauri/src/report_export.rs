//! Save a session report on this computer: one narrow command, no general
//! file access. Files go to `Downloads/AskOrAct/` and nowhere else.

use std::fs;
use std::path::PathBuf;

use tauri::{AppHandle, Manager};

const MAX_REPORT_BYTES: usize = 2 * 1024 * 1024;
const MAX_NAME_CHARS: usize = 80;

/// Accept only plain `name.json` / `name.html` file names (no paths).
pub fn safe_report_file_name(file_name: &str) -> Option<String> {
    let name = file_name.trim();
    if name.is_empty() || name.chars().count() > MAX_NAME_CHARS || name.starts_with('.') {
        return None;
    }
    if !name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        return None;
    }
    if name.contains("..") || !(name.ends_with(".json") || name.ends_with(".html")) {
        return None;
    }
    Some(name.to_owned())
}

fn reports_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let downloads = app
        .path()
        .download_dir()
        .map_err(|_| "report_folder_unavailable".to_owned())?;
    Ok(downloads.join("AskOrAct"))
}

#[tauri::command]
pub fn save_session_report(
    app: AppHandle,
    file_name: String,
    contents: String,
) -> Result<String, String> {
    let name = safe_report_file_name(&file_name).ok_or("report_name_invalid")?;
    if contents.is_empty() || contents.len() > MAX_REPORT_BYTES {
        return Err("report_size_invalid".to_owned());
    }
    let dir = reports_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|_| "report_folder_unavailable".to_owned())?;
    let path = dir.join(name);
    fs::write(&path, contents).map_err(|_| "report_write_failed".to_owned())?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::safe_report_file_name;

    #[test]
    fn accepts_plain_report_names_only() {
        assert_eq!(
            safe_report_file_name("askoract-session-2026-12-28-09-00.json").as_deref(),
            Some("askoract-session-2026-12-28-09-00.json")
        );
        assert!(safe_report_file_name("report.html").is_some());
        for bad in [
            "",
            "../secrets.json",
            "a/b.json",
            "a\\b.json",
            ".hidden.json",
            "report.exe",
            "report.json.sh",
            "re port.json",
            "a..b.json",
        ] {
            assert!(safe_report_file_name(bad).is_none(), "{bad}");
        }
        assert!(safe_report_file_name(&format!("{}.json", "a".repeat(90))).is_none());
    }
}
