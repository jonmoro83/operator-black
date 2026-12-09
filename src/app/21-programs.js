/* ---------- programs: archive and start over ---------- */
// Logs are stored by date and programs never overlap, so a program is just a start
// date plus its plan. Archiving copies the current plan (frozen weeks, maxes, reviews
// included) into programs/<id> with an end date; nothing about the logs changes.
const PREF_KEYS=['cpMax','cpDone','extraDays','coachDaily','coachDebrief','unit','bar','bodyweight','lift3Name','machineNote','l3','acc','basis','tmPct','round','waves','inc','deloadEvery','testEvery','deload','goal','sleepTarget','proteinPerLb','rest','cardio','ivRounds','ivFree','cal','accSlots','accPick','accCustom','accRest','accRestBy','accSwitch','accSwitchBy','supps','suppCustom','warmRoutine','warmCustom','progPath','stempl','cproto','oms','programGoals','hicCluster','hicE','kit'];
let newProg=null;
// "Next deload: Mon 12/28 (after Cycle 2)" from the live calendar
function nextScheduled(kind){
  const t=realToday(), list=weeks();
  const w=list.find(x=>x.kind===kind&&addDays(x.monday,6)>=t);
  const label=kind==='deload'?'deload':'retest';
  if(!w) return 'No '+label+' weeks scheduled.';
  return 'Next '+label+': '+fmtD(w.monday,true)+(w.after?' (after Cycle '+w.after+')':'')+(w.inserted?' (added from Plan)':'')+'.';
}
function progName(p){p=p||plan;return p.programName||('Block '+(p.programSeq||1))}
function archiveList(){return Object.values(programs).sort((a,b)=>a.startMonday<b.startMonday?1:-1)}
function enterArchive(id){
  const p=programs[id]; if(!p) return;
  if(!stash) stash={plan,sel};
  plan=deepMerge(clone(DEF),p.plan); viewing=p; planV++;
  if(sel>p.end||sel<p.startMonday) sel=p.end;
  openWarm.clear(); openPx.clear(); render(); window.scrollTo(0,0);
}
function exitArchive(){
  if(!stash){render();return}
  plan=stash.plan; sel=realToday(); stash=null; viewing=null; planV++;
  render(); window.scrollTo(0,0);
}
// Days this device kept its own version of while the server had a different one.
function syncCard(){
  const list=conflicts(); if(!list.length) return '';
  const label=p=>p.startsWith('logs/')?fmtLong(p.slice(5)):p.startsWith('programs/')?'an archived program':p==='plan/main'?'Your plan and settings':p;
  return `<div class="card"><div class="lift-h"><h2>Changes that crossed</h2><span class="chip">${list.length}</span></div>
  <p class="note" style="margin:0">These were changed on another device while this one still had changes of its own waiting to send. <b>This device\u2019s version was kept</b> and the other was dropped. That is usually what you want, but it is worth a look if something reads wrong.</p>
  <div class="stack">${list.map(c=>`<div class="banner"><div class="small"><b>${esc(label(c.path))}</b><div class="muted">noticed ${esc(fmtD(c.at.slice(0,10),true))} ${esc(c.at.slice(11,16))}</div></div></div>`).join('')}</div>
  <div class="row"><button class="btn ghost" data-act="syncclear">Dismiss</button></div>
  <div class="note">Only ever caused by using the app on two devices at once while one of them is offline. Noted on this device only.</div></div>`;
}

// Accessories in Setup: which jobs each day covers, what is doing each job this block
// and next, and your own additions. The picks are per cycle on purpose \u2014 they are
// program choices, like the cluster lifts, not something to re-decide every session.
let accNew={name:'',slot:'hpull',gear:''}, accLater=false;
let bandNew={n:'',w:''};
// Your bands, with the number you want each logged as. See 01b-accessories.js for why
// this is a list you keep rather than a color chart the app pretends to know.
function bandsCard(){
  const list=bands();
  let h=`<div class="card"><div class="lift-h"><h2>Bands</h2><span class="chip ${list.length?'light':''}">${list.length||'none'}</span></div>
  <p class="note" style="margin:0">A band has a color, not a number, and the color means different things by brand \u2014 Rogue\u2019s own range lists Red twice, at 18 and 115 lb. So these are yours: give each band the weight you want it logged as, and it shows up on any band exercise.</p>`;
  if(list.length) h+=`<div class="stack" style="gap:6px">${list.map(b=>`<div class="row between" style="gap:8px"><span class="acc-role">${esc(b.n)}</span><span class="mono small">${n(b.w)} ${esc(u())}</span><button class="btn sm ghost" data-act="bandrm" data-n="${esc(b.n)}">Remove</button></div>`).join('')}</div>`;
  h+=`<div class="grid3"><label class="f">Color or name<input type="text" id="band-n" data-bandnew="n" value="${esc(bandNew.n)}" placeholder="e.g. Red, or #1 Red"></label>
  <label class="f">Counts as (${esc(u())})<input type="number" inputmode="decimal" step="any" id="band-w" data-bandnew="w" value="${esc(String(bandNew.w))}"></label>
  <label class="f">&nbsp;<button class="btn" data-act="bandadd">Add band</button></label></div>`;
  h+=`<details class="plain"><summary>Start from a maker\u2019s chart</summary><div class="stack" style="margin-top:8px">
  <div class="note">Published figures${u()==='kg'?', converted to kg':''}, added to your list so you can edit them. They are peak resistance at full stretch, so the pull at the bottom of a rep is a good deal less than the number.</div>
  ${Object.entries(BAND_PRESETS).map(([k,set])=>`<div style="border-top:1px solid var(--line);padding-top:8px">
    <div class="row between" style="gap:8px"><span class="acc-role">${esc(set.name)}</span><button class="btn sm" data-act="bandseed" data-v="${k}">Add these</button></div>
    <div class="small muted">${esc(set.note)}</div>
    <div class="mono small" style="word-break:break-word">${set.bands.map(b=>esc(b.n.replace(/^\S+\s/,''))+' '+esc(bandPresetLabel(b))).join(' \u00b7 ')} lb</div></div>`).join('')}
  </div></details>`;
  return h+`</div>`;
}
function accSetupCard(){
  const cyc=accCycleOf(todayStr()), all=accAll();
  // One row per accessory list, not per day: Zulu and Grey Man both run the same list
  // on more than one day, and showing it twice invites you to edit two copies of it.
  const days=[]; const seenAcc=new Set();
  for(const d of tplDays(stemplOf(),weekOf(todayStr()))){
    if(!d.acc||seenAcc.has(d.acc)) continue;
    seenAcc.add(d.acc); days.push([d.acc,d.label||d.short]);
  }
  const later=accLater||cyc==null;              // with no cycle running there is only "later"
  let h=`<div class="card"><h2>Accessories</h2>
  <p class="note" style="margin:0">Each lifting day covers a few jobs and you choose what does each one. The same job can appear on more than one day with a different movement on each. Skipped automatically on heavy weeks and deloads. To change one movement for a single session, use the picker on that day\u2019s card instead.</p>`;
  if(cyc!=null) h+=`<div class="restsel"><span>Editing</span><div class="seg"><button class="segb${later?'':' on'}" data-act="acclater" data-v="0" aria-pressed="${!later}">Cycle ${cyc} (now)</button><button class="segb${later?' on':''}" data-act="acclater" data-v="1" aria-pressed="${later}">Later cycles</button></div></div>
  <div class="small muted">${later?'What a new cycle starts on. Your current block is untouched.':'This block only. Later cycles keep their own choices.'}</div>
  <div class="note"><b>In a session, core work runs last and carries after it</b>, whatever order they are listed in here \u2014 a tired trunk is a worse brace for what follows, and a fried grip is worse still. A superset moves as a pair.</div>`;

  for(const [d,label] of days){
    const sl=accSlots(d), spare=Object.keys(ASLOT).filter(k=>!sl.includes(k));
    h+=`<div style="border-top:1px solid var(--line);padding-top:10px"><div class="small" style="font-weight:650">${label}</div>`;
    if(!sl.length) h+=`<div class="small muted" style="margin-top:4px">Nothing on this day.</div>`;
    for(const k of sl){
      const pick=accPickFor(d,k,later?null:cyc), list=accFor(k,pick);
      h+=`<div style="margin-top:8px"><div class="row between" style="gap:8px"><span class="acc-role">${esc(ASLOT[k].name)}</span><button class="btn sm ghost" data-act="accslotrm" data-day="${d}" data-slot="${k}">Remove</button></div>
      <select data-act-accpick="${d}:${k}" aria-label="${esc(ASLOT[k].name)} on ${esc(label)}">${list.map(x=>`<option value="${x}"${x===pick?' selected':''}>${esc(all[x].name)}${all[x].gear?' \u00b7 '+esc(all[x].gear):''}</option>`).join('')}</select>
      ${accIsSuper(d,k)||accCanSuper(d,k)?`<label class="check small"><input type="checkbox" data-act-super="${d}:${k}" ${accIsSuper(d,k)?'checked':''}> Superset with the next one</label>`:''}</div>`;
    }
    if(spare.length) h+=`<label class="f" style="margin-top:8px">Add a job<select data-act-accadd="${d}"><option value="">Choose\u2026</option>${spare.map(k=>`<option value="${k}">${esc(ASLOT[k].name)}</option>`).join('')}</select></label>`;
    h+=`</div>`;
  }

  const mine=accCustom();
  h+=`<div style="border-top:1px solid var(--line);padding-top:12px"><div class="small" style="font-weight:650">The list</div>
  <p class="small muted" style="margin:2px 0 0">${amAdmin
    ? 'The movements on offer are the shared list, which you curate from the <b>Admin</b> tab.'
    : 'The movements on offer are a shared list. If something you do is missing, ask and it can be added for everyone.'}</p>
  ${mine.length?`<div class="note" style="margin-top:6px">You also have ${mine.length} of your own from before the list was shared \u2014 ${esc(mine.map(x=>x.name).join(', '))} \u2014 and they still work wherever you have already chosen them.</div>`:''}</div>`;

  const legacy=Object.values(plan.acc||{}).some(a=>Array.isArray(a)&&a.length);
  if(legacy) h+=`<div class="banner info"><div class="small">Your old typed-in accessory lists have been replaced by the jobs above. Nothing was lost \u2014 they are still in your plan, and what you ticked on past days still shows on those days.</div></div>`;
  return h+`</div>`;
}

/* The books prescribe no mobility routine. TB1's warm-up is ten minutes of jogging or
   skipping plus warm-up sets; TB3 says to do warm-up sets as required, and to stretch
   a little longer if you are sore. Ageless Athlete is the only one to raise the
   subject and it hands the choice over: "If you have a flexibility or mobility
   protocol you like to follow (not a bad idea), incorporate that as much as you like."
   So this card offers a choice rather than a prescription, and says whose each one is. */
function warmSetupCard(){
  const cur=warmKey();
  const lines=warmMine().map(x=>x.d?x.n+', '+x.d:x.n).join('\n');
  let h=`<div class="card"><h2>Warm-up</h2>
  <p class="note" style="margin:0">None of the four books prescribe a mobility routine \u2014 TB1 asks for ten minutes of easy work and your warm-up sets, and <i>Ageless Athlete</i> says to bring a protocol of your own if you have one. So pick one.</p>
  <div class="seg wide">${Object.entries(WARM_ROUTINES).map(([k,r])=>`<button class="segb" data-act="warmroutine" data-v="${k}" aria-pressed="${k===cur}">${esc(r.name)}</button>`).join('')}</div>
  <div class="small muted">${esc(WARM_ROUTINES[cur].note)}</div>`;
  if(cur==='mine') h+=`<label class="f">Your warm-up<textarea id="warm-mine" data-warmmine rows="8" placeholder="Bike or rower, 5 min\nHip airplane, 8 per side">${esc(lines)}</textarea></label>`;
  h+=`<div class="note"><b>90/90 breathing</b> and <b>90/90 hip switches</b> are in every one of these, including yours \u2014 they are the two we keep whatever else changes.</div>`;
  const items=warmItems();
  h+=`<div class="small muted">${items.length} movement${items.length===1?'':'s'}: ${esc(items.map(x=>x.n).join(' \u00b7 '))}</div>`;
  return h+`</div>`;
}

