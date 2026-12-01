# AskOrAct Desktop

The desktop client is a separate Tauri application inside the AskOrAct research
repository. It uses a Vue + TypeScript frontend and a small Rust/Tauri shell.
AskOrAct's Python API remains the source of agent policy and runtime behavior;
Go is deferred until a separate service responsibility is established.

The primary screen is a fixed-height conversation workspace: the live transcript
fills the left side, while push-to-talk, an explicit Start/Stop camera preview,
and the Feedback, Review, and Workflow tools stay together on the right. The
page itself does not scroll; long conversation and tool content scroll inside
their panels. Use synthetic, non-sensitive demo text only. This prototype is
not clinical decision support and does not control a robot.

## Development

Install the JavaScript dependencies from this directory:

```sh
npm install
```

Run the desktop app and its Vue/Vite development server together:

```sh
./commands
```

The launcher reuses a healthy local feedback API or starts it from the
repository's backend environment, then starts Tauri and Vite on port 1420.
When the desktop process exits, it stops only a backend it started and removes
the development-only Rust build cache; it does not remove release installers.
Open
<http://localhost:1420> in a browser as well if you want to view the same
frontend there. Do not start a second Vite server on port 1420 at the same time.

To run only the frontend in a browser, use:

```sh
npm run dev
```

Alternatively, run the desktop app directly with:

```sh
npm run tauri dev
```

Native builds require Rust/Cargo and the platform's Tauri prerequisites.
To build a release installer, run `./commands-build`. The script keeps the
installer available while you install and close the app; press Enter in that
terminal to remove the generated Tauri and frontend build outputs. If you stop
before confirming, the installer remains available. The Whisper model and
other per-user app data are outside these build directories and are not removed.

## Backend, Qwen feedback, and database

The desktop uses synthetic content. Local push-to-talk transcription runs
through Whisper.cpp; raw audio stays on-device and is not saved. Qwen feedback
is optional: the user must confirm the transcript contains no patient or other
sensitive information and then request feedback. Only transcript text is sent
to the configured Qwen endpoint. Do not assume provider retention/training
terms; use synthetic demo content only.

The local Whisper model is downloaded only after selecting **Download local
model** in the desktop app. The voice panel shows download percentage and a
progress bar; the app verifies the expected file size and SHA-256 checksum
before marking the model ready. Keep the app open until installation finishes.
If it fails, the panel offers a retry. On macOS, the verified model is kept at
`~/Library/Application Support/com.askoract.desktop/ggml-tiny.bin`; other
platforms use the app's per-user application-data directory. The model is not
stored in the Git repository. If it is absent on another computer, the same
download control installs it there.

The Qwen URL/key and `DATABASE_URL` belong to the Python backend, never the
packaged Vue/Tauri client. Variable **names** (see `.env.example`):

- `QWEN_API_URL` — HTTPS OpenAI-compatible base (HTTP allowed only for localhost)
- `QWEN_API_KEY` — server-side bearer token (never put in `VITE_*`)
- `QWEN_MODEL` — optional; defaults to `qwen3.8-max`
- `DATABASE_URL` — optional metadata DB only

For local development (API + desktop + camera):

1. Copy `.env.example` to `.env` and paste real `QWEN_*` values yourself.
   Keep `.env` private; never paste secret values into source files, chat, or logs.
   `commands-backend` loads allowlisted names from `desktop/.env` first, then
   the parent `askoract/.env` for any still-unset keys. Prefer putting demo
   Qwen credentials in `desktop/.env`.
2. From the AskOrAct parent root, install the backend extras in a virtual
   environment: `python3 -m venv .venv && .venv/bin/python -m pip install -e '.[api,database]'`.
3. Optionally verify config without printing secrets:
   `sh desktop/commands-backend --check-config` (booleans only; exit `0` when
   `QWEN_API_URL` and `QWEN_API_KEY` are set). `GET /health` also reports
   `qwen_feedback_configured` as a boolean.
4. Run `sh desktop/commands` (or `./commands` from this directory). It starts
   the local API if one is not already responding. To run only the API, use
   `sh desktop/commands-backend` in a separate terminal.
5. Open the Tauri window, or use `npm run dev` at <http://localhost:1420> for
   a browser preview. Camera works via `getUserMedia` on localhost / desktop
   even when the Whisper native build is blocked — use **Start camera** /
   **Stop camera** (never ambient). Capture still runs a local quality cue;
   vision API upload is not enabled in this build.
6. To apply the additive, metadata-only PostgreSQL schema, run
   `sh desktop/commands-backend --migrate`. The migration is not automatic.

The development API binds to `127.0.0.1:8765`; do not expose this unauthenticated
demo endpoint publicly. PostgreSQL stores only fixed workflow states and
allowlisted error codes—never transcript text, audio, or feedback. The desktop
`.gitignore` excludes `.env` and `.env.*` except `.env.example`.

### Inspecting the PostgreSQL metadata tables

After applying the migration, the `askoract` schema contains three tables:

- `schema_migrations` records which migration has been applied.
- `workflow_sessions` stores session ID, kind, status, and start/end timestamps.
- `workflow_events` stores event type, status, error code, and occurrence time.

These are metadata-only tables. They contain no transcript, audio, feedback,
patient-content, or credentials fields.

Run the commands below from a shell where `DATABASE_URL` is securely available.
`psql` does not automatically load `desktop/.env`; do not paste or print the
connection string in a terminal transcript.

```sh
# List the tables in the AskOrAct schema.
psql "$DATABASE_URL" -c '\dt askoract.*'

# Inspect each table's columns, indexes, and constraints.
psql "$DATABASE_URL" -c '\d+ askoract.schema_migrations'
psql "$DATABASE_URL" -c '\d+ askoract.workflow_sessions'
psql "$DATABASE_URL" -c '\d+ askoract.workflow_events'

# See which migration versions are applied.
psql "$DATABASE_URL" -c \
  'SELECT version, applied_at FROM askoract.schema_migrations ORDER BY applied_at;'

# View recent sessions.
psql "$DATABASE_URL" -c \
  'SELECT session_id, session_kind, status, started_at, ended_at
   FROM askoract.workflow_sessions
   ORDER BY started_at DESC LIMIT 50;'

# View recent events; error_code is an allowlisted code, not free text.
psql "$DATABASE_URL" -c \
  'SELECT event_id, session_id, event_type, status, error_code, occurred_at
   FROM askoract.workflow_events
   ORDER BY occurred_at DESC LIMIT 100;'
```

If `\dt` reports no tables, verify that `DATABASE_URL` points to the intended
database and rerun the documented migration command. The app does not migrate
the database automatically.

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
