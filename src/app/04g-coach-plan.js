/* ---------- coach-built plans ----------
Asked 2026-12-07: "allow the coach to build a custom plan for a user using all of the
information available (tactical barbell, MTI, westside, etc.). Keep all of the existing
predefined plans but just add this additional custom plan option." Jon chose, from
previews, a hybrid plan: written day by day, where

  lift   one of the app's lifts (or a variant of one) as sets x reps @ % of the max,
         so the weight, plates, set ticks, rest timer and Status work as they do now
  cond   one of the app's conditioning sessions, with its card and timer
  mv     a movement the app keeps no max for, still loaded as % of a max: the person
         enters one, or tests it on the first session that has it (asked 2026-12-07:
         "give the user the option to enter their own max or test for their max on the
         first session of that particular lift"). Loads are always percentages
         ("convert to percentages so we can be consistent across the app")
  txt    anything else, in the coach's words, with a tick

The plan lives at plan.coachPlan while it is the program you are on, and a week of it
is a week of kind 'coach'. It repeats from week 1 if it ends with nothing lined up
after it, the way a cycle does. A week that has been trained keeps its own copy (see
freezePast), so revising the plan later never rewrites what was done.

    {v:1, name, summary, made, weeks:[{phase, days:[day x 7]}], phases:[...], mv:{id:{name}}}
    day:  null for rest, or {title, note, src, items:[item]}
*/
const CP_MAX_WEEKS=26, CP_MAX_ITEMS=12;
const CP_KINDS=['lift','cond','mv','txt'];

function coachPlanOn(p){ const c=(p||plan).coachPlan; return !!(c&&Array.isArray(c.weeks)&&c.weeks.length) }
function cpLen(cp){ return ((cp||plan.coachPlan||{}).weeks||[]).length }
// The week a 'coach' week runs: its own frozen copy once trained, otherwise the plan's.
function cpWeek(wk){
  if(wk&&wk.cw) return wk.cw;
  const W=(plan.coachPlan||{}).weeks||[]; if(!W.length||!wk) return null;
  return W[(Math.max(1,+wk.w||1)-1)%W.length]||null;
}
function cpDayOf(wk,d){ const W=cpWeek(wk); const x=W&&Array.isArray(W.days)?W.days[d]:null; return x&&Array.isArray(x.items)&&x.items.length?x:null }
function cpDate(date){ const wk=weekOf(date); return wk&&wk.kind==='coach'?{wk,day:cpDayOf(wk,slotOf(date))}:null }

/* What the coach may write, checked before a draft is shown and again before it is made
   active. Anything the app cannot run is an error rather than something quietly
   dropped: a plan with a lift that does not exist is a plan the person did not see. */
function cpCheck(cp){
  const errs=[], bad=m=>{ if(errs.length<20) errs.push(m) };
  if(!cp||typeof cp!=='object') return ['No plan.'];
  if(!String(cp.name||'').trim()) bad('The plan has no name.');
  const W=Array.isArray(cp.weeks)?cp.weeks:[];
  if(!W.length) bad('The plan has no weeks.');
  if(W.length>CP_MAX_WEEKS) bad(`The plan is ${W.length} weeks; ${CP_MAX_WEEKS} at most.`);
  const mv=cp.mv&&typeof cp.mv==='object'?cp.mv:{};
  for(const id of Object.keys(mv)) if(!/^[a-z][a-z0-9]{1,23}$/.test(id)) bad(`Movement id "${id}" should be short, lowercase letters and digits.`);
  W.forEach((w,wi)=>{
    const D=w&&Array.isArray(w.days)?w.days:null;
    if(!D||D.length!==7){ bad(`Week ${wi+1} needs seven days, Monday first.`); return }
    D.forEach((day,di)=>{
      if(day==null) return;
      const at=`Week ${wi+1} ${DAYN[di]}`, its=Array.isArray(day.items)?day.items:[];
      if(its.length>CP_MAX_ITEMS) bad(`${at} has ${its.length} items; ${CP_MAX_ITEMS} at most.`);
      const seen={};
      its.forEach(it=>{
        if(!it||!CP_KINDS.includes(it.k)){ bad(`${at}: an item of unknown kind.`); return }
        const pct=x=>+x>0&&+x<=110, sr=x=>+x>=1&&+x<=30&&Math.round(+x)===+x;
        if(it.k==='lift'){
          if(!LK.includes(it.lift)) bad(`${at}: "${it.lift}" is not one of the app's lifts.`);
          else {
            if(seen[it.lift]) bad(`${at}: ${it.lift} appears twice. Use a written item for the second.`);
            seen[it.lift]=1;
            if(it.vr&&!(VARS[it.lift]&&varsOf(it.lift)[it.vr])) bad(`${at}: "${it.vr}" is not a ${it.lift} variant the app knows.`);
          }
          if(!sr(it.s)||!sr(it.r)) bad(`${at}: ${it.lift} needs whole sets and reps.`);
          if(!pct(it.p)) bad(`${at}: ${it.lift} needs a percentage of the max, up to 110.`);
        }
        if(it.k==='cond'&&!HIC[it.fmt]) bad(`${at}: "${it.fmt}" is not one of the app's conditioning sessions.`);
        if(it.k==='mv'){
          if(!mv[it.id]||!String(mv[it.id].name||'').trim()) bad(`${at}: movement "${it.id}" is not in the plan's list of movements.`);
          if(!sr(it.s)||!sr(it.r)) bad(`${at}: ${it.id} needs whole sets and reps.`);
          if(!pct(it.p)) bad(`${at}: ${it.id} needs a percentage of its max, up to 110.`);
        }
        if(it.k==='txt'&&!String(it.name||'').trim()) bad(`${at}: a written item with no text.`);
      });
    });
  });
  return errs;
}

