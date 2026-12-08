/* ---------------- schedule engine ---------------- */
// The rule sequence (bridge, 6-week cycles, rule deloads/retests). `from` resumes it
// after the locked weeks: {c, w} continues cycle c at week w; phase 'rule' means
// cycle c just finished and its deload/retest check comes next; phase 'recovery' means
// week w of cycle c is done and the 3-1-3-1 recovery week it earns comes next.
function* ruleSeq(p,from){
  /* A coach-built plan is its own run of weeks (04g-coach-plan.js): no bridge, no wave,
     no rule deload or retest unless the coach wrote one in. It starts again from its
     first week if it ends with nothing lined up after it. */
  if(coachPlanOn(p)){ const n=cpLen(p.coachPlan); for(let w=from&&from.cw?from.cw:1;;w++) yield {kind:'coach',w:((w-1)%n)+1}; }
  /* A linear-progression program is a single open-ended run. There is no cycle to
     bridge into and no wave to recover from, and cycleWeeks() is Infinity, so the
     loop below never reaches a deload, a retest or a second cycle. */
  const lp=lpOn();
  let c=1,w=1,ruleFirst=false,recFirst=false;
  if(from){c=from.c;w=from.w||1;ruleFirst=from.phase==='rule';recFirst=from.phase==='recovery'} else if(p.bridge&&!lp) yield {kind:'bridge'};
  // Ageless Athlete's 3-1-3-1: a recovery week after every third training week, so a
  // six-week block takes eight. "Notice that it now takes eight weeks to complete what
  // was normally a six-week Operator/Zulu block. That's not a worry because we are in
  // no hurry on the journey to lifelong excellence."
  const r313=!!p.recovery313&&!lp;
  for(;;c++,w=1){
    if(!ruleFirst) for(const n=cycleWeeks();w<=n;w++){
      // Resuming straight after a locked third or sixth week: that week has been
      // trained, so it is not handed out again, but its recovery week still is.
      if(recFirst) recFirst=false; else yield {kind:'cycle',cycle:c,w};
      // No `after` on a recovery week: it sits inside the cycle, so replaying a frozen
      // one must not advance the resume point to the next cycle.
      if(r313&&w%3===0) yield {kind:'recovery',cycle:c,afterW:w};
    }
    ruleFirst=false;
    const t=+p.testEvery>0&&c%+p.testEvery===0, d=+p.deloadEvery>0&&c%+p.deloadEvery===0;
    if(t&&!p.skips['test@'+c]) yield {kind:'test',after:c,rule:'test@'+c};
    // The recovery weeks are the back-off, so a rule deload on top of them is the one
    // thing the book is arguing against.
    else if(d&&!r313&&!p.skips['deload@'+c]) yield {kind:'deload',after:c,rule:'deload@'+c};
  }
}
let wcache={v:-1,list:[]};
function weeks(minIdx){
  const need=Math.max(minIdx||0, idxOf(todayStr())+160, 60);
  if(wcache.v===planV&&wcache.list.length>need) return wcache.list;
  // Past weeks are locked in plan.frozen (see freezePast), so settings changes only
  // re-plan from the current week on. Locked weeks form a prefix from the start date.
  const out=[], fz=plan.frozen||{}; let g=null, m=plan.startMonday, cw=0, lastC=0, resume=null, bbLeft=0, bbVer='standard';
  /* Where the rules pick up after the locked weeks. A locked third or sixth week under
     3-1-3-1 resumes at its recovery week, and a locked recovery week at the week after.
     Until 3.84 a locked cycle week always resumed at the next cycle week, and since the
     week you are in is locked as soon as it starts, the recovery week after it was
     skipped every time: Plan showed 3-1-3-1 ahead and the calendar never delivered one. */
  const r313=!!plan.recovery313&&!lpOn();
  const afterCycleWeek=(c,w)=>w<cycleWeeks()?{c,w:w+1}:{c,phase:'rule'};
  for(let i=0;i<=need+10;i++){
    let wk;
    if(!g&&fz[m]){
      wk=Object.assign({},fz[m],{locked:true});
      if(wk.kind==='bb'&&wk.w<bbLen(wk.ver)){bbVer=wk.ver||'standard';bbLeft=bbLen(bbVer)-wk.w}
      if(!wk.inserted) resume=wk.kind==='coach'?{cw:(+wk.w||0)+1}:wk.kind==='bridge'?{c:1,w:1}
        :wk.kind==='cycle'?(r313&&wk.w%3===0?{c:wk.cycle,w:wk.w,phase:'recovery'}:afterCycleWeek(wk.cycle,wk.w))
        :wk.kind==='recovery'?(resume&&resume.phase==='recovery'?afterCycleWeek(resume.c,resume.w):resume)
        :wk.after?{c:wk.after+1,w:1}:resume;
    } else {
      if(!g) g=ruleSeq(plan,resume);
      const ins=plan.inserts[m];
      if(bbLeft>0){ wk={kind:'bb',w:bbLen(bbVer)-bbLeft+1,ver:bbVer,inserted:true}; bbLeft--; }
      else if(ins==='bb'){ bbVer=((plan.bbVer||{})[m])||'standard'; wk={kind:'bb',w:1,ver:bbVer,inserted:true}; bbLeft=bbLen(bbVer)-1; }
      else if(ins) wk={kind:ins,inserted:true}; else wk=g.next().value;
    }
    wk=Object.assign({},wk,{monday:m,idx:i});
    if(wk.kind==='cycle'){if(wk.plyoIdx==null)wk.plyoIdx=cw;cw=wk.plyoIdx+1;lastC=wk.cycle}
    if(wk.kind==='bb'&&wk.rx==null){
      const i=wk.ver==='mass'?-1:(wk.ver==='strength')?wk.w-1:wk.w-6;   // which lifting week of the block, or none
      if(i>=0){const W=waveOf(); wk.rx=clone(W[Math.min(i,W.length-1)])}
    }
    if(wk.refCycle==null) wk.refCycle=wk.after||lastC||1;
    out.push(wk); m=addDays(m,7);
  }
  // for tests/inserts, find the cycle that follows
  for(let i=out.length-1,next=null;i>=0;i--){ if(out[i].kind==='cycle'&&out[i].w===1) next=out[i].cycle; out[i].nextCycle=next; }
  wcache={v:planV,list:out}; return out;
}
function idxOf(date){return Math.floor((D(mondayOf(date))-D(plan.startMonday))/(7*864e5))}
function weekOf(date){const i=idxOf(date);if(i<0)return null;return weeks(i+10)[i]}
function wkRx(wk){
  if(wk.rx) return wk.rx;
  if(wk.kind!=='cycle') return plan.deload;
  // Clamped rather than indexed: an open-ended program runs one entry for ever, and
  // every other template's cycle is exactly as long as its wave anyway.
  const W=waveOf(); return W[Math.min(wk.w-1,W.length-1)];
}
// TB2's Easy Week Principle: every third week the conditioning load comes down, and it is
// meant to land on the strength wave's 90-95% weeks so the heavy lifting gets the energy.
// In a six-week wave those are weeks 3 and 6, which is exactly `tier()==='heavy'`.
function easyCondWeek(date){const wk=date?weekOf(date):null;return !!(wk&&wk.kind==='cycle'&&tier(+wkRx(wk).p)==='heavy')}
// Lock every week that has fully passed: its type, cycle/week, prescription and Lift 3
// picks. A cycle whose last week is locked also gets its maxes locked.
function freezePast(){
  const cur=idxOf(todayStr()); if(cur<0) return false;
  const list=weeks(cur+2), fz=plan.frozen||(plan.frozen={}), lm=plan.lockedMax||(plan.lockedMax={});
  let changed=false;
  // Up to and including the week you are in. A week already under way has told you what
  // it is, and changing the deload or retest spacing should not turn it into something
  // else on the Wednesday. Its *prescription* is deliberately not frozen while it is
  // current: Setup promises the wave and your maxes apply from this week on, and they do.
  for(let i=0;i<=cur&&i<list.length;i++){
    const wk=list[i], now=i===cur, f0=fz[wk.monday];
    if(f0&&!f0.soft) continue;                 // already history, and stays as it was
    if(f0&&now) continue;                      // soft and still current: leave it loose
    // Everything else gets written: a week not frozen at all, and — the case this used
    // to miss — a week that was held loosely while it was current and has now passed.
    // That one only ever had `soft` cleared, so it never gained the prescription stamp
    // a hard freeze adds, and went on following today's plan instead of what was done.
    const f={kind:wk.kind};
    for(const key of ['cycle','w','after','afterW','rule','inserted','plyoIdx','refCycle','ver']) if(wk[key]!=null) f[key]=wk[key];
    if(now) f.soft=true;                       // identity only; the numbers still follow
    else if(wk.kind==='cycle'||wk.kind==='deload'||(wk.kind==='bb'&&wk.rx)){f.rx=clone(wkRx(wk));f.tpl=stemplKey();f.cpr=cprotoKey();f.l3={};for(const sl of [0,2]) f.l3[sl]=l3Auto(addDays(wk.monday,sl))
      // What Black recommended, kept: a past week must not follow today's cluster.
      if(hicRecOn(wk)) f.recs=recWeek(wk.monday).slots.map(x=>x.f)}
    // A coach-built week keeps the days it was trained as, so a later revision of the plan
    // does not rewrite them.
    else if(wk.kind==='coach'&&cpWeek(wk)) f.cw=clone(cpWeek(wk));
    fz[wk.monday]=f; changed=true; planV++;
  }
  const curMon=list[cur]&&list[cur].monday;
  // A cycle's maxes lock once its last week is done. Which week is last comes from the
  // wave that week ran, not from a hardcoded six: a template can have a shorter one.
  for(const [mon,f] of Object.entries(fz)) if(f.kind==='cycle'&&!lpOn(f.tpl)&&f.w===waveOf(f.tpl).length&&!lm[f.cycle]&&mon<curMon){
    const mx=maxFor(f.cycle), o={}; for(const k of LK) if(mx[k]) o[k]=mx[k].v; lm[f.cycle]=o; changed=true; planV++;
  }
  if(changed) queueWrite('plan/main',()=>plan);
  return changed;
}
let mcache={v:-1,m:{}};
// How many sets the + button will go to: the book's ten, or higher if the wave says so.
function SETCAP(r){return Math.max(10,r.sMax)}
// Add or drop one set for a lift on a single day. The lift card and the full-screen stepper
// both come through here, so the ceiling and the don't-strand-a-ticked-set guard live once.
function addSet(k,delta,date){
  const d=date||sel, wk=weekOf(d); if(!wk) return false;
  const r=rx(wk,k,d), L=lg(d), cur=Math.max(0,+(((L.lifts||{})[k]||{}).extra)||0);
  if(delta>0){ if(r.sMax>=SETCAP(r)) return false }
  else if(!cur||(((L.lifts||{})[k]||{}).sets||[])[r.sMax-1]) return false;
  setLog(d,'lifts.'+k+'.extra',Math.max(0,cur+delta));
  return true;
}
function maxFor(c){
  if(mcache.v!==planV) mcache={v:planV,m:{}};
  if(mcache.m[c]) return mcache.m[c];
  const o=(plan.cycleMaxes||{})[c]||{}, lk=(plan.lockedMax||{})[c]||{}, prev=c>1?maxFor(c-1):null, r={};
  for(const k of LK){
    if(o[k]!=null&&o[k]!=='') r[k]={v:+o[k],src:'set'};
    else if(lk[k]!=null) r[k]={v:+lk[k],src:'lock'};
    else if(c===1) r[k]=plan.maxes[k]!=null&&plan.maxes[k]!==''?{v:+plan.maxes[k],src:'base'}:null;
    else r[k]=prev[k]?{v:prev[k].v+(+plan.inc[k]||0),src:'proj'}:null;
  }
  return mcache.m[c]=r;
}
/* What a lift is prescribed on a given day.

   Operator, Fighter and Zulu run one prescription for the whole week, which is what the
   wave is. Tactical Barbell III does not: its tables are per day and sometimes per lift
   — Fighter HT's deadlift day diverges from week 2 on, and Specificity alternates
   max-strength days against hypertrophy days inside one week. So the template gets first
   refusal, and the wave is the answer when it declines.

   A frozen week pins the wave entry it ran (`wk.rx`) and the template it ran under
   (`wk.tpl`), and a template's own table is a pure function of the week number, so
   history stays reproducible without storing a prescription per day. */
