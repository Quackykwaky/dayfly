"""Music + sfx -> ad/audio/master.wav at about -14 LUFS, true peak <= -1 dB. Run after music.py and sfx.py."""
import re, subprocess, sys
from dsp import *
FF = os.path.join(HERE, '..', '..', 'node_modules', 'ffmpeg-static', 'ffmpeg.exe'); OUT = os.path.join(HERE, 'master.wav')
def measure(p):
    r = subprocess.run([FF, '-hide_banner', '-i', p, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    S = r[r.rfind('Summary'):]; g = lambda k: float(re.search(k + r':\s+(-?[\d.]+)', S).group(1))
    return g('I'), g('Peak'), g('LRA'), [(float(a), float(b)) for a, b in re.findall(r't:\s*([\d.]+).*?S:\s*(-?[\d.]+)', r)]
m = read(os.path.join(HERE, 'music.wav')); s = read(os.path.join(HERE, 'sfx.wav'))
duck = 1 - .28 * np.clip(envfollow(s, .004, .11) / .22, 0, 1)                   # sfx dip the music slightly
x = m * duck + s * .72
x = eq(x, mul(hp(28), bell(300, -1.2, 1.6), shelf(9000, 1.5)))
x = compress(x, .36, 1.6, .025, .2, 1.05)
g = 1.
for _ in range(4):
    y = limiter(np.tanh(x * g * .45) / .45, .8); write(OUT, y); I, P, LRA, S = measure(OUT)
    print(f'I {I} LUFS  TP {P} dBTP  LRA {LRA}')
    if abs(I + 14) < .15: break
    g *= 10 ** ((-14 - I) / 20)
if __name__ == '__main__': print('short-term by second:', [b for a, b in S[9::10]])
