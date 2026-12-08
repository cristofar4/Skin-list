"""Score, sound design and voice mix for the Skins List trailer.

Everything is synthesised here with numpy so the soundtrack has no outside
samples. Writes film/audio/mix.wav (48 kHz stereo float).

usage: python score.py <repoRoot>
"""
import json
import sys
from pathlib import Path

import numpy as np
import scipy.io.wavfile as wf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
SR = 48000
DUR = 82.0
N = int(SR * DUR)
BEAT = 60 / 90
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- buses
music = np.zeros((N, 2), np.float32)
sfx = np.zeros((N, 2), np.float32)
send = np.zeros((N, 2), np.float32)  # reverb send
vo = np.zeros((N, 2), np.float32)


def add(bus, sig, t, gain=1.0, pan=0.0, rev=0.0):
    """mix a mono or stereo signal into a bus at time t (seconds)"""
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


def env_adsr(n, a, d, s, r, sr=SR):
    a, d, r = int(a * sr), int(d * sr), int(r * sr)
    e = np.full(n, s, np.float32)
    e[:a] = np.linspace(0, 1, a, endpoint=False) if a else e[:a]
    e[a:a + d] = np.linspace(1, s, len(e[a:a + d]), endpoint=False)
    if r:
        e[-r:] *= np.linspace(1, 0, len(e[-r:]))
    return e


def saw(freq, t, phase=0.0):
    p = (np.cumsum(np.broadcast_to(freq, t.shape)) / SR + phase) % 1.0
    return 2 * p - 1


def noise(d):
    return rng.standard_normal(int(d * SR)).astype(np.float32)


def sweep_bp(x, f0, f1, q=2.0, blocks=64):
    """band pass with a moving centre (block wise)"""
    out = np.zeros_like(x)
    n = len(x)
    edges = np.linspace(0, n, blocks + 1).astype(int)
    for k in range(blocks):
        a, b = edges[k], edges[k + 1]
        f = f0 * (f1 / f0) ** ((k + 0.5) / blocks)
        lo, hi = f / (1 + 1 / q), min(f * (1 + 1 / q), SR * 0.45)
        pad = min(a, 2048)
        y = bp(x[a - pad:b], lo, hi)
        out[a:b] = y[pad:]
    return out


# ---------------------------------------------------------------- instruments
def drone(d, roots, cutoff=420, detune=0.12, lfo=0.07):
    t = T(d)
    s = np.zeros(len(t))
    for m in roots:
        for dt in (-detune, 0, detune):
            s += saw(np.full(len(t), mtof(m + dt)), t, rng.random())
    s /= 3 * len(roots)
    mod = 1 + 0.35 * np.sin(2 * np.pi * lfo * t)
    out = np.zeros(len(t))
    blk = 4800
    for a in range(0, len(t), blk):  # slow moving filter
        pad = min(a, 4096)
        out[a:a + blk] = lp(s[a - pad:a + blk], cutoff * mod[a], 2)[pad:]
    return out


def boom(d=3.0, f0=70, f1=28, noise_amt=0.6):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 5)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.3)
    n = lp(noise(d), 900) * np.exp(-t * 6) * noise_amt
    click = hp(noise(d), 2000) * np.exp(-t * 90) * 0.4
    return np.tanh((s + n + click) * 1.4)


def piano(m, d=3.2, vel=1.0, tape=True):
    t = T(d)
    f0 = mtof(m)
    wow = 1 + (0.0045 * np.sin(2 * np.pi * 0.55 * t + rng.random() * 6) + 0.0012 * np.sin(2 * np.pi * 6.1 * t)) if tape else 1.0
    s = np.zeros(len(t))
    for n in range(1, 10):
        fn = f0 * n * np.sqrt(1 + 0.0004 * n * n)
        if fn > 9000:
            break
        amp = (1 / n ** 1.15) * (1 if n > 1 else 1.2)
        dec = 1.2 + n * 0.9 + f0 / 300
        s += amp * np.sin(2 * np.pi * np.cumsum(fn * wow) / SR + rng.random()) * np.exp(-t * dec)
    hammer = bp(noise(d), 1500, 5000) * np.exp(-t * 60) * 0.08
    s = (s + hammer) * (1 - np.exp(-t * 400))
    if tape:
        s = lp(np.tanh(s * 1.3), 3200)
    return s * vel * 0.35


