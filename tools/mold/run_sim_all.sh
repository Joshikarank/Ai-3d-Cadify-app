#!/usr/bin/env bash
# Rebuild body mould (with chill) -> web export -> solver check -> both pour simulations.
set -e
cd "$(dirname "$0")/../.."
PY=.venv-cq/Scripts/python.exe
export PYTHONIOENCODING=utf-8
L=output/38.018.40/mold/sim
$PY tools/mold/mold.py body > output/38.018.40/mold/_body_mould.log 2>&1
cp notes/38.018.40-mold/img/*.png public/mold/
$PY tools/mold/export_web.py > $L/export_web.log 2>&1
$PY tools/mold/pour_sim.py validate > $L/validate.log 2>&1
$PY tools/mold/pour_sim.py body > $L/body.log 2>&1
$PY tools/mold/pour_sim.py impeller > $L/impeller.log 2>&1
node tools/pack_assets.mjs > $L/pack_assets.log 2>&1   # lossless web packing (*.pk)
echo ALL DONE
