# 38.018.40 water pump: printed-sand moulds, foundry sign-off sheet

Details and reasoning: [NOTES.md](NOTES.md). Files: `output/38.018.40/mold/`.

## Print
| Part | Print these files | Mould block (mm) |
|---|---|---|
| Body | `body_mould_cope`, `body_mould_drag`, `body_core_C1`, `body_core_C2` (.stl or .step), plus chill insert `body_chill_hub` (machined or cast, **not printed**) | 376 × 272 × 200 |
| Impeller | `impeller_mould_cope`, `impeller_mould_drag` | 179 × 122 × 123 |

- Shrink (1.0 %) is already in the mould. **Print at 100 % scale.**
- Coordinates: Z′ up = pouring direction; parting plane at Z′ = 0.

## Process data
| | Body | Impeller |
|---|---|---|
| Material (assumed) | EN-GJL-200 grey iron | EN-GJL-200 grey iron |
| Casting / poured mass | 2.20 / 4.10 kg | 0.17 / 0.40 kg |
| Pour temperature | 1380–1420 °C | **1400–1440 °C** (thin vanes) |
| Pour time | 3.9 s | 1.1 s, keep the cup full |
| Choke | Ø14.1 at sprue base | Ø10 |
| Filter | ceramic foam SiC 10 ppi, **50 × 50 × 22**: place in the drag chamber before closing | none |
| Risers | 1 open D34 + 3 blind D29–31 (vented) | 1 blind D26 (vented) |
| Clamp / weight on cope | **≥ 22 N (≈ 2.5 kg)** | not needed |

## Assembly sequence (body)
1. De-powder all channels and vents; check that the Ø6 core vents are open.
2. Set the drag. Drop the **chill** `body_chill_hub` into its pocket around the boss. It must be clean, dry, zircon-washed and pre-heated to about 150 °C; its top face is flush with the parting plane.
3. Place C2 (outlet) and C1 (bearing print down into the drag) in their sockets; they seat with 0.2 mm clearance.
4. Place the filter in its chamber.
5. Close the cope on the 4 cone keys. Check that the cope sits flat with no rocking.
6. Clamp or weight, then pour.

## Verify before cutting metal
- [ ] Material grade (grey iron assumed; SG iron needs the moulds re-run).
- [ ] Impeller vane thickness (about 2.4 mm assumed) and body walls (about 3 mm min.) against detail drawings 38.002.01(N) and 38.014.01B.
- [ ] Machining stock OK: 2.0 mm on faces, 1.5 mm per side on bores, 1.5 mm on the seal seat (sets the 10.2 ±0.2 working length).
- [ ] First article: X-ray / CT or section the body at the bypass and inlet passage junctions with the hub, and at the inlet hose bead. These are the residual small shrink-risk spots from the simulation (SIMULATION.md).
- [ ] Chilled bearing boss: check the hardness / carbides in the bearing bore after machining. Inoculate well; CE 4.0–4.2 assumed.
- [ ] Hand-blend sharp pipe junctions in the STL if the foundry wants fillets there.

Prepared: ____________  Foundry approval: ____________  Date: ________
