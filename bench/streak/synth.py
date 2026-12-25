"""Paste motion-blurred real balls onto labelled frames, then push the frame through x264 so the streaks get real video artefacts.
   synth.py part parts  -> ds/{images,labels}/{train,val}"""
import cv2,glob,os,random,subprocess,sys,numpy as np
D='/Users/darren/KalipScout/data/dataset'; BAN=('shanghai','wHiCLTKend4','2_rzi5twe0E','6vQQ2L2ERXA')
def ok(p): return not any(b in p for b in BAN)
def lab(p,W,H):
    q=p.replace('/images/','/labels/').rsplit('.',1)[0]+'.txt'
    L=np.array([list(map(float,l.split())) for l in open(q) if l.strip()]).reshape(-1,5)
    return np.c_[L[:,0],(L[:,1]-L[:,3]/2)*W,(L[:,2]-L[:,4]/2)*H,(L[:,1]+L[:,3]/2)*W,(L[:,2]+L[:,4]/2)*H] if len(L) else np.zeros((0,5))
TR=sorted(p for p in glob.glob(D+'/images/train/*.jpg') if ok(p)); WB=sorted(glob.glob('web/images/*.jpg'))
def balls(paths):
    """sharp, round, separate labelled balls: (class, bgr, soft disc mask)"""
    out={1:[],2:[],3:[]}
    for p in paths:
        im=cv2.imread(p); H,W=im.shape[:2]; L=lab(p,W,H)
        for i,(c,x1,y1,x2,y2) in enumerate(L):
            w,h=x2-x1,y2-y1
            if c==0 or min(w,h)<21 or max(w,h)/min(w,h)>1.14 or x1<2 or y1<2 or x2>W-2 or y2>H-2: continue
            o=L[np.arange(len(L))!=i]; o=o[o[:,0]>0]
            if len(o) and ((np.minimum(o[:,3],x2)-np.maximum(o[:,1],x1)>1)&(np.minimum(o[:,4],y2)-np.maximum(o[:,2],y1)>1)).any(): continue
            a=im[int(round(y1)):int(round(y2)),int(round(x1)):int(round(x2))]; g=cv2.cvtColor(a,6); hs=cv2.cvtColor(a,40); n=a.shape
            Y,X=np.mgrid[:n[0],:n[1]]; r=np.hypot((X+.5-n[1]/2)/(n[1]/2),(Y+.5-n[0]/2)/(n[0]/2)); m=r<.8; hue=np.median(hs[...,0][m]); s=np.median(hs[...,1][m])
            hu=hs[...,0][m].astype(int); right={1:(hu>17)&(hu<36),2:(hu<10)|(hu>168),3:(hu>98)&(hu<124)}[int(c)]
            if right.mean()<.85 or s<120 or cv2.Laplacian(g,cv2.CV_64F)[m].var()<60: continue
            out[int(c)].append((a.astype(np.float32),np.clip((.98-r)*n[1]/4,0,1).astype(np.float32)))
    return out
def streak(rng,ball,d,travel,ang,bend):
    """premultiplied colour and alpha of a disc of diameter d that moved `travel` px during the exposure"""
    a,m=ball; a=cv2.resize(a,(d,d),interpolation=cv2.INTER_AREA if d<a.shape[0] else 1); m=cv2.resize(m,(d,d),interpolation=cv2.INTER_AREA if d<m.shape[0] else 1)
    R=cv2.getRotationMatrix2D((d/2-.5,d/2-.5),rng.uniform(-25,25),1); a=cv2.warpAffine(a,R,(d,d),borderMode=1)
    S=int(d+travel+8)|1; C=np.zeros((S,S,3),np.float32); A=np.zeros((S,S),np.float32); n=max(1,int(travel*1.5)); P=a*m[...,None]
    for k in range(n):
        u=(k+.5)/n-.5; x=u*travel*np.cos(ang)-bend*travel*u*u*np.sin(ang); y=u*travel*np.sin(ang)+bend*travel*u*u*np.cos(ang)
        M=np.float32([[1,0,S/2-d/2+x],[0,1,S/2-d/2+y]]); C+=cv2.warpAffine(P,M,(S,S)); A+=cv2.warpAffine(m,M,(S,S))
    # phones expose for part of the frame and cameras sharpen, so the middle stays solid
    C/=n; A/=n; g=rng.uniform(1.25,2.1); A2=np.clip(A*g,0,1); C*=(A2/np.maximum(A,1e-4))[...,None]; return C,A2
