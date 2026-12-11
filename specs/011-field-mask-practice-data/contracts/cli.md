# CLI contract changes

```
kscout sample VIDEO... [--n 400] [--out data/frames]
kscout prelabel [--model PATH] [--frames data/frames] [--out data/prelabel.json] [--conf 0.05|0.25]
```

- `--model` omitted: YOLO-World with `label.PROMPTS` (unchanged behaviour), conf 0.05.
- `--model` given: that YOLO checkpoint, its class names mapped by name to `game.CLASSES` (unknown names dropped),
  conf 0.25, `model_version` = checkpoint stem.
- `--frames` must be under `data/` (Label Studio local-files root); otherwise exit with a message.