function dayRx(wk,k,date){
  if(wk.kind==='coach'||(exDayOn(date)&&cpLiftItem(date,k))) return cpRx(wk,k,date);
  const T=STEMPL[wk.tpl]||stemplOf();
  // `day` is set only by composeSlot, so only a composed week can reach the table. A
  // deload, a retest or a Base Building week writes its own layout and keeps its own
  // numbers without needing to be named here.
  if(typeof T.rx==='function'){
    const dp=dayPlan(date);
    // `own` says the template set this deliberately, so the generic deadlift rule below
    // leaves it alone: on Fighter HT the deadlift day *is* five sets of eight.
    if(dp&&dp.day){ const v=T.rx(wk,dp.day,k); if(v) return Object.assign({},v,{own:true}) }
  }
  return wkRx(wk);
}
function rx(wk,k,date){
  let s,r,p,c;
  const d=date||sel;
  const v=dayRx(wk,k,d);s=+v.s;r=+v.r;p=+v.p;c=wk.kind==='cycle'?wk.cycle:wk.refCycle;
  // Operator I/A lets the lifter choose the volume: a wave entry can carry `sMax`, a
  // ceiling above the prescribed sets. `s` stays what the program asks for; the sets from
  // s+1 to sMax are yours to take or leave on the day. Deadlift is the standard template's
  // own version of the same idea -- one set required, up to three -- so it goes through
  // here too rather than being special-cased by every caller.
  let sx=v.sMax!=null&&+v.sMax>s?+v.sMax:s;
  if(k==='dead'&&!v.own){ s=1; sx=wk.kind==='cycle'?3:1 }
  // ...and a set added on the day widens it further, for this session only. Setup declares
  // the program's intent; this is the lifter deciding in the gym, which is the half of
  // Operator I/A that actually matters.
  sx+=Math.max(0,+(((lg(d).lifts||{})[k]||{}).extra)||0);
  /* A linear progression has no max behind it: the working weight is the program, and
     it is folded forward out of what you have logged. Same escape hatch as `top`
     below -- the prescription says the percentage does not apply, and the weight
     comes from somewhere else. */
  const lp=!!v.lp;
  const m=lp?null:(VARS[k]?varMax(k,c,d):maxFor(c)[k]);
  // No percentage at all on an LP day, and the tier is said outright rather than
  // inferred from one: every session is the same weight class as the last.
  return {s,sMax:sx,r,p:lp?null:p,c,m,w:lp?lpWeight(k,d):(m?loadFor(k,m.v,p,d):null),t:lp?'mid':(wk.kind==='cycle'||wk.kind==='coach'?tier(p):'light'),vr:VARS[k]?varOf(k,d):null,
    lp,amrap:!!v.amrap,note:v.note||null,
    // Back "Break" works up to a best set for the day rather than off a percentage,
    // and its down sets are a percentage of that set, not of a 1RM.
    top:!!v.top,down:v.down||null,downPct:v.downPct||null};
}
// The slot is what the program prescribes; the weekday is just when you do it.
/* ---------------- where a session actually happens ----------------

Until 3.48 a week was a permutation: `plan.order[monday]` held seven slots in seven
days, one each. That made a straight move impossible to express. Asking for Tuesday's
session on Thursday could only ever mean "and Thursday's on Tuesday", or "shuffle four
days so it fits" -- which is why every move came back as something the person had not
asked for, and why a day that was already full had to refuse.

A session is now an item with a date. It is identified by the week it belongs to and
its slot in that week's template, and `plan.at` records the ones that have been moved:

    plan.at["2026-10-19:1"] = "2026-10-22"     Tuesday's session, done on Thursday

Nothing else moves, ever. A day holds however many sessions point at it -- none, one,
four. Rest is the absence of a session rather than a slot of its own, so moving the
last session off a day leaves a rest day behind with no bookkeeping. A date anywhere is
allowed, including another week: losing Friday and picking it up on Monday is the
commonest thing that happens to a training week.

The cost is that nothing is bijective any more, so anything that used to assume one
session per day has to say which it means. `dayPlan` answers "the main one", which is
what almost every caller wanted; `dayPlans` answers "all of them". */
function atMap(){ const m=plan.at; return m&&typeof m==='object'?m:{} }
function sessId(monday,slot){ return monday+':'+slot }
function isDateStr(v){ return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v) }
/* `addDays(monday,slot)` is a session's *home*: where it would be if nothing had been
   moved, and the date everything about what the session IS is computed from. `dow(home)`
   is the slot, which is why `slotOf` can fall back to the weekday and still be right.
   `slotDate` is where it actually happens. Keep the two straight: a Lift 3 rotation read
   off the date it was moved to would change the session by moving it. */