def paste(rng,im,L,B):
    H,W=im.shape[:2]; F=im.astype(np.float32); b=L[(L[:,0]==1)]; new=[]; cov=np.zeros((H,W),np.float32)
    if len(b)<3: b=L[L[:,0]>0]
    if len(b)<3: return im,L
    sz=np.maximum(b[:,3]-b[:,1],b[:,4]-b[:,2]); cx,cy=(b[:,1]+b[:,3])/2,(b[:,2]+b[:,4])/2; rob=L[L[:,0]==0]
    # hives hold the highest balls and stand mid-picture
    mid=(cx>.25*W)&(cx<.78*W); hi=np.flatnonzero(mid&(cy<=np.quantile(cy[mid],.35)+1)) if mid.sum()>2 else np.argsort(cy)[:3]
    tone={}
    for c in(1,2,3):
        v=[im[int(l[2]+.25*(l[4]-l[2])):int(l[4]-.25*(l[4]-l[2]))+1,int(l[1]+.25*(l[3]-l[1])):int(l[3]-.25*(l[3]-l[1]))+1].reshape(-1,3).mean(0) for l in L[L[:,0]==c]]
        if len(v)>=2: tone[c]=np.quantile(v,.65,axis=0)
    def gain(c,C,A):  # balls take on the light of this scene
        now=C.sum((0,1))/max(A.sum(),1e-3); lum=np.float32([.11,.59,.3])
        t=tone.get(c); want=t@lum if t is not None else {1:150,2:95,3:85}[c]
        return np.clip(want/max(now@lum,1),.7,2.2)
    for _ in range(rng.choice([1,2,3,4],p=[.25,.35,.25,.15])):
        k=rng.choice([1,2,3,4,5,6],p=[.36,.2,.18,.12,.08,.06]); u=rng.random()
        if u<.62: i=rng.choice(hi); s=sz[i]; x=cx[i]+rng.normal(0,5)*s; y=cy[i]-rng.uniform(-2,8)*s
        elif u<.85 and len(rob): r=rob[rng.integers(len(rob))]; x=rng.uniform(r[1],r[3]); y=r[2]+rng.uniform(-.8,.4)*(r[4]-r[2]); s=np.median(sz[np.argsort(np.abs(cy-r[4]))[:3]])
        else: x=rng.uniform(.2,.8)*W; y=rng.uniform(.03,.6)*H; s=np.median(sz)
        s=np.clip(s*rng.uniform(.8,1.3),8,60); steep=rng.random()<.75; ang=np.deg2rad(rng.uniform(55,125) if steep else rng.uniform(0,180)); gap=rng.uniform(1.1,3.2)*s; tr=rng.choice([rng.uniform(0,.4),rng.uniform(.3,1.2),rng.uniform(1.1,2.2)],p=[.2,.6,.2]); turn=rng.normal(0,.12); op=1 if rng.random()<.8 else rng.uniform(.65,.95)
        for j in range(k):
            c=int(rng.choice([1,2,3],p=[.72,.15,.13])); d=int(round(s*(1.2 if c>1 else 1)*rng.uniform(.93,1.07))); d=max(d,7)
            C,A=streak(rng,B[c][rng.integers(len(B[c]))],d,max(0,tr*d*rng.uniform(.8,1.2)),ang,rng.uniform(-.25,.25)); C=C*gain(c,C,A)*rng.uniform(.93,1.18)
            if rng.random()<.7: q=rng.uniform(.3,.9)*max(1,d/20); C=cv2.GaussianBlur(C,(0,0),q); A=cv2.GaussianBlur(A,(0,0),q)
            C*=op; A=A*op; S=A.shape[0]; X,Y=int(x-S/2),int(y-S/2); x+=gap*np.cos(ang)*rng.uniform(.8,1.2)+rng.normal(0,.25)*s; y+=gap*np.sin(ang)*rng.uniform(.8,1.2); ang+=turn
            if X<1 or Y<1 or X+S>=W or Y+S>=H: continue
            v=cov[Y:Y+S,X:X+S]; ys,xs=np.where(A>.18*op)
            if not len(ys) or (v[A>.18*op]>.4).mean()>.35: continue
            reg=F[Y:Y+S,X:X+S]; reg[:]=reg*(1-A[...,None])+np.clip(C,0,255); np.maximum(v,A,out=v); new.append([c,X+xs.min(),Y+ys.min(),X+xs.max()+1,Y+ys.max()+1])
    keep=[l for l in L if l[0]==0 or cov[int(max(0,l[2])):int(l[4])+1,int(max(0,l[1])):int(l[3])+1].mean()<.42]
    return np.clip(F,0,255).astype(np.uint8),np.array(keep+new).reshape(-1,5)
