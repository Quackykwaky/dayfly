"""Contact sheet: python ad/sheet.py out.jpg columns width files..."""
import sys
from PIL import Image, ImageDraw
o, c, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); F = sys.argv[4:]; h = w * 9 // 16
s = Image.new('RGB', (c * (w + 4), -(-len(F) // c) * (h + 4)), '#888'); d = ImageDraw.Draw(s)
for i, f in enumerate(F):
    x, y = i % c * (w + 4), i // c * (h + 4); s.paste(Image.open(f).convert('RGB').resize((w, h), Image.LANCZOS), (x, y)); n = int(f.replace('\\', '/').split('/')[-1][:4]); d.text((x + 4, y + 2), f'{n} b{n/16:.2f}', fill='red')
s.save(o, quality=90)