/* A standing move (3.108): a session moved to another day of its week, every training
   week of the program, not one week. Asked 2026-11-15: "In my next cycle (Fighter) can
   you move the Friday E session to Saturday and the Saturday SE session to Friday?" and
   the app could only do it a week at a time. `plan.weekOrder` is a list of {from, map},
   map being session -> weekday; the latest whose `from` is not after the week wins, so a
   change from here on leaves the weeks before it as they were. Cycle weeks only: a
   test, deload or Base Building week has its own layout, and the book's reasons for it.
   Keyed by the session, not the day: 's1' is the first lifting day, 'c3' the third
   conditioning session. Green lays a HIC week out differently from an E week, so "the
   SE" is on a different weekday from one week to the next, and a move by weekday would
   move a different session every other week. */
function weekKeys(wk){
  if(!wk||wk.kind!=='cycle') return [];
  if(wk._keys) return wk._keys;
  const T=STEMPL[wk.tpl]||stemplOf(), P=CPROTO[wk.cpr]||cprotoOf();
  const cs=(typeof P.sessions==='function'?P.sessions(wk):P.sessions)||[], sd=tplDays(T,wk);
  let si=0, ci=0;
  return wk._keys=weekShape(P.noStrength?[]:tplSlots(T,wk,sd),cs).map(r=>r==='S'||r==='SC'?'s'+(++si):r==='C'?'c'+(++ci):null);
}
function slotKey(monday,slot){ return weekKeys(weekAt(monday))[slot]||null }
function weekOrderAt(monday){
  const L=Array.isArray(plan.weekOrder)?plan.weekOrder:[]; let m={};
  for(const e of L) if(e&&isDateStr(e.from)&&e.from<=monday&&e.map&&typeof e.map==='object') m=e.map;
  return m;
}
function standingDow(monday,slot){
  const k=slotKey(monday,slot); if(!k) return null;
  const v=weekOrderAt(monday)[k]; return v>=0&&v<7&&+v!==slot?+v:null;
}
/** The date a slot's session happens on: its own day unless it has been moved. */
function slotDate(monday,slot){
  const v=atMap()[sessId(monday,slot)]; if(isDateStr(v)) return v;
  const s=standingDow(monday,slot); return s==null?addDays(monday,slot):addDays(monday,s);
}
function sessMoved(monday,slot){ return isDateStr(atMap()[sessId(monday,slot)])&&slotDate(monday,slot)!==addDays(monday,slot) }
// Set where a session goes every week from `from` on. `home` true takes the move away.
function setStanding(from,key,d,home){
  if(!/^[sc]\d$/.test(key)) return false;
  mutatePlan(p=>{ const L=(Array.isArray(p.weekOrder)?p.weekOrder:[]).filter(e=>e.from<from);
    const map=Object.assign({},weekOrderAt(from)); if(home) delete map[key]; else map[key]=d;
    L.push({from,map}); p.weekOrder=L });
  return true;
}
// Where a standing move starts: the week you are looking at, unless it is under way and
// something in it is done, in which case next week, so nothing you logged moves.
function stdFrom(mon){
  const cur=mondayOf(realToday()); if(mon>cur) return mon;
  for(let i=0;i<7;i++){ const L=logs[addDays(cur,i)]; if(L&&(L.done||L.hic)) return addDays(cur,7) }
  return cur;
}
// The lined-up program's own layout, set before it starts (asked for the same day: "In
// my next cycle"). Kept on its queue item and applied from its first week.
function setStandingNext(key,d,home){
  const n=nextQueued(); if(!n) return false;
  const idx=(plan.nextPrograms||[]).indexOf(yrItems()[n.qi]); if(idx<0) return false;
  mutatePlan(p=>{ const q=p.nextPrograms.slice(), it=Object.assign({},q[idx]), m=Object.assign({},it.weekOrder);
    if(d==='all') for(const k of Object.keys(m)) delete m[k];
    else if(home) delete m[key]; else m[key]=d;
    it.weekOrder=m; q[idx]=it; p.nextPrograms=q });
  return true;
}
function clearStanding(from){ mutatePlan(p=>{ const L=(Array.isArray(p.weekOrder)?p.weekOrder:[]).filter(e=>e.from<from); L.push({from,map:{}}); p.weekOrder=L }); return true }
/** Every session that lands on this date, as {monday,slot,home}. */
function sessionsOn(date){
  const out=[], seen={};
  const add=(monday,slot)=>{ const id=sessId(monday,slot); if(seen[id]) return; seen[id]=1;
    out.push({monday,slot,home:addDays(monday,slot)}) };
  // Its own week's slots, minus any that have been moved away.
  const mon=mondayOf(date);
  if(idxOf(mon)>=0) for(let sl=0;sl<7;sl++) if(slotDate(mon,sl)===date) add(mon,sl);
  // Anything moved here from elsewhere, from any week.
  for(const [id,v] of Object.entries(atMap())){
    if(v!==date) continue;
    const i=id.lastIndexOf(':'); if(i<0) continue;
    const m=id.slice(0,i), sl=+id.slice(i+1);
    if(!isDateStr(m)||!(sl>=0&&sl<7)||idxOf(m)<0) continue;
    add(m,sl);
  }
  // Earliest home first, so a day that collected two reads in the order they were due.
  return out.sort((a,b)=>a.home<b.home?-1:a.home>b.home?1:a.slot-b.slot);
}
function moveSession(monday,slot,to){
  if(readOnly()||!isDateStr(to)||idxOf(monday)<0) return false;
  const id=sessId(monday,slot), home=addDays(monday,slot);
  mutatePlan(p=>{ const m=Object.assign({},atMap()); if(to===home) delete m[id]; else m[id]=to; p.at=m });
  return true;
}
function resetWeekPlacement(monday){
  mutatePlan(p=>{ const m=Object.assign({},atMap());
    for(let sl=0;sl<7;sl++) delete m[sessId(monday,sl)];
    p.at=m });
}
// Has anything in this week been moved, or anything moved into it?
function isReordered(monday){
  for(let sl=0;sl<7;sl++) if(sessMoved(monday,sl)) return true;
  for(const v of Object.values(atMap())) if(isDateStr(v)&&mondayOf(v)===monday) return true;
  return false;
}
// The slot a date's main session comes from, kept because a great deal of the app asks
// for it. Falls back to the day's own slot when the day is empty.
function slotOf(date){ const ss=sessionsOn(date); return ss.length?ss[0].slot:dow(date) }
// For adjacency: two strength days or two hard conditioning days must not touch.
function sessKind(dp){
  if(!dp) return 'other';
  if(dp.t==='lift'&&dp.half) return 'strength'+dp.half.toUpperCase();
  if(dp.t==='lift'||dp.t==='rm5'||dp.t==='test'||dp.t==='travel') return 'strength';
  if(dp.t==='hic') return dp.fmt==='liss'?'easy':'hic';
  // Base Building's week is two circuits with three days between them. Classed as
  // 'other' they were invisible to the adjacency rules and the Move tool would happily
  // put them back to back, which is the one arrangement Block I is built to avoid.
  if(dp.t==='se') return 'se';
  return 'other';
}
// Kinds that must not land on consecutive days. One list, used by the arranger and by
// the warning it shows, because when those two disagree the arranger silently wins.
/* What must not land on consecutive days.

   Only strength, and only the same session twice. That is the book's own principle
   for moving things around, stated as a principle: "It's not set in stone. As long as
   you adhere to the principles - one rest day. No back to back same sessions.
   Completed within 7 days." (TB1). Zulu's A and B are different sessions, which is why
   they carry their own kinds and are allowed to touch.

   Conditioning used to be in here and should never have been. TB II could not be
   plainer: "Your HIC and E can be done on any day, not just days 2, 4, and 6. You can
   do two days in a row, or whatever. As long as you're hitting your weekly minimums."
   Spreading them out is still the better default, so `weekShape` and `bestOrder` go on
   preferring it -- but preferring is not refusing, and the app was refusing. */
