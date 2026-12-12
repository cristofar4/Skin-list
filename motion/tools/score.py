"""Music and sound design for the motion edits, synthesised with numpy.

Every sound effect is placed from the cue list the page exports (cues.json),
so the audio lands on the exact frame of each click, key, whip and flash.

usage: python score.py <gpt|claude> <cues.json> <out.wav> [vo_dir]
With vo_dir, the narration (one WAV per vo cue key, from tools/vo.py) is mixed in
and the music and effects duck under it.
"""
import json
import sys

import numpy as np
import scipy.io.wavfile as wf
from scipy.signal import butter, fftconvolve, sosfilt

FILM, CUES, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
VODIR = sys.argv[4] if len(sys.argv) > 4 else None
meta = json.load(open(CUES))
SR = 48000
DUR = meta['dur']
N = int(SR * DUR)
BEAT = 0.6
rng = np.random.default_rng(11 if FILM == 'gpt' else 23)

music = np.zeros((N, 2))
dark = np.zeros((N, 2))      # music that gets a low pass (dark mode, terminal)
pads = np.zeros((N, 2))      # side chained pads
sfx = np.zeros((N, 2))
send = np.zeros((N, 2))
kicks = []


def add(bus, sig, t, gain=1.0, pan=0.0, rev=0.0):
    i0 = int(round(t * SR))
    if sig.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        sig = np.stack([sig * l * 1.414, sig * r * 1.414], 1)
    a, b = max(0, i0), min(N, i0 + len(sig))
    if b <= a:
        return
    seg = sig[a - i0:b - i0] * gain
    bus[a:b] += seg
    if rev:
        send[a:b] += seg * rev


def T(d):
    return np.arange(int(d * SR)) / SR


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def lp(x, f, order=2):
    return sosfilt(butter(order, min(f, SR * 0.45), 'low', fs=SR, output='sos'), x, axis=0)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x, axis=0)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, min(hi, SR * 0.45)], 'band', fs=SR, output='sos'), x, axis=0)


def env_adsr(n, a, d, s, r):
    a, d, r = int(a * SR), int(d * SR), int(r * SR)
    e = np.full(n, s, float)
    if a:
        e[:a] = np.linspace(0, 1, a, endpoint=False)
    e[a:a + d] = np.linspace(1, s, len(e[a:a + d]), endpoint=False)
    if r:
        e[-r:] *= np.linspace(1, 0, len(e[-r:]))
    return e


def saw(freq, t, phase=0.0):
    p = (np.cumsum(np.broadcast_to(freq, t.shape)) / SR + phase) % 1.0
    return 2 * p - 1


def noise(d):
    return rng.standard_normal(int(d * SR))


def sweep_bp(x, f0, f1, q=2.0, blocks=48):
    out = np.zeros_like(x)
    n = len(x)
    edges = np.linspace(0, n, blocks + 1).astype(int)
    for k in range(blocks):
        a, b = edges[k], edges[k + 1]
        f = f0 * (f1 / f0) ** ((k + 0.5) / blocks)
        lo, hi = f / (1 + 1 / q), min(f * (1 + 1 / q), SR * 0.45)
        pad = min(a, 2048)
        out[a:b] = bp(x[a - pad:b], lo, hi)[pad:]
    return out


# ---------------------------------------------------------------- instruments
def boom(d=3.0, f0=70, f1=28, noise_amt=0.6):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 5)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.3)
    n = lp(noise(d), 900) * np.exp(-t * 6) * noise_amt
    click = hp(noise(d), 2000) * np.exp(-t * 90) * 0.4
    return np.tanh((s + n + click) * 1.4)


def rhodes(m, d=2.4, vel=1.0):
    t = T(d)
    f = mtof(m)
    mod = np.sin(2 * np.pi * f * t) * (1.6 * np.exp(-t * 6) + 0.25)
    s = np.sin(2 * np.pi * f * t + mod) * np.exp(-t * (1.1 + f / 900))
    s += 0.25 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 4)
    s *= (1 - np.exp(-t * 500)) * (1 + 0.08 * np.sin(2 * np.pi * 5 * t))
    return s * vel * 0.28


