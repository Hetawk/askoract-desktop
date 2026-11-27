# Quality and visual verification workflow

This is the working checklist for each desktop change. See
[`AGENTS.md`](../AGENTS.md) for concise coding rules and
[`PROJECT_BRIEF.md`](./PROJECT_BRIEF.md) for product constraints.

## Before implementation

1. Describe the outcome, scope, constraints, and verification.
2. Read the relevant screen, API contract, project brief, and accepted decisions.
3. For UI work, use the `design-ui` workflow: frame the user/task, inspect local
   patterns, plan hierarchy and states, then implement one vertical slice.
4. Record material product or technical decisions in the project brief or a
   dated ADR. Keep unresolved requirements visible rather than guessing.

## Automated and native checks

After npm dependencies are available:

```powershell
npm run typecheck
npm run build
```

For changes with behavior, add focused tests to the project test setup before
relying on manual checks. A test runner is not configured in the starter yet.

When Rust and Windows Tauri prerequisites are installed, run:

```powershell
npm run tauri dev
```

Smoke-test app launch, relevant interactions, error handling, and shutdown.
Check the browser console and native logs for errors; never log patient data or
credentials.

## Visible UI review

Every user-visible screen change must be rendered and reviewed before handoff.
The current baseline is 1280×800; confirm additional hospital workstation
viewports with the project owner. Capture a screenshot of the actual app at the
agreed viewport(s), plus
the important states for that feature (default, loading, empty, error, disabled,
and focus as applicable). Review hierarchy, text readability, clipping,
navigation, and interaction feedback. Include the screenshot or a clear visual
handoff so the user can see what changed.

Do not treat a source-code inspection or a successful build as a visual review.
Do not capture real patient information in screenshots. Use agreed synthetic
fixtures and redact machine/user-specific data.

For the recommendation-review screen, include synthetic/mocked coverage for:

- recommendation and evidence visible together, with ask/commit/abstain/escalate
  visually distinct and never presented as executed actions;
- the intended robot mascot and a clear separation between brand/avatar art,
  voice-speaking animation, and actual physical robot telemetry;
- voice idle/listening/processing/speaking/unavailable/error states, with a
  readable transcript/caption and explicit, testable controls;
- mocked robot disconnected/connected states for the prototype. The current
  AskOrAct robot stub has no telemetry; any later physical movement visuals
  require authorized, timestamped controller telemetry, never an agent
  response or invented state;
- workflow feedback/progress entries, including timestamps and recoverable
  errors, without patient identifiers or sensitive content.

The current demo includes explicit push-to-talk, local Whisper.cpp
transcription, and optional Qwen feedback. Verify that:

- microphone capture starts only after the user presses the control and stops
  on request; raw audio is not sent to the backend or written to disk;
- Qwen is called only after the synthetic/non-sensitive confirmation and
  explicit feedback request, and only transcript text is sent;
- transcript/feedback data is not persisted, and Qwen credentials never reach
  Vue/Tauri;
- system-voice playback is opt-in and starts only after the Speak feedback
  control is activated;
- the backend remains loopback-only and no robot commands are sent.

## Accessibility and safety review

For UI changes, apply `accessibility-review` and check:

- semantic headings, landmarks, labels, and status announcements;
- keyboard access, focus order, visible focus, and absence of traps;
- text/control contrast, including states and disabled controls;
- zoom/reflow at 200%, and reduced-motion behavior where motion exists;
- clear distinction between recommendation, evidence, and any human action;
- useful disconnected, missing-data, validation, and error states.
- voice status and transcript updates announced without relying on sound or
  animation; honor recording/consent controls and reduced motion.
- robot movement indicators identify their telemetry source and freshness and
  do not imply that the UI or model controls the robot.

Record findings and unresolved items. A checklist or automated scan is not a
claim of WCAG conformance or clinical readiness.

For app icon changes, verify every configured and platform-specific output is
derived from the approved mascot master and has the expected dimensions. Review
the icon in an actual bundle on each target OS; image-file validation alone is
not a native rendering check.

## Handoff record

Report:

- files/screens changed and the design or decision recorded;
- commands/tests run and their actual results;
- screenshots or visual review performed and the viewport/state covered;
- accessibility findings and remaining risks;
- environment blockers and next decisions.