/* Whether a week's own layout puts two hard days of a kind together is checked by the
   tests, not the app: nothing refuses on it any more, since moving a session is the
   person's call. The check (`orderIssues` in test/oracles.js, with the lists of what
   clashes and what merely crowds) runs over every template and protocol, because a
   protocol that lays out a clashing week by default is a bug in the protocol. */
// Which weeks run plyos at all, and on which weekday. Attached in dayPlan rather than
// baked into a slot: a slot belongs to the arrangement of the week and gets shuffled by
// the Move tool, and plyos should not be shuffled with it. 0 = Monday.
function weekHasPlyo(wk){ return plan.plyoOn!==false&&!!wk&&['cycle','deload','travel'].includes(wk.kind) }
function plyoDow(monday){
  const o=(plan.plyoMove||{})[monday];
  const v=o!=null?+o:+plan.plyoDow;
  return (v>=0&&v<=6)?v:3;
}
function plyoMoved(monday){ return (plan.plyoMove||{})[monday]!=null }
/* One session a week or two.

   The plyo program this app follows says once a week, so two is the app's own addition
   and labelled as such wherever it appears. The case for it: the governing rule of the
   whole thing is that every rep is near-maximal, and fatigue builds inside a session
   long before it builds across a week. Half the contacts twice over is the same weekly
   work with fresher reps in it.

   The case against is tendon load, which is what the pull-back list is really about, and
   two landing days a week is two days of it. So the split halves the volume rather than
   doubling it — the week's contact target is unchanged and each session carries half. */
