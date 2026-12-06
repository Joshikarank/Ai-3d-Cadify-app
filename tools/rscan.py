# Raster scan helper for drawings without vector data.
# usage: python tools/rscan.py img.png S cx cy  h|v  offset_mm  [from_mm to_mm]
#   S = px per mm; (cx,cy) = origin pixel; scans a horizontal (h) line at y=cy-offset*S
#   (offset +up) or vertical (v) line at x=cx+offset*S, prints black-ink runs in mm.
import sys
import numpy as np
from PIL import Image

img, S, cx, cy, d, off = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), sys.argv[5], float(sys.argv[6])
lo = float(sys.argv[7]) if len(sys.argv) > 7 else -200
hi = float(sys.argv[8]) if len(sys.argv) > 8 else 200
a = np.asarray(Image.open(img).convert('RGB')).astype(int)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
black = (r < 110) & (g < 110) & (b < 110)
red = (r > 170) & (g < 110) & (b < 110)
blue = (b > 150) & (r < 110) & (g < 110)
H, W = black.shape


def runs(mask, line):
    out, start = [], None
    for i, v in enumerate(line):
        if v and start is None:
            start = i
        if not v and start is not None:
            out.append((start, i - 1)); start = None
    return out


for name, m in (('K', black), ('R', red), ('B', blue)):
    if d == 'h':
        y = int(round(cy - off * S)); x0 = int(max(0, cx + lo * S)); x1 = int(min(W, cx + hi * S))
        line = m[y, x0:x1]
        rs = [((x0 + s - cx) / S, (x0 + e - cx) / S) for s, e in runs(m, line)]
    else:
        x = int(round(cx + off * S)); y0 = int(max(0, cy - hi * S)); y1 = int(min(H, cy - lo * S))
        line = m[y0:y1, x][::-1]  # bottom->top so mm increases upward
        base = y1 - 1
        rs = [((cy - (base - s)) / S, (cy - (base - e)) / S) for s, e in runs(m, line)]
    print(name, ' '.join(f'{(s + e) / 2:.1f}' for s, e in rs))