def pad_chord(ms, d, cutoff=1400, a=1.0, r=1.4):
    t = T(d)
    s = np.zeros((len(t), 2))
    for i, m in enumerate(ms):
        for j, dt in enumerate((-0.08, 0.0, 0.08)):
            v = saw(np.full(len(t), mtof(m + dt)), t, rng.random())
            pan = ((i + j) % 3 - 1) * 0.6
            s[:, 0] += v * np.cos((pan + 1) * np.pi / 4)
            s[:, 1] += v * np.sin((pan + 1) * np.pi / 4)
    s = lp(s, cutoff, 2) / (len(ms) * 2.2)
    return s * env_adsr(len(t), a, 0.4, 0.85, r)[:, None]


def pluck(m, d=0.45, bright=3000):
    t = T(d)
    v = saw(np.full(len(t), mtof(m)), t)
    v = lp(v, bright, 2) * 0.6 + lp(v, bright * 0.25, 2) * 0.4
    return v * np.exp(-t * 9) * (1 - np.exp(-t * 800)) * 0.4


def bell(m, d=1.6, vel=1.0):
    t = T(d)
    f = mtof(m)
    s = np.zeros(len(t))
    for ratio, amp, dec in ((1, 1, 2.6), (2.0, 0.35, 4), (3.01, 0.18, 6), (4.2, 0.1, 9)):
        s += amp * np.sin(2 * np.pi * f * ratio * t + rng.random()) * np.exp(-t * dec)
    return s * (1 - np.exp(-t * 700)) * 0.22 * vel


def chime(m, d=2.5, vel=1.0):
    t = T(d)
    f = mtof(m)
    s = np.zeros(len(t))
    for ratio, amp, dec in ((1, 1, 2.2), (2.76, 0.45, 4.5), (5.4, 0.25, 7), (8.93, 0.12, 10)):
        s += amp * np.sin(2 * np.pi * f * ratio * t + rng.random()) * np.exp(-t * dec)
    return s * (1 - np.exp(-t * 600)) * 0.22 * vel


def kick(d=0.5, f0=150, f1=46):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 28)
    return np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7) * 1.7 + hp(noise(d), 3000) * np.exp(-t * 200) * 0.25)


def hat(d=0.08, dec=60):
    t = T(d)
    return hp(noise(d), 7000) * np.exp(-t * dec) * 0.25


def clap(d=0.35):
    t = T(d)
    n = bp(noise(d), 900, 4000)
    e = np.exp(-t * 18) * (1 + 0.6 * (np.exp(-((t - 0.012) * 300) ** 2) + np.exp(-((t - 0.024) * 300) ** 2)))
    return n * e * 0.45


def riser(d, f0=300, f1=7000):
    t = T(d)
    x = t / d
    s = sweep_bp(noise(d), f0, f1, q=3) * x ** 2.2
    f = 110 * (8 ** x)
    s += np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.12 * x ** 2
    return s * 0.75


def whoosh(d=0.6, f0=400, f1=3200, peak=0.6):
    t = T(d)
    x = t / d
    e = np.exp(-((x - peak) / 0.22) ** 2)
    return sweep_bp(noise(d), f0, f1, q=1.6) * e * 0.9


def reverse_swell(d=1.0):
    t = T(d)
    x = t / d
    return lp(hp(noise(d), 1200) * x ** 3.5, 9000) * 0.5


def uiclick(f=2600):
    d = 0.14
    t = T(d)
    tick = bp(noise(d), 2500, 9000) * np.exp(-t * 650)
    tone = np.sin(2 * np.pi * f * t) * np.exp(-t * 70) * 0.3
    body = np.sin(2 * np.pi * 900 * t) * np.exp(-t * 120) * 0.3
    thock = np.sin(2 * np.pi * (140 + 260 * np.exp(-t * 60)) * t) * np.exp(-t * 38) * 0.9   # the felt press
    return (tick + tone + body + thock) * 0.5


def keytap():
    d = 0.07
    t = T(d)
    f = rng.uniform(1100, 1600)
    lo, hi = rng.uniform(1500, 2200), rng.uniform(6000, 8000)
    return (bp(noise(d), lo, hi) * np.exp(-t * rng.uniform(260, 340)) + np.sin(2 * np.pi * f * t) * np.exp(-t * 160) * 0.18
            + np.sin(2 * np.pi * 180 * t) * np.exp(-t * 90) * 0.25) * 0.4


