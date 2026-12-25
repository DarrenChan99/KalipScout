import subprocess,sys,os,numpy as np,time
R={'Si':((490,0,640,200),(655,0,810,200)),'Ha':((520,0,655,205),(680,0,850,150)),'Fl':((475,10,630,200),(645,10,805,200)),'S2':((465,60,630,270),(650,50,815,320)),
'R3':((520,50,665,270),(670,40,815,270)),'Ki':((510,0,670,250),(680,30,850,260)),'Ro':((555,95,660,275),(670,95,775,275)),'Sh':((510,180,650,370),(650,180,800,370)),'Th':((640,150,760,330),(510,150,630,330))}
R.update({'S1':((680,0,845,170),(495,0,660,170)),'Gi':((525,0,640,240),(655,30,790,170)),'Sa':((485,130,590,290),(605,130,710,310)),'Sb':((460,70,580,290),(595,70,730,250))})
V={'mQX9TWRxoYw':'Sb','efinGCPc3J0':'S1','o4KXMoj3d74':'S1','EFLYcMxrTOM':'S1','gudMYylSM-U':'Gi','pmyeKqXwFvc':'Sa','ZF7t8ZZcsHQ':'Si','OWhxMzci9P4':'Si','l5GS25HqDsw':'Ha','Bz11dcEFGw8':'Fl','_QItZOVxcmI':'S2','vryZ9y60uTA':'S2','cSFwRLj5Nj4':'S2','495akYrSr2U':'Ki','DnMONDSvPd8':'Ro','NnJI7Oynnr8':'Sh','3w7IwduLGb8':'Th',**{k:'R3' for k in '2EDHhlj1vQk K5YZrcz5puc ODtK3hITpC4 k-mSVM3Foos zTEYuu9a0y4 AS1vn-KhBJs EUdBXBLy7No Y6uT5ziHRJY'.split()}}
if __name__=='__main__':
    os.makedirs('hive',exist_ok=True)
    for v in sys.argv[1:]:
        if os.path.exists(f'hive/{v}.npy') or os.path.exists(os.path.expanduser('~/.kalipscout-guard/STOP')): continue
        t=time.time()
        b=subprocess.run(['nice','-n','10','ffmpeg','-v','error','-hwaccel','videotoolbox','-i',f'v/{v}.mp4','-vf','fps=10,scale=1280:720,crop=400:380:460:0,scale=200:190,format=gray','-an','-f','rawvideo','-'],stdout=subprocess.PIPE).stdout
        a=np.frombuffer(b,np.uint8).reshape(-1,190,200); np.save(f'hive/{v}.npy',a); print(v,a.shape,round(time.time()-t,1),flush=True)
