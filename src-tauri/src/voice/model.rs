use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

use reqwest::{StatusCode, blocking::Client, header};
use sha2::{Digest, Sha256};

pub const MODEL_FILENAME: &str = "ggml-tiny.bin";
/// Tried in order. huggingface.co is blocked or reset at the TLS layer on some
/// networks, so ModelScope (same LFS object) and the hf-mirror.com redirector
/// follow. The pinned size and SHA-256 below make any mirror safe: bytes that do
/// not match are discarded and never installed.
const MODEL_URLS: [&str; 3] = [
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
    "https://www.modelscope.cn/models/cjc1887415157/whisper.cpp/resolve/master/ggml-tiny.bin",
    "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
];
const MODEL_SIZE: u64 = 77_691_713;
const MODEL_SHA256: &str = "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21";
const ATTEMPTS_PER_URL: u32 = 3;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
/// Whole-request ceiling; blocking reqwest has no per-read timeout.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30 * 60);

pub fn is_model_file_present(path: &Path) -> bool {
    if !path
        .metadata()
        .is_ok_and(|metadata| metadata.is_file() && metadata.len() == MODEL_SIZE)
    {
        return false;
    }

    hash_file(path).is_ok_and(|digest| digest == MODEL_SHA256)
}

/// How a failed attempt should be handled. Error strings are stable
/// `code[:detail]` values the UI maps to EN / zh-CN text; details are limited to
/// host names, HTTP status codes, and errno-style hints (never paths or headers).
#[derive(Debug)]
enum AttemptError {
    /// Same URL may work again (timeouts, 5xx, dropped connection).
    Retry(String),
    /// This URL will not work (4xx, bad redirect); try the next mirror.
    NextUrl(String),
    /// Verification failed; partial was discarded. Try the next mirror.
    Integrity(String),
    /// Local problem (disk, permissions, progress channel): stop immediately.
    Fatal(String),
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
        .ok_or_else(|| "model_file_unavailable:directory".to_owned())?;
    fs::create_dir_all(parent).map_err(|error| io_error_code(&error, "model_file_unavailable"))?;

    let partial_path = partial_path(path);
    let client = Client::builder()
        .user_agent("AskOrAct Desktop")
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|_| "model_download_failed:client".to_owned())?;

    report_progress(0)?;
    let mut failure = "model_download_failed".to_owned();
    for url in MODEL_URLS {
        for attempt in 1..=ATTEMPTS_PER_URL {
            match download_attempt(&client, url, &partial_path, &mut report_progress) {
                Ok(()) => {
                    fs::rename(&partial_path, path)
                        .map_err(|error| io_error_code(&error, "model_install_failed"))?;
                    return Ok(());
                }
                Err(AttemptError::Fatal(code)) => return Err(code),
                Err(AttemptError::Integrity(code)) | Err(AttemptError::NextUrl(code)) => {
                    failure = code;
                    break;
                }
                Err(AttemptError::Retry(code)) => {
                    failure = code;
                    if attempt < ATTEMPTS_PER_URL {
                        thread::sleep(Duration::from_secs(1 << (attempt - 1)));
                    }
                }
            }
        }
    }
    Err(failure)
}

