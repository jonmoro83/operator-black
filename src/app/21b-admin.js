/* ---------------- administration ----------------
Visible only to addresses in the ADMIN_EMAILS secret. The page asks the server whether
you are one — it never decides for itself — and the server checks every admin route
again regardless, so hiding the link is a convenience and not the control.

What it shows is deliberately narrow. Counts, dates and whether the last backup verified
are enough to run the thing. Reading somebody's training log is not administration, so
there is no screen for it: the export hands their data back whole, which is what you
would want it for. */

let admin = { list: null, loading: false, err: null, busy: null, confirm: null, typed: '', log: null };

async function adminLoad(force) {
  if (admin.loading || (admin.list && !force)) return;
  admin.loading = true; admin.err = null;
  try { const r = await api('GET', '/admin/users'); admin.list = r.users; admin.me = r.me; }
  catch (e) { admin.err = e && e.status === 404 ? 'This account is not an administrator.' : 'Could not load the list.'; }
  admin.loading = false; if (view === 'admin') render();
}
async function adminLoadLog(force) {
  if (admin.logLoading || (admin.log && !force)) return;
  admin.logLoading = true;
  try { const r = await api('GET', '/admin/log'); admin.log = r.log || []; admin.logErr = r.error || null; }
  catch (e) { admin.log = []; admin.logErr = 'Could not load the record.'; }
  admin.logLoading = false; if (view === 'admin') render();
}

const ADMIN_ACTIONS = {
  export: 'Exported',
  delete: 'Removed',
  restore: 'Restored',
  'catalog-add': 'Added / restored exercise',
  'catalog-hide': 'Retired exercise',
  'catalog-remove': 'Removed exercise',
};

// A removal or restore stores what it touched as JSON; show it as something readable.
function adminDetail(raw) {
  try {
    const d = JSON.parse(raw);
    if (d && typeof d === 'object') {
      if (d.from != null) {
        const bits = ['from ' + d.from];
        if (d.logs != null) bits.push(d.logs + ' logged day' + (d.logs === 1 ? '' : 's'));
        if (d.programs) bits.push(d.programs + ' program' + (d.programs === 1 ? '' : 's'));
        if (d.safety) bits.push('safety ' + d.safety);
        return bits.join(', ');
      }
      const bits = [];
      if (d.docs != null) bits.push(d.docs + ' document' + (d.docs === 1 ? '' : 's'));
      if (d.backups != null) bits.push(d.backups + ' backup' + (d.backups === 1 ? '' : 's'));
      if (d.calendar) bits.push('calendar feed');
      if (d.coach) bits.push('coach history');
      if (d.reports) bits.push('reports');
      if (d.alerts) bits.push('alerts');
      return bits.join(', ');
    }
  } catch {}
  return String(raw).slice(0, 80);
}
async function adminBackups(who) {
  admin.bkFor = who; admin.bk = null; admin.bkErr = null; render();
  try { const r = await api('GET', '/admin/users/' + encodeURIComponent(who) + '/backups'); admin.bk = r.backups || []; }
  catch (e) { admin.bk = []; admin.bkErr = 'Could not load their backups.'; }
  render();
}
async function adminRestore(who, name) {
  admin.busy = who; render();
  try {
    const r = await api('POST', '/admin/users/' + encodeURIComponent(who) + '/restore', { name, confirm: who });
    admin.msg = `Restored ${who} from ${name}: ${r.restored.logs} logged day${r.restored.logs === 1 ? '' : 's'}. Their previous data was saved as ${r.safetyBackup}.`;
    admin.rsFor = null; admin.typed = ''; admin.bkFor = null; admin.bk = null;
    admin.list = null; admin.log = null;
    await adminLoad(true); await adminLoadLog(true);
  } catch (e) {
    admin.err = e && e.status === 400 ? 'That did not match. Nothing was restored.' : 'Could not restore that backup.';
  }
  admin.busy = null; render();
}

