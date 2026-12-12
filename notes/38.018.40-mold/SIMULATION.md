# 38.018.40: in-house pour and solidification simulation

**Purpose:** before printing, check that the two moulds fill completely and freeze soundly. That means no misrun, and no shrinkage cut off from the risers.

**Tools:** free and local only. Python with numpy, numba and scipy; geometry comes straight from the mould STEP files. Code: `tools/mold/pour_sim.py`. Playback: `/mold.html` → "Pour simulation".

## 1. Model
| Item | Value / method |
|---|---|
| Geometry | Metal (casting + gating) is voxelised from the exact B-rep in `*_mould_assembly.step`. Everything else inside the mould block is sand (mould + cores), plus the chill. Grid: body 1.0 mm (13.5 M cells), impeller 0.6 mm (10.3 M cells). |
| Metal | Grey iron EN-GJL-200, CE ≈ 4.0: ρ 7000 kg/m³, c 800 J/kg K, k 35 W/m K, latent heat 230 kJ/kg. Liquidus 1175 °C. 30 % primary austenite forms between liquidus and the eutectic (1150 °C); the rest freezes as eutectic, solidus 1140 °C. |
| Sand | Printed furan silica: ρ 1500, c 1100, k 0.80. Starts at 25 °C. |
| Chill | Grey iron / steel: ρ 7200, c 600, k 40. Coated interface h = 2000 W/m²K. |
| Pouring | Body 1380 °C in 3.92 s; impeller 1400 °C in 1.09 s. These are the low ends of the recommended ranges, i.e. conservative. Pour times come from the gating calculation. |
| Filling | **Gravity priority-flood** from the sprue base. Falling metal is free; to climb, the metal level must reach the lowest spill height on the path. Ties fill bottom-up. Time is proportional to the volume poured. |
| Heat during filling | Each newly wetted cell takes the temperature of its hottest wetted neighbour, so the front cools as it travels. The flow path (sprue, runner, filter, ingates) is held at pour − 10 °C while pouring: metal crosses it in about 0.3 s at about 1 m/s. |
| Solidification | Explicit finite-volume **enthalpy method**, 7-point stencil, harmonic-mean face conductivity. Time step 0.9 × the stability limit of the most diffusive material. |
| Shrinkage | Sweep of the solid front. Any liquid region that loses its liquid connection to a riser or the sprue is an **isolated pocket**. Its worst-case void is 3 % of the pocket volume, with no graphite credit. |
| Grey-iron criterion (verdict) | Pocket cut off **before the eutectic starts** (fs < 0.3): primary-austenite contraction cannot be fed. Pockets cut off later self-feed by graphite expansion in a rigid furan mould. |
| Conservative criterion (info) | Pocket cut off before fs = 0.7, no graphite credit at all (steel-like). |

**Not modelled:**
- no fluid momentum, so no turbulence, splashing or oxide entrainment (the filter and v_ingate < 1 m/s cover these);
- constant properties;
- no air-gap growth at the sand interface;
- no mould gas;
- no stresses or distortion.

## 2. Validation of the solver
A 20 mm infinite plate of the same iron poured at 1380 °C into the same sand, compared with Chvorinov's sand-controlled solution:

t = (π/4) · (ρ H′ / ΔT)² · M² / (kρc)_sand, with M = 10 mm.

| | Freeze time |
|---|---|
| Simulation | 419.2 s |
| Chvorinov | 406.1 s |
| Ratio | **1.032** |

The simulation should come out slightly longer: Chvorinov assumes a perfectly conducting metal and a single freezing temperature. `output/38.018.40/mold/sim/validation.json`

## 3. Results
### Impeller: passes
| Check | Result |
|---|---|
| Cavity fills completely | ✓ 0 cells unfilled |
| No misrun (thin vanes, about 2.4 mm) | ✓ Coldest metal arriving anywhere in the casting is **1363 °C**, 188 °C above the liquidus; no cell arrives partly solid. |
| Riser freezes after the casting | ✓ Riser 101.6 s vs casting 73.8 s |
| Isolated shrink pockets | ✓ **None**, under both the grey-iron and the conservative criterion |

