"""Small numpy-only DSP kit shared by music.py, sfx.py and mix.py."""
import json, os, wave
import numpy as np
SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(HERE, '..', 'timeline.json'), encoding='utf8'))
SPB = TL['framesPerBeat'] / TL['fps']            # seconds per beat
LEN = int(TL['frames'] / TL['fps'] * SR)
rng = np.random.default_rng(30)
def smp(beat): return int(round(beat * SPB * SR))
def mtof(m): return 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)
def nfft(n): return 1 << int(np.ceil(np.log2(n)))

def eq(x, curve):
    """Zero-phase static EQ. curve(f) -> gain."""
    n = x.shape[-1]; N = nfft(n + 4096)
    X = np.fft.rfft(x, N); f = np.fft.rfftfreq(N, 1 / SR)
    return np.fft.irfft(X * curve(f), N)[..., :n]
def hp(fc, o=2): return lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * o))
def lp(fc, o=2): return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * o))
def bell(fc, db, w=1.0): return lambda f: 10 ** (db / 20 * np.exp(-0.5 * (np.log2(np.maximum(f, 1) / fc) / (w / 2)) ** 2))
def shelf(fc, db): return lambda f: 10 ** (db / 20 * (1 / (1 + (fc / np.maximum(f, 1e-3)) ** 2)))
def mul(*c): return lambda f: np.prod([g(f) for g in c], axis=0)

def stft_apply(x, H, win=2048, hop=512):
    """Time-varying filter. H(f, t[frames]) -> (frames, bins), may be complex."""
    if x.ndim == 2: return np.stack([stft_apply(c, H, win, hop) for c in x])
    n = len(x); p = np.pad(x, (win, win * 2)); k = (len(p) - win) // hop + 1
    w = np.sqrt(np.hanning(win + 1)[:-1])
    idx = np.arange(win)[None] + hop * np.arange(k)[:, None]
    F = np.fft.rfft(p[idx] * w, axis=1)
    t = (np.arange(k) * hop + win / 2 - win) / SR
    F *= H(np.fft.rfftfreq(win, 1 / SR)[None], t[:, None])
    y = np.fft.irfft(F, win, axis=1) * w
    out = np.zeros(len(p) + win)
    r = win // hop
    for j in range(r):                       # overlap-add in r non-overlapping passes
        b = y[j::r].reshape(-1); out[j * hop:j * hop + len(b)] += b
    return out[win:win + n] / (win / hop / 2)

def lowpass_env(x, cut, res=0.0, o=4):
    """cut(t) -> Hz."""
    def H(f, t):
        c = cut(t); r = f / c
        return 1 / np.sqrt(1 + r ** o) * (1 + res * np.exp(-0.5 * (np.log2(np.maximum(r, 1e-4)) / .28) ** 2))
    return stft_apply(x, H)
def phaser(x, rate=.18, lo=350, hi=2600, depth=.8, stages=4, ph=0.0):
    def H(f, t):
        fc = lo * (hi / lo) ** (.5 + .5 * np.sin(2 * np.pi * rate * t + ph))
        a = np.exp(-2j * np.arctan(f / fc) * stages)
        return (1 + depth * a) / (1 + depth * .5)
    return stft_apply(x, H)
def moddelay(x, base, depth, rate, ph=0.0):
    n = len(x); i = np.arange(n)
    d = (base + depth * np.sin(2 * np.pi * rate * i / SR + ph)) * SR
    return np.interp(i - d, i, x, left=0)
def chorus(x, mix=.5):
    """mono -> stereo"""
    l = moddelay(x, .013, .0032, .43) + moddelay(x, .021, .0025, .71, 2)
    r = moddelay(x, .015, .0032, .43, 2.1) + moddelay(x, .019, .0025, .71, 4)
    return np.stack([x * (1 - mix * .5) + l * mix * .6, x * (1 - mix * .5) + r * mix * .6])
def flanger(x, mix=.45, rate=.11, ph=0):
    return x + mix * moddelay(x, .0032, .0024, rate, ph)
def wobble(x, depth=.0011):
    """Tape wow and flutter on a stereo bus."""
    n = x.shape[-1]; t = np.arange(n) / SR
    d = depth * (np.sin(2 * np.pi * .55 * t) + .45 * np.sin(2 * np.pi * 1.27 * t + 1)) + 6e-5 * np.sin(2 * np.pi * 6.3 * t)
    p = np.arange(n) - (d + .003) * SR
    return np.stack([np.interp(p, np.arange(n), c) for c in x])
