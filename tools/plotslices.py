import json, sys, math
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.path import Path
from matplotlib.patches import PathPatch
d = json.load(open(sys.argv[1])); out = sys.argv[2]
n = len(d); cols = min(4, n); rows = math.ceil(n / cols)
fig, axs = plt.subplots(rows, cols, figsize=(5 * cols, 5 * rows), squeeze=False)
colors = {'B': '#8a9bb0', 'Q': '#d9a441', 'S': '#6c6', 'I': '#c66', 'W': '#a6f'}
for k, s in enumerate(d):
    ax = axs[k // cols][k % cols]
    for part in s['polys']:
        verts, codes = [], []
        for poly in part['polys']:
            if len(poly) < 3: continue
            verts += poly + [poly[0]]; codes += [Path.MOVETO] + [Path.LINETO] * (len(poly) - 1) + [Path.CLOSEPOLY]
        if verts:
            ax.add_patch(PathPatch(Path(verts, codes), facecolor=colors.get(part['key'], '#999'), edgecolor='k', lw=0.4, alpha=0.85))
    lab = {'z': 'Z = %g  (X→, Y↑)', 'x': 'X = %g  (horiz = −Z, Y↑)', 'y': 'Y = %g  (X→, vert = −Z)'}[s['ax']] % s['v']
    ax.set_title(lab); ax.set_aspect('equal'); ax.autoscale_view(); ax.grid(alpha=0.3)
for k in range(n, rows * cols): axs[k // cols][k % cols].axis('off')
plt.tight_layout(); plt.savefig(out, dpi=70)
