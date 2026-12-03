# Desktop development rules

## Standard workflow

1. **Frame the task.** State the outcome, scope, constraints, and verification.
   Read the relevant project docs, existing code, and API contract. Keep
   [`docs/PROJECT_BRIEF.md`](docs/PROJECT_BRIEF.md) current with shared intent,
   constraints, status, and open decisions. For hospital-facing features, also
   check the parent AskOrAct hospital deployment requirements.
2. **Plan the boundary.** Keep presentation in Vue, desktop integration in
   narrowly scoped Tauri/Rust commands, and AskOrAct policy/runtime in Python.
   Resolve material behavior or UI decisions before implementation.
3. **Implement one slice.** Follow existing patterns and keep changes focused.
   For UI work, use the `design-ui` brief → inspect → screen plan → implement
   routine; build one vertical slice instead of a broad redesign.
4. **Verify behavior.** Run the narrow relevant tests and `npm run build`.
   For UI changes, inspect the rendered screen and keyboard/focus behavior at
   target sizes; use `accessibility-review` for semantic, contrast, zoom/reflow,
   and reduced-motion checks.
5. **Update and hand off.** Update directly related docs and report the changes,
   checks run, unresolved risks, and any decisions still needed.

Use [`docs/QUALITY_WORKFLOW.md`](docs/QUALITY_WORKFLOW.md) for the full test,
visual-review, and accessibility checklist. Record accepted architecture choices
as ADRs under `docs/decisions/`.
Use `askoract-desktop-workflow` for this app and `git-identity-push` before
an authorized GitHub commit or push.

If dependencies or tools are unavailable, report the exact blocker; do not
claim an unrun build, visual review, or accessibility check as passed.

## Architecture and safety

- Keep the UI, Tauri shell, and AskOrAct Python runtime as separate boundaries.
- Treat the existing Python API as the only source of AskOrAct policy and
  recommendations; do not reimplement clinical logic in Vue, Rust, or Go.
- Do not add a Go service without a distinct, documented responsibility.
- Do not introduce patient data, credentials, or real clinical workflows into
  the starter shell unless explicitly approved for a gated training path.
- Keep recommendations visibly separate from actions. Never send, sign, write
  to a record, or trigger a clinical action from the UI.
- Voice status and robot motion must be observable, not invented: physical
  movement indicators require authorized controller telemetry, and the UI must
  never dispatch actuator commands.
- Wake-phrase-first UX (default `Hey Acuract`, configurable) with an
  accessible Talk fallback. Local utterance transcription uses Whisper.cpp in
  Tauri; audio must not be uploaded or saved. Web Speech may listen for the
  wake phrase while idle where the runtime supports it.
- Camera opens by default on load in the native Tauri window (and intentional
  `--web` mode); shared Vite/browser preview tabs of `:1420` must not auto-grab
  the camera. Stop camera remains. Frames stay in local memory unless a future
  gated vision upload is enabled.
- Completed turns (transcript text + recommend-only responses) persist locally
  via SQLite in Tauri (or localStorage for `--web`); never upload unless the
  user requests feedback through the existing loopback path.
- After a completed turn, validated transcript text may auto-request local
  Qwen feedback (fail closed on empty/noise). Keep Qwen credentials in the
  Python backend environment, never in the frontend. Lock input while
  listening, thinking, or speaking.
- New recommend-only replies auto-speak by default (Web Speech Synthesis) with
  an in-app Auto-speak on/off toggle; Replay remains for manual playback.
  Pause/cancel TTS on barge-in when the user starts a mic turn. Do not send
  robot commands or infer physical movement.
- Show workflow progress and feedback with safe status/error details; never
  expose PHI in logs, screenshots, or notifications.
- Keep capture, retention, and stop behavior visible and tested. Prefer clean
  product language (ask / recommend / abstain / escalate) with one concise
  research/recommend-only line — avoid disclaimer walls.
- Add only the Tauri commands and capabilities needed for a specific feature;
  avoid generic shell, filesystem, or network access.
- Do not assume API routes or response shapes. Confirm them in the Python API
  and document the contract before integration. Keep the demo API loopback-only.
- Preserve keyboard access, semantic controls, visible focus, and clear loading,
  empty, and error states as UI features are added.
- Keep all Tauri platform icons derived from the approved mascot source. See
  [`docs/ICON_ASSETS.md`](docs/ICON_ASSETS.md); do not leave scaffold icons in
  the bundle.
- Before a GitHub commit or push, identify the remote owner and use
  `git-identity-push` to select and verify the correct `gsu` identity.
  Never commit or push without explicit user authorization.
- Use `lean-context` to keep work bounded and avoid unnecessary exploration.
- Use `skill-safe-install` before considering a third-party skill; do not
  duplicate the installed user-level skills in this repository.
- Run `npm run build` after frontend changes. Native Tauri validation also
  requires the Rust and Windows build prerequisites.
