# Changelog

Release notes for AskOrAct Desktop. Each tagged release (`vX.Y.Z`) needs a
matching `## X.Y.Z` section here: the release workflow copies it into the GitHub
Release and the in-app update notice (`latest.json`). Keep entries in plain
language.

## Unreleased

- **Default wake phrase is "Hey Acuract".** Agent name Acuract (Ah-KYUR-akt);
  product UI brand stays AskOrAct. Whisper is primed with a short glossary
  prompt, and the matcher accepts pronunciation splits such as "hey a cure act"
  / "hey accurate". Saying "Hey Acuract, what should we ask next?" in one breath
  keeps the question. Override with `VITE_WAKE_PHRASE`.
- **You can always see what the mic hears.** Your words appear in the Live
  transcript while you speak. While waiting for the wake phrase, anything heard
  that did not match shows a short, fading "Heard …" hint, and an empty turn
  says "No speech heard".
- **Choose how a turn starts.** A Wake phrase / Direct talk switch in the Voice
  card: Direct talk is push-to-talk (Talk starts listening immediately, Stop
  ends it) and keeps the idle microphone off. English and Chinese.
- **Quiet rooms stay quiet.** Idle noise no longer makes the speech model
  repeatedly "hear" phantom phrases such as "Thank you.", which also stops the
  terminal flood. Set `ASKORACT_WHISPER_VERBOSE=1` for full engine logs.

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
