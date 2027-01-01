# Changelog

Release notes for AskOrAct Desktop. Each tagged release (`vX.Y.Z`) needs a
matching `## X.Y.Z` section here: the release workflow copies it into the GitHub
Release and the in-app update notice (`latest.json`). Keep entries in plain
language.

## Unreleased

- **Model picker.** "Response model" lists the models that passed testing,
  shows which one is running, and says how to start one that is not. The app
  never starts or stops a model. Qwen3-8B stays the default.

- **Our own models by default.** Replies always come from the Qwen models on
  the Spark unless an external endpoint is switched on with
  `ASKORACT_ALLOW_EXTERNAL_MODEL=1`. The external option is hidden otherwise.
- **Clear Spark status.** When the selected Spark model does not answer, the
  app shows a notice with a Check again button, and offers the other Spark
  model if that one is up.
- **Camera and microphone on Mac.** The launcher opens a real app bundle, so
  macOS asks under the name "AskOrAct Desktop" and lists it in Privacy &
  Security. The blocked-camera and blocked-microphone messages now name the
  exact setting to switch on.
- **English and Chinese together.** On-device Whisper now transcribes in the
  chosen speech language (it was fixed to English). Chinese turns are no
  longer rejected as too short. Switching the screen language also switches
  the speech language and picks a matching voice. Replies come back in the
  language of the turn.
- **Patient kiosk and review screens.** The teammates' kiosk (opt-in from the
  top bar) and synthetic recommendation review are merged.
- **Capture a picture.** The live camera has a Capture picture button. The
  picture shows in the transcript with Use picture / Retake, stays in memory
  only, and can be sent to our own vision model for a plain description when
  one is running. Otherwise the app says "No vision model is running".
- **New frame.** A fixed top bar and a sidebar that collapses (Conversation,
  Sessions, Help, Patient kiosk). The app uses the full window width.
- **Reports by reader.** Staff get **Save report (PDF)** as the default, with
  a proper page layout, a time on every turn and page numbers; Chinese prints
  correctly. **More formats** offers a web page, a data export (versioned
  structure with a checksum) and a spreadsheet. A date range can be exported
  as data. Every print and saved file is recorded under the report.
- **Visit numbers and the staff queue.** A check-in at the kiosk gets a daily
  number (A first visit, B follow-up, R referral) and a slip with a QR code
  and barcode. Staff see it in **Incoming patients** within seconds, with a
  count badge, status buttons and a scan box. An identity step collects the
  name and an optional document; the number is stored encrypted and only its
  last four characters are shown. **Connections** lists the built-in queue and
  a hospital-system placeholder that sends nothing. Test mode: made-up
  details only.
- **Staff exit that answers.** A tap on **‹ Staff** now shows a clear
  instruction at once; holding shows a filling ring and "Keep holding…"; and
  leaving shows "Opening the staff workspace…" instead of a blank page.
- **Patient kiosk rebuilt.** One question per screen with a step count, large
  card choices, the same Back / Continue bar on every step, a Speak button
  beside the answer box, a review screen with Edit per answer, and a closing
  screen that clears itself. No camera or face capture on the first screen.
  English and Chinese throughout.
- **Print and save fixed.** Print now opens the system print dialog (it did
  nothing in the desktop window before). Save as opens a save dialog where
  you choose the folder, name and format. Every press shows a result: saved
  with the full path, cancelled, or an error.
- **Staff exit, second way.** Five quick taps on **‹ Staff** also leave the
  kiosk, for staff who cannot press and hold.
- **Faster, with clear waiting states.** Replies appear word by word as they
  are written. The top bar shows whether the model and the database are
  connected. The launcher opens in a few seconds when nothing changed
  (`--rebuild` forces a build). Shared spinner, progress bar and skeleton
  components replace ad hoc loading text.
- **Better voice by default.** Speech output now uses the best voice that is
  available: Kokoro on the Spark when its voice service is running, otherwise
  the most natural system voice for the language. Novelty system voices are
  never chosen. A voice you pick yourself is never replaced by another one.
- **Same controls in the same corner.** Language and Help sit at the top left
  on every screen, the kiosk included. Sources moved into the sidebar.
- **Kiosk exit for staff.** Press and hold **‹ Staff** at the top left for two
  seconds to leave the patient kiosk. Staff links are gone from the patient
  header.
- **Sessions and reports.** Saved turns are grouped into sessions with search.
  Each session has a report with Save, Print and Export JSON. Files stay on
  this computer in `Downloads/AskOrAct/`.
