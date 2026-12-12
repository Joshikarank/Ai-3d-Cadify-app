# Drg. 38.018.40 — Water Pump Assy (with cosmetic port), Simpson

Source: `source.jpg` (raster scan 2480×3509, sheet rotated 90°). `rot.png` is the upright version (3509×2480), `rot_half.png` is half size.
Allena Auto Industries (P) Ltd, Mohali. Ref. drg. S4099369. Group sub-assy. Drawn by HARJOT, 14-01-21. Scale **N.T.S.**, first-angle projection.

## Title block / revisions
- Rev 1 (10-02-20): seal working length 10 ±0.2, was 12.21/12.06.
- Rev 2 (22-04-26): pulley wall thickness at V-groove location increased.
- General notes: hole centres and PCDs ±0.2 mm; machined angles ±½°; all dimensions in mm.

## BOM (balloon 1)
| # | Part | Qty | Ref. drg | Drg. no. |
|---|---|---|---|---|
| 1 | Body – water pump | 1 | 08SG3024 | 38.014.01B |
| 2 | Pulley – water pump | 1 | S4006709 | 38.202.01 |
| 3 | Shaft bearing – W.P. | 1 | 32346 | 38.002.02 |
| 4 | Impeller – water pump | 1 | 37447194(N) | 38.002.01(N) |
| 5 | Seal – W.P. (KACO) | 1 | DE006975 | 38.017.27 |

## Numbered notes
2. Test seal effectiveness to S.T.D. 95.
3. Check water flow to E.D.R. 55.
4. Check water flow on rig as below (not to be less than −5 %).

   Free flow (both valves open):

   | RPM | LPM |
   |---|---|
   | 1000 | 37 |
   | 1500 | 67 |
   | 2000 | 90 |
   | 2500 | 120 |
   | 3000 | 147 |

   Differential pressure 375 mmHg, set at pump rpm 3290:

   | RPM | LPM |
   |---|---|
   | 1460 | 57 |
   | 1750 | 73 |
   | 2200 | 92 |
   | 3290 | 144 |
5. Pulley pressed on to S.T.D. 241.
6. Seal working length 10.2 ±0.2 (for KACO seal).
7. Packing and preservation as per S.T.D. 40.
8. Manufacturer identification mark here: point E on the body, at the bypass-pipe base, about Z 46, Y 57 (right-hand view).
9. Alphabet code for month, year and last 4 digits of the serial number, on the pad where indicated (body −X side, about Z 0–25, Y 20).

## Dimensions given on the drawing
| Dim | Meaning (my reading) |
|---|---|
| 109.5 | Body rear (mounting) face → pulley hub front face |
| 65.88 ±0.2 | Body rear face → pulley V-groove centre (belt line) |
| Ø40.97 / Ø40.92 | Pulley front pilot collar (fan pilot), length **4.8** |
| 4-holes drill Ø6.8 × 24 deep, tap M8×1.25 × 19 deep, PCD 63.5 ±0.2 | Pulley front face, holes at 0/90/180/270° (on X and Y axes) |
| 88.9 | Pump axis → top end of the bypass pipe (vertical, +Y) |
| 7.9 | Bypass-pipe axis offset from pump axis (to +X) |
| Ø28.6 ±1 / Ø30.2 ±1 | Bypass pipe OD / end bead OD |
| 58.7 | Pump axis → outlet-pipe axis (+Y); outlet points +X |
| Ø36 ±1 / Ø37 ±1 | Outlet pipe OD / end bead OD |
| 74.6 | Pump axis → inlet-pipe axis (−Y); inlet points +X |
| Ø38.1 ±1 / Ø41.3 ±1 | Inlet pipe OD / end bead OD |
| 25.4 (×2) | Body rear face → outlet- and inlet-pipe axes (Z) |

## Coordinate system used for the model
- Origin on the pump axis at the body rear (mounting/gasket) face.
- Z runs along the axis toward the pulley.
- The front view (centre of sheet) looks from the pulley side (+Z): X right, Y up.
- Right-hand view = seen from −X (Z increases to the right). Left-hand view = seen from +X (Z increases to the left).

## Raster scale calibration
Raster scale at full resolution is 3.77 px/mm (rot.png). The checks below are in mm as measured on the raster.

**Front view** (centre pixel 1287, 958):

| Feature | Drawing | Measured |
|---|---|---|
| PCD | 63.5 | 63.4 |
| Bypass top | 88.9 | 89.4 |
| Outlet axis | 58.7 | 59.2 |
| Inlet axis | 74.6 | 74.3 |

**Right-hand view** (Z=0 at pixel x 1840, axis y 958):

