/* ---------- the coach builds a plan: the Choose tab's flow ----------
Asked 2026-12-07 (see 04g-coach-plan.js), and laid out as in the prototype Jon approved:
a card under the books' programs on Choose, then the goal in your words, the coach's
questions, a draft you read week by week and give feedback on, and only then "Make it
active", which lines it up or switches to it like any program you choose. The books'
programs work as before; this sits beside them.

The conversation is kept on the plan (plan.cpDraft) so a draft survives closing the app,
and every reply comes from POST /api/coach/plan, which can take a few minutes for a
long plan. */
let cpz=null;
function cpzSaved(){ const d=plan.cpDraft; return d&&typeof d==='object'&&d.aim?d:null }
function cpzOpen(){
  const d=cpzSaved();
  cpz=d?{step:d.draft?'draft':d.q&&d.q.length?'ask':d.book?'book':'goal',aim:d.aim,talk:(d.talk||[]).slice(),q:d.q||[],draft:d.draft||null,book:d.book||'',msg:d.msg||'',cites:d.cites||[],ans:{},wk:1,way:{},when:''}
       :{step:'goal',aim:String((plan.programGoals||{}).aim||''),talk:[],q:[],draft:null,book:'',msg:'',cites:[],ans:{},wk:1,way:{},when:''};
  return true;
}
function cpzKeep(){ mutatePlan(p=>{ p.cpDraft={aim:cpz.aim,talk:cpz.talk.slice(-16),q:cpz.q,draft:cpz.draft,book:cpz.book,msg:cpz.msg,cites:cpz.cites,at:realToday(),ts:Date.now()} }) }
/* A draft is over when it is discarded or made active. plan.cpDone is when, so opening the
   flow again does not collect the coach's last plan as though the connection had dropped
   (reported 2026-12-07: "Discard this draft" brought the discarded draft straight back). */
function cpzEnd(p){ delete p.cpDraft; p.cpDone=Date.now() }
function cpzForget(){ cpz=null; mutatePlan(cpzEnd); return true }

