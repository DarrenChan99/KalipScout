# Quickstart: verify spec 011

1. Mask self-check: `uv run pytest tests/test_mask.py tests/test_process.py` → pass (robot off-field dropped, ball in air kept,
   ball below near wall dropped, `field_visible` of a full view ≈ 1 and of a half view ≈ 0.5).
2. Web: `cd web && node --test tests/*.test.ts` all pass; `npx tsc --noEmit` clean.
3. Calibrator: open `/calibrate/<camera>` on a low garage frame; near corners can be clicked well below the picture;
   after 4 corners the panel says "Camera sees N% of the field".
4. Process a practice clip with `--debug`: the green mask outline sits on the field walls; robots on the bench get no
   box; the JSON has `field_visible`, and a robot that drives out of shot gets `out_of_shot`, not `low_tracking`.
5. Round 4: `ls data/frames4 | wc -l` → 150; import `data/prelabel4.json` in Label Studio (project with
   local-files storage at `data/`); frames open with round3 boxes.
