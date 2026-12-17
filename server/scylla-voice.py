"""Speaks for the game's server with Scylla's Band (https://github.com/lowkeytea/scyllasband).

The model's runtime is Python, the game's server is Node, so the server starts
this and talks to it over its pipes (server/scylla.ts). `npm run voice:setup`
installs what it needs.

    python scylla-voice.py <bundle directory> <threads>

In, on stdin, one JSON object to a line:
    {"id": 3, "text": "...", "voice": "felix", "speed": 1.0, "pitch": 0.0, "intensity": 0.4, "sound": "en_gb"}
"sound" is optional: the accent (see sounded(), below).
Out, on stdout, a JSON line and then, if it says so, that many bytes of 16-bit mono WAV:
    {"type": "ready", "voices": ["ariadne", ...]}
    {"type": "spoken", "id": 3, "bytes": 123456, "seconds": 2.57, "synthMs": 260}
    {"type": "error", "id": 3, "message": "..."}
    {"type": "failed", "message": "..."}      (could not start at all)
"""

import json
import os
import struct
import sys
import time

# The pipe carries sound, so nothing else may be written to it. Keep it to
# ourselves, and send whatever a library prints to the error stream instead.
pipe = os.fdopen(os.dup(sys.stdout.fileno()), "wb", buffering=0)
os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
sys.stdout = sys.stderr
if os.name == "nt":
    import msvcrt

    msvcrt.setmode(pipe.fileno(), os.O_BINARY)
sys.stdin.reconfigure(encoding="utf-8")


def send(header, body=b""):
    pipe.write(json.dumps(header).encode("utf-8") + b"\n" + body)


def wav(samples, rate):
    """16-bit mono WAV."""
    import numpy as np

    pcm = (np.clip(np.asarray(samples, dtype=np.float32).reshape(-1), -1.0, 1.0) * 32767.0).round().astype("<i2").tobytes()
    head = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt "
    head += struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return head + b"data" + struct.pack("<I", len(pcm)) + pcm


def number(value, lowest, highest, otherwise):
    try:
        return min(highest, max(lowest, float(value)))
    except (TypeError, ValueError):
        return otherwise


def sounded(runtime, sound):
    """Have the voice speak its English with another language's sound, until the returned function is called.

    Every voice was trained in its own English (American or British) and in Spanish, Italian, French,
    German and Vietnamese. The words are turned into English sounds as always; what changes is the
    language the model is told it is speaking, which is one number its graphs take. An American voice
    told it is speaking British English speaks as clearly as before, in the other accent; told it is
    speaking German, it speaks English with something of a German colouring. The runtime does not
    offer this (it refuses a voice a dialect it was not trained in), so it is done here, by standing
    in for the one function that looks the number up. If the runtime has changed so that this cannot
    be done, the line is spoken in the voice's own accent.
    """
    engine = getattr(runtime, "engine", None)
    index = getattr(engine, "language_index", None)
    known = getattr(engine, "language_to_id", {})
    if not isinstance(sound, str) or index is None or sound not in known:
        return lambda: None
    engine.language_index = lambda language: index(sound)

    def restore():
        engine.language_index = index

    return restore


def main():
    bundle, threads = sys.argv[1], int(sys.argv[2])
    try:
        from scyllasband import ScyllasBandRuntime, SynthesisRequest

        runtime = ScyllasBandRuntime.from_bundle(bundle, threads=threads)
        runtime.warmup()  # the first sentence is slow: get it out of the way
        voices = list(runtime.available_voices())
        sounds = sorted(getattr(getattr(runtime, "engine", None), "language_to_id", {}))
    except Exception as err:  # noqa: BLE001  (whatever it was, the server needs to hear of it)
        send({"type": "failed", "message": f"{type(err).__name__}: {err}"})
        return 1
    send({"type": "ready", "voices": voices, "sounds": sounds})

    # one line at a time, in the order the server sends them
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        ask = {}
        try:
            ask = json.loads(line)
            started = time.perf_counter()
            restore = sounded(runtime, ask.get("sound"))
            try:
                said = runtime.synthesize(
                    SynthesisRequest(
                        text=str(ask["text"]),
                        voice_id=str(ask["voice"]),
                        speed=number(ask.get("speed"), 0.75, 1.25, 1.0),
                        pitch=number(ask.get("pitch"), -2.0, 2.0, 0.0),
                        intensity=number(ask.get("intensity"), -2.0, 2.0, 0.0),
                    )
                )
            finally:
                restore()
            body = wav(said.audio, int(said.sample_rate))
            send(
                {
                    "type": "spoken",
                    "id": ask.get("id"),
                    "bytes": len(body),
                    "seconds": (len(body) - 44) / 2 / int(said.sample_rate),
                    "synthMs": (time.perf_counter() - started) * 1000.0,
                },
                body,
            )
        except Exception as err:  # noqa: BLE001
            send({"type": "error", "id": ask.get("id") if isinstance(ask, dict) else None, "message": f"{type(err).__name__}: {err}"})
    return 0


if __name__ == "__main__":
    sys.exit(main())