function archiveBanner(){
  if(schemaAhead) return `<div class="banner alert"><div><b>This copy of the app is out of date.</b> Your training data was last saved by a newer version, and writing to it from here could undo something. Nothing will be saved until you reload. If reloading does not help, close the app and open it again.</div><div><button class="btn sm primary" data-act="reload">Reload</button></div></div>`;
  if(!viewing) return '';
  return `<div class="banner info"><div><b>Viewing ${esc(viewing.name)}</b> · ${fmtD(viewing.startMonday)} – ${fmtD(viewing.end)} · archived, read-only</div><div><button class="btn sm primary" data-act="progexit">Back to current program</button></div></div>`;
}
function programPicker(){
  const list=archiveList(); if(!list.length) return '';
  const cur=stash?stash.plan:plan;
  return `<div class="restsel"><span>Program</span><div class="seg"><button class="segb pv${!viewing?' on':''}" data-act="progexit">${esc(progName(cur))} (current)</button>${list.map(p=>`<button class="segb pv${viewing&&viewing.id===p.id?' on':''}" data-act="progview" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div></div>`;
}
// Maxes to carry into a new program: next cycle's if a review or retest already set
// them, otherwise the current cycle's.
function carryMaxes(){
  const wk=weekOf(realToday()); let c=1;
  if(wk) c=wk.kind==='cycle'?wk.cycle:(wk.nextCycle||wk.refCycle||1);
  const cur=maxFor(c), nx=maxFor(c+1), out={};
  for(const k of LK){const pick=nx[k]&&nx[k].src==='set'?nx[k]:cur[k]; if(pick) out[k]=pick.v}
  return out;
}
function programsCard(){
  if(viewing) return '';
  const list=archiveList(), cm=carryMaxes();
  let h=`<div class="card" id="programs"><h2>Programs and archive</h2><div class="grid2"><label class="f">Current program<input type="text" id="p-pname" data-pbind="programName" value="${esc(plan.programName||'')}" placeholder="${esc(progName())}"></label><label class="f">Started<input type="text" value="${fmtLong(plan.startMonday)}" disabled></label></div>`;
  if(list.length) h+=`<div class="stack small">${list.map(p=>`<div class="row between"><span><b>${esc(p.name)}</b> <span class="muted">${fmtD(p.startMonday)}–${fmtD(p.end)}</span></span><button class="btn sm" data-act="progview" data-id="${p.id}">View</button></div>`).join('')}</div>`;
  if(chzDone) h+=`<div class="banner info"><div class="small"><b>Scheduled: ${esc(chzDone.line)}, from ${esc(fmtD(chzDone.start,true))}.</b> It is on the Plan and the calendar from that week, and starts by itself that Monday.</div><div class="row"><button class="btn sm primary" data-act="chzsee">See it on the calendar</button><button class="btn sm ghost" data-act="chzdoneok">OK</button></div></div>`;
  h+=omsSetup();
  h+=yearSection();
  // The chooser is its own tab (3.107); these open it.
  if(!newProg) h+=`<div class="row"><button class="btn primary" data-act="chznext">${nextQueued()?'Choose something else to follow':'Help me choose what\u2019s next'}</button><button class="btn" data-act="chznow">Change program now\u2026</button><button class="btn ghost" data-act="wzrerun">Run welcome setup again</button></div>`;
  else {
    const carried=activeLifts().filter(k=>cm[k]!=null).map(k=>esc(liftName(k))+' '+(isBW(k)?'+':'')+n(cm[k])).join(' · ')||'no maxes yet';
    h+=`<div class="stack" style="gap:10px;border-top:1px solid var(--line);padding-top:12px">
    <div class="grid2"><label class="f">New program name<input type="text" id="np-name" data-np="name" value="${esc(newProg.name)}"></label><label class="f">Starts (week of)<input type="date" id="np-start" data-np="start" value="${newProg.start}"></label></div>
    <label class="check"><input type="radio" name="np-mode" id="np-carry" data-np="mode" value="carry" ${newProg.mode==='carry'?'checked':''}> <span>Carry my maxes forward <span class="small muted">(${carried})</span></span></label>
    <label class="check"><input type="radio" name="np-mode" id="np-bridge" data-np="mode" value="bridge" ${newProg.mode==='bridge'?'checked':''}> <span>Start with a bridge week and re-test <span class="small muted">(your current maxes show on test days for reference)</span></span></label>
    ${newProg.pick?`<div class="banner info"><div class="small">Starting <b>${esc(pickLine(newProg.pick))}</b>.${newProg.pick.why?` ${esc(newProg.pick.why[0])} <span class="mono muted">${esc(newProg.pick.why[1])}</span>`:''}</div></div>`:nextProgramNote()}
    <p class="note" style="margin:0">${esc(progName())} will be archived. Its calendar, maxes, reviews and every logged session stay viewable here and from History, Status and Plan. Your settings (Lift 3, accessories, rest times, conditioning, wave and deload rules) carry over.</p>
    ${newProg.err?`<div class="banner warn"><div class="small">${esc(newProg.err)}</div></div>`:''}
    <div class="row"><button class="btn primary" data-act="progstart">${newProg.arm?'Tap again to confirm':'Archive and start '+esc(newProg.name||'new program')}</button><button class="btn ghost" data-act="progcancel">Cancel</button></div></div>`;
  }
  return h+`</div>`;
}
/* The chooser (04d-prog-rec.js), drawn. One sheet of questions with the pick below it;
   `btn` says what taking a pick does where it was opened. */
function pickSrc(pk){ if(pk.coach) return 'Coach'; const b=pk.stempl?STEMPL[pk.stempl].book:CPROTO[pk.cproto].book; return b==='ours'?'Ours':b.replace(/^TB(\d)$/,(m,n)=>'TB '+['','I','II','III'][n]) }
function whyList(why){ return `<ul class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px">${why.map(([t,c])=>`<li>${esc(t)} <span class="mono muted">${esc(c==='ours'?'Ours.':c)}</span></li>`).join('')}</ul>` }
function pickCard(pk,btn,extra){
  const T=pk.stempl&&STEMPL[pk.stempl], src=pickSrc(pk);
  return `<div class="card" style="background:var(--bg)"><div class="lift-h"><h2>${esc(pk.oms?'The OMS rotation':pickName(pk))}</h2><span class="chip${src==='Ours'?'':' blue'}">${esc(src)}</span></div>
  ${pk.oms?'':`<div class="small muted">${esc(pickLine(pk))}</div>${T?`<p class="note" style="margin:0">${esc(T.blurb)}</p>`:''}`}${whyList(pk.why)}${pk.cl?pickSessions(pk):''}${extra||''}${btn}</div>`;
}
/* The coach's swaps for your goal (3.106), drawn the same in the chooser and in Setup.
   `st` is {busy, err, res, taken}; `base` the cluster they were asked about, so a swap
   whose session is no longer in it is not offered. Each is taken on its own. */
function swapList(st,base,aim,ask,take){
  const inBase=k=>base.fs.includes(k)||base.e===k;
  if(!st) return `<div class="row"><button class="btn sm" data-act="${ask}">Suggest swaps for my goal</button><span class="small muted">The coach reads “${esc(aim.length>60?aim.slice(0,57)+'…':aim)}”.</span></div>`;
  if(st.busy) return `<div class="small muted">Asking the coach…</div>`;
  if(st.err) return `<div class="banner warn"><div class="small">${esc(st.err)}</div><div><button class="btn sm" data-act="${ask}">Try again</button></div></div>`;
  const sw=(st.res.swaps||[]).map((s,i)=>[s,i]).filter(([s])=>inBase(s.out)||st.taken[s.out]===s.in);
  return `<div class="stack" style="gap:8px;border-top:1px solid var(--line);padding-top:8px"><span class="small" style="font-weight:700">For your goal <span class="chip blue">Coach</span></span>
  ${sw.length?sw.map(([s,i])=>{ const on=st.taken[s.out]===s.in;
    return `<div class="stack" style="gap:4px"><span class="small"><b>${esc(hicNm(s.out))}</b> → <b>${esc(hicNm(s.in))}</b> <span class="chip">${esc(hicTbCat(s.in))}</span>${hicMti(s.in)?' <span class="chip blue">MTI</span>':''}</span>
    <span class="small muted">“${esc(s.quote)}”</span><span class="small">${esc(s.why)}</span>
    <div class="row"><button class="btn sm${on?'':' primary'}" data-act="${take}" data-i="${i}" data-on="${on?0:1}" aria-pressed="${on}">${on?'Taken — undo':'Take this swap'}</button></div></div>` }).join('')
  :'<div class="small">The coach would keep these as they are for that goal.</div>'}
  ${st.res.note?`<p class="note" style="margin:0">${esc(st.res.note)}</p>`:''}
  <div class="note">The coach’s suggestions, not the book’s rules: each quotes your goal and says why. Only sessions you have the kit for, and the mix of kinds is kept.</div></div>`;
}
// The sessions that come with a pick: what its conditioning days will be.
function pickSessions(pk){
  const tag=f=>`<span class="chip">${esc(hicTbCat(f))}</span>${hicMti(f)?' <span class="chip blue">MTI</span>':''}`;
  return `<div class="stack" style="gap:4px"><span class="small" style="font-weight:700">Conditioning sessions</span>
  <ul class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:2px">${pk.cl.fs.map(f=>`<li>${esc(hicNm(f))} ${tag(f)}</li>`).join('')}<li>${esc(hicNm(pk.cl.e))} <span class="chip">E</span></li></ul>
  <p class="note" style="margin:0">${pk.cproto==='green'?'Your E session on the E days, and these in turn on the HIC weeks.':'Each conditioning day recommends one of these and says why.'} Two or three HICs and an E, each kept until you can do its Advanced version, then swapped (TB II p187), mixed by kind (p112), and only ones you have the kit for. Kit is in Setup, under the conditioning cluster.</p></div>`;
}
function chooserSheet(btn){
  const a=chz.a, r=chzResult(), two=r.picks.length>1;
  const tag=k=>{ const g=chzTag(k); return g?` <span class="chip${g.q?' blue':''}">${esc(g.t)}</span>${g.q?` <span class="small muted" style="font-weight:400">“${esc(g.q)}”</span>`:''}`:'' };
  let h=chzGoalBox()+(chzDirty()?`<div class="row"><button class="btn sm ghost" data-act="chzreset">Start over</button><span class="small muted">Clears your goal and every answer.</span></div>`:'')+`<div class="stack" style="gap:0">${CHZ_Q.map((q,j)=>`<div class="stack" style="gap:6px;padding:8px 0;${j?'border-top:1px solid var(--line)':''}"><span class="small" style="font-weight:700">${esc(q.q)}${tag(q.k)}</span><div class="seg">${q.opts.map(([v,l])=>`<button class="segb${a[q.k]===v?' on':''}" data-act="chz" data-k="${q.k}" data-v="${v}" aria-pressed="${a[q.k]===v}">${esc(l)}</button>`).join('')}</div></div>`).join('')}</div>
  <h3>The books suggest</h3>${two?'<p class="note" style="margin:0">Two good paths for where you are: the book’s own, and ours. They differ in what they ask of you first.</p>':''}`;
  const aim=String(chz.aim||(plan.programGoals||{}).aim||'').trim();
  r.picks.forEach((pk,i)=>{ h+=pickCard(pk,btn(pk,i,two),!i&&pk.cl&&aim&&chzCoachOn()?swapList(chz.sw,chzClusterFor(pk,chz.a),aim,'chzswap','chzswaptake'):'') });
  for(const [t,c] of r.notes) h+=`<div class="banner info"><div class="small">${esc(t)} <span class="mono muted">${esc(c)}</span></div></div>`;
  if(r.alts.length) h+=`<h3>Also fits</h3>`+r.alts.map((pk,j)=>pickCard(pk,pk.oms?'<div class="small muted">Set it up under OMS rotation in Setup → Programs.</div>':btn(pk,r.picks.length+j,false))).join('');
  return h;
}
/* The goal box on top of the questions (the prototype's C on top of B). Without the
   coach, or after "Answer the questions myself", the sheet is the questions alone. */
function chzGoalBox(){
  if(!chz||chz.manual||!chzCoachOn()) return '';
  const f=chz.fill||{}, res=f.res, e=res&&res.event, G=e&&YR_GOALS[CHZ_EVENT_GOAL[e.kind]];
  let h=`<div class="stack" style="gap:6px;padding-bottom:8px"><label class="f">What are you training for?<textarea id="chz-aim" data-chzaim rows="3" placeholder="In your own words, e.g. a backcountry ski trip in March, or a week of big hiking days this summer">${esc(chz.aim||'')}</textarea></label>
  <div class="row"><button class="btn${res?'':' primary'}" data-act="chzfill"${f.busy||!String(chz.aim||'').trim()?' disabled':''}>${f.busy?'Reading your goal\u2026':res?'Fill them in again':'Fill these in from my goal'}</button>${res?'':'<button class="btn ghost" data-act="chzmanual">Answer the questions myself</button>'}</div>`;
  if(f.err) h+=`<div class="banner warn"><div class="small">${esc(f.err)}</div></div>`;
  if(res){
    const n=Object.keys(chz.from).length;
    h+=`<p class="note" style="margin:0">${res.summary?esc(res.summary)+' ':''}${n?`${n} answer${n===1?'':'s'} came from your goal; the rest are assumed. Change any that aren\u2019t you.`:'Nothing in it answered the questions, so they are as assumed. Say more, or answer them yourself.'} The pick is the books\u2019, from these answers.</p>`;
    if(G&&chz.ctx!=='wz') h+=`<div class="banner info"><div class="small"><b>A date to plan to: ${esc(fmtLong(e.date))}.</b> Your year can be worked back from it, as ${esc(G.label.toLowerCase())}.${e.quote?` <span class="muted">“${esc(e.quote)}”</span>`:''}</div><div><button class="btn sm" data-act="chzyear">Plan the year back from it</button></div></div>`;
  }
  return h+`</div>`;
}
function chzBtn(ctx){
  const sw=fmtD(chzStart(),true);
  return (pk,i,two)=>ctx==='wz'?(chz.used===i?'<div class="small"><b>✓ Set.</b> Selected in the lists below.</div>':`<button class="btn primary" data-act="chzuse" data-i="${i}">${two?'Choose '+esc(pickName(pk)):'Use this'}</button>`)
    :ctx==='add'?`<button class="btn primary" data-act="chzuse" data-i="${i}">Add to your year</button>`
    :ctx==='next'?`<button class="btn primary" data-act="chzuse" data-i="${i}">Line it up for ${esc(sw)}</button>`
    :`<button class="btn primary" data-act="chzuse" data-i="${i}">Switch to this</button>`;
}
// Programs: what comes next, and a change asked for with weeks still to run. The
// user's call (2026-11-15): the books' reasons first, "line it up" as the main button,
// and switching now only after saying what changed, then a second tap on the form.
function chooserFlow(){
  const c=chz, cur=progName(), wl=progWeeksLeft(), sw=esc(fmtD(c.ctx==='next'?chzStart():progSwitchMonday(),true)), hs=progHandovers();
  let h=`<div class="stack" style="gap:10px;border-top:1px solid var(--line);padding-top:12px">`;
  if(c.ctx==='next'){
    const nx=chzBookNext();
    const st=chzStart(), hk=(hs.find(x=>x.start===st)||{}).k;
    h+=`<h3>After ${esc(cur)}</h3>${yrFromSeg(hs,st,'chzstart',x=>x.start,'Start it')}
    ${hk==='handover'?`<p class="note" style="margin:0">It hands over on ${sw}${wl>0?`, ${wl} week${wl===1?'':'s'} from now`:''}. What you pick starts by itself then, and the Plan shows it from that week; nothing changes before.</p>`:`<p class="note" style="margin:0">What you pick starts by itself on ${esc(fmtD(st,true))}, and the Plan shows it from that week; nothing changes before.</p>`}`
      +pickCard(nx,`<button class="btn primary" data-act="chzlinebook">Line it up for ${sw}</button>`).replace(/<span class="chip blue">[^<]*<\/span>/,'<span class="chip blue">The books’ next step</span>')
      +(c.full?chooserSheet(chzBtn('next')):`<button class="btn" data-act="chzfull">${chzCoachOn()?'Something else: describe your goal, or answer the questions':'Something else: answer the questions'}</button>`);
  } else if(c.ctx==='warn'){
    h+=`<h2>You’re ${wl} weeks from the end of this one</h2><div class="banner warn"><ul class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px"><li>Keep a cluster for at least two blocks before changing it. <span class="mono muted">TB I p49</span></li><li>The book’s best strength phase is two blocks between tests. Switching now leaves this block untested, so the next program starts from the maxes you have now. <span class="mono muted">TB I p33</span></li></ul></div>
    <button class="btn primary" data-act="chzctx" data-v="next">Line up the change for ${sw} instead</button><button class="btn" data-act="chzctx" data-v="reason">I need to switch now</button><button class="btn ghost" data-act="chzclose">Keep going with ${esc(cur)}</button>`;
    return h+`</div>`;
  } else if(c.ctx==='reason'){
    h+=`<h2>What’s changed?</h2><p class="note" style="margin:0">The books have an answer for most reasons to switch.</p><div class="stack" style="gap:6px">${Object.entries(CHZ_WHY).map(([k,x])=>`<button class="btn${c.reason===k?' primary':''}" style="justify-content:flex-start" data-act="chzreason" data-v="${k}" aria-pressed="${c.reason===k}">${esc(x.label)}</button>`).join('')}</div>`;
    if(c.reason){ const pk=CHZ_WHY[c.reason].pick();
      h+=pk?pickCard(pk,`<button class="btn primary" data-act="chzswitchwhy">Switch to ${esc(pickName(pk))} now</button><button class="btn ghost" data-act="chzctx" data-v="now">Choose from all of them</button>`)
        :`<div class="card" style="background:var(--bg)"><p class="note" style="margin:0">The book’s answer to wanting something different is to finish the block: change the cluster at the start of the next one instead. <span class="mono muted small">TB I p49</span></p><button class="btn primary" data-act="chzctx" data-v="next">Line it up for ${sw}</button><button class="btn" data-act="chzctx" data-v="now">Switch now anyway</button></div>`;
    }
  } else if(c.ctx==='add'){
    h+=`<h3>Add to your year</h3>`+chooserSheet(chzBtn('add'));
  } else if(c.ctx==='now'){
    h+=`<h3>Change program now</h3><p class="note" style="margin:0">The new program starts next week, with your maxes carried over.</p>`+chooserSheet(chzBtn('now'));
  }
  return h+chzBar()+`<div class="row"><button class="btn ghost" data-act="chzclose">Cancel</button></div></div>`;
}
// The pinned bar: one obvious button that schedules what the chooser picked.
function chzBar(){
  const c=chz; if(!c||!['next','add','now'].includes(c.ctx)) return '';
  const pk=chzMain(); if(!pk||pk.oms) return '';
  const two=c.full&&chzResult().picks.length>1;
  const when=c.ctx==='next'?fmtD(chzStart(),true):c.ctx==='now'?'next week':'';
  const lbl=c.ctx==='now'?`Switch to ${pickName(pk)} next week…`:c.ctx==='add'?`Add ${pickName(pk)} to your year`:`Schedule ${pickName(pk)} from ${when}`;
  return `<div class="chz-bar"><div class="small"><b>${esc(pickLine(pk))}</b>${two?'<span class="muted"> · or choose the other path above</span>':''}</div><button class="btn primary" data-act="chzschedule">${esc(lbl)}</button></div>`;
}
/* What the books suggest after this program (04d-prog-rec.js), said beside the form.
   Advice only: the new program starts on your current settings, and Setup is where the
   template and protocol change. */
function nextProgramNote(){
  const cur={stempl:stemplKey(),cproto:cprotoKey(),path:plan.progPath||''}, nx=nextProgram(cur,carryMaxes());
  const T=STEMPL[nx.stempl], P=CPROTO[nx.cproto], same=nx.stempl===cur.stempl&&nx.cproto===cur.cproto;
  return `<div class="banner info"><div class="small"><b>What the books suggest next:</b> ${same?'the same again':esc((T?T.name+' with ':'')+P.name)}.${nx.why.map(([t,c])=>` ${esc(t)} <span class="muted">${esc(c)}</span>`).join('')}${same?'':' Change the template and protocol in Setup \u2192 Program once it starts.'}</div></div>`;
}
function startProgram(){
  const err=beginProgram(newProg,newProg.pick?pickPatch(newProg.pick,newProg.queued?yrItems().slice(newProg.pick.qi+1):null):undefined);
  if(err){newProg.err=err;newProg.arm=false;render();return}
  newProg=null; sel=realToday(); view='today'; render(); window.scrollTo(0,0);
}
/* Archive the current program and start the next. Returns what stopped it, or null.
   `patch` is for a caller that knows more about the program being started than a name
   and a date: the OMS rotation uses it to set the next block's template. */
function beginProgram(np,patch){
  const start=mondayOf(np.start||realToday());
  if(start<=plan.startMonday) return 'The new program has to start after '+fmtLong(plan.startMonday)+'.';
  if(start<mondayOf(realToday())) return 'Pick this week or a later one. Past weeks belong to the current program.';
  const end=addDays(start,-1), oldName=progName();
  // Stamp format and activity on this program's conditioning entries so they keep
  // their meaning once the plan that implied them is archived.
  for(const [d,L] of Object.entries(logs)) if(d>=plan.startMonday&&d<=end&&L.hic){const f=effFmt(d);if(f&&!L.hic.format)setLog(d,'hic.format',f);if(!L.hic.mod)setLog(d,'hic.mod',modOf(d))}
  let id='p-'+plan.startMonday.replace(/-/g,''); while(programs[id]) id+='b';
  programs[id]={id,name:oldName,startMonday:plan.startMonday,end,archivedAt:realToday(),plan:clone(plan)};
  queueWrite('programs/'+id,()=>programs[id]);
  plan=planFor(np,patch); planV++; queueWrite('plan/main',()=>plan);
  return null;
}
/* The plan a new program starts on: your settings and maxes carried, then the caller's
   patch. Pure, so the lined-up program can be drawn before it starts (21e-year.js). */
function planFor(np,patch){
  const start=mondayOf(np.start||realToday());
  const cm=carryMaxes(), keep={}; for(const k of PREF_KEYS) if(plan[k]!==undefined) keep[k]=clone(plan[k]);
  const next=deepMerge(clone(DEF),keep);
  next.startMonday=start; next.programName=np.name||('Block '+((plan.programSeq||1)+1)); next.programSeq=(plan.programSeq||1)+1;
  if(np.mode==='carry'){next.bridge=false;next.maxes=Object.assign({},clone(DEF.maxes),cm)}
  else {next.bridge=true;next.maxes=clone(DEF.maxes);next.prevMaxes=cm}
  // A program started by hand while the rotation is on takes its place in it by its
  // template, or stands outside it; either way the old block's end date does not follow it.
  if(patch) patch(next); else omsRebase(next);
  return next;
}

/* ---------------- rearranging in the calendar ----------------
Pick a session, pick the day, done. There is no mode to turn on first and no chooser
afterwards, because there is only one thing a move can mean now: that session happens
on that day. `calMove` holds the session being carried, as {monday, slot, from}. */
let calMove=null;
/* A tap and a drop both land here. The first tap picks a session up -- the first one
   on the day, since a cell that holds two shows both and either is a reasonable thing
   to mean -- and the second puts it down. */
function calTarget(d){
  if(!d||viewing) return false;
  if(!calMove){
    const ss=dayPlans(d); if(!ss.length) return false;
    calMove={monday:ss[0].sess.monday,slot:ss[0].sess.slot,from:d}; render(); return true;
  }
  if(calMove.from===d){ calMove=null; render(); return true }
  if(idxOf(d)<0) return false;
  offerUndo('Session moved',snapPlan());
  moveSession(calMove.monday,calMove.slot,d);
  calMove=null; openWarm.clear(); openPx.clear(); render();
  return true;
}
function calCancel(){ calMove=null; render() }
function calCard(){
  const t=realToday();
  if(!calMonth) calMonth=(viewing?viewing.end:(sel||t)).slice(0,7);
  const y=+calMonth.slice(0,4), m=+calMonth.slice(5,7);
  const first=S(Date.UTC(y,m-1,1)), last=S(Date.UTC(y,m,0)), start=mondayOf(first);
  const rows=Math.round(((D(mondayOf(last))-D(start))/864e5)/7)+1;
  const live=!viewing;
  // Dragging needs touch-action off the cells, and it is always available now, so the
  // class goes on whenever the calendar is live rather than only in a mode.
  if(document.body) document.body.classList.toggle('rearranging',!!live);
  let h=`<div class="card"><div class="dnav"><button class="btn sm ghost" data-act="calm" data-v="-1" aria-label="Previous month">\u2039</button><h2 style="flex:1;text-align:center">${MON[m-1]} ${y}</h2><button class="btn sm ghost" data-act="calm" data-v="1" aria-label="Next month">\u203a</button></div>`;
  if(live&&calMonth!==t.slice(0,7)) h+=`<div class="row"><button class="btn sm ghost" data-act="calm" data-v="0">This month</button></div>`;
  if(live) h+=`<div class="banner info"><div class="small">${calMove
    ? `Carrying <b>${esc(dayPlanSlot(addDays(calMove.monday,calMove.slot),calMove.slot).short||'Session')}</b>. Tap the day to do it on \u2014 any day, any week. Nothing else will move.`
    : 'Drag a session to another day, or tap it and then tap where it should go. Only what you move moves; a day can hold more than one, and a day with none is a rest day.'}</div>${calMove?`<div class="row"><button class="btn sm ghost" data-act="calcancel">Cancel</button></div>`:''}</div>`;
  h+=`<div class="cal"><div class="cal-h">${DAYN.map(d=>`<span>${d[0]}</span>`).join('')}</div>`;
  // From its first Monday, the lined-up program: drawn as it will be, not movable yet.
  for(let r=0;r<rows;r++) h+=withFuture(addDays(start,r*7),()=>{
    const mon=addDays(start,r*7), wk=weekOf(mon), wt=wk?weekTitle(wk):null, fut=!!previewing;
    let h=fut&&mon===previewing.startMonday?`<div class="cal-w"><span class="chip blue">Lined up</span><b>${esc(fpC.line)}</b></div>`:'';
    h+=`<div class="cal-w">${wt?`<b>${esc(wt.t)}</b><span class="chip ${wt.cls}">${esc(wt.chip)}</span>${isReordered(mon)?'<span class="chip blue">days moved</span>':''}`:'<span class="muted">Before the program starts</span>'}</div>`;
    for(let i=0;i<7;i++){
      const d=addDays(mon,i), ss=dayPlans(d), out=d<first||d>last, st=sessState(d,t);
      const picked=!!(calMove&&calMove.from===d), moved=ss.some(x=>x.moved);
      const lbl=ss.length?ss.map(x=>x.short||'Session').join(' + '):'';
      h+=`<button class="cal-d${out?' out':''}${d===t?' today':''}${d===sel&&!calMove?' sel':''}${picked?' picked':''}${moved?' shifted':''}" data-act="${live&&!fut?'calpick':'open'}" data-date="${d}" aria-label="${fmtLong(d)} ${esc(lbl)}"><span class="n">${+d.slice(8)}</span><span class="l">${esc(lbl)}</span><span class="dot ${calMove?'':st}"></span></button>`;
    }
    return h;
  });
  h+=`</div>`;
  if(!calMove) h+=`<div class="row small muted" style="gap:12px"><span><i class="lg done"></i>done</span><span><i class="lg missed"></i>missed</span></div>`;
  return h+`</div>`;
}
function vPlan(){
  const head=`<div class="card" style="padding:10px 12px"><div class="seg">${[['list','Weeks'],['cal','Calendar']].map(([v,l])=>`<button class="segb${planMode===v?' on':''}" data-act="planmode" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  return head+(planMode==='cal'?calCard():vPlanList());
}
function planRow(wk,ti,fut){
  const wt=weekTitle(wk), past=wk.idx<ti, cur=wk.idx===ti;
  let done=0,tot=0; for(let d=0;d<7;d++){const dd=addDays(wk.monday,d),p=dayPlan(dd); if(p.t!=='off'){tot++; if(lg(dd).done) done++}}
  const hol=[];for(let d=0;d<7;d++){const dd=addDays(wk.monday,d),x=holidayOn(dd);if(x)hol.push(x)}
  let h='', sub=[];
  if(wk.kind==='cycle') sub.push('Plyo: '+plyoPhase(wk).name);
  if(wk.kind==='cycle'&&wk.w===1){const m=maxFor(wk.cycle);sub.push(activeLifts().map(k=>m[k]?n(m[k].v):'—').join(' / '))}
  if(hol.length) sub.push('⚑ '+hol.join(', '));
  let menu='';
  if(!past&&!fut){
    const opts=[];
    if(wk.kind==='bb') opts.push(`<button class="btn sm" data-act="bbremove" data-monday="${wk.monday}">Remove the whole block</button>`);
    else if(wk.inserted) opts.push(`<button class="btn sm" data-act="uninsert" data-monday="${wk.monday}">Remove this week</button>`);
    else if(wk.rule) opts.push(`<button class="btn sm" data-act="skip" data-rule="${wk.rule}">Skip this ${wk.kind==='test'?'retest':'deload'}</button>`);
    if(!wk.inserted) opts.push(`<span class="lbl">Start here instead</span><button class="btn sm" data-act="bbadd" data-monday="${wk.monday}" data-ver="standard">Base Building · 8 weeks</button><button class="btn sm ghost" data-act="bbadd" data-monday="${wk.monday}" data-ver="strength">Base Building · strength-first</button><button class="btn sm ghost" data-act="bbadd" data-monday="${wk.monday}" data-ver="mass">Base Building · TB III · 6 weeks</button>`);
    if(!wk.inserted) opts.push(`<span class="lbl">Insert this week</span>${['deload','test','bridge3','travel','off'].map(k=>`<button class="btn sm" data-act="insert" data-kind="${k}" data-monday="${wk.monday}">${{deload:'Deload',test:'Retest',bridge3:'Bridge · TB III',travel:'Travel',off:'Off week'}[k]}</button>`).join('')}`);
    menu=`<details class="menu"><summary>Change</summary><div class="pop">${opts.join('')}</div></details>`;
  }
  h+=`<div class="wk-row${cur?' cur':''}${past?' past':''}"><div class="wk-date">${fmtD(wk.monday)}–${fmtD(addDays(wk.monday,6))}</div><div class="wk-main"><div class="row" style="gap:8px"><span class="t">${wt.t}</span><span class="chip ${wt.cls}">${wt.chip}</span>${wk.inserted?'<span class="chip">Added</span>':''}</div>${sub.length?`<div class="small muted">${esc(sub.join(' · '))}</div>`:''}</div><div class="row" style="gap:6px;justify-content:flex-end">${done?`<span class="small mono muted">${done}/${tot}</span>`:''}${menu}</div></div>`;
  return h;
}
function vPlanList(){
  const t=todayStr(), ti=Math.max(0,idxOf(t)), list=weeks(ti+planShow+2), from=Math.max(0,ti-4), to=ti+planShow;
  let h=`<div class="card" style="gap:6px"><h2>Plan</h2><p class="note" style="margin:0">Cycles run back to back forever. Deload every ${+plan.deloadEvery?plan.deloadEvery+' cycle'+(plan.deloadEvery>1?'s':''):'— (off)'} · retest every ${+plan.testEvery?plan.testEvery+' cycle'+(plan.testEvery>1?'s':''):'— (off)'}. Add a deload, retest or off week anywhere; everything after it shifts back a week.</p></div><div class="card" style="gap:0;padding-block:4px">`;
  const fs=(futurePlan()||{}).startMonday;
  for(let i=from;i<=to&&i<list.length;i++){
    if(fs&&list[i].monday>=fs) break;
    h+=planRow(list[i],ti,false);
  }
  // From the handover, the lined-up program's weeks: drawn as they will be, changed in
  // Setup → Programs until it starts.
  const end=list[Math.min(to,list.length-1)].monday;
  if(fs&&end>=fs) h+=withFuture(fs,()=>{
    const L=weeks(idxOf(end)+2);
    let g=`<div class="wk-row"><div class="wk-main"><div class="row" style="gap:8px"><span class="chip blue">Lined up</span><b>${esc(fpC.line)}</b></div><div class="small muted">Starts by itself ${fmtD(fs,true)}.</div></div></div>`;
    for(let k=idxOf(fs);k>=0&&k<L.length&&L[k].monday<=end;k++) g+=planRow(L[k],-1,true);
    return g;
  });
  h+=`</div><div class="row"><button class="btn" data-act="more">Show 26 more weeks</button></div>`;
  const sk=Object.keys(plan.skips||{}).filter(k=>plan.skips[k]);
  if(sk.length) h+=`<div class="card"><h3>Skipped</h3><div class="row">${sk.map(k=>{const [kind,c]=k.split('@');return `<button class="btn sm" data-act="unskip" data-rule="${k}">Restore ${kind==='test'?'retest':'deload'} after Cycle ${c}</button>`}).join('')}</div></div>`;
  return h;
}

let histSec='all';
const HIST_SECS=[['all','All'],['reports','Reports'],['maxes','Maxes'],['recovery','Recovery'],['cond','Cond.'],['jumps','Jumps'],['sessions','Sessions']];
function vHistory(){
  const t=todayStr(), wk=weekOf(t), curC=wk?(wk.kind==='cycle'?wk.cycle:(wk.nextCycle||wk.refCycle)):1;
  const list=weeks(), range={};
  for(const w of list){ if(w.kind==='cycle'){ (range[w.cycle]||(range[w.cycle]={a:w.monday,b:w.monday})).b=w.monday } }
  const show=k=>histSec==='all'||histSec===k;
  let h=`<div class="card" style="padding:10px 12px"><div class="seg" role="tablist" aria-label="History sections">${HIST_SECS.map(([v,l])=>`<button class="segb pv${histSec===v?' on':''}" role="tab" aria-selected="${histSec===v}" data-act="histsec" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  if(show('all')) h+=sixMonthCard(t);
  if(show('reports')) h+=reportsCard();
  if(show('maxes')){
    h+=`<div class="card"><h2>Maxes by cycle</h2><p class="note" style="margin:0">Type a number to override a cycle. Blank cells follow the previous cycle plus the increment. Later cycles update automatically.</p><div class="tbl-wrap"><table><thead><tr><th>Cycle</th><th>Dates</th>${activeLifts().map(k=>`<th class="n">${esc(liftName(k))}</th>`).join('')}</tr></thead><tbody>`;
    for(let c=1;c<=curC+(viewing?0:2);c++){
      const m=maxFor(c), r=range[c], o=plan.cycleMaxes[c]||{};
      h+=`<tr class="${c===curC?'cur':c<curC?'past':''}"><td><b>${c}</b></td><td class="small mono">${r?fmtD(r.a)+'–'+fmtD(addDays(r.b,4)):''}</td>${activeLifts().map(k=>c===1&&(o[k]==null||o[k]==='')?`<td class="n"><span title="Set in Setup">${m[k]?n(m[k].v):'—'}</span></td>`:`<td class="n"><input type="number" inputmode="decimal" step="any" id="cm-${c}-${k}" data-cmax="${c}.${k}" value="${o[k]??''}" placeholder="${m[k]?n(m[k].v):''}" aria-label="Cycle ${c} ${esc(liftName(k))}"></td>`).join('')}</tr>`;
    }
    h+=`</tbody></table>`;
    // The line per lift, moved here from Status: a trend belongs where the table is.
    {
      let g='', anyChart=false;
      for(const k of activeLifts()){
        const pts=[];for(let c=1;c<=curC+(viewing?0:1);c++){const m=maxFor(c)[k];if(m)pts.push({y:m.v,xl:'C'+c,hollow:c>curC,tip:`Cycle ${c}: ${n(m.v)} ${u()}${m.src==='set'?' (tested/set)':m.src==='proj'?' (projected)':''}`})}
        const cur=maxFor(curC)[k], base=maxFor(1)[k], hv=heavySet(k);
        if(pts.length<2&&!hv) continue;
        if(pts.length>=2) anyChart=true;
        // Where the number came from. A set logged heavier than prescribed is the only
        // thing here that is evidence of a new max rather than a restatement of the old.
        let note='';
        if(hv){
          let say='';
          if(hv.off){ const d=Math.round(hv.e-hv.max);
            say=` You logged your own weight, which implies <b class="mono">${n(Math.round(hv.e))}</b> — ${d===0?'the max it replaced':(d>0?n(d)+' '+u()+' above':n(-d)+' '+u()+' below')+' the max for that cycle'}.`; }
          else if(hv.grinder) say=' It ground, which is what the end-of-cycle review reads.';
          note=`<div class="small muted">Heaviest set completed: <b class="mono">${fmtLoad(k,hv.w)} × ${hv.r}</b> at ${hv.p}% on ${fmtD(hv.d,true)}.${say}</div>`;
        }
        g+=`<div class="sm"><div class="sm-h"><b>${esc(liftName(k))}</b>${cur?`<span class="v">${n(cur.v)}<small>${u()}${base&&cur.v!==base.v?` · ${cur.v>base.v?'+':''}${n(cur.v-base.v)} since C1`:''}</small></span>`:''}</div>${pts.length>=2?lineChart(pts,{label:liftName(k)+' max by cycle',minStep:+plan.round[k]||5}):''}${note}</div>`;
      }
      if(g) h+=`<div class="sm-grid" style="margin-top:16px">${g}</div>${anyChart?'<div class="small muted">Hollow is next cycle, projected.</div>':''}`;
    }
    h+=`</div>`;
  }
  // Recovery
  if(show('recovery')){
    const cis=progLogs().filter(([d,L])=>L.checkin&&readiness(L.checkin)!=null).sort((a,b)=>a[0]<b[0]?1:-1).slice(0,14);
    h+=`<div class="card"><h2>Recovery</h2>`;
    if(!cis.length) h+=`<div class="empty">No check-ins yet. Answer the daily check-in on the Today tab and your readiness trend shows up here.</div>`;
    else{
      const avg=(f)=>{const xs=cis.slice(0,7).map(([d,L])=>L.checkin[f]).filter(v=>v!=null&&v!=='').map(Number);return xs.length?(xs.reduce((a,b)=>a+b,0)/xs.length):null};
      const ar=cis.slice(0,7).map(([d,L])=>readiness(L.checkin));const ra=ar.reduce((a,b)=>a+b,0)/ar.length;
      h+=`<div class="grid3"><div class="stack" style="gap:2px"><span class="small muted">Readiness · last 7</span><span class="big" style="font-size:34px">${Math.round(ra)}</span></div><div class="stack" style="gap:2px"><span class="small muted">Sleep · last 7</span><span class="big" style="font-size:34px">${avg('sleepH')!=null?avg('sleepH').toFixed(1):'—'}<small>h</small></span></div><div class="stack" style="gap:2px"><span class="small muted">Bodyweight</span><span class="big" style="font-size:34px">${latestBw(todayStr())?n(latestBw(todayStr())):'—'}<small>${u()}</small></span></div></div>`;
      const rd=[];for(let i=27;i>=0;i--){const d=addDays(t,-i),r=readiness(ci(d));if(r!=null)rd.push({d,r})}
      if(rd.length>=2) h+=`<div class="sm" style="margin:12px 0"><div class="sm-h"><b>Readiness \u00b7 28 days</b><span class="v">${rd[rd.length-1].r}<small>latest</small></span></div>${lineChart(rd.map(x=>({y:x.r,xl:fmtD(x.d),tip:`${fmtD(x.d,true)}: readiness ${x.r}`})),{min:0,max:100,label:'Readiness'})}</div>`;
      h+=`<div class="tbl-wrap"><table><thead><tr><th>Date</th><th class="n">Ready</th><th class="n">Sleep</th><th class="n">Energy</th><th class="n">Sore</th><th class="n">BW</th></tr></thead><tbody>${cis.map(([d,L])=>{const c=L.checkin,r=readiness(c),lv=rLevel(r);return `<tr><td>${fmtD(d,true)}</td><td class="n"><span class="chip ${lv.cls}">${r}</span></td><td class="n">${c.sleepH!=null&&c.sleepH!==''?n(c.sleepH):'—'}</td><td class="n">${c.energy||'—'}</td><td class="n">${c.soreness||'—'}</td><td class="n">${c.bw?n(c.bw):'—'}</td></tr>`}).join('')}</tbody></table></div>`;
    }
    h+=`</div>`;
  }
  // HIC
  if(show('cond')){
    const hic=hicSessions().reverse();
    h+=`<div class="card"><h2>Conditioning</h2>`;
    if(!hic.length) h+=`<div class="empty">No conditioning logged yet. Results you enter on HIC and LISS days show up here.</div>`;
    else{
      const groups={};for(const x of hic) if(x.f!=='liss'&&!(HIC[x.f]||{}).noCompare&&x.v!=null){const key=hicKey(x.mod,x.f);(groups[key]=groups[key]||[]).push(x)}
      const unitSmall=un=>un==='mm:ss'?'':`<small style="font-size:13px;color:var(--muted);margin-left:3px">${esc(un)}</small>`;
      const top=Object.keys(groups).sort((a,b)=>groups[b].length-groups[a].length).slice(0,4);
      if(top.length) h+=`<div class="grid4">${top.map(key=>{const xs=groups[key],[m,f]=key.split('|'),b=hicBest(f,xs);return `<div class="stack" style="gap:2px"><span class="small muted">${hicTitle(m,f)}</span><span class="big" style="font-size:34px">${resStr(b,xs[0].u)}${unitSmall(xs[0].u)}</span><span class="small muted">best · ${xs.length} logged</span></div>`}).join('')}</div>`;
      {
        const keys=Object.keys(groups).sort((a,b)=>groups[b].length-groups[a].length).slice(0,6);
        const g=keys.map(key=>{const xs=groups[key].slice().reverse().slice(-24),[m,f]=key.split('|'),best=hicBest(f,xs),un=xs[xs.length-1].u;
          if(xs.length<2) return '';
          return `<div class="sm"><div class="sm-h"><b>${hicTitle(m,f)}</b><span class="v">${resStr(best,un)}<small>${un==='mm:ss'?'':esc(un)+' '}best</small></span></div>${lineChart(xs.map(x=>({y:x.v,xl:fmtD(x.d),tip:`${fmtD(x.d,true)}: ${resLine(x.v,x.u)}`})),{label:hicTitle(m,f).replace(' \u00b7 ',' '),minStep:1})}</div>`}).filter(Boolean).join('');
        if(g) h+=`<div class="sm-grid" style="margin:16px 0">${g}</div>`;
      }
      h+=`<div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Format</th><th>Activity</th><th class="n">Result</th></tr></thead><tbody>${hic.slice(0,20).map(x=>`<tr><td>${fmtD(x.d,true)}</td><td>${HIC[x.f].name}${x.shape?` <span class="small muted">${esc(x.shape)}</span>`:''}</td><td>${hicBook(x.f)?'<span class="small muted">TB II</span>':esc(x.mod==='other'&&x.what?x.what:MOD[x.mod].name)}${x.load?` <span class="small muted">(${n(x.load)} ${u()})</span>`:''}</td><td class="n">${[x.v!=null?resLine(x.v,x.u):'',x.min?x.min+' min':'',x.elev?'↑'+n(x.elev)+' '+elevUnit():'',flatEquiv(x)!=null?'≈ '+n(flatEquiv(x))+' '+x.u+' flat':''].filter(Boolean).join(' · ')||'—'}</td></tr>`).join('')}</tbody></table></div>`;
    }
    h+=`</div>`;
  }
  // Jumps
  if(show('jumps')){
    const jm=progLogs().filter(([d,L])=>(L.plyo&&(L.plyo.best||L.plyo.mark))||(L.jumps&&(L.jumps.broad||L.jumps.vertical))).sort((a,b)=>a[0]<b[0]?1:-1);
    h+=`<div class="card"><h2>Jumps</h2>`;
    {
      const bj=jm.map(([d,L])=>({d,v:+((L.jumps&&L.jumps.broad)||(L.plyo&&(L.plyo.best||L.plyo.mark))||0)})).filter(x=>x.v).sort((a,b)=>a.d<b.d?-1:1).slice(-24);
      if(bj.length>=2) h+=`<div class="sm" style="margin-bottom:12px"><div class="sm-h"><b>Broad jump</b><span class="v">${r1(Math.max(...bj.map(x=>x.v)))}<small>in best</small></span></div>${lineChart(bj.map(x=>({y:x.v,xl:fmtD(x.d),tip:`${fmtD(x.d,true)}: ${r1(x.v)} in`})),{label:'Broad jump',minStep:1})}</div>`;
    }
    h+=jm.length?`<div class="tbl-wrap"><table><thead><tr><th>Date</th><th class="n">Broad</th><th class="n">Vertical</th><th class="n">Triple</th></tr></thead><tbody>${jm.slice(0,15).map(([d,L])=>`<tr><td>${fmtD(d,true)}</td><td class="n">${n((L.jumps&&L.jumps.broad)||(L.plyo&&(L.plyo.best||L.plyo.mark)))}</td><td class="n">${n(L.jumps&&L.jumps.vertical)}</td><td class="n">${n(L.jumps&&L.jumps.triple)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty">No jumps yet. Log Thursday's first broad jump on the plyo card, or a full set on a test day.</div>`;
    h+=`</div>`;
  }
  // Sessions
  if(show('sessions')){
    const ss=progLogs().filter(([d,L])=>L.done||L.notes).sort((a,b)=>a[0]<b[0]?1:-1).slice(0,20);
    h+=`<div class="card"><h2>Recent sessions</h2>`+(ss.length?`<div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Session</th><th class="n">RPE</th><th>Notes</th></tr></thead><tbody>${ss.map(([d,L])=>`<tr><td><button class="btn sm ghost" data-act="open" data-date="${d}">${fmtD(d,true)}</button></td><td>${esc(dayPlan(d).short||'')}</td><td class="n">${L.rpe||'—'}</td><td class="small">${esc((L.notes||'').slice(0,80))}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty">Nothing logged yet. Mark a session done on Today and it appears here with its RPE and notes.</div>`)+`</div>`;
  }
  return h;
}

function pIn(path,val,attrs){return `<input type="number" inputmode="decimal" step="any" id="p-${path.replace(/\./g,'-')}" data-pbind="${path}" data-type="num" value="${val??''}" ${attrs||''}>`+oddNote(path,val)}
// Zulu runs half the cluster at a time. Which lifts are in which half is yours: TB's
// whole cluster idea is that you choose the lifts, and the book's own suggested splits
// differ from one example to the next.
function halvesCard(){
  const H=halvesOf();
  const label=k=>k==='l3'?'Lift 3 ('+esc(liftName(l3On()[0]).toLowerCase())+' etc.)':esc(liftName(k));
  const where=k=>H.a.includes(k)?'a':H.b.includes(k)?'b':'';
  let h=`<div class="restsel" style="display:block"><span>The two halves</span>
  <div class="stack" style="gap:6px;margin-top:6px">`;
  for(const k of HALF_KEYS){
    const w=where(k);
    h+=`<div class="row between" style="gap:8px"><span class="acc-role">${label(k)}</span>
    <div class="seg">${[['a','A'],['b','B'],['','Off']].map(([v,t])=>`<button class="segb${w===v?' on':''}" data-act="half" data-k="${k}" data-v="${v}" aria-pressed="${w===v}">${t}</button>`).join('')}</div></div>`;
  }
  h+=`</div><div class="note" style="margin-top:6px">A is ${esc(H.a.map(k=>k==='l3'?'Lift 3':liftName(k)).join(' + '))} \u00b7 B is ${esc(H.b.map(k=>k==='l3'?'Lift 3':liftName(k)).join(' + '))}. The book's suggestion is bench and squat against deadlift and overhead press. A half left empty falls back to the default.</div></div>`;
  return h;
}
// One row of seven, with every chosen day lit and numbered when there are two. `act` is
// the click action to fire, so the wizard and Setup draw the identical control.
function plyoDayRow(days,per,act){
  const order=days.slice().sort((a,b)=>a-b);
  return `<div class="row wrap" style="gap:6px">${DAYN.map((nm,i)=>{
    const at=order.indexOf(i), on=at>=0;
    return `<button class="btn sm${on?' primary':''}" data-act="${act}" data-v="${i}" aria-pressed="${on}">${nm}${on&&per===2?` <small>${at+1}</small>`:''}</button>`;
  }).join('')}</div>`;
}
// Plyos: everything about them that is a setting, in one card like every other part of
// the program. Moving a session for a single week is the Move… sheet's job, not this
// one, and the phases and exercises are in the Guide where the rest of the reference is.
function plyoCardSetup(){
  const on=plan.plyoOn!==false, d=plyoDowDefault(), two=plyoPerWeek()===2;
  let h=`<div class="card"><div class="lift-h"><h2>Plyometrics</h2><span class="chip ${on?'light':''}">${on?(two?esc(DAYN[d])+' and '+esc(DAYN[plyoDow2()]):esc(DAYN[d])):'Off'}</span></div>
  <p class="note" style="margin:0">Jumps and bounds, in three-week phases. They are not part of a session: they go first on whatever day they land on, with ten minutes before hard conditioning.</p>
  <label class="check"><input type="checkbox" id="p-plyoon" data-pbind="plyoOn" ${on?'checked':''}> Schedule plyometrics</label>`;
  if(on){
    h+=`<label class="f">Sessions a week<div class="seg">${[[1,'One'],[2,'Two, shorter']].map(([v,l])=>`<button class="segb${plyoPerWeek()===v?' on':''}" data-act="plyoper" data-v="${v}" aria-pressed="${plyoPerWeek()===v}">${l}</button>`).join('')}</div></label>
    <div class="note">${two?'The week\u2019s contacts are split across the two rather than doubled, so this is the same work with fresher reps in it. Two a week is the usual recommendation, with 48 to 72 hours between them.':'One session carrying the whole phase target.'} How much volume a week is the app\u2019s own call \u2014 published figures disagree enough that keeping the week\u2019s total fixed is the honest reading.</div>
    <label class="f">${two?'Which two days':'Which day'}${plyoDayRow(two?[d,plyoDow2()]:[d],plyoPerWeek(),'plyodow')}</label>
    ${two?'<div class="note">Both are lit, numbered in the order the week runs them. Tapping a third replaces whichever you picked longer ago.</div>':''}`;
    const ws=plyoWarnings(stemplKey(),cprotoKey(),d,(plan.cardio||{}).def);
    if(ws.length) h+=`<div class="banner warn"><div class="small">${ws.map(x=>`<div style="margin-top:4px">${esc(x.text)}</div>`).join('')}</div></div>`;
    h+=`<div class="note">To shift a session for one week only, use <b>Move\u2026</b> on any day of that week. The phases, the exercises and the pull-back rules are in the Guide.</div>`;
  } else h+=`<div class="note">Nothing is lost by leaving them off \u2014 jumps you have already logged stay, and the day goes back to whatever else it had.</div>`;
  return h+`</div>`;
}
/* Where a linear-progression program keeps its numbers. It has none of the things the
   Maxes card asks for -- no 1RM, no training max, no per-cycle increment -- and two it
   does: what the bar starts at, and what it goes up by. Everything after that is read
   back out of the log, so this card is also where you can see the program working. */
function lpCard(){
  const lifts=lpLifts(), t=todayStr();
  let h=`<div class="card"><div class="lift-h"><h2>Starting weights</h2><span class="chip light">No maxes needed</span></div>
  <p class="note" style="margin:0">This program has no percentages in it, so there is nothing to take a percentage of. Put the bar somewhere you could do every set comfortably \u2014 lighter than you think \u2014 and let it climb. Starting too heavy is the commonest way to waste a linear progression, because the weeks it buys you at the start are the ones that teach you the lift.</p>
  <div class="tbl-wrap"><table><thead><tr><th>Lift</th><th class="n">Start at</th><th class="n">Add each session</th><th class="n">Next session</th><th>How it is going</th></tr></thead><tbody>`;
  for(const k of lifts){
    const st=lpState(k,t);
    h+=`<tr><td>${esc(liftName(k,t))}<div class="small muted">${LP_SETS[k]||5} \u00d7 5</div></td>
    <td class="n">${pIn('lp.start.'+k,((plan.lp||{}).start||{})[k],`placeholder="${n(lpStart(k))}" class="num-in"`)}</td>
    <td class="n">${pIn('lp.inc.'+k,((plan.lp||{}).inc||{})[k],`placeholder="${n(lpInc(k))}" class="num-in"`)}</td>
    <td class="n"><b>${n(st.w)}</b></td>
    <td class="small">${st.done?`${st.done} session${st.done===1?'':'s'}${st.fails?` \u00b7 <b>${st.fails} miss${st.fails===1?'':'es'} in a row</b>`:''}${st.resets?` \u00b7 reset ${st.resets}\u00d7`:''}`:'<span class="muted">not started</span>'}</td></tr>`;
  }
  h+=`</tbody></table></div>
  <div class="note">Leave a cell blank for the default: an empty ${n(+plan.bar||45)} ${esc(u())} bar on everything but the deadlift, which starts at a plated one. Changing a starting weight re-reads the whole history from it, so it is a correction rather than a jump.</div>
  <div class="note"><b>How the weight moves.</b> Finish every set and it goes up next session. Miss any of them and it stays. Miss ${LP_STRIKES} sessions in a row on the same lift and it comes down 10%, rounded to the nearest plate, and you work back up. A session you never logged is not a miss \u2014 it just did not happen, and the program waits for you.</div>
  ${lifts.map(k=>lpSpentNote(k,t)).join('')}</div>`;
  return h;
}

// Which program you are running. Two choices, composed into a week — see 00b-templates.js.
function templateCard(){
  const T=stemplOf(), P=cprotoOf(), keys=Object.keys(STEMPL), pkeys=Object.keys(CPROTO);
  const days=P.noStrength?0:tplDays(T,{w:1}).length, hard=(typeof P.sessions==='function'?P.sessions({w:1}):P.sessions||[]).length;
  let h=`<div class="card"><div class="lift-h"><h2>Template and protocol</h2><span class="chip light">${esc(T.name)} + ${esc(P.name)}</span></div>
  <p class="note" style="margin:0">Your strength template and your conditioning protocol are separate choices, the way the books put them. The week is built from the two: ${days} lifting day${days===1?'':'s'} and ${hard?`${hard} conditioning session${hard===1?'':'s'}, laid out so no two hard days land together and a rest day survives`:'no conditioning'}.</p>`;
  if(keys.length>1){
    h+=`<label class="f">Strength template<select id="p-stempl" data-pbind="stempl">${keys.map(k=>`<option value="${k}"${k===stemplKey()?' selected':''}>${esc(STEMPL[k].name)} · ${tplDays(STEMPL[k],{w:1}).length} day${tplDays(STEMPL[k],{w:1}).length===1?'':'s'} · ${esc(STEMPL[k].book)}</option>`).join('')}</select></label>
    <div class="small muted">${esc(T.blurb)}</div>`;
  }
  if(pkeys.length>1){
    h+=`<label class="f">Conditioning protocol<select id="p-cproto" data-pbind="cproto">${pkeys.map(k=>`<option value="${k}"${k===cprotoKey()?' selected':''}>${esc(CPROTO[k].name)} · ${esc(CPROTO[k].book)}</option>`).join('')}</select></label>
    <div class="small muted">${esc(P.blurb)}</div>`;
  }
  if(cprotoKey()==='mtirun') h+=`<div class="restsel"><span>Start at week</span><div class="seg">${[[1,'1 · new to running'],[6,'6 · some behind you'],[11,'11 · experienced']].map(([v,l])=>`<button class="segb${runFrom()===v?' on':''}" data-act="runfrom" data-v="${v}" aria-pressed="${runFrom()===v}">${l}</button>`).join('')}</div></div>
    <p class="note" style="margin:0">MTI’s entry points by level. This program is in week ${runWeekOf(weekOf(realToday())).w} of 15. <span class="mono muted">${RUN_SRC}</span></p>`;
  if(P.noStrength) h+=`<div class="banner info"><div class="small">${esc(P.name)} does no barbell work at all \u2014 the book is explicit about it \u2014 so your strength template is set aside while this protocol is running. It comes back the moment you switch off it.</div></div>`;
  else if(T.split) h+=halvesCard();
  const warn=programWarnings(stemplKey(),cprotoKey(),false);
  if(warn.length) h+=`<div class="banner info"><div class="small"><b>Worth knowing:</b>${warn.map(x=>`<div style="margin-top:4px">${esc(x.text)}</div>`).join('')}</div></div>`;
  h+=`<div class="note">Changing either re-draws this week and every week after it. Weeks you have already trained keep the program they were done under, so your history stays what it was. Each template keeps its own wave below, so switching back and forth does not lose your numbers.</div>`;
  return h+`</div>`;
}
/* Black's cluster: the book's preferred way to progress (TB II p187). Two or three HICs
   and an E session, each run until you can do its Advanced version and then swapped.
   The day's recommendation rotates through them; see 04c-hic-rec.js. */
function hicClusterCard(){
  if(!CL_PROTOS.includes(cprotoKey())) return '';
  const cl=hicCluster(), E=hicE();
  const nm=k=>esc((HIC[k].book&&HIC[k].book.n?'#'+HIC[k].book.n+' ':'')+HIC[k].name);
  const lastOf=f=>{const ds=Object.keys(logs).filter(d=>((logs[d].hic||{}).format||(logs[d].hic||logs[d].done?effFmt(d):''))===f&&d<=todayStr()).sort();return ds.length?ds[ds.length-1]:null};
  let h=`<div class="card"><div class="lift-h"><h2>Conditioning cluster</h2><span class="chip light">${cl.length} HIC + E</span></div>
  ${cprotoKey()==='green'?'<p class="note" style="margin:0"><b>On Green</b> your E session runs on the E days and these take turns on the every-other-week HIC.</p>':''}
  <p class="note" style="margin:0">Black leaves the sessions to you (TB II p59). The book\u2019s preferred way to choose them is a cluster: two or three HICs and an E session. Run each at its Basic version until you can do the Advanced, then swap it for a new one (p187). Mix aerobic/anaerobic sessions with general conditioning; avoid only one kind (p112). Each conditioning day recommends one and says why, and you can always pick something else.</p>`;
  if(hicWaiting()) h+=`<div class="banner info"><div class="small">Starts ${esc(fmtD(plan.hicRecFrom,true))}. Sessions you have already logged this week keep what they were.</div><div><button class="btn sm" data-act="hicnow">Start this week</button></div></div>`;
  for(const c of cl){
    const l=lastOf(c.f), g=hicGrad(c.f);
    h+=`<div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:nowrap"><span style="min-width:0"><b>${nm(c.f)}</b> <span class="chip">${hicTbCat(c.f)}</span>${hicMti(c.f)?' <span class="chip blue">MTI</span>':''}
      <div class="small muted">${l?'Last done '+fmtD(l,true):'Not done yet'}${g?' · Advanced done: ready to swap':''}</div></span>
      ${cl.length>1?`<button class="btn sm" data-act="hicdrop" data-f="${esc(c.f)}" aria-label="Remove ${nm(c.f)}">Remove</button>`:''}</div>`;
  }
  h+=`<label class="f">Add a session<select data-act-hicadd="1"><option value="">Choose…</option>${hicOptions('',k=>hicTbCat(k)!=='E'&&!cl.some(c=>c.f===k)&&k!=='free')}</select></label>
  <label class="f">E session<select id="p-hicE" data-pbind="hicE">${Object.keys(HIC).filter(k=>hicTbCat(k)==='E').map(k=>`<option value="${esc(k)}"${k===E?' selected':''}>${nm(k)}${hicMti(k)?' · MTI':''}</option>`).join('')}</select></label>
  <div class="note">Black asks for an E at least every other week; the last session of the week becomes one when it is due. Without a cluster of your own, the app starts you on its three interval shapes, MAP, Anaerobic and Threshold, because they run on whatever equipment you have.</div>
  ${clSug?clusterSuggest(nm):'<div class="row"><button class="btn sm" data-act="hicsug">Suggest a cluster</button></div>'}
  ${clSwapAim()&&chzCoachOn()?swapList(clSw,{fs:cl.map(c=>c.f),e:E},clSwapAim(),'clswap','clswaptake'):''}
  <div class="small muted">Ours: the starting cluster, and the order the rules are applied in. The rules themselves are the book\u2019s.</div></div>`;
  return h;
}
/* A starting cluster from the kit you have, by the book's rules (04d-prog-rec.js). It
   is shown before it is taken, because taking it replaces the cluster you have. */
let clSug=false;
function clusterSuggest(nm){
  const kit=kitHave(), s=recommendCluster({kit});
  return `<div class="stack" style="gap:8px;border-top:1px solid var(--line);padding-top:12px">
  <div class="small muted" style="font-weight:650">What you have to train with</div>
  <div class="row" style="flex-wrap:wrap;gap:6px">${Object.entries(KIT).map(([k,l])=>`<button class="btn sm${kit.includes(k)?' primary':''}" data-act="kit" data-k="${esc(k)}" aria-pressed="${kit.includes(k)}">${esc(l)}</button>`).join('')}</div>
  <div class="small muted" style="font-weight:650">Suggested</div>
  <dl class="kv">${s.fs.map(f=>`<dt>${nm(f)}</dt><dd><span class="chip">${hicTbCat(f)}</span>${hicMti(f)?' <span class="chip blue">MTI</span>':''}</dd>`).join('')}<dt>${nm(s.e)}</dt><dd><span class="chip">E</span></dd></dl>
  <ul class="small" style="margin:0;padding-left:18px">${s.why.map(([t,c])=>`<li>${esc(t)} <span class="muted">${esc(c==='ours'?'Ours.':c)}</span></li>`).join('')}</ul>
  <div class="row"><button class="btn primary sm" data-act="hicsuguse">Use these</button><button class="btn ghost sm" data-act="hicsugno">Cancel</button></div>
  <div class="small muted">Replaces your cluster and E session. Sessions you have logged keep what they were.</div></div>`;
}
/* The Ageless Athlete preset. It writes three real settings rather than layering a
   hidden mode over them, so each one stays visible in Setup and individually
   reversible. `agelessOn()` is what the card checks to know it has been applied. */
function agelessPreset(p){
  p.recovery313=true;
  p.basis='tm';
  if(!(+p.tmPct)||+p.tmPct>90) p.tmPct=90;
  p.deloadEvery=0;
}
function agelessOn(){
  return !!plan.recovery313&&plan.basis==='tm'&&(+plan.tmPct||90)<=90&&!(+plan.deloadEvery);
}
/* Setup had grown to twenty-seven cards on one scroll, in the order they happened to
   be written: Maxes near the top, the wave and the cycle rules twenty cards below it,
   and three different cards called some form of "Program".

   Rather than rewrite two hundred lines of string building -- which is how you lose a
   card -- each one is preceded by a sentinel naming its section, and the finished
   HTML is split on those and regrouped. The sentinel is a NUL, which cannot occur in
   anything esc() produces, so the split cannot be fooled by content. */
const SETUP_SECS=[['program','Program'],['training','Training'],['sound','Alerts and sound'],
  ['you','About you'],['data','Your data'],['app','This app']];
const SEC=k=>'\u0000'+k+'\u0000';
/* Which sections are open, as a set rather than one name.

   Setup re-renders on every field change, and a <details> keeps its open state in the
   DOM, so anything not written down here collapses the moment you type. This codebase
   already learned that with the mobility panels (`openPx`): open state is state, not
   DOM. More than one section can be open at once, which is the whole point of
   remembering a set. */
/* "Find a setting". Setup is twenty-nine sections and a hundred and sixty-odd fields;
   the groups help, but finding Bands or the calendar feed still meant scrolling and
   guessing which group. A query keeps only the cards whose text contains it, drops the
   sections that end up empty, and opens the rest regardless of the remembered open set,
   since the point of searching is to see the result. In memory only: a fresh open of
   Setup starts unfiltered. The Guide uses the same box over its cards. */
let setupQ='', guideQ='';
function textOf(html){ return html.replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/g,' ').toLowerCase() }
// Top-level cards only: every card starts with this prefix and nothing nests one.
function cardsMatching(html,q){ return html.split(/(?=<div class="card)/).filter(c=>textOf(c).includes(q)).join('') }
function findBox(id,attr,q,ph){
  return `<div class="find"><input type="search" id="${id}" ${attr} value="${esc(q)}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">${q?`<button class="btn sm ghost" data-act="findclear" data-for="${attr}">Clear</button>`:''}</div>`;
}
let setupSecs=null;
function setupOpen(){
  if(setupSecs) return setupSecs;
  let v=null;
  try{ v=JSON.parse(localStorage.getItem('ob.setupsec')||'null') }catch(e){}
  const keys=SETUP_SECS.map(([k])=>k);
  setupSecs=new Set(Array.isArray(v)?v.filter(k=>keys.includes(k)):['program']);
  return setupSecs;
}
function setSetupOpen(k,on){
  const set=setupOpen();
  if(on) set.add(k); else set.delete(k);
  try{ localStorage.setItem('ob.setupsec',JSON.stringify([...set])) }catch(e){}
  return set;
}
/* Group the chunks by the sentinel in front of them, then render one <details> per
   section. Anything emitted before the first sentinel is a bug rather than a section,
   so it is shown rather than silently dropped. */
function setupSections(html){
  // Anything before the first sentinel is deliberately outside the sections: the
  // account card is who you are signed in as and where you sign out, which should
  // not be two taps inside a collapsed group.
  const parts=html.split('\u0000'), loose=parts[0];
  const by={};
  for(let i=1;i<parts.length;i+=2){ const k=parts[i]; (by[k]=by[k]||[]).push(parts[i+1]||'') }
  const open=setupOpen(), q=setupQ.trim().toLowerCase();
  let out=loose, any=false;
  for(const [k,label] of SETUP_SECS){
    let body=(by[k]||[]).join('');
    if(q) body=cardsMatching(body,q);
    if(!body.trim()) continue;
    any=true;
    const n=(body.match(/<h2>/g)||[]).length;
    out+=`<details class="setup-sec"${q||open.has(k)?' open':''} data-sec="${k}"><summary><b>${esc(label)}</b><span class="small muted">${n} setting${n===1?'':'s'}${q?' found':''}</span></summary>${body}</details>`;
  }
  if(q&&!any) out+=`<div class="card"><p class="note" style="margin:0">No setting mentions “${esc(setupQ.trim())}”. Try another word, or clear the search.</p></div>`;
  return out;
}
function vSetup(){
  let h=`<div class="card" id="account"><h2>Account</h2><dl class="kv"><dt>Signed in</dt><dd>${esc(me||'Not signed in')}</dd></dl>
  <p class="note" style="margin:0">Sign-in goes through Cloudflare Access, and everything you log — plan, sessions, archived programs and backups — belongs to this address alone. Signing out leaves this phone’s copy in place; it syncs again the moment you sign back in.</p>
  <div class="row"><a class="btn" href="${signedOut?'/':'/cdn-cgi/access/logout'}">${signedOut?'Sign in':'Sign out'}</a><button class="btn ghost" data-act="view" data-view="guide">Guide</button></div></div>
  ${findBox('setup-find','data-setupfind',setupQ,'Find a setting')}
  ${SEC('program')}${lpOn()?lpCard():`<div class="card"><h2>Maxes</h2><p class="note" style="margin:0">True 1RM for Cycle 1. Later cycles add the increment below unless a retest or a manual override replaces it.</p>
  <div class="grid4">${activeLifts().map(k=>`<label class="f">${esc(liftName(k,todayStr()))} 1RM${isBW(k)?' (added)':''}${pIn('maxes.'+k,plan.maxes[k])}</label>`).join('')}</div>
  <details class="plain"><summary>Have a 5RM instead?</summary><div class="stack" style="margin-top:8px"><p class="small muted" style="margin:0">Enter a clean 5RM. The 1RM is the 5RM ÷ 0.87, rounded down.</p><div class="grid4">${activeLifts().filter(k=>!isBW(k)).map(k=>`<label class="f">${esc(liftName(k))} 5RM<input type="number" inputmode="decimal" step="any" id="c5-${k}" data-calc="${k}" value="${calc5[k]??''}"><span class="mono small">${calc5[k]?'→ '+n(floorTo(calc5[k]/.87,plan.round[k])):''}</span></label>`).join('')}</div><div><button class="btn sm" data-act="calc5">Use these as maxes</button></div></div></details></div>`}`;
  {
    const t=themePref();
    h+=SEC('app')+`<div class="card"><h2>Appearance</h2><p class="small muted" style="margin:0">Set per device, so your phone and laptop can differ.</p>
    <label class="f">Theme<div class="seg">${[['auto','Match device'],['light','Light'],['dark','Dark']].map(([v,l])=>`<button class="segb${t===v?' on':''}" data-act="theme" data-v="${v}">${l}</button>`).join('')}</div></label>
    <div class="f"><span>Palette</span><div class="pals" role="group" aria-label="Palette">${PALETTES.map(p=>{const on=p.id===palettePref(), [bg,live]=themeIsDark()?p.dark:p.light;
      return `<button class="palb${on?' on':''}" data-act="palette" data-v="${p.id}" aria-pressed="${on}"><i style="background:linear-gradient(135deg,${bg} 55%,${live} 55%)" aria-hidden="true"></i>${esc(p.name)}</button>`}).join('')}</div>
    <p class="note" style="margin:0">Seven color worlds for the same panel. The lamps keep their meaning in every one: green or bone for done, red for missed, the live color for now.</p></div>
    <label class="check"><input type="checkbox" id="p-gym" data-act="gym" ${gymOn()?'checked':''}> <span>Gym mode: bigger buttons and stronger contrast for sweaty hands</span></label></div>`;
  }
  h+=SEC('program')+programsCard();
  h+=SEC('program')+templateCard()+hicClusterCard();
  h+=SEC('program')+plyoCardSetup();
  h+=SEC('program')+`<div class="card"><h2>Start and units</h2><div class="grid2"><label class="f">Start (Monday of first week)<input type="date" id="p-start" data-pbind="startMonday" value="${plan.startMonday}"></label></div>
  <label class="check"><input type="checkbox" id="p-bridge" data-pbind="bridge" ${plan.bridge?'checked':''}> Begin with the bridge (calibration) week</label>
  <div class="grid4"><label class="f">Units<select id="p-unit" data-pbind="unit"><option value="lb"${u()==='lb'?' selected':''}>lb</option><option value="kg"${u()==='kg'?' selected':''}>kg</option></select></label><label class="f">Bar weight${pIn('bar',plan.bar)}</label><label class="f">Bodyweight${pIn('bodyweight',plan.bodyweight)}</label><label class="f">Percent of<select id="p-basis" data-pbind="basis"><option value="1rm"${plan.basis!=='tm'?' selected':''}>True 1RM</option><option value="tm"${plan.basis==='tm'?' selected':''}>Training max</option></select></label></div>
  <div class="stack" style="gap:6px"><div class="small muted" style="font-weight:650">Plates your gym has (${u()})</div><div class="seg">${ALL_PLATES[u()].map(v=>`<button class="segb${plateSet().includes(v)?' on':''}" data-act="platetoggle" data-v="${v}" aria-pressed="${plateSet().includes(v)}">${n(v)}</button>`).join('')}</div><div class="note">Plate math only uses these. If a weight can’t be loaded exactly, the lift card says so and shows the nearest you can load.</div></div>
  ${plan.basis==='tm'?`<label class="f" style="max-width:200px">Training max % of 1RM${pIn('tmPct',plan.tmPct)}</label>`:''}
  <div><div class="small muted" style="margin-bottom:6px;font-weight:650">Round working weights to</div><div class="grid4">${activeLifts().map(k=>`<label class="f">${esc(liftName(k))}${pIn('round.'+k,plan.round[k])}</label>`).join('')}</div></div></div>`;
  const on=l3On(), L3=plan.l3||{};
  h+=SEC('program')+`<div class="card"><h2>Lift 3</h2><p class="note" style="margin:0">Pick the variants you use on Mondays and Wednesdays. Each keeps its own max. With more than one, choose how they rotate. You can also swap on any day from the lift card.</p>
  <div class="stack">${L3K.map(k=>`<label class="check"><input type="checkbox" id="l3-${k}" data-pbind="l3.on.${k}" ${on.includes(k)&&(L3.on||{})[k]?'checked':''}> ${esc(liftName(k))}${k==='wpu'?' <span class="small muted">(percentages use bodyweight + added weight)</span>':''}</label>`).join('')}</div>
  ${on.length>1?`<div class="grid2"><label class="f">Rotation<select id="l3-mode" data-pbind="l3.mode">${[['same','Same every session'],['alt-day','Alternate Monday ↔ Wednesday'],['alt-week','Alternate each week'],['alt-cycle','Alternate each cycle']].map(([v,l])=>`<option value="${v}"${L3.mode===v?' selected':''}>${l}</option>`).join('')}</select></label>${L3.mode==='same'||!L3.mode?`<label class="f">Default<select id="l3-primary" data-pbind="l3.primary">${on.map(k=>`<option value="${k}"${L3.primary===k?' selected':''}>${esc(liftName(k))}</option>`).join('')}</select></label>`:''}</div>`:''}
  ${on.includes('pull')?`<div class="grid2"><label class="f">What you call it<input type="text" id="p-l3" data-pbind="lift3Name" value="${esc(plan.lift3Name)}" placeholder="${esc(pullDefName())}"></label><label class="f">Machine and pin setting<input type="text" id="p-mn" data-pbind="machineNote" value="${esc(plan.machineNote)}" placeholder="e.g. Hammer Strength pulldown, seat 4"></label></div>`:''}
  ${on.some(k=>plan.maxes[k]==null||plan.maxes[k]==='')?`<div class="banner warn"><div class="small">Add a 1RM above for ${on.filter(k=>plan.maxes[k]==null||plan.maxes[k]==='').map(k=>liftName(k)).join(' and ')}. Until then its sessions show no working weight.</div></div>`:''}</div>`;
  {
    const sup=alertsSupport(), on=alertsOn();
    h+=SEC('sound')+`<div class="card"><div class="lift-h"><h2>Rest alerts</h2>${on?'<span class="chip light">On</span>':'<span class="chip">Off</span>'}</div><p class="note" style="margin:0">A notification when each rest ends, even with the phone locked or another app open. Set per device.</p>`;
    if(sup==='install') h+=`<div class="banner info"><div class="small">On iPhone, alerts only work in the home-screen app. In Safari tap <b>Share → Add to Home Screen</b>, open Operator from there, then turn alerts on. Needs iOS 16.4 or later.</div></div>`;
    else if(sup==='unsupported') h+=`<div class="small muted">This browser can’t receive push notifications.</div>`;
    else if(sup==='denied') h+=`<div class="banner warn"><div class="small">Notifications are blocked for this app. Turn them on in iOS Settings → Notifications → Operator, then come back here.</div></div>`;
    else h+=`<div class="row">${on?`<button class="btn" data-act="alerttest" ${alerts.busy?'disabled':''}>Send a test</button><button class="btn ghost" data-act="alertoff" ${alerts.busy?'disabled':''}>Turn off</button>`:`<button class="btn primary" data-act="alerton" ${alerts.busy?'disabled':''}>${alerts.busy?'Turning on…':'Turn on rest alerts'}</button>`}</div>`;
    if(alerts.msg) h+=`<div class="small">${esc(alerts.msg)}</div>`;
    const nDev=(pushStat&&pushStat.devices)||alerts.devices||0;
    if(on&&nDev>1) h+=`<div class="banner info"><div class="small">Alerts are going to <b>${nDev} devices</b>. If this is your only one, the rest are old installs: removing the app from the home screen and adding it back leaves the old one behind.</div></div>
      <div class="row"><button class="btn sm" data-act="alertonly" ${alerts.busy?'disabled':''}>Only this device</button></div>`;
    // Open it when there is something wrong to see. A diagnostic folded away is a
    // diagnostic nobody reads, and this one exists because somebody is already stuck.
    const bad=(pushLast&&!pushLast.ok)||(pushStat&&!pushStat.busy&&!pushStat.err&&pushStat.devices===0);
    if(bad&&pushLast&&!pushLast.ok) h+=`<div class="banner alert"><div class="small"><b>The last alert was not scheduled.</b> ${esc(pushLast.what)} was ${esc(pushLast.d||'refused')}. That is why nothing arrived — the detail is below.</div></div>`;
    if(bad&&pushStat&&pushStat.devices===0) h+=`<div class="banner alert"><div class="small"><b>The server has no device registered for you.</b> There is nothing for it to push to. Turn alerts off and on again above.</div></div>`;
    // Not behind a disclosure. This is the button somebody is told to press when
    // nothing is working, and it spent two rounds of a bug report hidden inside a
    // <summary> that had to be found first.
    h+=`<div class="row" style="margin-top:10px"><button class="btn sm primary" data-act="pushdiag" ${(pushStat&&pushStat.busy)||(sendState&&sendState.busy)?'disabled':''}>${(pushStat&&pushStat.busy)||(sendState&&sendState.busy)?'Checking\u2026':'Check alerts and send a report'}</button></div>${sendNote()}
    <div class="note" style="margin-top:6px">Asks the server what it is holding for you, then sends that and the timer log where they can be read. Nothing to copy.</div>
    ${pushAdvice().map(t=>`<div class="small" style="margin-top:6px">${esc(t)}</div>`).join('')}
    <details class="plain" style="margin-top:8px"${bad?' open':''}><summary>The detail</summary>
      <p class="note" style="margin:6px 0">What this phone last asked the server for, and what the server says it is holding.${pushLast?'':' <b>Nothing has been asked for yet on this build</b> \u2014 start a rest, then come back here.'}</p>
      <div class="mono small tlog">${esc(pushStatusText())}</div>
      <div class="row" style="margin-top:8px"><button class="btn sm ghost" data-act="pushcopy">Copy</button></div>
    </details>`;
    h+=`<div class="note">Alerts use the standard notification sound. Silent mode and Focus apply, and they also show on a paired Apple Watch. With the app open you’ll get both the in-app beep and the notification.</div></div>`;
  }
  {
    const sm=soundMode(), SMN={duck:'Ducks music',takeover:'Takes over',silent:'Silent'};
    h+=SEC('sound')+`<div class="card"><div class="lift-h"><h2>Sound</h2><span class="chip ${sm==='silent'?'':'light'}">${SMN[sm]}</span></div>
    <p class="note" style="margin:0">iOS gives a web page one audio channel and one choice about it: share it with your music, or take it. There is no third option \u2014 a native app can ask for both at once, the web cannot.</p>
    <div class="stack" style="gap:6px">
      ${[['duck','Keep my music playing','The beep goes over the top and nothing pauses. Heard whenever the ring switch on the side of the phone is on \u2014 with the switch off, iOS silences it, and nothing a web app can do changes that.'],
         ['takeover','Always be audible','Heard even with the ring switch off, at the price of pausing your music for about a second each time.'],
         ['silent','No sound at all','Screen and vibration only. Rest alerts still arrive as notifications, which reach a paired Apple Watch as a tap.']]
        .map(([v,t,d])=>`<button class="btn${sm===v?' primary':''}" style="justify-content:flex-start;text-align:left;height:auto;padding:10px 12px" data-act="soundmode" data-v="${v}" aria-pressed="${sm===v}"><span><b>${sm===v?'\u2713 ':''}${t}</b><br><span class="small">${d}</span></span></button>`).join('')}
    </div>
    ${sm==='silent'?`<div class="note">The rest timer shows a <b>Silent</b> tag while this is on, so a quiet timer never looks like a broken one.</div>`:''}
    <div class="restsel" style="margin-top:10px"><span>Warning</span><div class="seg">${REST_WARNS.map(v=>`<button class="segb${restWarnSecs()===v?' on':''}" data-act="restwarn" data-v="${v}" aria-pressed="${restWarnSecs()===v}">${v?v+'s':'Off'}</button>`).join('')}</div></div>
    <div class="note">A short low tone before the rest ends, so you can get back under the bar rather than find out you are late. A tone and nothing spoken: on iPhone, speech can interrupt the audio, and a spoken warning was enough to cost you the beep at the end. Deliberately not the finishing sound — one low note against three rising ones — or you would have to look at the phone to tell which had happened. Skipped on a rest shorter than twice the warning.</div>
    <div class="note"><b>\u201cSound needs a tap.\u201d</b> Going to another app mid-rest can leave this app\u2019s sound broken while it still reports itself working, and iOS sometimes restarts the app while you are away, which leaves it with no sound at all. When you come back the app checks whether its sound still works, and tries to restart it on its own if it doesn\u2019t. Only if that fails does the rest bar ask for a tap \u2014 iOS only promises to start sound from one. Any tap anywhere does it. Do it before the phone goes back down and the end-of-rest beep has something to play on.</div>
    <div class="note">Spoken cues follow this setting too. <b>On iPhone there is no way to vibrate</b> \u2014 Safari gives a web app no Vibration API at all \u2014 so sound, the screen and notifications are the whole of it there. Android buzzes whatever this is set to.</div></div>
    <div class="row"><button class="btn" data-act="beeptest">Test the beep</button></div>
    <p class="note" style="margin:0">Plays the rest-end alert right now, the same way the timer does, and says what it found. Use it on the phone you train with — what works on a laptop tells you nothing about the ringer switch.</p>
    ${beepSeen?`<div class="banner ${beepSeen.silent?'warn':'info'}"><div class="small">${beepAdvice(beepSeen).map(t=>`<div>${esc(t)}</div>`).join('')}
      <details class="plain" style="margin-top:6px"><summary>What the app saw</summary><div class="mono small" style="word-break:break-word;margin-top:4px">${esc(['mode '+beepSeen.mode,'silent '+beepSeen.silent,'vibrate '+(beepSeen.canVibrate?'yes':'no')+(beepSeen.vibrated?' (fired)':''),'clip '+beepSeen.media,'tones '+beepSeen.tones,'channel '+beepSeen.ctx,'session '+beepSeen.session,beepSeen.ua].join(' \u00b7 '))}</div></details></div>
      <div class="row"><button class="btn sm primary" data-act="beepsend" ${sendState&&sendState.busy?'disabled':''}>Send this to the developer</button><button class="btn sm ghost" data-act="beepcopy">Copy</button></div>${sendNote()}</div>`:''}
    <!-- The send button was only reachable after running a beep test, which is the
         wrong moment: what is worth reading is the log from a real session, and
         nobody wants to run a test first to be allowed to send it. -->
    <div class="row" style="margin-top:10px"><button class="btn sm primary" data-act="logsend" ${sendState&&sendState.busy?'disabled':''}>${sendState&&sendState.busy?'Sending\u2026':'Send the timer log to the developer'}</button></div>${sendNote()}
    <p class="note" style="margin:6px 0">Best straight after a session where something went wrong. It records every sound, what the audio channel was doing when it was asked for, how late each rest\u2019s end was noticed, and whether the screen stayed awake.</p>
    <details class="plain" style="margin-top:4px"><summary>Read it here</summary>
      <div class="mono small tlog">${esc(tlogText())}</div>
      <div class="row"><button class="btn sm ghost" data-act="tlogcopy">Copy the timer log</button></div>
    </details>`;
  }
  {
    const v=!!plan.voice&&!plan.quietTimer;
    h+=SEC('sound')+`<div class="card"><div class="lift-h"><h2>Spoken cues</h2>${v?'<span class="chip light">On</span>':'<span class="chip">Off</span>'}</div>
    <p class="note" style="margin:0">The app’s own voice, separate from notifications. It reads interval changes (“Round 3 of 8. Go hard.”) and what’s next when a rest ends.</p>
    <label class="check"><input type="checkbox" id="p-voice" data-pbind="voice" ${v?'checked':''}> Speak cues while the app is on screen</label>
    ${plan.quietTimer?`<div class="small" style="color:var(--muted)">Silent timers are on, so cues stay quiet whatever this says.</div>`:''}
    ${v?`<div><button class="btn" data-act="voicetest">Try a cue</button></div>`:''}
    <div class="note">Only while the app is on screen — iOS silences a web app the moment the phone locks. For a whole session, set Auto-Lock to Never. The <b>Send a test</b> button above is a notification, not speech: it will never be read aloud.</div></div>`;
  }
  {
    const fmtAt=t=>{if(!t)return '';const d=new Date(t);return d.toLocaleDateString(undefined,{month:'short',day:'numeric'})+', '+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})};
    const status=!APP_VER||APP_VER==='dev'?'Version unknown in this preview.':!upd.latest?(upd.err||'Not checked yet.'):updateAvailable()?'A newer version is available.':'You’re on the latest version.';
    const latestV=tagVersion(upd.tag), R=releases(), relTitle=R&&R[0]?R[0].title:'';
    h+=SEC('app')+`<div class="card"><h2>About this app</h2><dl class="kv">
    <dt>This app</dt><dd><b>${esc(APP_VERSION)}</b>${relTitle?' · '+esc(relTitle):''} <span class="small muted">(${esc((APP_VER||'—').slice(0,8))})</span></dd>
    <dt>Latest</dt><dd>${latestV?`<b>${esc(latestV)}</b> `:''}<span class="small muted">${upd.latest?esc(upd.latest.slice(0,8)):'—'}${upd.at?` · deployed ${esc(fmtAt(upd.at))}`:''}</span></dd></dl>
    <div class="small">${esc(status)}${upd.checked?` <span class="muted">Last checked ${esc(new Date(upd.checked).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}))}.</span>`:''}</div>
    <div class="row">${updateAvailable()?'<button class="btn primary" data-act="updnow">Reload to update</button>':''}<button class="btn" data-act="updcheck" ${upd.busy?'disabled':''}>${upd.busy?'Checking…':'Check for updates'}</button></div>
    <div class="note">The app checks on its own whenever you open it or come back to it. If a new version is ready, a banner appears at the top.</div>
    <div><button class="btn" data-act="view" data-view="releases">What’s new in each release</button></div></div>`;
  }
  {
    const key=((plan.se||{}).cluster)in SE_CLUSTERS?plan.se.cluster:'bw';
    h+=SEC('training')+`<div class="card"><h2>Strength-endurance</h2><p class="note" style="margin:0">Circuits of five to eight exercises covering the whole body, light and high-rep. Used by Base Building, and you can pick a different cluster on any single day.</p>
    <div class="restsel"><span>Default cluster</span><div class="seg">${Object.entries(SE_CLUSTERS).map(([k,c])=>`<button class="segb${key===k?' on':''}" data-act="sedef" data-v="${k}">${c.name}</button>`).join('')}</div></div>
    <label class="f">My own cluster<textarea id="se-mine" data-seMine rows="7" placeholder="One exercise per line, five to eight of them">${esc(((plan.se||{}).custom||[]).join('\n'))}</textarea></label>
    <div class="note">Pick movements you can get to without queueing, since the short rests are the point. Anything one arm or one leg at a time splits the reps. With barbells or dumbbells use roughly 15–30% of your one-rep max.</div></div>`;
  }
  h+=SEC('training')+`<div class="card"><h2>Mobility</h2><p class="note" style="margin:0">The block at the end of each session, matched to what that day loaded. One movement per line; add the dose after a comma.</p><div class="grid3">${[['lift','After lifting'],['dead','After deadlift day'],['hic','After conditioning'],['plyo','After plyos'],['off','Rest days']].map(([k,l])=>`<label class="f">${l}<textarea id="mob-${k}" data-mobday="${k}" rows="6">${esc(mobList(k).map(([n,d])=>d?n+', '+d:n).join('\n'))}</textarea></label>`).join('')}</div></div>`;
  h+=SEC('training')+`<div class="card"><h2>Travel week</h2><p class="note" style="margin:0">What you do on a week away from the barbell. Add a travel week from the Plan tab: the cycle pauses and picks up after it, and the week stays out of the end-of-cycle review. One movement per line, dose after a comma.</p><div class="grid3">${['day1','day2','day3'].map(k=>`<label class="f">${esc(TRAVEL[k].name)}<textarea id="trv-${k}" data-trvday="${k}" rows="5">${esc(travelList(k).map(([n,d])=>d?n+', '+d:n).join('\n'))}</textarea></label>`).join('')}</div></div>`;
  h+=SEC('you')+suppSetupCard();
  h+=SEC('training')+warmSetupCard();
  h+=SEC('training')+accSetupCard();
  h+=SEC('training')+bandsCard();
  h+=SEC('training')+`<div class="card"><h2>Conditioning</h2><p class="note" style="margin:0">Your main tool for HIC and LISS days. You can switch activity on any session from its card.</p><label class="f" style="max-width:260px">Climbing counts as distance<div class="row" style="align-items:center;gap:8px">${pIn('elevPer.'+u(),elevPerDist(),'style="max-width:110px"')}<span class="small muted">${elevUnit()} of gain = 1 ${u()==='kg'?'km':'mi'}</span></div></label>
  <label class="f" style="max-width:260px">Default FOBBIT<select id="p-fobbit" data-pbind="fobbit">${Object.entries(FOBBIT).map(([k,x])=>`<option value="${esc(k)}"${k===defFob()?' selected':''}>${esc(x.name)}${x.gear?' \u00b7 '+esc(x.gear):''}</option>`).join('')}</select></label>
  <div class="small muted">${esc(fobLine(defFob())||'You type the movements on the day.')}${fobDef(defFob())?' \u00b7 '+esc(fobEveryLabel(defFob()))+' of base \u00b7 '+esc(fobSrcLabel(defFob())):''} Swap it on any single session from that day's card.</div>
  <label class="f" style="max-width:260px">Default activity<select id="p-cardio" data-pbind="cardio.def">${Object.entries(MOD).filter(([k])=>k!=='other').map(([k,x])=>`<option value="${k}"${defMod()===k?' selected':''}>${x.name}</option>`).join('')}</select></label>
  ${(()=>{const b=benchmark()||{};return `<div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px"><div class="small muted" style="font-weight:650">Benchmark session</div>
  <p class="note" style="margin:4px 0 0">One hard session you repeat to compare against itself. Results only compare within an activity and a format, so if the rest of your conditioning moves around, this is the line worth watching. One of the book’s sessions compares on its own, whatever you ran it on, so the activity does not matter for those.${b.auto?' Picked for you from what you repeat most — choosing here pins it.':''}</p>
  <div class="grid3"><label class="f">Activity<select id="p-bmod" data-pbind="benchmark.mod">${Object.entries(MOD).filter(([k])=>k!=='other').map(([k,x])=>`<option value="${k}"${b.mod===k?' selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
  <label class="f">Format<select id="p-bfmt" data-pbind="benchmark.fmt">${hicOptions(b.fmt,(k,x)=>k!=='liss'&&!x.noMetric&&!x.noCompare)}</select></label>
  <label class="f">Repeat every (days)${pIn('benchEvery',plan.benchEvery)}</label></div></div>`})()}</div>`;
  const ptS=proteinTarget(todayStr());
  {
    const wk=weekOf(todayStr()), cyc=wk?(wk.kind==='cycle'?wk.cycle:wk.refCycle):null;
    h+=SEC('training')+cpSwapCard()+`<div class="card"><h2>Lift variants</h2><p class="note" style="margin:0">Which ${esc(activeLifts().filter(k=>VARS[k]).map(k=>VAR_OF[k].toLowerCase()).join(', ').replace(/, ([^,]*)$/,' and $1'))} this program runs on. Tactical Barbell picks its cluster lifts for a block and keeps them for the block, so this is a per-cycle choice \u2014 and the max you enter above is that lift\u2019s max, used as it stands with no conversion.</p>`;
    for(const k of Object.keys(VARS).filter(k=>activeLifts().includes(k))){
      const V=varsOf(k), bv=blockVar(k,todayStr()), def=varDefault(k), m=cyc?maxFor(cyc)[k]:null;
      h+=`<div class="stack" style="gap:8px;margin-top:14px"><div class="small muted" style="font-weight:650">${esc(VAR_OF[k]||k)}</div>
      <div class="grid2">${cyc?`<label class="f">Cycle ${cyc} (now)<select id="p-cv-${k}" data-pbind="cycleVar.${cyc}.${k}">${Object.entries(V).map(([id,x])=>`<option value="${id}"${id===bv?' selected':''}>${esc(x.name)}</option>`).join('')}</select></label>`:''}
      <label class="f">Later cycles<select id="p-var-${k}" data-pbind="liftVar.${k}">${Object.entries(V).map(([id,x])=>`<option value="${id}"${id===def?' selected':''}>${esc(x.name)}</option>`).join('')}</select></label></div>
      <div class="small muted">${esc(V[bv].note)}</div>`;
      if(m) h+=`<div class="note">Your ${n(m.v)} ${u()} max is read as a <b>${esc(V[bv].name.toLowerCase())}</b> max.${bv!==varRef(k)?` If that number came from a ${esc(V[varRef(k)].name.toLowerCase())}, the usual equivalent is about <b class="mono">${n(rnd(m.v*V[bv].r,plan.round[k]))}</b> \u2014 change it in Maxes if so.`:''}</div>`;
      const mine=((plan.customVar||{})[k])||[];
      h+=`<details class="plain"><summary>Your own variants <small class="muted">\u00b7 ${mine.length||'none'}</small></summary>
      <p class="note" style="margin:8px 0 0">Anything the list is missing: a bar, a tempo, a stance. Give it a name and what share of your ${esc(V[varRef(k)].name.toLowerCase())} it carries \u2014 that is all the program needs to work out the weight. Not sure? Use what you can actually lift on it against what you lift on the ${esc(V[varRef(k)].short.toLowerCase())}.</p>
      ${mine.length?`<div class="stack" style="gap:6px;margin-top:8px">${mine.map((c,i)=>`<div class="row between"><span>${esc(c.name)} <span class="small muted mono">${Math.round(+c.r*100)}%</span>${bv===c.id||def===c.id?' <span class="chip">in use</span>':''}</span><button class="btn sm ghost" data-act="vardel" data-k="${k}" data-i="${i}">Remove</button></div>`).join('')}</div>`:''}
      <div class="grid3" style="margin-top:8px"><label class="f">Name<input type="text" id="cv-name-${k}" placeholder="e.g. Pin squat"></label><label class="f">% of ${esc(V[varRef(k)].short)}<input type="number" inputmode="decimal" id="cv-pct-${k}" placeholder="85"></label><div style="display:flex;align-items:flex-end"><button class="btn" data-act="varadd" data-k="${k}">Add</button></div></div>
      ${cvErr[k]?`<div class="small" style="color:var(--red)">${esc(cvErr[k])}</div>`:''}</details>`;
      h+=`</div>`;
    }
    h+=`<div class="note" style="margin-top:14px">Changing the lift mid-cycle is a deviation from the template: the wave builds to heavy weeks on a max you set for a particular lift. For one session \u2014 a taken rack, a sore back \u2014 swap it on the lift\u2019s card on Today instead, and the weight is scaled for you.</div></div>`;
  }
  h+=SEC('you')+`<div class="card"><h2>About you</h2><p class="note" style="margin:0">Only used for the energy and body-fat estimates on Status. Nothing else in the app reads them, and leaving them blank just hides those estimates.</p>
  <div class="grid4"><label class="f">Sex<select id="p-sex" data-pbind="sex"><option value=""${!plan.sex?' selected':''}>—</option><option value="m"${plan.sex==='m'?' selected':''}>Male</option><option value="f"${plan.sex==='f'?' selected':''}>Female</option></select></label>
  <label class="f">Height (${u()==='kg'?'cm':'in'})${pIn('height',plan.height)}</label>
  <label class="f">Birth year${pIn('birthYear',plan.birthYear)}</label>
  <label class="f">Daily activity<select id="p-act" data-pbind="activity">${ACT.map(([v,l])=>`<option value="${v}"${actFactor()===v?' selected':''}>${esc(l)}</option>`).join('')}</select></label></div>
  <div class="note">The formulas: Mifflin-St Jeor for the predicted burn, the US Navy circumference method for body fat. Both are estimates — once you have logged calories and weigh-ins for a few weeks, Status uses your own numbers instead.</div></div>
  ${SEC('you')}<div class="card"><h2>Recovery and nutrition</h2><p class="small muted" style="margin:0">Used by the daily check-in to tailor suggestions.</p><div class="grid3"><label class="f">Goal<select id="p-goal" data-pbind="goal"><option value="lose"${plan.goal==='lose'?' selected':''}>Lose fat</option><option value="maintain"${plan.goal==='maintain'?' selected':''}>Maintain</option><option value="gain"${plan.goal==='gain'?' selected':''}>Build</option></select></label><label class="f">Sleep target (h)${pIn('sleepTarget',plan.sleepTarget)}</label><label class="f">Protein (g per lb)${pIn('proteinPerLb',plan.proteinPerLb)}</label></div><div class="note">${ptS?`Daily protein target: <b class="mono">${ptS} g</b> from ${r1(bwFor(todayStr()))} ${u()} bodyweight${(bwAvg(todayStr(),7)||{}).n>1?' (7-day average)':''}.`:'Enter your bodyweight above (or in a check-in) to get a protein target.'} 0.7–1.0 g per lb covers most people training this hard.</div></div>`;
  {
    const g=plan.programGoals||{}, st=g.sticking||{};
    h+=SEC('you')+`<div class="card"><h2>Goals</h2><p class="note" style="margin:0">What you are training for, in your own words. Nothing here changes the program — the coach reads it, so that its advice is about your goals rather than about training in general.</p>
    <label class="f">What are you working toward?<input type="text" id="p-goal-aim" data-pbind="programGoals.aim" value="${esc(g.aim||'')}" placeholder="e.g. 315 squat without losing my mile time"></label>
    <label class="f" style="max-width:220px">By when <span style="font-weight:500">(optional)</span><input type="date" id="p-goal-by" data-pbind="programGoals.by" value="${esc(g.by||'')}"></label>
    ${g.by?`<div class="small muted">${esc(weeksUntil(g.by))}</div>`:''}
    <div class="small muted" style="font-weight:650;margin-top:10px">Where each lift stalls</div>
    <p class="note" style="margin:0 0 4px">The most useful thing here. Say where the bar slows and the coach can suggest accessories for that part of the lift, from the ones the app already offers.</p>
    <div class="grid2">${activeLifts().map(k=>`<label class="f">${esc(liftName(k))}<input type="text" id="p-stick-${esc(k)}" data-pbind="programGoals.sticking.${esc(k)}" value="${esc(st[k]||'')}" placeholder="e.g. stalls just off the chest"></label>`).join('')}</div>
    <label class="f">Anything else worth knowing<textarea id="p-goal-notes" data-pbind="programGoals.notes" rows="3" placeholder="Injuries, kit you do not have, days you can never train, a sport you play.">${esc(g.notes||'')}</textarea></label>
 
    <label class="check"><input type="checkbox" id="p-daily" data-pbind="coachDaily" ${plan.coachDaily!==false?'checked':''}> A message from the coach each day</label>
    <p class="note" style="margin:0">A few lines on Today about what today is for, from your log and your goal. It does not count against the month’s coach questions.</p>
    <label class="check"><input type="checkbox" id="p-debrief" data-pbind="coachDebrief" ${plan.coachDebrief!==false?'checked':''}> A weekly debrief from the coach on Monday mornings</label>
    <p class="note" style="margin:0">A short review of the week just finished, from your log and the books. It counts as one of the month's coach questions, and is skipped in a week with nothing logged.</p>
    </div>`;
  }
  // Nothing to edit on a program with no wave: the template answers for every session
  // itself, so an editor here would take numbers and ignore them.
  if(!lpOn()) h+=SEC('program')+`<div class="card"><h2>The wave</h2><p class="note" style="margin:0">Six weeks, repeating. Sources disagree on weeks 5–6 (some use 3×3 @ 85% and 3×1 @ 95%). Check your copy of the book.</p>${waveOf().length>baseWave().length?'<div class="banner info"><div class="small">You are on TB I\u2019s beginner path, so each block runs these six weeks and then weeks 1 to 3 again before you retest: nine weeks, as the book has it (p29).</div></div>':''}
  <p class="note" style="margin:0"><b>Up to</b> sets a standing ceiling for a week, and is optional twice over: you can also just tap <b>+</b> on any lift card to add a set on the day. Leave this blank and the week is exactly the sets prescribed. Set it higher and the extra sets show on the lift card as dashed buttons you can take or leave — this is the Operator I/A idea, where you decide the volume session by session. <i>Ageless Athlete</i> allows as many as ten sets per lift, and calls a couple of extra sets the gentlest way to add size. The two-minute rest rule still applies to every set.</p><div class="tbl-wrap"><table class="wavetbl"><thead><tr><th>Week</th><th class="n">Sets</th><th class="n">Up to</th><th class="n">Reps</th><th class="n">%</th><th></th></tr></thead><tbody>${baseWave().map((v0,i)=>{const v=v0||{},W='waves.'+stemplKey()+'.'+i+'.';return `<tr><td><b>${i+1}</b></td><td class="n">${pIn(W+'s',v.s)}</td><td class="n">${pIn(W+'sMax',v.sMax,'placeholder="'+(v.s??'')+'"')}</td><td class="n">${pIn(W+'r',v.r)}</td><td class="n">${pIn(W+'p',v.p)}</td><td><span class="chip ${tier(+v.p)}">${{light:'Light',mid:'Medium',heavy:'Heavy'}[tier(+v.p)]}</span></td></tr>`}).join('')}</tbody></table></div></div>`;
  {
    const byBook=(+plan.testEvery||0)===2&&(+plan.deloadEvery||0)===0;
    h+=SEC('program')+`<div class="card"><h2>Cycles, deloads and retests</h2>
    <div class="row between" style="align-items:center"><span class="small muted">${byBook?'Running the book\u2019s cadence: two cycles, then retest, no scheduled deload.':'Your cadence differs from the book\u2019s.'}</span>${byBook?'<span class="chip light">By the book</span>':'<button class="btn sm" data-act="bookcadence">Match the book</button>'}</div>`;
  }
  h+=`
  <div><div class="small muted" style="margin-bottom:6px;font-weight:650">Added to the max each new cycle</div><div class="grid4">${activeLifts().map(k=>`<label class="f">${esc(liftName(k))}${pIn('inc.'+k,plan.inc[k])}</label>`).join('')}</div></div>
  <div class="stack" style="gap:6px"><div class="small muted" style="font-weight:650">Ageless Athlete <span style="font-weight:400">· a preset, not a mode</span></div><p class="note" style="margin:0 0 2px">The book’s answer to whether an older athlete needs a different strength program is <b>no</b> — what changes is the dosing and the scaffolding around it. So this is not a separate program, it is three settings you could set yourself: recovery weeks every fourth week, training off a <b>training max</b> at 90% rather than a true 1RM, and no scheduled deload because the recovery weeks are the back-off. It sets them and tells you what it set; undo any of them individually afterwards.</p>
  ${agelessOn()?`<div class="small">✓ All three are set.</div>`:`<button class="btn sm" data-act="ageless">Set all three</button>`}</div>
  <div class="stack" style="gap:6px"><div class="small muted" style="font-weight:650">Recovery weeks <span style="font-weight:400">· Ageless Athlete</span></div><p class="note" style="margin:0 0 2px">A recovery week after every third training week, so a six-week cycle takes eight. The book's words for it: stay <b>entirely away from barbells and HIC</b> — that is what recharges the nervous system, joints and hormones. Not an off week: two easy sessions, kept easy, plus whatever you already do and as much mobility as you like. It is aimed at trainees past forty, and it replaces the scheduled deload rather than sitting alongside it.</p><label class="check"><input type="checkbox" id="p-rec313" data-pbind="recovery313" ${plan.recovery313?'checked':''}> Take a recovery week every fourth week</label>${plan.recovery313?`<div class="note">On. The scheduled deload below is suspended while this is — the recovery weeks are the back-off.</div>`:''}</div>
  <div class="stack" style="gap:6px"><div class="small muted" style="font-weight:650">Scheduled deload week <span style="font-weight:400">\u00b7 not in the book</span></div><p class="note" style="margin:0 0 2px">Operator runs its cycles back to back and retests; there is no deload week in it. What the book does prescribe is a full week or more off every three to six months \u2014 add that from the Plan tab when you want it. A scheduled light week is our addition, off by default, and worth having if you are running this year-round.</p><div class="seg">${[[0,'As needed'],[1,'After every cycle'],[2,'After every 2 cycles']].map(([v,l])=>`<button class="segb${(+plan.deloadEvery||0)===v?' on':''}" data-act="deloadevery" data-v="${v}" aria-pressed="${(+plan.deloadEvery||0)===v}">${l}</button>`).join('')}${[0,1,2].includes(+plan.deloadEvery||0)?'':`<button class="segb on" aria-pressed="true">Every ${+plan.deloadEvery} cycles</button>`}</div><div class="small muted">${nextScheduled('deload')}${(+plan.deloadEvery||0)===0?' The app still offers a one-tap deload when readiness is low or sessions run hard, and you can add one from Plan anytime.':''}</div>
  <label class="check"><input type="checkbox" id="p-askdl" data-pbind="askDeload" ${plan.askDeload!==false?'checked':''}> Ask me to confirm this every 2 cycles (weeks 5–6 of cycles 2, 4, 6…)</label></div>
  <label class="f" style="max-width:260px">Retest after every N cycles (0 = never)${pIn('testEvery',plan.testEvery)}</label>
  <p class="note" style="margin:0"><b>2 is the book\u2019s recommendation</b> \u2014 two six-week blocks, so twelve weeks between tests, which it calls the optimal length of a strength phase. 1 (six weeks) is the minimum and is offered to experienced lifters who respond better to testing often. Going longer is explicitly fine: if the loads still feel heavy, stay on your current numbers and test when they feel solid.</p>
  <p class="note" style="margin:0">A retest week doubles as a deload: 3 easy days, then heavy singles. When both land on the same cycle, the retest wins.</p>
  <div><div class="small muted" style="margin-bottom:6px;font-weight:650">Deload week lifting</div><div class="grid3"><label class="f">Sets${pIn('deload.s',plan.deload.s)}</label><label class="f">Reps${pIn('deload.r',plan.deload.r)}</label><label class="f">% of max${pIn('deload.p',plan.deload.p)}</label></div></div>
  <div class="banner"><div class="small">Past weeks are locked, and so is the week you are in: changing the deload or retest cadence takes effect from <b>next</b> week, so a week already under way cannot turn into something else on the Wednesday. The wave and your maxes still apply from this week on. Changing the start date or the bridge week re-plans everything, locked weeks included.</div></div></div>`;
  const bk=backups.list;
  h+=SEC('data')+storageCard()+syncCard();
  h+=SEC('data')+crashCard();
  h+=SEC('data')+calFeedCard();
  h+=SEC('data')+`<div class="card"><h2>Backups</h2><p class="note" style="margin:0">A full copy of your plan and every logged session is saved automatically every Sunday. The last 26 of those are kept, so about six months, and your own backups are counted separately: the newest six you take by hand and the newest six taken before a restore. Taking a few by hand can’t push out the weekly history.</p>
  ${backups.err?`<div class="small muted">${esc(backups.err)}</div>`:!bk?'<div class="small muted">Loading backups…</div>':bk.length?`<div class="tbl-wrap"><table><thead><tr><th>Backup</th><th class="n">Sessions</th><th class="n">Size</th><th></th></tr></thead><tbody>${bk.slice(0,6).map(x=>`<tr><td>${esc(x.name.replace(/-(manual|before-restore(-\d{6})?)$/,''))}${x.name.endsWith('-manual')?' <span class="chip">manual</span>':''}${x.name.includes('-before-restore')?' <span class="chip">before restore</span>':''}</td><td class="n">${x.logs??'—'}</td><td class="n">${x.bytes?Math.max(1,Math.round(x.bytes/1024))+' KB':'—'}</td><td class="n" style="white-space:nowrap"><a class="btn sm ghost" href="/api/backups/${encodeURIComponent(x.name)}">Download</a><button class="btn sm ghost" data-act="restore" data-name="${esc(x.name)}" ${restoreState.busy?'disabled':''}>${restoreState.arm===x.name?'Tap again':'Restore'}</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="small muted">No backups yet. The first automatic one runs Sunday.</div>'}
  <div class="row"><button class="btn" data-act="backupnow" ${backups.busy?'disabled':''}>${backups.busy?'Backing up…':'Back up now'}</button><a class="btn ghost" href="/api/export">Download current data</a><label class="btn ghost" for="restore-file">Restore from a file…</label><input type="file" id="restore-file" accept="application/json,.json" hidden></div>
  ${restoreState.file?`<div class="banner warn"><div class="small"><b>Restore ${esc(restoreState.file.name)}?</b> It holds ${restoreState.file.logs} logged day${restoreState.file.logs===1?'':'s'}${restoreState.file.from?' from '+esc(fmtLong(restoreState.file.from.slice(0,10))):''}${restoreState.file.user&&me&&restoreState.file.user!==me?`, saved by <b>${esc(restoreState.file.user)}</b>, not you`:''}. This replaces everything in your account. A safety backup is taken first.</div><div class="row"><button class="btn sm primary" data-act="restorefile" ${restoreState.busy?'disabled':''}>Replace my data with this file</button><button class="btn sm ghost" data-act="restorecancel">Cancel</button></div></div>`:''}
  ${restoreState.msg?`<div class="small">${esc(restoreState.msg)}</div>`:''}
  ${backupCheckLine()}
  <div class="note">Restoring replaces your plan, every logged day and archived programs with the backup’s. A “before restore” backup of your current data is saved first, so a restore can be undone.</div></div>`;
  h+=SEC('data')+`<div class="card"><h2>Export to a spreadsheet</h2><p class="note" style="margin:0">CSV files for Numbers, Excel or Google Sheets, covering every program. <b>Sessions</b>: one row per day (check-in, conditioning, plyos, jumps, notes). <b>Lifts</b>: one row per lift per session (prescribed vs working weight, sets done, grinders, warm-ups, test results).</p><div class="row"><button class="btn" data-act="csv" data-v="sessions">Export sessions</button><button class="btn" data-act="csv" data-v="lifts">Export lifts</button></div></div>`;
  if(!backups.list&&!backups.busy&&!backups.err&&!backups.loading) loadBackups();
  return setupSections(h);
}
let calc5={};
// Restore: from a listed backup (two taps) or a chosen file (confirm banner).
const restoreState={arm:null,busy:false,msg:null,file:null};
async function doRestore(path,body){
  restoreState.busy=true; restoreState.msg='Restoring…'; render();
  try{
    const r=await api('POST',path,body);
    // Drop anything unsent: it belongs to the data being replaced.
    for(const w of Object.values(writers)) clearTimeout(w.timer);
    for(const k of Object.keys(writers)) delete writers[k];
    outbox={}; saveOutbox();
    const r2=await api('GET','/state',null,{full:true}), st=r2.data; stateTag=r2.etag;
    if(stash){stash=null;viewing=null}
    plan=st.plan?deepMerge(clone(DEF),st.plan):clone(DEF); logs=st.logs||{}; programs=st.programs||{}; planV++; saveCache();
    restoreState.msg=`Restored ${r.restored.logs} logged day${r.restored.logs===1?'':'s'}${r.restored.programs?' and '+r.restored.programs+' archived program'+(r.restored.programs===1?'':'s'):''}${r.from?' from '+fmtLong(String(r.from).slice(0,10)):''}.${r.planKept?' The file had no plan in it, so your plan and settings were left as they are.':''} Your previous data was saved as backup “${r.safetyBackup}”.`;
    restoreState.file=null; backups.list=null; loadBackups();
  }catch(e){ restoreState.msg=e&&e.status===413?'That file is too large to restore.':e&&e.status===400?'That file isn’t a backup this app can restore.':'Restore failed. Check your connection and try again. Nothing was changed.' }
  restoreState.busy=false; restoreState.arm=null; render();
}
document.addEventListener('change',e=>{
  const t=e.target; if(t.id!=='restore-file'||!t.files||!t.files[0]) return;
  const f=t.files[0], rd=new FileReader();
  rd.onload=()=>{ try{ const d=JSON.parse(rd.result); if(!d||typeof d.logs!=='object') throw 0;
      restoreState.file={name:f.name,data:d,logs:Object.keys(d.logs).length,from:d.backedUpAt||d.exportedAt||null,user:d.user||null}; restoreState.msg=null }
    catch(err){ restoreState.file=null; restoreState.msg='That file isn’t a backup this app can restore.' }
    t.value=''; render(); };
  rd.readAsText(f);
});
const backups={list:null,err:null,busy:false,loading:false};
// Every backup is read straight back after it is written and checked against what was
// meant to be stored. "There are backups" and "the backups are good" are different
// claims; this is the second one, and it is worth saying out loud either way.
function backupCheckLine(){
  const c=backups.check;
  if(!c) return '';
  const when=c.at?fmtD(String(c.at).slice(0,10),true):'';
  if(c.ok) return `<div class="small muted">\u2713 Checked ${esc(when)}: the newest backup was read back and matched what it should hold${c.logs!=null?' ('+c.logs+' logged day'+(c.logs===1?'':'s')+')':''}.</div>`;
  return `<div class="banner alert"><div><b>The last backup did not verify.</b> It was written on ${esc(when)} but did not read back as what it should hold. Take one now, and if this keeps happening do not rely on these backups \u2014 use <b>Download current data</b> instead.</div><div><button class="btn sm primary" data-act="backupnow">Back up now</button></div></div>`;
}

async function loadBackups(){
  backups.loading=true;
  try{const r=await api('GET','/backups');backups.list=r.backups;backups.check=r.check||null;backups.err=null}
  catch(e){backups.err=e&&(e.status===401||e.status===403)?'Sign in again to see backups.':navigator.onLine===false?'Backups need a connection.':'Couldn’t load backups.'}
  backups.loading=false; if(view==='setup') render();
}

// The Guide is a reference the length of a short book, in cards behind disclosures. A
// query keeps the cards that mention it and opens every disclosure in them.
/* The book's forty HIC sessions, in full: what the book says about choosing them, then
   every session with its prescription, its versions and its reasoning. Grouped the way
   the book groups them and numbered the way it numbers them, so a reader with the book
   open finds the same thing in both. */
// One book session in the Guide, in full. Shared by the forty and by the core and
// challenge sessions, which have a place in their own lists instead of a HIC number.
function guideBookEntry(k){
  const x=HIC[k], b=x.book, tag=b.n?'#'+b.n+' ':'';
    if(!b.lines) return `<details class="px"><summary><span>#${b.n} FOBBIT Intervals</span><span class="mono small">20 min</span></summary><div class="note" style="margin:4px 0 6px">The book\u2019s ninth session is the FOBBIT: two minutes of easy base, twenty swings, two minutes, ten snatches an arm, until the treadmill reads twenty minutes. It has its own section above, with the Mass Protocol and Mod variations, and its own picker on the day.</div></details>`;
    const vs=[];
    if(b.basic) vs.push(`<b>Basic:</b> ${esc(b.basic)}`);
    if(b.advanced) vs.push(`<b>Advanced:</b> ${esc(b.advanced)}`);
    if(b.alt) vs.push(`<b>Alternative:</b> ${esc(b.alt)}`);
    const score=b.measure?(b.measure[0]==='time'?'Scored by time; lower is better.':b.measure[0]==='amrap'?'Scored by rounds completed.':'Scored by total '+esc(b.measure[1])+'.'):`Not scored by ${b.src==='mti'?'MTI':'the book'}: the app logs rounds and minutes.`;
    return `<details class="px"><summary><span>${tag}${esc(x.name)}</span><span class="mono small">${esc(x.sys)}</span></summary>
      <ul class="tight" style="margin:6px 0">${b.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>
      ${vs.length?`<div class="small" style="margin:4px 0 6px">${vs.join('<br>')}</div>`:''}
      <div class="small muted" style="margin:4px 0 6px">${esc(b.why)}</div>
      <div class="small muted">${b.src==='mti'?'From “'+esc(b.a)+'”. ':''}${b.gear?'Needs: '+esc(b.gear.toLowerCase())+'. ':''}${score}${IV[k]&&(IV[k].seq||IV[k].lead)?' The timer walks you through it: timed parts on the clock, bouts of reps or distance held until you tap Done.':''}</div></details>`;
}
function guideFinisher(k){
  const F=FINISHERS[k], vs=[];
  if(F.basic) vs.push(`<b>Basic:</b> ${esc(F.basic)}`);
  if(F.advanced) vs.push(`<b>Advanced:</b> ${esc(F.advanced)}`);
  if(F.alt) vs.push(`<b>Alternative:</b> ${esc(F.alt)}`);
  return `<details class="px"><summary><span>${esc(F.name)}</span><span class="mono small">${esc(F.dose)}</span></summary>
    <ul class="tight" style="margin:6px 0">${F.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>
    ${vs.length?`<div class="small" style="margin:4px 0 6px">${vs.join('<br>')}</div>`:''}
    <div class="small muted" style="margin:4px 0 6px">${esc(F.why)}</div>
    <div class="small muted">Needs: ${esc(F.gear.toLowerCase())}.</div></details>`;
}
function guideCoreGrip(){
  const of=(cat)=>Object.keys(HIC).filter(k=>HIC[k].book&&HIC[k].book.cat===cat).sort((a0,b0)=>hicOrd(HIC[a0])-hicOrd(HIC[b0])).map(guideBookEntry).join('');
  return `<div class="card guide"><h3>Conditioning: core, grip and the challenge sessions</h3>
  <p>Tactical Barbell II closes its training vault with two short lists. <b>Core + Grip</b> is four sessions: heavy strength work gives you some of both, the book says, \u201cbut every once in a while add in one of these finishers to take your abilities higher\u201d. Three of them are finishers, tacked on after a main session, so here they are added to any day rather than picked instead of one: <b>Today \u2192 Anything else today \u2192 Add a finisher</b>. The fourth, Full Core, is a whole session and sits in the format list on a conditioning day.</p>
  <div class="stack" style="gap:6px"><h4 style="margin:10px 0 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">Finishers</h4>
  <p class="note" style="margin:0">Nothing is scored. The card remembers what you did last time, and for the grip circuit it applies the book\u2019s rule: all the way round without putting the dumbbells down means 5 to 10 lb more a dumbbell next time. The hold buttons start the app\u2019s ordinary timer.</p>
  ${Object.keys(FINISHERS).map(guideFinisher).join('')}</div>
  <div class="stack" style="gap:6px"><h4 style="margin:10px 0 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">Core session</h4>${of('core')}</div>
  <div class="stack" style="gap:6px"><h4 style="margin:10px 0 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">Challenge sessions</h4>
  <p class="note" style="margin:0">Five, and the book is blunt about them: very difficult, optional, \u201cnot meant to be a part of your regular conditioning protocol\u201d and not very healthy in a conventional sense. They are there to test your edges. Not until your conditioning is above average, once every couple of months, when fully rested, and get cleared by your physician first. So the app never schedules one and never makes one the benchmark; they are in the format list for the day you decide to.</p>
  ${of('challenge')}</div>
  <p class="note">Prescriptions, versions and reasoning are the book\u2019s. Scoring Burpees for the Mentally Disturbed by the two sets added together is the app\u2019s choice, and the timer\u2019s length for a bout of reps or distance is the app\u2019s estimate.</p></div>`;
}
function guideMti(){
  const ks=Object.keys(HIC).filter(hicMti), by=c=>ks.filter(k=>hicTbCat(k)===c).map(guideBookEntry).join('');
  return `<div class="card guide"><h3>Conditioning: MTI\u2019s sessions</h3>
  <p>Mountain Tactical Institute publishes a large archive of training articles, and the coach reads all of it. ${ks.length} of its conditioning sessions are formats here, beside the book\u2019s, in the format list on any conditioning day and among the suggestions on Black\u2019s days. Tactical Barbell II encourages bringing in sessions from elsewhere and says how to file them (p189): a high-intensity session is a HIC, one done for time or with several tools is general conditioning, and a long steady one is an E. That is how these are filed, so when the week needs general conditioning you are shown the book\u2019s and MTI\u2019s side by side.</p>
  ${['AA','GC','PD','E'].map(c=>by(c)?`<div class="stack" style="gap:6px"><h4 style="margin:10px 0 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">${esc(TB_CAT[c])}</h4>${by(c)}</div>`:'').join('')}
  <p class="note">Prescriptions are MTI\u2019s, paraphrased from the article each names. Where an article gives no round count, the timer\u2019s is the app\u2019s, and says so. MTI\u2019s studies are small, a handful of athletes each, and where they disagree with the book the app follows the book. The sessions that need an assessment first, MTI\u2019s speed-over-ground intervals among them, are not here yet.</p></div>`;
}
/* The chooser, the year and the handover, in full: asked for 2026-11-15 ("the chooser
   should be fully documented in the guide"). The questions, the reasons to switch and
   the year's goals are drawn from the lists the app uses, so they cannot drift. */
function guideChooser(){
  const row=(a,b,c)=>`<tr><td class="small"><b>${a}</b></td><td class="small">${b}</td><td class="small mono muted">${c}</td></tr>`;
  return `<div class="card guide"><h3>Choosing a program</h3>
  <p>The chooser picks a strength template and a conditioning protocol for you, by the books. It has its own tab, <b>Choose</b>, and asks one thing at a time:</p>
  <ul class="tight"><li><b>What you are training for</b>: six big buttons, or <b>Or describe it in your own words</b> for the coach to read.</li>
  <li><b>How many days a week you can lift</b>.</li>
  <li><b>A few quick ones</b>: a barbell, your experience, Base Building, your age, other hard training, and whether to schedule conditioning.</li>
  <li><b>Your program</b>: the books’ pick, when it starts, and one button that schedules it. Why this, its conditioning sessions, the other path where there is one, and anything else that fits are folded under it.</li></ul>
  <p>Last time’s answers come back selected, so going again is Next, Next, Next. The tab chooses what follows the program you are on. It also opens from Setup (<b>Help me choose what’s next</b>, <b>Change program now…</b>), from <b>Add</b> in Your year, and from Today’s card. The welcome setup keeps its own copy in the Program step.</p>
  <h4 class="sub-h">Say what you’re training for</h4>
  <p>The chooser starts with a box: write what you are training for in your own words (a backcountry ski trip in March, a week of big hiking days this summer, a 10K, more muscle) and tap <b>Fill these in from my goal</b>. The coach reads it and fills in the questions below. It only sorts your words into answers; it does not pick the program. Every answer it gives quotes the words it came from, or it is not used.</p>
  <ul class="tight"><li><b>From your goal</b> marks an answer the coach took from you, with your words beside it.</li>
  <li><b>Assumed</b> marks one your goal did not answer, left at its usual value. Check these.</li>
  <li><b>You set this</b> marks one you tapped yourself. Filling in again leaves it alone.</li></ul>
  <p>Give a date and it offers <b>Plan the year back from it</b>, which opens Plan a year from a goal at that date. Your goal is saved in Setup, so the coach knows it later. Reading it uses one of your coach calls for the month, and what you write is sent to the coach to read. Without the coach, at the month’s cap, or after <b>Answer the questions myself</b>, the chooser is just the questions.</p>
  <p><b>Start over</b> appears once you have written a goal or changed an answer. It empties the goal box, puts every answer back to its usual value, clears the tags, and forgets your last answers so they do not come back next time. The goal in Setup is cleared too if the chooser saved it; one you typed there yourself stays.</p>
  <h4 class="sub-h">The questions</h4>
  <dl class="kv">${CHZ_Q.map(q=>`<dt>${esc(q.q)}</dt><dd>${q.opts.map(o=>esc(o[1])).join(' · ')}</dd>`).join('')}</dl>
  <p class="note">Each starts at the commonest answer, and last time’s answers come back when you open it again. In Setup, where your maxes are known, they count toward whether you are a beginner: TB I defines one by strength, not by years.</p>
  <h4 class="sub-h">How the books pick</h4>
  <div class="tbl-wrap"><table><thead><tr><th>When</th><th>The pick</th><th>Source</th></tr></thead><tbody>
  ${row('No barbell','Green’s Progressive SE, for nine weeks at most','TB II p73')}
  ${row('Running','Fighter with MTI’s running plan from week 6; week 1 if you’re new, week 11 if experienced','MTI')}
  ${row('Size','Mass Base Building, then General Mass with Green: the Mass Template on four days, Grey Man on three, Fighter HT on two. The OMS rotation also fits','TB III p129, p34–35, p126')}
  ${row('Endurance','Green with Fighter, after Base Building. Trips, expeditions, selection and races are what Green is for','TB II p69, p71, p19')}
  ${row('A beginner','Two paths: TB I’s, Operator retesting every nine weeks until bench 260 and squat 300; or StrongLifts 5×5, ours, which needs no max','TB I p29')}
  ${row('Two days, another sport, or least time','Fighter','TB I p52')}
  ${row('Four days','Zulu','TB I p31')}
  ${row('Three days','Operator, with Zulu as the other choice','TB I p31')}
  ${row('Lifting only','The same template with no conditioning','')}
  ${row('40 or older','The same pick, with the Ageless Athlete preset (training max, a recovery week after every three) and Old Warhorse as another choice','Ageless Athlete p28, p140, p143')}
  </tbody></table></div>
  <p class="note">Black with conditioning is the default, because the book says most people belong on it (TB II p19), and Base Building comes first unless you have done it. A reason marked <b>Ours</b> is the app’s, not a book’s.</p>
  <h4 class="sub-h">The sessions</h4>
  <p>A pick on Black or Green comes with its conditioning sessions: two or three HICs and an E session, shown on the pick. They are chosen by the book’s rules: a cluster kept until you can do each session’s Advanced version, then swapped (TB II p187); aerobic/anaerobic and general conditioning both (p112); nothing from power development (p164); and only sessions you have the kit for. An endurance goal puts running, rucking and hill sessions first, and a fight gym puts bag and sledge sessions first; which wins when several fit is ours. They join when the program starts. On Black each conditioning day recommends one of them; on Green your E session runs on the E days and the cluster takes turns on the every-other-week HIC. Change them any time in Setup, under the conditioning cluster, where your kit is too.</p>
  <h4 class="sub-h">Swaps for your goal</h4>
  <p>Once you have written what you are training for, <b>Suggest swaps for my goal</b> asks the coach for up to three changes to those sessions: a hill session for a ski tour, a loaded E for a long hike. Each quotes the words of your goal it serves and says why, naming an MTI article or a book passage where one supports it. The app checks every swap: only sessions you have the kit for, a HIC for a HIC and an E for an E, and the mix of kinds kept. Take them one at a time. In the chooser a taken swap goes in with the program; in Setup, under the conditioning cluster, it changes the cluster at once, and <b>undo</b> puts it back. It counts as one coach call.</p>
  <h4 class="sub-h">Changing them through the year</h4>
  <p>The weekly check-in asks how the week’s conditioning felt: too easy, about right or too hard. From that and what you log, Today suggests a change when one is due, and nothing changes until you take it:</p>
  <ul class="tight"><li><b>Advanced done</b>: swap that session for one that meets the same need and fits your kit. <span class="mono muted">TB II p187</span></li>
  <li><b>Too hard two weeks running</b>: on Black, make the third conditioning day an E session for now, since Black asks for at least two HICs a week. On Green, stay on the Basic versions. <span class="mono muted">TB II p58–59, p187</span></li>
  <li><b>Too easy two weeks running</b>: back to a HIC on the third day, or try a session’s Advanced version. <span class="mono muted">TB II p59, p187</span></li></ul>
  <p class="note">Two weeks rather than one is ours: one bad week is just a bad week. <b>Not now</b> asks again next week.</p>
  <h4 class="sub-h">What’s next, and when it starts</h4>
  <p><b>Help me choose what’s next</b> shows the books’ next step first: the same template again with new maxes, since TB I says to keep a cluster at least two blocks (p49), or the book’s own sequence where it has one. Something else opens the questions. Choose when it starts: <b>after the retest</b>, the book’s point to change (TB I p33), or <b>when the cycle under way ends</b>, which leaves this block untested so the next starts from the maxes you have then. Or <b>pick a date</b>: any week from next week on, starting on its Monday. Before the handover, the program you are on stops there without its retest; after it, it carries on with more cycles until then.</p>
  <p><b>Lined up means scheduled.</b> From its first Monday the Plan and the calendar show the new program, and opening one of its days shows it as it will be. Before it starts you can move a session for <b>every week</b> of it (Move\u2026 on one of its training days), and it is kept with the program; moving a single day waits until it starts. On that Monday it starts by itself, the first time you open the app that week: the program you are on is archived with everything in it, your maxes carry over, and Base Building or a week off lined up before it comes first. In the last week Today says what is coming, with <b>Put it off a week</b>, which moves it and your whole year back a week. With nothing lined up, Today offers the books’ next step, and doing nothing keeps your program going with another cycle. To start with a bridge week and a retest instead, use the form in Setup, under Programs.</p>
  <h4 class="sub-h">Changing program now</h4>
  <p>The books discourage it, so the app asks first. It shows their reasons, keep a cluster at least two blocks (TB I p49) and change after the retest (TB I p33), and offers to line the change up for when this one ends. If you need to switch now it asks what has changed and gives the books’ answer:</p>
  <ul class="tight">${Object.values(CHZ_WHY).map(x=>{const p=x.pick();return `<li><b>${esc(x.label)}</b>: ${p?esc(p.why[0][0])+` <span class="mono muted">${esc(p.why[0][1])}</span>`:'the book’s answer is to finish the block, and switching stays possible. <span class="mono muted">TB I p49</span>'}</li>`}).join('')}</ul>
  <p class="note">Switching starts the new program next week and takes a second tap to confirm.</p>
  <p><b>The button at the bottom.</b> Whichever way you opened it, the chooser keeps one button pinned above the tab bar that does the scheduling: <b>Schedule</b> it from the date you picked, <b>Add</b> it to your year, or <b>Switch</b> to it. Changing answers only changes the pick; nothing is scheduled until you tap it. Afterwards Setup says what was scheduled, with <b>See it on the calendar</b>.</p>
  <h4 class="sub-h">Your year</h4>
  <p>Everything lined up after the program you are on, in order, with dates. Tap a block to move it, change how many cycles it runs before its retest (one to four), add one after it, or take it out. A program’s length is its Base Building, its cycles and the retest; Black for an event is TB II’s nine weeks, and the running plan is its weeks from where you start. <b>Start the plan</b> picks when the year begins: when this cycle ends, after the retest, or a date you pick. Plan a year from a goal has the same choice and counts its weeks from it.</p>
  <p><b>A week off.</b> TB I takes one every few months (p58). Any block that comes more than 18 weeks after the last week off is flagged, with a button to add one before it; 18 weeks is ours. Nothing is added for you.</p>
  <p><b>Plan a year from a goal.</b> Pick what the year is for and the date, and the app works back from it with the books’ sequence, filling the weeks before with whole blocks of the books’ next step, a week off before each:</p>
  <ul class="tight">${Object.values(YR_GOALS).map(G=>`<li><b>${esc(G.label)}</b>: ${esc((G.seq()[0].filter(it=>!it.off).map(it=>it.why?(Array.isArray(it.why[0])?it.why[0][0]:it.why[0]):pickLine(it)).join(' ')))} <span class="mono muted">${esc(G.cite)}</span></li>`).join('')}</ul>
  <p class="note">When the date is too close for all of it, it says what it cut (Base Building first). Weeks left over, too few for a block, are the program you are on running that much longer. <b>Use this plan</b> replaces your year; any block can still be changed after.</p></div>`;
}
function guideRun(){
  const ks=Object.keys(HIC).filter(k=>HIC[k].runPlan);
  return `<div class="card guide"><h3>Conditioning: MTI’s running plan</h3>
  <p>Neither Tactical Barbell nor MTI has a separate program for a beginner runner; both start you inside one they have. Choose <b>MTI running</b> as your protocol and the app runs MTI’s Running Improvement Plan: fifteen weeks in three blocks, a 1.5-mile test and 800 m repeats, then a 3-mile test and 1-mile repeats, then a 6-mile test and 2-mile repeats, with two easy distance runs a week growing from 3 miles to 12. Start at week 1 if you are new to running, week 6 with some running behind you, week 11 if you are experienced; alongside lifting, MTI starts at week 6 and Fighter’s two days take the place of its strength days.</p>
  <p><b>Paced from you.</b> Log your test time and every repeat and easy run after it is worked out from it, with MTI’s Running Calculator: each repeat a little faster than test pace, easy miles well slower. Test again and the paces move with you.</p>
  <div class="stack" style="gap:6px">${ks.map(guideBookEntry).join('')}</div>
  <p class="note">The plan’s shape, the paces and the easy-run distances are MTI’s. Its day-by-day sessions are sold, not published, so which weeks test (the first and fourth of each block), how many repeats, and the five minutes between them are the app’s, the rest from MTI’s 800 m study.</p></div>`;
}
function guideHicBook(){
  const entry=guideBookEntry;
  const group=(cat,intro)=>{const ks=Object.keys(HIC).filter(k=>HIC[k].book&&HIC[k].book.cat===cat).sort((a0,b0)=>HIC[a0].book.n-HIC[b0].book.n);
    return `<div class="stack" style="gap:6px"><h4 style="margin:10px 0 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">${esc(HIC_CAT[cat])} \u00b7 #${HIC[ks[0]].book.n} to #${HIC[ks[ks.length-1]].book.n}</h4><p class="note" style="margin:0">${intro}</p>${ks.map(entry).join('')}</div>`};
  return `<div class="card guide"><h3>Conditioning: the book\u2019s HIC sessions</h3>
  <p>Tactical Barbell II gives forty named High Intensity Conditioning sessions in Part II, and Black leaves the choice of which ones to you: two or three a week, on any day, and the book asks that you <b>rotate them</b> rather than settle on one. Every one of the forty is a format here. Pick it from the format list on a conditioning day, in the <b>Tactical Barbell II</b> groups under the app\u2019s own shapes, or set a session of your own on any day. The day\u2019s card prints the prescription, the easier and harder versions, and what the book says about it; the timer runs each round, on the clock where the book times it and held until you tap Done where it counts reps or distance.</p>
  <p><b>What gets scored.</b> Where the book says \u201cfor time\u201d the app asks for the time, prefilled from the timer\u2019s wall clock, and ranks it with the fastest as the best; an AMRAP is scored by rounds, Beat Your Face by burpees. Everything else is logged by rounds and minutes, as a FOBBIT is. A book session compares against itself whatever you ran it on, so it is a sound benchmark. The easy week every third week halves the rounds, the way it does for every format.</p>
  <p><b>Choosing.</b> The book\u2019s own words: sessions 1 to 10 mix aerobic and anaerobic work and 11 to 24 lean anaerobic; do not make the general conditioning sessions your only HIC work; and power development should never be the bulk of it. The author\u2019s own favorite cluster is 600 Meter Resets, Apex Hills and LSS running. If he could keep one conditioning exercise for life it would be hill sprints, and he recommends making them a staple after Block I.</p>
  ${group('aa','Sessions 1 to 10 are a mix of aerobic and anaerobic work: maximum-effort intervals, hills, burpees and sledgehammer work that build the heart, the mitochondria and lactate tolerance. Sessions 11 to 24 primarily develop the anaerobic systems, with repeated near-maximal efforts and rests that are over before you have recovered. The book says not to worry about the difference: you get a mix of both here.')}
  ${group('gc','Work capacity and general physical fitness: the ability to do more in less time, and to recover from it, which is what everything else in your training rests on. Most are done for time and bring several energy systems and strength qualities together in one session. Mix them with sessions 1 to 24; do not make them your only HIC work.')}
  ${group('power','Power, power-endurance and explosiveness. These should not make up the bulk of your HIC training: barring a specific goal, choose most of your sessions from 1 to 36 and sprinkle these in occasionally.')}
  <p class="note">Numbers, versions and reasoning are the book\u2019s. Where a rest is given as a range the timer takes the low end, and the length it predicts for a bout of reps is the app\u2019s estimate, used only to size the session before you start.</p></div>`;
}
function vGuide(){
  const q=guideQ.trim().toLowerCase();
  let body=vGuideHtml();
  if(q){
    body=cardsMatching(body,q).replace(/<details(?![^>]*\bopen\b)/g,'<details open');
    if(!body) body=`<div class="card"><p class="note" style="margin:0">Nothing in the guide mentions “${esc(guideQ.trim())}”.</p></div>`;
  }
  return findBox('guide-find','data-guidefind',guideQ,'Find in the guide')+body;
}
function vGuideHtml(){
  return `<div class="card guide"><h2>How the week works</h2><p>Operator keeps strength work minimal and sub-maximal so conditioning can carry the real weekly load. Three lifts, three sets, never near failure.</p>
  <dl class="kv"><dt>Mon</dt><dd>Operator Day 1: squat, bench, Lift 3 + accessories</dd><dt>Tue</dt><dd>HIC, recommended from your cluster</dd><dt>Wed</dt><dd>Operator Day 2: squat, bench, Lift 3 + accessories</dd><dt>Thu</dt><dd>Plyos first, rest 10 min, then HIC, recommended</dd><dt>Fri</dt><dd>Operator Day 3: squat, bench, deadlift + accessories</dd><dt>Sat</dt><dd>HIC, or an E session when one is due: Black asks for one at least every other week</dd><dt>Sun</dt><dd>Off</dd></dl></div>
  <div class="card guide"><h3>Strength rules</h3><ul class="tight"><li>Sets can range 3–5 depending on what you can handle. Deadlift stays 1–3 sets.</li><li>Minimum 2 min rest between sets; 5 min on heavy squat and deadlift weeks.</li><li>If a set grinds at 70–80%, your max is too high. Lower it rather than pushing through.</li><li>Ramp: skip the 85% single on light weeks; add a 90% single on heavy weeks. Deadlift needs only 2–3 ramp sets; Lift 3 needs one light set of 10 and one at 70%.</li></ul></div>
  <div class="card guide"><h3>Cluster lifts and their variants</h3>
  <p>Each cluster lift has a list of variants, and the first on each list is the <b>reference</b> — the lift your stored max belongs to. Pick the one your block actually runs in Setup \u2192 Program; it is a per-cycle choice, like your accessories, because the wave builds to heavy weeks on a max for a particular lift and changing it mid-block makes those weeks mean nothing.</p>
  <ul class="tight"><li><b>The block's lift uses the max you stored, unscaled.</b> Choose the safety squat bar for a cycle and the number you type is your safety squat bar max. The app does not derive it from a back squat you were never asked for.</li>
  <li><b>A one-day swap is scaled.</b> Change the lift on a single day's card and the weight is your block max times the ratio between the two variants, so a front squat on a Wednesday is prescribed off the squat you are actually training.</li>
  <li><b>Test and bridge weeks always use the reference</b>, even against an explicit swap. Otherwise a front-squat single would be written back as a back-squat max and quietly drop every weight in the next cycle.</li>
  <li><b>Variants change the working weight and nothing else.</b> Personal records, the strength charts and the cycle review all stay on the reference lift.</li>
  <li><b>Your own</b> variants go in Setup: a name and its share of the reference max is the whole prescription. Anything from 25 to 150%.</li></ul>
  <p class="note"><b>A variant is a barbell</b> — a straight bar, or a specialty bar: safety squat, trap, football, axle. Dumbbell, kettlebell and landmine work is accessory work and lives in the accessory slots, which is where you will find it. The rule gives the same answer as the mechanical one and is easier to apply: if the limit is what your hands can hold, or there is no lockout to test, there is no honest one-rep max and the percentages would be invented. Hence no goblet squats, no double-kettlebell front squats and no Romanian deadlifts here — they are in the accessory and travel-week lists.</p>
  <p class="note">The weighted pull-up is the exception, and it is an exception to the wording rather than to the reason: change the grip and it is still the same lift with the same testable max, loaded off a belt. Its percentages work differently, though, because the max you store is the <b>added</b> weight while the variant is a share of what you actually lift. A chin-up at 105% means 105% of bodyweight plus the belt, so at 180 lb with +60 on it — 240 in all — the chin-up equivalent is 252, which is +72 rather than +63. The app does that arithmetic; it needs a recent bodyweight to do it, and says nothing rather than guessing if it has not got one.</p>
  ${Object.keys(VARS).map(k=>`<h4 class="sub-h">${esc(VAR_OF[k]||k)}</h4><div class="tbl-wrap" style="margin-top:6px"><table><thead><tr><th>Variant</th><th class="n">Of the reference max</th><th>What it is</th></tr></thead><tbody>${Object.values(varsOf(k)).map((v,i)=>`<tr><td><b>${esc(v.name)}</b></td><td class="n mono small">${i?Math.round(v.r*100)+'%':'reference'}</td><td class="small">${esc(v.note||'')}</td></tr>`).join('')}</tbody></table></div>`).join('')}</div>
  <div class="card guide"><h3>Pull-ups</h3>
  <p>The one accessory the app programs rather than just lists, because it is the one that takes years and responds to being told what to do next. Wednesday's card prints the prescription for whichever rung your best logged set puts you on, and moves you up on its own.</p>
  <div class="tbl-wrap"><table><thead><tr><th class="n">Best set</th><th>Rung</th><th>The work</th><th>Moves you up</th></tr></thead><tbody>${PULLUP.map(r=>`<tr><td class="n small">${r.at?r.at+'+':'0'}</td><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.why)}</div></td><td class="small">${esc(r.work)}</td><td class="small">${esc(r.next)}</td></tr>`).join('')}</tbody></table></div>
  <p><b>Weighted pull-ups as Lift 3.</b> Once you are on the last rung they can be a cluster lift like any other, and the percentages apply to <b>bodyweight plus the added weight</b> — so the app works out what to hang off the belt from your seven-day average bodyweight, not from the number on the plate. A rung is read from your history at the date you are looking at, so a day last spring shows the rung you were on then.</p></div>
  <div class="card guide"><h3>Conditioning: Black</h3><div class="tbl-wrap"><table><thead><tr><th>Format</th><th>Session</th><th>System</th></tr></thead><tbody>${Object.entries(HIC).filter(([k])=>!hicBook(k)).map(([k,x])=>`<tr><td><b>${x.name}</b></td><td>${x.sess}</td><td class="small muted">${x.sys}</td></tr>`).join('')}</tbody></table></div><p class="note">These are the shapes. Tactical Barbell II\u2019s forty named sessions, Meat Eater and Apex Hills among them, are below under <b>Conditioning: the book\u2019s HIC sessions</b>, and in the same format list on the day.</p><ul class="tight"><li>Black sets the dose, not the tool. The ${MOD[defMod()].name.toLowerCase()} is your default; switch activity on any HIC or LISS day, from the list below.</li><li>Keep the format and activity fixed to track progress. Results only compare within the same activity.</li><li>If most sessions are on a bike, watch hip flexors and saddle position: it compounds with squats and deadlifts.</li><li>Running and rucking add impact and back load. Plyos come first on whichever day they land, so keep sprint volume low that day.</li></ul>
  <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>Activity</th><th>Hard sessions measured in</th><th>Steady measured in</th></tr></thead><tbody>${Object.values(MOD).map(m=>`<tr><td><b>${esc(m.name)}</b>${m.elev?' <span class="small muted">\u00b7 climbs</span>':''}</td><td class="small">${m.hic?esc(metricLabel(m.hic)):'\u2014'}</td><td class="small">${m.liss?esc(metricLabel(m.liss)):'\u2014'}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">Each has its own warm-up and its own advice, printed on the day. Results only ever compare within the same activity and format, so switching tools does not corrupt your history \u2014 it just starts another thread of it.</p>
  <p><b>Climbing counts as distance.</b> Trail runs, hikes and rucks ask for elevation gain, and the app turns it into flat-equivalent distance at ${plan.unit==='kg'?((plan.elevPer||{}).kg||190)+' m per kilometre':((plan.elevPer||{}).lb||1000)+' ft per mile'} \u2014 so five miles with 3,000 feet of climbing reads as eight miles flat. The raw numbers stay on screen next to it. That equivalent is what \u201clast\u201d and \u201cbest\u201d compare, so a brutal climbing day stops looking worse than an easy flat one, and Status keeps a climbing total for the week and the last four. Change the factor in Setup if a thousand feet is not your mile. Nothing else in the programming reads it: it is there to compare sessions, not to move your deloads around.</p>
  <p><b>Benchmarks.</b> One activity-and-format pairing you keep coming back to, so there is something in the log that is genuinely comparable over a year. Pin one in Setup, or leave it and the app takes whichever hard pairing you have the most results for. Status charts it with your best and the days since, and on a conditioning day where it is due \u2014 every ${+plan.benchEvery||35} days \u2014 the check-in asks for it. A format with no number to compare, like a FOBBIT, cannot be a benchmark.</p>
  <p><b>Stuck in a rut?</b> Six hard sessions in a row sharing a format or a tool and the app says so. Steady work is exempt: it is meant to be samey.</p>
  <p><b>Optional sets (Operator I/A).</b> K. Black's intermediate/advanced take on Operator hands you the volume decision: rather than a fixed three sets, you work somewhere in a range and choose on the day. Tap <b>+</b> at the end of the sets on any lift card and you get another one, for that lift on that day only — the program is not touched and tomorrow is back to normal. If you want the room there every week instead, give the week an <b>Up to</b> value in Setup. Either way the surplus sets show dashed, and nothing is counted as missed if you skip them. In <i>Ageless Athlete</i> Jim Madden calls this the part of I/A he considers essential, and a few extra sets on weighted pull-ups his favorite way to add upper-body size without derailing recovery. Deadlift has always worked this way here: one set required, up to three.</p>
  <p><b>What this is not.</b> Full Operator I/A also floats your lifting days 48 to 72 hours apart, so the wave advances by session rather than by week. This app runs on a calendar, so it does not do that — and Madden says he mostly keeps a fixed three-sessions-a-week schedule himself, taking his variability in sets and intensity instead. That is the part you have here.</p>
  <p><b>What matters today.</b> Before a session you pick up to three things to pay attention to, and afterwards you get an account of them. Three is the cap on purpose: any more and none of them is a focus.</p>
  <p>The questions depend on the day. <b>Lifting days</b> ask about execution — finishing every set, a proper warm-up, keeping technique tight, stopping short of failure. <b>Conditioning days</b> ask about where the effort went, which is the thing that actually goes wrong on a bike: hitting the rounds, holding the pace, keeping the easy parts easy, finishing able to do one more. A question that cannot apply is not asked — a steady session is never asked about rounds. Test days and Base Building circuits set no aims at all.</p>
  <p>Some the app can score from what you logged, and does. The rest only you can judge, so those ask you once at the end rather than being guessed at. The difference is visible: a scored line tells you what it counted, a self-rated line asks.</p>
  <p><b>The note is the point.</b> What you write in \u201canything to remember\u201d is shown to you before your next session of the same kind \u2014 your last squat note before you squat again, not Tuesday's bike session. A note nobody reads again is just journalling.</p>
  <p><b>Easy week.</b> Every third week the conditioning load comes down, and it is meant to land on the wave's 90% and 95% weeks so the heavy lifting gets the energy. The app does this for you: fewer rounds, shorter LISS, on weeks 3 and 6 of each cycle. It is not a week you have missed.</p>
  <p><b>FOBBITs.</b> Named for the soldier who never leaves the forward operating base — the session you can run with no ground to cover and barely any kit. A FOBBIT is not one workout, it is a shape: hold an easy aerobic base, step off it every so often for a bout of work, get back on.</p>
  <p>Beyond that the sources disagree on nearly everything, so the app does not pretend otherwise. Tactical Barbell II gives the original — two minutes of base, then swings, then snatches. Mass Protocol gives a shorter one and says plainly that you are not restricted to kettlebells. The author then published three more as Mods: one that buys press volume at 70–75% of your 1RM every three to five minutes, one that rotates three strength-endurance movements, and one that runs the other way round, with a two to three minute striking drill off sixty to ninety seconds of base.</p>
  <p><b>The rule that matters.</b> In the author’s words: <b>any FOBBIT over 30 minutes is an E, anything under is a HIC.</b> So the length you pick is not cosmetic — it decides whether the session counts against your hard days or your easy ones, and the app counts it the way you logged it.</p>
  <p>A bout of reps is not on the clock: the timer holds at it until you tap Done. A timed bout — an AMRAP, a striking round — is, so it counts toward the session.</p>
  <div class="tbl-wrap"><table><thead><tr><th>FOBBIT</th><th>Kit</th><th>Base</th><th>The rotation</th><th>Source</th></tr></thead><tbody>${Object.entries(FOBBIT).filter(([k])=>fobDef(k)).map(([k,x])=>`<tr><td><b>${esc(x.name)}</b></td><td class="small">${esc(x.gear)}</td><td class="small">${esc(fobEveryLabel(k))}</td><td class="small">${esc(fobLine(k))}</td><td class="small">${esc(fobSrcLabel(k))}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">Pick a default in Setup and swap it on any single session from that day’s card. <b>Something else</b> lets you type your own movements, separated by a slash. Where a row says <b>Ours</b> the shape is the book’s and the movements and counts are the app’s — the sources sanction substituting but do not prescribe these.</p>
  <p class="note">Good for weather, for a hotel, for a day when the bike is taken, and for keeping impact off the legs the day before a heavy squat.</p></div>
  ${guideChooser()}
  ${guideHicBook()}
  ${guideMti()}
  ${guideRun()}
  ${guideCoreGrip()}
  <div class="card guide"><h3>Plyometrics</h3><p>A nervous-system stimulus, not a workout. Quality of each rep matters far more than how many you do: 15 to 20 minutes of actual work, once a week and never after conditioning. Phases rotate every 3 training weeks. Deload weeks use the extensive session at half volume.</p>
  <p><b>They are not tied to a session.</b> Thursday is the default, because that is where the week's middle conditioning day sits, but plyos are their own thing and move on their own. Open any day in a training week, tap <b>Move…</b>, and pick a day under Plyometrics. That changes the week you are looking at and nothing else; picking Thursday again clears it. Whatever was already on the day you choose stays — plyos go first, and on a conditioning day you get ten minutes between the two.</p>
  <div class="tbl-wrap"><table><thead><tr><th>Phase</th><th>Exercise</th><th>Sets × reps</th><th class="n">Contacts</th><th class="n">Rest</th></tr></thead><tbody>${PLYO.map(ph=>ph.ex.map((e,i)=>`<tr><td>${i?'':`<b>${ph.name}</b><br><span class="small muted">~${ph.target}</span>`}</td><td>${esc(e.label)}</td><td class="mono small">${e.s} × ${esc(e.r)}</td><td class="n">${e.c}</td><td class="n">${e.rest>=120?e.rest/60+' min':e.rest+' s'}</td></tr>`).join('')).join('')}</tbody></table></div>
  <ul class="tight"><li><b>Watch distance, not set count.</b> If any jump drops more than ~5% off your first broad jump, the session is over.</li><li><b>Every rep maximal or near it.</b> If you’re breathing hard, you’re doing conditioning.</li><li><b>Cut, don’t skip.</b> After a hard lifting week, halve the contacts.</li><li><b>Counting contacts:</b> one landing = one contact, even on two feet. The volumes are calibrated that way.</li></ul>
  <p><b>Progressing between blocks.</b> Add contacts before you add intensity. Raise intensity by shortening ground contact time, not by jumping higher or adding box height. If your broad jump hasn’t moved after two full blocks, the limiter is usually recovery or strength, not jump volume.</p></div>
  <div class="card guide"><h3>Plyo exercise library</h3><p class="note">Setup, execution, cues and the errors that matter. Tap an exercise to open it. The same entries open from Thursday’s card.</p>
  <div class="stack" style="gap:10px">${[['Warm-up drills',['pogo','askip']],['Jump tests',['broad','vertj','triple']],['Extensive',['broad','box','lbound']],['Unilateral + reactive',['cbroad','slhop','bdist','hurdle']],['Elastic',['depth','sllat','bheight']],['Upper body (optional)',['slam','scoop','dbsnatch','highpull','chestpass','plyopush','plyopushbox','speedpress','explpull','bandrow','rotthrow','bandrot']]].map(([g,ids])=>`<div class="stack" style="gap:6px"><h4 style="margin:6px 0 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">${g}</h4>${ids.map(id=>`<details class="px"><summary><span>${esc(PLIB[id].name)}</span></summary>${plyoEntry(id)}</details>`).join('')}</div>`).join('')}</div></div>
  ${guideOms()}
  <div class="card guide"><h3>Programs</h3><p>Your strength template and your conditioning protocol are separate choices, set in Setup \u2192 Program, and the week is built from the two. That is how the books present it: Tactical Barbell II's sample weeks are headed \u201cBlack + Zulu\u201d, \u201cBlack + Operator\u201d, \u201cBlack + Fighter\u201d.</p>
  <div class="tbl-wrap"><table><thead><tr><th>Strength</th><th class="n">Days</th><th>What it is</th></tr></thead><tbody>${Object.entries(STEMPL).map(([k,v])=>`<tr><td><b>${esc(v.name)}</b></td><td class="n">${tplDays(v,{w:1}).length}</td><td class="small">${esc(v.blurb)}</td></tr>`).join('')}</tbody></table></div>
  <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>Conditioning</th><th class="n">Sessions</th><th>What it is</th></tr></thead><tbody>${Object.entries(CPROTO).map(([k,v])=>{const n=(typeof v.sessions==='function'?v.sessions({w:1}):v.sessions||[]).length;return `<tr><td><b>${esc(v.name)}</b></td><td class="n">${n}</td><td class="small">${esc(v.blurb)}</td></tr>`}).join('')}</tbody></table></div>
  <p><b>One of these is not from the books.</b> StrongLifts 5\u00d75 is there because the four books have no answer for somebody who has never squatted: Tactical Barbell assumes you arrive with maxes to take percentages of, and Base Building is conditioning with maintenance lifting under it, not a strength program. Where every other template here can be checked against a page, that one is labeled <b>ours</b> and quoted nowhere.</p>
  <ul class="tight"><li><b>The lifting days go where the book's table puts them.</b> Operator on days 1, 3 and 5, Fighter on 1 and 4, Zulu on 1, 2, 4 and 5. Zulu's pairs sit together on purpose \u2014 A and B work different lifts.</li>
  <li><b>Conditioning fills what is left</b>, spread out where the week allows. That is a preference, not a rule: TB II says plainly that “your HIC and E can be done on any day … you can do two days in a row, or whatever. As long as you’re hitting your weekly minimums.” So the app arranges them apart and lets you put them together, with a note rather than a refusal.</li>
  <li><b>The default layout follows the book’s own principle</b> for arranging a week: “It’s not set in stone. As long as you adhere to the principles — one rest day. No back to back same sessions. Completed within 7 days.” So a protocol lays its week out with the strength days apart. Zulu’s A and B are different sessions, so they are allowed to touch, and are meant to.</li>
  <li><b>Every week, or this week only.</b> On a training week, Move\u2026 asks which. <b>Every week</b> puts that session on that weekday in every training week of the program from here on, or of the program lined up next, before it starts. It moves the session, not the day: Green lays out a HIC week differently from an E week, and the SE still goes where you put it. To swap two days, move one, then the other. Test, deload and Base Building weeks keep their own layout, and <b>Put every week back</b> undoes it from that week on.</li>
  <li><b>Moving a session is one thing and it is never refused.</b> Pick the day, and that session happens on that day. Nothing else moves — not the day you took it from, not the day it lands on, not the rest of the week. A day can hold two sessions or none, and a day with none is a rest day. Move it into next week if that is when you will do it.</li>
  <li><b>You get told, not stopped.</b> Two lifting sessions on one day, or on consecutive days, is the one thing the book asks you not to do, so the app says so — do the heavier one first and cut the accessories on the second. It is a remark, not a veto: the week you can actually train beats the week that reads correctly.</li>
  <li><b>If it will not fit, a session rides along after the barbell work</b> rather than taking your rest day. Four lifting days and three conditioning sessions is seven, so Zulu + Black puts a HIC on day 1 \u2014 exactly what the book's own Black + Zulu week does.</li>
  <li><b>Specificity is a block, not a program.</b> Alpha and Bravo come from Tactical Barbell III and run three weeks at a time, four days a week on days 1, 2, 4 and 5. The book wants them after a stretch of General Mass, and says to bridge between blocks. Alpha keeps two maximal-strength days (bench, squat and deadlift — the deadlift at one work set per session) against two hypertrophy days; Bravo drops the barbell work entirely and trains nothing but the cluster, which is the point of it rather than an oversight. Bravo also runs the back half of its week five percent heavier than the front.</li>
  <li><b>A hypertrophy day has no barbell prescription.</b> The whole session is your H cluster, so it shows up under Supplementary rather than as a list of lifts: six to twelve exercises for Alpha, eight to sixteen for Bravo, split in half with each half on its own day. What goes in them is yours — the book gives sample clusters and leaves the choice open. The percentage is of your own best for that movement.</li>
  <li><b>Tactical Barbell III brings its own conditioning.</b> The book is blunt about it — use these sessions, not TB II's Green and Black — because while mass is the objective, conditioning is there to keep you operational rather than to build an elite base. <b>Green · TB III</b> is three easy sessions a week (a ruck, a recovery run, and Endurance Predator) and goes with the General Mass templates. <b>Black · TB III</b> is two short maximal ones (Anabolic Sprints, then RESET-20 and Hill Sprints alternating) and goes with Specificity. Both numbers are the book's caps, and the app schedules the cap.</li>
  <li><b>Black sessions stay off lifting days</b>, which the book asks for outright. Green ones may go on either.</li>
  <li><b>Ageless Athlete does not add a different program</b> — the book asks outright whether an older athlete needs one and answers no. What changes is the dosing: train off a training max, take a recovery week every fourth week, and test only when you expect to learn something. Setup has those as a preset. It does add two templates of its own, below.</li>
  <li><b>Old Warhorse</b> is four blocks that start deliberately light and force the numbers up rather than testing for them. Operator's three days and percentages throughout; what moves is the volume — 5 to 10 sets in block 1, then 4 to 8, then 4 to 5, then 3 to 4 — and whether the sets are flexible (I/A) or fixed. Between blocks you add 2 to 5% to the training max, which the book leaves to your judgment, so the app tells you rather than deciding. Block 4 finishes on a 3-rep max at 100 to 107%.</li>
  <li><b>Back “Break”</b> is for a block when your spine wants a rest. One lower-body lift, once a week, on the last day: <b>squat only</b> or <b>deadlift only</b>. You do not work off a percentage — you climb to the best set you have that day, then take optional down sets at 80, 85 or 90% of it depending on the week. Upper body runs Operator as usual, and the other two days carry accessories from the opposite pattern. The book is clear that it is not the best way to progress a squat or deadlift, but it might be the breather that keeps you training.</li>
  <li><b>The recovery week</b> that 3-1-3-1 inserts is not an off week. No barbells and no HIC — that is what recharges the nervous system, joints and hormones — but two easy sessions, kept easy, plus anything you already do and as much mobility as you like. On the last lifting day before one, the app offers the in-block check: one heavy single above 95%, or a rep max, instead of a whole test week.</li>
  <li><b>A travel week</b> is a week-long pause you add from the Plan tab, like Base Building but for a hotel: three sessions of dumbbell and bodyweight work with rep targets instead of percentages, conditioning and plyos unchanged. It touches none of your maxes, and the end-of-cycle review ignores it because it is not a cycle week. The movements are yours, in Setup.</li>
  <li><b>Starting over.</b> Archiving the current program draws a line under it and begins another \u2014 carrying your maxes across, or going back through the bridge week to retest them. Anything archived stays readable from History, Status and the Plan tab, and personal records and conditioning bests still count across every program you have run.</li>
  <li><b>Switching re-draws this week and the ones ahead.</b> Weeks you have already trained keep the program they were done under. Each strength template keeps its own wave, so you can switch across and back without losing tuned numbers.</li></ul></div>
  <div class="card guide"><h3>Base Building</h3><p>Tactical Barbell II's Block I: eight weeks of aerobic base and strength-endurance before you go back to heavy barbell work. Add it from the Plan tab and it runs in place of your next cycle; Operator picks up where it left off afterwards, at the same maxes.</p>
  <div class="tbl-wrap"><table><thead><tr><th>Day</th>${[1,2,3,4,5,6,7,8].map(w=>`<th>W${w}</th>`).join('')}</tr></thead><tbody>${[0,1,2,3,4,5,6].map(d=>`<tr><td>${d+1}</td>${[1,2,3,4,5,6,7,8].map(w=>{const r=BB_WEEKS[w-1][d],k=r[0];return `<td class="small">${k==='se'?'SE '+r[1]+'×'+r[2]:k==='e'?'E '+r[1]+(r[2]?'–'+r[2]:'')+'M':k==='ms'?'Strength':k==='hic'?'HIC':k==='rec'?'Recovery':'Rest'}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>
  <ul class="tight"><li>Weeks 1–5 are endurance and strength-endurance dense, with no barbell work at all. That is deliberate: it frees the energy for the long sessions and gives tendons and joints a break before heavy lifting returns.</li><li>Weeks 6–8 taper the long work and bring back two strength days and the aerobic-leaning HIC sessions.</li><li>Every E session is a minimum of 30 minutes. Day 6 is the long one, with a recovery day before it and a rest day after, so push the duration there.</li><li>Recovery days are movement drills, mobility, an easy swim or bike, a walk, yoga, or nothing at all.</li><li>At least one completely free day a week. Walking and pick-up sport are fine.</li><li>Eat for it. The book asks for 1–2 g of protein per pound of bodyweight through the block and is firmly against going low-carb while the volume is up.</li><li><b>Strength-first</b> reverses it: lift for the first five weeks, strength-endurance for the last three. The book doesn't give rep numbers for those late SE weeks, so the app ramps 3×30, 3×40, 3×50.</li></ul>
  <p><b>Tactical Barbell III runs its own version, and it is a different block.</b> Six weeks instead of eight, and only two domains: strength-endurance three times a week on alternate days, endurance on the days between. No barbell strength week, no HIC, no recovery day. The book is explicit that this is not the TB II model — mass is the objective and conditioning is there to keep you operational, not to build an elite base.</p>
  <div class="tbl-wrap"><table><thead><tr><th>Day</th>${[1,2,3,4,5,6].map(w=>`<th>W${w}</th>`).join('')}</tr></thead><tbody>${[0,1,2,3,4,5,6].map(d=>`<tr><td>${d+1}</td>${[1,2,3,4,5,6].map(w=>{const r=BB_MASS[w-1][d],k=r[0];return `<td class="small">${k==='se'?'SE '+r[1]+'×'+r[2]+' @ '+r[3]+'%':k==='e'?'E '+r[1]+'M':'Rest'}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>
  <ul class="tight"><li><b>The reps climb inside the week, not across it.</b> Ten, twenty, thirty on the three SE days, and weeks 4 to 6 add five percent to each load. Every week has the same shape.</li>
  <li><b>E is capped at thirty minutes.</b> Not a minimum — a cap. The book says “no more, no less”, and answers the obvious question about longer sessions with “the short answer is NO”: more endurance than this works against the thing you came for.</li>
  <li><b>Low intensity throughout.</b> Talk test, or 120 to 150 bpm, or nose breathing. No intervals and no sprints for the full six weeks. Walking or riding counts if thirty minutes of running is a lot.</li>
  <li><b>The cluster is the General Mass lifts</b> — bench, squat, Romanian deadlift and abs — so the base you build is for the block you are about to run. Pick <b>TB III barbell</b> on the day. The book says to keep the conventional deadlift out of it: light and high-rep, it is an awkward lift.</li>
  <li>Add it from the Plan tab, the same way as the other two.</li></ul></div>
  <div class="card guide"><h3>Strength-endurance circuits</h3><p>Five to eight exercises covering the whole body, done one after another. Do your reps, take a short rest, move to the next. After a full circuit, rest two minutes and go again. The shorter you can make the rests, the better — down to none if you can hold it together.</p>
  <ul class="tight"><li>Reps run 20 to 50. If you can't get them all in one go, rest-pause until they're done, then move on. Failing at 25 now and hitting 40 later is the whole point.</li><li>Barbells and dumbbells: roughly <b>15–30% of your one-rep max</b>. Don't test for it. Too heavy, take weight off.</li><li>Pick movements you can reach without queueing. A busy bench breaks the rests that make this work.</li><li>Avoid anything you can't do for high reps. A rule of thumb: be good for 15–20 reps before putting a movement in. Pull-ups, pistols and one-arm push-ups sit in that gray area.</li><li>One arm or one leg at a time splits the reps: 30 means 15 a side.</li></ul>
  <div class="sm-grid">${Object.entries(SE_CLUSTERS).filter(([k])=>k!=='mine').map(([k,c])=>`<div class="sm"><div class="sm-h"><b>${c.name}</b></div><ul class="tight">${c.ex.map(e=>`<li>${esc(e)}</li>`).join('')}</ul><div class="small muted">${esc(c.note)}</div></div>`).join('')}</div>
  <p class="note">Set your own in Setup → Strength-endurance, or switch cluster on any single SE day from the session card.</p></div>
  <div class="card guide"><h3>Accessories</h3>
  <p><b>Jobs, not a list.</b> Each lifting day covers a few jobs — a horizontal pull, some core, a carry, arms — and you choose what does each one. Setup → Accessories sets which jobs a day covers and what fills them. The choice is per cycle, like your cluster lifts, because that is what it is: a program decision, not something to re-make every session. It is also per day, so a job that comes round three times a week can be a different movement each time.</p>
  <p><b>Swapping on the day.</b> If your biceps slot is barbell curls and the bar is taken, change it on the day’s card. That session uses what you picked and is logged as it, the block’s choice is untouched, and the card marks it <b>today only</b> so you can see at a glance that it was a substitution.</p>
  <p><b>In session mode.</b> Each job is its own step, after the lifts: it names what is doing it, lets you swap for that session, and takes the sets.</p>
  <p><b>Logging.</b> Tick a set off and three things happen: the set is logged, the rest starts, and the next set is filled in with the weight and reps you just did — which is what the next set usually is. Both numbers stay editable until you tick that one too, anything you have already typed is left alone, and adding a set copies the one before it the same way. Or just <b>Mark done</b> if you would rather not count at all. Everything is recorded against the job and against the exercise, so a year later the log still says it was hammer curls and not what happens to be in that slot now.</p>
  <p><b>The rest between sets is yours to set</b>, and it is per job rather than one figure for all of them — a loaded carry and a set of curls do not want the same clock. It sits with the sets, in the day’s card and in session mode, and starts at 90 seconds, where the main lifts use your per-lift two to five minutes. A superset gets two clocks: a short one between its halves \u2014 20 seconds by default, enough to walk to the other bar \u2014 and then its own rest once both halves are ticked. Set <b>Between the pair</b> to <b>Off</b> if you would rather go straight into the second movement.</p>
  <p><b>Missing a movement?</b> The list is shared and curated, so ask and it can be added for everyone. A movement that is retired stops being offered but stays with anyone who had already chosen it — nobody has their program rewritten mid-cycle.</p>
  <p><b>The order is not the order you listed them in.</b> Core runs last and carries run last of all, whatever position they hold in Setup, and a superset containing either moves as a pair rather than being split. A fried grip makes everything after it worse, and bracing is the thing you want intact while you are still loading a bar.</p>
  <p><b>The ab triad</b> is a core option that is one prescription rather than three exercises: it is taken exactly as written, and nothing is added to it.</p>
  <ul class="tight"><li>After the main lifts, never before. Two or three sets of each job, a couple of reps short of failure.</li><li>Skip entirely on heavy weeks and deloads.</li><li>Legs need almost nothing. Keep the pull-up progression in.</li></ul></div>
  <div class="card guide"><h3>Starting from nothing \u00b7 StrongLifts 5\u00d75</h3>
  <p><b>Who it is for.</b> Anybody who does not yet have a one-rep max worth taking a percentage of. Every other program here needs one; this one needs the opposite \u2014 a bar light enough that the first few weeks are easy.</p>
  <p><b>What it is.</b> Three days a week, two sessions alternating. <b>A</b> is squat, bench and row; <b>B</b> is squat, press and deadlift. Five sets of five on everything but the deadlift, which is one set of five \u2014 five sets of deadlift three times a week is the one part of the published program nobody actually runs. A-B-A one week, B-A-B the next, so neither session always lands on a Monday.</p>
  <p><b>How the weight moves.</b> Finish every set and it goes up next session: ${n(LP_INC[plan.unit==='kg'?'kg':'lb'].def)} ${esc(u())} on the lifts, ${n(LP_INC[plan.unit==='kg'?'kg':'lb'].dead)} on the deadlift. Miss any set and it stays where it is. Miss ${LP_STRIKES} sessions in a row on the same lift and it comes down 10%, rounded to the nearest plate, and you climb back up \u2014 the second run at a weight usually goes through. All of that is read back out of what you logged, so a week you missed entirely costs you nothing: the program waits rather than moving on without you.</p>
  <p><b>No cycles, no deloads, no retest.</b> There is nothing to test \u2014 the weight on the bar already is the test, every session. There is nothing to deload from either: the reset <i>is</i> the deload, and it arrives when you have earned it rather than on week six. So the program runs open-ended, and the weeks are numbered straight through.</p>
  <p><b>When to stop.</b> When a lift has reset twice. That is normally the end of the novice phase: adding weight every session has stopped working, and the answer is a program that does not try to. The app says so on the card when it happens and points at Operator. <b>Ours</b> \u2014 the published program keeps going and changes the set scheme instead; we would rather hand you to a program built for where you now are.</p>
  <p><b>Assistance work.</b> None, on purpose, and the program says to add none until the main lifts stall. Both days start with no accessory jobs and the picker is right there if you disagree; chin-ups and dips are the program's own optional additions.</p>
  <p><b>Conditioning still composes.</b> Pick any protocol alongside it, the same as any other template. That is this app's arrangement rather than the program's \u2014 StrongLifts says nothing either way, and the Tactical Barbell idea that strength and conditioning run together is the reason the app exists.</p></div>

  <div class="card guide"><h3>After the session</h3>
  <p>Three questions at three different grains, and each one feeds something.</p>
  <p><b>Every heavy set: how did it move?</b> ${EFFORT.map(([k,t])=>'<b>'+esc(t)+'</b>').join(', ')} \u2014 the books' own words for it. Tap one on the last set you ticked, or rate it in session mode. This is the best evidence the app has about whether a max has room in it: with four or more rated heavy sets the end-of-cycle review decides on those rather than on your session RPE, and three in four moving fast is a heavy week that did not look heavy.</p>
  <p><b>Every session: an RPE</b>, and a grinder flag on any set that stalled. A grinder at 70 to 80% means the max is too high \u2014 the book's own rule, not a judgement call.</p>
  <p><b>Every lifting session: how it felt, and whether anything hurt.</b> Easy, about right or hard; and nothing, a niggle or sharp pain, with where. A niggle is only ever reported back to you. <b>Sharp pain is the one answer that outranks every other rule.</b> Once on a lift and the review holds that max instead of adding to it; twice and it comes down, with the joint named. It beats the grinder count, the RPE and the fast-set count, and it applies even when there are too few sessions to judge on otherwise. An averaged score can be argued with; a joint cannot.</p>
  <p class="note">The other half of this is asked before you start rather than after \u2014 see <i>What matters today</i>, above.</p></div>
  <div class="card guide"><h3>What the app works out for you</h3>
  <p><b>The end-of-cycle review.</b> At the end of every block each lift gets a suggested next max \u2014 lower 5%, hold, the standard increase, or a bigger jump \u2014 from your grinders, missed sets, per-set effort on the heavy weeks, average readiness and any pain logged. It shows the arithmetic it used, and nothing is applied until you approve it, lift by lift.</p>
  <p><b>The coach’s message for the day</b> sits at the top of Today: a few lines about what today’s session is for, something you did recently, or how far off your goal is. It is written once a day from your log, and can be turned off in Setup.</p>
  <p><b>A plan the coach builds for you</b> starts from Choose: <b>Have the coach build my plan</b>. Say what you are training for; the coach asks what it needs, works out what the goal asks of your body (for the mountains, from <i>Freedom of the Hills</i>, the Army's mountaineering and survival manuals and the others: hours on foot, pack weight, terrain, technical moves), lists those demands at the top of the draft with their sources, then writes a plan day by day that trains each of them, from the books and MTI's plans, using the app's lifts at a percentage of your max and its conditioning sessions. Read it, say what you would change, and it revises the draft. Nothing is scheduled until <b>Make it active</b>, where the coach asks when to start: <b>right away</b> (this week; your current program stops and is kept in your history), <b>next Monday</b> or <b>a date you choose</b> (your current program runs until then and stops there), or <b>when your current program ends</b> (nothing is replaced). Programs already lined up after it stay behind the plan, or you can clear them. To swap a lift for a variant (front squat for high-bar, say), pick it under <b>This session</b> on the lift card and choose <b>Every Friday</b> or <b>Whole plan</b> under <b>This plan</b>, or use <b>Your coach-built plan</b> in Setup, which also works on a plan that is lined up. The weight is scaled from the main lift\u2019s max, and weeks already trained stay as they were. A different lift altogether is a revision for the coach.</p><p>The coach can also suggest a <b>one-off session</b> for a day with nothing scheduled in the week ahead, such as an easy aerobic day in a week off. Tap <b>Apply</b> and it shows on that day marked <b>From your coach</b>, with <b>Remove</b> to take it away. It never goes on a day that already has a session, and if a session is later moved onto that day, the session wins.</p>
  <p><b>The weekly debrief</b> arrives on a Monday and reads the week you have just finished: what you did, what you missed, and what is worth noticing before you repeat it. It only suggests: on a Tactical Barbell or MTI program, any change is yours to make. On a plan the coach built for you, it is a <b>weekly review</b> instead, written the first time you open Today in a new week: the coach reads last week against the plan and, when your log gives a reason (missed sessions, sets grinding, poor sleep, soreness), adjusts the next two weeks itself. The review lists every change, the days already behind you stay as they were, and <b>Undo these changes</b> puts the plan back. <b>The end-of-cycle report</b> takes the whole block, and the <b>six-month report</b> puts where you are now against where you were half a year ago.</p>
  <p><b>The coach</b> answers questions about your own log and can quote the books at you. It only ever suggests. A few suggestions come with an <b>Apply</b> button: a deload or retest week from next Monday, next cycle\u2019s max for a lift held or lowered 5%, an accessory job added to a training day, or your next conditioning session\u2019s format. The button says exactly what it will change, nothing happens until you tap it, and Undo follows. It never raises a max. <b>Earlier conversations</b>, at the bottom of Coach, is everything it has told you, by date.</p>
  <p><b>Status</b> is the same thing without the words \u2014 position in the cycle, adherence, strength and conditioning trends, bodyweight and the burn estimate, personal records, the climbing total, your pull-up rung and your benchmark.</p></div>
  <div class="card guide"><h3>Supplements</h3>
  <p class="note">What the books actually recommend, and nothing invented. Level 1 is what they call worth taking; level 2 is optional on top. Setup \u2192 Supplements keeps the list and what you are taking.</p>
  ${[[1,SUPP_LVL[1]],[2,SUPP_LVL[2]],[null,'Named, but not endorsed']].map(([L,head])=>`<h4 class="sub-h">${esc(head||'Level '+L)}</h4><div class="tbl-wrap" style="margin-top:6px"><table><thead><tr><th>Supplement</th><th>Dose</th><th class="n">Source</th></tr></thead><tbody>${Object.values(SUPP).filter(v=>(v.lvl==null?null:v.lvl)===L).map(v=>`<tr><td><b>${esc(v.name)}</b>${v.rec?`<div class="small muted">${esc(v.rec)}</div>`:''}</td><td class="small">${esc(v.dose||'')}</td><td class="n small">${esc(v.src||'')}</td></tr>`).join('')}</tbody></table></div>`).join('')}
  <p class="note">A level-1 entry from TB III is level 1 <i>for building mass</i>, which is the book's own framing \u2014 creatine is not mandatory for somebody running Operator. The bottom table is the ones the books mention and then decline to recommend; they are listed because leaving them out would look like an oversight rather than a verdict.</p></div>
  <div class="card guide"><h3>Deloads and retests</h3>
  <p><b>What the book does.</b> Operator runs six-week blocks back to back and retests after two of them — twelve weeks, which it calls the optimal length of a strength phase. Six weeks is the minimum between tests and suits experienced lifters; waiting longer is fine, and if the loads still feel heavy the advice is to keep your current numbers rather than test on schedule. There is no deload week: the recovery it prescribes is a full week or more off every three to six months. Rest two to three days before a test day, ramp up, and take a 3–5 rep max rather than a true single if you prefer — the calculator does the rest.</p>
  <p><b>What we add.</b> An optional scheduled deload, off by default, because a light week every few cycles suits running this year-round outside a unit. Turn it on in Setup if you want it.</p>
  <p>Deload weeks drop to ${plan.deload.s}×${plan.deload.r} @ ${plan.deload.p}% (deadlift 1 set), swap all HIC to LISS, halve plyos and drop accessories. Retest weeks take three easy days, then heavy singles split across Thursday (squat, bench, jumps) and Saturday (deadlift, Lift 3, max pull-ups). Saturday's card feeds results into the next cycle.</p>
  <p><b>The attempt plan.</b> On a test day each lift\u2019s card carries one. It predicts your max from the cycle you just finished, using the same evidence as the end-of-cycle review: how the heavy sets were rated, grinders, missed sets and pain. Heavy sets that moved fast predict a max above the one you trained on; a grinder predicts the same max; sharp pain, or grinding at moderate weights, predicts less. The target, the warm-up ramp and session mode all open at the prediction, and a target you type yourself still wins. Then it reads your result the way Tactical Barbell I does: rest five full minutes before the test set; ten or more reps means far more weight and another go after five minutes; five or fewer is the number. The prediction is the app\u2019s own. With no finished cycle behind a lift, as in a bridge week, the plan is simply your current max.</p><p>Need a deload sooner? Add one from the Plan tab, or from the warning on Today after repeated hard sessions.</p></div>
  <div class="card guide"><h3>Calendar feed</h3>
  <p>Your plan, subscribed to in the calendar app you already use. Every training day turns up as an all-day entry with the session on it: which lifts, the sets and reps, the percentage and the actual weight to put on the bar. Rest days are left out. It covers eighteen weeks ahead and a fortnight behind, and it is read-only, so nothing you do in your calendar changes your training.</p>
  <p><b>Turning it on.</b> Setup &rarr; Calendar feed &rarr; <b>Turn on the feed</b>. You get a private web address ending in <code>.ics</code>. That address is all anyone needs to read your schedule, so treat it like a password: don\u2019t post it anywhere, and don\u2019t let it into a shared document.</p>
  <p><b>On iPhone or iPad.</b> The quickest way is the <b>Add to iPhone</b> button on that card, which opens Calendar with the address already filled in. Tap Subscribe, then Add. If the button does nothing, copy the address and go to Settings &rarr; Apps &rarr; Calendar &rarr; Calendar Accounts &rarr; Add Account &rarr; Other &rarr; Add Subscribed Calendar, and paste it there. On older versions of iOS the same screen is at Settings &rarr; Calendar &rarr; Accounts.</p>
  <p><b>On Android.</b> Google Calendar can only add a subscription on a computer, not in the phone app. Open <b>calendar.google.com</b>, find <b>Other calendars</b> in the left column, press <b>+</b>, choose <b>From URL</b>, paste the address and press Add calendar. Then open Google Calendar on the phone, go to the menu &rarr; Settings, find the new calendar in the list and turn <b>Sync</b> on. That last step catches people out: until you do it the calendar exists on your account but never appears on the phone.</p>
  <p><b>Putting it at the time you train.</b> By default every session is an all-day entry, which sits at the top of the day and blocks nothing out. On the same Setup card, switch <b>In the calendar</b> to <b>At a set time</b> and give it your usual training time, and each session is booked properly instead: 75 minutes for a lifting day, 90 for a retest, and for conditioning however long the timer says that format actually runs, so a 23-minute MAP session books 23 minutes. If you train later at weekends, put that time in the <b>Saturdays and Sundays</b> box; leave it empty to use the same time all week.</p>
  <p>The time is read as the local time wherever you are. Set 6am and it stays 6am in another country, rather than sliding to 1am because of the time difference. That is what you want for a training time, and it is why the entries carry no timezone.</p>
  <p><b>Reminders.</b> Pick one under <b>Reminder</b> and every session gets an alert: at the start, or 15 minutes, half an hour, one hour or two hours before. The reminder hangs off the session time, so it needs <b>At a set time</b> to mean anything precise. If you would rather keep all-day entries, the one reminder on offer there is <b>8pm the night before</b>, which is the useful one anyway for packing a bag. Reminders are off until you choose one.</p>
  <p><b>How often it updates.</b> The app writes the calendar, not the server, because the schedule is worked out on your phone and a second copy on the server would eventually disagree with it. So the feed is as fresh as the last time you opened the app. Move a week, change a max, swap a lift: open the app once and the calendar follows. Your calendar app then picks the change up on its own schedule. iPhone usually does that within a few hours, and you can force it by pulling down in Calendar. <b>Google is slow</b> and can take most of a day for the first sync and for later changes. That is Google\u2019s refresh interval, not something this app can hurry.</p>
  <p><b>What is in it, and what is not.</b> The feed carries the schedule only: dates, session types, lifts, prescriptions and working weights. It does not carry what you logged, your maxes, bodyweight, measurements, readiness scores or anything about your account. Someone who found the address would learn what you are planning to lift, and nothing else.</p>
  <p><b>If you need to revoke it.</b> <b>New address</b> on the same card issues a fresh one and stops the old address working immediately. Use it if the link gets out. You then have to re-subscribe on your devices, because the old subscription is pointing at an address that no longer exists. <b>Turn off</b> removes the feed entirely.</p>
  <p><b>If the calendar says it cannot connect.</b> Check the address is the current one, since <b>New address</b> invalidates the previous link. If it is right and it still fails, open this app once to make sure the feed has been written, then try again.</p></div>
  <div class="card guide"><h3>Warm-up</h3>${warmupShort()}
  <p class="note">Anything with a time on it has a ⏱ next to it, on the day's card and inside session mode. Tap it and the timer runs; per-side holds count both sides. “Guide me through it” is the hands-free version of the same list, not the only way to get a clock.</p>
  <p class="note">Session mode shows one ramp set at a time with − and + beside it, stepping by that lift's rounding increment, because the bar does not come in every weight a percentage asks for. What you set is written to that row, the same place typing it on the day's card writes to, so the plates and the “Next” line follow it.</p>
  <p class="note">Between ramp sets the rest is 90 seconds by default, set per lift in the warm-up block on each lift card. Anything under a minute is no longer on offer — it is not long enough once the bar is heavy. If you want more on the day, the running timer takes +30 s as many times as you like.</p></div>
  <div class="card guide"><h3>Warm-up and mobility library</h3><p class="note">Every movement in the warm-up and the mobility blocks, with what it is for and the ways it usually goes wrong. The same entries open from the checklists on the day.</p>
  <div class="stack" style="gap:10px">${[
    ['Raise and reset',['raise','breath9090','catcow','breathwall']],
    ['Spine and t-spine',['thread','openbook','quadtspine','foamtspine','childlat','deadhang']],
    ['Hips',['hip9090','lean9090','couch','frog','wgs','fig4','pigeon','quadstand']],
    ['Hamstrings and posterior chain',['fold','seatedfold','hamstring']],
    ['Ankles and feet',['calfstraight','calfbent','kneewall','footroll']],
    ['Activation',['legswing','bandpull','glutebridge']],
    // Agile 8 is its own group rather than scattered through the others: it is one
    // named routine by one author, and splitting it up would hide that.
    ['Agile 8 \u00b7 Joe DeFranco',['a8itb','a8add','a8glute','a8roll','a8hydrant','a8mtn','a8groiner','a8hipflex']]
  ].map(([g,ids])=>`<div><h4 class="sub-h">${esc(g)}</h4><div class="stack" style="gap:6px;margin-top:6px">${ids.map(id=>`<details class="px" data-px="ml-${id}"${openPx.has('ml-'+id)?' open':''}><summary><span>${esc(MLIB[id].name)}</span></summary>${libBody(MLIB[id])}</details>`).join('')}</div></div>`).join('')}</div></div>`;
}

/* The coach-built plan's lifts, in Setup (asked 2026-12-07; Jon chose both this and the
   lift card's "This plan"). Each lift the plan uses, on each weekday it falls on, with
   the variant that day runs. Variants only: a different lift is a revision for the
   coach. The running plan, or else the first one lined up, so a change can be made
   before it starts. */
function cpSwapCard(){
  const T=cpTarget(); if(!T) return '';
  const DN=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const lifts=Object.keys(VARS).filter(k=>Object.keys(cpLiftDays(T.cp,k)).length);
  if(!lifts.length) return '';
  let h=`<div class="card"><h2>Your coach-built plan</h2><p class="note" style="margin:0"><b>${esc(T.cp.name||'Coach-built plan')}</b>${T.where==='q'?` \u00b7 lined up${T.start?', starts '+esc(fmtD(T.start,true)):''}`:''}. Swap a lift for a variant on every one of a weekday. The weight is scaled from the main lift\u2019s max, so your max and the retest stay on the main lift. Weeks already trained stay as they were. For a different lift altogether, ask the coach to revise the plan.</p>`;
  for(const k of lifts){
    const V=varsOf(k), ds=cpLiftDays(T.cp,k);
    h+=`<div class="stack" style="gap:6px;margin-top:10px"><div class="small muted" style="font-weight:650">${esc(VAR_OF[k]||k)}</div><div class="grid2">`;
    for(const [d,v] of Object.entries(ds)) h+=`<label class="f">${DN[+d]}<select data-cpvar="${k}:${d}" aria-label="${esc(VAR_OF[k]||k)} on ${DN[+d]}">${v==='mixed'?'<option value="mixed" selected>As the coach wrote it</option>':''}${Object.entries(V).map(([id,x])=>`<option value="${id}"${id===v?' selected':''}>${esc(x.name)}</option>`).join('')}</select></label>`;
    h+=`</div></div>`;
  }
  return h+`</div>`;
}
