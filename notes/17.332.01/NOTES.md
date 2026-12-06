# Drg. 17.332.01 — Housing, Water Pump BS-VI (Viscous Fan)

Source: `HOUSING (17.332.01).pdf` (vector PDF). Allena Auto Industries. Material A-25 IS:617 (LM-25 aluminium).
Working images are in `../../ref/`:
- `full.png`, `rot.png`, `rot_small.png`: the page, rotated upright;
- view crops;
- `face_mm.png`, `rear_mm.png`: vector re-plots in mm;
- `paths.json`: every stroke path.

## Extraction method
- The PDF is vector, so I read the geometry with PyMuPDF `get_drawings` (`tools/extract.py`).
- Colour code: k = outline, b = dimensions, m = hidden, r = centreline.
- Scale: **1.3868 pt/mm**, found by least-squares circle fits (`tools/circles.py`).
- Page → model transforms:
  - Rear view: centre (552.05, 918.93); X = (py − 918.93)/S, Y = (px − 552.05)/S.
  - Face view: centre (552.05, 188.99), mirrored: X = −(py − 188.99)/S.
- Outlines were chained from path IDs (`tools/profiles.py` → `src/profiles.json`):
  - flange: 18,136 mm²;
  - volute groove: 3,112 mm²;
  - casing = groove buffered by 4.5 ∪ circle R44, ∩ flange.

## Coordinates
- X right / Y up, as in the drawing's rear view.
- Z along the pump axis: Z 0 = gasket face, Z 105 = bearing-boss end.
- Volute angle α: 0 at −Y, increasing clockwise as seen from +Z.

## Hole pattern (±0.2), all verified to within 0.03 mm
| Hole | X | Y | Hole Ø | Boss Ø | Marked ✱ |
|---|---|---|---|---|---|
| H1 | −24 | 59 | 9 | 18 | yes |
| H2 | 45 | 45 | 9 | 18 | yes |
| H3 | 66 | 0 | 11 | 20 | no |
| H4 | 66 | −55 | 11 | 20 | no |
| H5 | 38 | −74 | 9 | 18 | yes |
| H6 | −40 | −40 | 9 | 18 | yes |
| H7 | −73 | 0 | 11 | 20 | no |

## Volute W/H table
Traced widths W at α = 60 … 270° in steps of 30°:

| α | 60 | 90 | 120 | 150 | 180 | 210 | 240 | 270 |
|---|---|---|---|---|---|---|---|---|
| W | 5.00 | 5.97 | 7.02 | 7.90 | 9.00 | 9.94 | 10.95 | 12.03 |

- These match the drawing table to ±0.03 mm.
- The groove runs from α 57.0 to 344.1. The polar samples [α, ri, ro] at 1° steps are in `src/profiles.json`.

## Key dimensions
**Bores and diameters**

| Feature | Value |
|---|---|
| Recess | Ø93 |
| Suction chamber | Ø80 |
| Impeller eye | Ø60 |
| Seal hub | Ø45 |
| Seal bore | Ø36.45 H8 |
| Weep annulus | Ø46 |
| Bearing bore | Ø58 |
| Bearing boss | Ø68 |

**Lengths and Z positions**

| Feature | Value |
|---|---|
| Overall length | 105 |
| Flange thickness | 7 |
| Bolt-boss height | 13 |
| Other lengths read from the sections | 61, 27, 50 |
| Weep drilling Ø6 | at Z 39 |
| Bleed hole Ø4 | at R49 |

**Pipes**
- **Inlet pipe:**
  - path: radial on 150° → R70 bend → 45° leg to the end at (−170, −22);
  - rise: climbs at 20° over 71 mm to Z 48;
  - section: Ø38 / bore Ø30 at the end, blending from 38 × 28 / 30 × 20 near the body.
- **Bypass pipe:** 22°30′ line, length 105, at Z 20, bore Ø14.

**Other:** drain boss Ø18/Ø16 at 53. Six ribs at 11°.

## Interpreted / assumed (not dimensioned)
- Recess depth 1.5; front wall Z 1.5–5.
- Rear shoulder Ø74, Z 36–47.
- Rib profile, vent-boss and web shapes; volute casing wall 4.5.
- Inlet duct section blend and hose-tab orientation.
- Not modelled: note 3 fillets R1.5, 1° draft, the R2.5 groove bottom, and the Ø18 spot faces.

## Model results (`npm run build-model`)
| Variant | Volume | Mass in LM-25 | Shells | Genus | Status |
|---|---|---|---|---|---|
| Machined | 361.8 cm³ | ≈ 970 g | 1 | 16 | NoError |
| Casting (1.5 stock, drilled holes solid) | 403.7 cm³ | ≈ 1,082 g | 1 | 6 | NoError |

## Open points
- The genus is higher than expected (~13 machined / ~3 casting). There may be small unintended tunnels; this has not been investigated yet.
- The part is not production-ready for casting until draft, fillets, cores, the parting line, gating and the allowances are added, and the interpreted features are confirmed.