// What the app can run, for the coach to write in: lifts with their variants and maxes,
// the conditioning sessions, and the books' programs it might point at instead.
// What the app can run, for the coach: its lifts with their maxes and variants, and its
// conditioning sessions. Shared by the plan builder and the weekly review.
function cpzKit(){
  const nm={squat:'Squat',bench:'Bench press',pull:plan.lift3Name||pullDefName(),ohp:'Overhead press',wpu:'Weighted pull-up',dead:'Deadlift'};
  const mx=carryMaxes();
  return {lifts:LK.map(k=>({k,name:nm[k],max:+(mx[k]||plan.maxes[k])||null,vars:VARS[k]?Object.entries(varsOf(k)).map(([v,x])=>({k:v,name:x.name})):[]})),
    sessions:Object.entries(HIC).map(([k,H])=>({k,name:H.name,cat:hicTbCat(k),about:H.sys||''}))};
}
function cpzBody(){
  return Object.assign({aim:cpz.aim,today:realToday(),talk:cpz.talk,draft:cpz.draft||undefined},cpzKit(),
    {books:Object.entries(STEMPL).map(([k,T])=>({k,name:T.name,about:T.blurb||''}))});
}
function cpzJob(){ try{ return crypto.randomUUID() }catch{ const h=()=>Math.floor(Math.random()*65536).toString(16).padStart(4,'0'); return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}` } }
// The coach's answer, however it arrived. False if it could not be used.
function cpzTake(r){
  if(!cpz||!r) return false;
  if(r.error){ cpz.err=r.error; return false }
  if(r.used!=null) coach.used=r.used;
  if(r.mode==='plan'){ const errs=cpCheck(r.plan); if(errs.length){ cpz.err='The coach wrote something the app cannot run: '+errs[0]+' Try again.'; return false } }
  cpz.msg=r.message||''; cpz.cites=r.cites||[];
  if(r.message) cpz.talk.push({who:'coach',text:r.message});
  if(r.mode==='ask'){ cpz.q=r.questions||[]; cpz.ans={}; cpz.step='ask'; cpz.talk.push({who:'coach',text:cpz.q.map(x=>x.q).join(' ')}) }
  else if(r.mode==='book'){ cpz.book=r.book; cpz.step='book' }
  else if(r.mode==='plan'){ cpz.draft=r.plan; cpz.q=[]; cpz.book=''; cpz.step='draft'; cpz.wk=1 }
  else return false;
  cpzKeep(); window.scrollTo(0,0);
  return true;
}
/* On the phone the request is cut at about two minutes whatever is sent down it
   (2026-12-07), and a full plan can take longer. The server carries on and keeps the
   answer under the id sent with the request, so a dropped connection becomes waiting:
   ask after it every few seconds, for up to eight minutes. */
const CPZ_POLL=6000, CPZ_WAIT=8*60000;
function cpzPoll(job,t0,undo){
  if(!cpz||cpz.wait!==job) return;
  api('GET','/coach/plan/'+job).then(r=>{
    if(!cpz||cpz.wait!==job) return;
    if(r&&r.pending){
      if(Date.now()-t0<CPZ_WAIT){ setTimeout(()=>cpzPoll(job,t0,undo),CPZ_POLL); return }
      cpz.err='The coach is taking far longer than usual. Try again in a few minutes; if it finishes meanwhile, opening the draft picks it up.';
    } else if(!cpzTake(r)) undo();
    cpz.busy=false; cpz.wait=null; render();
  }).catch(()=>{ if(cpz&&cpz.wait===job) setTimeout(()=>cpzPoll(job,t0,undo),CPZ_POLL*2) });
}
function cpzAsk(said){
  if(!cpz||cpz.busy) return false;
  // What was said goes into the talk only once the coach has answered it, so a retry
  // does not send it twice.
  const talk0=cpz.talk.length;
  if(said) cpz.talk.push({who:'you',text:said});
  const undo=()=>{ if(cpz) cpz.talk.length=Math.min(cpz.talk.length,talk0) };
  const job=cpzJob(), t0=Date.now();
  cpz.busy=true; cpz.err=''; cpz.wait=null; cpz.sent=t0; render();
  api('POST','/coach/plan',Object.assign(cpzBody(),{job})).then(r=>{
    if(!cpz) return;
    cpz.busy=false;
    if(!cpzTake(r||{error:'The coach did not answer. Try again.'})) undo();
    render();
  }).catch(e=>{
    if(!cpz) return;
    if(e&&e.status){ undo(); cpz.busy=false;
      cpz.err=e.status===429?'The coach has reached this month’s cap.':`The server answered with an error (HTTP ${e.status}) after ${Math.round((Date.now()-t0)/1000)} s. Try again.`;
      render(); return }
    // The connection dropped; the coach is still writing. Wait for it.
    cpz.wait=job; render(); setTimeout(()=>cpzPoll(job,t0,undo),CPZ_POLL);
  });
  return true;
}
// Opening a draft after the app was closed mid-plan: collect what the coach finished.
function cpzRecover(){
  if(!cpz||cpz.busy) return false;
  const since=Math.max((cpzSaved()||{}).ts||Date.now()-30*60000,+plan.cpDone||0);
  api('GET','/coach/plan/latest?since='+since).then(r=>{ if(cpz&&r&&!r.pending&&!r.error&&cpzTake(r)) render() }).catch(()=>{});
  return true;
}
function cpzView(){
  const c=cpz, head=`<div class="row between" style="padding:0 2px"><h3>Coach-built plan</h3><button class="btn ghost sm" data-act="cpzclose">Close</button></div>`;
  const busy=c.busy?`<div class="banner info"><div class="small"><b>The coach is working on it${c.wait?', and the app is waiting for it to finish':''}.</b> It reads the books and MTI's plans first, so a full plan can take a few minutes. You can leave this screen; it carries on.</div></div>`:'';
  const err=c.err?`<div class="banner warn"><div class="small">${esc(c.err)}</div></div>`:'';
  const said=c.msg?`<div class="card"><div class="small muted">Coach</div><p style="margin:0">${esc(c.msg)}</p></div>`:'';
  if(c.step==='goal') return head+`<h2 class="chz-q">What are you training for?</h2>
    <label class="f">In your own words<textarea id="cpz-aim" rows="6" placeholder="The event and its date, what it tests, the days and time you have, your equipment, anything that hurts.">${esc(c.aim)}</textarea></label>
    <p class="note" style="margin:0">The coach has your maxes. Say what it can’t see. It asks if it needs more, and nothing is scheduled until you say so.</p>`
    +err+busy+`<div class="chz-bar"><div class="row" style="flex-wrap:nowrap"><button class="btn primary" style="flex:1" data-act="cpzgoal"${c.busy?' disabled':''}>Next</button></div></div>`;
  if(c.step==='ask') return head+`<h2 class="chz-q">A few questions</h2>`+said
    +c.q.map((x,i)=>`<div class="card" style="gap:6px"><span class="small" style="font-weight:700">${esc(x.q)}</span>
      ${x.options.length?`<div class="seg wide">${x.options.map(o=>`<button class="segb${c.ans[i]===o?' on':''}" data-act="cpzans" data-i="${i}" data-v="${esc(o)}" aria-pressed="${c.ans[i]===o}">${esc(o)}</button>`).join('')}</div>`:''}
      <input type="text" id="cpz-q${i}" placeholder="${x.options.length?'Or in your words':'Your answer'}" value="${esc(c.ans[i]&&!x.options.includes(c.ans[i])?c.ans[i]:'')}"></div>`).join('')
    +err+busy+`<div class="chz-bar"><div class="row" style="flex-wrap:nowrap"><button class="btn" data-act="cpzstep" data-v="goal">Back</button><button class="btn primary" style="flex:1" data-act="cpzanswer"${c.busy?' disabled':''}>Draft my plan</button></div></div>`;
  if(c.step==='book'){ const T=STEMPL[c.book]||{};
    return head+`<div class="card"><div class="row between"><span class="small muted">The coach says a book program already fits</span><span class="chip blue">Book</span></div><h2 class="chz-pick">${esc(T.name||c.book)}</h2><p style="margin:0">${esc(c.msg)}</p></div>`
      +err+busy+`<div class="row"><button class="btn primary" data-act="cpzbook">Choose it with the questions</button><button class="btn" data-act="cpzanyway"${c.busy?' disabled':''}>Write me a plan anyway</button></div>`;
  }
  if(c.step==='active') return head+cpzActivate(err);
  return head+cpzDraftView(said,err,busy);
}
function cpzItem(it){
  if(it.k==='lift'){ const v=it.vr&&VARS[it.lift]?varsOf(it.lift)[it.vr]:null, mx=carryMaxes()[it.lift]||plan.maxes[it.lift], r=v?v.r/((varsOf(it.lift)[blockVar(it.lift,realToday())]||{r:1}).r):1, w=+mx?rnd(+mx*r*it.p/100,plan.round[it.lift]):null;
    return `<div class="row between" style="flex-wrap:nowrap"><span>▲ <b>${esc(v?v.name:liftName(it.lift))}</b></span><span class="mono small">${it.s}×${it.r} @ ${it.p}%${w&&!isBW(it.lift)?' · '+n(w)+' '+u():''}</span></div>` }
  if(it.k==='cond'){ const H=HIC[it.fmt]||{}; return `<div class="row between" style="flex-wrap:nowrap"><span>● <b>${esc(H.name||it.fmt)}</b>${it.note?` <span class="small muted">${esc(it.note)}</span>`:''}</span><span class="mono small">${it.min?it.min+' min':esc(H.sys||'')}</span></div>` }
  if(it.k==='mv'){ const nm=((cpz.draft||{}).mv||{})[it.id]; return `<div class="row between" style="flex-wrap:nowrap"><span>▲ <b>${esc(nm?nm.name:it.id)}</b></span><span class="mono small">${it.s}×${it.r} @ ${it.p}%</span></div>` }
  return `<div class="row between" style="flex-wrap:nowrap"><span>■ ${esc(it.name)}${it.note?` <span class="small muted">${esc(it.note)}</span>`:''}</span><span class="mono small">${esc(it.dose||'')}</span></div>`;
}
function cpzDraftView(said,err,busy){
  const c=cpz, P=c.draft, N=P.weeks.length, w=Math.min(Math.max(1,c.wk),N), W=P.weeks[w-1];
  let h=`<div class="card"><div class="row between"><span class="small muted">Draft</span><span class="chip blue">Coach</span></div><h2 class="chz-pick">${esc(P.name)}</h2><div class="small">${N} week${N===1?'':'s'}${P.summary?' · '+esc(P.summary):''}</div></div>`+said;
  // What the goal asks of the body (asked 2026-12-07), so the plan can be read against it.
  if(Array.isArray(P.demands)&&P.demands.length) h+=`<div class="card" style="gap:6px"><h3>What your goal asks of you</h3><ul class="small" style="margin:0;padding-left:18px">${P.demands.map(x=>`<li><b>${esc(x.need)}</b>${x.why?`. ${esc(x.why)}`:''}${x.src?` <span class="mono muted">${esc(x.src)}</span>`:''}</li>`).join('')}</ul></div>`;
  h+=`<div class="row between"><button class="btn sm" data-act="cpzwk" data-v="${w-1}"${w>1?'':' disabled'}>‹</button><b>Week ${w} of ${N}${W.phase?' · '+esc(W.phase):''}</b><button class="btn sm" data-act="cpzwk" data-v="${w+1}"${w<N?'':' disabled'}>›</button></div>`;
  W.days.forEach((d,i)=>{
    h+=d?`<div class="card" style="gap:6px"><div class="row between"><b>${DAYN[i]} · ${esc(d.title||'Session')}</b>${d.src?`<span class="mono small muted">${esc(d.src)}</span>`:''}</div>${d.note?`<div class="small muted">${esc(d.note)}</div>`:''}${d.items.map(cpzItem).join('')}</div>`
      :`<div class="small muted" style="padding:0 4px">${DAYN[i]} · Off</div>`;
  });
  if(c.cites&&c.cites.length) h+=`<details class="plain card"><summary class="small"><b>What the coach read</b> <span class="muted">${c.cites.length}</span></summary><ul class="small mono" style="margin:6px 0 0;padding-left:18px">${c.cites.map(x=>`<li>${esc(x.doc)} ${esc(x.ref)}</li>`).join('')}</ul></details>`;
  h+=`<p class="note" style="margin:0">▲ weight from your max · ● the app’s session, with its timer · ■ a written item you tick off</p>`;
  h+=`<label class="f">What would you change?<textarea id="cpz-fb" rows="3" placeholder="e.g. Wednesday is too much the day before a long ruck. Fewer deadlift sets."></textarea></label>`;
  return h+err+busy+`<div class="chz-bar"><div class="row" style="flex-wrap:nowrap"><button class="btn" data-act="cpzfb"${c.busy?' disabled':''}>Send feedback</button><button class="btn primary" style="flex:1" data-act="cpzstep" data-v="active"${c.busy?' disabled':''}>Make it active…</button></div></div>`
    +`<div class="row"><button class="btn ghost sm" data-act="cpzforget">Discard this draft</button></div>`;
}
// Movements with no max: enter one, or test it on the first session that has it.
function cpzActivate(err){
  const c=cpz, P=c.draft, ids=Object.keys(P.mv||{}).filter(id=>!cpMaxOf(id));
  let h=`<div class="card"><div class="row between"><span class="small muted">Your coach-built plan</span><span class="chip blue">Coach</span></div><h2 class="chz-pick">${esc(P.name)} · ${P.weeks.length} weeks</h2>${P.summary?`<div class="small">${esc(P.summary)}</div>`:''}</div>`;
  if(ids.length) h+=`<div class="card" style="gap:8px"><h3>Maxes it needs</h3><p class="note" style="margin:0">These movements are loaded as a percentage of a max the app doesn’t have yet.</p>`
    +ids.map(id=>{ const way=c.way[id]||'test'; return `<div class="stack" style="gap:6px"><b>${esc(P.mv[id].name)}</b><div class="seg wide"><button class="segb${way==='test'?' on':''}" data-act="cpzway" data-id="${esc(id)}" data-v="test" aria-pressed="${way==='test'}">Test it on the first session</button><button class="segb${way==='enter'?' on':''}" data-act="cpzway" data-id="${esc(id)}" data-v="enter" aria-pressed="${way==='enter'}">I know my max</button></div>${way==='enter'?`<input type="number" inputmode="decimal" step="any" id="cpz-mx-${esc(id)}" placeholder="max, ${u()}" aria-label="${esc(P.mv[id].name)} max">`:''}</div>` }).join('')+`</div>`;
  h+=cpzWhenCard()+(err||'');
  return h+`<div class="chz-bar"><div class="row" style="flex-wrap:nowrap"><button class="btn" data-act="cpzstep" data-v="draft">Back to the draft</button><button class="btn primary" style="flex:1" data-act="cpzgo">Make it active</button></div></div>`;
}
/* When it starts. Asked 2026-12-07: "have the coach schedule a new plan right away or on
   a user defined date. Coach should ask the user when they want to start the plan and
   then adjust their calendar accordingly. If they want to replace their current
   calendar then they should be able to do so." Nothing is chosen for them. Plans run
   Monday to Sunday, so every start is a Monday:
     now   this week: the current program stops now and goes to history, as Setup's
           "start a new program" does (or, if it only began this week, is replaced)
     next  next Monday, and date, a Monday of their own: the current program runs until
           then and stops there
     end   when the current program ends: nothing is replaced
   Programs already lined up after it stay behind the plan, or are cleared. */
