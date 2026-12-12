# 38.018.40 — Printed-sand moulds for the cast parts (body, impeller)

Source assembly: [../38.018.40/NOTES.md](../38.018.40/NOTES.md). Every dimension of the parts comes from there; nothing new is read from the drawing here.
- Run log and all computed numbers: `output/38.018.40/mold/report.json`.
- Code: `tools/mold/`. Python 3.12 venv `.venv-cq` with CadQuery 2.8 / OpenCascade.

## 1. Scope
| BOM item | Cast? | Mould made |
|---|---|---|
| 1 Body (08SG3024 / 38.014.01B) | yes | cope + drag + cores C1, C2 + gating with filter + risers + vents |
| 4 Impeller (37447194(N) / 38.002.01(N)) | yes | cope + drag (no cores) + hot riser + vents |
| 2 Pulley | no: machined or pressed steel on this kind of pump; not stated | — |
| 3 Shaft-bearing 32346, 5 KACO seal | bought-out | — |

Process: **3D-printed sand mould** (binder jetting, furan / phenolic sand).
- Consequences used throughout:
  - no pattern is drawn out, so **no draft** is needed and undercuts are allowed;
  - cores and mould are printed to the CAD, so core prints can be tight (0.2 mm).
- Sand printers take STL as well as STEP, so both are exported for every printed piece.

## 2. Material (ASSUMED: not on the assembly drawing)
Grey cast iron **EN-GJL-200 / IS 210 FG 200**. It is the usual material for tractor water-pump bodies and impellers. The ref "08SG3024" could hint at SG iron; if so, re-run with `shrink`/`beta` changed in `MAT`.

| Property | Value used |
|---|---|
| Solid density | 7.15 g/cm³ |
| Liquid density | 6.95 g/cm³ |
| Patternmaker's contraction | **1.0 %**, isotropic. All cast geometry is scaled ×1.010 about the part origin. |
| Volumetric feed demand β (riser volume check) | 3 % (conservative for grey iron) |
| Pouring temperature | 1400–1440 °C (thin vanes, see §8) |

## 3. Casting allowances (`CAST` in `cq_parts.py`)
| Feature | Allowance | Why |
|---|---|---|
| Body rear / gasket face Z 0 | +2.0 mm (cast face at Z −2) | machined sealing face |
| Bearing-boss front face Z 88.5 | +2.0 mm (cast to Z 90.5) | machined; bearing flush face |
| Bearing bore Ø26 | cast Ø23 (1.5 / side) | press fit, must be bored |
| Seal bore Ø32 | cast Ø29 (1.5 / side) | press fit |
| Seal seat face Z 27 | +1.5 (cast at Z 25.5) | sets the **10.2 ±0.2 working length** (note 6) |
| Mounting holes Ø8.5 ×4 | cast **solid** | drilled |
| Impeller back face, hub front face (seal counter-face) | +1.5 each | machined / lapped |
| Impeller vane tips | +1.0 | 0.2 running clearance to the wall: they must be faced |
| Impeller bore Ø16 | cast **solid** | drilled + reamed |
| Pipe ODs, hose beads, volute, internal passages | as-cast | not machined |

- Stock values sit in the ISO 8062-3 RMA range for a grey-iron sand casting of this size (largest dimension about 150 mm).
- Check: **finished part − casting = 0.000 mm³** for both parts, so the finished part lies entirely inside the casting and there is stock everywhere it is needed.

**Casting fillets**
- **Body:** 8 exact toroidal R2 rings at the axisymmetric junctions: hub ring / housing, housing / casing, casing / flange, 4 lugs / flange. The boss / hub-ring step is only 1 mm, so it gets R1.
  - Fuse check: valid, one solid, volume +365 mm³.
  - Pipe and outlet-base junctions are **left sharp**. OpenCascade's fillet crashes (segfault) or produces invalid solids on them. Open item.
- **Impeller:** R1 then R0.5 on concave edges, chain by chain. 18 of 42 edge chains are filleted; vane-root segments that OpenCascade refused stay sharp.

## 4. Coordinates
- **Part coordinates:** as in the assembly notes. Origin on the pump axis at the body rear face; Z toward the pulley; X right, Y up seen from the pulley.
- **Mould coordinates** (all mould STEP/STL files): X′ = 1.01·X, Y′ = −1.01·Y, Z′ = 1.01·(Z_p − Z).
  - Z′ is up when pouring. The parting plane is Z′ = 0.
  - This is a 180° rotation about X, so it stays right-handed.
  - Body: Z_p = 25.4, the printed pipe-axis height. The **gasket face is up**.
  - Impeller: Z_p = 0.8, the cast back face. The **vanes are down**.