- **Guided tour.** Opens on first start; replay it from Help.
- **Calmer transcript.** It stops following new text when you scroll up and
  offers Jump to latest.
- **One command to run.** `npm run acuract` (or double-click `Acuract.command`,
  `Acuract.bat`, `Acuract.sh`) installs missing local dependencies, opens the
  tunnel, starts the API and the window, and stops them on exit.

## 0.1.12

- **Spark voice models.** Voice settings now discover Spark Whisper Base and
  Kokoro through the private SSH tunnel. Spark Whisper is used for turn
  transcription only when selected; local Whisper Tiny remains the wake-word
  detector and manual input fallback. Kokoro speech output is independently
  selectable, with system speech kept as a manual fallback.
- **Reliable voice startup.** The Spark service prepares its default Kokoro
  language pipeline before reporting ready, avoiding first-use downloads during
  speech playback.

## 0.1.11

- **Reliable Spark feedback.** Local Qwen requests now have enough time for
  slower models such as Qwen3-32B to finish, with a concise response limit.
  Generation timeouts are reported as timeouts instead of connection failures.
  The configured fallback keeps its existing response limit and timeout.

## 0.1.10

- **Branded Windows installer icon.** NSIS setup/uninstall now embed the AskOrAct
  mascot explicitly (`installerIcon` / `uninstallerIcon`). Regenerated
  `icon.ico` with classic BMP/DIB frames (PNG-only ICO frames left File Explorer
  showing the generic setup glyph). App `.exe`, shortcut, and taskbar icons keep
  using the same brand set; `icon.png` is listed in the Tauri bundle icons.
- **Live transcript hardening.** Interim words still stream while Listening after
  the 0.1.9 capture fix; the UI also accepts partials whenever the mic is in an
  active capture turn (not only when state is already `listening` /
  `requesting`), so ChatGPT-voice-style words keep appearing through brief state
  transitions.

## 0.1.9

- **Live transcript while Listening.** Fixed a 0.1.8 regression where
  `wake_paused` (TTS / feedback busy) discarded turn audio, so the UI could show
  Listening with a moving mic meter but no live words or draft. Talk, barge-in,
  and wake now force-unpause capture; busy UI only holds idle timers instead of
  clearing the buffer. Interim Whisper partials use a tighter cadence, pinned
  English decode for short clips, and stream into both the live transcript and
  the draft (EN + 中文 UX unchanged).

## 0.1.8

- **Reliable voice capture after wake / reply.** Bare “Hey Acuract” no longer
  ends the turn on the short mid-turn silence timer — the mic stays open for
  the full idle window. When Auto-speak is on, follow-up listening starts after
  the spoken reply (or on barge-in), so TTS does not consume the follow-up
  window. Native capture also freezes turn idle while TTS pauses the wake path.
- **Polished busy status copy.** Replaced “Figuring that out…” with short
  professional labels: Thinking… → Preparing recommendations… (long wait) →
  Speaking… (EN + 中文). Busy strip still never blanks while work is underway.

## 0.1.7

- **Cleaner conversation UI.** One surface: transcript + inline reply. Removed
  the Wake / Direct talk pill and the Response / Review / Workflow tabs.
  **Talk** stays as the accessible wake-phrase fallback. Workflow becomes a
  collapsible **How to use** guide. Top bar keeps Local-first + Local API
  status and adds a discreet **Contact** panel (EN + 中文). Narrow widths use
  a single scrolling column.
- **Named busy statuses.** Processing speech, figuring that out, still
  researching a recommend-only reply, and speaking reply — with a live status
  strip (EN + 中文). Wake-wait stays silent.
- **Queue while busy.** Extra speech or Send during a reply is acknowledged
  (“Got it — we’ll take that next”) and processed after the current reply —
  never silently dropped.
- **Silence UX.** Mid-turn empty capture → “I didn’t catch that”; follow-up
  silence → one soft check-in (“I’m still here…”) then back to Hey Acuract;
  idle timers freeze while TTS / feedback / queue work runs.
- **Thank-you close.** After a reply, “thank you” / “that’s all” (and 谢谢)
  ends the conversation gracefully without a bogus feedback request; optional
  short “You’re welcome” when Auto-speak is on. Wake-path phantom “Thank you.”
  from silence stays filtered.
- **Advanced sheet.** Auto-speak, barge-in, and speech language (EN / 中文 /
  FR). Typed **Send** matches Talk for feedback.
- Builds on 0.1.5–0.1.6: camera ownership, local turn history, in-app updater
  progress + Restart now/later, auto-speak.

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