def pop(d=0.25, f0=500, f1=1400):
    t = T(d)
    f = f0 + (f1 - f0) * (1 - np.exp(-t * 40))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 18) * (1 - np.exp(-t * 900)) * 0.4


def sub_drop(d=1.6, f0=90, f1=30):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 3)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2) * (1 - np.exp(-t * 200))


def glass(d=1.2, base=86):
    out = np.zeros(int(d * SR))
    for i, m in enumerate((base, base + 4, base + 7, base + 12)):
        c = chime(m, d - i * 0.05, 0.6)
        a = int(i * 0.05 * SR)
        out[a:a + len(c)] += c[:len(out) - a]
    return out


def tick():
    d = 0.05
    t = T(d)
    return (np.sin(2 * np.pi * 3200 * t) * np.exp(-t * 120) + bp(noise(d), 3000, 9000) * np.exp(-t * 500) * 0.4) * 0.3


def crash(d=2.4):
    t = T(d)
    return hp(noise(d), 4000) * np.exp(-t * 2.2) * 0.35


# ---------------------------------------------------------------- harmony and arrangement
if FILM == 'gpt':
    # A minor pop: Am F C G
    CH = [(45, [57, 60, 64]), (41, [57, 60, 65]), (36, [55, 60, 64]), (43, [55, 59, 62])]
    GROOVE = [(7.2, 14.4, dict(energy=0.9)), (14.4, 21.6, dict(energy=1.0)), (21.6, 24.6, dict(energy=1.1, clap_on=True, open_hat=True)),
              (24.6, 29.1, dict(energy=1.0, bus='dark')), (32.1, 39.3, dict(energy=1.05, clap_on=True, open_hat=True))]
    BREAK = (29.1, 32.1)
    END = 39.3
else:
    # D major, warm: Dmaj7 Bm7 Gmaj7 A
    CH = [(38, [54, 57, 61]), (35, [50, 54, 57]), (43, [50, 54, 59]), (45, [49, 52, 57])]
    GROOVE = [(7.2, 14.4, dict(energy=0.9)), (14.4, 21.0, dict(energy=1.0)), (21.0, 26.4, dict(energy=1.1, clap_on=True, open_hat=True)),
              (26.4, 28.5, dict(energy=1.0)), (28.5, 32.4, dict(energy=1.0, bus='dark')), (32.4, 39.6, dict(energy=1.05, clap_on=True, open_hat=True))]
    BREAK = None
    END = 39.6
BAR = 4 * BEAT

# the film after the app story: a montage, the model tour and an end card, each marked by a cue
CALM, OUTRO = [], None
cue_of = lambda k: next((c for c in meta['cues'] if c['k'] == k), None)
fe, cm, ec, en = cue_of('feats'), cue_of('cmp'), cue_of('endcard'), cue_of('end')
if fe and cm:
    TF, TC = fe['t'], cm['t']
    TE = ec['t'] if ec else TC + cm['d']
    GROOVE = [(a, min(b, TF), kw) for a, b, kw in GROOVE if a < TF - 1e-6]
    mid = TF + 2.4 + (TC - TF - 2.4) / 2
    # a breath under each title, then the groove; the tour builds through a filtered bar
    CALM = [(TF, TF + 2.4), (TC, TC + 2.4)]
    GROOVE += [(TF + 2.4, mid, dict(energy=0.95)), (mid, TC, dict(energy=1.08, clap_on=True, open_hat=True)),
               (TC + 2.4, TC + 4.2, dict(energy=0.85, bus='dark')), (TC + 4.2, TE, dict(energy=1.1, clap_on=True, open_hat=True))]
    OUTRO = (TE, en['t'] if en else TE + 3.0)
    END = OUTRO[1] - 0.45      # the final chord lands on the send in the end card


def chord_at(t):
    return CH[int(np.floor(t / BAR + 1e-6)) % 4]


def grid(t0, t1, div):
    step = BEAT / div
    k = int(np.ceil(t0 / step - 1e-6))
    out = []
    while k * step < t1 - 1e-6:
        out.append((k * step, k))
        k += 1
    return out


