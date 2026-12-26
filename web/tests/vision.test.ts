import test from "node:test";
import assert from "node:assert/strict";
import { applyCorrections, boardNote, covers, likely, marks, matchJob, newest, running, needsCheck, subject, told, trail, viewNote,
  type Moment, type Reviewed, type StreamMatch, type StreamResult, type VideoJob } from "../lib/vision.ts";
import type { Slot } from "../lib/types.ts";

const events: Moment[] = [
  { id: "a", kind: "score", alliance: "red", slot: null, t: 2, conf: .55 },
  { id: "b", kind: "tip", alliance: "blue", slot: null, t: 2, conf: .91 },
  { id: "c", kind: "score", alliance: "red", slot: "R1", t: 3, conf: .83 },
];

test("scores and tips include the current instant, preserve unknowns and rewind", () => {
  const now = running(events, 2);
  assert.equal(now("red","score").length,1);
  assert.equal(now("red","score",null).length,1);
  assert.equal(now("red","score","R1").length,0);
  assert.equal(now("blue","tip").length,1);
  assert.equal(running(events,1)("red","score").length,0);
});

test("corrections change credit and counts without editing the result", () => {
  const edited = applyCorrections(events, { a: { action: "assign", slot: "R2" }, b: { action: "accept" }, c: { action: "wrong" } });
  const now = running(edited,3);
  assert.equal(now("red","score","R2").length,1);
  assert.equal(now("red","score").length,1);
  assert.equal(now("red","score",null).length,0);
  assert.equal(events[0].slot,null);
  assert.equal(running(applyCorrections(events,{}),3)("red","score").length,2);
});

test("linked launch follows score reassignment without accepting the launch or changing sides", () => {
  const pair: Moment[] = [
    { ...events[0], kind: "launch", id: "start", shot_id: "1" },
    { ...events[0], shot_id: "1" },
  ];
  const credited = applyCorrections(pair,{ a: { action:"assign",slot:"R2" } });
  assert.equal(credited[0].slot,"R2");
  assert.equal(credited[0].correction,undefined);
  assert.equal(credited[1].slot,"R2");
  assert.equal(applyCorrections(pair,{ a: { action:"assign",slot:"B1" } })[1].slot,null);
});


test("a ball needs a check when Vision flags it, or on older results when its shooter or read is weak", () => {
  const [weak,sure,good] = events;
  assert.deepEqual([weak,sure,good].map(needsCheck),[true,false,false]);
  assert.equal(needsCheck({ ...weak, conf:.95 }),true);
  assert.equal(needsCheck({ ...weak, review:false }),false);
  assert.equal(needsCheck({ ...good, review:true }),true);
  assert.equal(needsCheck({ ...good, review:true, correction:{ action:"accept" } }),false);
});

test("a robot's path breaks where it was out of view and ends exactly at the current time", () => {
  const samples: [number,number,number][] = [[0,0,0],[.2,2,0],[.4,4,0],[5,50,0],[5.2,52,0]];
  assert.deepEqual(trail(samples,0,9).lines,[[[0,0],[2,0],[4,0]],[[50,0],[52,0]]]);
  const moving = trail(samples,.1,.3);
  assert.equal(moving.lines.length,1);
  assert.ok(Math.abs(moving.at!.x-3) < 1e-9 && moving.at!.seen);
  assert.deepEqual(trail(samples,1,3),{ lines:[], at:{ x:4, y:0, seen:false } });
  assert.equal(trail(samples,-5,-1).at,undefined);
});

test("hidden balls go to robots by their share of the seen ones", () => {
  const ball = (id: number, slot: Slot | null) => ({ id:String(id), t:id, kind:"score", alliance:"red", slot, conf:.7, inferred:!slot }) as Reviewed;
  const seen = [...Array(6).fill("R1"),"R2","R2"].map((s,i) => ball(i,s));
  const hidden = Array.from({ length:10 },(_,i) => ball(20+i,null));
  const all = [...seen,...hidden];
  assert.equal(likely(all,all,"R1"),13); // 6 + 10 * 7/10
  assert.equal(likely(all,all,"R2"),5);
  assert.equal(likely(seen.slice(0,3),all,"R1"),3); // nothing hidden yet at this moment
  assert.equal(likely(hidden,[...hidden,...seen.slice(0,3)],"R1"),null);
  assert.equal(likely(all,[...all,...hidden],"R1"),null); // 8 of 28 have a shooter: a guess, not an estimate
});

