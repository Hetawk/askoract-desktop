# AskOrAct Desktop project brief

**Status:** early development; wake-phrase conversation loop, auto camera,
local Whisper transcription, auto recommend-only feedback, and EN↔中文 i18n
are in place

**Last updated:** 2026-12-13

**Source of truth:** this brief records product intent and open decisions; accepted
technical choices are recorded under [`decisions/`](./decisions/).

## Purpose and intended use

Build a desktop interface for AskOrAct's human-supervised research and workflow
tools. The existing Python project remains responsible for agent policy,
evidence handling, recommendations, and evaluation. The desktop presents that
work; it does not make independent clinical decisions.

The longer-term setting is a hospital workstation. This is an engineering and
research project, not a medical device or a clinically approved application.
No live patient care, diagnosis, prescribing, record writing, or autonomous
action is in scope for the starter shell.

The eventual hospital deployment must satisfy the parent AskOrAct project's
`resources/docs/requirements/05_hospital_deployment.md`; this desktop brief
does not replace those requirements or claim that they are met.

## Users and first workflow

- **Expected users:** qualified clinicians and hospital staff; exact roles and
  permissions still need confirmation.
- **First workflow:** recommendation review at a 1280×800 desktop viewport,
  selected by the project owner on 2026-11-27. The exact user journey still
  needs a design brief.
- **Requested visible areas:** a viewport-filling live conversation with a
  compact circular camera (~96–112px) above a flex-grown transcript; slim
  header (brand + connection); stable agent status (`Say <wake>` / Listening /
  Thinking / Responding); compact Talk/End on the right with tabbed Response /
  Review / Workflow tools. Fixed-height page with overflow contained in panels.
  Robot speaking or motion is not shown as telemetry; only local voice state and
  optional system-voice playback.
- **Conversation behavior:** wake phrase first (`Hey Acuract`, configurable);
  Whisper.cpp transcribes locally in Tauri; camera defaults on; after End turn /
  silence, validated transcript auto-requests recommend-only Qwen feedback.
  Fail closed on empty/noise. See
  [`ADR-0002`](./decisions/ADR-0002-recommendation-review-prototype.md).
- **Language:** runtime EN / 中文 switcher (`vue-i18n`, persisted preference).
  Wake phrase stays English by default; Chinese catalogs cover chrome, errors,
  tabs, and the recommend-only footer.
- **Brand asset:** use the project owner's intended robot mascot,
  [`logo_futuristic-robot-doctor-ui-assistant.png`](../src/assets/logo_futuristic-robot-doctor-ui-assistant.png).
  The parent AskOrAct remote copy is retained at its repository root; the
  desktop copy is tracked independently here.
- **Native app icons:** generate every Tauri platform icon from the mascot,
  using the square master and outputs documented in
  [`ICON_ASSETS.md`](./ICON_ASSETS.md); do not ship scaffold placeholder art.
- **Visual reference:** [`futuristic-robot-doctor-ui-assistant.png`](references/futuristic-robot-doctor-ui-assistant.png)
  shows the Ask/Commit/Abstain/Escalate concepts and robot styling. Treat it as
  inspiration, not a finished production screen.
- **Data for development:** synthetic or explicitly approved non-sensitive data
  only. Do not place PHI, credentials, or real patient records in fixtures,
  screenshots, logs, or this repository.

Before designing a workflow screen, confirm its user, primary task, decision
boundary, information sources, and expected hospital workstation sizes.

## Product and interaction principles

- Make important information easy to scan in a busy clinical setting; prioritize
  clear hierarchy, concise labels, and stable navigation over decorative UI.
- Show evidence source, uncertainty, missing information, and system status
  where they affect a recommendation. Never present absence of data as a
  reassuring result.
- Keep recommendations visually and functionally separate from actions.
  Signing, sending, ordering, chart writes, and other consequential actions
  require a distinct authorized human-confirmed pathway.
- Use explicit loading, empty, disconnected, and error states. Fail closed when
  required data, validation, or API services are unavailable.
- Keep voice and robot states observable: show whether the system is listening,
  processing, speaking, unavailable, or in error; show a transcript/caption and
  a workflow feedback trail where appropriate.
- Distinguish voice/avatar animation from actual robot movement. Show physical
  movement only when it is reported by an authorized robot controller, with
  clear source/freshness; never infer or fabricate movement from an agent
  response. The UI does not control robot actuators.
- Make live feedback useful without exposing sensitive data: visible step,
  timestamp, status, and safe error/recovery information; do not put PHI in
  activity logs, screenshots, or notifications.
- Do not communicate status by color alone. Support keyboard use, visible
  focus, readable contrast, zoom/reflow, and reduced motion.
- Treat the UI as a recommendation interface, not a diagnosis or treatment
  authority. Preserve the AskOrAct `ask`, `commit`, `abstain`, and `escalate`
  policy meanings and do not imply that a recommendation has been executed.

These are design constraints, not evidence of clinical readiness or regulatory
compliance.

## Architecture and ownership

