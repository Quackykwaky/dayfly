"""Dayfly film score: original, synthesised from nothing. 112.5 bpm, E major with borrowed iv.
Run: python ad/audio/music.py  -> ad/audio/music.wav (24-bit stereo, unmastered; mix.py masters)."""
import time
from dsp import *
T0 = time.time()
SW = .055                                      # swing: how late the off 16ths fall, in beats
def sw(b):                                     # swung position of a beat time
    q = round((b % 1) * 4)
    return b + (SW if abs((b % 1) * 4 - q) < 1e-6 and q % 2 == 1 else 0)
Z = lambda: np.zeros(LEN); Z2 = lambda: np.zeros((2, LEN))

# ---------------------------------------------------------------- harmony (beat, length, bass, voicing)
CH = [
 (0, 4, 40, [59, 63, 66, 68]),   (4, 4, 37, [59, 63, 64, 68]),        # Emaj9   C#m9
 (8, 4, 45, [56, 59, 61, 64]),   (12, 2, 45, [57, 60, 64, 66]), (14, 2, 47, [57, 59, 64, 66]),  # Amaj9 Am6 B7sus
 (16, 4, 40, [59, 63, 66, 68]),                                       # Emaj9
 (20, 2, 44, [59, 63, 66, 71]),  (22, 2, 37, [59, 65, 68, 71]),       # G#m7  C#7
 (24, 4, 42, [57, 61, 64, 68]),                                       # F#m9
 (28, 2, 45, [57, 60, 64, 66]),  (30, 2, 47, [57, 61, 64, 69]),       # Am6   B11
 (32, 4, 37, [59, 63, 64, 68]),                                       # C#m9
 (36, 2, 45, [56, 59, 61, 64]),  (38, 2, 47, [57, 61, 64, 68]),       # Amaj9 B13sus
 (40, 2, 40, [59, 63, 66, 68]),  (42, 2, 44, [59, 63, 66, 71]),       # Emaj9 G#m7
 (44, 1, 45, [61, 64, 68, 71]),  (45, 1, 45, [60, 64, 66, 69]),       # Amaj9 Am6
 (46, 6.5, 40, [59, 64, 66, 68, 71]),                                 # Eadd9, home
]

# ---------------------------------------------------------------- pad / poly synth
def curve(points):
    b, v = zip(*points); b = np.array(b) * SPB
    return lambda t: np.exp(np.interp(t, b, np.log(v)))
cut = curve([(0, 260), (4, 900), (5, 420), (8, 700), (12, 1500), (15.5, 900), (15.9, 3800), (16, 3000), (32, 2600), (32.3, 700),
             (36, 900), (39.6, 5200), (40, 4200), (46, 4600), (48, 1800), (52.5, 420)])
raw = [Z(), Z()]
for b, l, _, v in CH:
    n = smp(l) + int(.5 * SR); at = smp(b)
    for i, m in enumerate(v):
        f = mtof(m)
        for j, det in enumerate((-.085, .0, .075)):
            e = adsr(n, .02 if b >= 16 else .12, .6, .72, .13 if b < 46 else .9, l * SPB)
            s = saw(mtof(m + det), n, rng.random()) * e
            add(raw[(i + j) % 2], s, at, .10); add(raw[(i + j + 1) % 2], s, at, .055)
            if j == 1: add(raw[i % 2], np.sin(2 * np.pi * f / 2 * np.arange(n) / SR) * e, at, .06)
def pads(x, ph):
    y = lowpass_env(x, cut, res=.55)
    y = phaser(y, .11, 300, 3200, .85, 4, ph)
    return flanger(y, .35, .07, ph)
pad = chorus(pads(raw[0], 0), .55) + chorus(pads(raw[1], .9), .55)[::-1]

# offbeat chord stabs give the groove its bounce
stab = Z()
for b, l, _, v in CH:
    if 16 <= b < 32 or 40 <= b < 46:
        for o in np.arange(0, l, 1):
            for m in v[1:]:
                n = int(.32 * SR); e = adsr(n, .003, .07, .0, .05, .2)
                add(stab, saw(mtof(m + 12), n, rng.random()) * e + .6 * saw(mtof(m + 12.09), n, rng.random()) * e, smp(b + o + .5), .06)
