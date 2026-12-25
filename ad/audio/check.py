"""Pictures and numbers instead of ears: spectrogram, bands per bar, onset alignment. -> ad/audio/check.png"""
from dsp import *
from PIL import Image, ImageDraw
x = read(os.path.join(HERE, 'master.wav')); m = x.mean(0); W, Hp = 2048, 720
k = (len(m) - W) // Hp; F = np.abs(np.fft.rfft(m[np.arange(W)[None] + Hp * np.arange(k)[:, None]] * np.hanning(W), axis=1))
f = np.fft.rfftfreq(W, 1 / SR); rows = np.geomspace(30, 18000, 420); I = np.clip(np.searchsorted(f, rows), 1, len(f) - 1)
db = 20 * np.log10(F[:, I] + 1e-4); im = np.clip((db + 35) / 85, 0, 1).T[::-1] * 255
img = Image.fromarray(im.astype(np.uint8)).resize((1800, 420)).convert('RGB'); d = ImageDraw.Draw(img)
for b in range(14):
    X = b * 4 * SPB * SR / len(m) * 1800; d.line([(X, 0), (X, 420)], fill=(255, 80, 80)); d.text((X + 3, 3), str(b), fill='yellow')
for q in (100, 1000, 10000): Y = 420 - np.searchsorted(rows, q); d.text((2, Y), str(q), fill='cyan')
wv = Image.new('RGB', (1800, 160), 'white'); dw = ImageDraw.Draw(wv); s = np.abs(x).max(0)[:len(m) // 1800 * 1800].reshape(1800, -1).max(1)
for i, v in enumerate(s): dw.line([(i, 80 - v * 80), (i, 80 + v * 80)], fill=(40, 80, 200))
o = Image.new('RGB', (1800, 580)); o.paste(img, (0, 0)); o.paste(wv, (0, 420)); o.save(os.path.join(HERE, 'check.png'))
B = [(25, 60), (60, 150), (150, 400), (400, 1200), (1200, 4000), (4000, 9000), (9000, 18000)]
print('bar  ' + ' '.join(f'{a:>5}' for a, _ in B) + '   (dB rms per band)  L/R corr')
for b in range(13):
    a, e = smp(b * 4), smp(b * 4 + 4); S = np.abs(np.fft.rfft(m[a:e])) ** 2 / (e - a) ** 2 * 2; q = np.fft.rfftfreq(e - a, 1 / SR)
    print(f'{b:>3}  ' + ' '.join(f'{10*np.log10(S[(q>=l)&(q<h)].sum()+1e-12):5.0f}' for l, h in B) + f'   {np.corrcoef(x[0,a:e], x[1,a:e])[0,1]:.2f}')
hf = np.maximum(0, np.diff(np.log(F + .05), axis=0)).sum(1)
on = []
for b in list(range(16, 32)) + list(range(40, 47)):
    i = int((smp(b) - W / 2) / Hp); j = max(0, i - 6); on.append((np.argmax(hf[j:i + 7]) + j - i) * Hp / SR * 1000)
print('onset minus beat, ms:', np.round(on).astype(int).tolist())
