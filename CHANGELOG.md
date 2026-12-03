# Changelog

Release notes for AskOrAct Desktop. Each tagged release (`vX.Y.Z`) needs a
matching `## X.Y.Z` section here: the release workflow copies it into the GitHub
Release and the in-app update notice (`latest.json`). Keep entries in plain
language.

## Unreleased

## 0.1.6

- **Auto-speak replies.** When a recommend-only response arrives, AskOrAct
  reads it aloud with the system voice (Web Speech Synthesis). Use
  **Auto-speak on/off** next to the reply to mute; **Replay** speaks it again.
  Talking over the reply (barge-in) stops playback so you can continue the turn.

## 0.1.5

- **Default wake phrase is "Hey Acuract".** Agent name Acuract (Ah-KYUR-akt);
  product UI brand stays AskOrAct. Whisper is primed with a short glossary
  prompt, and the matcher accepts pronunciation splits such as "hey a cure act"
  / "hey accurate". Saying "Hey Acuract, what should we ask next?" in one breath
  keeps the question. Override with `VITE_WAKE_PHRASE`.
- **Multi-turn follow-up.** After a reply, you can speak the next turn without
  repeating the wake phrase for a short window.
- **Camera stays with the desktop app.** Shared Vite/browser or Cursor previews
  of `http://127.0.0.1:1420` no longer auto-grab the camera when you launch with
  `./commands`. If the camera is busy, the UI tells you to close the preview and
  Retry. Intentional `./commands --web` still uses the browser camera.
- **Local conversation history.** Completed turns (what you said, the
  recommend-only response, time, and mode) are saved on this device — SQLite in
  the Tauri app, or localStorage for `--web`. Audio and camera frames are not
  stored. History survives restart; Clear history removes it locally only.
- **Clearer in-app updates.** When a new version is available you see Update
  available, a download progress bar, then Restart now or Restart later — only
  AskOrAct Desktop restarts, not your computer. English and Chinese.

## 0.1.4

- **Voice model Install and Download now work on restricted networks.** If the
  main download host cannot be reached, AskOrAct retries with backoff, resumes
  a partly downloaded file, and tries alternate mirrors. Every file is checked
  against a fixed size and SHA-256 checksum before it is used, so a mirror can
  never install an unverified model.
- **Clear error messages.** When the model cannot be installed, the app now says
  why (connection timed out, server error, checksum mismatch, not enough disk
  space, file in use) in English and Chinese, instead of a generic message.
- **Retry works.** Retry install / Retry download now leave the error state as
  soon as the model is ready.
- **Local preview API fixes** for the model download, install, and cancel
  routes, plus a guard so two downloads never write the same file at once.

## 0.1.3

- First release with in-app updates: signed updater bundles and `latest.json`
  are published with each release.