stab = phaser(lowpass_env(stab, lambda t: 2400 + 900 * np.sin(2 * np.pi * .23 * t), .7), .31, 500, 4200, .9)
stab = chorus(stab, .7)

# glassy arpeggio, carries the intro and the breakdown
arp = Z2()
for b, l, _, v in CH:
    for k in range(int(l * 4)):
        x = b + k / 4
        g = .55 if x < 4 else .3 if x < 5 else .5 if x < 16 else .2 if x < 32 else .75 if x < 39.75 else .24 if x < 46 else max(0, .6 - (x - 46) * .13)
        g *= (.35 + .65 * min(1, x / 3)) * (1, .55, .8, .6)[k % 4]
        m = v[(0, 2, 1, 3)[k % 4] % len(v)] + 12 + (12 if k % 8 == 6 else 0)
        n = int(.5 * SR); t = np.arange(n) / SR; f = mtof(m)
        s = np.sin(2 * np.pi * f * t + 1.6 * np.exp(-t / .05) * np.sin(2 * np.pi * f * 3 * t)) * np.exp(-t / .11) * np.minimum(1, t / .002)
        add(arp, pan(s, .7 * np.sin(k * 2.1 + b)), smp(sw(x)), g * .16)

# ---------------------------------------------------------------- bass
bass = Z(); sub = Z()
PAT = [(0, 0, .42, 1), (.75, 0, .2, .7), (1, 0, .4, .85), (1.5, 12, .22, .8), (1.75, 7, .2, .6), (2, 0, .42, 1), (2.75, 7, .2, .7),
       (3, 12, .3, .85), (3.5, 10, .22, .75), (3.75, 'a', .22, .75)]
def bnote(b, m, d, v):
    n = int((d * SPB + .08) * SR); t = np.arange(n) / SR
    f = mtof(m) * 2 ** (-.35 * np.exp(-t / .012) / 12)
    e = adsr(n, .004, .22, .62, .03, d * SPB)
    s = saw(f, n) * .55 + saw(f * 1.003, n, .5) * .35
    N = nfft(n); F = np.fft.rfft(s, N); fr = np.fft.rfftfreq(N, 1 / SR)
    bright = np.fft.irfft(F / (1 + (fr / 1500) ** 4) ** .5, N)[:n]; dark = np.fft.irfft(F / (1 + (fr / 330) ** 4) ** .5, N)[:n]
    k = np.exp(-t / .06); add(bass, (bright * k + dark * (1 - k * .7)) * e, smp(sw(b)), v * .5)
    add(sub, np.sin(2 * np.pi * np.cumsum(f) / SR) * e, smp(sw(b)), v * .42)
def rootat(b):
    for c in CH[::-1]:
        if b >= c[0]: return c[2]
for bar in [4, 5, 6, 7, 10]:
    for o, iv, d, v in PAT:
        b = bar * 4 + o
        r = rootat(b); r = r - 12 if r >= 45 else r
        if b >= 31.4 and b < 32: continue
        if iv == 'a': nx = rootat(bar * 4 + 4); m = (nx - 12 if nx >= 45 else nx) - 1
        else: m = r + iv
        if iv == 10 and bar in (4, 10): m = r + 11
        bnote(b, m, d, v)
for b, m, d, v in [(8, 33, 2.5, .5), (12, 33, .9, .8), (13, 33, .4, .6), (13.5, 36, .4, .6), (14, 35, .9, .8), (15, 35, .4, .7), (15.5, 39, .4, .8),
                   (31.5, 35, .2, .8), (31.75, 39, .2, .8), (36, 33, 1.9, .45), (38, 35, 1.7, .55),
                   (44, 33, .45, 1), (44.5, 45, .4, .8), (45, 33, .4, 1), (45.5, 36, .2, .8), (45.75, 39, .2, .9), (46, 28, 5.8, .95)]: bnote(b, m, d, v)
bass = np.tanh(eq(bass, mul(hp(60), bell(800, 3, 2))) * 1.6) * .6

