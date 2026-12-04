#!/usr/bin/env python3
"""Loopback-only Whisper Base and Kokoro service for the Spark host."""

from __future__ import annotations

import argparse
import io
import json
import math
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading

import numpy as np
import soundfile as sf
import torch
from kokoro import KModel, KPipeline
from transformers import AutoProcessor, WhisperForConditionalGeneration

WHISPER_MODEL_PATH = Path("/home/ci2p/models/Whisper-Base")
KOKORO_MODEL_PATH = Path("/home/ci2p/models/Kokoro-82M")
SAMPLE_RATE = 16_000
MAX_AUDIO_SECONDS = 30
MAX_AUDIO_BYTES = SAMPLE_RATE * MAX_AUDIO_SECONDS * 4
MAX_TEXT_LENGTH = 4_000
SUPPORTED_LANGUAGES = {
    "a": "American English",
    "b": "British English",
    "e": "Spanish",
    "f": "French",
    "h": "Hindi",
    "i": "Italian",
    "j": "Japanese",
    "p": "Brazilian Portuguese",
    "z": "Mandarin Chinese",
}
LANGUAGES = {
    "en": "english",
    "fr": "french",
    "zh-CN": "chinese",
}


class SparkVoiceModels:
    def __init__(self) -> None:
        if not torch.cuda.is_available():
            raise RuntimeError("CUDA is required for Spark voice models.")
        self.lock = threading.Lock()
        self.whisper_processor = AutoProcessor.from_pretrained(
            WHISPER_MODEL_PATH, local_files_only=True
        )
        self.whisper = WhisperForConditionalGeneration.from_pretrained(
            WHISPER_MODEL_PATH,
            local_files_only=True,
            torch_dtype=torch.float16,
            low_cpu_mem_usage=True,
        ).to("cuda")
        self.kokoro = KModel(
            config=str(KOKORO_MODEL_PATH / "config.json"),
            model=str(KOKORO_MODEL_PATH / "kokoro-v1_0.pth"),
        ).to("cuda").eval()
        self.pipelines: dict[str, KPipeline] = {}
        self.voices = {
            path.stem: path.stem[0]
            for path in (KOKORO_MODEL_PATH / "voices").glob("*.pt")
            if path.stem and path.stem[0] in SUPPORTED_LANGUAGES
        }
        if not any(language == "a" for language in self.voices.values()):
            raise RuntimeError("No American English Kokoro voice is installed.")
        self.pipelines["a"] = KPipeline(
            lang_code="a", model=self.kokoro, device="cuda"
        )

    def transcribe(self, audio_bytes: bytes, language_code: str) -> str:
        if not audio_bytes or len(audio_bytes) > MAX_AUDIO_BYTES or len(audio_bytes) % 4:
            raise ValueError("Invalid or oversized audio payload.")
        if language_code not in LANGUAGES:
            raise ValueError("Unsupported speech language.")
        audio = np.frombuffer(audio_bytes, dtype="<f4")
        if not np.isfinite(audio).all():
            raise ValueError("Audio contains invalid samples.")
        if audio.size == 0:
            raise ValueError("Audio payload is empty.")
        with self.lock, torch.inference_mode():
            features = self.whisper_processor(
                audio, sampling_rate=SAMPLE_RATE, return_tensors="pt"
            ).input_features.to("cuda", dtype=torch.float16)
            tokens = self.whisper.generate(
                features,
                language=LANGUAGES[language_code],
                task="transcribe",
                max_new_tokens=128,
            )
            return self.whisper_processor.batch_decode(
                tokens, skip_special_tokens=True
            )[0].strip()

    def synthesize(self, text: str, voice: str) -> bytes:
        if not text.strip() or len(text) > MAX_TEXT_LENGTH:
            raise ValueError("Speech text is empty or exceeds the size limit.")
        language = self.voices.get(voice)
        if language is None:
            raise ValueError("Unsupported Kokoro voice.")
        voice_path = KOKORO_MODEL_PATH / "voices" / f"{voice}.pt"
        if not voice_path.is_file():
            raise RuntimeError("The selected Kokoro voice is not installed.")
        with self.lock, torch.inference_mode():
            pipeline = self.pipelines.get(language)
            if pipeline is None:
                pipeline = KPipeline(
                    lang_code=language, model=self.kokoro, device="cuda"
                )
                self.pipelines[language] = pipeline
            chunks = list(pipeline(text, voice=str(voice_path)))
            if not chunks:
                raise RuntimeError("Kokoro returned no audio.")
            audio = torch.cat(
                [chunk[2].detach().cpu() for chunk in chunks]
            ).numpy()
            if audio.size == 0 or not math.isfinite(float(np.max(np.abs(audio)))):
                raise RuntimeError("Kokoro returned invalid audio.")
            buffer = io.BytesIO()
            sf.write(buffer, audio, 24_000, format="WAV", subtype="PCM_16")
            return buffer.getvalue()

    def available_voices(self) -> list[dict[str, str]]:
            return [
                {"id": voice, "language": SUPPORTED_LANGUAGES[language]}
                for voice, language in sorted(self.voices.items())
            ]


class VoiceRequestHandler(BaseHTTPRequestHandler):
    models: SparkVoiceModels

    def log_message(self, _format: str, *_args: object) -> None:
        return

    def _send_json(self, status: int, payload: dict[str, object]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"ok": True})
            return
        if self.path == "/v1/models":
            self._send_json(
                200,
                {
                    "speech_to_text": "whisper-base",
                    "text_to_speech": "kokoro-82m",
                    "voices": self.models.available_voices(),
                },
            )
            return
        self._send_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "invalid_content_length"})
            return

        if self.path == "/v1/audio/transcriptions":
            if content_length <= 0 or content_length > MAX_AUDIO_BYTES:
                self._send_json(413, {"error": "audio_size_invalid"})
                return
            language = self.headers.get("X-Speech-Language", "en")
            try:
                text = self.models.transcribe(self.rfile.read(content_length), language)
            except ValueError as error:
                self._send_json(400, {"error": str(error)})
                return
            except Exception:
                self._send_json(503, {"error": "whisper_inference_failed"})
                return
            self._send_json(200, {"text": text})
            return

        if self.path == "/v1/audio/speech":
            if content_length <= 0 or content_length > 32_000:
                self._send_json(413, {"error": "request_size_invalid"})
                return
            try:
                body = json.loads(self.rfile.read(content_length))
            except (json.JSONDecodeError, UnicodeDecodeError):
                self._send_json(400, {"error": "invalid_json"})
                return
            if not isinstance(body, dict):
                self._send_json(400, {"error": "json_object_required"})
                return
            text = body.get("text")
            voice = body.get("voice")
            if not isinstance(text, str) or not isinstance(voice, str):
                self._send_json(400, {"error": "text_and_voice_required"})
                return
            try:
                audio = self.models.synthesize(text, voice)
            except ValueError as error:
                self._send_json(400, {"error": str(error)})
                return
            except Exception:
                self._send_json(503, {"error": "kokoro_inference_failed"})
                return
            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(audio)))
            self.end_headers()
            self.wfile.write(audio)
            return

        self._send_json(404, {"error": "not_found"})


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18916)
    args = parser.parse_args()
    if args.host not in {"127.0.0.1", "::1"}:
        parser.error("The Spark voice service must bind to loopback.")
    if not 1 <= args.port <= 65535:
        parser.error("Port must be between 1 and 65535.")

    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
    VoiceRequestHandler.models = SparkVoiceModels()
    server = ThreadingHTTPServer((args.host, args.port), VoiceRequestHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
