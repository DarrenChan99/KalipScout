# CLI contract

- `kscout analyze <video-or-url>`: ingest and GPU pass, writes the tracks file.
- `kscout events <tracks>`: tracks to `out/<event>/<match>.json`. No GPU, no video.
- `kscout bench [--split dev|test]`: scores results, appends to `bench/results.jsonl` with the commit and model.
- `kscout process`: unchanged for callers.

Exit code is non-zero when the field can't be found. No numbers are written in that case.