/* A day of the plan as the schedule's sessions. The app already draws a lifting day with
   conditioning after it ("Then, conditioning"), and a conditioning day on its own, so a
   coach-built day becomes one of those, carrying its movements and written items in
   `cp` for the card that lists them. */
function cpSlot(date,wk,d){ return cpSlotOf(cpDayOf(wk,d)) }
function cpSlotOf(day){
  if(!day) return {t:'off',short:'Off'};
  const its=day.items, lifts=[...new Set(its.filter(x=>x.k==='lift').map(x=>x.lift))];
  const cond=its.find(x=>x.k==='cond'), rest=its.filter(x=>x.k==='mv'||x.k==='txt');
  const short=String(day.title||'').trim()||(lifts.length?'Strength':cond?'Conditioning':'Session');
  const cp={title:short,note:day.note||'',src:day.src||'',items:its};
  const condNote=cond?[cond.min?cond.min+' min':'',cond.note||''].filter(Boolean).join(' · '):'';
  if(lifts.length){
    const o={t:'lift',lifts,short,cp,coach:true};
    if(cond){ o.cardio=true; o.ride='hic'; o.fmt=cond.fmt; if(condNote) o.condNote=condNote }
    return o;
  }
  if(cond) return {t:'hic',fmt:cond.fmt,short,cp,coach:true,note:condNote||undefined};
  if(rest.length) return {t:'cp',short,cp,coach:true};
  return {t:'off',short:'Off'};
}
// The lift item behind a lift on a coach day: what rx() prescribes from.
function cpLiftItem(date,k){
  const c=cpDate(date), day=(c&&c.day)||exDayOn(date); if(!day) return null;
  return day.items.find(x=>x.k==='lift'&&x.lift===k)||null;
}
function cpRx(wk,k,date){
  const it=cpLiftItem(date,k);
  return it?{s:+it.s,r:+it.r,p:+it.p,own:true,note:it.note||null}:{s:1,r:1,p:0,own:true};
}

/* Movements with no max in the app. Each has an id in the plan's `mv` list; its max is
   kept on the plan (plan.cpMax[id] = {v, src, at}) because it belongs to the person, not
   to one version of the plan. Until there is one, the first session with the movement
   is its test: work up to a heavy set of five, the app's 5RM test, and the estimate is
   the max from then on. */
function cpMaxOf(id){ const m=(plan.cpMax||{})[id]; return m&&+m.v>0?+m.v:null }
function cpMvName(id){ return (((plan.coachPlan||{}).mv||{})[id]||{}).name||id }
function cpMvLoad(it){ const m=cpMaxOf(it.id); return m?rnd(m*(+it.p||0)/100,5):null }
// The first date in the plan with this movement on it, on or after the plan began.
function cpTestDate(id){
  if(cpMaxOf(id)) return null;
  const choice=((plan.cpMaxWay||{})[id])||'test';
  if(choice!=='test') return null;
  const t0=plan.startMonday, list=weeks(idxOf(realToday())+CP_MAX_WEEKS+2);
  for(const wk of list){
    if(wk.kind!=='coach'||wk.monday<t0) continue;
    for(let d=0;d<7;d++){ const day=cpDayOf(wk,d); if(day&&day.items.some(x=>x.k==='mv'&&x.id===id)) return addDays(wk.monday,d) }
  }
  return null;
}
function cpSetMax(id,v,src){
  v=+v; if(!(v>0)) return false;
  mutatePlan(p=>{ p.cpMax=Object.assign({},p.cpMax,{[id]:{v:Math.round(v*10)/10,src:src||'entered',at:todayStr()}}) });
  return true;
}