/// One HTTP attempt. Resumes `partial_path` with a Range request when the
/// server supports it, otherwise restarts from zero.
fn download_attempt(
    client: &Client,
    url: &str,
    partial_path: &Path,
    report_progress: &mut impl FnMut(u8) -> Result<(), String>,
) -> Result<(), AttemptError> {
    let host = host_of(url);
    let mut existing = fs::metadata(partial_path).map(|m| m.len()).unwrap_or(0);
    if existing >= MODEL_SIZE {
        let _ = fs::remove_file(partial_path);
        existing = 0;
    }

    let mut request = client.get(url);
    if existing > 0 {
        request = request.header(header::RANGE, format!("bytes={existing}-"));
    }
    let response = request
        .send()
        .map_err(|error| AttemptError::Retry(request_error_code(&error, &host)))?;

    let status = response.status();
    let resumed = match status {
        StatusCode::PARTIAL_CONTENT => {
            let start = response
                .headers()
                .get(header::CONTENT_RANGE)
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.strip_prefix("bytes "))
                .and_then(|value| value.split('-').next())
                .and_then(|value| value.parse::<u64>().ok());
            if start != Some(existing) {
                let _ = fs::remove_file(partial_path);
                return Err(AttemptError::Retry("model_download_failed:resume".to_owned()));
            }
            true
        }
        StatusCode::OK => {
            if response
                .content_length()
                .is_some_and(|length| length != MODEL_SIZE)
            {
                return Err(AttemptError::NextUrl(
                    "model_integrity_check_failed:size".to_owned(),
                ));
            }
            false
        }
        StatusCode::RANGE_NOT_SATISFIABLE => {
            let _ = fs::remove_file(partial_path);
            return Err(AttemptError::Retry(format!("model_download_http:416 {host}")));
        }
        other => {
            let code = format!("model_download_http:{} {host}", other.as_u16());
            let transient = other.is_server_error()
                || other == StatusCode::REQUEST_TIMEOUT
                || other == StatusCode::TOO_MANY_REQUESTS;
            return Err(if transient {
                AttemptError::Retry(code)
            } else {
                AttemptError::NextUrl(code)
            });
        }
    };

    let mut hasher = Sha256::new();
    let mut downloaded = 0_u64;
    if resumed {
        let mut previous =
            File::open(partial_path).map_err(|error| fatal_io(&error, "model_file_unavailable"))?;
        let mut buffer = [0_u8; 64 * 1024];
        loop {
            let read = previous
                .read(&mut buffer)
                .map_err(|error| fatal_io(&error, "model_file_unavailable"))?;
            if read == 0 {
                break;
            }
            hasher.update(&buffer[..read]);
            downloaded += read as u64;
        }
    }

    let mut partial_file = OpenOptions::new()
        .create(true)
        .write(true)
        .append(resumed)
        .truncate(!resumed)
        .open(partial_path)
        .map_err(|error| fatal_io(&error, "model_file_unavailable"))?;

    let mut response = response;
    let mut buffer = [0_u8; 64 * 1024];
    let mut last_reported_progress = download_progress(downloaded);
    report_progress(last_reported_progress).map_err(AttemptError::Fatal)?;
    loop {
        let bytes_read = response
            .read(&mut buffer)
            .map_err(|error| AttemptError::Retry(stream_error_code(&error, &host)))?;
        if bytes_read == 0 {
            break;
        }
        downloaded += bytes_read as u64;
        if downloaded > MODEL_SIZE {
            let _ = fs::remove_file(partial_path);
            return Err(AttemptError::Integrity(
                "model_integrity_check_failed:size".to_owned(),
            ));
        }
        let chunk = &buffer[..bytes_read];
        hasher.update(chunk);
        partial_file
            .write_all(chunk)
            .map_err(|error| fatal_io(&error, "model_file_unavailable"))?;
        let progress = download_progress(downloaded);
        if progress > last_reported_progress {
            report_progress(progress).map_err(AttemptError::Fatal)?;
            last_reported_progress = progress;
        }
    }
    partial_file
        .sync_all()
        .map_err(|error| fatal_io(&error, "model_file_unavailable"))?;
    drop(partial_file);

    let digest = format!("{:x}", hasher.finalize());
    if downloaded != MODEL_SIZE || digest != MODEL_SHA256 {
        let _ = fs::remove_file(partial_path);
        let reason = if downloaded != MODEL_SIZE { "size" } else { "sha256" };
        return Err(AttemptError::Integrity(format!(
            "model_integrity_check_failed:{reason}"
        )));
    }
    Ok(())
}