def groove(t0, t1, energy=1.0, clap_on=False, open_hat=False, bus='music'):
    B = music if bus == 'music' else dark
    for t, k in grid(t0, t1, 4):
        root, tri = chord_at(t + 1e-3)
        if k % 4 == 0:
            add(B, kick(), t, 0.5 * energy)
            kicks.append(t)
        if clap_on and k % 8 == 4:
            add(B, clap(), t, 0.42 * energy, 0.05, rev=0.3)
        if k % 2 == 1:
            add(B, hat(0.06, 70), t, (0.36 if k % 4 == 3 else 0.2) * energy, 0.3)
        if open_hat and k % 4 == 2:
            add(B, hat(0.18, 20), t, 0.26 * energy, -0.25)
        if k % 2 == 0:
            m = root + (12 if k % 8 == 6 else 0)
            d = 0.27
            b = lp(saw(np.full(int(d * SR), mtof(m)), T(d)), 480) * np.exp(-T(d) * 6) * 0.6 + np.sin(2 * np.pi * mtof(m) * T(d)) * np.exp(-T(d) * 5) * 0.55
            add(B, b, t, 0.48 * energy)
        seq = [tri[0], tri[2], tri[1] + 12, tri[2], tri[0] + 12, tri[1], tri[2] + 12, tri[1]]
        if k % 2 == 0 or energy > 1.0:
            add(B, pluck(seq[k % 8] + 12, 0.3, 2600), t, 0.13 * energy, 0.5 * np.sin(k * 0.7), rev=0.3)


def chords_section(t0, t1, gain=0.22, cutoff=1500, keys=True):
    t = np.floor(t0 / BAR) * BAR
    while t < t1 - 0.05:
        a, b = max(t, t0), min(t + BAR, t1)
        _, tri = chord_at(t + 0.01)
        add(pads, pad_chord(tri, b - a + 0.8, cutoff=cutoff, a=0.15 if a > t0 else 0.8, r=0.7), a, gain, rev=0.45)
        if keys:
            for j, m in enumerate(sorted(tri)):
                add(music, rhodes(m, 2.2, 0.8), a + j * 0.012, 0.6, (j - 1) * 0.4, rev=0.35)
        t += BAR


# intro: warm keys and pad, a heartbeat of sub on the bar
chords_section(0.0, 4.8, 0.32, 1300)
for t in np.arange(0, 4.8, BAR):
    add(music, kick(0.5, 90, 40), t, 0.25)
# build into the drop
chords_section(4.8, 7.2, 0.24, 1700, keys=False)
for t, k in grid(4.8, 7.2, 2 if True else 1):
    p = (t - 4.8) / 2.4
    add(music, clap(0.2), t, 0.08 + 0.22 * p, 0.0, rev=0.25)
for t, k in grid(6.0, 7.2, 4):
    add(music, hat(0.05, 80), t, 0.15 + 0.25 * (t - 6.0) / 1.2, 0.2)
add(music, reverse_swell(1.2), 6.0, 0.5, rev=0.2)
# the drop and grooves
for a, b, kw in GROOVE:
    groove(a, b, **kw)
    if kw.get('bus') != 'dark':
        chords_section(a, b, 0.17, 1500, keys=False)
    else:
        chords_section(a, b, 0.14, 900, keys=False)
if BREAK:
    a, b = BREAK
    chords_section(a, b, 0.26, 1100)
    for t, k in grid(a + 0.3, b - 0.5, 1):
        add(music, kick(0.6, 80, 38), t, 0.35)      # the orb breathes on the beat
        kicks.append(t)
for a, b in CALM:
    chords_section(a, b, 0.27, 1200)
    for t, k in grid(a + 0.15, b - 0.2, 1):
        add(music, kick(0.6, 80, 38), t, 0.3)
        kicks.append(t)
if OUTRO:
    a, b = OUTRO
    chords_section(a, b, 0.26, 1500)
    add(music, reverse_swell(1.2), b - 1.2, 0.45, rev=0.3)
# ending chord
_, tri = CH[0]
fin = END + 0.45
add(pads, pad_chord(sorted(tri) + [tri[0] + 12], DUR - fin, cutoff=2200, a=0.05, r=1.6), fin, 0.3, rev=0.6)
for j, m in enumerate(sorted(tri) + [tri[0] + 12]):
    add(music, rhodes(m, 3.0, 1.0), fin + j * 0.03, 0.75, (j - 1.5) * 0.3, rev=0.5)
