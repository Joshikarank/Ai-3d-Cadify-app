# CAD from drawings — Allena water pump parts

| Drawing | What | Viewer | Build |
|---|---|---|---|
| 17.332.01 | Housing, water pump BS-VI (viscous fan), from vector PDF | http://localhost:5173/housing.html | `npm run build-model` |
| 38.018.40 | Water pump assembly, Simpson, 5 parts, from raster JPG | http://localhost:5173/assy.html | `npm run build-assy` |
| 38.018.40 | Printed-sand moulds + pour simulation | http://localhost:5173/mold.html | `tools/mold/run_sim_all.sh` |

Home page http://localhost:5173/ lists all models; each viewer has a top menu to switch between them (list in `src/models.js`). `npm run dev` for development, `npm run build` writes the static site to `dist/` (deployable as-is, e.g. Vercel with the Vite preset). `npm run thumbs` refreshes the home-page pictures in `public/thumbs/` (dev server must be running).

Web assets are packed losslessly (`npm run pack` = `tools/pack_assets.mjs`): every `.stl` / `.bin` under `public/` becomes `*.pk` (indexed vertices, delta-coded and byte-shuffled columns, gzip). It is 34 MB raw and 4.8 MB packed. The packer decodes each file again with the viewer's decoder (`src/pack.js`) and checks it matches exactly before it removes the raw file. `build-model`, `build-assy` and `tools/mold/run_sim_all.sh` run it automatically. `vercel.json` sets the build command, output folder and cache headers.

All extracted measurements, notes and modelling decisions are recorded per drawing in [notes/](notes/README.md).

## 38.018.40 assembly
- `src/assy_model.js`: parametric model of all 5 BOM items. Every value is in `P` and tagged D (printed on the drawing) or M (measured from the image).
- `output/38.018.40/`: one STL per part plus `38.018.40_assembly.stl`. Units are mm; the origin is on the pump axis at the body rear face.
- The viewer adds:
  - BOM show/hide, isolate, ghosted body;
  - explode slider and shaft spin;
  - section cuts with cut faces coloured per part;
  - hover showing part, feature and drawing dimensions;
  - measuring, and STL/OBJ export per part or for the whole assembly.

---

# Water Pump Housing BS-VI (Viscous Fan) — drg. 17.332.01

3D solid model built from the vector data of the drawing PDF, plus an interactive three.js viewer.

## Run
```
npm install
npm run build-model   # regenerates the solid (Manifold CSG) -> public/model/*, output/*.stl
npm run build-assy    # 38.018.40 assembly -> public/assy/*, output/38.018.40/*.stl
npm run dev           # http://localhost:5173
```

## Files
- `src/model.js` – parametric model (all dimensions, feature-tagged)
- `src/profiles.json` – flange outline, volute groove and casing traced from the PDF vectors
- `tools/` – PDF extraction (`extract.py`, `profiles.py`), headless build (`build.mjs`)
- `output/housing_17.332.01_machined.stl` – finished part, mm, watertight
- `output/housing_17.332.01_casting.stl` – rough casting (1.5 mm stock, drilled holes solid), no shrinkage applied

Coordinates: origin on pump axis at the gasket face; X right / Y up as in the drawing's rear view; Z along the axis to the bearing-boss end (105).

## Taken directly from the drawing
Hole pattern (7 holes ±0.2), flange outline, volute W/H table (traced widths match the table to ±0.03 mm), inlet pipe centreline (radial 150° → R70 → 45° leg to (−170, −22), climbs 20° over 71 mm to Z 48), bypass pipe 22°30′ / 105 / Z 20, Ø93, Ø80, Ø60, Ø45, Ø36.45 H8, Ø46, Ø58, Ø68, 105, 61, 27, 50, 13, 7, drain boss Ø18/Ø16 at 53, Ø6 weep at Z 39, Ø4 at R49.

## Interpreted / assumed (check before releasing the pattern)
- Note 3 fillets R1.5 and 1° draft are **not** modelled; volute groove bottom is square (drawing R2.5).
- Recess Ø93 depth 1.5, front wall Z 1.5–5, rear shoulder Ø74 Z 36–47, rib profile, vent-boss and web shapes, volute casing wall (4.5 mm) are reconstructed from the sections, not dimensioned.
- Inlet duct cross-section blends from 38 × 28 (bore 30 × 20) near the body to round Ø38/Ø30; hose-tab orientation approximate.
- Pipe-end details per TS:16425 and tolerances per TS:12127 taken only as far as the drawing shows them.
- Ø18 spot faces ("if required") omitted.