def pad_chord(ms, d, cutoff=1400, a=1.2, r=1.6):
    t = T(d)
    s = np.zeros((len(t), 2))
    for i, m in enumerate(ms):
        for j, dt in enumerate((-0.09, 0.0, 0.09)):
            v = saw(np.full(len(t), mtof(m + dt)), t, rng.random())
            pan = ((i + j) % 3 - 1) * 0.6
            s[:, 0] += v * np.cos((pan + 1) * np.pi / 4)
            s[:, 1] += v * np.sin((pan + 1) * np.pi / 4)
    s = lp(s, cutoff, 2) / (len(ms) * 2.2)
    return s * env_adsr(len(t), a, 0.5, 0.85, r)[:, None]


def pluck(m, d=0.45, bright=3000, wave='saw'):
    t = T(d)
    f = mtof(m)
    v = saw(np.full(len(t), f), t) if wave == 'saw' else np.sign(np.sin(2 * np.pi * f * t))
    e = np.exp(-t * 9)
    # filter envelope: bright attack falling
    v = lp(v, bright, 2) * 0.6 + lp(v, bright * 0.25, 2) * 0.4
    return v * e * (1 - np.exp(-t * 800)) * 0.4


def kick(d=0.5, f0=150, f1=44):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 28)
    return np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7) * 1.6 + hp(noise(d), 3000) * np.exp(-t * 200) * 0.25)


def hat(d=0.08, dec=60):
    t = T(d)
    return hp(noise(d), 7000) * np.exp(-t * dec) * 0.25


def clap(d=0.35):
    t = T(d)
    n = bp(noise(d), 900, 4000)
    e = np.exp(-t * 18) * (1 + 0.6 * (np.exp(-((t - 0.012) * 300) ** 2) + np.exp(-((t - 0.024) * 300) ** 2)))
    return n * e * 0.45


def riser(d, f0=300, f1=6000, tone=True):
    t = T(d)
    x = t / d
    n = sweep_bp(noise(d), f0, f1, q=3)
    s = n * x ** 2.2
    if tone:
        f = 110 * (8 ** x)
        s += np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.12 * x ** 2
    return s * 0.7


def whoosh(d=0.7, f0=400, f1=2600, peak=0.45):
    t = T(d)
    x = t / d
    e = np.exp(-((x - peak) / 0.22) ** 2)
    return sweep_bp(noise(d), f0, f1, q=1.6) * e * 0.9


def reverse_swell(d=1.6):
    t = T(d)
    x = t / d
    n = hp(noise(d), 1200) * x ** 3.5
    return lp(n, 9000) * 0.5


def chime(m, d=2.5, vel=1.0):
    t = T(d)
    f = mtof(m)
    s = np.zeros(len(t))
    for ratio, amp, dec in ((1, 1, 2.2), (2.76, 0.45, 4.5), (5.4, 0.25, 7), (8.93, 0.12, 10)):
        s += amp * np.sin(2 * np.pi * f * ratio * t + rng.random()) * np.exp(-t * dec)
    return s * (1 - np.exp(-t * 600)) * 0.22 * vel


def blip(f=1800, d=0.09):
    t = T(d)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 55) + hp(noise(d), 4000) * np.exp(-t * 400) * 0.3) * 0.35


def tok(d=0.4):
    t = T(d)
    f = 420 + 380 * np.exp(-t * 40)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 22)
    knock = bp(noise(d), 600, 2500) * np.exp(-t * 70)
    thud = np.sin(2 * np.pi * 70 * t) * np.exp(-t * 12)
    return np.tanh((body * 0.9 + knock * 0.6 + thud * 0.8) * 1.5)


def boing(d=0.9):
    t = T(d)
    f = 170 + 260 * (1 - np.exp(-t * 7)) + 35 * np.sin(2 * np.pi * 13 * t) * np.exp(-t * 3)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR)
    s = np.tanh(s * 1.6) * np.exp(-t * 3.2) * (1 - np.exp(-t * 300))
    return lp(s, 3000) * 0.5


def clunk(d=1.6):
    t = T(d)
    thud = np.sin(2 * np.pi * np.cumsum(55 + 40 * np.exp(-t * 30)) / SR) * np.exp(-t * 6)
    metal = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * k) for f, k in ((310, 9), (733, 14), (1590, 22), (2470, 30))) * 0.25
    hit = bp(noise(d), 400, 3000) * np.exp(-t * 35)
    return np.tanh((thud + metal + hit * 0.7) * 1.2)