add(music, rhodes(CH[0][0] + 12, 3.0, 1.0), fin, 0.8, rev=0.3)

# ---------------------------------------------------------------- sound effects from the cue list
words = 0
for c in meta['cues']:
    t, k = c['t'], c['k']
    if k == 'word':
        _, tri = chord_at(t + 0.01)
        add(sfx, whoosh(0.32, 900, 5000, 0.85), t - 0.27, 0.18, rng.uniform(-0.4, 0.4))
        add(sfx, bell(sorted(tri)[words % 3] + 24, 1.4, 0.9), t, 0.8, rng.uniform(-0.3, 0.3), rev=0.4)
        add(sfx, kick(0.25, 120, 50), t, 0.14)
        words += 1
    elif k == 'draw':
        add(sfx, riser(0.95, 1200, 9000), t, 0.22, 0, rev=0.3)
        add(sfx, glass(1.4, 84), t + 0.35, 0.5, 0.1, rev=0.5)
    elif k == 'sparkle':
        add(sfx, chime(96, 1.6, 1.0), t, 0.45, 0.2, rev=0.5)
        add(sfx, pop(0.2, 700, 1800), t, 0.35)
    elif k == 'riser':
        add(sfx, riser(c.get('d', 1.0)), t, 0.5, rev=0.3)
    elif k == 'impact':
        add(sfx, boom(2.8, 72, 30, 0.4), t, 0.7, rev=0.4)
        add(sfx, sub_drop(1.8), t, 0.55)
        add(sfx, crash(2.4), t, 0.5, 0.15, rev=0.5)
    elif k == 'move':
        add(sfx, whoosh(0.6, 300, 1800, 0.5), t, 0.12, 0.4)
    elif k == 'click':
        add(sfx, uiclick(), t, 0.95, 0.1, rev=0.08)
    elif k == 'key':
        add(sfx, keytap(), t, 0.75, rng.uniform(-0.25, 0.25))
    elif k == 'send':
        add(sfx, whoosh(0.5, 500, 5000, 0.4), t, 0.32, 0, rev=0.2)
        add(sfx, pop(0.25, 600, 1600), t, 0.3)
    elif k in ('whip', 'wipe'):
        add(sfx, whoosh(0.55, 350, 4000, 0.62), t - 0.34, 0.45, rng.uniform(-0.5, 0.5), rev=0.15)
    elif k == 'gen':
        d = c.get('d', 3.0)
        add(sfx, riser(d, 2000, 9000) * 0.5, t, 0.25, rev=0.4)
        for g in range(int(d * 14)):
            tg = t + rng.uniform(0, d)
            add(sfx, chime(rng.choice([88, 91, 93, 95, 98, 100]), 0.6, 0.35), tg, 0.25 * (0.4 + 0.6 * (tg - t) / d), rng.uniform(-0.7, 0.7), rev=0.5)
    elif k == 'neon':
        d = 0.45
        tt = T(d)
        buzz = lp(saw(np.full(len(tt), 120.0), tt), 2500) * 0.5 + hp(noise(d), 3000) * 0.2
        gate = np.array([1, 0.2, 1, 0.4, 0.9, 0.3, 1, 1])[np.minimum((tt / 0.056).astype(int), 7)]
        add(sfx, buzz * gate * np.exp(-np.maximum(0, tt - 0.35) * 20), t, 0.22, -0.2)
    elif k == 'done':
        add(sfx, bell(88, 1.4), t, 0.4, 0.2, rev=0.4)
    elif k == 'pop':
        add(sfx, pop(), t, 0.4, rng.uniform(-0.3, 0.3))
    elif k == 'success':
        add(sfx, uiclick(3200), t, 0.3)
        add(sfx, bell(84, 1.6), t + 0.02, 0.55, -0.1, rev=0.4)
        add(sfx, bell(91, 1.8), t + 0.12, 0.55, 0.1, rev=0.4)
        add(sfx, glass(1.6, 96), t + 0.2, 0.35, 0.2, rev=0.5)
    elif k == 'success2':
        add(sfx, bell(86, 1.2), t, 0.45, -0.1, rev=0.35)
        add(sfx, bell(93, 1.4), t + 0.1, 0.45, 0.1, rev=0.35)
    elif k == 'glint':
        add(sfx, chime(100, 1.2, 0.8), t, 0.35, 0.3, rev=0.6)
        add(sfx, whoosh(0.4, 4000, 12000, 0.5), t, 0.12, 0.3)
    elif k == 'tiles':
        d = c.get('d', 1.0)
        for g in range(27):
            tg = t + d * (g / 27) ** 0.9 + rng.uniform(-0.02, 0.02)
            add(sfx, pop(0.12, rng.uniform(500, 900), rng.uniform(1300, 2400)), tg, 0.16, rng.uniform(-0.8, 0.8))
            add(sfx, tick(), tg, 0.2, rng.uniform(-0.8, 0.8))
        add(sfx, whoosh(1.2, 300, 3000, 0.4), t - 0.1, 0.25, 0, rev=0.3)
    elif k == 'land':
        add(sfx, kick(0.4, 130, 50), t, 0.35)
        add(sfx, bell(88, 1.6), t, 0.45, 0, rev=0.5)
    elif k == 'dive':
        add(sfx, riser(c.get('d', 0.8), 600, 9000), t, 0.4, rev=0.2)
        add(sfx, whoosh(0.7, 200, 4000, 0.8), t + 0.2, 0.4)
    elif k == 'tick':
        add(sfx, tick(), t, 0.3, rng.uniform(-0.4, 0.4))
    elif k == 'orb':
        d = 2.4
        tt = T(d)
        breath = lp(noise(d), 700) * np.sin(np.pi * np.minimum(1, tt / d)) * 0.3
        add(sfx, sub_drop(2.0, 70, 35), t, 0.5)
        add(sfx, breath, t, 0.5, rev=0.5)
        add(sfx, glass(2.0, 79), t + 0.3, 0.35, 0, rev=0.7)
    elif k == 'think':
        d = c.get('d', 0.8)
        for g in range(8):
            add(sfx, chime(rng.choice([86, 88, 90, 93, 95]), 0.8, 0.4), t + g * d / 8, 0.22, rng.uniform(-0.6, 0.6), rev=0.5)
    elif k == 'panel':
        add(sfx, whoosh(0.7, 250, 2500, 0.5), t, 0.4, 0.5, rev=0.2)
        add(sfx, glass(1.2, 81), t + 0.35, 0.3, 0.3, rev=0.5)
    elif k == 'check':
        n = c.get('n', 0)
        notes = [74, 78, 81, 86] if FILM == 'claude' else [72, 76, 79, 84]
        add(sfx, pop(0.22, 400, 1200), t, 0.45)
        add(sfx, pluck(notes[n] + 12, 0.5, 5000), t + 0.02, 0.5, 0.15, rev=0.3)
        add(sfx, bell(notes[n] + 12, 1.2), t + 0.04, 0.4, 0.15, rev=0.4)
    elif k == 'confetti':
        d = 0.5
        tt = T(d)
        add(sfx, bp(noise(d), 800, 9000) * np.exp(-tt * 14) * 0.9, t, 0.45, 0, rev=0.3)
        for g in range(40):
            add(sfx, tick(), t + 0.05 + rng.exponential(0.35), 0.12, rng.uniform(-0.9, 0.9))
        add(sfx, glass(1.8, 86), t + 0.05, 0.45, 0, rev=0.6)
    elif k == 'final':
        add(sfx, boom(3.0, 66, 30, 0.3), t, 0.55, rev=0.5)
        add(sfx, crash(3.0), t, 0.35, 0, rev=0.6)
        add(sfx, glass(2.6, 84), t, 0.45, 0, rev=0.7)

