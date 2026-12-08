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
    ("l1", ["Remember the first skin you ever wore?"], 0.8),
    ("l2", ["The one that made you feel", 0.42, "unstoppable."], 0.78),
    ("l3", ["We kept every one of those moments."], 0.82),
    ("l4", ["Skins List.", 0.5, "Every character.", 0.3, "Every outfit.", 0.35, "All in one glass case."], 0.82),
    ("l5", ["Step closer.", 0.4, "They don't just stand there.", 0.35, "They move."], 0.84),
    ("l6", ["Browse the whole collection.", 0.3, "Search it, filter it,", 0.15, "and see every skin up close."], 0.88),
    ("l7", ["See what's trending,", 0.2, "the moment it drops."], 0.86),
    ("l8", ["Your profile.", 0.25, "Your progress.", 0.3, "And a checkout that takes one tap."], 0.86),
    ("l9", ["And yes.", 0.45, "They have attitude."], 0.8),
    ("l10", ["Skins List.", 0.55, "Find the one that feels like you."], 0.78),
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
