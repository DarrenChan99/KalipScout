# KalipScout: train the detector on another machine

`kscout_dataset.zip` holds 45 labeled frames (42 train / 3 val) with 4 classes: robot, pollen, red_nectar, blue_nectar.
The output is `best.pt`. Bring it back to the dev Mac and run `ls-push` there.

## Option A: the M3 Mac (Terminal only, no VS Code)

1. AirDrop `kscout_dataset.zip` (and this file) to the M3. It lands in `~/Downloads`.
2. Open Terminal and paste:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh && source $HOME/.local/bin/env
mkdir -p ~/kscout && cd ~/kscout && unzip -oq ~/Downloads/kscout_dataset.zip
sed -i '' "s#^path:.*#path: $PWD/dataset#" dataset/data.yaml
uvx --from ultralytics yolo detect train data=dataset/data.yaml model=yolo11s.pt \
  epochs=40 imgsz=1280 batch=8 device=mps amp=False workers=4 project=$PWD/runs name=r1
```

- The first run downloads PyTorch, which takes a few minutes. Training then takes very roughly 30–60 minutes.
- To keep the Mac from sleeping, put `caffeinate -i ` in front of the `uvx` line.
- If it runs out of memory, change `batch=8` to `batch=4`.

3. AirDrop `~/kscout/runs/r1/weights/best.pt` back to the dev Mac.

## Option B: Google Colab

1. colab.new → Runtime → Change runtime type → **T4 GPU**.
2. Files panel (folder icon) → upload `kscout_dataset.zip`.
3. Run:

```
!pip -q install ultralytics
!unzip -oq kscout_dataset.zip && sed -i "s#^path:.*#path: /content/dataset#" dataset/data.yaml
!yolo detect train data=dataset/data.yaml model=yolo11s.pt epochs=40 imgsz=1280 batch=8 device=0 project=/content/runs name=r1
```

4. Download `/content/runs/r1/weights/best.pt` from the Files panel before the session disconnects.

## Back on the dev Mac

```bash
cd ~/KalipScout
mkdir -p models && cp ~/Downloads/best.pt models/round1.pt
uv run python -m kscout ls-push --model models/round1.pt   # pre-labels the frames you haven't labeled yet (needs Label Studio running)
```

Submitted annotations are never changed. In Label Studio, unlabeled frames now open with the `round1` boxes.

## Next round (after ~150 labeled frames)

On the dev Mac, rebuild the zip:

```bash
cd ~/KalipScout && rm -rf data/dataset && uv run python -m kscout ls-pull
uv run python -m kscout dataset data/ls --map robot=robot,pollen=pollen,red_nectar=red_nectar,blue_nectar=blue_nectar
cd data && rm -f ~/Desktop/kscout_dataset.zip && zip -qr ~/Desktop/kscout_dataset.zip dataset
```

Repeat Option A or B with `name=r2`. For the final model, use `epochs=80`.

## After the final round: model to app

Copy the final `best.pt` to `models/kscout.pt` (the default `process` uses). Then check it end to end on a held-out match:

```bash
uv run kscout process data/matches/USCANOBEQ/Q17.mp4 --camera berk-Q17 \
  --teams 32130,19639,30594,23292 --auto --reassign --debug   # no click window; flags `auto_assigned`
uv run kscout swap USCANOBEQ Q17 R1 R2   # only if the debug video shows R1/R2 the wrong way round
uv run kscout sync                       # out/**.json -> Neon; Teams page ranks by estimated points
```

`--auto` assigns robots by bumper colour and left-to-right order. At the event, with someone at the laptop,
leave it off and use the click window. `--reassign` throws away the cached assignment from the previous model's run.
Q17/Q18/P1 are handheld clips, so positions drift. Judge the model on shots and debug video, not leave/park.

## Round 4: garage practice frames (spec 011)

```bash
D=~/Downloads
uv run kscout sample $D/IMG_3975.MOV $D/IMG_3976.MOV $D/IMG_3977.MOV $D/IMG_3978.MOV $D/IMG_3569.mov $D/IMG_3570.mov \
  --n 150 --out data/frames4
uv run kscout prelabel --model models/round3.pt --frames data/frames4 --out data/prelabel4.json
```

Import `data/prelabel4.json` into the Label Studio project (Import → upload the file; local-files storage is rooted at
`data/`). Fix the boxes, submit, then `ls-pull` → `dataset` → train as above with `name=r4`. Watch for: yellow clutter
on shelves and the green/yellow stands boxed as pollen, and robots half-hidden behind the hive.
