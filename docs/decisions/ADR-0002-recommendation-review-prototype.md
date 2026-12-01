# ADR-0002: Mock-first recommendation-review prototype

- **Status:** accepted
- **Date:** 2026-11-27
- **Decision owners:** AskOrAct project owner

## Context

The first desktop view is a recommendation-review screen at a 1280×800
workstation baseline. It should make the recommendation, voice interaction,
robot presence, and workflow feedback visible, while the API and device
contracts are not yet ready.

## Decision

- Use synthetic case/recommendation content and mocked workflow events for the
  first visual prototype.
- The initial visual prototype used simulated voice states and did not access
  the microphone or play speech. The implementation update below supersedes
  that initial-only behavior for the local demo.
- Use the supplied robot mascot as visual identity. A simulated speaking
  animation may illustrate interface state only; it must not be presented as
  actual physical robot movement.
- Show physical robot status or movement only in a later phase, using
  timestamped, authorized controller telemetry. The UI and model do not issue
  actuator commands.
- Show progress and feedback as a synthetic, non-PHI event trail.

## Consequences

- The prototype can validate screen hierarchy and interaction language before
  live services are integrated.
- Demo data and animation must be visibly labeled as simulated.
- Live audio requires a separate decision covering consent, capture, transcript
  handling, retention, and accessibility.
- Robot telemetry requires a documented controller contract, status freshness,
  failure states, and safety review. The current parent AskOrAct robot client
  is an in-memory notification stub with no telemetry or hardware I/O.
- This prototype is not a clinical workflow or clinical-readiness test.

## Implementation update — 2026-11-27

- Push-to-talk capture uses local Whisper.cpp. Audio is processed in memory,
  kept out of files and server requests, and cleared when the session ends.
- Transcript text remains in app memory. It is sent to the configured Qwen
  endpoint only after an explicit confirmation that the demo text is synthetic
  and non-sensitive and a separate feedback request. No transcript or
  feedback is persisted by the API or PostgreSQL.

## Implementation update — 2026-12-02

- Turn-taking is clinician-controlled: Start listening → Stop listening · end
  turn (Esc also stops) → review/edit draft → confirm draft → optional Qwen
  feedback. Feedback requests are blocked while the microphone is active.
- Empty, too-short, and noise-like drafts fail closed with clear validation
  copy. Feedback remains recommendation-style demo output, not an executed
  clinical action.
- The Qwen API URL, key, and model (`qwen3.8-max`) are backend-side settings.
  The development launcher reads them from the ignored desktop `.env`; the API
  binds to loopback. Do not expose this unauthenticated demo API publicly.
- Feedback is communication-oriented demo output, not medical advice or a
  clinical decision. Provider retention/training terms are not assumed.
- Optional spoken playback uses the operating system's system voice only when
  the user clicks “Speak feedback”; it is not automatic. Whisper.cpp is not a
  text-to-speech engine.
- The optional PostgreSQL schema is limited to fixed workflow metadata and
  allowlisted error codes. It has no transcript, audio, or free-text columns.

## Implementation update — 2026-12-02 (camera preview)

- Workstation camera preview uses WebView `getUserMedia` with explicit
  Start/Stop camera controls. The camera is never ambient or always-on.
- Preview and still frames stay in local memory. Periodic low-rate snapshots
  and on-demand Capture still produce local-only quality cues labeled as
  synthetic/demo evidence for Paper 4-style ask_to_recapture demos.
- Vision/API frame upload is gated in UI and not enabled in this build; any
  future upload must require non-sensitive confirmation plus an explicit send.
- Tauri allows Camera/Microphone permission prompts from the webview; macOS
  Info.plist includes `NSCameraUsageDescription`, and signed macOS builds use
  camera/microphone entitlements. OS privacy toggles still apply.
- Recommendations informed by camera cues remain display-only (recommend ≠
  execute).

## Implementation update — 2026-12-02 (wake-phrase conversation UX)

Supersedes the push-to-talk-first and camera-off-by-default UX above for the
training workstation loop. Safety boundaries (recommend ≠ execute, fail-closed
validation, no silent vision upload, audio not persisted) remain.

- **Wake phrase first:** Default phrase is `Hey AskOrAct` (override with
  `VITE_WAKE_PHRASE`). When the Web Speech API is available, the UI arms
  continuous wake listening while idle. On match, desktop Whisper capture
  starts. An accessible **Talk** control remains as fallback. Esc / **End
  turn** (and silence after the last transcript chunk) ends the turn.
  Chinese UI chrome localizes status copy around the English wake phrase;
  no separate Chinese wake variants are shipped.
- **Browser vs Tauri:** Wake spotting uses Web Speech (Chromium/Edge/Safari
  commonly; Firefox often unsupported; Tauri depends on WebView2/WKWebView).
  Local utterance transcription still uses Whisper.cpp in the Tauri app only.
  Browser preview can arm wake + edit a typed draft; Whisper capture itself
  stays desktop-only.
- **Camera default on:** Circular live preview opens on load above the
  transcript column when permission is granted. Stop camera remains available.
  Frames stay in local memory; vision upload remains disabled.
- **Auto response:** After a completed turn, validated transcript text is sent
  automatically to the local feedback API (no mandatory consent checkbox or
  “Get feedback” click). Empty/noise drafts fail closed. Retry remains for
  edits. Input locks while listening, thinking, or speaking.
- **Copy:** Product language focuses on ask / recommend / abstain / escalate.
  One concise research/recommend-only footer is kept; prototype “synthetic /
  temporary / not ready” walls are removed from the main loop.

## Implementation update — 2026-12-02 (compact layout + stable agent status)

Follow-up after wake-phrase UX testing: reduce chrome so the live transcript
is the primary surface, and stop status thrash from Web Speech engine restarts.

- **Compact header:** Slim top bar is brand + connection only. The redundant
  instructional hero above the transcript is removed.
- **Camera:** Circular preview is ~96–112px and tucked above the transcript;
  circle mode hides verbose camera copy.
- **Agent status:** One discrete chrome label — ready shows `Say <wake phrase>`,
  then `Listening…` / `Thinking…` / `Responding…`. UI status is derived from
  session phase, not from momentary Web Speech `onend`/`start` flaps.
- **Wake listener:** While armed, recognition restart after engine pause does
  not emit `onStatus(false)`, so wake arming no longer oscillates the chrome.