| Boundary | Responsibility |
|---|---|
| Vue + TypeScript | Presentation and user interaction |
| Tauri + Rust | Desktop window, narrowly scoped native integration, app lifecycle |
| AskOrAct Python API/runtime | Policy, evidence, recommendations, and evaluation |
| Go | Deferred until a separate, justified service responsibility exists |

The Python API reads and writes run artifacts beneath a configured `runs_root`
and can store allowlisted workflow metadata in PostgreSQL. The desktop calls
the loopback-only API; it never connects to PostgreSQL. The optional Qwen API
URL/key are consumed only by the Python backend process, never by Vue/Tauri.
The local development launcher reads approved variables from the ignored
desktop `.env`; production deployments must configure secrets in the backend
environment and must not expose the unauthenticated demo API publicly.

The app lives at `py/askoract/desktop/` as a nested Git repository. The parent
Askoract Git repository ignores it; the desktop repository owns its code,
dependencies, and release history. See
[`ADR-0001-desktop-stack-and-repository.md`](./decisions/ADR-0001-desktop-stack-and-repository.md).

Replies come from our own Qwen models on the Spark (default Qwen3-8B) through
the SSH tunnel that the local API opens. An external endpoint is used only
when `ASKORACT_ALLOW_EXTERNAL_MODEL=1` is set for the API; it is hidden in the
UI otherwise. The app shows a notice when the selected Spark model does not
answer, and shows reply errors with a Try again button. The launcher never
starts or stops model services on the Spark.

Gated vision path (approved by the owner on 28 Dec 2026): a picture the user
captures stays in memory. Only when the user presses Ask about this picture is
that one picture posted to the loopback API (`POST /v1/vision/describe`), which
forwards it to our own vision model on the Spark (`ASKORACT_VISION_API_URL`,
loopback only). The prompt allows a description of what is visible and forbids
diagnosis, treatment advice and identifying people. With no model running the
route answers 503 and the UI shows an empty state. Nothing is stored.

The demo API supports feedback only for synthetic, non-sensitive text. It
does not persist feedback requests or transcripts on the server. The desktop
app keeps completed turn text locally (SQLite in Tauri; localStorage for
`--web`) for on-device history after restart — still no raw audio/video upload.
The optional PostgreSQL metadata schema stores
only fixed workflow status and error codes; it has no transcript, audio,
free-text, or patient-data columns. The API binds to loopback by default.
Provider retention/training terms have not been independently verified, so
never send patient information or other sensitive content to Qwen.

The parent `src/robot/` contract currently supports typed display, speak, and
escalate notifications through an in-memory stub only. It has no hardware I/O,
motion commands, or robot telemetry. The first prototype may animate the
mascot to indicate simulated speech, but must label that as UI-only and must
not imply the physical robot is moving.

## Synthetic review (F-2)