| Feature | Drawing | Measured |
|---|---|---|
| Hub face | 109.5 | 110.1 |
| Groove centre | 65.88 | 66.05 |

This view is ≈0.5 % large; it is the most reliable view for Z.

**Left-hand view:** ~3 % off in Z, and the pulley is shifted. Not used for Z.

**Exploded view** (axis y 2037): same nominal scale, but schematic. For example, the bypass top is drawn at Y 78 instead of 88.9, and it is asymmetric. Use it only for the internal topology and wall-thickness ideas.

## Measured (not dimensioned) — orthographic views
### Pulley (right-hand view radii, assembly Z)
| Item | Z | Radius / size |
|---|---|---|
| Rear flange | 55.8 → 59.3 | OD r 52.4 (Ø104.7) |
| V-groove walls | 59.3 → 64.2 and 67.9 → 72.8 | ≈ 36–38° included |
| Groove bottom | 64.2 → 67.9 | r 37.5 (flat 3.7 wide) |
| Groove centre | 66.05 | — |
| Front flange | 72.8 → 76.4 | r 52.4 |
| Step | 76.4 → 78.0 | r 44.6 |
| Hub cylinder | 78.0 → 109.5 | r 43.5 → 42.7 (draft) |
| Pilot collar | 109.5 → 114.3 | Ø40.95 (4.8 long) |
| Small neck | 114.3 → 115.8 | — |
| Nose | 115.8 → 126.8 | Ø32 |
| Nose chamfer | 126.8 → 130 | r 16 → 13.9 |
| Bore (front view circle) | through nose | Ø16.8 |

Other front-view circles: r 12.6, 15.8, 17.4, 20.6, 28.1, 35.5, 43.1, 45.0, 52.1.

**Interior, from the exploded section (mapped to assembly Z):**
- Cup cavity open to the rear: r 31 for Z 59 → 79, stepping to r 26 for Z 84 → 101.5, R3 fillets.
- Web/floor Z 101.5 → 109.5. Bore through.
- Tapped holes run from the front face back to about Z 85.5; the drill point reaches Z 81.

### Body
| Feature | Location | Size |
|---|---|---|
| Rear face | Z 0 | — |
| Main block incl. 4 mounting lugs | Z 0 → 31.8 | Y ±35.5 (right-hand view) |
| Lug boss length | Z 0 → 32 (left-hand view) | — |
| Mounting holes (front view, ±0.3) | (−53, 26), (−53, −25.5), (47.5, 26), (47.5, −25.5) | hole ≈ Ø8.5 (likely Ø8.5 clearance for M8); lug boss r ≈ 9 |
| Block outline, front view | X −62 → 57 | Y −35.5 → +37 |
| Volute casing | visible outside pulley at top-left | r ≈ 53–55 |
| Bypass pipe | axis X 7.9, Z ≈ 31.9 (tangents Z 17.6 / 46.2), vertical | top Y 88.9; bead about 3 mm at the top; tapers wider at the base (Y 60: X −8.1 … 23.7) |
| Outlet pipe | straight X 55 → 82.5 | OD 36, bead 37 at the end, bore ≈ 28 |
| Outlet base | transition from (23, 70)–(55, 77) top to (52, 40) bottom | — |
| Inlet elbow | centreline in the plane Z = 25.4: down from the body at X≈0 to Y −49.6, 90° bend R≈25, then +X to the end at X ≈ 57 | OD 38.1, bead 41.3, bore ≈ 31 |
| Bearing boss | Z 31.8 → 88.5 (exploded) | r 22 (seen at Z 45–55, right-hand view) → r ≈ 19 at the front; bore ≈ Ø26 (= bearing OD) |
| Seal bore (exploded) | Z 27 → 38.5 | Ø≈32 |
| Eye opening in the wall (exploded) | wall Z 17–20 | Ø≈40 |
| Pump cavity / impeller chamber | Z 0 → 17, open to the rear | volute scroll at the top (exploded Y 35–53) |
| Small face | Z 36.3 for \|Y\| < 15, tabs at \|Y\| 15–23 from Z 31.8 to 36.3 (right-hand view) | — |

### Shaft bearing 32346 (exploded)
| Item | Value |
|---|---|
| Shaft | ≈Ø15–16.8, length ≈107.5 |
| Bearing outer | Ø≈26, length 50, two ball rows about 6 mm from each end, small shoulders at the ends |
| Assembly position | outer race flush with the boss front (Z 88.5) → Z 38.5–88.5; shaft Z ≈ 3.5 → 111 |

