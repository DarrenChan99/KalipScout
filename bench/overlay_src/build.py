import json,pickle,os,sys,numpy as np; sys.path.insert(0,'/Users/darren/kalipscout-vision')
from kscout import overlay as o; from hive import R,V; from cmp import M
ev={'2EDHhlj1vQk':('Robot in 30 Hours','Match 4'),'3w7IwduLGb8':('Thailand Championship','Playoff Match 3'),'495akYrSr2U':('Kickathon','Qualification 22'),'AS1vn-KhBJs':('Robot in 30 Hours','Match 12'),'Bz11dcEFGw8':('Flint Qualifier','Playoff Match 9'),'DnMONDSvPd8':('Meet TehnoZxARRA (Romania)','Qualification 4'),'EFLYcMxrTOM':('Salk League Meet 1','Qualification 3'),'EUdBXBLy7No':('Robot in 30 Hours','Match 9'),'K5YZrcz5puc':('Robot in 30 Hours','Match 1'),'NnJI7Oynnr8':('China Shanghai #1 Qualifier','Playoff Match 10'),'ODtK3hITpC4':('Robot in 30 Hours','Match 8'),'OWhxMzci9P4':('Silicon Forest League Meet 2','Qualification 8'),'ZF7t8ZZcsHQ':('Silicon Forest League Meet 2','Qualification 8'),'Y6uT5ziHRJY':('Robot in 30 Hours','Match 2'),'_QItZOVxcmI':('Salk League Meet 2','Qualification 17'),'cSFwRLj5Nj4':('Salk League Meet 2','Qualification 5'),'vryZ9y60uTA':('Salk League Meet 2','Qualification 19'),'efinGCPc3J0':('Salk League Meet 1','Qualification 22'),'o4KXMoj3d74':('Salk League Meet 1','Qualification 15'),'gudMYylSM-U':('Roadrunner - Gilbert Qualifier (AZ)','Playoff Match 10'),'k-mSVM3Foos':('Robot in 30 Hours','Match 5'),'zTEYuu9a0y4':('Robot in 30 Hours','Match 7'),'l5GS25HqDsw':('Hawaii Championship','Playoff Match 9'),'mQX9TWRxoYw':('Saline Preview Event','Qualification 9'),'pmyeKqXwFvc':('Saline Preview Event','Qualification 30')}
ID={'3w7IwduLGb8':('THCMP',23001),'Bz11dcEFGw8':('USMIFLQ',29001),'DnMONDSvPd8':('ROB1M2',4),'EFLYcMxrTOM':('USWASAM1',3),'NnJI7Oynnr8':('CNSHQ1',30001),'OWhxMzci9P4':('USORSFM2',8),'ZF7t8ZZcsHQ':('USORSFM2',8),'_QItZOVxcmI':('USWASAM2',17),'cSFwRLj5Nj4':('USWASAM2',5),'vryZ9y60uTA':('USWASAM2',19),'efinGCPc3J0':('USWASAM1',22),'o4KXMoj3d74':('USWASAM1',15),'gudMYylSM-U':('USAZGIQ',30001),'l5GS25HqDsw':('USHICMP',29001),'mQX9TWRxoYw':('USMISAS',9),'pmyeKqXwFvc':('USMISAS',30)}
missed={('l5GS25HqDsw','red'):[(128.6,'operator missed it live; the official result has it')],('Bz11dcEFGw8','blue'):[(97.2,'operator missed it; the official result misses it too. Balls dump at 97.0-97.5 s, seen by eye')],('_QItZOVxcmI','blue'):[(158.0,'at the buzzer, after the overlay had gone; the official result has it')]}
span={'2EDHhlj1vQk':(34,157),'zTEYuu9a0y4':(0,141),'3w7IwduLGb8':(1.5,159)}
def swings(v,a,s,end):
    A=np.load(f'hive/{v}.npy'); x0,y0,x1,y1=R[V[v]][0 if a=='red' else 1]; lo,hi=span.get(v,(0,end)); i0=max(0,int((s+lo)*10))
    return o.hive_swings(A[i0:int((s+hi)*10),y0//2:min(190,y1//2):2,max(0,(x0-460)//2):min(200,(x1-460)//2):2],i0/10-s,10)
out={}; lag=[]; per={}; nt=0
for v,(e,m) in sorted(ev.items()):
    r=o.summarize(pickle.load(open(f'rows/{v}.pkl','rb'))); s=r['start']; end=min(r['shown'][1],161)
    d={'event':e,'match':m,'layout':{'place':r['layout'],'left':r['left'],'kind':'playoff' if 'Playoff' in m else 'qualification'},'start':s,'start_spread':r['start_spread'],'overlay_shown':r['shown']}
    off=None
    if v in ID:
        off=next(x for x in M if (x['eventCode'],x['id'])==ID[v]); tm={a:{t['teamNumber'] for t in off['teams'] if t['alliance'].lower()==a} for a in('red','blue')}
        for a in tm: assert tm[a]=={int(t) for t in r[a]['teams']},(v,a,tm,r[a]['teams'])
        d['ftcscout']=f'{ID[v][0]}/{ID[v][1]}'
    for a in('red','blue'):
        q=r[a]; ts=q['tips']; sw=swings(v,a,s,end) if os.path.exists(f'hive/{v}.npy') and ts else []; used=set(); tips=[]
        for t in ts:
            c=[x for x in sw if x not in used and -9<=x-t['t']<=3]; x=min(c,key=lambda x:abs(x-t['t']+.8)) if c else None
            if x is not None: used.add(x); lag.append(round(t['t']-x,1)); per.setdefault(v,[]).append(lag[-1])
            nt+=1; tips.append({'t':t['t'],'hive_t':x})
        rest=[x for x in sw if x not in used]
        if rest or any(t['hive_t'] is None for t in tips): print('CHECK',v,a,'unmatched swings',rest,'tips without',[t['t'] for t in tips if t['hive_t'] is None])
        n=len(ts); au=sum(t['t']<38 for t in ts); mi=missed.get((v,a),[])
        z={'teams':[int(t) for t in q['teams']],'tips':tips,'auto':au,'teleop':n-au}
        if mi: z['not_on_overlay']=[{'hive_t':x,'why':w} for x,w in mi]
        z['corrections']=q['corrections']; z['overlay_marks']={'leave':q['leave'],'auto_park':q['auto_park']}; z['live_score_at_end']=q['live_score']
        if off:
            f=off['scores'][a]; z['official']={'auto_tips':f['autoHiveTips'],'teleop_tips':f['dcHiveTips'],'leave':[bool(f['autoLeave1']),bool(f['autoLeave2'])],'auto_park':[bool(f['autoParkPoints1']),bool(f['autoParkPoints2'])],'final_score':f['totalPoints'],'final_score_no_fouls':f['totalPointsNp']}
            g=z['official']
            if (au,n-au)!=(g['auto_tips'],g['teleop_tips']): print('TIPS',v,a,(au,n-au),(g['auto_tips'],g['teleop_tips']))
            if (list(q['leave']),list(q['auto_park']))!=(g['leave'],g['auto_park']): print('MARKS',v,a,q['leave'],q['auto_park'],g['leave'],g['auto_park'])
        d[a]=z
    out[v]=d
if __name__=='__main__':
    print(len(out),'videos',nt,'tips',len(lag),'with swing; lag pct 5/25/50/75/95',np.percentile(lag,[5,25,50,75,95]).round(2),min(lag),max(lag),'neg',sum(x<0 for x in lag))
    for v,x in per.items(): print(v,len(x),np.median(x).round(1),min(x),max(x))
    json.dump(out,open('built.json','w'))
