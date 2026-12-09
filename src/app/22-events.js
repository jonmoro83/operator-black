/* ---------------- copying something out of the app ----------------
Five buttons all did `if(navigator.clipboard) ... .then(done,()=>{})`, which means that
where the clipboard is missing or refuses, the button does nothing at all: no copy, no
message, no fallback. Reported as "I did it but I didn't get anything to send you",
which is exactly what that looks like from the outside.

Three ways out, in order, and the last one cannot fail: the async clipboard, the old
execCommand on a temporary textarea, and failing both, put the text on the screen in a
selected box so it can be copied by hand or photographed. */
let copyFallback=null;
/* The last resort, shown at the top of whatever view you are on: the text, selected,
   in a box. Copy it by hand or photograph it -- either way there is something to send,
   which was the whole point of the button. */
function copyBox(){
  if(!copyFallback) return '';
  return `<div class="card"><div class="lift-h"><h3>Here it is</h3><button class="btn sm ghost" data-act="copydismiss">Close</button></div>
  <p class="note" style="margin:0">This phone would not let the app put it on the clipboard. Select it and copy it, or take a screenshot \u2014 either works.</p>
  <textarea id="copy-out" class="mono small" rows="10" readonly style="width:100%">${esc(copyFallback.text)}</textarea></div>`;
}
function copyOut(btn,text,label){
  const say=(t)=>{ if(btn){ btn.textContent=t; setTimeout(()=>{ if(btn) btn.textContent=label },2500) } };
  const ok=()=>{ copyFallback=null; say('Copied'); render() };
  const fail=()=>{ copyFallback={text,label}; say('Can\u2019t copy \u2014 shown below'); render() };
  const legacy=()=>{
    try{
      const ta=document.createElement('textarea');
      ta.value=text; ta.setAttribute('readonly','');
      ta.style.position='fixed'; ta.style.top='-1000px';
      document.body.appendChild(ta); ta.select();
      const done=document.execCommand&&document.execCommand('copy');
      ta.remove();
      return !!done;
    }catch(e){ return false }
  };
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(ok,()=>{ legacy()?ok():fail() });
      return;
    }
  }catch(e){}
  legacy()?ok():fail();
}
/* ---------------- events ---------------- */
function val(t){ if(t.type==='checkbox') return t.checked; if(t.dataset.type==='num'||t.type==='number') return t.value===''?null:+t.value; return t.value; }
document.addEventListener('input',e=>{
  const t=e.target;
  // The find boxes carry ids, so morph leaves the field alone while it is being typed in.
  if(t.hasAttribute&&t.hasAttribute('data-setupfind')){ setupQ=t.value; render(); return; }
  if(t.hasAttribute&&t.hasAttribute('data-guidefind')){ guideQ=t.value; render(); return; }
  if(t.hasAttribute&&t.hasAttribute('data-adminconfirm')){ admin.typed=t.value; render(); return; }
  // Re-rendering keeps the Add button's state honest; the fields carry ids so focus
  // and the caret survive it.
  // The question is held in memory, not the plan: it is not training data.
  if(t.hasAttribute&&t.hasAttribute('data-chzaim')&&chz){ chz.aim=t.value; const btn=document.querySelector('[data-act="chzfill"]'); if(btn) btn.disabled=!t.value.trim()||!!(chz.fill&&chz.fill.busy); return; }
  if(t.dataset.coachq){ coach.q=t.value; const btn=document.querySelector('[data-act="coachask"]'); if(btn) btn.disabled=!t.value.trim()||coach.busy; return; }
  if(t.dataset.catnew){ catNew[t.dataset.catnew]=t.value; render(); return; }
  if(t.dataset.accnew){ accNew[t.dataset.accnew]=t.value; render(); return; }
  if(t.dataset.suppnew){ suppNew[t.dataset.suppnew]=t.value; render(); return; }
  if(t.hasAttribute&&t.hasAttribute('data-warmmine')){
    // Same shape as the mobility lists: "movement, dose" a line.
    const rows=t.value.split('\n').map(l=>l.trim()).filter(Boolean)
      .map(l=>{const i=l.indexOf(',');return i<0?[l,'']:[l.slice(0,i).trim(),l.slice(i+1).trim()]});
    setPlan('warmCustom',rows); return;
  }
  if(t.dataset.bandnew){ bandNew[t.dataset.bandnew]=t.value; render(); return; }
  if(t.dataset.wz&&wz){ const k=t.dataset.wz; if(k.startsWith('maxes.')) wz.maxes[k.slice(6)]=t.value; else wz[k]=k==='start'?(t.value||wz.start):t.value; return; }
  // A start date of your own: snapped to its Monday, and only from next week on.
  if(t.dataset.startpick){ const v=t.value&&mondayOf(t.value), k=t.dataset.startpick; if(!progStartOk(v)) return;
    if(k==='chzstart'&&chz) chz.start=v; else if(k==='ygfrom'&&yg) yg.from=v; else if(k==='yrfrom') yrStartAt(v);
    render(); return; }
  if(t.dataset.cpzdate&&cpz){ cpz.whenDate=t.value?mondayOf(t.value):''; cpz.when='date'; cpz.err=''; render(); return; }
  if(t.dataset.yg&&yg){ yg.date=t.value||yg.date; render(); return; }
  if(t.dataset.np&&newProg){ const k=t.dataset.np; newProg[k]=k==='start'?(t.value?mondayOf(t.value):newProg.start):t.value; newProg.arm=false; newProg.err=null; if(k==='mode') render(); return; }
  if(viewing&&(t.dataset.bind||t.dataset.pbind||t.dataset.cmax||t.dataset.accday)){ readOnly(); return; }
  if(t.dataset.bind){ if(t.dataset.bind.startsWith('hic.')&&!(lg(sel).hic||{}).mod) setPath(logs[sel]||(logs[sel]={date:sel}),'hic.mod',modOf(sel)); setLog(sel,t.dataset.bind,val(t)); if(t.dataset.bind==='hic.time') runTestStamp(sel); }
  else if(t.dataset.pbind){
    let v=val(t);
    if(t.dataset.pbind==='startMonday'){ if(!v) return; v=mondayOf(v); }
    if(t.dataset.pbind==='startMonday'||t.dataset.pbind==='bridge'){ plan.frozen={}; plan.lockedMax={}; plan.order={}; }
    setPlan(t.dataset.pbind,v);
  }
  else if(t.dataset.cmax){ const [c,k]=t.dataset.cmax.split('.'); const v=val(t); plan.cycleMaxes[c]=plan.cycleMaxes[c]||{}; if(v==null) delete plan.cycleMaxes[c][k]; else plan.cycleMaxes[c][k]=v; if(!Object.keys(plan.cycleMaxes[c]).length) delete plan.cycleMaxes[c]; planV++; queueWrite('plan/main',()=>plan); }
  else if(t.dataset.calc){ calc5[t.dataset.calc]=val(t); }
  else if(t.dataset.trvday){ const d=t.dataset.trvday, xs=t.value.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.lastIndexOf(', ');return i>0?[x.slice(0,i),x.slice(i+2)]:[x,'']}); plan.travel=Object.assign({},plan.travel||{},{[d]:xs}); planV++; queueWrite('plan/main',()=>plan); }
  else if(t.dataset.seex!=null){ const i=+t.dataset.seex, ex=seDayList(sel).slice(); ex[i]=t.value; setLog(sel,'se.ex',ex); }
  else if(t.hasAttribute&&t.hasAttribute('data-seMine')){ const xs=t.value.split('\n').map(x=>x.trim()).filter(Boolean); plan.se=Object.assign({},plan.se,{custom:xs}); planV++; queueWrite('plan/main',()=>plan); }
  else if(t.dataset.mobday){ const d=t.dataset.mobday, xs=t.value.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.lastIndexOf(', ');return i>0?[x.slice(0,i),x.slice(i+2)]:[x,'']}); plan.mob=Object.assign({},plan.mob||{},{[d]:xs}); planV++; queueWrite('plan/main',()=>plan); }
  else if(t.dataset.accday){ const d=t.dataset.accday, xs=t.value.split('\n').map(x=>x.trim()).filter(Boolean); plan.acc=Object.assign({},plan.acc||{},{[d]:xs}); planV++; queueWrite('plan/main',()=>plan); }
});
(function(){
  const tip=document.getElementById('tip');
  const show=el=>{const r=el.getBoundingClientRect();tip.textContent=el.dataset.tip;tip.style.left=(r.left+r.width/2)+'px';tip.style.top=(r.top)+'px';tip.hidden=false};
  const hide=()=>{tip.hidden=true};
  document.addEventListener('pointerover',e=>{const el=e.target.closest&&e.target.closest('.ch-hit');el?show(el):hide()});
  document.addEventListener('focusin',e=>{const el=e.target.closest&&e.target.closest('.ch-hit');el?show(el):hide()});
  window.addEventListener('scroll',hide,{passive:true});
})();
document.addEventListener('toggle',e=>{const d=e.target;if(!d.matches)return;if(d.dataset&&d.dataset.px){d.open?openPx.add(d.dataset.px):openPx.delete(d.dataset.px);return}if(d.matches('details.wu')){d.open?openWarm.add(d.dataset.lift):openWarm.delete(d.dataset.lift)}else if(d.id&&d.id.startsWith('ci-')){const k=d.id.slice(3);d.open?openCI.add(k):openCI.delete(k)}},true);
document.addEventListener('change',e=>{ const t=e.target;
  if(t.dataset&&t.dataset.actAccadd){
    const d=t.dataset.actAccadd, k=t.value; if(!k||!ASLOT[k]) return;
    mutatePlan(p=>{p.accSlots=Object.assign({},p.accSlots||{},{[d]:[...accSlots(d),k]})});
    return;
  }
  if(t.dataset&&t.dataset.actSuper){ const [day,sl]=t.dataset.actSuper.split(':'); accSuperToggle(day,sl); return }
  if(t.dataset&&t.dataset.actAccpick){
    const [day,sl]=t.dataset.actAccpick.split(':'), cyc=accCycleOf(todayStr());
    if(accLater||cyc==null){ setPlan('accPick.'+day+'.'+sl,t.value); render(); return }
    mutatePlan(p=>{const c=Object.assign({},p.accCycle||{});
      c[cyc]=Object.assign({},c[cyc]||{},{[day]:Object.assign({},(c[cyc]||{})[day]||{},{[sl]:t.value})});
      p.accCycle=c});
    return;
  }
  // Picking a band fills every empty set's weight for that slot, and leaves anything
  // you already typed alone.
  if(t.dataset&&t.dataset.actBand){
    const sl=t.dataset.actBand, w=+t.value;
    if(w>0){ const cur=accSets(sel,sl).slice();
      if(!cur.length) cur.push({});
      setLog(sel,'acc.sets.'+sl,cur.map(x=>x&&x.w!=null&&x.w!==''?x:Object.assign({},x,{w})));
    }
    t.value=''; render(); return;
  }
  if(t.dataset&&t.dataset.actHicadd){
    const f=t.value; t.value='';
    if(HIC[f]) mutatePlan(p=>{const c=hicCluster().filter(x=>x.f!==f);c.push({f,since:todayStr()});p.hicCluster=c});
    return;
  }
  if(t.dataset&&t.dataset.actFob){
    setFob(sel,t.value); render(); return;
  }
  if(t.dataset&&t.dataset.actAcc){
    const sl=t.dataset.actAcc, v=t.value;
    // Only a real difference from the block's choice is worth storing as a swap.
    setLog(sel,'acc.ex.'+sl, v===accPickFor(accDayOf(sel),sl,accCycleOf(sel))?null:v);
    render(); return;
  }
  // On a coach day whose plan names a variant, the main lift is a swap of its own for today.
  if(t.dataset&&t.dataset.actVar){ const k=t.dataset.actVar,v=t.value; if(v!==varOf(k,sel)){ const cur=(lg(sel).var)||{}; setLog(sel,'var',Object.assign({},cur,{[k]:v===varDefault(k)&&!withFuture(sel,()=>(cpLiftItem(sel,k)||{}).vr)?null:v})); openWarm.clear(); } render(); return; }
  if(t.dataset&&t.dataset.cpvar){ const [k,d]=t.dataset.cpvar.split(':'), T=cpTarget(); if(T&&t.value!=='mixed') cpSwapSet(T.where,k,t.value,d==='all'?null:+d); render(); return; } });