### Impeller (exploded)
| Item | Value |
|---|---|
| OD | Ø≈61 |
| Length | ≈14.5 |
| Back plate | ≈3 thick, on the engine side |
| Vanes | face +Z (toward the eye opening) |
| Hub | r 7.5 → 12.5; bore ≈ Ø15 (press fit on the shaft) |
| Assembly position | hub front Z = 27 − 10.2 = 16.8 → impeller Z 2.3 → 16.8 |

### Seal KACO (exploded)
- Cartridge OD ≈ Ø33 at the flange, stepped toward the impeller (Ø≈24–28), length ≈19.
- Seats in the body seal bore at Z 27 (flange). Working face on the impeller hub at Z 16.8 → **working length 10.2 per note 6**.

## Flow path (interpretation)
Inlet elbow (bottom, +X) → inlet chamber in front of the impeller wall (Z 20–27) → Ø40 eye opening → impeller → volute (Z 0–17) → outlet pipe (top right, +X). The bypass pipe (top, +Y) also enters the inlet chamber.

## Modelling decisions (as built in `src/assy_model.js`)
All numbers live in the `P` object at the top of the file, tagged D (drawing) or M (measured).

**Body**
- Flange block X −62…56.5 × Y −34.5…35, Z 0–20.
- 4 lugs Ø18 × 32 with Ø8.5 holes.
- Casing Ø108, Z 0–24.
- Chamber housing Ø68 to Z 31.8; hub ring Ø46 to Z 36.3.
- Bearing boss Ø44 → Ø38 to Z 88.5.

**Body cavities**
| Cavity | Size / position |
|---|---|
| Impeller chamber + volute scroll | Spiral r 33 → 46 clockwise from tongue at 60° (convex hull), Z 0–17, open at the rear |
| Discharge throat | To the outlet bore |
| Inlet chamber | Ø60, Z 20–29 |
| Eye | Ø40, Z 17–20 |
| Seal bore | Ø32, Z 27–38.5 |
| Bearing bore | Ø26, Z 38.5–88.5 |
| Inlet bore | Ø31, with a throat into the chamber |
| Bypass bore | Ø22.6, into the chamber |
| Outlet bore | Ø28, from X 28 |

**Pulley**
- Revolved profile: rear flange, 38° V, groove-bottom Ø75, front flange, step Ø89.2, hub Ø87 → Ø85.4 to Z 109.5.
- Cup cavity Ø62 / Ø52 with a floor at Z 101.5.
- Separate features: pilot Ø40.945 × 4.8, nose Ø32 to Z 130.
- 4 × Ø6.8 × 24 + 118° drill point, 0.6 chamfer, PCD 63.5 at 0/90/180/270°.
- Shaft bore Ø16.

**Shaft-bearing**
- Shaft Ø16, Z 3.5–111.
- Outer race Ø26, Z 38.5–88.5.

**Impeller**
- Back plate Ø61 × 3 (Z 2.3–5.3); hub Ø25 to Z 16.8; bore Ø16.
- 6 backward-curved vanes, 3 thick, 0.2 tip clearance to the wall at Z 17.

**Seal**
- Case Ø32, Z 27–38.2; flange Ø35.
- Rotating face Ø24 at Z 16.8 → working length 10.2.

## Build check (`npm run build-assy`)
| Part | Shells | Genus | Volume (cm³) |
|---|---|---|---|
| Body | 1 | 8 | 280.3 |
| Pulley | 1 | 1 | 221.7 |
| Shaft-bearing | 1 | 0 | 37.9 |
| Impeller | 1 | 1 | 15.1 |
| Seal | 1 | 1 | 10.0 |

- Every part: status NoError.
- Body genus 8 is the expected value: 4 bolt holes + (5 openings − 1) into one passage system. No stray breakthroughs.
- Overlaps between parts are 0, except the press fits: B∩W 2 mm³ and B∩S 1.2 mm³ (tessellation only).
- Two problems were found by slicing and have been fixed:
  - the volute polygon and the vane polygons were wound clockwise, so they collapsed to empty;
  - the outlet bore broke through the top of the outlet base.

Slice plots: `crops/model_slices.png` and `crops/model_sections_assy.png`. Viewer screenshots: `shots/`.

## Open points / not modelled
- The detail drawings 38.014.01B, 38.202.01, 38.002.02, 38.002.01(N) and 38.017.27 are not available. Every undimensioned internal size is taken from the image and must be confirmed against those drawings.
- Not modelled: casting fillets, draft, thread geometry (tapped holes shown at the Ø6.8 drill size), bearing internals (balls), seal internals, and the stamping pad (note 9).
- The volute scroll shape is interpreted: only its approximate extent is visible.
