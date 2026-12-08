"""Score, sound design and voice mix for the Skins List showcase trailer.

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
DUR = 66.0
N = int(SR * DUR)
BEAT = 60 / 100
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


def uiclick(d=0.12, f=2600):
    """soft interface click: a filtered tick with a short glassy tone"""
    t = T(d)
    tick = bp(noise(d), 2500, 9000) * np.exp(-t * 600)
    tone = np.sin(2 * np.pi * f * t) * np.exp(-t * 70) * 0.35
    body = np.sin(2 * np.pi * 900 * t) * np.exp(-t * 120) * 0.3
    return (tick + tone + body) * 0.5


def keytap(d=0.06):
    t = T(d)
    return (bp(noise(d), 1800, 7000) * np.exp(-t * 300) + np.sin(2 * np.pi * 1300 * t) * np.exp(-t * 160) * 0.2) * 0.4


def pop(d=0.25, f0=500, f1=1400):
    t = T(d)
    f = f0 + (f1 - f0) * (1 - np.exp(-t * 40))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 18) * (1 - np.exp(-t * 900)) * 0.4


def sub_drop(d=1.6, f0=90, f1=30):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 3)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2) * (1 - np.exp(-t * 200))


def glass(d=1.2, base=86):
    """a short shimmering run, for panels opening"""
    out = np.zeros(int(d * SR))
    for i, m in enumerate((base, base + 4, base + 7, base + 12)):
        c = chime(m, d - i * 0.04, 0.6)
        a = int(i * 0.04 * SR)
        out[a:a + len(c)] += c[:len(out) - a]
    return out


def tick_tock(d=0.12, f=3000):
    t = T(d)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 90) + bp(noise(d), 3000, 8000) * np.exp(-t * 500) * 0.4) * 0.35


# ---------------------------------------------------------------- harmony
# D minor, one chord a bar: i VI III VII (Dm, Bb, F, C); the grid starts when the screen powers on
CH = [(38, [50, 53, 57]), (34, [50, 53, 58]), (41, [48, 53, 57]), (36, [48, 52, 55])]
GRID0 = 4.8
BAR = 4 * BEAT
kicks = []  # kick times, for the side chain pump on the pads


def chord_at(t):
    k = int(np.floor((t - GRID0) / BAR + 1e-6)) % 4
    return CH[k]


def beats(t0, t1, div=1):
    """grid times between t0 and t1 at BEAT/div, with their index"""
    step = BEAT / div
    k = int(np.ceil((t0 - GRID0) / step - 1e-6))
    out = []
    while GRID0 + k * step < t1 - 1e-6:
        out.append((GRID0 + k * step, k))
        k += 1
    return out


pads = np.zeros((N, 2), np.float32)  # pumped bus


def groove(t0, t1, kick_on=True, clap_on=False, hats=True, bass=True, arp=True, energy=1.0, arp_oct=0, open_hat=False, kick_gain=0.55):
    for t, k in beats(t0, t1, 4):
        root, tri = chord_at(t + 1e-3)
        if kick_on and k % 4 == 0:
            add(music, kick(), t, kick_gain * energy)
            kicks.append(t)
        if clap_on and k % 16 in (4, 12):
            add(music, clap(), t, 0.45 * energy, 0.05, rev=0.35)
        if hats and k % 2 == 1:
            add(music, hat(0.06, 70), t, (0.42 if k % 4 == 3 else 0.26) * energy, 0.35)
        if open_hat and k % 4 == 2:
            add(music, hat(0.16, 22), t, 0.32 * energy, -0.25)
        if bass and k % 2 == 0:
            m = root + (12 if k % 8 == 6 else 0)
            b = lp(saw(np.full(int(0.28 * SR), mtof(m)), T(0.28)), 520) * np.exp(-T(0.28) * 7) * 0.6
            b += np.sin(2 * np.pi * mtof(m) * T(0.28)) * np.exp(-T(0.28) * 6) * 0.5
            add(music, b, t, 0.55 * energy)
        if arp:
            seq = [tri[0], tri[1], tri[2], tri[1] + 12, tri[2], tri[0] + 12, tri[1], tri[2] + 12]
            m = seq[k % 8] + 12 + arp_oct
            add(music, pluck(m, 0.3, 2800), t, 0.17 * energy, 0.5 * np.sin(k * 0.7), rev=0.25)


def pad_section(t0, t1, gain=0.3, cutoff=1300):
    t = t0
    while t < t1 - 0.05:
        nxt = min(t1, GRID0 + (np.floor((t + 1e-3 - GRID0) / BAR) + 1) * BAR)
        _, tri = chord_at(t + 0.01)
        add(pads, pad_chord(tri, nxt - t + 0.6, cutoff=cutoff, a=0.12, r=0.6), t, gain, rev=0.4)
        t = nxt


def swish(tc, gain=0.32, pan=None):
    """whip pan whoosh centred on a cut"""
    add(sfx, whoosh(0.55, 500, 3600, 0.68), tc - 0.37, gain, rng.uniform(-0.6, 0.6) if pan is None else pan)


def click(t, gain=0.5, pan=0.15, f=2600):
    add(sfx, uiclick(f=f), t, gain, pan, rev=0.08)


# ---------------------------------------------------------------- A: coin and title (0 to 4.8)
d0 = drone(5.6, [26, 33, 38], cutoff=280, lfo=0.06)
add(music, d0 * env_adsr(len(d0), 1.5, 0.1, 1, 0.9), 0.0, 0.42, rev=0.25)
add(sfx, whoosh(1.7, 200, 3000, 0.35), 0.0, 0.42, -0.3, rev=0.3)        # the coin spins in
add(sfx, boom(2.6, 72, 32, 0.3), 0.78, 0.45, rev=0.5)                     # the title lands
add(music, glass(2.6, 81), 0.85, 0.7, 0.2, rev=0.8)
add(music, pad_chord([50, 57, 62], 3.4, cutoff=1100, a=0.6, r=1.2), 0.9, 0.24, rev=0.5)
add(sfx, whoosh(1.2, 200, 1800, 0.5), 2.55, 0.35, 0.3, rev=0.3)           # the coin lifts away
add(sfx, lp(noise(2.2), 160) * np.linspace(0.1, 1, int(2.2 * SR)) * 0.55, 2.6, 1.0)  # floor rumble as it rises
add(sfx, riser(2.0, 250, 7000), 2.8, 0.42, 0, rev=0.3)                    # the edge trace
for i, m in enumerate((74, 79, 83, 86, 91)):                               # light running round the frame
    add(music, chime(m, 1.6, 0.4), 3.0 + i * 0.32, 0.12, -0.7 + i * 0.35, rev=0.7)
add(sfx, reverse_swell(1.1), 3.72, 0.6)

# ---------------------------------------------------------------- B: the hero, power on (4.8 to 12)
add(sfx, boom(3.2, 78, 30, 0.45), 4.8, 0.85, rev=0.5)
add(sfx, sub_drop(1.8), 4.8, 0.5)
add(music, glass(2.2, 86), 4.82, 0.55, 0, rev=0.8)
add(sfx, hp(noise(0.4), 3000) * np.exp(-T(0.4) * 14) * 0.25, 4.8, 0.6, 0, rev=0.4)  # power hiss
groove(4.8, 12.0, kick_on=True, hats=True, bass=True, arp=True, energy=0.6, arp_oct=12)
pad_section(4.8, 12.0, 0.26, 1500)
add(sfx, pop(), 7.02, 0.5, 0.35, rev=0.3)                                 # the hello bubble
swish(7.4, 0.18)
swish(9.4)
click(9.55)                                                              # wave
add(music, chime(81, 1.6, 0.6), 9.75, 0.2, -0.4, rev=0.6)
add(sfx, riser(1.0, 400, 6000, False), 11.1, 0.3, 0, rev=0.3)

# ---------------------------------------------------------------- C: emotes (12 to 19.2)
swish(12.0, 0.36)
groove(12.0, 19.2, kick_on=True, clap_on=True, hats=True, bass=True, arp=True, energy=0.8, open_hat=True)
pad_section(12.0, 19.2, 0.24, 1800)
click(12.1)                                                              # dance
for i, m in enumerate((86, 89, 93)):                                      # the music note pops up
    add(sfx, pop(0.2, 600 + i * 200, 1600 + i * 300), 12.45 + i * 0.3, 0.22, -0.3 + i * 0.3, rev=0.4)
swish(14.4, 0.36)
click(14.5)                                                              # spin
add(sfx, whoosh(1.1, 300, 5000, 0.5), 14.62, 0.45, 0.2, rev=0.25)
swish(16.2, 0.32)
click(16.22)                                                             # pose
add(sfx, riser(1.15, 300, 8000), 16.27, 0.5, 0, rev=0.3)                  # the jump
add(sfx, reverse_swell(0.8), 16.62, 0.55)
add(sfx, boom(3.0, 85, 30, 0.6), 17.4, 1.0, rev=0.5)                      # the landing
add(sfx, sub_drop(2.0, 70, 26), 17.4, 0.6)
for i, m in enumerate((79, 83, 86, 91, 95)):
    add(music, chime(m, 2.2, 0.7), 17.42 + i * 0.05, 0.2, -0.5 + i * 0.25, rev=0.8)
add(sfx, riser(1.2, 300, 6000, False), 18.0, 0.32, 0, rev=0.3)

# ---------------------------------------------------------------- D: browse, search, filter (19.2 to 28.8)
swish(19.2, 0.4)
add(sfx, boom(1.6, 80, 38, 0.3), 19.2, 0.45, rev=0.4)
groove(19.2, 28.8, kick_on=True, clap_on=True, hats=True, bass=True, arp=True, energy=0.75, arp_oct=12)
pad_section(19.2, 28.8, 0.22, 1900)
add(sfx, whoosh(2.4, 150, 1400, 0.5), 19.3, 0.35, 0.1, rev=0.2)           # the page scrolls
swish(21.8, 0.22)
add(music, glass(1.4, 88), 24.85, 0.25, 0.4, rev=0.7)                     # hover lifts a card
swish(25.4, 0.34)
click(25.8)                                                              # into the search box
for i in range(5):                                                       # n i g h t
    add(sfx, keytap(), 26.1 + i * 0.17, 0.42, 0.1 + 0.05 * i)
add(music, chime(91, 0.9, 0.4), 26.95, 0.14, 0.3, rev=0.6)                # results reshape
click(27.2, 0.4)                                                         # clear
click(27.9, 0.5, f=2200)                                                 # Legendary
add(music, glass(1.0, 86), 28.0, 0.22, -0.3, rev=0.7)
add(sfx, riser(0.9, 400, 6000, False), 27.95, 0.28, 0, rev=0.3)

# ---------------------------------------------------------------- E: up close (28.8 to 33.6)
swish(28.8, 0.38)
groove(28.8, 33.6, kick_on=True, clap_on=False, hats=True, bass=True, arp=False, energy=0.6)
pad_section(28.8, 33.6, 0.26, 1400)
click(29.1)                                                              # opens the card
add(sfx, whoosh(0.8, 300, 2800, 0.4), 29.15, 0.35, 0, rev=0.3)
add(music, glass(1.6, 86), 29.3, 0.4, 0, rev=0.8)                         # the sheet opens
click(30.7, 0.55, f=3000)                                                # add to cart
for i, m in enumerate((88, 93)):
    add(sfx, chime(m, 1.2, 0.8), 30.78 + i * 0.09, 0.24, 0.4, rev=0.5)
add(sfx, pop(0.22, 700, 1700), 30.9, 0.3, 0.6)                            # the cart badge
click(32.5, 0.4)                                                         # close
add(sfx, whoosh(0.6, 1600, 300, 0.4), 32.55, 0.3, 0, rev=0.2)

# ---------------------------------------------------------------- F: trending, then the countdown (33.6 to 38.4)
swish(33.6, 0.38)
groove(33.6, 35.9, kick_on=True, clap_on=True, hats=True, bass=True, arp=True, energy=0.72, arp_oct=12)
pad_section(33.6, 35.9, 0.22, 1900)
for t in (33.9, 34.85, 35.8):                                            # carousel steps
    click(t, 0.42, -0.2)
    add(sfx, whoosh(0.5, 600, 2400, 0.4), t + 0.03, 0.22, 0.5)
swish(35.9, 0.3)
add(music, drone(2.9, [26, 33], cutoff=320), 35.9, 0.45, rev=0.3)          # tension under the clock
add(music, lp(pad_chord([50, 53, 57], 2.9, cutoff=900, a=0.05, r=0.6), 1000), 35.9, 0.25, rev=0.4)
for t in (36.2, 37.2, 38.2):
    add(sfx, tick_tock(f=3200), t, 0.5, 0.3, rev=0.2)
    add(sfx, tick_tock(f=2400), t + 0.5, 0.25, 0.3, rev=0.2)
for t, k in beats(35.9, 38.4, 2):
    add(music, sosfilt(butter(2, 300, 'low', fs=SR, output='sos'), kick(0.4, 90, 40)), t, 0.35 if k % 2 == 0 else 0.0)
add(sfx, riser(1.3, 300, 7000), 37.1, 0.5, 0, rev=0.3)
add(sfx, reverse_swell(1.0), 37.4, 0.6)

# ---------------------------------------------------------------- G: profile (38.4 to 43.2)
swish(38.4, 0.4)
add(sfx, boom(2.0, 80, 34, 0.35), 38.4, 0.6, rev=0.45)
groove(38.4, 43.2, kick_on=True, clap_on=True, hats=True, bass=True, arp=True, energy=0.78, open_hat=True)
pad_section(38.4, 43.2, 0.22, 1900)
click(38.7, 0.45)                                                        # progress
for i in range(5):                                                       # bars fill
    add(sfx, chime(84 + i * 2, 0.7, 0.4), 38.85 + i * 0.12, 0.1, -0.4 + i * 0.2, rev=0.5)
click(40.2, 0.45)                                                        # settings
click(41.2, 0.5, f=1900)                                                 # the switch
add(sfx, pop(0.16, 900, 1500), 41.25, 0.25, 0.3)
click(42.4, 0.45)                                                        # billing

# ---------------------------------------------------------------- H: checkout (43.2 to 48)
swish(43.2, 0.36)
groove(43.2, 45.6, kick_on=True, clap_on=False, hats=True, bass=True, arp=True, energy=0.68)
pad_section(43.2, 45.6, 0.22, 1700)
click(43.4, 0.5)                                                         # card method
click(44.2, 0.5)                                                         # the card
add(sfx, riser(1.4, 300, 8000), 44.2, 0.48, 0, rev=0.3)
add(sfx, reverse_swell(0.9), 44.7, 0.6)
click(45.6, 0.75, f=3200)                                                # pay
add(sfx, boom(3.0, 80, 30, 0.5), 45.6, 0.95, rev=0.5)
add(sfx, sub_drop(1.8), 45.6, 0.55)
for i, m in enumerate((86, 90, 93, 98)):                                   # payment complete
    add(sfx, chime(m, 2.0, 0.8), 45.75 + i * 0.06, 0.25, -0.3 + i * 0.2, rev=0.6)
for i in range(14):                                                      # sparkle
    add(sfx, chime(int(rng.integers(88, 100)), 0.6, 0.3), 45.8 + rng.random() * 1.6, 0.1, rng.uniform(-0.8, 0.8), rev=0.5)
groove(45.6, 48.0, kick_on=True, clap_on=True, hats=True, bass=True, arp=True, energy=0.85, open_hat=True)
pad_section(45.6, 48.0, 0.26, 2000)

# ---------------------------------------------------------------- I: desktop and mobile (48 to 52.8)
swish(48.0, 0.4)
groove(48.0, 52.8, kick_on=True, clap_on=True, hats=True, bass=True, arp=True, energy=0.82, arp_oct=12)
pad_section(48.0, 52.8, 0.24, 2000)
click(48.2, 0.4, -0.35)                                                  # next skin
add(sfx, whoosh(0.7, 400, 3000, 0.45), 48.25, 0.32, -0.4, rev=0.3)
add(music, glass(1.2, 88), 48.4, 0.25, -0.4, rev=0.7)
add(sfx, keytap(0.08), 48.7, 0.4, 0.5)                                    # tap on the phone
add(sfx, pop(), 49.17, 0.35, -0.35, rev=0.3)                              # hello
add(sfx, whoosh(1.8, 200, 1500, 0.5), 49.8, 0.25, 0.5, rev=0.2)            # phone scroll
add(sfx, pop(0.2, 600, 1500), 51.72, 0.25, -0.35, rev=0.3)                # salute
add(sfx, keytap(0.08), 52.4, 0.4, 0.5)
add(sfx, riser(1.6, 300, 8000), 51.3, 0.5, 0, rev=0.3)
add(sfx, reverse_swell(0.8), 52.0, 0.6)

# ---------------------------------------------------------------- J: montage (52.8 to 55.2)
for i, tc in enumerate((52.8, 53.4, 54.0, 54.6)):
    add(sfx, boom(1.1, 95, 40, 0.35), tc, 0.55, 0, rev=0.3)
    add(music, kick(0.5, 160, 42), tc, 0.6)
    kicks.append(tc)
    add(music, clap(), tc + 0.3, 0.35, 0.05, rev=0.35)
    if i:
        swish(tc, 0.3, (-1) ** i * 0.5)
for t, k in beats(52.8, 55.2, 4):
    add(music, hat(0.05, 80), t, 0.3 if k % 2 else 0.18, 0.35)
    root, tri = chord_at(t + 1e-3)
    seq = [tri[0], tri[1], tri[2], tri[1] + 12]
    add(music, pluck(seq[k % 4] + 24, 0.22, 3200), t, 0.15, 0.4 * (-1) ** k, rev=0.2)
pad_section(52.8, 55.2, 0.24, 2200)
add(sfx, reverse_swell(0.7), 54.55, 0.5)

# ---------------------------------------------------------------- K: the whole page, exploded (55.2 to 60)
add(sfx, boom(3.0, 70, 28, 0.4), 55.2, 0.6, rev=0.6)
add(pads, pad_chord([50, 53, 57, 62], 5.0, cutoff=1200, a=0.4, r=1.0), 55.2, 0.3, rev=0.5)
add(music, drone(5.0, [26, 38], cutoff=260), 55.2, 0.35, rev=0.4)
for b, m in [(0, 62), (1, 65), (2, 69), (3, 67), (4, 65), (6, 64), (7, 62)]:  # piano callback
    add(music, piano(m, 3.0, 0.85, tape=False), 55.25 + b * BEAT, 0.75, (m - 64) / 16, rev=0.55)
add(music, piano(38, 4.0, 0.6, tape=False), 55.25, 0.6, -0.1, rev=0.4)
add(music, piano(34, 4.0, 0.55, tape=False), 57.65, 0.55, -0.1, rev=0.4)
for i in range(6):                                                       # slabs drifting apart
    add(sfx, whoosh(1.4, 200, 1200, 0.5), 55.4 + i * 0.5, 0.12, -0.6 + i * 0.24, rev=0.4)
for t, k in beats(57.6, 60.0, 4):                                        # building sixteenths
    x = (t - 57.6) / 2.4
    root, tri = chord_at(t + 1e-3)
    s = np.sin(2 * np.pi * mtof(38) * T(0.12)) * np.exp(-T(0.12) * 22)
    add(music, s, t, 0.12 + 0.3 * x)
    if k % 2 == 0:
        add(music, hat(0.04, 90), t, 0.1 + 0.25 * x, 0.3)
add(sfx, riser(2.4, 250, 9000), 57.6, 0.6, 0, rev=0.3)
add(sfx, reverse_swell(1.3), 58.7, 0.75)

# ---------------------------------------------------------------- L: end card (60 to 66)
add(sfx, boom(4.5, 70, 28, 0.6), 60.0, 1.0, rev=0.55)
add(sfx, sub_drop(2.5, 70, 25), 60.0, 0.6)
fin = pad_chord([38, 45, 50, 54, 57, 64], 6.0, cutoff=2400, a=0.01, r=3.5)
add(music, fin, 60.0, 0.75, rev=0.6)
add(music, kick(0.6), 60.0, 0.6)
for i, m in enumerate([74, 78, 81, 86]):
    add(music, chime(m, 3.5, 0.7), 60.03 + i * 0.05, 0.25, -0.4 + i * 0.27, rev=0.8)
for i, m in enumerate([86, 90, 93, 98, 102]):                              # shimmer across the title
    add(music, chime(m, 2.0, 0.6), 61.2 + i * 0.16, 0.16, -0.6 + i * 0.3, rev=0.8)
click(62.4, 0.35)                                                        # START NOW
add(music, piano(62, 4.0, 0.7, tape=False), 62.4, 0.55, 0, rev=0.7)
add(music, piano(54, 4.0, 0.55, tape=False), 62.4, 0.5, 0, rev=0.7)
add(music, piano(50, 4.0, 0.5, tape=False), 62.4, 0.5, 0, rev=0.7)

# ---------------------------------------------------------------- side chain pump on the pads
pump = np.ones(N, np.float32)
pt = np.arange(int(0.42 * SR)) / SR
shape = 1 - 0.55 * np.exp(-pt * 9) * (1 - np.exp(-pt * 400))
for t in kicks:
    a = int(t * SR)
    b = min(N, a + len(shape))
    pump[a:b] = np.minimum(pump[a:b], shape[:b - a])
music += pads * pump[:, None]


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
    ('s1', 0.7, None), ('s2', 2.5, None), ('s3', 6.2, None),
    ('s4a', 9.5, None), ('s4b', 12.3, None), ('s4c', 14.6, None), ('s4d', 16.3, None),
    ('s5a', 19.6, None), ('s5b', 25.9, None), ('s5c', 27.7, None),
    ('s6', 29.2, None), ('s7a', 33.8, None), ('s7b', 35.9, None),
    ('s8', 38.7, None), ('s9', 43.6, None), ('s10', 48.6, None),
    ('s11a', 55.6, None), ('s11b', 57.2, None),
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
mix *= np.clip(1 - (ft - 64.8) / 1.1, 0, 1)[:, None]
mix = hp(mix, 25)
peak = np.abs(mix).max()
mix = mix / peak * 0.89
out = ROOT / 'film/audio/mix.wav'
wf.write(out, SR, mix.astype(np.float32))
print('wrote', out, 'peak was', round(float(peak), 3))
