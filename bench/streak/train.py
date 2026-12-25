from ultralytics import YOLO
import shutil
open('/content/w/d.yaml','w').write('path: /content/w/ds\ntrain: images/train\nval: /content/w/images/val\nnames:\n  0: robot\n  1: pollen\n  2: red_nectar\n  3: blue_nectar\n')
r=YOLO('/content/w/round3.pt').train(data='/content/w/d.yaml',epochs=24,imgsz=1280,batch=8,workers=2,device=0,optimizer='AdamW',lr0=4e-4,lrf=.05,warmup_epochs=1,mosaic=.6,close_mosaic=6,scale=.4,translate=.1,hsv_s=.5,hsv_v=.35,erasing=0,project='/content/w/runs',name='r4',exist_ok=True,val=False,plots=False,save_period=6)
shutil.copy('/content/w/runs/r4/weights/last.pt','/content/w/round4.pt'); print('TRAINED')