def buzz(d, gate):
    """electric hum gated by a light flicker function"""
    t = T(d)
    s = saw(np.full(len(t), 100.0), t) * 0.5 + saw(np.full(len(t), 200.3), t) * 0.25
    s = bp(s, 120, 2500)
    g = np.array([gate(x) for x in t[::48]])
    g = np.repeat(g, 48)[:len(t)]
    return s * lp(g, 400) * 0.3


def projector(d):
    t = T(d)
    clicks = np.zeros(len(t))
    period = int(SR / 24)
    for i in range(0, len(t) - 400, period):
        j = i + rng.integers(-40, 40)
        if j < 0:
            continue
        clicks[j:j + 300] += np.exp(-np.arange(300) / 40) * (0.6 + 0.4 * rng.random())
    clicks = bp(clicks * noise(d)[:len(clicks)] * 0.5 + clicks * 0.3, 900, 5000)
    motor = (np.sin(2 * np.pi * 120 * t) * 0.3 + np.sin(2 * np.pi * 240 * t) * 0.1) * (1 + 0.2 * np.sin(2 * np.pi * 24 * t))
    crackle = np.zeros(len(t))
    pops = rng.integers(0, len(t) - 200, int(d * 14))
    for p in pops:
        crackle[p:p + 60] += np.exp(-np.arange(60) / 8) * (rng.random() - 0.5) * 2
    return clicks * 0.6 + motor * 0.05 + hp(crackle, 1500) * 0.35 + lp(hp(noise(d), 2000), 7000) * 0.012


def heartbeat(d=1.0):
    return kick(0.5, 80, 38) * 0.9


# ---------------------------------------------------------------- harmony
# D minor: i VI III VII  (Dm, Bb, F, C) two bars each from the grid start
CH = [(38, [50, 53, 57]), (34, [50, 53, 58]), (41, [48, 53, 57]), (36, [48, 52, 55])]
GRID0 = 19.5


def chord_at(t):
    k = int(np.floor((t - GRID0) / (8 * BEAT))) % 4
    return CH[k]


def beats(t0, t1, div=1):
    """grid times between t0 and t1 at BEAT/div"""
    step = BEAT / div
    k0 = int(np.ceil((t0 - GRID0) / step))
    out = []
    k = k0
    while GRID0 + k * step < t1 - 1e-6:
        out.append((GRID0 + k * step, k))
        k += 1
    return out


# ---------------------------------------------------------------- A: cold open (0 to 7)
def flick(x):  # mirrors the light flicker in shot A1 (offset into the clip)
    t = x + 0.5
    return 0 if t < 0.55 else 1 if t < 0.62 else 0.15 if t < 0.72 else 0.9 if t < 0.78 else 0.25 if t < 0.86 else 1


d0 = drone(7.4, [26, 33, 38], cutoff=260, lfo=0.05)
add(music, d0 * env_adsr(len(d0), 2.5, 0.1, 1, 1.2) * np.clip(T(7.4) / 0.9, 0, 1), 0.0, 0.5, rev=0.2)
add(sfx, clunk(), 0.55, 0.55, -0.1, rev=0.35)
add(sfx, buzz(6.4, flick), 0.5, 0.12, 0.2, rev=0.2)
add(sfx, lp(noise(7.0), 180) * np.linspace(0.2, 1, int(7.0 * SR)) * 0.25, 0.0, 1.0)  # room rumble
add(music, chime(74, 4, 0.5), 3.6, 0.25, 0.3, rev=0.7)
add(music, chime(81, 4, 0.4), 5.0, 0.18, -0.3, rev=0.7)
add(sfx, reverse_swell(0.9), 6.15, 0.5, 0, rev=0.3)
add(sfx, whoosh(1.0, 300, 4000, 0.6), 6.3, 0.5, 0.3, rev=0.3)

# ---------------------------------------------------------------- B: the memory (7 to 19.5)
add(sfx, projector(12.1), 7.0, 0.5, 0.0, rev=0.08)
pd = pad_chord([50, 53, 57], 12.4, cutoff=700, a=2.0, r=1.5)
add(music, lp(pd, 900), 7.0, 0.35, rev=0.4)
motif = [(0, 62), (1, 65), (2, 69), (3, 67), (4, 65), (6, 64), (7, 62),
         (8, 58), (9, 62), (10, 65), (11, 64), (12, 62),
         (14, 60), (15, 64), (16, 67), (17, 65)]  # in beats from 7.35
