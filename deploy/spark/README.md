# AskOrAct Spark model services

The Qwen, Whisper, and Kokoro services bind to Spark loopback only. The desktop
reaches them through its SSH alias (`askoract`) and local forwards on ports
18800–18802; the Spark model ports must not be opened to the public network.

The service units expect the verified model directories under
`~/models/` and vLLM in `~/miniconda3`. Install the Whisper/Kokoro runtime into
an isolated virtual environment that can see the existing Spark PyTorch
installation:

```sh
mkdir -p ~/venvs ~/services/askoract-models ~/.config/systemd/user
~/miniconda3/bin/python -m venv --system-site-packages ~/venvs/askoract-voice
~/venvs/askoract-voice/bin/python -m pip install \
  'kokoro==0.7.4' soundfile 'spacy==3.8.18' 'misaki[zh]'
~/venvs/askoract-voice/bin/python -m spacy download en_core_web_sm
```

Copy `scripts/spark_voice_service.py` into
`~/services/askoract-models/`, then copy the three `.service` files here into
`~/.config/systemd/user/`. Start and verify the loopback services:

```sh
systemctl --user daemon-reload
systemctl --user enable --now askoract-qwen3-8b askoract-qwen3-32b askoract-voice-models
systemctl --user --no-pager status askoract-qwen3-8b askoract-qwen3-32b askoract-voice-models
```

The tested GPU budget reserves 20% for Qwen3-8B and 68% for Qwen3-32B. The
remaining capacity leaves room for Whisper Base and Kokoro. Keep the 1,024-token
context and single sequence caps unless the Spark memory budget is deliberately
retested.

User services start while the `ci2p` user manager is active. To keep them
running after logout and start them at boot, enable user lingering from an
administrator shell:

```sh
sudo loginctl enable-linger ci2p
```

The local desktop API starts an SSH tunnel supervisor with loopback-only
forwards. SSH keepalives detect broken connections; the supervisor reconnects
with bounded backoff after a network change. Its target is
`ASKORACT_SPARK_SSH_TARGET=askoract` (override the alias in `desktop/.env` if
needed). No Spark port needs to be exposed publicly.

The desktop discovers Spark Whisper Base and Kokoro through the private SSH
tunnel. Selecting Spark Whisper routes user-turn audio to the server; local
Whisper Tiny remains the wake-word detector and an available manual fallback.
Selecting Kokoro sends reply text for synthesis and plays the returned audio.
System speech remains available as a separate fallback. Voice audio and text
stay on the loopback-forwarded SSH connection; the Spark model ports must not
be exposed publicly.