## 5. Orientation, parting line, cores

### Body
- **Parting plane** sits on the pipe axis (part Z = 25.4, mould Z′ = 0, built at Z′ = +0.05 to avoid splitting along a cylinder seam).
  - Both hose pipes (inlet, outlet, bypass) lie on this plane, so each pipe is half in the cope and half in the drag. Their cores lie flat on the joint and are easy to place.
  - The flange, lugs and gasket face (machined, +2 stock) go **up** in the cope. Dirty metal, slag and gas rise to the machined face and are removed with the stock. The bearing boss (also machined) points **down** in the drag, where the metal is densest.
- **Cores** come from a Boolean: (casting with cored passages left solid) − (casting). The geometry is therefore exact, with no hand-modelled cores.

| Core | Forms | Void cm³ | Core cm³ | Prints |
|---|---|---|---|---|
| C1 | inlet chamber + eye + seal bore + bearing bore + inlet bore + bypass bore | 142.6 | 189.4 | bearing-bore print 25 mm (drag), inlet print 30 mm, bypass print 25 mm, eye pin 5 mm |
| C2 | outlet bore | 33.2 | 50.8 | outlet print 30 mm |

- **Socket clearance** is 0.2 mm radial. Liquid iron cannot enter: the capillary pressure 2γ/w ≈ 12 kPa is larger than the metallostatic head of about 6.8 kPa.
- Core faces meet the cavity line-to-line.
- **Core vents:** Ø6, 30 mm deep inside each print, continued through the sand to the outside of the mould.
- The bearing print is in the drag; the inlet, bypass and outlet prints lie on the parting plane. Only the short eye pin (5 mm) goes up into a cope socket, which steadies C1 against buoyancy. No core hangs from the cope.

### Impeller
- The cast back face (+1.5 stock) lies **flat on the parting plane** and the vanes point down. The whole casting is in the drag, with no core.
- The flat back plate fills first and stays hot, which feeds the thin vanes below it.

## 6. Gating (all numbers from `report.json`)

**Formulas**
- Pour time (grey iron, Dietert): t = K·(1.41 + T/14.59)·√W, with K = 1, T = mean wall (median ray thickness) and W = poured mass in kg.
- Choke area (Bernoulli): A_c = W / (ρ_l · t · c · √(2·g·H_eff)), with c = 0.8.
- Effective head at the parting-line choke: H_eff = H − P²/(2C).
  - H = sprue height above the choke;
  - P = casting height above the parting plane;
  - C = total casting height.
- The poured mass W includes the risers and gating and is solved iteratively with the sprue height.
- Non-pressurised system, 1 : 2 : g (choke = sprue base).
- The sprue is tapered by continuity: A_top = A_c·√((h_cup + L)/h_cup), which prevents aspiration.
- Sprue well: Ø 2·d_c, depth about 2.5 × runner height.
- Minimum choke Ø10, because printed sand must be blown out of the channels.

| | Body | Impeller |
|---|---|---|
| Casting mass (finished, cast) | 2.00 / 2.20 kg | 0.108 / 0.168 kg |
| Poured W (incl. risers + gating) | 4.10 kg | 0.40 kg |
| T mean wall | 7.65 mm | 4.5 mm |
| Pour time t | **3.9 s** | **1.1 s** |
| Sprue height / H_eff | 78.7 / 74.6 mm | — / 68.8 mm |
| Choke A_c | **155.7 mm² (Ø14.1)** | calc 57 → **Ø10 min (78.5 mm²)** |
| v at choke | 0.97 m/s | 0.93 m/s |
| Sprue | top Ø17.9, 48.7 long; cup Ø60 | top Ø12.2, 30 long; cup Ø60 |
| Well | Ø28.2 × 37.4 | Ø20 × 19.3 |
| Runner | 12.5 × 25 (311 mm², drag, below the parting plane) | 8 × 14.3 (cope, floor Z′ 6) |
| Ingates | 2 × 17.3 × 5 (173 mm², ratio 1 : 2 : 1.11) | through the riser (hot riser) |
| v ingate | **0.87 m/s** (< 1.0 m/s limit) | — |
| Filter | ceramic foam SiC 10 ppi, 50 × 50 × 22, in the runner (face area 2500 mm² = 16 × A_c) | none (choke Ø10 is already the limit) |

