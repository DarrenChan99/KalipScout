# Throwaway experiment: current model (A) vs conditional fit + Gibbs (B) vs B + online ratings (C).
import json, math, sys
from collections import defaultdict
from itertools import groupby
import numpy as np
from scipy.optimize import minimize
AW = ["Inspire","Think","Connect","Innovate","Control","Design","Reach","Sustain","Motivate"]
PLACE = {1:1.0,2:.5,3:.25}; DECAY=.5
ev = json.load(open(sys.argv[1]))["events"]
ev.sort(key=lambda e:(e["start"],e["code"]))
KG, KA, REG = float(sys.argv[2]) if len(sys.argv)>2 else .5, float(sys.argv[3]) if len(sys.argv)>3 else .5, .5

def softmax(z):
    p=np.exp(z-z.max()); return p/p.sum()

def build(cond, elo):
    mode={False:'full',True:'cond'}.get(cond,cond)
    won,judged,seen,insp=defaultdict(list),defaultdict(list),defaultdict(list),set()
    tg,ta,season=defaultdict(float),defaultdict(float),None
    tot=lambda l,s:sum(v*DECAY**(s-y) for y,v in l)
    out=[]  # per event: dict award->(teams, X, winner)
    for _,day in groupby(ev,key=lambda e:e["start"]):
        day=list(day)
        for e in day:
            s=e["season"]
            if season is not None and s!=season:
                for d in (tg,ta):
                    for k in d: d[k]*=REG
            season=s
            firsts={a:[t for k,p,t in e["awards"] if k==a and p==1] for a in AW}
            winners={t for a,f in firsts.items() if len(f)==1 for t in f}
            rows={}
            for a in AW:
                f=firsts[a]
                if len(f)!=1: continue
                teams=[t for t in e["teams"] if not (a=="Inspire" and e["type"]!="Championship" and (s,t) in insp)]
                if mode=='cond' or (mode=='insp' and a!='Inspire'): teams=[t for t in teams if t==f[0] or t not in winners]
                if mode=='seq':
                    earlier={x for b in AW[:AW.index(a)] for x in firsts[b] if len(firsts[b])==1}
                    teams=[t for t in teams if t==f[0] or t not in earlier]
                if f[0] not in teams: continue
                X=[]
                for t in teams:
                    j=tot(judged[t],s)
                    x=[math.log1p(tot(won[t,a],s)),math.log1p(j),math.log1p(tot(won[t,"Inspire"],s)),j/(tot(seen[t],s)+2),math.log1p(sum(v for y,v in judged[t] if y==s)),float(not seen[t])]
                    if elo: x+=[tg[t],ta[t,a]]
                    X.append(x)
                rows[a]=(teams,np.array(X),teams.index(f[0]))
            out.append({"seen":{t:tot(seen[t],s) for t in e["teams"]},"season":s,"type":e["type"],"teams":sorted(set(e["teams"])),"rows":rows,"firsts":firsts,"insp":{t for t in e["teams"] if (s,t) in insp}})
        for e in day:
            s=e["season"]
            for t in e["teams"]: seen[t].append((s,1))
            for k,p,t in e["awards"]:
                won[t,k].append((s,PLACE.get(p,0))); judged[t].append((s,PLACE.get(p,0)))
                if k=="Inspire" and p==1 and e["type"]!="Championship": insp.add((s,t))
            if elo:  # Elo-style update on the conditional field, using ratings alone
                firsts={a:[t for k,p,t in e["awards"] if k==a and p==1] for a in AW}
                winners={t for f in firsts.values() if len(f)==1 for t in f}
                dg,da=defaultdict(float),defaultdict(float)
                for a,f in firsts.items():
                    if len(f)!=1: continue
                    teams=[t for t in set(e["teams"]) if t==f[0] or t not in winners]
                    p=softmax(np.array([tg[t]+ta[t,a] for t in teams]))
                    for t,q in zip(teams,p):
                        y=float(t==f[0]); dg[t]+=KG*(y-q); da[t,a]+=KA*(y-q)
                for k,v in dg.items(): tg[k]+=v
                for k,v in da.items(): ta[k]+=v
    return out

def fit(events,K):
    rows=[(AW.index(a),X,w) for e in events for a,(t,X,w) in e["rows"].items()]
    def loss(th):
        b,dv=th[:K],th[K:].reshape(-1,K)
        l,gb,gd=.1*b@b+2*(dv**2).sum(),.2*b,4*dv
        for i,X,w in rows:
            p=softmax(X@(b+dv[i])); l-=math.log(p[w]+1e-12); g=X.T@p-X[w]; gb=gb+g; gd[i]+=g
        return l,np.r_[gb,gd.ravel()]
    th=minimize(loss,np.zeros(K*(1+len(AW))),jac=True,method="L-BFGS-B").x
    return th[:K],th[K:].reshape(-1,K)

