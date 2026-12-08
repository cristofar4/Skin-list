"""Generate the trailer narration with a local Kokoro TTS model (female voice).

usage: python vo.py MODEL.onnx VOICES.bin OUT_DIR
Writes one WAV per line plus vo.json with durations.
"""
import json, sys, os
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

# each line: key, [phrase, pause seconds, phrase, ...], speed (lower is slower)
LINES = [
    ("s1", ["This is Skins List."], 0.84),
    ("s2", ["Every character and every outfit,", 0.12, "in one glass case."], 0.9),
    ("s3", ["Pick a skin,", 0.1, "and it steps right out of the screen."], 0.9),
    ("s4a", ["Make it wave."], 0.9),
    ("s4b", ["Dance."], 0.9),
    ("s4c", ["Spin."], 0.9),
    ("s4d", ["Or strike a pose."], 0.88),
    ("s5a", ["Browse the whole collection."], 0.9),
    ("s5b", ["Search it."], 0.9),
    ("s5c", ["Filter it."], 0.9),
    ("s6", ["Open any skin up close,", 0.1, "and add it to your cart."], 0.92),
    ("s7a", ["See what's trending,"], 0.9),
    ("s7b", ["and count down to the next drop."], 0.9),
    ("s8", ["Your profile,", 0.08, "your progress,", 0.08, "your settings."], 0.9),
    ("s9", ["And a checkout that takes one tap."], 0.88),
    ("s10", ["On your desktop,", 0.12, "or in your pocket."], 0.88),
    ("s11a", ["Skins List."], 0.8),
    ("s11b", ["Find the one that feels like you."], 0.8),
]

def trim(x, sr, thr=0.008, pad=0.06):
    a = np.abs(x)
    idx = np.where(a > thr)[0]
    if len(idx) == 0:
        return x
    s = max(0, idx[0] - int(pad * sr)); e = min(len(x), idx[-1] + int(pad * sr))
    return x[s:e]

def main():
    model, voices, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    k = Kokoro(model, voices)
    # a blend of two expressive American female voices
    style = k.get_voice_style("af_heart") * 0.75 + k.get_voice_style("af_bella") * 0.25
    meta = {}
    for key, parts, speed in LINES:
        chunks, sr = [], 24000
        for part in parts:
            if isinstance(part, (int, float)):
                chunks.append(np.zeros(int(part * sr), dtype=np.float32)); continue
            samples, sr = k.create(part, voice=style, speed=speed, lang="en-us")
            chunks.append(trim(np.asarray(samples, dtype=np.float32), sr, pad=0.03))
        samples = np.concatenate(chunks)
        peak = np.max(np.abs(samples)) or 1
        samples = samples / peak * 0.89
        sf.write(os.path.join(out, f"{key}.wav"), samples, sr, subtype="PCM_16")
        text = " ".join(p for p in parts if isinstance(p, str))
        meta[key] = {"text": text, "dur": round(len(samples) / sr, 3)}
        print(key, meta[key]["dur"], text)
    json.dump(meta, open(os.path.join(out, "vo.json"), "w"), indent=1)

if __name__ == "__main__":
    main()