/* The card for what the lift and conditioning cards do not draw: movements loaded off a
   max of their own, and the coach's written items. Each has a tick, logged by its place
   in the day (cp.done.<i>). */
function cpCard(dp){
  const c=dp&&dp.cp; if(!c) return '';
  const L=lg(sel), done=((L.cp||{}).done)||{}, its=c.items.map((x,i)=>[x,i]).filter(([x])=>x.k==='mv'||x.k==='txt');
  const tick=i=>`<button class="setb${done[i]?' done':''}" data-act="cptick" data-i="${i}" aria-pressed="${!!done[i]}" aria-label="Done">${done[i]?'✓':''}</button>`;
  let h='';
  for(const [x,i] of its){
    if(x.k==='txt'){
      h+=`<div class="row" style="flex-wrap:nowrap;align-items:flex-start">${tick(i)}<div style="min-width:0"><b>${esc(x.name)}</b>${x.dose?` <span class="mono small">${esc(x.dose)}</span>`:''}${x.note?`<div class="small muted">${esc(x.note)}</div>`:''}</div></div>`;
      continue;
    }
    const nm=cpMvName(x.id), w=cpMvLoad(x), testing=!w&&cpTestDate(x.id)===sel, T=((L.cp||{}).mv||{})[x.id]||{};
    h+=`<div class="row" style="flex-wrap:nowrap;align-items:flex-start">${tick(i)}<div style="min-width:0;flex:1" class="stack"><div><b>${esc(nm)}</b> <span class="mono small">${x.s} × ${x.r} @ ${x.p}%${w?' · '+n(w)+' '+u():''}</span></div>`;
    if(x.note) h+=`<div class="small muted">${esc(x.note)}</div>`;
    if(testing){
      const e=e1rm(T.w,T.r||5);
      h+=`<div class="note"><b>Test day for ${esc(nm)}.</b> No max yet, so today finds one: warm up, then work up to a heavy set of five with a couple of reps left. Log it and the estimate becomes your max; the sets above follow from it next time.</div>
      <div class="grid3"><label class="f">Weight${numIn('cp.mv.'+x.id+'.w',T.w,'')}</label><label class="f">Reps${numIn('cp.mv.'+x.id+'.r',T.r,'5')}</label><label class="f">Est. max<div class="big">${e?n(floorTo(e,5)):'—'}</div></label></div>
      ${e?`<div><button class="btn sm primary" data-act="cpmaxset" data-id="${esc(x.id)}" data-v="${floorTo(e,5)}">Use ${n(floorTo(e,5))} as my max</button></div>`:''}`;
    } else if(!w){
      const td=cpTestDate(x.id);
      h+=`<div class="small muted">No max for this yet${td?`: it is tested on ${esc(fmtD(td,true))}`:''}. Know it? <input type="number" inputmode="decimal" step="any" id="cpmax-${esc(x.id)}" aria-label="Your ${esc(nm)} max" placeholder="max" style="width:90px"> <button class="btn sm" data-act="cpmaxin" data-id="${esc(x.id)}">Save</button></div>`;
    }
    h+=`</div></div>`;
  }
  const chip=dp.extra?'From your coach':'Coach-built';
  const head=dp.t==='cp'||dp.extra?`<div class="lift-h"><h3>${esc(c.title)}</h3><span class="chip blue">${chip}</span></div>`:`<h3>Also today</h3>`;
  const rm=dp.extra&&!viewing?`<div class="row between"><span class="small muted">A one-off your coach added to a day with nothing scheduled.</span><button class="btn sm ghost" data-act="exdel" data-date="${esc(sel)}">Remove</button></div>`:'';
  if(!h&&!c.note&&!c.src&&!rm) return '';
  return `<div class="card">${head}${c.note?`<p class="small" style="margin:0">${esc(c.note)}</p>`:''}${h}${c.src?`<div class="small muted mono">${esc(c.src)}</div>`:''}${rm}</div>`;
}

/* Swapping a lift's variant across a coach-built plan. Asked 2026-12-07: "I don't see an
   option to swap a lift for an entire coach generated plan." Jon chose, from previews:
   both on the lift card and in Setup, and variants only (a different lift is a revision
   for the coach). The swap is written into the plan's own days as the item's variant, the
   same place the coach puts one, so the weight is scaled off the main lift's max as a
   one-day swap is and the retest stays on the main lift. Weeks already trained keep their
   own copy. `day` is a day of the plan's week (0 Monday), or null for every day; the
   main lift's own variant clears it. Works on the running plan or one lined up. */