def feats_full(e, featfn):
    pass

rng=np.random.default_rng(1)
import zlib
def marg_seq(W, order, sig=None):  # current: draw in fixed order, skip taken
    n,k=W.shape; C=np.zeros_like(W); R=2000; W0=W
    for _ in range(R):
        taken=np.zeros(n,bool)
        if sig is not None: W=W0*np.exp(rng.normal(0,1,n)*sig)[:,None]
        for j in order:
            q=np.where(taken,0,W[:,j])
            if q.sum()<=0: continue
            i=rng.choice(n,p=q/q.sum()); taken[i]=True; C[i,j]+=1
    return C/R
def marg_insp(W, order, R=2000):  # Inspire (column 0) drawn first, rest by Gibbs among the others
    n,k=W.shape; C=np.zeros_like(W); holder=-np.ones(k,int); taken=np.zeros(n,bool)
    pI=W[:,0]/W[:,0].sum() if W[:,0].sum()>0 else None
    for it in range(R+100):
        if pI is not None:
            if holder[0]>=0: taken[holder[0]]=False
            i=rng.choice(n,p=pI)
            for j in order[1:]:
                if holder[j]==i: holder[j]=-1
            holder[0]=i; taken[:]=False; taken[[h for h in holder if h>=0]]=True
        for _ in range(2):
            for j in order[1:]:
                if holder[j]>=0: taken[holder[j]]=False
                q=np.where(taken,0,W[:,j])
                if q.sum()<=0: holder[j]=-1; continue
                i=rng.choice(n,p=q/q.sum()); holder[j]=i; taken[i]=True
        if it>=100:
            for j in order:
                if holder[j]>=0: C[holder[j],j]+=1
    return C/R
def marg_gibbs(W, order, burn=100, R=2000):
    n,k=W.shape; C=np.zeros_like(W); holder=-np.ones(k,int); taken=np.zeros(n,bool)
    for j in order:  # start from a sequential draw
        q=np.where(taken,0,W[:,j])
        if q.sum()>0: i=rng.choice(n,p=q/q.sum()); holder[j]=i; taken[i]=True
    for it in range(burn+R):
        for j in order:
            if holder[j]>=0: taken[holder[j]]=False
            q=np.where(taken,0,W[:,j])
            if q.sum()<=0: holder[j]=-1; continue
            i=rng.choice(n,p=q/q.sum()); holder[j]=i; taken[i]=True
        if it>=burn:
            for j in order:
                if holder[j]>=0: C[holder[j],j]+=1
    return C/R

def evaluate(name, cond, elo, gibbs, T=1.0):
    global rng
    evs=build(cond,elo); full=build(False,elo)  # full field features, for prediction (we don't know winners ahead)
    K=8 if elo else 6
    ll=[];top3=defaultdict(list);anyp=[];insp_chk=[]
    for year in (2023,2024,2025):
        b,dv=fit([e for e in evs if e["season"]<year],K)
        for e,f in zip(evs,full):
            if e["season"]!=year: continue
            # prediction-time weights over the full field (cond events only differ in who's excluded)
            teams=f["teams"]; idx={t:i for i,t in enumerate(teams)}
            given=[a for a in AW if a in f["rows"]]
            if not given: continue
            # features per team per award: recompute from full rows when available
            W=np.zeros((len(teams),len(given)))
            for j,a in enumerate(given):
                tl,X,_=f["rows"][a]
                z=X@(b+dv[AW.index(a)]); z=z if a=='Inspire' else z*T; w=np.exp(z-z.max())
                for t,x in zip(tl,w): W[idx[t],j]=x
            rng=np.random.default_rng(zlib.crc32(f"{e['season']}/{len(teams)}/{teams[:3]}".encode()))
            P={'gibbs':marg_gibbs,'seq':marg_seq,'insp':marg_insp,True:marg_gibbs,False:marg_seq}[gibbs](W,list(range(len(given))))
            for j,a in enumerate(given):
                win=idx[f["firsts"][a][0]]; p=P[:,j]
                ll.append(((e['season'],tuple(teams[:3])),a,math.log(max(p[win],1e-4)),p[win]==0))
                rank=(p>p[win]).sum()+.5*((p==p[win]).sum()-1); top3[a].append(rank<3)
            winners={idx[f["firsts"][a][0]] for a in given}
            any_=P.sum(1)
            for i in range(len(teams)): anyp.append((any_[i],i in winners))
            ji=given.index("Inspire") if "Inspire" in given else None
            if ji is not None:
                iw=idx[f["firsts"]["Inspire"][0]]
                for i in range(len(teams)):
                    if P[i,ji]>=.2: insp_chk.append((any_[i]-P[i,ji], i in winners and i!=iw, P[i,ji], i==iw))
    A=np.array(anyp,float); pos,neg=A[A[:,1]==1,0],A[A[:,1]==0,0]
    auc=float(np.mean([(x>neg).mean()+.5*(x==neg).mean() for x in pos]))
    brier=float(np.mean((A[:,0]-A[:,1])**2))
    I=np.array(insp_chk,float)
    print(f"{name}: zeros {sum(z for *_,z in ll)} logloss/award {-np.mean([x for _,_,x,_ in ll]):.3f}  anyAUC {auc:.3f} anyBrier {brier:.4f}  Inspire top3 {np.mean(top3['Inspire']):.2f}  mean top3 {np.mean([np.mean(v) for v in top3.values()]):.3f}")
    print(f"   Inspire>=20% teams n={len(I)}: said Inspire {I[:,2].mean():.2f} got {I[:,3].mean():.2f} | said other award {I[:,0].mean():.2f} got {I[:,1].mean():.2f}")
    edges=[0,.2,.3,.4,.5,.65,.8,1.01]
    print("   any calib", [(round(float(A[(A[:,0]>=lo)&(A[:,0]<hi),0].mean()),2),round(float(A[(A[:,0]>=lo)&(A[:,0]<hi),1].mean()),2),int(((A[:,0]>=lo)&(A[:,0]<hi)).sum())) for lo,hi in zip(edges,edges[1:]) if ((A[:,0]>=lo)&(A[:,0]<hi)).sum()])
    return ll