function cpzWhen(){
  const thisMon=mondayOf(realToday()), nextMon=addDays(thisMon,7), hs=progHandovers(), end=hs[hs.length-1].start;
  const k=cpz.when||'', st=k==='now'?thisMon:k==='next'?nextMon:k==='end'?end:k==='date'&&progStartOk(cpz.whenDate)?cpz.whenDate:null;
  return {k,st,thisMon,nextMon,end};
}
function cpzWhenCard(){
  const c=cpz, w=cpzWhen(), cur=esc(progName());
  let q=yrItems();
  const opt=(k,label,sub)=>`<button class="aim" data-act="cpzwhen" data-v="${k}" aria-pressed="${w.k===k}"><span><b>${label}</b><br><span class="small muted">${sub}</span></span></button>`;
  const past=dow(realToday()), DN=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const behind=past===1?'Monday is':past===2?'Monday and Tuesday are':`Monday to ${DN[past-1]} are`;
  let h=`<div class="card coach-t"><div class="lift-h"><h3>When do you want to start?</h3></div>
  <p class="small" style="margin:0">Your coach\u2019s plan runs Monday to Sunday, so it starts on a Monday.</p>
  <div class="stack" style="gap:4px">
  ${opt('now','Right away',`This week, from ${esc(fmtD(w.thisMon,true))}. ${cur} stops now and is kept in your history.${past?` ${behind} already behind you, so week 1 starts partway through.`:''}`)}
  ${opt('next','Next Monday',`${esc(fmtD(w.nextMon,true))}. ${cur} runs until then, and stops there.`)}
  ${w.end>w.nextMon?opt('end',`When ${cur} ends`,`${esc(fmtD(w.end,true))}. Nothing is replaced.`):''}
  ${opt('date','On a date I choose','Any Monday from next week on; another day starts that week.')}
  </div>`;
  if(c.when==='date') h+=`<label class="f">Start date<input type="date" id="cpz-date" data-cpzdate="1" min="${w.nextMon}" value="${esc(c.whenDate||'')}"></label>
  ${c.whenDate&&!progStartOk(c.whenDate)?`<div class="small">Pick a date from ${esc(fmtD(w.nextMon,true))} on.</div>`:w.st?`<div class="small">Starts <b>${esc(fmtD(w.st,true))}</b>. ${w.st<w.end?`${cur} runs until then, and stops there.`:w.st>w.end?`${cur} carries on until then.`:'Nothing is replaced.'}</div>`:''}`;
  // An earlier coach-built plan lined up is replaced unless they say otherwise: two coach
  // plans in a row is almost never meant (reported 2026-12-07: the revised plan went in
  // ahead of the first one, which stayed lined up after it).
  const olds=q.filter(x=>x.coach);
  if(olds.length) h+=`<div class="stack" style="gap:6px;margin-top:6px"><b class="small">${olds.length===1?`Your earlier coach-built plan, ${esc(olds[0].coach.name||'unnamed')}, is lined up.`:`${olds.length} earlier coach-built plans are lined up.`}</b>
    <div class="seg wide"><button class="segb${c.keepCp?'':' on'}" data-act="cpzkeepcp" data-v="0" aria-pressed="${!c.keepCp}">Replace it with this one</button><button class="segb${c.keepCp?' on':''}" data-act="cpzkeepcp" data-v="1" aria-pressed="${!!c.keepCp}">Run both</button></div></div>`;
  q=q.filter(x=>!x.coach);
  if(q.length){
    const keep=c.keepQ!==false;
    h+=`<div class="stack" style="gap:6px;margin-top:6px"><b class="small">Lined up after it: ${esc(q.map(x=>x.off?'a week off':pickName(x)).join(', '))}</b>
    <div class="seg wide"><button class="segb${keep?' on':''}" data-act="cpzkeepq" data-v="1" aria-pressed="${keep}">Keep them after this plan</button><button class="segb${keep?'':' on'}" data-act="cpzkeepq" data-v="0" aria-pressed="${!keep}">Clear them</button></div></div>`;
  }
  return h+`</div>`;
}
// The plan as a pick, so it is lined up or switched to by the same code as a book's.
function cpzPick(){ return {coach:clone(cpz.draft),cpMaxWay:Object.assign({},cpz.way),why:[]} }
function cpzGo(){
  const c=cpz; if(!c||!c.draft||cpCheck(c.draft).length) return false;
  for(const id of Object.keys(c.draft.mv||{})) if((c.way[id]||'test')==='enter'){
    const el=document.getElementById('cpz-mx-'+id), v=el?+el.value:0;
    if(!(v>0)){ c.err=`Enter your ${c.draft.mv[id].name} max, or choose to test it.`; render(); return false }
    cpSetMax(id,v,'entered');
  }
  const w=cpzWhen();
  if(!w.k){ c.err='Choose when it starts.'; render(); return false }
  if(!w.st){ c.err=`Pick a start date from ${fmtD(w.nextMon,true)} on.`; render(); return false }
  const pk=cpzPick(), rest=yrItems().filter(x=>x.coach?!!c.keepCp:c.keepQ!==false).map(x=>{ const y=Object.assign({},x); delete y.start; return y });
  const goals=chz&&chz.ctx!=='reason'?Object.assign({},chz.a):null;
  if(goals) mutatePlan(p=>{ p.programGoals=Object.assign({},p.programGoals,{chooser:goals}) });
  if(w.k==='now'){
    const np={name:pk.coach.name||'Coach-built plan',start:w.thisMon,mode:'carry'}, patch=pickPatch(pk,rest);
    if(plan.startMonday>=w.thisMon){ plan=planFor(np,patch); planV++; queueWrite('plan/main',()=>plan) }  // began this week: replaced
    else { const err=beginProgram(np,patch); if(err){ c.err=err; render(); return false } }
    chz=null; cpz=null; mutatePlan(cpzEnd); sel=realToday(); view='today';
    return true;
  }
  if(!(w.st>plan.startMonday)){ c.err=`${progName()} starts ${fmtD(plan.startMonday,true)}. Pick a later date, or Right away.`; render(); return false }
  const o=Object.assign(pickOf(pk),{start:w.st});
  mutatePlan(p=>{ p.nextPrograms=[o].concat(rest); cpzEnd(p) });
  chz=null; cpz=null; chzDone={line:pickLine(pk),start:w.st};
  return true;
}