/* Remember which Setup section was open. Per device, like the theme: it is about how
   you are using this phone right now, not a property of the program. */
document.addEventListener('toggle',e=>{
  const d=e.target; if(!d||!d.dataset||!d.dataset.sec) return;
  setSetupOpen(d.dataset.sec,d.open);
},true);
document.addEventListener('change',e=>{ const t0=e.target; if(t0.dataset&&t0.dataset.actChange){ if(t0.dataset.actChange==='wzbb'){ if(wz){wz.bb=t0.checked; render()} return } if(t0.dataset.actChange==='wzplyo'){ if(wz){wz.plyo=t0.checked; render()} return } setLog(sel,'hic.iv.'+(t0.dataset.actChange==='ivwarm'?'warm':'cool'),t0.checked); render(); return; } });
document.addEventListener('change',e=>{ const t=e.target; if(t.dataset.bind||t.dataset.pbind||t.dataset.cmax||t.dataset.calc||t.dataset.accday||t.dataset.mobday||t.dataset.trvday||t.dataset.np) render(); });
// Top-level navigation: the tabs and the account menu. Remembers the tab across loads.
function goView(v){if(v==='history')histSec='all';view=v;try{localStorage.setItem('ob.view',view)}catch(err){}render();window.scrollTo(0,0)}
document.getElementById('nav').addEventListener('click',e=>{const b=e.target.closest('button[data-view]');if(!b)return;goView(b.dataset.view)});
document.getElementById('main').addEventListener('click',e=>{
  // A read-only field that selects itself on tap (the calendar address). Delegated
  // rather than an onclick attribute, which the page's CSP does not allow.
  if(e.target.hasAttribute&&e.target.hasAttribute('data-selectall')&&e.target.select){e.target.select();return}
  const b=e.target.closest('[data-act]'); if(!b) return; const a=b.dataset.act;
  if(a==='findclear'){ if(b.dataset.for==='data-setupfind') setupQ=''; else guideQ=''; render(); return }
  if(a==='liftsel'){ liftSel={date:sel,k:b.dataset.lift}; render(); return }
  if(a==='progview'){enterArchive(b.dataset.id);return}
  if(a==='progexit'){exitArchive();return}
  // an archived program is read-only: only navigation works
  if(a==='csv'){exportCsv(b.dataset.v);return}
  if(a==='dlcheck'){const wk=weekOf(sel),c=wk&&wk.cycle,v=b.dataset.v;if(!c)return;replan(v==='keep'?'Deload setting kept':'Deload every '+v+' cycles',p=>{if(v!=='keep')p.deloadEvery=+v;p.deloadChecks=Object.assign({},p.deloadChecks||{},{[c]:{at:realToday(),choice:v==='keep'?+p.deloadEvery||0:+v}})});return}
  if(a==='platetoggle'){const v=+b.dataset.v,cur=plateSet();const next=cur.includes(v)?cur.filter(x=>x!==v):[...cur,v];if(!next.length)return;mutatePlan(p=>{p.plates=Object.assign({},p.plates||{},{[u()]:next.sort((a,b)=>b-a)})});return}
  if(a==='bookcadence'&&!viewing){replan('Set to the book\u2019s cadence',p=>{p.testEvery=2;p.deloadEvery=0});return}
  if(a==='deloadevery'&&!viewing){const v=+b.dataset.v;if((+plan.deloadEvery||0)===v)return;replan(v?'Deload every '+v+' cycles':'Deloads off',p=>{p.deloadEvery=v});return}
  if(viewing&&!['go','open','view','more','updcheck','updnow','rvsel','histsec','histgo','coachjump'].includes(a)){readOnly();return}
  if(a==='histsec'){histSec=b.dataset.v||'all';render();return}
  if(a==='histgo'){histSec=b.dataset.sec||'all';view='history';try{localStorage.setItem('ob.view',view)}catch(err){}render();window.scrollTo(0,0);return}
  if(a==='coachjump'){const el=document.getElementById('coach-q');if(el){if(el.scrollIntoView)el.scrollIntoView({block:'center'});el.focus()}return}
  if(a==='omsset'){omsSet(b.dataset.v==='1');return}
  if(a==='omslater'){omsArm=false;mutatePlan(p=>{p.oms.snooze=mondayOf(realToday())});return}
  if(a==='omsstart'){if(!omsArm){omsArm=true;render();setTimeout(()=>{if(omsArm){omsArm=false;render()}},4000);return} omsStart();return}
  if(a==='prognew'){newProg={name:'Block '+((plan.programSeq||1)+1),start:addDays(mondayOf(realToday()),7),mode:'carry'};render();return}
  if(a==='progcancel'){newProg=null;render();return}
  if(a==='progstart'){if(!newProg.arm){newProg.arm=true;newProg.err=null;render();setTimeout(()=>{if(newProg&&newProg.arm){newProg.arm=false;render()}},4000);return} startProgram();return}
  if(a==='go'){sel=b.dataset.date;openWarm.clear();openPx.clear();render();return}
  if(a==='open'){sel=b.dataset.date;view='today';render();window.scrollTo(0,0);return}
  if(a==='bwrange'){LS.set('ob.bwRange',b.dataset.v);render();return}
  if(a==='view'){view=b.dataset.view;render();window.scrollTo(0,0);return}
  if(a==='ci'){const f=b.dataset.f,raw=b.dataset.v,v=/^\d+(\.\d+)?$/.test(raw)?+raw:raw;setLog(sel,'checkin.'+f,ci(sel)[f]==v?null:v);render();return}
  if(a==='wu'||a==='wurm'||a==='wuadd'){
    const k=b.dataset.lift,i=+b.dataset.i,W=wuList(k).map(x=>x?Object.assign({},x):{});
    if(a==='wuadd') W.push({});
    else if(a==='wurm') W.splice(i,1);
    else {
      const x=W[i]||(W[i]={}); x.done=!x.done;
      // logging a set as suggested stores the suggested numbers, so history shows real weights
      if(x.done){const ins=b.parentNode.querySelectorAll('input');if(x.w==null||x.w==='')x.w=ins[0].placeholder!==u()&&ins[0].placeholder!==''?+ins[0].placeholder:null;if(x.r==null||x.r==='')x.r=ins[1].placeholder!=='reps'?+ins[1].placeholder:null}
    }
    for(let j=0;j<W.length;j++) if(!W[j]) W[j]={};
    openWarm.add(k); setLog(sel,'lifts.'+k+'.warmup',W); render(); return}
  if(a==='eff'){ setEffort(sel,b.dataset.lift,+b.dataset.i,b.dataset.v); render(); return }
  if(a==='set'){const k=b.dataset.lift,i=+b.dataset.i;const L=lg(sel);const arr=((L.lifts||{})[k]||{}).sets?[...L.lifts[k].sets]:[];
    offerUndo((arr[i]?'Set unticked':'Set ticked')+' · '+liftName(k),snapLog(sel));
    arr[i]=!arr[i];for(let j=0;j<arr.length;j++)if(arr[j]==null)arr[j]=false;setLog(sel,'lifts.'+k+'.sets',arr);
    if(arr[i]){popKey=k+':'+i;setTimeout(()=>{popKey=null},400)}
    if(arr[i]&&sel===todayStr()){unlockAudio();const nx=nextAfterSet(k,arr);if(nx!==undefined)startRest(k,nx);else stopRest()}
    render();return}
  if(a==='addset'||a==='rmset'){
    const k=b.dataset.lift, snap=snapLog(sel);
    if(addSet(k,a==='addset'?1:-1)){ offerUndo((a==='addset'?'Set added · ':'Set removed · ')+liftName(k),snap); render() }
    return}
  if(a==='reload'){ location.reload(); return }
  if(a==='noteseen'){ setLog(sel,'noteSeen',true); render(); return }
  if(a==='aim'){ pickAim(sel,b.dataset.id); render(); return }
  if(a==='aimrate'){ rateAim(sel,b.dataset.id,b.dataset.v); render(); return }
  if(a==='errclear'){ crashClear(); return }
  if(a==='syncclear'){ clearConflicts(); return }
  if(a==='adminrefresh'){ admin.msg=null; adminLoad(true); adminLoadLog(true); return }
  if(a==='adminlog'){ adminLoadLog(true); return }
  if(a==='adminclear'){ admin.confirm=b.dataset.user; admin.rsFor=null; admin.typed=''; admin.err=null; admin.msg=null; render(); return }
  if(a==='adminclearoff'){ admin.confirm=null; admin.typed=''; render(); return }
  if(a==='adminwipe'){ adminWipe(b.dataset.user); return }
  if(a==='adminbk'){ if(admin.bkFor===b.dataset.user){admin.bkFor=null;admin.bk=null;render()} else adminBackups(b.dataset.user); return }
  if(a==='adminrs'){ admin.rsFor=b.dataset.user+'|'+b.dataset.name; admin.confirm=null; admin.typed=''; admin.err=null; admin.msg=null; render(); return }
  if(a==='adminrsoff'){ admin.rsFor=null; admin.typed=''; render(); return }
  if(a==='adminrsgo'){ adminRestore(b.dataset.user,b.dataset.name); return }
  if(a==='cathide'){ catSave({id:b.dataset.id,slot:b.dataset.slot,name:b.dataset.name,gear:b.dataset.gear,hidden:b.dataset.on==='1'}); return }
  if(a==='catrm'){ catRemove(b.dataset.id); return }
  if(a==='catadd'){
    const name=(catNew.name||'').trim(); if(!name) return;
    catSave({slot:catNew.slot,name,gear:(catNew.gear||'').trim()});
    catNew={name:'',slot:catNew.slot,gear:''};
    return }
  if(a==='accadd'||a==='accrm'){
    const sl=b.dataset.slot, cur=accSets(sel,sl).slice();
    // A new set starts as a copy of the one before it, which is what you were going to
    // type into it anyway.
    if(a==='accadd'){ cur.push({}); accCarryInto(cur,cur.length-2) } else cur.splice(+b.dataset.i,1);
    setLog(sel,'acc.sets.'+sl,cur);
    // Logging a set is itself the record that it happened; drop the manual tick.
    if(cur.length) setLog(sel,'acc.done.'+sl,null);
    render();return}
  if(a==='accset'){ accTick(sel,b.dataset.slot,+b.dataset.i); render(); return }
  if(a==='accrestset'){
    const sl=b.dataset.slot, v=+b.dataset.v;
    if(accRestSecs(sl)===v) return;
    mutatePlan(p=>{p.accRestBy=Object.assign({},p.accRestBy,{[sl]:v})});
    return}
  if(a==='accswitchset'){
    const sl=b.dataset.slot, v=+b.dataset.v;
    if(accSwitchSecs(sl)===v) return;
    mutatePlan(p=>{p.accSwitchBy=Object.assign({},p.accSwitchBy,{[sl]:v})});
    return}
  if(a==='acclater'){ accLater=b.dataset.v==='1'; render(); return }
  if(a==='accslotrm'){
    const d=b.dataset.day, cur=accSlots(d).filter(x=>x!==b.dataset.slot);
    mutatePlan(p=>{p.accSlots=Object.assign({},p.accSlots||{},{[d]:cur})});
    return}
  if(a==='accmineAdd'){
    const name=(accNew.name||'').trim(); if(!name) return;
    const id='mine-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30)+'-'+Math.random().toString(36).slice(2,6);
    mutatePlan(p=>{p.accCustom=[...(Array.isArray(p.accCustom)?p.accCustom:[]),{id,slot:accNew.slot,name,gear:(accNew.gear||'').trim()}]});
    accNew={name:'',slot:accNew.slot,gear:''}; render();
    return}
  if(a==='accmineRm'){
    const id=b.dataset.id;
    mutatePlan(p=>{p.accCustom=(Array.isArray(p.accCustom)?p.accCustom:[]).filter(x=>x&&x.id!==id)});
    return}
  if(a==='warmroutine'){
    // Ticks are an index into the routine's own list, so they do not survive a swap.
    if(b.dataset.v!==warmKey()) setLog(sel,'warmup',null);
    mutatePlan(p=>{p.warmRoutine=b.dataset.v});
    return}
  if(a==='suppadd'){
    const name=(suppNew.name||'').trim(); if(!name) return;
    const id='mine-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30)+'-'+Math.random().toString(36).slice(2,6);
    const when=suppNew.when==='pre'?'pre':'daily';
    // Added means taken: nobody types a supplement in to leave it unticked.
    mutatePlan(p=>{p.suppCustom=[...(Array.isArray(p.suppCustom)?p.suppCustom:[]),{id,name,when}];p.supps=Object.assign({},p.supps||{},{[id]:true})});
    suppNew={name:'',when}; render();
    return}
  if(a==='supprm'){
    const id=b.dataset.id;
    // The days you already logged it on keep it; this only stops it being offered.
    mutatePlan(p=>{p.suppCustom=(Array.isArray(p.suppCustom)?p.suppCustom:[]).filter(x=>x&&x.id!==id);if(p.supps)delete p.supps[id]});
    return}
  if(a==='accskip'){ setLog(sel,'acc.skip',accSkipped(sel)?null:true); render(); return }
  if(a==='accdone'){
    const sl=b.dataset.slot;
    setLog(sel,'acc.done.'+sl,accDone(sel,sl)?null:true);
    render();return}
  if(a==='errcopy'){ copyOut(b,crashReport(),'Copy all details'); return }
  if(a==='calon'||a==='caloff'||a==='calrotate'){ calSet(a==='calon'?'on':a==='caloff'?'off':'rotate'); return }
  if(a==='calcopy'){
    const el=document.getElementById('cal-url'); if(!el) return;
    el.select(); copyOut(b,el.value,'Copy address'); return}
  if(a==='rvsel'){reviewSel[b.dataset.lift]=b.dataset.v;render();return}
  if(a==='rvapply'||a==='rvdismiss'){
    const c=+b.dataset.c;
    if(a==='rvapply'){
      const {stats,readiness:rdAvg}=cycleStats(c), mx=maxFor(c), chosen={};
      offerUndo('Cycle review applied',snapPlan());
      for(const k of activeLifts()){ if(!mx[k]) continue; const ch=reviewSel[k]||((((plan.cycleMaxes||{})[c+1]||{})[k]!=null)?'keep':recommend(stats[k],rdAvg)[0]); if(ch!=='keep') chosen[k]=reviewOptions(k,mx[k].v)[ch]; }
      mutatePlan(p=>{p.cycleMaxes[c+1]=Object.assign({},p.cycleMaxes[c+1]||{},chosen);p.reviews=Object.assign({},p.reviews||{},{[c]:{at:todayStr(),set:chosen}})});
    } else mutatePlan(p=>{p.reviews=Object.assign({},p.reviews||{},{[c]:{at:todayStr(),dismissed:true}})});
    reviewSel={}; return}
  if(a==='updcheck'){checkUpdate(true);return}
  if(a==='updnow'){applyUpdate();return}
  if(a==='alerton'){enableAlerts();return}
  if(a==='alertoff'){disableAlerts();return}
  if(a==='alertonly'){onlyThisDevice();return}
  if(a==='alerttest'){testAlert();return}
  if(a==='pushcheck'){checkAlerts();return}
  if(a==='pushcopy'){ copyOut(b,pushReport(),'Copy for a bug report'); return }
  if(a==='pushsend'){ sendReport('alerts',pushReport()+'\n\n--- timer log ---\n'+tlogText()); return }
  if(a==='pushdiag'){ pushDiag(); return }
  if(a==='beepsend'){ sendReport('beep',beepReport()+'\n\n--- timer log ---\n'+tlogText()); return }
  if(a==='copydismiss'){ copyFallback=null; render(); return }
  if(a==='voicetest'){unlockAudio();setTimeout(()=>say('Rest over. Next: squat, set two.'),120);return}
  if(a==='soundmode'){setSoundMode(b.dataset.v);return}
  if(a==='bandadd'){ if(bandAdd(bandNew.n,bandNew.w)){bandNew={n:'',w:''};render()} return }
  if(a==='bandrm'){ bandRemove(b.dataset.n); return }
  if(a==='bandseed'){ bandSeed(b.dataset.v); return }
  // No speech priming here: the tone is the whole point of the button, and an
  // utterance a few milliseconds before it parks the channel it has to play on.
  if(a==='beeptest'){unlockAudio({voice:false});beepTest();return}
  if(a==='tlogcopy'){ copyOut(b,tlogReport(),'Copy the timer log'); return }
  if(a==='logsend'){ sendReport('timerlog',tlogReport()+'\n\n--- sound ---\n'+JSON.stringify(audioState())); return }
  if(a==='beepcopy'){ copyOut(b,beepReport(),'Copy for a bug report'); return }
  if(a==='restore'){const nm=b.dataset.name;if(restoreState.arm!==nm){restoreState.arm=nm;restoreState.msg=null;render();setTimeout(()=>{if(restoreState.arm===nm){restoreState.arm=null;render()}},4000);return}doRestore('/backups/'+encodeURIComponent(nm)+'/restore');return}
  if(a==='restorefile'){if(restoreState.file) doRestore('/restore',restoreState.file.data);return}
  if(a==='restorecancel'){restoreState.file=null;render();return}
  if(a==='backupnow'){backups.busy=true;render();api('POST','/backups').then(()=>{backups.busy=false;backups.list=null;loadBackups()}).catch(()=>{backups.busy=false;backups.err='Backup failed. Check your connection and try again.';render()});return}
  if(a==='lsstart'){lsStart();return}
  if(a==='wzset'){wzSet(b.dataset.k,b.dataset.v);render();return}
  if(a==='wzplyoday'){
    const v=+b.dataset.v; if(!(v>=0&&v<=6)||!wz) return;
    const next=plyoPick(wz.plyoPer===2?[wz.plyoDow,wz.plyoDow2]:[wz.plyoDow],wz.plyoPer,v);
    wz.plyoDow=next[0]; if(wz.plyoPer===2&&next[1]!=null) wz.plyoDow2=next[1];
    render(); return}
  if(a==='wzl3'){const k=b.dataset.v;wz.l3[k]=!wz.l3[k];if(!L3K.some(x=>wz.l3[x]))wz.l3.pull=true;render();return}
  if(a==='wznext'){wz.step=Math.min(WZ_STEPS.length-1,wz.step+1);render();window.scrollTo(0,0);return}
  if(a==='wzback'){wz.step=Math.max(0,wz.step-1);render();return}
  if(a==='wzdone'){wzFinish();return}
  if(a==='wzcancel'){wz=null;render();return}
  if(a==='wzskip'){mutatePlan(p=>{p.onboarded=true;if(!st0Saved())p.startMonday=nextMonday()});wz=null;render();return}
  if(a==='wzrerun'){wz=wzNew(true);render();window.scrollTo(0,0);return}
  // Black's recommendation and your cluster. See 04c-hic-rec.js.
  if(a==='hicnow'){hicStartNow();return}
  if(a==='hicsug'){clSug=true;render();return}
  if(a==='chz'){chzSet(b.dataset.k,b.dataset.v);render();return}
  if(a==='chzfill'){chzFill();return}
  if(a==='chzswap'){chzSwapAsk();return}
  if(a==='chzswaptake'){chzSwapTake(+b.dataset.i,b.dataset.on==='1');render();return}
  if(a==='clswap'){clSwapAsk();return}
  if(a==='clswaptake'){clSwapTake(+b.dataset.i,b.dataset.on==='1');render();return}
  if(a==='wkfeel'){const m=mondayOf(todayStr());setLog(m,'wkfeel',(logs[m]||{}).wkfeel===b.dataset.v?'':b.dataset.v);render();return}
  if(a==='condok'){condAccept(b.dataset.id);render();return}
  if(a==='condlater'){condLater(b.dataset.id);render();return}
  if(a==='chzschedule'){chzSchedule();if(newProg&&view==='choose')view='setup';render();if(newProg){const f=document.getElementById('np-name');if(f&&f.scrollIntoView)f.scrollIntoView({block:'center'})}return}
  if(a==='chzdoneok'){chzDone=null;render();return}
  if(a==='chzsee'){const s=chzDone&&chzDone.start;chzDone=null;planMode='cal';try{localStorage.setItem('ob.planmode',planMode)}catch(e){}if(s)calMonth=s.slice(0,7);goView('plan');return}
  if(a==='chzreset'){chzReset();render();return}
  if(a==='chzmanual'){if(chz)chz.manual=true;render();return}
  if(a==='chzyear'){chzYear();render();return}
  if(a==='chzwz'){chzOpen('wz');render();return}
  if(a==='chzclose'){chz=null;render();return}
  if(a==='chznext'){chzOpen('next');goView('choose');return}
  if(a==='chznow'){chzOpen(progWeeksLeft()>1?'warn':'now');goView('choose');return}
  if(a==='chzgoal'){chzSetTile(b.dataset.v);render();return}
  if(a==='chzstep'){if(chz){chz.step=Math.max(0,Math.min(3,+b.dataset.v))}render();window.scrollTo(0,0);return}
  if(a==='chzsay'){if(chz)chz.say=true;render();return}
  if(a==='chzctx'){if(chz){chz.ctx=b.dataset.v;chz.full=chz.ctx!=='next'}render();return}
  if(a==='chzfull'){if(chz)chz.full=true;render();return}
  if(a==='chzreason'){if(chz&&CHZ_WHY[b.dataset.v])chz.reason=b.dataset.v;render();return}
  if(a==='chzuse'){chzUse(+b.dataset.i);if(newProg&&view==='choose')view='setup';render();return}
  if(a==='chzlinebook'){chzLineUp(chzBookNext());render();return}
  if(a==='chzswitchwhy'){if(chz&&chz.reason)chzSwitch(CHZ_WHY[chz.reason].pick());if(newProg&&view==='choose')view='setup';render();return}
  if(a==='nextstart'){nextStart();render();return}
  if(a==='nextlater'){nextLater();render();return}
  if(a==='nextsnooze'){mutatePlan(p=>{p.nextSnooze=mondayOf(realToday())});return}
  if(a==='nextseen'){nextBegun=null;render();return}
  if(a==='nextchoose'||a==='nextchange'){chzOpen('next');goView('choose');return}
  if(a==='runfrom'){mutatePlan(p=>{p.runFrom=+b.dataset.v});return}
  if(a==='yrsel'){const i=+b.dataset.i;yrSel=yrSel===i?-1:i;yrAdd=null;render();return}
  if(a==='yrmv'){yrMove(+b.dataset.i,+b.dataset.v);return}
  if(a==='yrcyc'){yrCycles(+b.dataset.i,+b.dataset.v);return}
  if(a==='yrrm'){yrRemove(+b.dataset.i);return}
  if(a==='yroff'){yrOffBefore(+b.dataset.i);return}
  if(a==='yradd'){yrAdd=+b.dataset.i;yrSel=-1;yg=null;render();return}
  if(a==='yraddbook'){const i=+b.dataset.i;yrInsert(i,pickOf(yrBookAfter(i)));return}
  if(a==='yraddoff'){yrInsert(+b.dataset.i,{off:true});return}
  if(a==='yraddchz'){chzOpen('add').at=+b.dataset.i;yrAdd=null;goView('choose');return}
  if(a==='yrgoal'){ygOpen();yrAdd=null;yrSel=-1;render();return}
  if(a==='ygset'){if(yg&&YR_GOALS[b.dataset.v])yg.goal=b.dataset.v;render();return}
  if(a==='yruse'){ygUse();render();return}
  if(a==='ygfrom'){if(yg)yg.from=b.dataset.v==='cycle'?'cycle':'handover';render();return}
  if(a==='yrfrom'){yrStartAt(b.dataset.v);render();return}
  if(a==='yrclose'){yrAdd=null;yg=null;render();return}
  if(a==='chzstart'){if(chz)chz.start=b.dataset.v;render();return}
  if(a==='hicsugno'){clSug=false;render();return}
  if(a==='hicsuguse'){clSug=false;useClusterSuggestion(recommendCluster({kit:kitHave()}));return}
  if(a==='kit'){kitToggle(b.dataset.k);return}
  if(a==='hicpick'){setLog(sel,'hic.format',b.dataset.f);render();return}
  if(a==='hicver'){setLog(sel,'hic.ver',(lg(sel).hic||{}).ver===b.dataset.v?'':b.dataset.v);render();return}
  if(a==='hicadd'){const f=b.dataset.f;if(!HIC[f])return;mutatePlan(p=>{const c=hicCluster().filter(x=>x.f!==f);c.push({f,since:todayStr()});p.hicCluster=c});return}
  if(a==='hicdrop'){const c=hicCluster();if(c.length<2)return;mutatePlan(p=>{p.hicCluster=c.filter(x=>x.f!==b.dataset.f)});return}
  if(a==='hicswap'){const f=b.dataset.f;if(!HIC[f])return;mutatePlan(p=>{p.hicCluster=hicCluster().map(x=>x.f===b.dataset.from?{f,since:todayStr()}:x)});return}
  if(a==='ivopt'){if(ivOpts(sel,effFmt(sel))[b.dataset.k]===+b.dataset.v)return;setLog(sel,'hic.iv.'+b.dataset.k,+b.dataset.v);render();return}
  if(a==='ivfree'){for(const [k,v] of [['work',b.dataset.w],['rest',b.dataset.r],['mins',b.dataset.m]]) setLog(sel,'hic.iv.'+k,+v);render();return}
  if(a==='ivstart'){ivStart(b.dataset.f);render();return}
  if(a==='mod'){if(modOf(sel)===b.dataset.v)return;setLog(sel,'hic.mod',b.dataset.v);render();return}
  // choices that are already selected save nothing (no empty log entries)
  if(a==='mlib'){const k=b.dataset.k;openPx.has(k)?openPx.delete(k):openPx.add(k);render();return}
  // 0 clears the adjustment; anything else steps it, which is how the book's +500
  // compounds if the scale still will not move a month later.
  if(a==='macrobump'){const d=+b.dataset.v;mutatePlan(p=>{p.macroBump=d===0?0:(+p.macroBump||0)+d});render();return}
  if(a==='coachask'){coachAsk();return}
  if(a==='macrowin'){setMacroWin(b.dataset.v);render();return}
  if(a==='macrowhy'){setMacroWhy(!macroWhy);render();return}
  if(a==='restwarn'){setPlan('restWarn',+b.dataset.v);render();return}
  if(a==='coachapply'){coachApply(b.dataset.src,+b.dataset.i);return}
  if(a==='coachlog'){coachLogLoad();return}
  if(a==='coachlogx'){coach.logOpen=false;render();return}
  if(a==='debriefseen'){debriefSeen();return}
  if(a==='reviewundo'){reviewUndo();return}
  if(a==='dailyhide'){dailyHide();return}
  if(a==='minplan'){setLog(sel,'hic.min',+b.dataset.v);render();return}
  if(a==='boutplan'){setLog(sel,'hic.rounds',+b.dataset.v);render();return}
  if(a==='varadd'){
    const k=b.dataset.k, nm=(document.getElementById('cv-name-'+k)||{}).value, pct=+(document.getElementById('cv-pct-'+k)||{}).value;
    const name=(nm||'').trim();
    cvErr[k]=!name?'Give it a name.':!(pct>=25&&pct<=150)?'The percentage should be between 25 and 150.':
      Object.values(varsOf(k)).some(x=>x.name.toLowerCase()===name.toLowerCase())?'There is already a variant with that name.':'';
    if(!cvErr[k]){
      const id='c'+Date.now().toString(36);
      mutatePlan(p=>{p.customVar=Object.assign({},p.customVar||{});p.customVar[k]=[...(p.customVar[k]||[]),{id,name,short:name.length>12?name.slice(0,11)+'\u2026':name,r:pct/100}]});
      const el=document.getElementById('cv-name-'+k); if(el) el.value='';
      const el2=document.getElementById('cv-pct-'+k); if(el2) el2.value='';
    }
    render(); return;
  }
  if(a==='vardel'){
    const k=b.dataset.k, i=+b.dataset.i, gone=(((plan.customVar||{})[k])||[])[i];
    if(!gone) return;
    offerUndo('Removed '+gone.name,snapPlan());
    mutatePlan(p=>{
      p.customVar=Object.assign({},p.customVar||{});
      p.customVar[k]=(p.customVar[k]||[]).filter((_,j)=>j!==i);
      if((p.liftVar||{})[k]===gone.id) p.liftVar=Object.assign({},p.liftVar,{[k]:null});
      for(const c of Object.keys(p.cycleVar||{})) if((p.cycleVar[c]||{})[k]===gone.id) p.cycleVar[c]=Object.assign({},p.cycleVar[c],{[k]:null});
    });
    return;
  }
  if(a==='cpswap'){cpSwapTap(b.dataset.k,b.dataset.s,sel);openWarm.clear();render();return}
  if(a==='varswap'){const k=b.dataset.k,v=b.dataset.v;if(v===varOf(k,sel))return;const cur=(lg(sel).var)||{};setLog(sel,'var',Object.assign({},cur,{[k]:v===varDefault(k)?null:v}));openWarm.clear();render();return}
  if(a==='l3swap'){const v=b.dataset.v;if(v===l3For(sel))return;setLog(sel,'l3',v===l3Auto(sel)?null:v);openWarm.clear();render();return}
  if(a==='planmode'){planMode=b.dataset.v;try{localStorage.setItem('ob.planmode',planMode)}catch(e){}render();window.scrollTo(0,0);return}
  if(a==='calcancel'){calCancel();return}
  if(a==='calpick'){ calTarget(b.dataset.date); return }
  // Which of the three a drop meant. Chosen after the drop rather than before, so the
  // reasons the other two are unavailable are visible at the moment of deciding.
  if(a==='calm'){const v=+b.dataset.v;if(!v)calMonth=realToday().slice(0,7);else{const y=+calMonth.slice(0,4),m=+calMonth.slice(5,7)+v;calMonth=S(Date.UTC(y,m-1,1)).slice(0,7)}render();return}
  if(a==='move'){moveOpen=!moveOpen;render();return}
  if(a==='movex'){moveOpen=false;render();return}
  if(a==='moveall'){moveAll=b.dataset.v==='1';render();return}
  if(a==='movestd'||a==='movestdclear'){
    offerUndo(a==='movestd'?'Moved for every week':'Every week put back',snapPlan());
    const fp=futurePlan(), next=!!(fp&&sel>=fp.startMonday), k=b.dataset.k, d=+b.dataset.d, home=b.dataset.home==='1';
    if(a==='movestd'){ if(next) setStandingNext(k,d,home); else setStanding(b.dataset.from,k,d,home) }
    else { if(next) setStandingNext(0,'all'); else clearStanding(b.dataset.from) }
    // Follow the session to its new day, so the sheet stays on it.
    if(a==='movestd') sel=addDays(mondayOf(sel),d);
    openWarm.clear(); openPx.clear(); render(); return;
  }
  if(a==='moveto'){
    offerUndo('Session moved',snapPlan());
    moveSession(b.dataset.mon,+b.dataset.sl,b.dataset.to);
    moveOpen=false; openWarm.clear(); openPx.clear(); render(); return;
  }
  if(a==='moveback'){
    offerUndo('Session put back',snapPlan());
    moveSession(b.dataset.mon,+b.dataset.sl,addDays(b.dataset.mon,+b.dataset.sl));
    moveOpen=false; render(); return;
  }
  if(a==='ordreset'){const mon=mondayOf(sel);offerUndo('Week put back',snapPlan());resetWeekPlacement(mon);moveOpen=false;render();return}
  if(a==='guide'){gdStart(b.dataset.k);return}
  if(a==='theme'){LS.set('ob.theme',b.dataset.v);applyTheme();render();return}
  if(a==='palette'){LS.set('ob.palette',b.dataset.v);applyTheme();render();return}
  if(a==='gym'){LS.set('ob.gym',!gymOn());applyTheme();render();return}
  if(a==='weekseen'){mutatePlan(p=>{p.weekSeen=mondayOf(todayStr())});return}
  if(a==='hold'){startHold(b.dataset.n,+b.dataset.s,+b.dataset.sides||1,1);render();return}
  if(a==='wshort'){const v=b.dataset.v==='1';if(!!lg(sel).warmShort===v)return;setLog(sel,'warmShort',v);render();return}
  if(a==='wclear'){offerUndo('Warm-up cleared',snapLog(sel));setLog(sel,'warmup',[]);render();return}
  if(a==='mclear'){offerUndo('Mobility cleared',snapLog(sel));setLog(sel,'mobility',[]);render();return}
  if(a==='pwu'){const i=+b.dataset.i,arr=[...((lg(sel).plyo||{}).warm||[])];arr[i]=!arr[i];for(let j=0;j<arr.length;j++)if(arr[j]==null)arr[j]=false;setLog(sel,'plyo.warm',arr);render();return}
  if(a==='plyoupper'){mutatePlan(p=>{p.plyoUpper=!p.plyoUpper});return}
  if(a==='plyoday'){setPlyoDay(mondayOf(sel),b.dataset.d);return}
  if(a==='addon'){ addonAdd(sel,b.dataset.kind); render(); return }
  if(a==='fintimer'){ gtStart('down',+b.dataset.v); return }
  if(a==='addondel'){ offerUndo('Session removed',snapLog(sel)); addonDel(sel,+b.dataset.i); render(); return }
  if(a==='addonsetadd'){ addonSetAdd(sel,+b.dataset.i); render(); return }
  if(a==='addonsetdel'){ addonSetDel(sel,+b.dataset.i,+b.dataset.j); render(); return }
  if(a==='plyodow'){
    const v=+b.dataset.v; if(!(v>=0&&v<=6)) return;
    const per=plyoPerWeek(), next=plyoPick(per===2?[plyoDowDefault(),plyoDow2()]:[plyoDowDefault()],per,v);
    mutatePlan(p=>{p.plyoDow=next[0]; if(per===2) p.plyoDow2=next[1]!=null?next[1]:next[0]});
    return}
  if(a==='plyoper'){const v=+b.dataset.v===2?2:1; mutatePlan(p=>{p.plyoPerWeek=v}); return}
  if(a==='plyoon'){mutatePlan(p=>{p.plyoOn=true}); return}
  if(a==='half'){setHalf(b.dataset.k,b.dataset.v);return}
  if(a==='upset'){
    const i=+b.dataset.i,j=+b.dataset.j, L=(lg(sel).plyo||{}).up||{}, arr=[...((L[i])||[])];
    arr[j]=!arr[j]; for(let x=0;x<arr.length;x++) if(arr[x]==null) arr[x]=false;
    offerUndo('Throw set '+(arr[j]?'ticked':'unticked'),snapLog(sel));
    setLog(sel,'plyo.up.'+i,arr);
    if(arr[j]&&sel===todayStr()){const wk=weekOf(sel),e=plyoUpperEx(plyoUpperPhase(wk))[i];unlockAudio();startRest(null,null,e.rest,'Rest · '+e.label)}
    render();return}
  if(a==='pset'){
    const i=+b.dataset.i,j=+b.dataset.j, wk=weekOf(sel), dp=dayPlan(sel), ph=plyoPhase(wk), L=lg(sel).plyo||{}, cut=!!(dp.plyoCut||L.cut);
    const arr=[...(((L.sets||[])[i])||[])]; arr[j]=!arr[j]; for(let x=0;x<arr.length;x++) if(arr[x]==null) arr[x]=false;
    setLog(sel,'plyo.sets.'+i,arr);
    if(arr[j]&&sel===todayStr()){
      unlockAudio(); const e=ph.ex[i]; let next=null;
      const firstOpen=a=>{for(let x=0;x<plyoSets(ph.ex[a],cut);x++) if(!(((lg(sel).plyo||{}).sets||[])[a]||[])[x]) return x; return -1};
      const fo=firstOpen(i); if(fo>=0) next=e.label+' · set '+(fo+1);
      else for(let a2=i+1;a2<ph.ex.length;a2++){const f2=firstOpen(a2);if(f2>=0){next=ph.ex[a2].label+' · set '+(f2+1);break}}
      if(next) startRest(null,next,e.rest,'Rest · '+e.label);
      else startRest(null,'HIC: '+HIC[effFmt(sel)].name,600,'Rest before HIC');
    }
    render();return}
  if(a==='warmrest'){const k=b.dataset.lift,v=+b.dataset.v;if(warmRestSecs(k)===v)return;mutatePlan(p=>{p.warmRest=Object.assign({},p.warmRest,{[k]:v})});
    if(rest&&rest.ramp&&rest.k===k&&!rest.done){const el=Date.now()-(rest.end-rest.dur*1000);rest.dur=v;rest.end=Date.now()-el+rest.dur*1000;LS.set('ob.rest',rest);tickRest();alarmSync()}
    return}
  if(a==='sfeel'){const v=b.dataset.v;setLog(sel,'feel',lg(sel).feel===v?null:v);render();return}
  if(a==='spain'){const v=b.dataset.v,same=lg(sel).pain===v;setLog(sel,'pain',same?null:v);if(!same&&v==='none')setLog(sel,'painAt',[]);render();return}
  if(a==='spainat'){const k=b.dataset.v,cur=painAt(lg(sel));setLog(sel,'painAt',cur.includes(k)?cur.filter(x=>x!==k):[...cur,k]);render();return}
  if(a==='bbadd'){
    const mon=b.dataset.monday, ver=b.dataset.ver==='strength'?'strength':'standard';
    if(mon<mondayOf(realToday())) return;
    offerUndo('Base Building added · 8 weeks from '+fmtD(mon),snapPlan());
    mutatePlan(p=>{p.inserts=Object.assign({},p.inserts,{[mon]:'bb'});p.bbVer=Object.assign({},p.bbVer,{[mon]:ver})});
    return}
  if(a==='bbremove'){
    // find the block's first week, then drop the insert that starts it
    const list=weeks(), i=list.findIndex(w=>w.monday===b.dataset.monday);
    let s=i; while(s>0&&list[s-1].kind==='bb'&&list[s].w>1) s--;
    const mon=list[s].monday;
    offerUndo('Base Building removed',snapPlan());
    mutatePlan(p=>{const ins=Object.assign({},p.inserts),v=Object.assign({},p.bbVer);delete ins[mon];delete v[mon];p.inserts=ins;p.bbVer=v});
    return}
  if(a==='sedef'){const v=b.dataset.v;mutatePlan(p=>{p.se=Object.assign({},p.se,{cluster:v})});return}
  if(a==='secl'){const v=b.dataset.v;if(seCluster(sel)===v&&!seEdited(sel))return;seEdit=null;setLog(sel,'se.cluster',v);setLog(sel,'se.ex',null);render();return}
  if(a==='serest'){const v=+b.dataset.v;if(seRestSecs()===v)return;mutatePlan(p=>{p.se=Object.assign({},p.se,{rest:v})});return}
  if(a==='seedit'){const i=+b.dataset.i;seEdit=seEdit===i?null:i;render();return}
  if(a==='seput'||a==='serm'||a==='seadd'){
    const i=+b.dataset.i, ex=seDayList(sel).slice(), done=seDone(sel).map(r=>Array.isArray(r)?r.slice():[]);
    if(a==='seput') ex[i]=b.dataset.v;
    else if(a==='serm'){ ex.splice(i,1); done.splice(i,1); seEdit=null; }
    else { ex.push('New exercise'); seEdit=ex.length-1; }
    setLog(sel,'se.ex',ex); setLog(sel,'se.done',done);
    if(a==='seput') seEdit=null;
    render();return}
  if(a==='sereset'){seEdit=null;setLog(sel,'se.ex',null);render();return}
  if(a==='setick'){
    const i=+b.dataset.i,j=+b.dataset.j,dp=dayPlan(sel),ex=seList(seCluster(sel));
    const done=seDone(sel).map(r=>Array.isArray(r)?r.slice():[]);
    while(done.length<ex.length) done.push([]);
    const row=done[i]; while(row.length<dp.circuits) row.push(false);
    row[j]=!row[j]; setLog(sel,'se.done',done);
    if(row[j]&&sel===todayStr()){
      unlockAudio();
      const last=i===ex.length-1, nextName=last?ex[0]:ex[i+1];
      if(last&&j+1<dp.circuits) startRest(null,'Circuit '+(j+2)+' · '+nextName,120,'Rest · circuit done');
      else if(!last&&seRestSecs()) startRest(null,nextName,seRestSecs(),'Rest · '+ex[i]);
      else if(last) stopRest();
    }
    render();return}
  if(a==='restmin'){const k=b.dataset.lift,m=+b.dataset.v;if(restMins(k)===m)return;mutatePlan(p=>{p.rest=Object.assign({},p.rest,{[k]:m})});
    if(rest&&rest.k===k&&!rest.done){const el=Date.now()-(rest.end-rest.dur*1000);rest.dur=m*60;rest.end=Date.now()-el+rest.dur*1000;LS.set('ob.rest',rest);tickRest();alarmSync()}
    return}
  if(a==='done'){offerUndo(lg(sel).done?'Session reopened':'Session marked done',snapLog(sel));setLog(sel,'done',!lg(sel).done);render();return}
  if(a==='lower'){const k=b.dataset.lift,c=b.dataset.c;const m=maxFor(+c)[k];if(!m)return;offerUndo('Lowered the '+liftName(k)+' max',snapPlan());mutatePlan(p=>{p.cycleMaxes[c]=p.cycleMaxes[c]||{};p.cycleMaxes[c][k]=floorTo(m.v*.95,p.round[k])});return}
  // The Ageless Athlete preset writes real settings rather than layering a hidden mode
  // over them, so every one of them stays visible and individually reversible.
  if(a==='ageless'){replan('Ageless Athlete settings applied',agelessPreset);return}
  if(a==='insert'){replan(({deload:'Deload',test:'Retest',bridge3:'Bridge',travel:'Travel'}[b.dataset.kind]||'Off')+' week added',p=>{p.inserts[b.dataset.monday]=b.dataset.kind});return}
  if(a==='uninsert'){replan('Week removed',p=>{delete p.inserts[b.dataset.monday]});return}
  if(a==='skip'){replan('Week skipped',p=>{p.skips[b.dataset.rule]=true});return}
  if(a==='unskip'){replan('Week restored',p=>{delete p.skips[b.dataset.rule]});return}
  if(a==='more'){planShow+=26;render();return}
  // The coach building a plan, on Choose (21g-coach-plan-ui.js).
  if(a==='cpzopen'){cpzOpen();cpzRecover();render();window.scrollTo(0,0);return}
  if(a==='cpzclose'){cpz=null;render();return}
  if(a==='cpzforget'){cpzForget();render();return}
  if(a==='cpzstep'){cpz.step=b.dataset.v;cpz.err='';render();window.scrollTo(0,0);return}
  if(a==='cpzwk'){cpz.wk=+b.dataset.v;render();return}
  if(a==='cpzans'){const i=+b.dataset.i;cpz.ans[i]=cpz.ans[i]===b.dataset.v?undefined:b.dataset.v;render();return}
  if(a==='cpzway'){cpz.way[b.dataset.id]=b.dataset.v;render();return}
  if(a==='cpzwhen'){cpz.when=b.dataset.v;cpz.err='';render();return}
  if(a==='cpzkeepq'){cpz.keepQ=b.dataset.v==='1';render();return}
  if(a==='exdel'){const d=b.dataset.date;offerUndo('Session removed',snapPlan());mutatePlan(p=>{ if(p.extraDays) delete p.extraDays[d] });return}
  if(a==='cpzkeepcp'){cpz.keepCp=b.dataset.v==='1';render();return}
  if(a==='cpzgoal'){const t=(document.getElementById('cpz-aim')||{}).value||'';if(!t.trim()){cpz.err='Say what you are training for first.';render();return}
    if(t.trim()!==cpz.aim){cpz.aim=t.trim();cpz.talk=[];cpz.draft=null;cpz.q=[]}cpzAsk();return}
  if(a==='cpzanswer'){const said=cpz.q.map((x,i)=>{const own=((document.getElementById('cpz-q'+i)||{}).value||'').trim();if(own)cpz.ans[i]=own;const v=own||cpz.ans[i];return v?x.q+' '+v:''}).filter(Boolean).join('\n');
    if(!said){cpz.err='Answer at least one, or say "you decide".';render();return}cpzAsk(said);return}
  if(a==='cpzfb'){const t=((document.getElementById('cpz-fb')||{}).value||'').trim();if(!t){cpz.err='Say what you would change.';render();return}cpzAsk(t);return}
  if(a==='cpzanyway'){cpzAsk('I would still like a plan written for me rather than that program.');return}
  if(a==='cpzbook'){cpz=null;render();return}
  if(a==='cpzgo'){if(cpzGo()){render();window.scrollTo(0,0)}return}
  // A coach-built day's items (04g-coach-plan.js).
  if(a==='cptick'){const i=+b.dataset.i,cur=!!(((lg(sel).cp||{}).done||{})[i]);setLog(sel,'cp.done.'+i,cur?null:true);render();return}
  if(a==='cpmaxset'){cpSetMax(b.dataset.id,+b.dataset.v,'tested');return}
  if(a==='cpmaxin'){const inp=document.getElementById('cpmax-'+b.dataset.id);if(inp&&cpSetMax(b.dataset.id,+inp.value,'entered'))return;if(inp)inp.focus();return}
  if(a==='testmore'||a==='testmorerm'){
    const k=b.dataset.k, T=(lg(sel).test||{})[k]||{}, M=testMore(T).map(x=>Object.assign({},x));
    if(a==='testmore') M.push({target:testNextW(k,T)}); else M.splice(+b.dataset.i,1);
    setLog(sel,'test.'+k+'.more',M);render();return}
  if(a==='applytest'){const wk=weekOf(b.dataset.monday),res=weekResults(wk,'test'),nc=wk.nextCycle;if(!nc)return;offerUndo('Results applied to Cycle '+nc,snapPlan());mutatePlan(p=>{p.cycleMaxes[nc]=Object.assign({},p.cycleMaxes[nc]||{},res)});return}
  if(a==='savemaxes'){const wk=weekOf(b.dataset.monday),res=weekResults(wk,'test');offerUndo('Maxes saved',snapPlan());mutatePlan(p=>{Object.assign(p.maxes,res)});return}
  if(a==='calc5'){mutatePlan(p=>{for(const k of LK) if(calc5[k]) p.maxes[k]=floorTo(calc5[k]/.87,p.round[k])});calc5={};return}
});