def season_ll(evs,full,b,dv,T,year):
    out=[]
    for e,f in zip(evs,full):
        if e["season"]!=year: continue
        teams=f["teams"]; idx={t:i for i,t in enumerate(teams)}; given=[a for a in AW if a in f["rows"]]
        if not given: continue
        W=np.zeros((len(teams),len(given)))
        for j,a in enumerate(given):
            tl,X,_=f["rows"][a]; z=X@(b+dv[AW.index(a)]); z=z if a=="Inspire" else z*T; w=np.exp(z-z.max())
            for t,x in zip(tl,w): W[idx[t],j]=x
        global rng; rng=np.random.default_rng(zlib.crc32(f"{year}/{teams[:3]}".encode()))
        P=marg_seq(W,list(range(len(given))))
        out+=[math.log(max(P[idx[f["firsts"][a][0]],j],1e-4)) for j,a in enumerate(given)]
    return np.mean(out)

def run(S0):
    evs=build("seq",False); full=build(False,False); ll=[]; A=[]
    for Y in (2023,2024,2025):
        b,dv=fit([e for e in evs if e["season"]<Y],6)
        for e,f in zip(evs,full):
            if e["season"]!=Y: continue
            teams=f["teams"]; idx={t:i for i,t in enumerate(teams)}; given=[a for a in AW if a in f["rows"]]
            if not given: continue
            W=np.zeros((len(teams),len(given)))
            for j,a in enumerate(given):
                tl,X,_=f["rows"][a]; z=X@(b+dv[AW.index(a)]); w=np.exp(z-z.max())
                for t,x in zip(tl,w): W[idx[t],j]=x
            sig=np.array([S0/math.sqrt(1+f["seen"].get(t,0)) for t in teams])
            global rng; rng=np.random.default_rng(zlib.crc32(f"{Y}/{teams[:3]}".encode()))
            P=marg_seq(W,list(range(len(given))),sig)
            ll+=[math.log(max(P[idx[f["firsts"][a][0]],j],1e-4)) for j,a in enumerate(given)]
            win={idx[f["firsts"][a][0]] for a in given}; A+=[(P[i].sum(), i in win) for i in range(len(teams))]
    A=np.array(A,float); edges=[0,.2,.3,.4,.5,.65,.8,1.01]
    cal=[(round(A[(A[:,0]>=lo)&(A[:,0]<hi),0].mean(),2),round(A[(A[:,0]>=lo)&(A[:,0]<hi),1].mean(),2),int(((A[:,0]>=lo)&(A[:,0]<hi)).sum())) for lo,hi in zip(edges,edges[1:]) if ((A[:,0]>=lo)&(A[:,0]<hi)).sum()]
    print(f"sigma0 {S0}: logloss {-np.mean(ll):.4f}  calib {cal}")
for S0 in (0,.25,.5,.75,1,1.5): run(S0)
