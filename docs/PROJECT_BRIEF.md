# AskOrAct Desktop project brief

**Status:** early development; initial shell only

**Last updated:** 2026-11-27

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
- **Requested visible areas:** AskOrAct recommendation/evidence, voice status
  and transcript, robot speaking/motion status, and a live workflow feedback
  panel. Their hierarchy and interactions will be planned before implementation.
- **Prototype behavior:** mock-first. Use synthetic content, simulated voice
  states, a visual-only mascot speaking animation, and a non-PHI feedback trail.
  Do not capture/play audio or send robot commands. See
  [`ADR-0002`](./decisions/ADR-0002-recommendation-review-prototype.md).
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

The app lives at `py/askoract/desktop/` as a nested Git repository. The parent
Askoract Git repository ignores it; the desktop repository owns its code,
dependencies, and release history. See
[`ADR-0001-desktop-stack-and-repository.md`](./decisions/ADR-0001-desktop-stack-and-repository.md).

The starter shell has no API integration, authentication, persistence, or
patient-data handling. Define and document the API contract, authorization,
audit, data-retention, and failure behavior before adding integration.

The parent `src/robot/` contract currently supports typed display, speak, and
escalate notifications through an in-memory stub only. It has no hardware I/O,
motion commands, or robot telemetry. The first prototype may animate the
mascot to indicate simulated speech, but must label that as UI-only and must
not imply the physical robot is moving.

## Current state and blockers

- Tauri v2/Vue/TypeScript scaffold and a static development landing screen exist.
- The first planned screen is recommendation review; voice/robot visibility and
  workflow feedback are requirements for its design, not implemented features.
- The parent AskOrAct repo was fast-forwarded through `de617c7`; it now contains
  the requested `logo_futuristic-robot-doctor-ui-assistant.png` and the related
  `futuristic-robot-doctor-ui-assistant.png` design reference. The mascot was
  copied to `src/assets/` and the reference to `docs/references/` in this
  nested desktop repo; both copies were SHA-256 verified.
- The nested desktop repository uses `main`, with `origin/main` pointing to the
  initial scaffold commit `817a0d0`; the older `origin/master` LICENSE history
  remains.
- All requested Tauri PNG, Windows ICO/tile, and macOS ICNS variants now use
  the mascot; native rendering on target operating systems remains unverified.
- npm dependencies are installed and recorded in `package-lock.json`.
  `npm run build` passed, including `vue-tsc --noEmit` and the Vite production
  build.
- Rust/Cargo are unavailable on the current machine, so the native desktop
  application has not been built or launched.
- The starter screen rendered in the Vite browser preview. It has not yet been
  rendered in the native window and is not the planned recommendation-review
  screen. A static text-contrast check passed for sampled colors; this is not a
  full accessibility review.

Update this section when blockers are resolved or the implementation state
changes. Do not describe an unrun build or unseen screen as verified.

## Open decisions

1. What exact recommendation-review journey and user role should the first
   screen support?
2. Which workstation resolutions and Windows versions must be supported
   beyond the 1280×800 design baseline?
3. How will voice consent, recording, transcript retention, and playback work?
4. Which robot controller/telemetry contract provides truthful speaking and
   movement status, if physical movement is ever in scope? The current
   AskOrAct robot stub does not provide telemetry.
5. How will the Python API be launched, secured, discovered, and packaged with
   the desktop product?
6. What authentication, audit, privacy, retention, and deployment controls are
   required before any hospital pilot?
7. Does any future component need Go, or can the Python API and Rust shell
   remain sufficient?