# ---------------------------------------------------------------- lead: airy, slightly late, sliding
MEL = [(16, 80, .75), (16.75, 78, .75), (17.5, 75, 1), (18.5, 76, .5), (19, 78, 1),
       (20, 75, .75), (20.75, 73, .75), (21.5, 71, .5), (22, 73, .5), (22.5, 77, 1.5),
       (24, 76, .75), (24.75, 73, .75), (25.5, 69, 1), (26.5, 71, .5), (27, 73, 1),
       (28, 72, .75), (28.75, 71, .75), (29.5, 69, .5), (30, 66, .5), (30.5, 71, 1.3),
       (33, 80, .75), (33.75, 78, .75), (34.5, 75, 1.5),
       (40, 83, .75), (40.75, 80, .75), (41.5, 78, .5), (42, 80, .75), (42.75, 78, .5), (43.25, 75, .75),
       (44, 76, .5), (44.5, 80, .5), (45, 78, .5), (45.5, 72, .5), (46, 76, 1), (47, 80, 1), (48, 83, 3)]
fr = np.full(LEN, float(mtof(80))); am = Z()
for b, m, d in MEL:
    i = smp(sw(b)) + 260; n = smp(d); fr[i:] = mtof(m)
    e = adsr(n + 3000, .022, .5, .7, .05, d * SPB * .92); g = .5 if 32 <= b < 40 else .8 if b < 40 else 1. if b < 46 else .62
    j = min(LEN, i + len(e)); am[i:j] = np.maximum(am[i:j], e[:j - i] * g)
def smooth(x, ms):
    k = int(ms * SR / 1000); w = np.hanning(k + 2)[1:-1]; N = nfft(len(x) + 2 * k)
    p = np.pad(x, (k, k), mode='edge'); y = np.fft.irfft(np.fft.rfft(p, N) * np.fft.rfft(w / w.sum(), N), N); return y[k + k // 2:][:len(x)]
t = np.arange(LEN) / SR
fr = np.exp(smooth(np.log(fr), 42)) * 2 ** (.16 * np.sin(2 * np.pi * 5.1 * t) * np.clip(smooth(am, 300), 0, 1) / 12); am = smooth(am, 12)
ld = (np.sin(2 * np.pi * np.cumsum(fr) / SR) * .8 + saw(fr, LEN) * .22 + saw(fr * 1.006, LEN, .3) * .2 + .22 * np.sin(4 * np.pi * np.cumsum(fr) / SR))
ld = eq((ld + eq(rng.standard_normal(LEN), mul(hp(3500), lp(9000))) * .10) * am, mul(hp(300), lp(5200)))
lead = chorus(ld, .6) * .2
# octave shadow for the lift
o = np.sin(2 * np.pi * np.cumsum(fr * 2) / SR) * am * (t > 40 * SPB) * (t < 46 * SPB); lead += pan(o * .035, .4) + pan(moddelay(o, .02, .002, .3) * .035, -.4)

# ---------------------------------------------------------------- drums
def bp(n, lo, hi, seed): return eq(np.random.default_rng(seed).standard_normal(n), mul(hp(lo, 3), lp(hi, 3)))
def kick(v=1):
    n = int(.34 * SR); t = np.arange(n) / SR
    f = 47 + 120 * np.exp(-t / .018) + 260 * np.exp(-t / .003)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .13) + bp(n, 1800, 6500, 5) * np.exp(-t / .004) * .55
    return np.tanh(s * 1.9) * .8 * v
def snare(v=1, seed=0):
    n = int(.3 * SR); t = np.arange(n) / SR
    s = np.sin(2 * np.pi * (188 * t + 1.1 * (1 - np.exp(-t / .01)))) * np.exp(-t / .055) * .8 + np.sin(2 * np.pi * 331 * t) * np.exp(-t / .03) * .35
    s += bp(n, 900, 9500, 11 + seed) * np.exp(-t / (.03 + .055 * v)) * .8
    return np.tanh(s * 1.7) * .62 * v
def hat(v=1, d=.03, seed=0):
    n = int(max(.08, d * 5) * SR); t = np.arange(n) / SR
    m = sum(np.sign(np.sin(2 * np.pi * f * t)) for f in (3170, 4210, 5433, 6790, 8011)) * .12
    return eq(m + np.random.default_rng(seed).standard_normal(n) * .5, mul(hp(6800, 3), lp(14500))) * np.exp(-t / d) * v * .42
