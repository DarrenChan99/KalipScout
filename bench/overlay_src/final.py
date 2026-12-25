import json
d=json.load(open('built.json'))
# read by eye off each results screen: (score, hive points)
res={'2EDHhlj1vQk':((55,44),(23,6)),'495akYrSr2U':((124,46),(53,44)),'AS1vn-KhBJs':((25,10),(52,22)),'EUdBXBLy7No':((19,8),(35,24)),'K5YZrcz5puc':((14,8),(65,22)),'ODtK3hITpC4':((16,8),(21,6)),'Y6uT5ziHRJY':((59,40),(30,22))}
d['495akYrSr2U']['match']='Qualification 23'
for t in d['DnMONDSvPd8']['blue']['tips']: t['hive_t']=113.4; t['hive_t_by_eye']=True
for v,x in d.items():
    for i,a in enumerate(('red','blue')):
        z=x[a]; z.pop('live_score_at_end')
        extra=[m['hive_t'] for m in z.get('not_on_overlay',[])]
        z['overlay_count']={'auto':z.pop('auto'),'teleop':z.pop('teleop')}
        z['final_tips']={'auto':z['overlay_count']['auto']+sum(t<38 for t in extra),'teleop':z['overlay_count']['teleop']+sum(t>=38 for t in extra)}
        if v in res:
            s,h=res[v][i]; n=sum(z['final_tips'].values()); assert h//20==n and (h-20*n)%2==0,(v,a); z['results_screen']={'final_score':s,'hive_points':h}
        z['final_score']=z['official']['final_score'] if 'official' in z else z['results_screen']['final_score'] if v in res else None
        if 'official' in z:
            o=z['official']; got=(z['final_tips']['auto'],z['final_tips']['teleop'])
            if got!=(o['auto_tips'],o['teleop_tips']): print('differs from official',v,a,got,o)
            z['leave'],z['auto_park']=o['leave'],o['auto_park']
        else: z['leave'],z['auto_park']=z['overlay_marks']['leave'],z['overlay_marks']['auto_park']
note={
 'times':'Seconds from match start on the overlay clock (0 = AUTO, 38 = TELEOP, 158 = end). Video time = start + t.',
 't':'When the count changed on the overlay (read 5 times a second, so 0 to 0.2 s late). The scorekeeper presses it: 1.6 s before to 7.5 s after the hive swings.',
 'hive_t':'When the hive itself is halfway through its swing in the picture, about +/-0.5 s. Use this one to score vision.',
 'final_tips':'Overlay count plus not_on_overlay. Auto = before 38 s.',
 'leave, auto_park':'[upper team, lower team] as listed in teams. From FTCScout where the event is there, otherwise the overlay marks.',
 'camera':'Hive pictures run 0.15 to 0.4 s behind the overlay clock in the 3 videos measured (l5GS25HqDsw, _QItZOVxcmI, Bz11dcEFGw8).',
 'left_out':{'teleop park':'not on the overlay','balls left in the cell, flower and garden points':'only in the final score','final_score null (k-mSVM3Foos, zTEYuu9a0y4)':'the video shows no results screen and the event is not on FTCScout','live score at the end':'not final and sometimes wrong for a moment: 495akYrSr2U blue read 103, the result was 53'},
 'duplicate':'OWhxMzci9P4 and ZF7t8ZZcsHQ are the same match. Count it once.'}
out={'about':note,'videos':d}
s=json.dumps(out,indent=1)
import re
s=re.sub(r'\{\s*("t": [^{}]*?)\s*\}',lambda m:'{'+re.sub(r'\s+',' ',m[1])+'}',s); s=re.sub(r'\[\s*((?:[\d.\-]+|true|false)(?:,\s*(?:[\d.\-]+|true|false))*)\s*\]',lambda m:'['+re.sub(r'\s+',' ',m[1])+']',s)
assert json.loads(s)==out; open('/Users/darren/kalipscout-vision/bench/overlay_truth.json','w').write(s+'\n')
T=[t for v,x in d.items() if v!='OWhxMzci9P4' for a in('red','blue') for t in x[a]['tips']]
import statistics as S
L=sorted(round(t['t']-t['hive_t'],1) for t in T); print(len(d),len(T),'lag',S.median(L),L[0],L[-1],'p5',L[int(.05*len(L))],'p95',L[int(.95*len(L))],'within1',sum(abs(x)<=1 for x in L)/len(L),'>3',sum(x>3 for x in L),'neg',sum(x<0 for x in L))
