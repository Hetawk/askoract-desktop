use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};

use sha2::{Digest, Sha256};

pub const MODEL_FILENAME: &str = "ggml-tiny.bin";
const MODEL_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin";
const MODEL_SIZE: u64 = 77_691_713;
const MODEL_SHA256: &str = "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21";

pub fn is_model_file_present(path: &Path) -> bool {
    if !path
        .metadata()
        .is_ok_and(|metadata| metadata.is_file() && metadata.len() == MODEL_SIZE)
    {
        return false;
    }

    hash_file(path).is_ok_and(|digest| digest == MODEL_SHA256)
}

pub fn install_model(
    path: &Path,
    mut report_progress: impl FnMut(u8) -> Result<(), String>,
) -> Result<(), String> {
    if is_model_file_present(path) {
        return Ok(());
    }

    let parent = path
        .parent()
        .ok_or_else(|| "model_directory_unavailable".to_owned())?;
    fs::create_dir_all(parent).map_err(|_| "model_directory_unavailable".to_owned())?;

    let partial_path = partial_path(path);
    let mut cleanup = PartialModelFile::new(partial_path.clone());
    let mut partial_file = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .open(&partial_path)
        .map_err(|_| "model_download_file_unavailable".to_owned())?;

    report_progress(0)?;
    let response = reqwest::blocking::Client::builder()
        .user_agent("AskOrAct Desktop")
        .build()
        .map_err(|_| "model_download_client_unavailable".to_owned())?
        .get(MODEL_URL)
        .send()
        .map_err(|_| "model_download_failed".to_owned())?
        .error_for_status()
        .map_err(|_| "model_download_failed".to_owned())?;

    let mut response = response;
    let mut buffer = [0_u8; 64 * 1024];
    let mut downloaded = 0_u64;
    let mut last_reported_progress = 0_u8;
    let mut hasher = Sha256::new();
    loop {
        let bytes_read = response
            .read(&mut buffer)
            .map_err(|_| "model_download_failed".to_owned())?;
        if bytes_read == 0 {
            break;
        }
        downloaded = downloaded
            .checked_add(bytes_read as u64)
            .filter(|size| *size <= MODEL_SIZE)
            .ok_or_else(|| "model_integrity_check_failed".to_owned())?;
        let chunk = &buffer[..bytes_read];
        hasher.update(chunk);
        partial_file
            .write_all(chunk)
            .map_err(|_| "model_download_file_unavailable".to_owned())?;
        let progress = download_progress(downloaded);
        if progress > last_reported_progress {
            report_progress(progress)?;
            last_reported_progress = progress;
        }
    }
    partial_file
        .sync_all()
        .map_err(|_| "model_download_file_unavailable".to_owned())?;
    drop(partial_file);

    let digest = format!("{:x}", hasher.finalize());
    if downloaded != MODEL_SIZE || digest != MODEL_SHA256 {
        return Err("model_integrity_check_failed".to_owned());
    }

    fs::rename(&partial_path, path).map_err(|_| "model_install_failed".to_owned())?;
    cleanup.keep = true;
    Ok(())
}

fn download_progress(downloaded: u64) -> u8 {
    ((downloaded.min(MODEL_SIZE) * 100 + MODEL_SIZE / 2) / MODEL_SIZE).min(99) as u8
}

fn hash_file(path: &Path) -> std::io::Result<String> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let bytes_read = file.read(&mut buffer)?;
        if bytes_read == 0 {
            break;
        }
        hasher.update(&buffer[..bytes_read]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn partial_path(path: &Path) -> PathBuf {
    path.with_extension("bin.partial")
}

struct PartialModelFile {
    path: PathBuf,
    keep: bool,
}

impl PartialModelFile {
    fn new(path: PathBuf) -> Self {
        Self { path, keep: false }
    }
}

impl Drop for PartialModelFile {
    fn drop(&mut self) {
        if !self.keep {
            let _ = fs::remove_file(&self.path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    #[test]
    fn computes_sha256_for_a_model_file() {
        let path = test_path();
        File::create(&path)
            .and_then(|mut file| file.write_all(b"abc"))
            .expect("model fixture");

        assert_eq!(
            hash_file(&path).expect("model hash"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        fs::remove_file(path).expect("remove model fixture");
    }

    #[test]
    fn rejects_a_wrong_sized_model() {
        let model_path = test_path();
        File::create(&model_path).expect("model fixture");

        assert!(!is_model_file_present(&model_path));
        fs::remove_file(model_path).expect("remove model fixture");
    }

    #[test]
    fn reports_download_progress_but_reserves_completion_for_verified_install() {
        assert_eq!(download_progress(0), 0);
        assert_eq!(download_progress(MODEL_SIZE / 2), 50);
        assert_eq!(download_progress(MODEL_SIZE), 99);
        assert_eq!(download_progress(MODEL_SIZE + 1), 99);
    }

    fn test_path() -> PathBuf {
        static NEXT_TEST_ID: AtomicU64 = AtomicU64::new(0);
        let test_id = NEXT_TEST_ID.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!(
            "askoract-whisper-model-{}-{test_id}",
            std::process::id()
        ))
    }
}