def x264(bg,im,crf):
    """previous frame + this frame through the codec: gives the block smears seen in web video"""
    H,W=bg.shape[:2]; raw=np.stack([bg,bg,im]).tobytes()
    e=subprocess.run(['ffmpeg','-v','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r','30','-i','-','-c:v','libx264','-preset','veryfast','-threads','1','-crf',str(crf),'-pix_fmt','yuv420p','-f','h264','-'],input=raw,capture_output=True,check=True).stdout
    o=subprocess.run(['ffmpeg','-v','error','-threads','1','-f','h264','-i','-','-f','rawvideo','-pix_fmt','bgr24','-'],input=e,capture_output=True,check=True).stdout
    return np.frombuffer(o,np.uint8).reshape(-1,H,W,3)[-1]
def even(im): return im[:im.shape[0]//2*2,:im.shape[1]//2*2]
def save(name,im,L):
    H,W=im.shape[:2]; cv2.imwrite(f'ds/images/train/{name}.jpg',im,[1,93]); T=[]
    for c,x1,y1,x2,y2 in L:
        x1,x2=np.clip([x1,x2],0,W); y1,y2=np.clip([y1,y2],0,H)
        if x2-x1>2 and y2-y1>2: T.append(f'{int(c)} {(x1+x2)/2/W:.6f} {(y1+y2)/2/H:.6f} {(x2-x1)/W:.6f} {(y2-y1)/H:.6f}')
    open(f'ds/labels/train/{name}.txt','w').write('\n'.join(T))
if __name__=='__main__':
    part,parts=int(sys.argv[1]),int(sys.argv[2]); lim=int(sys.argv[3]) if len(sys.argv)>3 else 10**9
    for s in('train','val'):
        for k in('images','labels'): os.makedirs(f'ds/{k}/{s}',exist_ok=True)
    B=balls(TR[part%2::2] if lim<99 else TR); print({c:len(v) for c,v in B.items()},len(TR),len(WB),flush=True)
    jobs=[(p,k) for p in TR for k in(0,1,2)]+[(p,k) for p in WB for k in(0,1)]; 
    for i,(p,k) in enumerate(jobs[part::parts][:lim]):
        rng=np.random.default_rng(1000*part+i); im=even(cv2.imread(p)); H,W=im.shape[:2]; L=lab(p,W,H); n=('w' if 'web_' in p else 'o')+f'{part}_{i:04d}_{k}'
        if k==0: save(n,im,L); continue
        q=1.
        if rng.random()<.45 and W>1200: q=rng.uniform(.5,.8); im=even(cv2.resize(im,None,fx=q,fy=q,interpolation=cv2.INTER_AREA)); L=L.copy(); L[:,1:]*=q
        a,L2=paste(rng,im,L,B); a=x264(im,a,int(rng.integers(20,33))); save(n,a,L2)