[Workstream F-2](https://askoract.ekddigital.com/tasks?tab=assign#task-ws-f-desktop-review-slice)
is a separate, mock-first review screen for the team at 1280×800. Its
[launch instructions](../README.md#synthetic-recommendation-review-f-2)
do not start the conversation flow described below. The reviewer sees the
proposed action, rationale, missing information and source excerpts together,
before any interaction. All four recommendations stay pending human review.
Bookmarks and the language choice live in memory only.

- The [fixtures](../src/review/fixtures.ts) use a display subset of the
  [recommendations contract](https://github.com/Hetawk/askoract/blob/6dfceed9169342aff196fe018c44dc46e6eb5304/resources/docs/api/AGENT_API_CONTRACT.md#L118-L127).
  Bilingual excerpts, timestamps and titles are invented for the mock.
  The UI never derives policy from them. A missing attachment is not a
  negative finding and a proposed handoff is not a notification.
- The review profile has its own app identifier, Vite root and output.
  Its Tauri builder denies permission requests and does not register the
  conversation store, updater or voice commands. The mascot is static branding.
  No device states, robot telemetry or workflow execution are simulated.
- The [F-1 map](https://askoract.ekddigital.com/tasks?tab=assign#task-ws-f-surface-map)
  is the team dependency. Confirm the wording with reviewers before broader use.
  Live API integration, CSP review and any authorized approval or audit pathway
  are outside this slice. No clinical readiness is implied.

## Current state and blockers

- The fixed-height conversation screen places the large live transcript on the
  left and push-to-talk plus Feedback, Review, and Workflow tabs on the right.
  Recommendation/evidence and workflow details are available in their
  respective tabs; Review and Workflow cards stack vertically to remain
  legible in the tools panel.
- Push-to-talk uses local Whisper.cpp transcription; raw audio is not uploaded
  or written to disk. The transcript exists in app memory for the session.
- Workstation camera preview uses explicit Start/Stop camera (never ambient).
  Live preview and stills stay in local memory; low-rate local quality cues can
  feed a Simulated ask_to_recapture recommendation in Review. Vision API frame
  upload is UI-gated and not enabled in this build.
- Turn-taking is explicit: Start listening → Stop listening · end turn
  (Esc also stops) → review/edit draft → confirm draft → optional Qwen
  feedback. Feedback is blocked while the microphone is active. Failed Start
  listening keeps an already-confirmed draft. Empty, too-short, and noise-like
  drafts are rejected with clear validation messages.
- The ~74 MiB Whisper model is downloaded only on request, with visible
  percentage progress and size/SHA-256 verification before it is marked ready.
- Qwen feedback sends only transcript text after an explicit non-sensitive demo
  confirmation and a separate request. It is not stored by the app/database.
  The Qwen API key and URL stay in the Python backend environment.
- The feedback panel shows local API status and supports a user-triggered
  connection retry. Feedback remains associated with the submitted transcript
  snapshot if more words arrive while a request is pending; the user does not
  need to repeat the transcript to receive that response.
- The development launcher starts or reuses the loopback API and preserves the
  development Rust build cache across dev runs (`./commands clean` removes it
  on demand). Release installers are retained until the user installs and
  closes the app, then cleaned on confirmation. Launch and build share one root
  entry family on every OS: `./commands` (Unix stub + Windows `commands.ps1` /
  `commands.cmd`), with subcommands `dev` (default), `doctor`, `setup`,
  `build`, `backend`, `check`, and `clean` via `node run/commands.mjs`. On
  Windows PowerShell, `./commands` resolves to `commands.ps1` so the
  extensionless Unix stub does not open an “Open with” picker. Plain
  `./commands` runs the preflight doctor and launches the native Tauri window on
  every OS whenever prerequisites are ready (reusing a healthy running Vite
  server on `:1420`), falling back to browser Vite (`http://127.0.0.1:1420`)
  with a checklist of missing tools and fix commands otherwise; `--web` /
  `--vite` forces browser mode and `--tauri` forces native mode. Production
  end-users install the packaged desktop app from GitHub Releases or the
  website Download page. Cross-platform: `npm run start` → `run/commands.mjs`.
- Feedback can be spoken only after a separate user click using the system
  voice when supported; speech playback is not automatic and is not generated
  by Whisper.cpp.
- The mascot is not robot telemetry and does not indicate physical movement.
- The screen remains demo-only: it uses synthetic content, not real patient
  information or live recommendations. The local API integration is limited
  to explicitly requested Qwen communication feedback.
- The parent AskOrAct repo contains the requested
  `logo_futuristic-robot-doctor-ui-assistant.png` and the related
  `futuristic-robot-doctor-ui-assistant.png` design reference. The mascot was
  copied to `src/assets/` and the reference to `docs/references/` in this
  nested desktop repo; both copies were SHA-256 verified.
- The nested desktop repository uses `main`; `origin/main` includes the
  mascot icon update and tracked Rust `Cargo.lock`.
- Desktop CI now checks the Vue frontend and native Rust tests on macOS,
  Windows, and Linux. A `vMAJOR.MINOR.PATCH` tag is the release trigger for
  macOS, Windows, and Linux installers; the website's Downloads page discovers
  published GitHub releases directly.
- Signed Tauri in-app update checks and user-confirmed installation are
  implemented for versioned releases. The release workflow requires the
  private updater key in the `TAURI_SIGNING_PRIVATE_KEY` GitHub Actions secret;
  macOS notarization and Windows code-signing are not configured.
- All requested Tauri PNG, Windows ICO/tile, and macOS ICNS variants now use
  the mascot; the macOS app and DMG build successfully, while native visual
  rendering on target operating systems still needs review.
- Frontend type-check and production build pass; all nine focused Vitest tests
  pass. The recorded browser flow for the conversation layout and right-side
  tabs passed, and standalone runtime validation passed all four assertions.
- Native Rust tests pass (6/6). Actual microphone capture/model download and
  Tauri WebView speech playback still need hands-on macOS verification.
- Backend feedback/metadata tests pass (19/19); FastAPI health, local CORS, and
  fail-closed consent checks were smoke-tested without calling Qwen.
- PostgreSQL migration `001_workflow_sessions` is applied and verified. Only
  the metadata tables/status codes exist; there are no transcript/audio/
  patient-content columns.
- The Python API stores run outputs in `runs_root` and can persist only
  allowlisted run metadata to the optional PostgreSQL schema. Voice transcripts
  and Qwen feedback are never written to PostgreSQL. The desktop `.gitignore`
  ignores `.env` and `.env.*` while allowing `.env.example`.

Update this section when blockers are resolved or the implementation state
changes. Do not describe an unrun build or unseen screen as verified.

## Open decisions

1. Which clinician role and exact workflow should be represented when moving
   beyond this synthetic recommendation-review demo?
2. Which workstation resolutions and Windows versions must be supported
   beyond the 1280×800 design baseline?
3. What consent, retention, authentication, and provider-contract controls are
   required before using voice or external Qwen services with anything other
   than synthetic demo content?
4. Which robot controller/telemetry contract provides truthful speaking and
   movement status, if physical movement is ever in scope? The current
   AskOrAct robot stub does not provide telemetry.
5. How will the Python API be launched, secured, discovered, and packaged with
   the desktop product?
6. What authentication, audit, privacy, retention, and deployment controls are
   required before any hospital pilot?
7. Does any future component need Go, or can the Python API and Rust shell
   remain sufficient?