pb = BEAT * 1.15  # a touch slower, like an old record
for b, m in motif:
    t = 7.35 + b * pb
    if t > 18.8:
        break
    add(music, piano(m, 3.2, 0.8 + 0.2 * rng.random()), t, 0.9, (m - 64) / 16, rev=0.5)
    if b % 4 == 0:
        add(music, piano(m - 24, 3.6, 0.55), t, 0.7, -0.1, rev=0.4)
add(sfx, riser(1.0, 400, 5000, False), 18.1, 0.35, 0, rev=0.4)
add(sfx, whoosh(1.0, 300, 3000, 0.5), 18.2, 0.4, -0.4, rev=0.3)
add(sfx, reverse_swell(1.4), 18.1, 0.7, 0, rev=0.2)

# ---------------------------------------------------------------- C: title (19.5 to 27)
add(sfx, boom(4.0), 19.5, 0.95, 0, rev=0.45)
stab = pad_chord([38, 45, 50, 53], 3.6, cutoff=1800, a=0.005, r=3.0)
add(music, stab * np.exp(-T(3.6) * 0.8)[:, None], 19.5, 0.9, rev=0.5)
add(music, chime(86, 3.0, 0.6), 20.55, 0.3, 0.2, rev=0.8)   # the title
add(music, pad_chord([50, 53, 57, 62], 7.6, cutoff=1500, a=1.5, r=1.2), 19.6, 0.4, rev=0.4)
# low sub pulse in sixteenths, building
for t, k in beats(20.2, 27.0, 4):
    root, _ = chord_at(t)
    x = (t - 20.2) / 6.8
    s = np.sin(2 * np.pi * mtof(root) * T(0.14)) * np.exp(-T(0.14) * 22)
    add(music, s, t, 0.18 + 0.25 * x)
    if k % 4 == 0:
        add(music, pluck(root + 24, 0.3, 1200 + 2500 * x), t, 0.3 * x, 0.3 if (k // 4) % 2 else -0.3, rev=0.2)
for i, tc in enumerate([22.05, 22.51, 22.96, 23.42, 24.13]):
    add(sfx, whoosh(0.5, 500, 3500, 0.75), tc - 0.36, 0.35, (-1) ** i * 0.5)
    add(sfx, boom(1.2, 90, 40, 0.3), tc, 0.35, 0, rev=0.3)
add(sfx, boom(2.0, 80, 32, 0.5), 24.85, 0.55, 0, rev=0.5)
for i, m in enumerate([74, 77, 81, 84, 86, 89]):  # glass shimmer
    add(music, chime(m, 2.0, 0.5), 24.9 + i * 0.07, 0.2, -0.6 + i * 0.24, rev=0.8)
add(sfx, riser(2.0, 300, 7000), 25.0, 0.45, 0, rev=0.3)

# ---------------------------------------------------------------- groove helpers
def groove(t0, t1, kick_on=True, clap_on=False, hats=True, bass=True, arp=True, energy=1.0, arp_oct=0):
    for t, k in beats(t0, t1, 4):
        root, tri = chord_at(t)
        if kick_on and k % 4 == 0:
            add(music, kick(), t, 0.55 * energy)
        if clap_on and k % 16 in (4, 12):
            add(music, clap(), t, 0.45 * energy, 0.05, rev=0.35)
        if hats and k % 2 == 1:
            add(music, hat(0.06 if k % 4 != 2 else 0.12, 70 if k % 4 != 2 else 30), t, (0.5 if k % 4 == 3 else 0.32) * energy, 0.35)
        if bass and k % 2 == 0:
            m = root + (12 if k % 8 == 6 else 0)
            b = lp(saw(np.full(int(0.3 * SR), mtof(m)), T(0.3)), 500) * np.exp(-T(0.3) * 7) * 0.6
            b += np.sin(2 * np.pi * mtof(m) * T(0.3)) * np.exp(-T(0.3) * 6) * 0.5
            add(music, b, t, 0.55 * energy)
        if arp:
            seq = [tri[0], tri[1], tri[2], tri[1] + 12, tri[2], tri[0] + 12, tri[1], tri[2] + 12]
            m = seq[k % 8] + 12 + arp_oct
            add(music, pluck(m, 0.35, 2600), t, 0.2 * energy, 0.5 * np.sin(k * 0.7), rev=0.25)


def delay(sig, t, gain, taps=5, time=BEAT * 0.75, fb=0.4, pan=0.4):
    for i in range(1, taps + 1):
        add(music, lp(sig, 4000 - i * 500), t + i * time, gain * fb ** i, pan * (-1) ** i, rev=0.3)


def pad_section(t0, t1, gain=0.3, cutoff=1300):
    t = t0
    while t < t1 - 0.05:
        nxt = min(t1, GRID0 + (np.floor((t + 1e-3 - GRID0) / (8 * BEAT)) + 1) * 8 * BEAT)
        if nxt - t < 0.05:  # float edge on a bar line
            nxt = min(t1, t + 8 * BEAT)
        _, tri = chord_at(t + 0.01)
        add(music, pad_chord(tri, nxt - t + 0.8, cutoff=cutoff, a=0.25, r=0.8), t, gain, rev=0.4)
        t = nxt


# ---------------------------------------------------------------- D: they move (27 to 36)
groove(27.0, 36.0, kick_on=True, clap_on=False, energy=0.75)
groove(31.6, 36.0, kick_on=False, clap_on=True, hats=False, bass=False, arp=False, energy=0.9)
pad_section(27.0, 36.0, 0.25)
for tc in (31.6, 33.0, 34.4):
    add(sfx, whoosh(0.55, 500, 3000, 0.7), tc - 0.4, 0.35, rng.uniform(-0.6, 0.6))
add(sfx, chime(81, 1.6, 0.6), 30.3, 0.2, -0.4, rev=0.6)  # the wave
add(sfx, whoosh(1.1, 300, 5000, 0.5), 34.55, 0.45, 0.2, rev=0.2)  # the spin
add(sfx, riser(1.3, 400, 8000), 34.7, 0.5, 0, rev=0.3)
add(sfx, reverse_swell(0.9), 35.1, 0.6)

# ---------------------------------------------------------------- E: the site (36 to 55)
add(sfx, boom(2.5, 75, 35, 0.4), 36.0, 0.6, rev=0.5)
add(music, chime(86, 2.5, 0.6), 36.0, 0.25, 0.2, rev=0.8)
groove(36.0, 44.25, kick_on=True, clap_on=False, energy=0.6, arp_oct=12)
groove(38.35, 44.25, kick_on=False, clap_on=True, hats=False, bass=False, arp=False, energy=0.6)
pad_section(36.0, 44.25, 0.2, 1800)
for t in (36.55, 38.4, 39.08, 39.85, 42.95, 47.95, 49.2, 50.6):  # kicker ticks
    add(sfx, blip(2200, 0.08), t, 0.3, -0.5)
for tc in (38.35, 39.75, 42.6, 47.6, 49.15, 50.5):
    add(sfx, whoosh(0.5, 600, 3500, 0.75), tc - 0.36, 0.3, rng.uniform(-0.6, 0.6))
for i, m in enumerate([79, 83, 86, 91]):  # the skin steps out of its card
    add(sfx, chime(m, 2.2, 0.7), 40.0 + i * 0.09, 0.22, -0.2 + i * 0.15, rev=0.7)
add(sfx, whoosh(1.0, 300, 3000, 0.5), 40.0, 0.4, -0.2, rev=0.3)
# next drop: tension, clock
add(music, drone(3.6, [26, 33], cutoff=300), 44.25, 0.45, rev=0.3)
for k in range(4):
    add(sfx, blip(3200, 0.05), 44.25 + k, 0.35, 0.3)
    add(sfx, blip(2400, 0.05), 44.75 + k, 0.18, 0.3)
add(sfx, riser(1.2, 300, 6000), 46.4, 0.45, 0, rev=0.3)
add(sfx, boom(1.6, 80, 36, 0.3), 47.6, 0.45, rev=0.4)
groove(47.6, 55.0, kick_on=True, clap_on=True, energy=0.6, arp_oct=12)
pad_section(47.6, 55.0, 0.2, 1800)
add(sfx, blip(1600, 0.1), 52.3, 0.6, 0.3)  # the tap
for i, m in enumerate([86, 90, 93, 98]):  # purchase complete
    add(sfx, chime(m, 2.0, 0.8), 52.45 + i * 0.06, 0.25, -0.3 + i * 0.2, rev=0.6)
for i in range(18):  # confetti sparkle
    add(sfx, chime(int(rng.integers(88, 100)), 0.6, 0.3), 52.5 + rng.random() * 1.6, 0.12, rng.uniform(-0.8, 0.8), rev=0.5)

# ---------------------------------------------------------------- F: attitude (55 to 66)
add(sfx, whoosh(0.6, 400, 3000, 0.6), 54.7, 0.35, 0)
for t, k in beats(55.0, 59.1, 2):  # playful staccato plucks
    root, tri = chord_at(t)
    m = [tri[0], tri[2], tri[1], tri[2]][k % 4] + (12 if k % 8 >= 4 else 0)
    add(music, pluck(m, 0.18, 2200, 'sq'), t, 0.18, 0.4 * (-1) ** k, rev=0.2)
    if k % 2 == 0:
        add(music, pluck(root + 12, 0.22, 900, 'sq'), t, 0.25, 0)
    if k % 2 == 1:
        add(music, hat(0.05), t, 0.25, 0.3)
add(sfx, whoosh(0.45, 900, 4000, 0.5), 58.35, 0.4, 0.5)        # grabs the slipper
add(sfx, whoosh(2.3, 120, 900, 0.5), 59.12, 0.6, 0.4, rev=0.4)  # slow motion throw
add(music, lp(drone(2.5, [26, 38], cutoff=200), 300), 59.1, 0.55, rev=0.5)
for t in (59.25, 60.25, 61.25):
    add(sfx, heartbeat(), t, 0.5)
    add(sfx, heartbeat() * 0.6, t + 0.28, 0.5)
add(sfx, tok(), 61.486, 0.95, -0.4, rev=0.3)                    # BONK
ring = np.sin(2 * np.pi * 2900 * T(1.2)) * np.exp(-T(1.2) * 3) * 0.05
add(sfx, ring, 61.5, 1.0, 0)
add(sfx, boing(), 61.82, 0.75, -0.3, rev=0.25)
for i in range(6):  # dizzy stars
    add(sfx, chime(91 + (i % 3) * 3, 0.8, 0.5), 62.0 + i * 0.22, 0.12, -0.6 + (i % 4) * 0.4, rev=0.6)
groove(63.5, 66.0, kick_on=True, clap_on=True, energy=0.7)
add(sfx, whoosh(0.5, 500, 3000, 0.7), 63.15, 0.3, 0.3)

# ---------------------------------------------------------------- G: everyone (66 to 82)
add(sfx, boom(2.5, 75, 34, 0.4), 66.0, 0.55, rev=0.5)
groove(66.0, 72.3, kick_on=True, clap_on=True, energy=0.85)
pad_section(66.0, 72.3, 0.3, 1900)
add(sfx, riser(1.8, 300, 5000, False), 70.5, 0.3, 0, rev=0.3)
add(sfx, whoosh(0.7, 400, 3000, 0.6), 71.9, 0.35, 0)
# find the one: piano callback, clean
pad_section(72.3, 76.42, 0.24, 1100)
for b, m in [(0, 62), (1, 65), (2, 69), (3, 67), (4, 65), (5, 64)]:
    add(music, piano(m, 3.0, 0.85, tape=False), 72.45 + b * BEAT, 0.85, (m - 64) / 16, rev=0.5)
add(music, piano(38, 4.0, 0.6, tape=False), 72.45, 0.7, -0.1, rev=0.4)
add(sfx, riser(1.4, 300, 8000), 75.02, 0.55, 0, rev=0.3)
add(sfx, reverse_swell(1.2), 75.22, 0.7)
# finale: D major lift
add(sfx, boom(4.5, 70, 28, 0.6), 76.42, 1.0, rev=0.55)
fin = pad_chord([38, 45, 50, 54, 57, 64], 5.6, cutoff=2200, a=0.01, r=3.5)
add(music, fin, 76.42, 0.75, rev=0.6)
add(music, kick(0.6) , 76.42, 0.6)
for i, m in enumerate([74, 78, 81, 86]):
    add(music, chime(m, 3.5, 0.7), 76.45 + i * 0.05, 0.25, -0.4 + i * 0.27, rev=0.8)
for i, m in enumerate([86, 90, 93, 98, 102]):  # shimmer across the title
    add(music, chime(m, 2.0, 0.6), 78.4 + i * 0.18, 0.18, -0.6 + i * 0.3, rev=0.8)
add(music, piano(62, 4.0, 0.7, tape=False), 79.0, 0.6, 0, rev=0.7)
add(music, piano(50, 4.0, 0.5, tape=False), 79.0, 0.6, 0, rev=0.7)

# ---------------------------------------------------------------- voice
VO = ROOT / 'film/audio/vo'
meta = json.loads((VO / 'vo.json').read_text())


def load_vo(k):
    sr, x = wf.read(VO / f'{k}.wav')
    x = x.astype(np.float32)
    if x.ndim > 1:
        x = x.mean(1)
    if np.abs(x).max() > 2:
        x /= 32768
    x = resample_poly(x, SR, sr)
    # gentle presence, de mud, warm saturation
    x = hp(x, 90) + bp(x, 2500, 6000) * 0.25 - bp(x, 200, 400) * 0.15
    return x / (np.abs(x).max() + 1e-9) * 0.9


def place(k, at, seg=None):
    x = load_vo(k)
    if seg:
        a, b = int(seg[0] * SR), int(seg[1] * SR) if seg[1] else len(x)
        x = x[a:b]
        f = int(0.01 * SR)
        x[:f] *= np.linspace(0, 1, f)
        x[-f:] *= np.linspace(1, 0, f)
    add(vo, x, at, 1.0, 0.0, rev=0.12)
    return at + len(x) / SR


cues = [
    ('l1', 1.9, None), ('l2', 4.25, None), ('l3', 11.5, None),
    ('l4', 20.6, (0.0, 1.0)), ('l4', 22.1, (1.45, 2.58)), ('l4', 23.45, (2.84, 3.95)), ('l4', 25.0, (4.26, None)),
    ('l5', 27.35, (0.0, 1.05)), ('l5', 28.5, (1.42, 2.7)), ('l5', 30.15, (3.03, None)),
    ('l6', 36.6, (0.0, 1.52)), ('l6', 38.35, (1.8, 3.07)), ('l6', 39.95, (3.22, None)),
    ('l7', 42.85, None),
    ('l8', 47.9, (0.0, 1.0)), ('l8', 49.25, (1.22, 2.28)), ('l8', 50.65, (2.56, None)),
    ('l9', 55.35, (0.0, 0.84)), ('l9', 56.35, (1.26, None)),
    ('l10', 73.15, (1.67, None)), ('l10', 76.9, (0.0, 1.14)),
]
for k, at, seg in cues:
    end = place(k, at, seg)
    print(f'{k:4s} {at:6.2f} -> {end:6.2f}')

# ---------------------------------------------------------------- reverb
def make_ir(d=2.6, pre=0.012):
    t = T(d)
    ir = np.zeros((len(t), 2))
    for c in range(2):
        n = rng.standard_normal(len(t))
        e = np.exp(-t * 6.9 / d) * (1 - np.exp(-t * 120))
        ir[:, c] = lp(n * e, 7000 - c * 600)
    ir[:int(pre * SR)] = 0
    return ir / np.sqrt((ir ** 2).sum(0, keepdims=True)) * 0.6


ir = make_ir()
wet = np.stack([fftconvolve(send[:, c], ir[:, c])[:N] for c in range(2)], 1)

# ---------------------------------------------------------------- mix
# duck the music under the voice
v = np.abs(vo).mean(1)
hopn = SR // 1000
env = v[:len(v) // hopn * hopn].reshape(-1, hopn).max(1)
g = np.ones_like(env)
cur = 0.0
for i, e in enumerate(env):
    target = min(1.0, e / 0.08)
    cur += (target - cur) * (0.12 if target > cur else 0.004)
    g[i] = 1 - 0.5 * cur
duck = np.interp(np.arange(N), np.arange(len(g)) * hopn, g)[:, None]

mus = np.tanh((music + wet * 0.8) * 0.9) * duck
fx = sfx * (0.6 + 0.4 * duck)
mix = mus * 0.74 + fx * 0.7 + vo * 0.95
# tail fade with the picture
ft = np.arange(N) / SR
mix *= np.clip(1 - (ft - 80.9) / 1.1, 0, 1)[:, None]
mix = hp(mix, 25)
peak = np.abs(mix).max()
mix = mix / peak * 0.89
out = ROOT / 'film/audio/mix.wav'
wf.write(out, SR, mix.astype(np.float32))
print('wrote', out, 'peak was', round(float(peak), 3))
