"""Narration for the motion edits, voiced with a local Kokoro TTS model (female voice).

usage: python vo.py <gpt|claude> MODEL.onnx VOICES.bin OUT_DIR
Writes one WAV per line plus vo.json with each line's duration.
"""
import json, sys, os
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

# each line: key, [phrase, pause seconds, phrase, ...], speed (lower is slower)
SCRIPTS = {
    'gpt': [
        ('i1', ['Every big idea', 0.08, 'starts with a question.'], 0.92),
        ('i2', ['This is ChatGPT.'], 0.86),
        ('home', ["Just ask,", 0.08, "the way you'd say it."], 0.94),
        ('type', ['Like a neon poster for your band.'], 0.95),
        ('gen', ['And watch it come to life.'], 0.92),
        ('save', ['Save it in a tap.'], 0.95),
        ('lib', ['Everything you make,', 0.06, 'in one place.'], 0.95),
        ('code', ['Then turn it into a website,', 0.08, 'with the code ready to copy.'], 0.98),
        ('voice', ['Or simply talk to it.'], 0.92),
        ('c0', ['And you choose the model.'], 0.92),
        ('c1', ['Luna is the fastest,', 0.06, 'for quick everyday tasks.'], 0.95),
        ('c2', ['Sol is the everyday pick,', 0.06, 'with strong reasoning.'], 0.95),
        ('c3', ['Astra is the most powerful,', 0.06, 'for your hardest problems.'], 0.95),
        ('f0', ['A few things', 0.06, 'you might not know.'], 0.92),
        ('f1', ['Snap a photo,', 0.08, 'and ask it anything about it.'], 0.95),
        ('f2', ['Deep research reads dozens of sources,', 0.08, 'and writes you a cited report.'], 0.97),
        ('f3', ['Agent mode can use its own browser to get things done,', 0.06, 'and checks with you first.'], 0.99),
        ('f4', ['And it can translate a conversation,', 0.06, 'out loud.'], 0.95),
        ('c4', ['Pick the one that fits the job.'], 0.92),
        ('o1', ['ChatGPT.'], 0.86),
        ('o2', ['Ask anything.'], 0.88),
    ],
    'claude': [
        ('i1', ['Every big idea', 0.08, 'starts with a conversation.'], 0.92),
        ('i2', ['This is Claude.'], 0.86),
        ('home', ['Tell it what you want to build.'], 0.94),
        ('type', ['Like a habit tracker.'], 0.94),
        ('think', ['Claude thinks it through,'], 0.94),
        ('build', ['then builds it, live,', 0.06, 'right beside the chat.'], 0.96),
        ('prev', ['Hit preview,', 0.06, 'and it just works.'], 0.94),
        ('checks', ['Every tap feels real.'], 0.94),
        ('pub', ['Publish it in one click.'], 0.94),
        ('term', ['And in your terminal,', 0.08, 'Claude Code writes it,', 0.04, 'tests it,', 0.04, 'and ships it.'], 0.98),
        ('c0', ["There's a Claude for every job."], 0.92),
        ('c1', ['Haiku is the fastest,', 0.06, 'and the lightest on cost.'], 0.95),
        ('c2', ['Sonnet balances speed and smarts,', 0.06, 'for everyday work.'], 0.96),
        ('c3', ['Opus thinks deeper,', 0.06, 'for complex projects.'], 0.95),
        ('c4', ['And Fable is the most capable,', 0.06, 'for the hardest problems.'], 0.95),
        ('f0', ['A few things', 0.06, 'you might not know.'], 0.92),
        ('f1', ['Claude can work in your browser,', 0.06, 'clicking and filling in forms for you.'], 0.97),
        ('f2', ['It can read hundreds of pages at once,', 0.06, 'and find the one line that matters.'], 0.97),
        ('f3', ['It builds real spreadsheets,', 0.06, 'with working formulas.'], 0.95),
        ('f4', ['And show it a photo,', 0.06, 'and it can work out where it was taken.'], 0.96),
        ('t1', ['We gave Haiku, Sonnet and Opus the same three tasks.', 0.1, 'All three got every one right.'], 0.97),
        ('c5', ['So pick the one that fits the job.'], 0.92),
        ('o1', ['Claude.'], 0.86),
        ('o2', ['What will you build next?'], 0.9),
    ],
}


def trim(x, sr, thr=0.008, pad=0.03):
    a = np.abs(x)
    idx = np.where(a > thr)[0]
    if len(idx) == 0:
        return x
    s = max(0, idx[0] - int(pad * sr)); e = min(len(x), idx[-1] + int(pad * sr))
    return x[s:e]


def main():
    film, model, voices, out = sys.argv[1:5]
    os.makedirs(out, exist_ok=True)
    k = Kokoro(model, voices)
    # a blend of two expressive American female voices, the same voice across both films
    style = k.get_voice_style('af_heart') * 0.75 + k.get_voice_style('af_bella') * 0.25
    meta = {}
    for key, parts, speed in SCRIPTS[film]:
        chunks, sr = [], 24000
        for part in parts:
            if isinstance(part, (int, float)):
                chunks.append(np.zeros(int(part * sr), dtype=np.float32)); continue
            samples, sr = k.create(part, voice=style, speed=speed, lang='en-us')
            chunks.append(trim(np.asarray(samples, dtype=np.float32), sr))
        samples = np.concatenate(chunks)
        samples = samples / (np.max(np.abs(samples)) or 1) * 0.89
        sf.write(os.path.join(out, f'{key}.wav'), samples, sr, subtype='PCM_16')
        text = ' '.join(p for p in parts if isinstance(p, str))
        meta[key] = {'text': text, 'dur': round(len(samples) / sr, 3)}
        print(key, meta[key]['dur'], text)
    json.dump(meta, open(os.path.join(out, 'vo.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