fn host_of(url: &str) -> String {
    url.strip_prefix("https://")
        .and_then(|rest| rest.split('/').next())
        .unwrap_or("download server")
        .to_owned()
}

fn request_error_code(error: &reqwest::Error, host: &str) -> String {
    if error.is_timeout() {
        format!("model_download_timeout:{host}")
    } else if error.is_connect() {
        format!("model_download_network:{host}")
    } else {
        format!("model_download_failed:{host}")
    }
}

fn stream_error_code(error: &io::Error, host: &str) -> String {
    match error.kind() {
        io::ErrorKind::TimedOut => format!("model_download_timeout:{host}"),
        _ => format!("model_download_network:{host}"),
    }
}

/// Disk-full and permission problems are not worth retrying.
fn io_error_code(error: &io::Error, fallback: &str) -> String {
    match error.kind() {
        io::ErrorKind::StorageFull => "model_disk_full".to_owned(),
        io::ErrorKind::PermissionDenied => format!("{fallback}:permission"),
        io::ErrorKind::ResourceBusy => format!("{fallback}:busy"),
        _ => fallback.to_owned(),
    }
}

fn fatal_io(error: &io::Error, fallback: &str) -> AttemptError {
    AttemptError::Fatal(io_error_code(error, fallback))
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

    #[test]
    fn extracts_only_the_host_for_error_details() {
        assert_eq!(
            host_of("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin"),
            "huggingface.co"
        );
        assert_eq!(host_of("not a url"), "download server");
    }

    #[test]
    fn maps_disk_and_permission_failures_to_stable_codes() {
        let full = io::Error::from(io::ErrorKind::StorageFull);
        assert_eq!(io_error_code(&full, "model_file_unavailable"), "model_disk_full");
        let denied = io::Error::from(io::ErrorKind::PermissionDenied);
        assert_eq!(
            io_error_code(&denied, "model_file_unavailable"),
            "model_file_unavailable:permission"
        );
        assert!(matches!(
            fatal_io(&full, "model_file_unavailable"),
            AttemptError::Fatal(code) if code == "model_disk_full"
        ));
    }

    #[test]
    fn mirrors_are_https_and_start_with_the_canonical_host() {
        assert!(MODEL_URLS.iter().all(|url| url.starts_with("https://")));
        assert!(MODEL_URLS[0].contains("huggingface.co"));
        assert!(MODEL_URLS.len() >= 2);
    }

    fn serve_once(status_line: &'static str, headers: &'static str) -> String {
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind test server");
        let address = listener.local_addr().expect("test server address");
        thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut request = [0_u8; 1024];
                let _ = stream.read(&mut request);
                let _ = stream.write_all(
                    format!("{status_line}\r\n{headers}Connection: close\r\n\r\n").as_bytes(),
                );
            }
        });
        format!("http://{address}/ggml-tiny.bin")
    }

    #[test]
    fn classifies_http_failures_for_retry_or_mirror_fallback() {
        let client = Client::new();
        let partial = test_path();

        let missing = serve_once("HTTP/1.1 404 Not Found", "Content-Length: 0\r\n");
        assert!(matches!(
            download_attempt(&client, &missing, &partial, &mut |_| Ok(())),
            Err(AttemptError::NextUrl(code)) if code.starts_with("model_download_http:404")
        ));

        let busy = serve_once("HTTP/1.1 503 Service Unavailable", "Content-Length: 0\r\n");
        assert!(matches!(
            download_attempt(&client, &busy, &partial, &mut |_| Ok(())),
            Err(AttemptError::Retry(code)) if code.starts_with("model_download_http:503")
        ));

        let wrong_size = serve_once("HTTP/1.1 200 OK", "Content-Length: 12\r\n");
        assert!(matches!(
            download_attempt(&client, &wrong_size, &partial, &mut |_| Ok(())),
            Err(AttemptError::NextUrl(code)) if code == "model_integrity_check_failed:size"
        ));
        assert!(!partial.exists());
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