**Body layout** (mould X′):
- sprue −171.6 → filter chamber −123.1 → cross runner −86.9;
- two ingates on the cope side (Z′ 0..5, just under the flange, which starts at Z′ 5.45) into the two **−X mounting lugs**.
- The lugs are thick, machined later and far from the thin pipes: the metal enters there quietly and the flange spreads it.

## 7. Feeding (risers)

**Method**
- Hot spots: voxel distance transform at 0.5 mm.
- Modulus at each hot spot: windowed 2-D section A / P_cool on 3 planes, taking the **minimum** (the plane that freezes fastest governs).
- Riser sizing:
  - cylinder H = 1.5 D, so M_r = 0.2143 D;
  - M_r = 1.2·M_c;
  - volume check V_r ≥ β·V_c / (η − β), with β 3 % and η 14 %.
- Cope sand above a blind riser gets a **Ø5 atmospheric vent** (Williams core).

| Body hot spot (part X, Y, Z) | M_c | Riser D × H | Type |
|---|---|---|---|
| flange corner (42.75, 22, 11.25) | 5.97 | 34 × 51 | open |
| flange corner (43.75, −21.5, 10.75) | 5.17 | 29 × 44 | blind + vent |
| flange corner (−48.75, −22, 10.25) | 5.37 | 31 × 46 | blind + vent |
| flange corner (−49.75, 23, 10.25) | 5.27 | 30 × 45 | blind + vent |
| (20.75, −40.5, 6.25) | 4.66 | fed by the neighbouring riser (< 0.85·M_max) | — |
| hub / boss junction (−0.25, −23, 36.75) | 3.23 | **isolated, deep in the drag: cannot be fed from the top** | see §10 |

- Body: V_risers 141.9 cm³ against 86.5 cm³ required ✓.
- Impeller:
  - one hot spot at the hub, M_c 2.69;
  - riser **D26 × 39, blind + Ø5 vent**, on the hub;
  - the runner enters the riser (hot riser), so the hottest metal ends in the riser;
  - V 20.7 against 6.6 cm³ required ✓.
- Grey iron expands during graphite precipitation. This makes the riser sizes conservative: the foundry may shrink them after the first trial.

## 8. Vents, keys, cope lift
- **Mould vents:** Ø6 at the outlet and inlet hose-bead crests (the highest points that are not risers), through to the cope top.
  - Body: lug vents were dropped because risers sit there.
  - Impeller: 3 × Ø5 at r 26 (the vane tips at 90°, 210° and 330°).
- **Locating keys:** 4 cones (r10 → r7, h10) on the drag; sockets in the cope with 0.3 mm clearance.
- **Cope lift, body:**
  - F = ρg(A_proj·H − V_above) = 81.0 N, plus core buoyancy 9.6 N.
  - Cope weight is 114.2 N, so the net hold-down margin is only 23.6 N.
  - **Recommended: clamp or weight about 22 N (≈ 2.5 kg) or more.**
  - Impeller: the casting lies entirely in the drag, so the lift is negligible.

## 9. Checks (all pass)
| Check | Body | Impeller |
|---|---|---|
| Finished part vs Manifold model (symmetric difference) | 0.224 % | 0.566 % |
| Casting valid / 1 solid | ✓ 307.989 cm³ | ✓ 23.471 cm³ |
| Finished − casting (stock everywhere) | 0.000 mm³ | 0.000 mm³ |
| Cope / drag / cores (/ chill): 1 valid solid each | ✓ / ✓ / ✓ ✓ / ✓ | ✓ / ✓ |
| Pairwise interferences (incl. with metal) | all 0.000 | all 0.000 |
| Volume balance: block − pieces − metal = expected gaps | 12.271 vs 12.309 cm³ (key clearances 0.948 + print clearances / vents 11.36) | 0.943 vs 0.948 cm³ |
| Mould block (mm) | 375.7 × 271.7 × 199.7 | 178.8 × 121.6 × 122.9 |
| Face types in STEP | PLANE / CYLINDER / CONE / TORUS (true surfaces) | + BSPLINE vanes |
| Wall thickness (ray, 20k samples) | median 7.65, p1 2.8, p5 3.0 | median 4.5, p5 2.05 |

Section plots: [img/body_mould_sections.png](img/body_mould_sections.png), [img/impeller_mould_sections.png](img/impeller_mould_sections.png).

