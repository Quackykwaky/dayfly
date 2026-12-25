"""Sound effects, all synthesised, placed from ad/timeline.json. Run: python ad/audio/sfx.py -> ad/audio/sfx.wav"""
from dsp import *
def T(d): n = int(d * SR); return n, np.arange(n) / SR
def nz(n, seed=0): return np.random.default_rng(seed).standard_normal(n)
def tick(v=1):
    n, t = T(.09); return pan((np.sin(2*np.pi*2350*t)*np.exp(-t/.007) + .5*np.sin(2*np.pi*4900*t)*np.exp(-t/.003) + eq(nz(n), hp(5000))*np.exp(-t/.0018)*.25)*v*.5, 0)
def shutter():
    n, t = T(.22); y = np.zeros(n)
    for at, g, f in ((0, 1, 1900), (.052, .75, 1500)):
        i = int(at*SR); m = n-i; x = t[:m]
        y[i:] += g*(eq(nz(m, 3), mul(hp(900), lp(8500)))*np.exp(-x/.007)*.5 + np.sin(2*np.pi*f*x)*np.exp(-x/.006)*.4 + np.sin(2*np.pi*170*x)*np.exp(-x/.018)*.6)
    return pan(np.tanh(y*1.4)*.55, 0)
def blip(n_):                                             # 3, 2, 1 rises to the note of the shutter
    m = {3: 76, 2: 80, 1: 83}[n_]; n, t = T(.32); f = mtof(m)
    return pan((np.sin(2*np.pi*f*t)+.25*np.sin(4*np.pi*f*t))*np.exp(-t/.07)*np.minimum(1, t/.002)*.42, 0)
def whoosh(beats, seed=0, dirn=1):
    n, t = T(beats*SPB); x = t/t[-1]; e = np.sin(np.pi*x**1.5)**2.2
    fc = 350*(14**np.sin(np.pi*x**1.3)); out = []
    for c in range(2):
        y = stft_apply(nz(n, seed*2+c), lambda f, tt: np.exp(-.5*(np.log2(np.maximum(f, 20)/np.interp(tt, t, fc))/.75)**2), 1024, 256)
        p = x if (c == 0) == (dirn < 0) else 1-x
        out.append(y*e*(.35+.9*p))
    return np.stack(out)*.42
SCALE = [76, 78, 80, 83, 85, 88, 90, 92]
def chordtone(beat):                                      # pentatonic, checked against each bar's harmony
    if 22 <= beat < 24: return [77, 80, 83, 85, 89, 92]                 # C#7
    if 28 <= beat < 30 or 45 <= beat < 46: return [76, 78, 81, 84, 88, 90]   # Am6
    if 24 <= beat < 28: return [76, 78, 81, 85, 88, 90]                 # F#m9
    if 12 <= beat < 16: return [76, 78, 81, 84, 88, 90]
    return SCALE
def chime(m, v=1):
    n, t = T(.9); f = mtof(m)
    y = (np.sin(2*np.pi*f*t+.9*np.exp(-t/.03)*np.sin(2*np.pi*f*2.76*t))*np.exp(-t/.17)+.3*np.sin(2*np.pi*f*2*t)*np.exp(-t/.09)+.12*np.sin(2*np.pi*f*3.01*t)*np.exp(-t/.05))
    return y*np.minimum(1, t/.0015)*v*.34
def snap(v=1):
    n, t = T(.16); y = np.sin(2*np.pi*(240*t+3*(1-np.exp(-t/.008))))*np.exp(-t/.022)+eq(nz(n, 8), mul(hp(1500), lp(9000)))*np.exp(-t/.006)*.8
    return pan(np.tanh(y*1.5)*.5*v, 0)
def tap():
    n, t = T(.12); return pan((np.sin(2*np.pi*640*t)*np.exp(-t/.012)+np.sin(2*np.pi*190*t)*np.exp(-t/.02))*.4, .1)
def notify():
    y = np.zeros(int(1.4*SR))
    for i, m in enumerate((80, 83, 88)): add(y, chime(m, .9), int(i*.09*SR))
    return pan(y, .15)
def flutter(beats):                                       # wing beats, speeding up
    n, t = T(beats*SPB); x = t/t[-1]; ph = np.cumsum(9+16*x)/SR
    e = np.clip(np.sin(2*np.pi*ph), 0, 1)**2*np.sin(np.pi*np.clip(x, 0, 1)**.8)
    return np.stack([eq(nz(n, 21+c), mul(hp(500), lp(4200)))*e*(.8+.4*np.sin(2*np.pi*1.1*t+c*np.pi)) for c in range(2)])*.4
def shimmer():
    y = np.zeros((2, int(3.2*SR)))
    for i, m in enumerate((76, 80, 83, 87, 88, 92, 95, 100)): add(y, pan(chime(m, .6-.045*i), .7*np.sin(i*2.4)), int(i*.055*SR))
    return y
out = np.zeros((2, LEN)); paints = np.zeros((2, LEN))
for i, c in enumerate(TL['sfx']):
    y, g, at = c['type'], c.get('gain', 1), smp(c['at'])
    s = {'tick': tick, 'shutter': shutter, 'snap': snap, 'tap': tap, 'notify': notify, 'shimmer': shimmer}.get(y)
    s = s() if s else blip(c['n']) if y == 'blip' else whoosh(c['len'], i, 1 if i % 2 else -1) if y == 'whoosh' else flutter(c['len'])
    add(out, s, at, g)
for cap in TL['captures']:
    sc = chordtone(cap['at'])
    for i, b in enumerate(cap['paint']): add(paints, pan(chime(sc[i], .8+.05*i), -.4+.2*i), smp(b))
for i, b in enumerate(TL['stripSnaps']): add(out, snap(.6+.06*i), smp(b)); add(paints, pan(chime([73, 76, 80, 81, 83, 85, 87, 88][i], .7), -.6+.2*i), smp(b))
for c in TL['filmCuts']: add(out, tick(.35), smp(c['at']))
wet = reverb(eq(paints*.8+out*.18, hp(400)), 1.5, .015, 7500, 31)
y = out*.8+paints*.62+wet*.4+pingpong(paints.mean(0), .75, .3, 3)*.3
write(os.path.join(HERE, 'sfx.wav'), y*.7*np.clip((LEN-np.arange(LEN))/(.3*SR), 0, 1)); print('sfx.wav peak', round(float(np.abs(y).max()*.7), 2))
