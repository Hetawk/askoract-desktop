# ADR-0001: Desktop stack and repository boundary

- **Status:** accepted
- **Date:** 2026-11-27
- **Decision owners:** AskOrAct project owner

## Context

AskOrAct has an existing Python research and agent runtime, and needs to begin a
separate desktop surface without disturbing that foundation. The desktop should
be developed and pushed independently. The initial target is desktop-first;
mobile remains a later decision.

## Decision

- Use **Tauri v2** with a **Vue + TypeScript** frontend and a small **Rust**
  desktop shell.
- Keep agent policy, evidence, recommendations, and evaluation in the existing
  **Python AskOrAct API/runtime**. The desktop consumes documented API
  contracts; it must not reproduce clinical logic.
- **Defer Go** unless a separate service responsibility is documented and
  justified.
- Keep the app at `py/askoract/desktop/`, initialize its own Git repository, and
  ignore that directory from the parent AskOrAct repository.

## Consequences

- Desktop UI and release changes can evolve independently of the Python
  research repository.
- Native development requires Rust and the Windows Tauri build prerequisites.
- The parent repository does not track the nested app's source; shared
  contracts and documentation must be referenced deliberately.
- API startup/packaging, authentication, authorization, audit, and data
  retention remain design work before backend integration.
- Tauri's mobile capability is not assumed; mobile platform choice will be
  revisited after desktop contracts stabilize.

## Safety boundary

This decision does not authorize clinical deployment. The initial shell is
development-only, uses no patient data, and cannot execute clinical actions.
