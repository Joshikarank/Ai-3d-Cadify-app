#!/usr/bin/env bash
# Loop make_castings.py until it exits 0 (each OCC crash refuses the chain in flight and resumes).
cd "$(dirname "$0")/../.."
for i in $(seq 1 200); do
  PYTHONIOENCODING=utf-8 .venv-cq/Scripts/python.exe -u tools/mold/make_castings.py && exit 0
  echo "--- restart $i after exit $?"
done
exit 1