function plyoPerWeek(){ return +plan.plyoPerWeek===2?2:1 }
function plyoShare(){ return plyoPerWeek()===2?0.5:1 }
function plyoDow2(){
  const raw=plan.plyoDow2;
  if(raw==null||raw==='') return (plyoDowDefault()+3)%7;   // 72 hours on from the first
  const v=+raw; return (v>=0&&v<=6)?v:(plyoDowDefault()+3)%7;
}
// How far apart two days are on a seven-day loop, which is what decides whether the
// second session has had time to recover from the first.
function plyoGap(a,b){ const d=Math.abs(a-b); return Math.min(d,7-d) }
function plyoDowDefault(){ const v=+plan.plyoDow; return (v>=0&&v<=6)?v:3 }
// Every weekday this week has plyos on, first session first.
function plyoDows(monday){
  const a=[plyoDow(monday)];
  if(plyoPerWeek()===2&&plyoDow2()!==a[0]) a.push(plyoDow2());
  return a.sort((x,y)=>x-y);
}
/* Picking plyo days from one row of seven.

   Both chosen days stay lit, numbered in the order the week runs them. Tapping a day
   that is already chosen does nothing — you cannot have fewer sessions than you asked
   for — and tapping a new one replaces whichever you picked longer ago, so the pair
   slides along rather than needing a "which one am I setting" control. */
function plyoPick(days,per,d){
  const cur=days.filter(v=>v>=0&&v<=6);
  if(cur.includes(d)) return cur.slice();
  if(per!==2) return [d];
  return cur.length<2?[...cur,d]:[cur[1],d];
}
// Plyos are not part of a session, so they move on their own. Picking a day for one week
// overrides the usual day for that week only; picking the usual day again clears it.
// Weeks that have gone by are left alone, and so are days already past in this week.
function plyoDayOpen(monday,d){
  const t=realToday(), curMon=mondayOf(t);
  if(monday<curMon) return false;
  if(monday===curMon&&d<dow(t)) return false;
  return true;
}
function setPlyoDay(monday,d){
  d=+d; if(!(d>=0&&d<=6)) return false;
  if(!weekHasPlyo(weekOf(monday))) return false;
  if(!plyoDayOpen(monday,d)) return false;
  mutatePlan(p=>{
    const m=Object.assign({},p.plyoMove||{});
    if(d===(+p.plyoDow>=0&&+p.plyoDow<=6?+p.plyoDow:3)) delete m[monday]; else m[monday]=d;
    p.plyoMove=m;
  });
  return true;
}
/* Lifting, conditioning, or neither. The only ordering rule the books give for two
   sessions on one day is that the lifting comes first, so this is what decides it. */
function stackKindOf(dp){
  const k=sessKind(dp);
  if(/^strength/.test(k)) return 'lift';
  if(k==='hic'||k==='easy'||dp.t==='se') return 'cond';
  return 'rest';
}
/* Every session on a date, in the order they should be done: lifting first, which is
   the only ordering the book asks for when two share a day. Each carries where it came
   from, so a session sitting on a day that is not its own can say so and be put back.
   A date with nothing on it returns an empty list, and that is what a rest day is. */
