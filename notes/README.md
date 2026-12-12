# Notes — one folder per input drawing

Each folder records the following, so that later work never has to re-read the source:
- everything read from that drawing: dimensions, notes, BOM, tables;
- what was measured from the views versus what is printed on the drawing;
- the coordinate system and the modelling decisions;
- the validation results.

| Folder | Drawing | Source | Model | Viewer |
|---|---|---|---|---|
| [17.332.01](17.332.01/NOTES.md) | Housing, water pump BS-VI (viscous fan) | vector PDF | `src/model.js` | http://localhost:5173/housing.html |
| [38.018.40](38.018.40/NOTES.md) | Water pump assy (with cosmetic port), Simpson | raster JPG | `src/assy_model.js` | http://localhost:5173/assy.html |
| [38.018.40-mold](38.018.40-mold/NOTES.md) | Printed-sand moulds for body + impeller of 38.018.40 | (from the assy model) | `tools/mold/` (CadQuery) | STEP/STL in `output/38.018.40/mold/` |

## Raster workflow (drawings with no vector data)
1. Rotate the sheet upright and save `rot.png`.
2. Calibrate px/mm from at least 3 printed dimensions per view.
3. Measure with the helpers:
   - `tools/rgrid.py`: gridded mm crop of a view;
   - `tools/rscan.py`: ink runs along a line, in mm.
4. Record every measured value in NOTES.md, tagged D (printed on the drawing) or M (measured).
5. Build with Manifold. Check shells, genus and part overlaps, and slice the solid (`tools/slices.mjs` + `tools/plotslices.py`).
