# AskOrAct Desktop

The desktop client is a separate Tauri application inside the AskOrAct research
repository. It uses a Vue + TypeScript frontend and a small Rust/Tauri shell.
AskOrAct's Python API remains the source of agent policy and runtime behavior;
Go is deferred until a separate service responsibility is established.

This repository currently contains only the generated application shell. It
does not connect to a backend, process patient information, or provide clinical
decision support.

## Development

Install the JavaScript dependencies:

```powershell
npm install
```

Run the frontend in a browser:

```powershell
npm run dev
```

Run the native desktop app:

```powershell
npm run tauri dev
```

Native builds require the Tauri Windows prerequisites, including Rust and the
Microsoft C++ build tools. The machine used to create this repository does not
currently have Rust/Cargo on `PATH`.

## Repository boundary

`desktop/` is ignored by the parent Askoract Git repository and has its own Git
repository. Run Git commands from this directory. The parent repository keeps
the Python research/runtime and its API; this app owns only the desktop
presentation and native shell.

## Workflow and skills

Follow [AGENTS.md](AGENTS.md) for the standard implementation, verification,
accessibility, and handoff workflow. The developer environment already has
`lean-context`, `design-ui`, `accessibility-review`, `skill-safe-install`,
`askoract-desktop-workflow`, and `git-identity-push` synced to both Copilot and
Cursor at the user level. The shared skill sources live in
[`../../skills/packages/`](../../skills/packages/); sync them with its
`sync.ps1` rather than copying skills into this app.

Use synthetic or otherwise approved non-sensitive data during development.
This project is not a medical device and is not approved for clinical use.

## Project documentation

- [Project brief and open decisions](docs/PROJECT_BRIEF.md)
- [App icon assets and platform variants](docs/ICON_ASSETS.md)
- [Quality, testing, visual review, and accessibility workflow](docs/QUALITY_WORKFLOW.md)
- [Accepted desktop architecture decision](docs/decisions/ADR-0001-desktop-stack-and-repository.md)
- [Mock-first recommendation-review decision](docs/decisions/ADR-0002-recommendation-review-prototype.md)