function cpSwapIn(cp,k,vr,day){
  if(!cp||!Array.isArray(cp.weeks)||!VARS[k]||!varsOf(k)[vr]) return 0;
  let n=0;
  for(const W of cp.weeks) ((W&&W.days)||[]).forEach((d,i)=>{
    if(!d||(day!=null&&i!==day)) return;
    for(const it of d.items||[]) if(it.k==='lift'&&it.lift===k){ if(vr===varDefault(k)) delete it.vr; else it.vr=vr; n++ }
  });
  return n;
}
// Where the lift falls in the plan's week, and which variant each of those days runs:
// one variant, or 'mixed' where the coach wrote different ones in different weeks.
function cpLiftDays(cp,k){
  const out={};
  for(const W of (cp&&cp.weeks)||[]) ((W&&W.days)||[]).forEach((d,i)=>{
    for(const it of (d&&d.items)||[]) if(it.k==='lift'&&it.lift===k){ const v=it.vr&&varsOf(k)[it.vr]?it.vr:varDefault(k); out[i]=out[i]==null||out[i]===v?v:'mixed' }
  });
  return out;
}
// The coach-built plan to edit in Setup: the one running, or else the first lined up.
function cpTarget(){
  if(coachPlanOn()) return {cp:plan.coachPlan,where:'run'};
  const i=(plan.nextPrograms||[]).findIndex(x=>x&&x.coach&&Array.isArray(x.coach.weeks));
  return i<0?null:{cp:plan.nextPrograms[i].coach,where:'q',i,start:i===0?plan.nextPrograms[0].start:null};
}
function cpSwapSet(where,k,vr,day){
  let n=0;
  mutatePlan(p=>{
    const cp=where==='run'?p.coachPlan:((p.nextPrograms||[]).find(x=>x&&x.coach)||{}).coach;
    n=cpSwapIn(cp,k,vr,day);
  });
  return n;
}
/* The lift card's This plan row. A day in a plan that is lined up is drawn from a preview
   of it (withFuture), so what the day runs is read there and the change goes to the plan
   lined up, not to the program running now. Until 3.124 it went to the running plan,
   which is not a coach plan, so nothing was saved and clearing the day's own swap put
   the main lift back (reported 2026-12-07). */
function cpSwapTap(k,s,date){
  const fp=futurePlan(), q=!!(fp&&date>=fp.startMonday);
  const [v,slot]=withFuture(date,()=>[varOf(k,date),slotOf(date)]), cur=(lg(date).var)||{};
  if(s==='day'){ setLog(date,'var',Object.assign({},cur,{[k]:v})); return true }
  if(!cpSwapSet(q?'q':'run',k,v,s==='dow'?slot:null)) return false;
  if(cur[k]) setLog(date,'var',Object.assign({},cur,{[k]:null}));
  return true;
}
// The scope a coach day's variant has now, for the lift card: today only, every one of
// this weekday, the whole plan, or as the coach wrote it.
function cpSwapScope(k,date){
  if((((logs[date]||{}).var)||{})[k]) return 'day';
  const v=varOf(k,date); if(v===varDefault(k)) return '';
  const ds=cpLiftDays(plan.coachPlan,k), slot=slotOf(date), vals=Object.values(ds);
  if(vals.length>1&&vals.every(x=>x===v)) return 'plan';
  return ds[slot]===v?'dow':'coach';
}

/* One-off sessions from the coach. Asked 2026-12-07: "give the coach the ability to
   schedule one off sessions between plan weeks when there's nothing scheduled". A day in
   plan.extraDays (by date) is a coach-built day of its own -- lifts at a percentage of the
   max, the app's conditioning sessions, written items -- and it only shows on a day with
   nothing else scheduled, so it can never crowd out the program. The coach suggests it;
   the person's Apply puts it there, and Remove or Undo takes it away. Kept through a
   program change (PREF_KEYS), because a date is a date whichever program it falls in. */
let exBusy=null;   // the date being checked: the scheduler may ask about it while it decides
function exDayOn(date){
  const x=(plan.extraDays||{})[date];
  if(!x||!Array.isArray(x.items)||!x.items.length||exBusy===date) return null;
  exBusy=date; try{ return dayPlans(date).length?null:x } finally{ exBusy=null }
}
