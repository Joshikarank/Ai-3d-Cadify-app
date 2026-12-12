# Crop a raster drawing and overlay a mm grid relative to an origin.
# usage: python tools/rgrid.py img S ox oy  x0mm x1mm y0mm y1mm  out.png [zoom] [flipx]
#   ox,oy = origin pixel; mm x to the right (or left if flipx), mm y upward.
import sys
from PIL import Image, ImageDraw, ImageFont

img, S, ox, oy = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4])
x0, x1, y0, y1 = map(float, sys.argv[5:9])
out = sys.argv[9]
zoom = float(sys.argv[10]) if len(sys.argv) > 10 else 2.0
fx = -1 if len(sys.argv) > 11 and sys.argv[11] == 'flipx' else 1
im = Image.open(img).convert('RGB')
px = lambda xm: ox + fx * xm * S
py = lambda ym: oy - ym * S
L, R = sorted((px(x0), px(x1)))
T, B = py(y1), py(y0)
c = im.crop((int(L), int(T), int(R), int(B)))
c = c.resize((int(c.width * zoom), int(c.height * zoom)), Image.LANCZOS)
d = ImageDraw.Draw(c, 'RGBA')
try:
    f = ImageFont.truetype('arial.ttf', 13)
except Exception:
    f = ImageFont.load_default()
to = lambda X, Y: ((X - L) * zoom, (Y - T) * zoom)
import math
for xm in range(int(math.floor(min(x0, x1))), int(math.ceil(max(x0, x1))) + 1):
    if xm % 5: continue
    X, _ = to(px(xm), 0)
    col = (0, 160, 0, 150) if xm % 10 == 0 else (0, 200, 0, 60)
    d.line([(X, 0), (X, c.height)], fill=col, width=1)
    if xm % 10 == 0: d.text((X + 2, 2), str(xm), fill=(0, 120, 0, 255), font=f)
for ym in range(int(math.floor(y0)), int(math.ceil(y1)) + 1):
    if ym % 5: continue
    _, Y = to(0, py(ym))
    col = (200, 0, 200, 150) if ym % 10 == 0 else (200, 0, 200, 50)
    d.line([(0, Y), (c.width, Y)], fill=col, width=1)
    if ym % 10 == 0: d.text((2, Y + 1), str(ym), fill=(150, 0, 150, 255), font=f)
c.save(out)
print(c.size)