function dayPlans(date){
  const out=[];
  for(const {monday,slot,home} of sessionsOn(date)){
    const wk=weekAt(monday); if(!wk) continue;
    const dp=dayPlanSlot(home,slot);
    if(!dp||dp.t==='off'||dp.t==='pre') continue;      // a rest slot is not a session
    // Namespaced: a travel day already has its own `slot` ('day3'), and quietly
    // overwriting it moved the mobility block off the hinge day.
    // A standing move is the week's layout, not a one-off, so it is not marked moved.
    out.push(Object.assign({},dp,{sess:{monday,slot,home},moved:home!==date&&sessMoved(monday,slot),standing:home!==date&&!sessMoved(monday,slot)}));
  }
  const rank=d=>stackKindOf(d)==='lift'?0:1;
  return out.sort((a,b)=>rank(a)-rank(b));
}
function weekAt(monday){ const i=idxOf(monday); if(i<0) return null; return weeks(i+10)[i] }
function dayPlan(date){
  const wk=weekOf(date); if(!wk) return {t:'pre'};
  const all=dayPlans(date);
  const ex=all.length?null:exDayOn(date);
  let dp=all.length?all[0]:ex?Object.assign(cpSlotOf(ex),{extra:true}):{t:'off',short:'Off'};
  if(all.length>1) dp=Object.assign({},dp,{more:all.slice(1),short:all.map(x=>x.short||'Session').join(' + ')});
  else if(all.length===1&&dp.moved) dp=Object.assign({},dp,{short:dp.short||'Session'});
  const pn=weekHasPlyo(wk)?plyoDows(mondayOf(date)).indexOf(dow(date)):-1;
  if(pn>=0){
    // A deload halves the contacts, as the week it sits in does to everything else.
    // The label carries them too, so the week strip, the calendar feed and the CSV all
    // say which day has plyos without anyone having to open it.
    const bare=['off','pre'].includes(dp.t);
    const two=plyoDows(mondayOf(date)).length>1, nm=two?'Plyo '+(pn+1):'Plyo';
    return Object.assign({},dp,{plyo:true,plyoN:pn+1,plyoName:nm,plyoCut:dp.plyoCut||wk.kind==='deload',
      short:bare?nm:nm+'+'+(dp.short||'Session')});
  }
  return dp;
}
/* ---------- the retest planner ----------
Which lifts to test on which of a week's test days. Ours, not the book's: TB1 tests the
whole cluster in one session. Split because tired singles measure fatigue rather than
strength, and the days were sitting empty.

  - at most two lifts a day while the days allow it; three only when they do not
  - squat and deadlift never on the same day
  - the pairing the bridge week uses: squat with bench, deadlift with Lift 3
  - spare days fall between test days rather than after them, so each test day comes
    off a rest -- which is why the usual four lifts test Thursday and Saturday

Returns one list per available day, empty where nothing is tested. */
function testSplit(slots){
  const n=3+l3On().length;
  const cap=Math.max(2,Math.ceil(n/slots)), need=Math.min(slots,Math.ceil(n/cap));
  const buckets=Array.from({length:need},()=>[]);
  // Each lift looks first where it pairs, then forward, then back: so Lift 3 joins the
  // deadlift and overflows onto a later day before it crowds squat and bench.
  const at=k=>buckets.findIndex(b=>b.includes(k));
  const put=(k,from)=>{
    const idx=[...Array(need).keys()], tryOrder=idx.slice(from).concat(idx.slice(0,from));
    (tryOrder.map(i=>buckets[i]).find(x=>x.length<cap)||buckets[need-1]).push(k);
  };
  // Squat and deadlift apart by construction: squat opens the first test day, and the
  // deadlift opens the next. There are always at least two -- the cluster is never
  // under four lifts -- and a test checks it for every Lift 3 combination.
  put('squat',0); put('bench',at('squat'));
  put('dead',at('squat')+1);
  for(const k of l3On()) put(k,at('dead'));
  const out=Array.from({length:slots},()=>[]);
  buckets.forEach((b,i)=>{ out[need===1?0:Math.round(i*(slots-1)/(need-1))]=b });
  return out;
}
function dayPlanSlot(date,d){
  const wk=weekOf(date); if(!wk) return {t:'pre'};
  const SBP=['squat','bench',l3For(date)], SBD=['squat','bench','dead'];
  if(wk.kind==='cycle') return composeSlot(date,wk,d);
  if(wk.kind==='coach') return cpSlot(date,wk,d);
  // No conditioning: the conditioning days of the weeks that hardcode their own become
  // rest days. The bridge week's spin after a test day is dropped where it is written.
  const noCond=(CPROTO[wk.cpr]||cprotoOf()).none;
  if(noCond&&['deload','test','bridge','travel'].includes(wk.kind)){
    const x=dayPlanSlot0(date,wk,d,SBP,SBD);
    return x.t==='hic'?{t:'off',short:'Off'}:x;
  }
  return dayPlanSlot0(date,wk,d,SBP,SBD);
}
function dayPlanSlot0(date,wk,d,SBP,SBD){
  if(wk.kind==='deload') return [
    {t:'lift',deload:true,lifts:SBP,short:'Lift'},
    {t:'hic',fmt:'liss',short:'LISS'},
    {t:'lift',deload:true,lifts:SBP,short:'Lift'},
    {t:'hic',fmt:'liss',short:'LISS'},
    {t:'lift',deload:true,lifts:SBD,short:'Lift'},
    {t:'hic',fmt:'liss',short:'LISS',note:'Optional. Take it off if you feel flat.'},
    {t:'off',short:'Off'}][d];
  if(wk.kind==='test') return [
    {t:'hic',fmt:'liss',short:'Easy',note:'Easy day. 20–30 min of conversational cardio.'},
    {t:'off',short:'Mobility',note:'Easy day. Mobility only: the warm-up hip and t-spine work. No cardio — the two heavy test days are what this week is for.'},
    {t:'hic',fmt:'liss',short:'Easy',note:'Easy day. 20–30 min of conversational cardio.'},
    // Thursday to Saturday, split by testSplit: jumps on the first test day, the pull-up
    // test and the button that applies the results on the last.
    ...(()=>{const sp=testSplit(3);return sp.map((L,i)=>L.length?Object.assign({t:'test',lifts:L,short:'Test'},i===0&&plan.plyoOn!==false?{jumps:true}:{},i===2?{pullups:true,apply:true}:{}):{t:'off',short:'Off'})})(),
    {t:'off',short:'Off'}][d];
  if(wk.kind==='bb'){
    const row=bbRow(wk)[d]||['rest'], k=row[0];
    if(k==='se') return {t:'se',circuits:row[1],reps:row[2],pct:row[3]||null,short:'SE '+row[1]+'×'+row[2]};
    if(k==='e') return {t:'hic',fmt:'liss',eMin:row[1],eMax:row[2]||row[1],short:'E '+row[1]+(row[2]?'–'+row[2]:'')+'m',
      note:wk.ver==='mass'?'Thirty minutes, and the book means it — no more, no less. Low intensity throughout: the talk test, or 120 to 150 bpm. No intervals, no sprints, no going fast. Anything continuous counts, so walk or ride if thirty minutes of running is a lot.':d===5?'The long one. You have a recovery day behind you and a rest day ahead, so push the duration — a long ruck, a longer run than you have done, or one of the fun-runs.':'Minimum 30 minutes, conversational. Run-walk-run is fine and still aerobic.'};
    if(k==='hic') return {t:'hic',fmt:(plan.bbHic||{})[monAdd(wk.monday,d)]||'map',bbHic:true,short:'HIC',
      note:'Weeks 6–8 use the aerobic-leaning HIC sessions only. Keep off the purely lactic ones: you cannot build the aerobic and lactic systems at once.'};
    if(k==='ms') return {t:'lift',lifts:d===0?['squat','bench',l3For(date)]:['squat','bench','dead'],bbLift:true,short:'Strength',
      note:'Two strength days a week this block, kept spartan. Two or three compounds, no assistance work.'};
    if(k==='rec') return {t:'off',recovery:true,short:'Recovery',
      note:'Movement drills, mobility, an easy swim or bike, a walk, yoga, a massage. Or nothing. If you are still raring to go, one easy E session or half an SE circuit is allowed.'};
    return {t:'off',short:'Rest',note:'Complete rest. No structured training. Walking, a casual swim or pick-up sport is fine.'};
  }
  /* Tactical Barbell III's Bridge Week: a week off between blocks, which the book also
     calls deloading. Light activity only -- walking, hiking, an easy swim, yoga,
     stretching, easy bodyweight circuits -- and no weights, HIC or E. Testing is
     optional and goes on day 4, day 5 or both; "if no 1RM testing is required then Test
     Days become Rest Days", so the app offers those days rather than imposing them. The
     book asks for one every two to three months whether you feel like it or not.

     Not to be confused with the app's own bridge week above, which is a calibration
     week at the very start and is ours, not the book's. */
  /* Ageless Athlete's recovery week, the "1" in 3-1-3-1. The book is specific about
     what it is: "I do stay entirely away from barbells and HIC during recovery weeks.
     That is the key to recharging the CNS, joints, hormones, etc." Not an off week
     though -- "no more than two workouts that week, plus any other activities you
     might have, and remember to keep the workouts easy", plus as much mobility as you
     like. Two easy sessions, spread out, and nothing else scheduled. */
  if(wk.kind==='recovery'){
    const easy=n0=>({t:'hic',fmt:'liss',recovery:true,short:'Easy',note:n0});
    const a='One of your two sessions this week, and it is meant to be easy. An LSS session, a grip circuit, core work, strength-endurance, general conditioning — something you do not normally get to. No barbells and no HIC: staying off those is the whole point of the week.';
    const b='The second and last session. Easy again. Anything you already do — a class, a roll, a game — counts on top of these two and does not need to come out.';
    const off=n0=>({t:'off',recovery:true,short:'Recovery',note:n0});
    const rest='Nothing scheduled. Mobility and stretching as much as you like, and that is the best use of this week beyond the two easy sessions.';
    return [easy(a),off(rest),off(rest),easy(b),off(rest),off(rest),
      {t:'off',recovery:true,short:'Off',note:'Complete rest. Next week the barbells come back.'}][d];
  }
  if(wk.kind==='bridge3'){
    const ease='Light activity only. Walking, hiking, an easy swim, yoga, stretching, an easy bodyweight circuit. No weights, no HIC, no E — this week is for recovering, which is when the work you have already done actually lands.';
    const light=()=>({t:'off',bridge3:true,short:'Light',note:ease});
    // Two optional test days, split the same way as a retest week.
    const sp=testSplit(2);
    return [
      light(), light(), light(),
      {t:'test',lifts:sp[0],bridge3:true,short:'Test',
        note:'Optional. Test here if the next block needs new numbers — otherwise this is another rest day. The book only asks you to test once before you start, and maybe again before your first Specificity block.'},
      {t:'test',lifts:sp[1],apply:true,bridge3:true,short:'Test',
        note:'Optional, the same as day 4. Testing both days is fine, and so is testing neither.'},
      light(),
      {t:'off',bridge3:true,short:'Rest',note:'Complete rest.'},
    ][d];
  }
  if(wk.kind==='bridge') return [
    {t:'off',short:'—',note:'Bridge week starts Tuesday.'},
    {t:'rm5',lifts:['squat','bench'],short:'5RM'},
    {t:'hic',fmt:'map',baseline:true,short:'HIC',note:'Baseline: 8 × 1 min. Record total calories.'},
    // Plyos switched off: no jump baselines either, so Thursday is a rest day.
    plan.plyoOn===false?{t:'off',short:'Off'}:{t:'plyobase',short:'Jumps'},
    {t:'rm5',lifts:['dead',l3On()[0]],short:'5RM'},
    l3On().length>1?(()=>{const rest=l3On().slice(1);
      if(cprotoOf().none) return {t:'rm5',lifts:rest,short:'5RM',note:rest.length>1?'Two lifts per day keeps the numbers honest, so these get a day of their own.':'The '+liftName(rest[0]).toLowerCase()+' gets a day of its own so the number is honest.'};
      return {t:'rm5',lifts:rest,cardio:true,fmt:'liss',short:'5RM+Spin',note:rest.length>1?'Test these first — two lifts per day keeps the numbers honest — then ride easy for 30–40 min.':'Test the '+liftName(rest[0]).toLowerCase()+' first — it is on its own day so the number is honest — then ride easy for 30–40 min.'}})():{t:'hic',fmt:'liss',short:'Easy',note:'30–40 min easy cardio.'},
    {t:'convert',short:'Maxes'}][d];
  if(wk.kind==='travel') return [
    {t:'travel',slot:'day1',short:'Travel 1'},
    {t:'hic',fmt:'map',short:'HIC'},
    {t:'travel',slot:'day2',short:'Travel 2'},
    {t:'hic',fmt:'anaerobic',short:'HIC'},
    {t:'travel',slot:'day3',short:'Travel 3'},
    {t:'hic',fmt:'threshold',short:'HIC',note:'Swap to LISS or a walk if the week has been long.'},
    {t:'off',short:'Off'}][d];
  return {t:'off',short:'Off',note:'Off week. Walk, sleep, eat. The plan resumes next Monday.'};
}
// The block's row for a week, after the strength-first swap if that version is running.
function bbLen(ver){ return BB_LEN[ver||'standard']||8 }
function bbRow(wk){
  const ver=wk.ver||'standard', clamp=t=>t[Math.min(Math.max((wk.w||1)-1,0),t.length-1)];
  if(ver==='mass') return clamp(BB_MASS);
  const base=clamp(BB_WEEKS);
  if(ver!=='strength') return base;
  const r=BB_SF_SE[Math.min(Math.max((wk.w||6)-6,0),BB_SF_SE.length-1)];
  return base.map((x,i)=>x[0]==='se'?['ms']:x[0]==='ms'?['se',i===0?r[0]:2,r[1]]:x);
}
/* Ageless Athlete's alternative to a test week: "Consider testing within the block by
   doing either a heavy-ish single > 95% or a rep max on the last day of your strength
   block before a recovery week." True only on the last lifting day of a training week
   that a recovery week follows. */