def crash(d=.9):
    n = int(2.6 * SR); t = np.arange(n) / SR
    return eq(np.random.default_rng(77).standard_normal(n), mul(hp(2600), lp(12500), bell(5200, 4))) * np.exp(-t / d) * (1 - .5 * np.exp(-t / .02)) * np.minimum(1, (2.6 - t) / 1.2) * .3
def tom(m, v=1):
    n = int(.36 * SR); t = np.arange(n) / SR; f = mtof(m) * (1 + .55 * np.exp(-t / .03))
    return np.tanh((np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .12) + bp(n, 600, 5000, 3) * np.exp(-t / .012) * .4) * 1.6) * .6 * v
K, S, H = Z(), Z(), Z2(); kicks = []
def k(b, v=1.): add(K, kick(v), smp(sw(b)) + int(rng.normal(0, 60))); kicks.append((b, v))
def s(b, v=1.): add(S, snare(v, int(rng.integers(5))), smp(sw(b)) + int(rng.normal(120, 90)))
def h(b, v=1., d=.03): add(H, pan(hat(v, d, int(rng.integers(9))), .28 + .1 * np.sin(b)), smp(sw(b)) + int(rng.normal(0, 70)))
def groove(bar, big=False, to=4):
    B = bar * 4
    for o, v in ((0, 1), (1.75, .62), (2.5, .92)) + (((3.75, .5),) if bar % 2 else ()): 
        if o < to: k(B + o, v)
    for o, v in ((1, 1), (3, 1), (.75, .16), (1.25, .13), (2.25, .2), (2.75, .14), (3.5, .12)):
        if o < to: s(B + o, v)
    for i in range(int(to * 4)):
        o = i / 4; h(B + o, (.95, .38, .7, .42)[i % 4] * rng.uniform(.88, 1.1) * (1.1 if big else 1), .024 if i % 4 != 2 else .05)
    if to == 4: h(B + 3.5, .8, .15)
for i in range(16): h(i / 4 + 0, .12 + .5 * (i / 16) ** 1.5 * (1, .4, .7, .4)[i % 4], .02)      # the ticking field
for i in range(8): k(4 + i * .5, 0) if False else None
k(5, .8)
for b in (8, 9, 10, 11): k(b, .55); h(b + .5, .4)
for b, v in ((12, .85), (13.75, .5), (14.5, .8)): k(b, v)
for b in (13, 15): s(b, .6)
for i in range(12): h(12 + i / 4, (.7, .25, .5, .28)[i % 4] * .8)
for b, m, v in ((15, 50, .7), (15.25, 50, .5), (15.5, 45, .8), (15.75, 41, .9)): add(S, tom(m, v), smp(b))
for bar in (4, 5, 6): groove(bar)
groove(7, to=3)
for b, m, v in ((31, 52, .8), (31.25, 50, .6), (31.5, 47, .8), (31.75, 43, .9)): add(S, tom(m, v), smp(sw(b)))
for i in range(8): h(32 + i * .5, .16)
for b in (36, 37, 38, 39): k(b, .5 + .1 * (b - 36))
for i in range(4): s(37 + i * .5, .22 + .06 * i)
for i in range(3): s(39 + i / 4, .5 + .14 * i)
groove(10, True); 
for b, v in ((44, 1), (44.75, .6), (45, .9)): k(b, v)
s(45, .9)
for i in range(4): h(44 + i / 4, .7); s(45.25 + i * .25, .45 + .12 * i) if i < 3 else None
k(46, 1)
cr = Z2()
for b, g, p in ((5, .4, .2), (16, 1, -.3), (24, .6, .4), (40, 1.1, .3), (44, .6, -.4), (46, 1, .1)): add(cr, pan(crash(1.1 if b == 46 else .7), p), smp(b), g)
rk, rs = K, S
drums = np.stack([rk, rk]) + np.stack([rs, rs]) + H * .85
room = reverb(eq(rs + rk * .15, hp(180)) + H.mean(0) * .3, .55, .006, 7000, 4)
drums = drums + room * .17
drums = drums * .85 + compress(drums, .16, 5, .008, .09, 1.6) * .35              # parallel smash
ph = np.stack([phaser(drums[c], .09, 700, 6000, .45, 4, c * .5) for c in range(2)])
drums = drums * .8 + ph * .25; drums = np.where(np.abs(drums) > .6, np.sign(drums) * (.6 + .5 * np.tanh((np.abs(drums) - .6) / .5)), drums)