### Body: run 1 (original mould, no chill) found a real problem
- Fill was complete.
- The **bearing boss and hub ring froze last (about 110 s)**. The thin housing walls that join them to the flange and risers froze at 20–40 s.
- Result: an **isolated liquid pocket of 27.6 cm³** at the hub. This is the hot spot already flagged in NOTES §10. No riser can reach it: core C1 is above it and the boss points down.

**Fix:** a conformal **chill insert** in the drag around the whole boss (Z′ −64…0, r ≤ 40), `body_chill_hub`, 201 cm³ / ≈ 1.45 kg.
- A first, shorter chill (Z′ −40…0) only moved the pocket down to the lower boss, so the chill was extended to the full boss length.
- The boss end face stays in sand.

### Body: final (with chill)
| Check | Result |
|---|---|
| Cavity fills completely | ✓ 0 cells unfilled |
| No misrun | ✓ 99.6 % of the casting fills above the liquidus. The coldest 1 % still arrives at ≥ 1247 °C. About 1.2 cm³ arrives just below the liquidus at the chill face; this is the normal chill skin. |
| Risers | ✓ The 4 risers solidify at 149–206 s; the casting's last point is at 159 s. The pocket analysis below shows the feeding paths stay open. |
| Hub / boss pocket | ✓ **Gone** (it was 27.6 cm³) |
| Residual pockets, grey-iron criterion | ! 3 pockets above the Ø4 mm-equivalent threshold. All other pockets are smaller (427 mm³ worst-case in total, mostly 1–5 mm³ specks). |
| Conservative criterion | 30 pockets ≥ 8 mm³, 331 mm³ worst-case in total, largest Ø5.9 mm equivalent. This is eutectic liquid, normally self-fed in grey iron. |

The three residual pockets. Worst-case void is 3 % of the liquid, as an equivalent sphere:

| Where (part coordinates X, Y, Z) | Feature | Liquid cut off | Worst-case void |
|---|---|---|---|
| (5.5, 15.2, 38.9) | bypass passage joins the hub / seal housing | 4.7 cm³ at 13 s | ≤ 142 mm³ (≈ Ø6.5) |
| (0.3, −25.2, 33.7) | inlet passage joins the hub | 3.3 cm³ at 16 s | ≤ 98 mm³ (≈ Ø5.7) |
| (18.2, −83.6, 34.5) | inlet hose bead | 2.3 cm³ at 6 s | ≤ 68 mm³ (≈ Ø5.1) |

**What this means:**
- These are worst-case figures with no credit for graphite expansion.
- In practice, grey iron at CE ≈ 4 in a rigid furan mould usually ends with sound metal or scattered micro-porosity at such junctions.
- The two hub junctions sit next to the seal-housing bore (machined), so they are the spots to **X-ray / CT or section on the first article**.
- If porosity shows up there:
  - a small core chill can be added inside core C1 at those junctions (a steel insert printed into the core);
  - or the hub-junction radii can be increased on the casting.

## 4. Verdict
- **Impeller:** the design and mould fill and freeze soundly as drawn.
- **Body:** the design is castable. The one real defect the simulation found, the isolated hub / boss pocket, is designed out with the chill, which is now part of the mould deliverables. What remains is small, conservative-estimate shrink risk at two internal passage junctions and one hose bead. That calls for a first-article inspection, not a redesign.
- This is an in-house engineering model, validated against Chvorinov to 3 %. The foundry's own MAGMA / ProCAST run remains the final sign-off before production.

## 5. Files
| | |
|---|---|
| `tools/mold/pour_sim.py` | the simulation (`validate`, `body`, `impeller`) |
| `tools/mold/run_sim_all.sh` | rebuild body mould → web export → validate → both simulations |
| `output/38.018.40/mold/sim/*_summary.json`, `validation.json`, `*.log` | all numbers |
| `public/mold/sim/*.bin.pk / *.json` | per-voxel results for the viewer (`.bin` packed losslessly by `tools/pack_assets.mjs`): fill time, liquidus / solidus times, arrival temperature, Niyama, pocket flags |
| `output/38.018.40/mold/body_chill_hub.step/.stl` | the chill insert |
