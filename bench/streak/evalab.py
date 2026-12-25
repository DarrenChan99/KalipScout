# a) labelled frames neither trained on by round4; b) eye-marked balls.  evalab.py BASE model.pt...   (BASE holds a/ ev/ truth.json)
import sys,json,glob,cv2,numpy as np,os
from ultralytics import YOLO
base,N=sys.argv[1],{0:'robot',1:'pollen',2:'red_nectar',3:'blue_nectar'}; T=json.load(open(base+'/truth.json')); out={}
def iou(a,b):
    x=np.minimum(a[:,None,2:],b[None,:,2:])-np.maximum(a[:,None,:2],b[None,:,:2]); i=np.clip(x,0,None).prod(2); s=lambda q:(q[:,2:]-q[:,:2]).prod(1); return i/(s(a)[:,None]+s(b)[None]-i+1e-9)
for w in sys.argv[2:]:
    m=YOLO(w); k=os.path.basename(w)[:-3]; kw=dict(imgsz=1280,conf=.1,max_det=150,half=True,device=0,verbose=False)
    for s in('val','extra'):
        r=m.val(data=f'{base}/{s}.yaml',imgsz=1280,batch=8,device=0,verbose=False,plots=False,workers=2)
        print(k,s,{N[c]:dict(P=round(float(r.box.p[i]),3),R=round(float(r.box.r[i]),3),mAP50=round(float(r.box.ap50[i]),3),mAP=round(float(r.box.maps[c]),3)) for i,c in enumerate(r.box.ap_class_index)},flush=True)
    for v,F in T.items():
        hit={}; rows=[]
        for f,L in F.items():
            d=m.predict(cv2.imread(f'{base}/ev/{v}_{int(f):05d}.png'),**kw)[0].boxes.data.cpu().numpy(); out[f'{k}|{v}|{f}']=d.tolist()
        for th in(.1,.15,.25):
            n=[0,0]; g=[0,0]; col=0
            for f,L in F.items():
                d=np.array(out[f'{k}|{v}|{f}']).reshape(-1,6); d=d[(d[:,5]>0)&(d[:,4]>=th)]; cand=[]
                for i,(x,y,ww,h,c,b) in enumerate(L):
                    n[b]+=1; cx,cy=(d[:,0]+d[:,2])/2,(d[:,1]+d[:,3])/2
                    e=np.maximum(abs(cx-x)/(ww/2+3),abs(cy-y)/(h/2+3))
                    cand+=[(e[j],i,j) for j in np.flatnonzero(e<=1)]
                ui,uj=set(),set()
                for e,i,j in sorted(cand):
                    if i in ui or j in uj: continue
                    ui.add(i); uj.add(j); g[L[i][5]]+=1; col+=d[j,5]==L[i][4]
            print(k,v,'conf',th,f'clear {g[0]}/{n[0]}  blurred {g[1]}/{n[1]}  all {sum(g)}/{sum(n)}  colour right {col}',flush=True)
json.dump(out,open(base+'/evdet.json','w')); print('EVAL DONE')