function inBlockCheck(date){
  if(!plan.recovery313) return false;
  const wk=weekOf(date);
  if(!wk||wk.kind!=='cycle') return false;
  const next=weekOf(addDays(wk.monday,7));
  if(!next||next.kind!=='recovery') return false;
  let last=-1;
  for(let i=0;i<7;i++){ const p=dayPlanSlot(addDays(wk.monday,i),i); if(p.t==='lift'&&(p.lifts||[]).length) last=i }
  return last>=0&&addDays(wk.monday,last)===date;
}
function weekTitle(wk){
  if(!wk) return 'Before start';
  // An open-ended program has no cycle to number and no percentage to quote: every
  // week is week N of one long run, and the weight is on the lift card.
  if(wk.kind==='cycle'&&lpOn()){const v=wkRx(wk);return {t:'Week '+wk.w,chip:v.s+'×'+v.r,cls:'mid'}}
  if(wk.kind==='cycle'){const v=wkRx(wk);return {t:'Cycle '+wk.cycle+' · Week '+wk.w,chip:v.s+'×'+v.r+' @ '+v.p+'%',cls:tier(+v.p)}}
  if(wk.kind==='coach'){const W=cpWeek(wk)||{}, ph=String(W.phase||'').trim(), n=cpLen();
    return {t:'Week '+wk.w+(n?' of '+n:''),chip:ph||'Coach-built',cls:/deload|taper|recover|easy/i.test(ph)?'light':/peak|test|max/i.test(ph)?'heavy':'mid'}}
  if(wk.kind==='deload'){const v=wkRx(wk);return {t:'Deload week',chip:v.s+'×'+v.r+' @ '+v.p+'%',cls:'light'}}
  if(wk.kind==='test') return {t:'Retest week',chip:'Heavy singles',cls:'heavy'};
  if(wk.kind==='bb'){
    const r=bbRow(wk), ms=r.filter(x=>x[0]==='ms').length;
    return {t:'Base Building · Week '+wk.w+' of '+bbLen(wk.ver),chip:ms?'Strength + HIC':'SE + endurance',cls:ms?'mid':'light'};
  }
  if(wk.kind==='bridge') return {t:'Bridge week',chip:'Calibration',cls:'blue'};
  if(wk.kind==='bridge3') return {t:'Bridge week · TB III',chip:'A week off',cls:'light'};
  if(wk.kind==='recovery') return {t:'Recovery week',chip:'No barbells, no HIC',cls:'light'};
  if(wk.kind==='travel') return {t:'Travel week',chip:'Minimal kit',cls:'mid'};
  return {t:'Off week',chip:'Rest',cls:''};
}
function plyoPhase(wk){ if(wk.kind==='cycle') return PLYO[Math.floor((wk.plyoIdx%9)/3)]; return PLYO[0]; }
function holidays(y){
  const nth=(m,wd,k)=>{const f=new Date(Date.UTC(y,m,1)).getUTCDay();return S(Date.UTC(y,m,1+((wd-f+7)%7)+7*(k-1)))};
  const last=(m,wd)=>{const l=new Date(Date.UTC(y,m+1,0));return S(Date.UTC(y,m,l.getUTCDate()-((l.getUTCDay()-wd+7)%7)))};
  const tg=nth(10,4,4);
  return {[y+'-01-01']:"New Year's Day",[last(4,1)]:'Memorial Day',[y+'-07-04']:'Independence Day',[nth(8,1,1)]:'Labor Day',[tg]:'Thanksgiving',[addDays(tg,1)]:'Day after Thanksgiving',[y+'-12-24']:'Christmas Eve',[y+'-12-25']:'Christmas'};
}
function holidayOn(date){return holidays(+date.slice(0,4))[date]||null}
function effFmt(date){const L=logs[date];const dp=dayPlan(date);return (L&&L.hic&&L.hic.format)||dp.fmt}
function defMod(){const m=(plan.cardio||{}).def;return MOD[m]?m:'echo'}
// Sessions logged before activities existed have calories but no activity: they were on the Echo bike.
function modOf(date){const H=(logs[date]||{}).hic;if(H&&MOD[H.mod])return H.mod;if(H&&H.cal!=null&&H.cal!=='')return 'echo';return defMod()}
function metricFor(mod,fmt){
  // A book session is scored the way the book scores it, whatever it was run on.
  if(hicBook(fmt)) return HIC[fmt].book.measure?HIC[fmt].book.measure.slice():null;
  if(HIC[fmt]&&HIC[fmt].noMetric)return null;
  const M=MOD[mod], m=M&&M[fmt==='liss'?'liss':'hic'];
  if(!m)return null;
  let un=m[1];
  // Symmetric, so a distance can be declared in either system and still follow the
  // setting. Without the imperial half, anything written in meters was simply stuck
  // there and `fixedUnit` protected nothing.
  if(!M.fixedUnit){
    if(u()==='kg'){ if(un==='mi')un='km'; if(un==='yd')un='m' }
    else { if(un==='km')un='mi'; if(un==='m')un='yd' }
  }
  return [m[0],un];
}
function metricLabel(met){return met[0]==='cal'?'Total calories':met[0]==='watts'?'Average watts':met[0]==='floors'?'Floors':met[0]==='time'?'Time (m:ss)':met[0]==='amrap'?'Rounds completed':met[0]==='reps'?'Total '+met[1]:'Distance ('+met[1]+')'}
// What was logged against a metric, as a number: a time typed as m:ss becomes seconds.
function metricVal(met,raw){ if(raw==null||raw==='') return null; const v=met&&met[0]==='time'?toSecs(raw):+raw; return v==null||Number.isNaN(v)?null:v }
// Conditioning results. `all` spans every program (for "last/best" comparisons);
// otherwise only the program on screen.
// Distance plus what the climbing was worth, for sessions logged in miles or km.
function flatEquiv(x){
  if(!x||x.elev==null||x.elev===''||!(+x.v>0)) return null;
  if(x.u!=='mi'&&x.u!=='km') return null;
  const per=elevPerDist(); if(!(per>0)) return null;
  const v=+x.v+(+x.elev)/per;
  return Math.abs(v-+x.v)<0.05?null:Math.round(v*10)/10;
}
/** What to rank a session by: flat-equivalent where climbing applies, else the raw result. */
function hicValue(x){const fe=flatEquiv(x);return fe!=null?fe:(x?+x.v:null)}
function hicSessions(all){
  const out=[];
  for(const [d,L] of Object.entries(logs)){
    if(!all&&!inProgram(d)) continue;
    if(L.hic){ const f=effFmt(d);
      if(f){ const mod=modOf(d), met=metricFor(mod,f), v=met?metricVal(met,L.hic[met[0]]):null;
        if(v!=null||(f==='liss'&&L.hic.min)||((HIC[f]||{}).noMetric&&(L.hic.min||L.hic.rounds))||(mod==='other'&&L.hic.what)) out.push({d,f,mod,v,u:met?met[1]:'',min:L.hic.min,what:L.hic.what,load:L.hic.load,elev:L.hic.elev,shape:(IV[f]||{}).free?freeLabel(freeShape(d)):null}); } }
    // Sessions you did on top of the program count as training. They are the same
    // shape, carry `extra` so adherence can leave them alone, and otherwise feed the
    // minutes, the records and the benchmark like any other session.
    for(const a of addonsOf(d)){
      if(a.kind!=='cond'||!HIC[a.fmt]||!MOD[a.mod]) continue;
      const met=metricFor(a.mod,a.fmt), v=met?metricVal(met,a.val):null;
      if(v!=null||a.min) out.push({d,f:a.fmt,mod:a.mod,v,u:met?met[1]:'',min:a.min,what:a.what,load:a.load,elev:a.elev,extra:true});
    }
  }
  return out.sort((a,b)=>a.d<b.d?-1:1);
}
/* ---------- sessions you added yourself ----------
A program is a plan, not a record of what happened. A ride on a rest day, a second
lifting session, a class somebody dragged you to: it was training and it belongs in the
log. Kept apart from the prescribed session rather than merged into it, because the two
answer different questions -- what was I told to do, and what did I do.

They count toward conditioning minutes, records, the climbing total and the benchmark.
They are deliberately invisible to adherence, the cycle review and your maxes: none of
those is asking what you did, they are asking how the program went. */
function addonsOf(date){ const a=(logs[date]||{}).addons; return Array.isArray(a)?a.filter(x=>x&&x.kind):[] }
function addonAdd(date,kind){
  if(readOnly()) return null;
  const list=addonsOf(date).slice();
  const a=kind==='lift'?{kind:'lift',what:'',sets:[]}
         :kind==='fin'?{kind:'fin',id:'plankshank',rounds:''}
                       :{kind:'cond',mod:defMod(),fmt:'liss',what:'',min:'',val:''};
  list.push(a); setLog(date,'addons',list);
  return list.length-1;
}
function addonDel(date,i){
  const list=addonsOf(date).slice();
  if(i<0||i>=list.length) return false;
  list.splice(i,1); setLog(date,'addons',list); return true;
}
// Sets on an added lifting session are free-form: a weight and a rep count, as many as
// you did. No percentages, because there is no max behind an exercise the app invented.
function addonSets(a){ return Array.isArray(a&&a.sets)?a.sets:[] }
function addonSetAdd(date,i){
  const list=addonsOf(date).slice(), a=list[i]; if(!a||a.kind!=='lift') return false;
  list[i]=Object.assign({},a,{sets:addonSets(a).concat([{w:'',r:''}])});
  setLog(date,'addons',list); return true;
}
function addonSetDel(date,i,j){
  const list=addonsOf(date).slice(), a=list[i]; if(!a||a.kind!=='lift') return false;
  const sets=addonSets(a).slice(); if(j<0||j>=sets.length) return false;
  sets.splice(j,1); list[i]=Object.assign({},a,{sets}); setLog(date,'addons',list); return true;
}
function addonLabel(a){
  if(a.kind==='lift') return a.what||'Extra lifting';
  if(a.kind==='fin') return finOf(a).name;
  const m=MOD[a.mod], f=HIC[a.fmt];
  return (a.what||(m?m.name:'Cardio'))+(f?' · '+f.name:'');
}
