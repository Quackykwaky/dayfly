"""Averages the sub-frame samples (NNNN_k.sub) in a folder into NNNN.jpg: real motion blur."""
import glob, os, sys, re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
d = sys.argv[1]; G = defaultdict(list)
for f in glob.glob(d + '/*.sub'): G[re.match(r'(\d+)_', os.path.basename(f))[1]].append(f)
def one(k):
    a = np.zeros(np.asarray(Image.open(G[k][0])).shape, np.uint16)
    for f in G[k]: a += np.asarray(Image.open(f).convert('RGB'))
    Image.fromarray(((a + len(G[k]) // 2) // len(G[k])).astype(np.uint8)).save(f'{d}/{k}.jpg', quality=97, subsampling=0)
    for f in G[k]: os.remove(f)
with ThreadPoolExecutor(3) as e: list(e.map(one, G))