# ---------------------------------------------------------------- risers
fx = Z2()
def riser(b0, b1, g):
    n = smp(b1) - smp(b0); x = np.linspace(0, 1, n)
    for c in range(2):
        nz = np.random.default_rng(40 + c).standard_normal(n)
        y = stft_apply(nz, lambda f, t: np.exp(-0.5 * (np.log2(np.maximum(f, 20) / (400 * 22 ** np.clip(t / (n / SR), 0, 1))) / .55) ** 2))
        add(fx[c:c + 1], (y * x ** 2.2 * g)[None], smp(b0))
riser(2, 5, .35); riser(13.5, 16, .5); riser(36, 39.8, .75); riser(30, 32, .25)
n = smp(1.6); add(fx, crash(.5)[::-1][-n:] * np.ones((2, 1)), smp(40) - n - smp(.15), .8)   # reversed cymbal

# ---------------------------------------------------------------- mix
duck = np.ones(LEN)
for b, v in kicks:
    if v > .3:
        i = smp(b); m = int(.3 * SR); x = np.arange(m) / SR; seg = 1 - .55 * v * np.exp(-x / .085) * np.minimum(1, x / .004); j = min(LEN, i + m)
        duck[i:j] = np.minimum(duck[i:j], seg[:j - i])
gate = np.ones(LEN); a, b_ = smp(39.72), smp(40); gate[a:b_] = np.exp(-np.arange(b_ - a) / 900)     # breath before the lift
a, b_ = smp(4.8), smp(5); gate[a:b_] *= np.exp(-np.arange(b_ - a) / 900)
pad = eq(wobble(pad), mul(hp(170), bell(420, -2.5, 1.4), shelf(6500, 2)))
arp = wobble(arp, .0008); stab = eq(wobble(stab), hp(300))
mus = pad * np.interp(np.arange(LEN) / SR / SPB, [0, 15.9, 16.1, 31.9, 32.1, 39.9, 40.1, 45.9, 46.1], [.66, .66, .44, .44, .7, .66, .46, .46, .66]) + stab * 3.2 + arp * 2.3
mus = mus * (1 - (1 - duck) * 1.0)
lead *= 1 - (1 - duck) * .35
send = pad * .22 + arp * 1.5 + lead * .95 + stab * .8 + pingpong(lead.mean(0), .75, .42) * .35
wet = reverb(eq(send, hp(280)), 2.6, .028, 5600, 9)
bus = (mus + lead * 1.75 + wet * .62 + pingpong(lead.mean(0), .75, .42) * .55 + pingpong(arp.mean(0), .5, .4) * .3) * gate
lowend = (bass * .72 + eq(sub, lp(160)) * .62) * (1 - (1 - duck) * .75) * gate * np.interp(np.arange(LEN) / SR / SPB, [46, 51.5], [1, .12])
mix = bus + lowend[None] + drums * .74 + (cr * .5 + fx * .35)
side = (mix[0] - mix[1]) / 2; mid = (mix[0] + mix[1]) / 2
side = eq(side, hp(160)) * 1.15; mix = np.stack([mid + side, mid - side])
tail = np.clip((LEN - np.arange(LEN)) / (1.1 * SR), 0, 1) ** 1.3
ride = np.interp(np.arange(LEN) / SR / SPB, [0, 5, 16, 31.8, 32.2, 36, 39.7, 40], [.85, .85, .95, 1, .74, .74, .9, 1.04])
mix = mix * ride * .9; mix = np.tanh(mix * .7) / .7 * tail
write(os.path.join(HERE, 'music.wav'), mix * .62)
if __name__ == '__main__':
    for nme, x in dict(pad=pad, stab=stab, arp=arp, lead=lead, bass=lowend, drums=drums, wet=wet, crfx=cr * .5 + fx * .35).items():
        print(f'{nme:6s} rms drop {20*np.log10(np.sqrt(np.mean(np.atleast_2d(x)[:, smp(16):smp(30)]**2))+1e-9):6.1f} dB  peak {np.abs(x).max():.2f}')
    print(f'music.wav rendered in {time.time()-T0:.1f}s')