## 10. Open points / risks (read before pouring)
1. **Impeller vanes about 2.0–2.8 mm thick.** The pour simulation fills them with metal at ≥ 1363 °C (SIMULATION.md), so there is no misrun at 1400 °C / 1.1 s. Do not pour colder.
   - Pour hot (1400–1440 °C) and fast (1.1 s).
   - Confirm the vane thickness on the detail drawing 38.002.01(N); the assembly drawing does not give it.
   - The p1 values below 1 mm come from rays grazing the swept vane tips (artifacts).
2. **Body walls about 3 mm** at the eye wall, the inlet-chamber housing and the bypass pipe. Castable in grey iron, but close to the minimum. Confirm on drg 38.014.01B.
3. **Hub / bearing-boss hot spot: fixed with a chill.** The in-house pour simulation ([SIMULATION.md](SIMULATION.md)) confirmed an isolated liquid pocket here (27.6 cm³ cut off from all risers). A conformal chill insert, `body_chill_hub` (201 cm³, ≈ 1.45 kg grey iron or steel), now sits in the drag around the whole boss and under the hub ring, and the pocket is gone.
   - Small residual pockets remain where the bypass and inlet passages meet the hub, plus one at the inlet hose bead. Worst-case void is ≤ Ø6.5 mm equivalent with no graphite credit.
   - Check these on the first article (X-ray / CT or sectioning).
4. **Sharp junctions:** pipe-to-body and outlet-base junctions on the body, and some impeller vane roots. Hand-blend in the print STL or accept them. Sharp corners give a small hot-tear and stress-raiser risk.
5. **Material assumed** EN-GJL-200. For SG iron, change `MAT` (shrink about 0.5–0.8 %, β about 5 %, larger risers) and re-run.
6. **Internal passages are interpreted:** the volute and inlet chamber came from the assembly section only. Check against the body and impeller detail drawings before cutting metal.
7. **Mould uses a lot of sand:** body block 20.4 L. To save print cost, shell the mould (about 25 mm wall plus backing sand or a flask). Mould logic is unchanged.
8. **Single cavity per mould.** The impeller can be clustered (4–6 per mould around one sprue) for production.
9. **Pulley not cast** (assumed pressed or machined steel).
10. **Machining datum:** the gasket face is machined first, then the bores are located from it. Cast-to-finished stock is given in §3.

## 11. Files (`output/38.018.40/mold/`)
| File | What |
|---|---|
| `body_finished.step`, `impeller_finished.step` | finished parts, true-surface B-rep (CadQuery rebuild of the Manifold model) |
| `body_casting.step`, `impeller_casting.step` | as-cast: machining stock, cast-solid holes, fillets; nominal size |
| `body_pattern_size.step`, `impeller_pattern_size.step` | casting × 1.010 (shrink), in part coordinates |
| `body_mould_cope / drag .step/.stl` | **print these**: body mould halves |
| `body_core_C1 / C2 .step/.stl` | **print these**: body cores |
| `body_chill_hub.step/.stl` | chill insert: **machine or cast it** (grey iron / steel), do not print; it sits in the drag pocket |
| `impeller_mould_cope / drag .step/.stl` | **print these**: impeller mould halves |
| `body_filter_50x50x22.step` | filter placeholder (buy, do not print) |
| `*_mould_assembly.step` | everything assembled, coloured, for review |
| `report.json` | every computed number |
| `_*.brep`, `_*.json`, `_*.npz`, `_*.log`, `_fillet_state/` | caches and logs used by the build; safe to delete (they are rebuilt) |

**Rebuild**
```
.venv-cq/Scripts/python.exe tools/mold/make_castings.py   # castings (resumable)
.venv-cq/Scripts/python.exe tools/mold/mold.py body
.venv-cq/Scripts/python.exe tools/mold/mold.py impeller
.venv-cq/Scripts/python.exe tools/mold/compare.py         # vs Manifold STLs
```

## 12. Web viewer
- http://localhost:5173/mold.html (`npm run dev`). Files: `mold.html` + `src/mold_app.js`.
- Data: `public/mold/` (display-resolution STLs + `index.json`). Regenerate it with `.venv-cq/Scripts/python.exe tools/mold/export_web.py` after `mold.py` and copy the section PNGs from `img/`.
- Viewer features:
  - body / impeller switch;
  - show or hide each piece;
  - sand opacity;
  - lift the cope;
  - capped section cut on X′ / Y′ / Z′;
  - checks, pour data and risers read from the report.
- Screenshots: `node tools/shots_mold.mjs <dir>`.

## 13. Pour simulation
Done in-house (no paid software). Method, validation, results and limits: [SIMULATION.md](SIMULATION.md). Playback: `/mold.html`, panel "Pour simulation".
