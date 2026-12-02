//! Grant WebView2 camera/microphone content settings for AskOrAct origins.
//!
//! On Windows, WebView2's default camera permission is often **deny**. When the
//! default is deny, `PermissionRequested` never fires and `getUserMedia` fails
//! immediately with `NotAllowedError` — even though the same camera works in a
//! normal Chromium/Edge tab. Writing `ALLOW` via
//! `ICoreWebView2Profile4::SetPermissionState` is the durable fix; the reactive
//! `on_permission_request` handler remains as a fallback when the default is
//! "ask". OS privacy toggles still apply.

#![cfg(windows)]

use tauri::webview::PlatformWebview;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Profile4, ICoreWebView2_13, COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_STATE_ALLOW,
};
use windows::core::{Interface, HSTRING};

/// Origins used by Tauri v2 on Windows (dev Vite URL + packaged custom host).
const MEDIA_ORIGINS: &[&str] = &[
    "http://127.0.0.1:1420",
    "http://localhost:1420",
    "http://tauri.localhost",
    "https://tauri.localhost",
];

/// Best-effort grant for camera + microphone on known AskOrAct origins.
/// Failures are ignored so older WebView2 runtimes without Profile4 still boot;
/// the reactive permission handler covers the "ask" default in that case.
pub fn grant_camera_and_microphone(webview: &PlatformWebview) {
    unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else {
            eprintln!("[askoract] WebView2 CoreWebView2 unavailable for media grant");
            return;
        };
        let Ok(core13) = Interface::cast::<ICoreWebView2_13>(&core) else {
            eprintln!("[askoract] WebView2 ICoreWebView2_13 unavailable for media grant");
            return;
        };
        let Ok(profile) = core13.Profile() else {
            eprintln!("[askoract] WebView2 Profile unavailable for media grant");
            return;
        };
        let Ok(profile4) = Interface::cast::<ICoreWebView2Profile4>(&profile) else {
            eprintln!("[askoract] WebView2 Profile4 unavailable; camera grant skipped");
            return;
        };

        for origin in MEDIA_ORIGINS {
            let origin_h = HSTRING::from(*origin);
            if let Err(err) = profile4.SetPermissionState(
                COREWEBVIEW2_PERMISSION_KIND_CAMERA,
                &origin_h,
                COREWEBVIEW2_PERMISSION_STATE_ALLOW,
                None,
            ) {
                eprintln!("[askoract] camera SetPermissionState({origin}) failed: {err}");
            }
            if let Err(err) = profile4.SetPermissionState(
                COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
                &origin_h,
                COREWEBVIEW2_PERMISSION_STATE_ALLOW,
                None,
            ) {
                eprintln!("[askoract] microphone SetPermissionState({origin}) failed: {err}");
            }
        }
    }
}
