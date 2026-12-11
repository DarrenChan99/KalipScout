# Data model: spec 011

No schema change. Additions:

## FieldMask (in-memory, per run; `kscout/calib.py`)
- `poly`: int32 Nx2, field polygon grown by `grow_in`, in image px (may extend past the frame).
- `floor_bottom`: int32[width]; lowest image row with field in column x, `-1` if none.
- `H`: image->field homography (existing).

## Match output JSON (`out/<event>/<match>.json`, `schema: 1`, additive)
- `field_visible`: float 0-1, 3 decimals.
- `flags[].kind` gains `out_of_shot` (per slot, same fields as `low_tracking`).

## Label Studio import (`data/prelabel4.json`)
Same shape as `data/prelabel.json`: `[{data: {image: "/data/local-files/?d=frames4/<stem>_<frame>.jpg"},
predictions: [{model_version: "round3", result: [rectanglelabels...]}]}]`.