async function adminWipe(who) {
  admin.busy = who;
  render();
  try {
    const r = await api('DELETE', '/admin/users/' + encodeURIComponent(who), { confirm: who });
    admin.confirm = null; admin.typed = '';
    admin.msg = `Removed ${who}: ${r.removed.docs} documents, ${r.removed.backups} backups.`;
    admin.list = null; admin.log = null;
    await adminLoad(true); await adminLoadLog(true);
  } catch (e) {
    admin.err = e && e.status === 400 ? 'That did not match. Nothing was removed.' : 'Could not remove that account.';
  }
  admin.busy = null; render();
}

// Their backups, newest first, with the one thing worth doing to them. Restoring
// replaces everything they have right now, so it asks in the same way a removal does.
function adminBackupList(who) {
  if (admin.bkErr) return `<div class="banner warn"><div>${esc(admin.bkErr)}</div></div>`;
  if (!admin.bk) return `<div class="small muted" style="margin-top:6px">Loading their backups\u2026</div>`;
  if (!admin.bk.length) return `<div class="small muted" style="margin-top:6px">They have no backups.</div>`;
  let h = `<div class="stack" style="gap:6px;margin-top:8px">`;
  for (const b of admin.bk.slice(0, 10)) {
    const kind = b.name.endsWith('-manual') ? 'taken by hand' : b.name.includes('before-restore') ? 'before a restore' : 'weekly';
    h += `<div class="row between" style="gap:8px"><span class="small"><b class="mono">${esc(b.name.replace(/-(manual|before-restore(-\d{6})?)$/, ''))}</b>
      <span class="muted">${esc(kind)}${b.logs != null ? ' \u00b7 ' + b.logs + ' day' + (b.logs === 1 ? '' : 's') : ''}${b.bytes ? ' \u00b7 ' + Math.round(b.bytes / 1024) + ' kB' : ''}</span></span>
      <button class="btn sm ghost" data-act="adminrs" data-user="${esc(who)}" data-name="${esc(b.name)}">Restore\u2026</button></div>`;
    if (admin.rsFor === who + '|' + b.name) {
      const ok = admin.typed.trim().toLowerCase() === who.toLowerCase();
      h += `<div class="banner alert"><div><b>This replaces everything ${esc(who)} has now</b> with the contents of ${esc(b.name)}.
      Their current data is saved as a \u201cbefore restore\u201d backup first, so it can be undone \u2014 but they will see their training change.
      <label class="f" style="margin-top:8px">Type their address to confirm<input type="text" id="admin-confirm-restore" data-adminconfirm value="${esc(admin.typed)}" placeholder="${esc(who)}" autocomplete="off"></label></div>
      <div class="row"><button class="btn sm" data-act="adminrsoff">Cancel</button><button class="btn sm primary" data-act="adminrsgo" data-user="${esc(who)}" data-name="${esc(b.name)}"${ok && admin.busy !== who ? '' : ' disabled'}>${admin.busy === who ? 'Restoring\u2026' : 'Restore this backup'}</button></div></div>`;
    }
  }
  return h + `</div>`;
}

let catNew = { name: '', slot: 'hpull', gear: '' };
async function catSave(body) {
  admin.catBusy = true; render();
  try {
    const r = await api('POST', '/admin/catalog', body);
    catalog = r.catalog || catalog; LS.set('ob.catalog', catalog);
    admin.catErr = null;
  } catch (e) { admin.catErr = 'Could not save that.' }
  admin.catBusy = false; render();
}
async function catRemove(id) {
  admin.catBusy = true; render();
  try {
    const r = await api('DELETE', '/admin/catalog/' + encodeURIComponent(id));
    catalog = r.catalog || catalog; LS.set('ob.catalog', catalog);
  } catch (e) { admin.catErr = 'Could not remove that.' }
  admin.catBusy = false; render();
}