test("rejecting a tip takes the hidden balls it stood for with it", () => {
  const tip: Moment = { id:"tip-red-9", kind:"tip", alliance:"red", slot:null, t:9, conf:.9 };
  const ball = (id: string, of: string | null): Moment => ({ id, kind:"score", alliance:"red", slot:null, t:8, conf:.7, inferred:true, tip:of });
  const left = running(applyCorrections([tip, ball("a","tip-red-9"), ball("b","tip-red-50"), ball("c",null)], { "tip-red-9":{ action:"wrong" } }), 60);
  assert.deepEqual(left("red","score").map(e => e.id), ["b","c"]);
  assert.equal(left("red","tip").length, 0);
});

const found = (more: Partial<StreamMatch> = {}): StreamMatch =>
  ({ start:8840.5, match:"Q12", id:12, teams:[36546,20515,0,32272], extra:null, named_by:"teams", stopped:false, ...more });
const streamJob: VideoJob = { id:"s1", title:"Livestream", status:"done", source:"youtube", kind:"stream", url:"https://www.youtube.com/watch?v=cqFq4RJTydw" };
const listed = (m: StreamMatch): StreamResult => ({ youtube_id:"cqFq4RJTydw", event:{ code:"USUTSAQ", name:"Beehive Qualifier" }, matches:[m] });

test("a match from a livestream carries its start, known teams and official id", () => {
  assert.deepEqual(matchJob(streamJob,listed(found({ skips:[[8926,37.2]] })),0), {
    source:"youtube", url:streamJob.url, stream:"s1", n:0, section:8840.5, title:"Q12 · Beehive Qualifier",
    teams:{ R1:"36546", R2:"20515", B2:"32272" }, event:"USUTSAQ", official:12, lost:37, gap:76 });
});

test("only a start that counted is compared with the official result", () => {
  for (const m of [found({ extra:"started again" }), found({ match:null, id:null, teams:null, extra:"before the first match: practice?" })])
    assert.equal("official" in matchJob(streamJob,listed(m),0),false);
  const unnamed = matchJob(streamJob,{ ...listed(found({ match:null, id:null, teams:null })), event:null, title:"Day 1" },0);
  assert.deepEqual([unnamed.title,unnamed.event,unnamed.teams],["#1 · Day 1",undefined,undefined]);
});

test("a match only shows marks for what is unusual about it", () => {
  const short = (m: StreamMatch) => marks(m).map(x => x.short);
  assert.deepEqual(short(found()),[]);
  assert.deepEqual(short(found({ skips:[[8926,20],[8950,17.4]] })),["Unreliable after 1:16"]);
  assert.deepEqual(short(found({ extra:"started again", stopped:true })),["Restarted","Stopped"]);
  assert.deepEqual(short(found({ match:"M3 (2)" })),["Replay"]);
  assert.deepEqual(short(found({ match:null, extra:"not on the schedule" })),["Not on schedule"]);
});

test("a match tried again shows its newest job", () => {
  const j = (id: string, n: number, created: number): VideoJob => ({ ...streamJob, id, n, created });
  assert.deepEqual([...newest([j("new",0,9),j("old",0,2),j("other",3,1)])].map(([n,x]) => [n,x.id]),[[0,"new"],[3,"other"]]);
});

test("differences to the official result name their alliance or team", () => {
  assert.deepEqual(subject("red tips in AUTO"),{ side:"red", team:null, what:"Tips in AUTO" });
  assert.deepEqual(subject("8400 left the wall"),{ side:null, team:"8400", what:"Left the wall" });
  assert.deepEqual([told(0),told(false),told(true)],["0","No","Yes"]);
});

test("the heading names what the stream covers, not what the event had on other days", () => {
  const day2 = { ...listed(found({ match:"Q14", id:14 })), official:2 };
  day2.matches.unshift(found({ match:null, id:null, extra:"before the first match: practice?" }),found({ match:"Q14", id:14, extra:"started again" }));
  day2.matches.push(found({ match:"M6", id:26001 }));
  assert.equal(covers(day2),"Q14 to M6, 2 matches · None missing");
  assert.equal(covers({ ...day2, official:3, missing:["M5"] }),"Q14 to M6, 2 matches · Played but not found: M5");
  assert.match(covers({ ...listed(found({ match:null, id:null })), event:null }),/^1 match\. No official schedule/);
});

test("camera changes and the scoreboard each get one line, and only when there is something to say", () => {
  assert.equal(viewNote({ cuts: 9, usable: .61, robots: .25 }),"Camera changes 9 times. Hives were visible 61% of the match, robots 25%.");
  assert.equal(viewNote({}),null);
  assert.match(boardNote({ red: { tips: [{ t: 12 }] }, blue: { tips: [] } })!,/^Scoreboard in the video: 1 red tips?, 0 blue\./);
  assert.equal(boardNote({ red: { tips: null }, blue: { tips: [] } }),null);
});