# ---------------------------------------------------------------- mix
def make_ir(d=2.4, pre=0.014):
    t = T(d)
    ir = np.zeros((len(t), 2))
    for c in range(2):
        e = np.exp(-t * 6.9 / d) * (1 - np.exp(-t * 120))
        ir[:, c] = lp(rng.standard_normal(len(t)) * e, 7000 - c * 600)
    ir[:int(pre * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(0, keepdims=True)) * 0.6


ir = make_ir()
wet = np.stack([fftconvolve(send[:, c], ir[:, c])[:N] for c in range(2)], 1)
# side chain pump on the pads from every kick
g = np.ones(N)
for kt in kicks:
    i = int(kt * SR)
    L = int(0.42 * SR)
    seg = 1 - 0.55 * np.exp(-np.arange(L) / SR * 9)
    j = min(N, i + L)
    g[i:j] = np.minimum(g[i:j], seg[:j - i])
pads *= g[:, None]
# dark sections through a low pass so the room changes with the picture
dk = lp(dark, 1100, 2) * 1.15
mus = np.tanh((music + pads + dk + wet * 0.7) * 0.85)
mix = mus * 0.8 + sfx * 0.85 + wet * 0.15
ft = np.arange(N) / SR
mix *= np.clip(1 - (ft - (DUR - 1.3)) / 1.25, 0, 1)[:, None]
mix = hp(mix, 28)
peak = np.abs(mix).max()
mix = mix / peak * 0.89

# ---------------------------------------------------------------- narration
if VODIR:
    import os
    import soundfile as sf
    from scipy.signal import resample_poly
    vo = np.zeros(N)
    active = np.zeros(N)
    for c in meta['cues']:
        if c['k'] != 'vo':
            continue
        x, sr = sf.read(os.path.join(VODIR, c['key'] + '.wav'), dtype='float64')
        if x.ndim > 1:
            x = x.mean(1)
        if sr != SR:
            x = resample_poly(x, SR, sr)
        i0 = int(round(c['t'] * SR))
        j = min(N, i0 + len(x))
        vo[i0:j] += x[:j - i0]
        active[max(0, i0 - int(0.12 * SR)):min(N, j + int(0.2 * SR))] = 1
    # a little shaping: no rumble, a touch of presence, a small room
    vo = hp(vo, 85)
    vo = vo + bp(vo, 2500, 6000) * 0.18
    room = fftconvolve(vo, make_ir(0.9)[:, 0])[:N] * 0.06
    voice = np.stack([vo + room, vo + room], 1)
    # duck: music about 8 dB, effects about 3 dB, smooth attack and release
    duck = np.empty(N)
    up, down = np.exp(-1 / (0.06 * SR)), np.exp(-1 / (0.35 * SR))
    cur = 0.0
    for i in range(N):
        a = active[i]
        cur = a + (cur - a) * (up if a > cur else down)
        duck[i] = cur
    mus_g = 1 - 0.6 * duck
    sfx_g = 1 - 0.3 * duck
    mix = (mus * 0.8 * mus_g[:, None] + sfx * 0.85 * sfx_g[:, None] + wet * 0.15) / peak * 0.89
    bed = hp(mix, 28)
    on = active > 0.5
    db = lambda x: 20 * np.log10(np.sqrt((x[on] ** 2).mean()) + 1e-9)
    print('narration sits', round(db(voice * 0.95) - db(bed), 1), 'dB over the bed')
    mix = bed + voice * 0.95
    mix *= np.clip(1 - (ft - (DUR - 1.3)) / 1.25, 0, 1)[:, None]


def limiter(x, ceil=0.87, rel=0.09, look=0.003):
    from scipy.ndimage import maximum_filter1d
    from scipy.signal import resample_poly
    L = int(look * SR)
    # true peak: look at a 4x oversampled copy so peaks between samples are caught too
    up = np.abs(resample_poly(x, 4, 1, axis=0)).max(1)[:len(x) * 4]
    tp = up.reshape(-1, 4).max(1)
    pk = maximum_filter1d(np.maximum(tp, np.abs(x).max(1)), size=2 * L + 1)
    want = np.minimum(1.0, ceil / np.maximum(pk, 1e-9))
    g = np.empty_like(want)
    r = np.exp(-1 / (rel * SR))
    cur = 1.0
    for i in range(len(want)):
        w = want[i]
        cur = w if w < cur else w + (cur - w) * r
        g[i] = cur
    return x * g[:, None]


# bring it up to a social video level, a limiter catches the peaks
rms = np.sqrt((mix ** 2).mean())
mix = limiter(mix * (0.16 / rms))
wf.write(OUT, SR, mix.astype(np.float32))
print('wrote', OUT, 'peak was', round(float(peak), 3), 'dur', DUR)