// The shared list, grouped by the job each movement does.
function vCatalog() {
  const all = accAll();
  let h = `<div class="card"><div class="lift-h"><h2>Exercise list</h2><span class="small muted">${Object.keys(all).length} movements</span></div>
  <p class="note" style="margin:0">What everyone can choose from for their accessories. <b>Retiring</b> a movement stops it being offered; anyone who has already chosen it keeps it until they change it themselves, so nobody's program is rewritten mid-cycle.</p>`;
  if (admin.catErr) h += `<div class="banner warn"><div>${esc(admin.catErr)}</div></div>`;

  for (const [slot, meta] of Object.entries(ASLOT)) {
    const ids = Object.keys(all).filter(k => all[k].slot === slot);
    if (!ids.length) continue;
    h += `<div style="border-top:1px solid var(--line);padding-top:8px"><div class="small" style="font-weight:650">${esc(meta.name)}</div>
    <div class="stack" style="gap:4px;margin-top:4px">${ids.map(id => {
      const e = all[id];
      return `<div class="row between" style="gap:8px"><span class="small${e.hidden ? ' muted' : ''}">${esc(e.name)}${e.hidden ? ' \u00b7 retired' : ''}${e.shared ? ' <span class="chip">added</span>' : ''}${e.mine ? ' <span class="chip">personal</span>' : ''}<span class="muted"> ${esc(e.gear || '')}</span></span>
      <span class="row" style="gap:6px">${e.mine ? '' : `<button class="btn sm ghost" data-act="cathide" data-id="${esc(id)}" data-slot="${esc(slot)}" data-name="${esc(e.name)}" data-gear="${esc(e.gear || '')}" data-on="${e.hidden ? '0' : '1'}"${admin.catBusy ? ' disabled' : ''}>${e.hidden ? 'Bring back' : 'Retire'}</button>`}
      ${e.shared ? `<button class="btn sm ghost" data-act="catrm" data-id="${esc(id)}"${admin.catBusy ? ' disabled' : ''}>Remove</button>` : ''}</span></div>`;
    }).join('')}</div></div>`;
  }

  h += `<div style="border-top:1px solid var(--line);padding-top:12px"><div class="small" style="font-weight:650">Add a movement</div>
  <div class="grid3" style="margin-top:6px"><label class="f">Name<input type="text" id="catnew-name" data-catnew="name" value="${esc(catNew.name)}" placeholder="e.g. Spider curl"></label>
  <label class="f">Job<select id="catnew-slot" data-catnew="slot">${Object.entries(ASLOT).map(([k, v]) => `<option value="${k}"${k === catNew.slot ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
  <label class="f">Kit<input type="text" id="catnew-gear" data-catnew="gear" value="${esc(catNew.gear)}" placeholder="e.g. EZ bar"></label></div>
  <div class="row"><button class="btn" data-act="catadd"${catNew.name.trim() && !admin.catBusy ? '' : ' disabled'}>Add for everyone</button></div></div>`;
  return h + `</div>`;
}

function vAdmin() {
  let h = `<div class="card"><div class="lift-h"><h2>People</h2><button class="btn sm ghost" data-act="adminrefresh">Refresh</button></div>
  <p class="note" style="margin:0">Everyone with data in this app. Counts and dates only — their sessions and numbers are theirs, and there is no screen here that shows them.</p>`;
  if (admin.msg) h += `<div class="banner info"><div>${esc(admin.msg)}</div></div>`;
  if (admin.err) h += `<div class="banner warn"><div>${esc(admin.err)}</div></div>`;
  if (!admin.list) { h += `<div class="small muted">${admin.loading ? 'Loading…' : 'Nothing loaded.'}</div></div>`; adminLoad(); return h; }

  for (const u of admin.list) {
    const mine = u.user === admin.me;
    const when = u.last ? fmtD(new Date(u.last).toISOString().slice(0, 10), true) : '—';
    h += `<div style="border-top:1px solid var(--line);padding-top:10px;margin-top:10px">
    <div class="row between" style="gap:8px"><b style="word-break:break-all">${esc(u.user)}</b>${u.admin ? '<span class="chip blue">admin</span>' : ''}${mine ? '<span class="chip">you</span>' : ''}</div>
    <div class="small muted">${u.logs} logged day${u.logs === 1 ? '' : 's'} · ${u.docs} document${u.docs === 1 ? '' : 's'} · ${Math.round((u.bytes || 0) / 1024)} kB · last activity ${esc(when)}</div>
    <div class="small ${u.backupOk === false ? 'warn-t' : 'muted'}">${u.backups} backup${u.backups === 1 ? '' : 's'}${u.backupOk === true ? ' · last one verified' : u.backupOk === false ? ' · the last one did NOT verify' : ' · never checked'}</div>
    <div class="row" style="gap:8px;margin-top:6px"><a class="btn sm" href="/api/admin/users/${encodeURIComponent(u.user)}/export">Export their data</a>
    <button class="btn sm" data-act="adminbk" data-user="${esc(u.user)}">${admin.bkFor === u.user ? 'Hide backups' : 'Backups\u2026'}</button>
    ${mine ? '<span class="small muted">You cannot clear your own account from here.</span>'
      : `<button class="btn sm ghost" data-act="adminclear" data-user="${esc(u.user)}">Clear their data…</button>`}</div>`;
    if (admin.bkFor === u.user) h += adminBackupList(u.user);

    if (admin.confirm === u.user) {
      const ok = admin.typed.trim().toLowerCase() === u.user.toLowerCase();
      h += `<div class="banner alert" style="margin-top:8px"><div><b>This removes everything ${esc(u.user)} has.</b>
      Their plan, every logged session, all their backups, their calendar feed and their alerts. It cannot be undone from here, so export first if they might want it.
      <label class="f" style="margin-top:8px">Type their address to confirm<input type="text" id="admin-confirm-clear" data-adminconfirm value="${esc(admin.typed)}" placeholder="${esc(u.user)}" autocomplete="off"></label></div>
      <div class="row"><button class="btn sm" data-act="adminclearoff">Cancel</button><button class="btn sm primary" data-act="adminwipe" data-user="${esc(u.user)}"${ok && admin.busy !== u.user ? '' : ' disabled'}>${admin.busy === u.user ? 'Removing…' : 'Remove everything'}</button></div></div>`;
    }
    h += `</div>`;
  }
  h += `</div>`;

  h += vCatalog();
  h += `<div class="card"><div class="lift-h"><h2>Audit log</h2><button class="btn sm ghost" data-act="adminlog">Refresh</button></div>
  <p class="note" style="margin:0">Exports, restores, removals and shared exercise changes, newest first. Written by the server as they happen; there is no route that edits or clears it.</p>`;
  if (admin.logErr) h += `<div class="banner warn"><div>${esc(admin.logErr)}</div></div>`;
  if (!admin.log) { h += `<div class="small muted">${admin.logLoading ? 'Loading\u2026' : ''}</div>`; adminLoadLog(); }
  else if (!admin.log.length) h += `<div class="small muted">Nothing yet.</div>`;
  else h += `<div class="stack" style="gap:8px">${admin.log.map(e => {
    const d = new Date(e.at);
    const when = `${fmtD(d.toISOString().slice(0, 10), true)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const label = ADMIN_ACTIONS[e.action] || e.action;
    const det = e.detail ? adminDetail(e.detail) : '';
    return `<div class="small" style="border-top:1px solid var(--line);padding-top:6px">
      <b>${esc(label)}</b> ${esc(e.subject)}
      <div class="muted">${esc(when)} \u00b7 by ${esc(e.actor)}${det ? ' \u00b7 ' + esc(det) : ''}</div></div>`;
  }).join('')}</div>`;
  return h + `</div>`;
}
