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
- Show simulated voice states and a readable transcript/caption. Do not access
  the microphone, record audio, or play generated speech in this prototype.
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