/* ---------------- dragging days in the calendar ----------------
   Pointer events, not the HTML5 drag API, which iOS Safari does not implement -- and
   this is a phone-first app, so the drag API would have shipped a feature that works
   only on the desktop nobody uses it from.

   A drag is only a second way to reach `calTarget`. Tapping still works and is the
   keyboard and screen-reader path; both end at the same three choices, so there is one
   set of rules rather than two. Nothing is written until a choice is made and applied.  */
const calDrag={id:null,from:null,x:0,y:0,on:false,el:null};
function calCell(x,y){
  const el=document.elementFromPoint&&document.elementFromPoint(x,y);
  return el&&el.closest?el.closest('.cal-d'):null;
}
function calDragEnd(){
  if(calDrag.el&&calDrag.el.remove) calDrag.el.remove();
  document.querySelectorAll&&document.querySelectorAll('.cal-d.over').forEach(e=>e.classList.remove('over'));
  const was=calDrag.on;
  calDrag.id=null; calDrag.from=null; calDrag.on=false; calDrag.el=null;
  document.body&&document.body.classList.remove('dragging');
  return was;
}
document.addEventListener('pointerdown',e=>{
  if(viewing||e.button) return;
  const c=e.target.closest&&e.target.closest('.cal-d');
  if(!c||c.disabled||!c.dataset.date||c.dataset.act!=='calpick') return;   // the lined-up program's days are not movable yet
  if(!calMove&&!dayPlans(c.dataset.date).length) return;   // nothing on that day to pick up
  calDrag.id=e.pointerId; calDrag.from=c.dataset.date; calDrag.x=e.clientX; calDrag.y=e.clientY; calDrag.on=false;
});
document.addEventListener('pointermove',e=>{
  if(calDrag.id!==e.pointerId||!calDrag.from) return;
  if(!calDrag.on){
    // A few pixels of slop, so a tap with a shaky thumb is still a tap.
    if(Math.abs(e.clientX-calDrag.x)+Math.abs(e.clientY-calDrag.y)<8) return;
    calDrag.on=true;
    document.body&&document.body.classList.add('dragging');
    const d=document.createElement('div');
    d.className='cal-ghost'; d.textContent=fmtD(calDrag.from,true);
    document.body&&document.body.appendChild(d); calDrag.el=d;
    // Picking the session up front means the drop only has to name the target.
    if(!calMove||calMove.from!==calDrag.from){ calMove=null; calTarget(calDrag.from) }
  }
  e.preventDefault();
  if(calDrag.el&&calDrag.el.style){ calDrag.el.style.left=e.clientX+'px'; calDrag.el.style.top=e.clientY+'px' }
  const over=calCell(e.clientX,e.clientY);
  document.querySelectorAll&&document.querySelectorAll('.cal-d.over').forEach(x=>x.classList.remove('over'));
  if(over&&over.dataset.date!==calDrag.from&&idxOf(over.dataset.date)>=0) over.classList.add('over');
},{passive:false});
document.addEventListener('pointerup',e=>{
  if(calDrag.id!==e.pointerId) return;
  const from=calDrag.from, cell=calDrag.on?calCell(e.clientX,e.clientY):null;
  if(!calDragEnd()) return;                       // never moved: let the click handler have it
  if(cell&&cell.dataset.date&&cell.dataset.date!==from&&cell.dataset.act==='calpick') calTarget(cell.dataset.date);
  else { calMove=null; render() }
});
document.addEventListener('pointercancel',()=>{ if(calDragEnd()){ calMove=null; render() } });


applyTheme();
loadLocal();
render();
if(rest) showRest();
if(gt && Date.now() - (gt.mode === 'down' ? gt.end : gt.start) > GT_STALE_MS){ gt = null; LS.set('ob.gt', null) }
if(gt) gtShow();
// A session left running is dropped after three hours -- or an hour past its own planned
// length, for the few (a challenge ruck) that are longer than that by design.
if(iv&&Date.now()-iv.start>Math.max(3*3600,ivTotal(iv.segs||[])+3600)*1000){iv=null;LS.set('ob.iv',null)}
if(iv) ivShow();
if(ls&&ls.date!==realToday()){ls=null;LS.set('ob.ls',null)}
if(ls) lsShow();
if(guide&&guide.date!==realToday()){guide=null;LS.set('ob.guide',null)}
if(guide) gdShow();
connect();
calLoad();
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
setTimeout(()=>checkUpdate(false),2000);