def reverb(x, secs=2.4, pre=.02, dark=5200, seed=1, low=220):
    r = np.random.default_rng(seed); m = int(secs * SR); t = np.arange(m) / SR
    if x.ndim == 1: x = np.stack([x, x])
    out = []
    for c in range(2):
        nz = r.standard_normal(m)
        a = eq(nz, mul(hp(low), lp(dark, 1))) * 10 ** (-3 * t / secs)
        b = eq(nz, mul(hp(2500), lp(11000))) * 10 ** (-3 * t / (secs * .35)) * .5
        ir = (a + b) * np.minimum(1, t / .012); ir = np.concatenate([np.zeros(int(pre * SR)), ir])
        ir /= np.sqrt(np.sum(ir ** 2))
        n = x.shape[1]; N = nfft(n + len(ir))
        out.append(np.fft.irfft(np.fft.rfft(x[c], N) * np.fft.rfft(ir, N), N)[:n])
    return np.stack(out)
def pingpong(x, beats=.75, fb=.45, n=6, lpf=3800):
    if x.ndim == 1: x = np.stack([x, x])
    d = smp(beats); y = np.zeros_like(x); m = eq(x.mean(0), mul(hp(350), lp(lpf)))
    for k in range(1, n + 1):
        if d * k >= x.shape[1]: break
        g = fb ** k; s = k % 2
        y[s, d * k:] += m[:-d * k] * g; y[1 - s, d * k:] += m[:-d * k] * g * .25
    return y
def envfollow(x, att, rel, hop=64):
    m = np.abs(x).max(0) if x.ndim == 2 else np.abs(x)
    k = len(m) // hop; b = m[:k * hop].reshape(k, hop).max(1)
    a, r = np.exp(-hop / SR / att), np.exp(-hop / SR / rel); e = 0.; out = np.empty(k)
    for i, v in enumerate(b.tolist()):
        c = a if v > e else r; e = c * e + (1 - c) * v; out[i] = e
    return np.interp(np.arange(len(m)), np.arange(k) * hop + hop / 2, out)
def compress(x, thr=.25, ratio=4, att=.006, rel=.12, makeup=1.0):
    e = np.maximum(envfollow(x, att, rel), 1e-6)
    return x * np.minimum(1, (e / thr) ** (1 / ratio - 1)) * makeup
def limiter(x, ceil=.84, look=.004, rel=.09):
    m = np.abs(x).max(0); hop = 32; k = len(m) // hop
    b = m[:k * hop].reshape(k, hop).max(1); g = np.minimum(1, ceil / np.maximum(b, 1e-9))
    L = int(look * SR / hop) + 1; gp = np.pad(g, (L, L), constant_values=1)
    g = np.min(np.stack([gp[i:i + k] for i in range(2 * L + 1)]), 0)
    c = np.exp(-hop / SR / rel); e = 1.; o = np.empty(k)
    for i, v in enumerate(g.tolist()):
        e = v if v < e else c * e + (1 - c) * v; o[i] = e
    ker = np.hanning(2 * L + 1); ker /= ker.sum()
    o = np.minimum(o, np.convolve(np.pad(o, (L, L), mode='edge'), ker, 'valid'))
    return np.clip(x * np.interp(np.arange(len(m)), np.arange(k) * hop + hop / 2, o), -ceil, ceil)
def pan(x, p): a = (p + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)]) * 1.2
def saw(freq, n, ph=0.0):
    """PolyBLEP saw; freq scalar or array."""
    dt = np.broadcast_to(np.asarray(freq, float) / SR, (n,)); p = (ph + np.cumsum(dt)) % 1
    y = 2 * p - 1; a = p < dt; b = p > 1 - dt
    ta = p[a] / dt[a]; y[a] -= ta + ta - ta * ta - 1
    tb = (p[b] - 1) / dt[b]; y[b] -= tb * tb + tb + tb + 1
    return y
def adsr(n, a, d, s, r, hold):
    t = np.arange(n) / SR; e = np.where(t < a, t / a, s + (1 - s) * np.exp(-(t - a) / d))
    return e * np.where(t > hold, np.exp(-(t - hold) / r), 1) * np.minimum(1, (n - np.arange(n)) / 480)
def add(bus, x, at, g=1.0):
    if at < 0: x = x[..., -at:]; at = 0
    n = min(x.shape[-1], bus.shape[-1] - at)
    if n > 0: bus[..., at:at + n] += x[..., :n] * g
def write(path, x, bits=24):
    x = np.clip(np.asarray(x).T, -1, 1); w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(3); w.setframerate(SR)
    i = (x * 8388607).astype('<i4').reshape(-1); w.writeframes(i.view(np.uint8).reshape(-1, 4)[:, :3].tobytes()); w.close()
def read(path):
    w = wave.open(path); b = np.frombuffer(w.readframes(w.getnframes()), np.uint8).reshape(-1, 3)
    i = np.zeros((len(b), 4), np.uint8); i[:, 1:] = b
    return (i.view('<i4').reshape(-1, 2).T / 2147483648.0)
