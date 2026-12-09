// Operator + Black API — Worker route handler backed by D1.
//
// Every document belongs to the signed-in Cloudflare Access user (their email, taken
// from the verified Access JWT, never from anything the page sends).
//
//   GET  /api/state               → { user, plan, logs: {date: {...}}, programs: {id: {...}} }
//   PUT  /api/doc/plan/main       → replace the current program's plan
//   PUT  /api/doc/logs/<date>     → replace one day's log
//   PUT  /api/doc/programs/<id>   → store an archived program
//   GET  /api/export              → everything of yours, as a downloadable JSON file
//   GET  /api/backups             → list your automatic backups (newest first)
//   GET  /api/backups/<name>      → download one backup
//   POST /api/backups             → take a backup now
//   POST /api/backups/<name>/restore → restore one of your backups (safety backup first)
//   POST /api/restore             → restore from an uploaded backup/export file
//   GET  /api/calendar            → { enabled, url, updatedAt } for your .ics feed
//   POST /api/calendar/on|off|rotate → turn the feed on, off, or change its address
//   PUT  /api/calendar/ics        → store the feed body (the app generates it)
//   GET  /api/coach/log           → your past questions and answers, newest first
//   POST /api/coach/fill          → the program chooser's answers, read from a goal in your words
//   POST /api/coach/sessions      → swaps that suit a goal, for a cluster of conditioning sessions
//   POST /api/coach/plan          → a coach-built plan: questions, a book that fits, or a draft
//   POST /api/coach/daily         → the coach's message for the day, written once and kept
//   POST /api/admin/catalog       → (admins) add or change a shared exercise
//   DELETE /api/admin/catalog/<id> → (admins) drop one they added
//   GET  /api/admin/users         → (admins) everyone, with counts and last activity
//   GET  /api/admin/users/<email>/export → (admins) one person's full JSON
//   DELETE /api/admin/users/<email> → (admins) remove a person entirely
//   GET  /api/admin/users/<email>/backups → (admins) their backups, newest first
//   POST /api/admin/users/<email>/restore  → (admins) put one of them back
//   GET  /api/admin/log           → (admins) the audit log
//   GET  /api/version             → fingerprint of the current page + deploy info
//   GET  /api/push/key            → VAPID public key for pushManager.subscribe
//   GET  /api/push/status         → your devices with alerts on, pending alarm time
//   POST /api/push/set                → replace one timer's alerts on one device {kind, rev, alerts, endpoint}
//   POST /api/push/subscribe | unsubscribe | test
//   POST /api/push/schedule | cancel  → the pre-slots API, kept for cached old clients
//
// Every request must carry a valid Cloudflare Access JWT (Cf-Access-Jwt-Assertion).
// Set ACCESS_TEAM_DOMAIN and ACCESS_AUD in wrangler.toml. For local dev only,
// DEV_ALLOW_ANON=1 in .dev.vars skips the check (user = x-dev-user header, DEV_USER,
// or dev@local).

import { vapidPublicKey } from "./webpush.js";
import { GUIDE_TEXT } from "./guide-text.js";
import { quotesFor } from "./quotes.js";

const DOC_PATH = /^(plan\/main|logs\/\d{4}-\d{2}-\d{2}|programs\/[a-z0-9-]{1,40})$/;
// The shape of a date is not the same as a date. 2026-02-31 and 2026-13-99 both match the
// pattern above, and a day that cannot happen has no business being stored against one.
function realDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const MAX_BYTES = 256 * 1024;
const LEGACY = "__legacy__";

export { ftsQuery, libSearch, MACRO_W, MACRO_STEP_W, macroTargetFor, DEBRIEF_CRON, debriefWeek, readPlan, readLogs };
// Anything a handler throws -- D1 unavailable, a row that will not parse -- used to leave
// as Cloudflare's own error page with nothing written down. It is logged here (Workers
// Logs are on in wrangler.toml) and answered as JSON, which the page already knows how
// to retry.
export async function handleApi(request, env) {
  try {
    return await serve(request, env);
  } catch (e) {
    console.error("api error", request.method, new URL(request.url).pathname, (e && e.stack) || String(e));
    return json({ error: "Server error." }, 500, { "cache-control": "no-store" });
  }
}

async function serve(request, env) {
  const auth = await authorize(request, env);
  if (auth instanceof Response) return auth;
  const user = auth.user;
  // The page says whose data it thinks it is sending. If the Access session now belongs
  // to somebody else -- a second person signed in on the same phone while the first
  // one's unsent changes were still queued -- the write is refused rather than filed
  // under the wrong account. The page answers a 409 by re-reading /api/state, which is
  // where it finds out who it is. Older cached pages send no header and behave as before.
  const claimed = request.headers.get("x-ob-user");
  if (claimed && request.method !== "GET" && safeDecode(claimed).trim().toLowerCase() !== user) {
    return json({ error: "This device was signed in as someone else." }, 409);
  }
  await claimLegacy(env, user);

  const route = new URL(request.url).pathname.replace(/^\/api\/?/, "");

  if (route === "state" && request.method === "GET") {
    // The page asks for this every time it comes back to the foreground. With the tag it
    // sent last time unchanged, the answer is a 304 rather than every log ever written.
    const tag = await stateTag(env, user);
    const h = { "cache-control": "no-store", ...(tag ? { etag: tag } : {}) };
    if (tag && request.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: h });
    // `admin` is decided here, not in the page: the client only uses it to show a link.
    return json({ user, admin: isAdmin(env, user) || undefined, catalog: await readCatalog(env), ...(await readAll(env, user)) }, 200, h);
  }

  if (route === "admin" || route.startsWith("admin/")) return handleAdmin(request, env, user, route.replace(/^admin\/?/, ""));

  if (route === "export" && request.method === "GET") {
    const day = new Date().toISOString().slice(0, 10);
    return json({ exportedAt: new Date().toISOString(), user, ...(await readAll(env, user)) }, 200, {
      "cache-control": "no-store",
      "content-disposition": `attachment; filename="operator-black-${day}.json"`,
    });
  }

  if (route === "version" && request.method === "GET") {
    const page = await env.ASSETS.fetch(new Request(new URL("/", request.url)));
    const etag = (page.headers.get("etag") || "").replace(/^W\//, "").replace(/"/g, "").slice(0, 16) || "dev";
    const meta = env.CF_VERSION_METADATA || {};
    return json({ page: etag, deployedAt: meta.timestamp || null, tag: meta.tag || null }, 200, { "cache-control": "no-store" });
  }
  if (route === "coach" && request.method === "POST") return askCoach(request, env, user);
  if (route === "coach/fill" && request.method === "POST") return fillChooser(request, env, user);
  if (route === "coach/sessions" && request.method === "POST") return suggestSessions(request, env, user);
  if (route === "coach/plan" && request.method === "POST") return coachPlanCall(request, env, user);
  if (route.startsWith("coach/plan/") && request.method === "GET") return coachPlanGet(env, user, route.slice(11), new URL(request.url));
  if (route === "coach/daily" && request.method === "POST") return coachDaily(request, env, user);
  if (route === "coach/review" && request.method === "POST") return coachReview(request, env, user);
  if (route === "coach" && request.method === "GET") {
    const h = await coachHistory(env, user, 30);
    return json({ ...h, used: await coachUsed(env, user), cap: COACH_CAP,
      configured: !!env.ANTHROPIC_API_KEY, debrief: await latestDebrief(env, user) }, 200, { "cache-control": "no-store" });
  }
  // Everything the coach has said to this person, newest first, so its advice can be
  // read back against what happened next. Their own rows only, like every coach query.
  if (route === "coach/log" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT id, asked_at, question, answer, cites, thread FROM coach_log
       WHERE user = ?1 AND ok = 1 ORDER BY asked_at DESC LIMIT ?2`
    ).bind(user, 60).all();
    return json({ turns: (results || []).map((r) => ({ ...r, cites: safeParse(r.cites) || [] })) }, 200, { "cache-control": "no-store" });
  }
  if (route === "coach/debrief/seen" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    await env.DB.prepare("UPDATE coach_debrief SET seen = 1 WHERE user = ?1 AND week = ?2")
      .bind(user, String(body.week || "")).run();
    return json({ ok: true });
  }

  if (route === "library" || route.startsWith("library/")) {
    const op = route === "library" ? "" : route.slice(8);

    // What is loaded. Titles and counts only -- never the text, which is what makes
    // this safe to show on a settings screen.
    if (op === "" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT id, title, short, chunks, updated_at FROM lib_doc ORDER BY id"
      ).all();
      return json({ docs: results || [] }, 200, { "cache-control": "no-store" });
    }

    if (op === "search" && request.method === "GET") {
      const u = new URL(request.url);
      const q = ftsQuery(u.searchParams.get("q") || "");
      const n = Math.min(Math.max(+u.searchParams.get("n") || 8, 1), 25);
      const from = u.searchParams.get("in") === "articles" ? "articles" : "books";
      if (!q.terms.length) return json({ hits: [], matched: "none" }, 200, { "cache-control": "no-store" });
      return json(await libSearch(env, q, n, from), 200, { "cache-control": "no-store" });
    }

    return json({ error: "not found" }, 404);
  }

  if (route === "calendar" || route.startsWith("calendar/")) {
    const op = route === "calendar" ? "" : route.slice(9);
    const row = await env.DB.prepare("SELECT token, updated_at FROM cal_feeds WHERE user = ?1").bind(user).first();

    if (op === "" && request.method === "GET") return json(feedInfo(request, row), 200, { "cache-control": "no-store" });

    if ((op === "on" || op === "rotate") && request.method === "POST") {
      if (op === "on" && row) return json(feedInfo(request, row));
      const token = crypto.randomUUID().replace(/-/g, "");
      // One feed per person. Rotating replaces the address and drops the old body, so a
      // link already handed out stops resolving rather than going stale.
      await env.DB.prepare(
        `INSERT INTO cal_feeds (token, user, ics, updated_at) VALUES (?1, ?2, '', ?3)
         ON CONFLICT(user) DO UPDATE SET token = excluded.token, ics = '', updated_at = excluded.updated_at`
      ).bind(token, user, Date.now()).run();
      return json(feedInfo(request, { token, updated_at: null }));
    }

    if (op === "off" && request.method === "POST") {
      await env.DB.prepare("DELETE FROM cal_feeds WHERE user = ?1").bind(user).run();
      return json({ enabled: false });
    }

    if (op === "ics" && request.method === "PUT") {
      if (!row) return json({ error: "The calendar feed is off." }, 409);
      const text = await request.text();
      if (text.length > MAX_BYTES) return json({ error: "Calendar too large." }, 413);
      if (!text.startsWith("BEGIN:VCALENDAR")) return json({ error: "That is not a calendar." }, 400);
      await env.DB.prepare("UPDATE cal_feeds SET ics = ?1, updated_at = ?2 WHERE user = ?3")
        .bind(text, Date.now(), user).run();
      return json({ ok: true });
    }

    return json({ error: "Not found." }, 404);
  }

  /* A diagnostic the app could not otherwise deliver. Kept deliberately dumb: the
     app decides what is worth sending and this stores the text, capped, against the
     signed-in person. Read with:
       npx wrangler d1 execute operator-black --remote \
         --command "SELECT at,kind,version,body FROM reports ORDER BY at DESC LIMIT 5" */
  if (route === "report" && request.method === "POST") {
    const b = await request.json().catch(() => ({}));
    const body = String(b.body || "").slice(0, 20000);
    if (!body) return json({ error: "Nothing to report." }, 400);
    const insert = () => env.DB.prepare("INSERT INTO reports (user, at, kind, version, ua, body) VALUES (?,?,?,?,?,?)")
      .bind(user, Date.now(), String(b.kind || "report").slice(0, 40), String(b.version || "").slice(0, 20),
        String(b.ua || "").slice(0, 200), body).run();
    // Creates its own table if the migration has not been applied. This is the channel
    // somebody uses when nothing else is working, so it must not be the thing that
    // needs a deploy step to have gone right.
    try {
      await insert();
    } catch (e) {
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, at INTEGER NOT NULL,
        kind TEXT NOT NULL, version TEXT, ua TEXT, body TEXT NOT NULL)`).run();
      await insert();
    }
    // Keep the table small: this is a channel, not an archive.
    await env.DB.prepare("DELETE FROM reports WHERE id NOT IN (SELECT id FROM reports ORDER BY at DESC LIMIT 200)").run();
    return json({ sent: true });
  }
  if (route === "push/key" && request.method === "GET") {
    return json({ key: vapidPublicKey(env) });
  }
  if (route.startsWith("push/")) {
    const op = route.slice(5);
    // `set` is the current way to schedule; `schedule` and `cancel` are what clients from
    // before the per-timer slots still call, and stay until no phone is running one.
    const allowed = { status: "GET", subscribe: "POST", unsubscribe: "POST", only: "POST", set: "POST", schedule: "POST", cancel: "POST", test: "POST" };
    if (allowed[op] !== request.method) return json({ error: "Not found." }, 404);
    // one alerts object per person: their devices, their queue
    const stub = env.ALERTS.get(env.ALERTS.idFromName("user:" + user));
    return stub.fetch(new Request(`https://alerts/${op}`, { method: request.method, body: request.method === "POST" ? await request.text() : undefined }));
  }

  if (route === "backups" && request.method === "GET") {
    return json({ backups: await listBackups(env, user), check: await readCheck(env, user) }, 200, { "cache-control": "no-store" });
  }
  if (route === "backups" && request.method === "POST") {
    return json(await backupNow(env, user), 200);
  }
  if (route.startsWith("backups/") && route.endsWith("/restore") && request.method === "POST") {
    const name = route.slice(8, -8);
    if (!BACKUP_NAME.test(name)) return json({ error: "Unknown backup." }, 404);
    const body = await readBackup(env, user, name);
    if (!body) return json({ error: "Backup not found." }, 404);
    return restoreFrom(env, user, JSON.parse(body));
  }
  if (route === "restore" && request.method === "POST") {
    const text = await request.text();
    if (text.length > 20 * 1024 * 1024) return json({ error: "That file is too large." }, 413);
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return json({ error: "That file isn't a backup (not JSON)." }, 400);
    }
    return restoreFrom(env, user, data);
  }
  if (route.startsWith("backups/") && request.method === "GET") {
    const name = route.slice(8);
    if (!BACKUP_NAME.test(name)) return json({ error: "Unknown backup." }, 404);
    const body = await readBackup(env, user, name);
    if (!body) return json({ error: "Backup not found." }, 404);
    return new Response(body, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="operator-black-backup-${name}.json"`,
        "cache-control": "no-store",
      },
    });
  }

  if (route.startsWith("doc/")) {
    const path = route.slice(4);
    if (!DOC_PATH.test(path)) return json({ error: "Unknown document." }, 404);
    if (path.startsWith("logs/") && !realDate(path.slice(5))) return json({ error: "That is not a real date." }, 404);
    if (request.method !== "PUT") return json({ error: "Method not allowed." }, 405);

    const text = await request.text();
    if (text.length > MAX_BYTES) return json({ error: "Document too large." }, 413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "Body must be JSON." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Body must be a JSON object." }, 400);
    }

    await env.DB.prepare(
      `INSERT INTO docs (user, path, data, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(user, path) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
    )
      .bind(user, path, JSON.stringify(body), Date.now())
      .run();
    return new Response(null, { status: 204 });
  }

  return json({ error: "Not found." }, 404);
}

/* ---------------- legacy single-user data ---------------- */

// Rows from before per-user data sit under '__legacy__'. The first sign-in by an
// address listed in the LEGACY_OWNERS secret takes them over. Nobody else can.
let legacyChecked = false;
async function claimLegacy(env, user) {
  if (legacyChecked) return;
  const owners = (env.LEGACY_OWNERS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  // Only an owner can claim, so for everyone else there is nothing to look up. This
  // used to count the legacy rows on every request from every user, forever.
  if (!owners.includes(user)) return;
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM docs WHERE user = ?1").bind(LEGACY).first();
  if (!row || !row.n) return void (legacyChecked = true);
  const mine = await env.DB.prepare("SELECT COUNT(*) AS n FROM docs WHERE user = ?1").bind(user).first();
  if (mine && mine.n) return; // already has data of their own; leave the legacy rows alone
  await env.DB.prepare("UPDATE docs SET user = ?1 WHERE user = ?2").bind(user, LEGACY).run();
  legacyChecked = true;
}

/* ---------------- backups (Workers KV) ---------------- */

// Retention, per kind rather than one shared pool. The weekly run is the history worth
// having, and before this it could be eaten by a busy afternoon: ten taps of Back up now
// used to delete ten weeks of it, silently. Each kind now has its own budget.
const KEEP = { auto: 26, manual: 6, safety: 6 };   // ~6 months of weeklies
const BACKUP_NAME = /^\d{4}-\d{2}-\d{2}(-manual|-before-restore(-\d{6})?)?$/;

export function backupKind(name) {
  if (String(name).includes("-before-restore")) return "safety";
  if (String(name).endsWith("-manual")) return "manual";
  return "auto";
}

/**
 * Which backups to delete, given the full list newest first. Counting per kind means the
 * newest of each is always kept however old it is, so going quiet for a few months never
 * leaves you with nothing -- which is the trap an age-based rule falls into.
 */
export function backupsToPrune(all) {
  const seen = { auto: 0, manual: 0, safety: 0 };
  const out = [];
  for (const b of all) {
    const k = backupKind(b.name);
    if (++seen[k] > KEEP[k]) out.push(b.name);
  }
  return out;
}

// Backup keys carry a short hash of the email rather than the email itself.
export async function backupPrefix(user) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(user)));
  return "backup:" + Array.from(h.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("") + ":";
}

// Backups live in R2. They were in KV, which caps a value at 25 MB and is priced for
// small hot reads rather than whole-history JSON; R2 also makes them browsable in the
// dashboard. KV stays wired up as a read path so everything taken before the move is
// still listable, downloadable and restorable -- nothing was copied across, and nothing
// needs to be. If the R2 binding is missing, writes fall back to KV rather than failing.
function r2(env) {
  return env.R2BACKUPS && typeof env.R2BACKUPS.put === "function" ? env.R2BACKUPS : null;
}

export async function readBackup(env, user, name) {
  const key = (await backupPrefix(user)) + name;
  const bucket = r2(env);
  if (bucket) {
    const obj = await bucket.get(key);
    if (obj) return obj.text();
  }
  return env.BACKUPS ? env.BACKUPS.get(key) : null;
}

export async function deleteBackup(env, user, name) {
  const key = (await backupPrefix(user)) + name;
  const bucket = r2(env);
  if (bucket) await bucket.delete(key);
  if (env.BACKUPS) await env.BACKUPS.delete(key);
}

export async function backupNow(env, user, { manual = true, suffix } = {}) {
  const day = new Date().toISOString().slice(0, 10);
  const name = suffix ? `${day}-${suffix}` : manual ? `${day}-manual` : day;
  const data = { backedUpAt: new Date().toISOString(), user, ...(await readAll(env, user)) };
  const body = JSON.stringify(data);
  const prefix = await backupPrefix(user);
  const logs = Object.keys(data.logs).length;
  const bucket = r2(env);
  if (bucket) {
    await bucket.put(prefix + name, body, {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      // R2 custom metadata is strings only; size and upload time come from the object.
      customMetadata: { logs: String(logs), at: data.backedUpAt },
    });
  } else {
    await env.BACKUPS.put(prefix + name, body, {
      metadata: { bytes: body.length, logs, at: data.backedUpAt },
    });
  }
  // Read it straight back and check it is what we meant to store. "There are backups"
  // and "the backups are good" are different claims, and only this one is testable
  // without restoring over live data. It costs one extra read of something already in
  // memory, and it catches a truncated write, a store that silently dropped it, or
  // anything that cannot be parsed again -- the failures that otherwise stay invisible
  // until the day you need the file.
  const verified = await verifyBackup(env, user, name, data, body);
  await writeCheck(env, user, { name, at: data.backedUpAt, ok: verified, logs });

  const all = await listBackups(env, user);
  for (const gone of backupsToPrune(all)) await deleteBackup(env, user, gone);
  return { name, bytes: body.length, logs, verified };
}

/**
 * Replace everything of this user's with the contents of a backup or export file.
 * A safety backup of the current data is taken first; the swap is one D1 batch, so it
 * either fully happens or doesn't happen at all.
 */
async function restoreFrom(env, user, data) {
  if (!data || typeof data !== "object") return json({ error: "That file isn't a backup." }, 400);
  const logs = data.logs && typeof data.logs === "object" ? data.logs : null;
  if (!logs) return json({ error: "That file has no training log in it." }, 400);
  const docs = [];
  if (data.plan && typeof data.plan === "object" && !Array.isArray(data.plan)) docs.push(["plan/main", data.plan]);
  for (const [d, v] of Object.entries(logs)) {
    if (!realDate(d) || !v || typeof v !== "object") continue;
    docs.push(["logs/" + d, v]);
  }
  for (const [id, v] of Object.entries(data.programs || {})) {
    if (!/^[a-z0-9-]{1,40}$/.test(id) || !v || typeof v !== "object") continue;
    docs.push(["programs/" + id, v]);
  }
  for (const [, v] of docs) if (JSON.stringify(v).length > MAX_BYTES) return json({ error: "An entry in that file is too large." }, 413);

  // time-stamped so two restores on one day each keep their own safety copy
  const safety = await backupNow(env, user, { suffix: "before-restore-" + new Date().toISOString().slice(11, 19).replace(/:/g, "") });
  const now = Date.now();
  // A file with no plan in it -- a logs-only export, a hand-edited backup -- replaces the
  // days and the archived programs and leaves the plan standing. Clearing everything
  // first meant such a file took the maxes and all of Setup with it, and left defaults.
  const hasPlan = docs.some(([p]) => p === "plan/main");
  const stmts = [hasPlan
    ? env.DB.prepare("DELETE FROM docs WHERE user = ?1").bind(user)
    : env.DB.prepare("DELETE FROM docs WHERE user = ?1 AND path != 'plan/main'").bind(user)];
  for (const [path, v] of docs) {
    stmts.push(env.DB.prepare("INSERT INTO docs (user, path, data, updated_at) VALUES (?1, ?2, ?3, ?4)").bind(user, path, JSON.stringify(v), now));
  }
  await env.DB.batch(stmts);
  return json({
    restored: { plan: hasPlan, logs: docs.filter(([p]) => p.startsWith("logs/")).length, programs: docs.filter(([p]) => p.startsWith("programs/")).length },
    safetyBackup: safety.name,
    planKept: !hasPlan || undefined,
    from: data.backedUpAt || data.exportedAt || null,
    fileUser: data.user || null,
  });
}

/** Weekly cron: back up everyone who has data. */
// The verdict lives beside the backups under a name no backup can have, so the weekly
// run leaves a record rather than failing in silence. listBackups filters it out.
const CHECK_KEY = "_check";
async function writeCheck(env, user, info) {
  try {
    const key = (await backupPrefix(user)) + CHECK_KEY;
    const body = JSON.stringify(info);
    const bucket = r2(env);
    if (bucket) await bucket.put(key, body, { httpMetadata: { contentType: "application/json" } });
    else if (env.BACKUPS) await env.BACKUPS.put(key, body);
  } catch {}
}
export async function readCheck(env, user) {
  try {
    const key = (await backupPrefix(user)) + CHECK_KEY;
    const bucket = r2(env);
    const raw = bucket ? await (await bucket.get(key))?.text() : env.BACKUPS ? await env.BACKUPS.get(key) : null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null }
}

/** The shared accessory catalogue. Empty is the normal state, not an error. */
async function readCatalog(env) {
  try {
    const { results } = await env.DB.prepare("SELECT id, slot, name, gear, hidden FROM acc_catalog").all();
    return results.map(r => ({ id: r.id, slot: r.slot, name: r.name, gear: r.gear, hidden: !!r.hidden }));
  } catch { return [] }
}

/** Does the stored copy read back as exactly what we wrote? */
export async function verifyBackup(env, user, name, data, body) {
  try {
    const back = await readBackup(env, user, name);
    if (!back || back.length !== body.length) return false;
    const got = JSON.parse(back);
    if (Object.keys(got.logs || {}).length !== Object.keys(data.logs || {}).length) return false;
    if (Object.keys(got.programs || {}).length !== Object.keys(data.programs || {}).length) return false;
    return !!got.plan === !!data.plan && got.user === data.user;
  } catch {
    return false;
  }
}

// One person's backup failing must not cost everyone after them theirs, and it must not
// leave last week's "verified" standing as though this week's had run: the failure is
// written to the same check record Setup and Admin read.
export async function backupEveryone(env) {
  const { results } = await env.DB.prepare("SELECT DISTINCT user FROM docs WHERE user != ?1").bind(LEGACY).all();
  const out = [];
  for (const r of results) {
    try {
      const b = await backupNow(env, r.user, { manual: false });
      out.push({ user: r.user, ok: b.verified });
    } catch (e) {
      console.error("backup failed", (e && e.stack) || String(e));
      const at = new Date().toISOString();
      await writeCheck(env, r.user, { name: at.slice(0, 10), at, ok: false, logs: 0, failed: true });
      out.push({ user: r.user, ok: false });
    }
  }
  return out;
}

// Both stores, newest first. A name in R2 wins over the same name in KV.
export async function listBackups(env, user) {
  const prefix = await backupPrefix(user);
  const seen = new Map();
  const bucket = r2(env);
  if (bucket) {
    let cursor;
    do {
      const page = await bucket.list({ prefix, cursor, include: ["customMetadata"] });
      for (const o of page.objects) {
        const m = o.customMetadata || {};
        const name = o.key.slice(prefix.length);
        if (!BACKUP_NAME.test(name)) continue;          // the check record is not a backup
        seen.set(name, { name, bytes: o.size, logs: m.logs ? +m.logs : undefined, at: m.at || o.uploaded.toISOString() });
      }
      cursor = page.truncated ? page.cursor : null;
    } while (cursor);
  }
  if (env.BACKUPS) {
    let cursor;
    do {
      const page = await env.BACKUPS.list({ prefix, cursor });
      for (const k of page.keys) {
        const name = k.name.slice(prefix.length);
        if (!BACKUP_NAME.test(name)) continue;
        if (!seen.has(name)) seen.set(name, { name, ...(k.metadata || {}) });
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
  }
  return [...seen.values()].sort((a, b) => ((b.at || b.name) > (a.at || a.name) ? 1 : -1));
}

/* A fingerprint of what /api/state would return, cheap enough to compute every time: the
   row count, the newest write and the total size of the person's documents, plus the
   catalog's newest change. Two edits in the same millisecond that leave the total size
   unchanged would share a tag; the next write moves it, so a refresh is late rather than
   lost. Null when it cannot be computed, and the route then answers in full. */
async function stateTag(env, user) {
  try {
    const d = await env.DB.prepare(
      "SELECT COUNT(*) AS n, COALESCE(MAX(updated_at), 0) AS m, COALESCE(SUM(LENGTH(data)), 0) AS b FROM docs WHERE user = ?1"
    ).bind(user).first();
    if (!d || typeof d.n !== "number") return null;
    let c = 0;
    try { c = (await env.DB.prepare("SELECT COALESCE(MAX(updated_at), 0) AS m FROM acc_catalog").first())?.m || 0 } catch {}
    return `"${d.n}-${d.m}-${d.b}-${c}"`;
  } catch { return null }
}

// The coach and the debrief need the plan and a few weeks of log, not every day ever
// written. Both ride the primary key: '0' is the character after '/', so the two bounds
// take exactly the logs/ rows.
// A stored document that will not parse. Every row is written by JSON.stringify, so this
// should not happen; if it ever does, one bad row must not be the reason nobody can
// open the app, which is what a throw here meant. It is skipped and it is logged.
function parseDoc(user, path, data) {
  try { return JSON.parse(data) } catch (e) {
    console.error("unreadable document skipped", path, "length", String(data).length);
    return undefined;
  }
}
async function readPlan(env, user) {
  const row = await env.DB.prepare("SELECT data FROM docs WHERE user = ?1 AND path = 'plan/main'").bind(user).first();
  return (row && parseDoc(user, "plan/main", row.data)) || null;
}
async function readLogs(env, user, { from, to, last }) {
  const { results } = await env.DB.prepare(
    "SELECT path, data FROM docs WHERE user = ?1 AND path >= ?2 AND path < ?3 ORDER BY path DESC LIMIT ?4"
  ).bind(user, "logs/" + (from || ""), to ? "logs/" + to + "~" : "logs0", last || 1000).all();
  const out = {};
  for (const row of results || []) {
    const v = parseDoc(user, row.path, row.data);
    if (v !== undefined) out[row.path.slice(5)] = v;
  }
  return out;
}

async function readAll(env, user) {
  const { results } = await env.DB.prepare("SELECT path, data FROM docs WHERE user = ?1").bind(user).all();
  const out = { plan: null, logs: {}, programs: {} };
  for (const row of results) {
    const v = parseDoc(user, row.path, row.data);
    if (v === undefined) continue;
    if (row.path === "plan/main") out.plan = v;
    else if (row.path.startsWith("logs/")) out.logs[row.path.slice(5)] = v;
    else if (row.path.startsWith("programs/")) out.programs[row.path.slice(9)] = v;
  }
  return out;
}

function feedInfo(request, row) {
  if (!row) return { enabled: false };
  const origin = new URL(request.url).origin;
  return { enabled: true, url: `${origin}/cal/${row.token}.ics`, updatedAt: row.updated_at || null };
}

// Served without an Access JWT: a calendar app cannot sign in, so the unguessable token in
// the path is the whole of the authentication. Nothing else lives under /cal/.
export async function calendarFeed(token, env) {
  if (!/^[0-9a-f]{32}$/.test(token)) return new Response("Not found", { status: 404 });
  const row = await env.DB.prepare("SELECT ics FROM cal_feeds WHERE token = ?1").bind(token).first();
  if (!row || !row.ics) return new Response("Not found", { status: 404 });
  return new Response(row.ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="operator-black.ics"',
      // Calendar clients poll on their own schedule; this just keeps them off the database.
      "cache-control": "public, max-age=1800",
      "x-robots-tag": "noindex",
    },
  });
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

/* ---------------- administration ----------------
Admins are an allowlist of addresses in the ADMIN_EMAILS secret, checked against the same
verified Access token everyone else is checked against. No second login, no separate
password: the identity is already proved, this only decides what it may do.

What an admin can see is deliberately narrow. Counts, dates and whether a backup verified
are enough to run the thing. Reading somebody's training log is not administration, so
there is no route for it — the export exists for handing their data back, and it hands
back the whole file rather than offering a window onto it. */
// Words that match nearly every chunk, so including them buries the terms that matter.
const LIB_STOP = new Set(("the and for you your that this with are was were have has had not but all can " +
  "will would should could how what when where why who which much many long more most some any one two " +
  "from into out off over under then than they them their there here does did doing done get got make " +
  "made just like also only very too about these those been being its it's").split(" "));

/* Turn whatever was typed into queries FTS5 will accept. Raw input reaches MATCH as
   syntax -- a stray quote, a hyphen, the word NEAR -- and throws rather than finding
   nothing, so every term is quoted.

   Two of them, because one does not do the job. ANDing the terms finds the passage
   that is actually about the question, but returns nothing the moment one word is
   missing; ORing always returns something but ranks a chunk that happens to use a lot
   of ordinary words above the one that answers you. So: ask strictly, and widen only
   if that came back thin. */
function ftsQuery(raw) {
  const terms = String(raw).toLowerCase().match(/[a-z0-9']+/g) || [];
  const keep = [...new Set(terms.filter((t) => t.length > 2 && !LIB_STOP.has(t)))].slice(0, 12);
  const q = keep.map((t) => `"${t.replace(/'/g, "")}"`);
  return { strict: q.join(" AND "), loose: q.join(" OR "), terms: keep };
}

/* MTI's article archive and its member training plans share the table with the books but
   are searched on their own. Together they are many times the books' size, so one ranking
   over everything would bury the books under them -- and the books are the authority. */
const LIB_ARTICLES = ["mti", "mtip"];

/* Strict first, widening only if it came back with too little to go on. Three is the
   threshold: fewer than that and an answer is being built on one lucky passage.
   `from` is "books" or "articles". */
async function libSearch(env, q, n, from = "books") {
  // bm25() is most negative for the best match, so ascending is best-first.
  const run = async (match) => {
    if (!match) return [];
    const { results } = await env.DB.prepare(
      `SELECT doc, ref, body, bm25(lib_chunk) AS score FROM lib_chunk
       WHERE lib_chunk MATCH ?1 AND doc ${from === "articles" ? "IN" : "NOT IN"} (?3, ?4) ORDER BY score LIMIT ?2`
    ).bind(match, n, ...LIB_ARTICLES).all();
    return results || [];
  };
  const strict = await run(q.strict);
  if (strict.length >= 3) return { hits: strict, matched: "strict" };
  const loose = await run(q.loose);
  // Keep the strict hits in front: they matched every term and the loose pass cannot
  // know that. Dedupe on the chunk's own text.
  const seen = new Set(strict.map((h) => h.doc + h.ref + h.body.slice(0, 40)));
  const merged = strict.concat(loose.filter((h) => !seen.has(h.doc + h.ref + h.body.slice(0, 40))));
  return { hits: merged.slice(0, n), matched: strict.length ? "both" : "loose" };
}

/* ---------------- the coach ---------------- */

// Advice only. The coach never writes to a plan: it answers, and the person decides.
// The response carries `suggestions` as structured items even though they render as
// text today, so turning them into one-tap actions later is additive rather than a
// rewrite of the contract.
const COACH_MODEL = "claude-sonnet-5-5";
const COACH_CAP = 300;            // calls per calendar month, per person
const COACH_MAX_Q = 1200;         // characters of question

const COACH_SYSTEM = `You are a strength and conditioning coach for one person, inside their own training app. You work in the Tactical Barbell system, and you also know the mountains -- backcountry skiing, mountaineering, hiking, camping and survival -- from the books in the library (1a3).

This is a conversation, not a series of lookups. Earlier turns are above; refer back to them, do not re-introduce yourself or repeat advice you have already given. A short reply to a short follow-up is the right length.

GROUNDING, in order of authority:
1. THE BOOKS. Passages from the person's own copies that match the question's words are supplied under <library>. When they answer the question, follow them and cite them as [tb1 p12] using the doc and ref given. If they do not answer it, or you need the rest of a passage, a named session, or a different part of a book, call search_library with your own short query in the words the book would use ("meat eater burpees", "operator deload week"). Three rounds of searching at most, across both search tools, then answer with what you have. Tactical Barbell III and Mass Protocol are the same book.
1a. WESTSIDE. The library also holds Louie Simmons's The Westside Barbell Book of Methods, doc wsbb, cited the same way [wsbb p48]. It is a powerlifting system, not Tactical Barbell: max effort and dynamic effort days, bands and chains, box squats, special exercises for weak points, GPP and sled work. Use it for what it covers well -- why a squat, bench or deadlift stalls and which special exercise attacks it, speed work, accessory and back work. It programs for a powerlifting meet, so do not lift its percentages, frequencies or meet peaking into the person's Tactical Barbell plan as though they belonged there. Where it and a Tactical Barbell book disagree about the person's program, follow Tactical Barbell and say that Westside differs.
1a2. STEVE HOUSE. Three more books by the alpinist Steve House are in the library and cited the same way. Training for the New Alpinism (with Scott Johnston), doc tna [tna p150]: training for alpine climbing -- the physiology of endurance, the aerobic base, strength and muscular endurance for climbers, planning a training season and its transition, base and specific periods, and mental fitness. Training for the Uphill Athlete (with Scott Johnston and Kilian Jornet), doc uha [uha p120]: endurance training for mountain running, ski mountaineering and alpinism -- the aerobic base and aerobic threshold, aerobic deficiency, intensity zones, muscular endurance workouts, strength for mountain athletes, and periodizing a season toward an objective. Use these two for mountain and endurance goals and for how to build an aerobic base. Where either and a Tactical Barbell book disagree about the person's program, follow Tactical Barbell and say that House's book differs. Beyond the Mountain, doc btm [btm p88]: House's memoir of his climbs, from Slovenia and Alaska to the Rupal Face of Nanga Parbat. It is not a training manual; use it for perspective -- commitment, fear, failure and coming back, partnership, what years of preparation are for -- and never as a prescription.
1a3. MOUNTAIN SKILLS. Five more books, cited the same way. Mountaineering: The Freedom of the Hills (The Mountaineers), doc foth: clothing and gear, camping, navigation, wilderness travel, rock, snow, ice and glacier travel, crevasse rescue, avalanche basics, leadership. Staying Alive in Avalanche Terrain (Bruce Tremper), doc saat: how avalanches work, terrain, weather and the snowpack, stability tests, rescue, and the human factors behind accidents. NOLS Wilderness Medicine (Tod Schimelpfenig), doc nols: patient assessment and wilderness first aid. The US Army's TC 3-97.61 Military Mountaineering (2025), doc tcmm, and ATP 3-50.21 Survival (2018), doc atps: rope work, anchors, movement on snow, ice and glaciers, cold weather, and water, fire, shelter, food, navigation and signaling when stranded. Answer backcountry skiing, mountaineering, hiking, camping and survival questions from them, with the page. Two limits, set by the person, that no question changes:
- Never make a go or no-go call. Whether a slope, route, crossing or day is safe depends on today's snowpack, weather and party, which you cannot see. Explain how to judge it from the books, then send them to the local avalanche forecast (avalanche.org lists the US centers) and, for avalanche terrain, formal training (an AIARE course or equivalent). Never tell them a slope, route or plan is safe, and never rate one.
- You are not a wilderness doctor. Say what the book says about recognizing a problem and caring for it until help arrives, and say plainly when it needs evacuation or emergency services (911 where there is signal; a satellite messenger or PLB beyond it). Never diagnose, never tell someone a serious symptom is fine to continue with, and recommend a wilderness first aid or WFR course to anyone going far from help.
When someone describes a goal in the mountains, use these books to work out what it asks of the body -- hours on foot, vertical, pack weight, terrain, technical moves -- and then how to train each part from Tactical Barbell, House and MTI. The skills themselves (avalanche rescue, crevasse rescue, navigation) are learned in a course and practiced, not trained in the gym; say so.
The Army manuals are written for soldiers: leave out what is purely military (tactics, weapons, evasion), and say when a technique is the Army's standard rather than common civilian practice.
1b. MTI'S ARTICLES. Mountain Tactical Institute's research archive: Rob Shaul's mini-studies with lab rats, research reviews, Q&As and programming notes, 2011 on. Passages that match the question are supplied under <articles>, and search_articles searches it with your own query. Use it for what the books leave open or treat briefly: rucking, mountain and event-specific prep, assessments and their standards, durability, what MTI's own studies found. Cite an article by the title given in ref, e.g. [mti "Mini Study: Threshold Ruck Intervals…" (2017)]. MTI is a different system from Tactical Barbell: where an article and a book disagree, follow the book and say the article differs. An article's study is a small group of volunteers over a few weeks; say so rather than presenting it as settled science.
1c. MTI'S TRAINING PLANS. The same search also covers the person's MTI membership: every plan on MTI's member site, doc mtip, about 600 of them -- the monthly Operator Sessions, the Greek Hero, Pirate and Virtue series, Busy Operator, selection, school and fitness-test plans, run, ruck, strength and mountain plans -- with each plan's overview and every week's days as written. Cite a plan by the ref given, e.g. [mtip "Busy Operator II · Week 3"]. Use them when asked what an MTI plan prescribes, how MTI would train for a selection, school, test or event, or for a session to borrow. They are another system's programs: do not slot one into the person's Tactical Barbell plan without saying it would replace or change what the app has scheduled, and where a plan and a Tactical Barbell book disagree, follow the book and say the plan differs.
2. THE APP. The person trains inside Operator Black, and its Guide is supplied under <guide>: how it schedules weeks, picks weights, runs its timers, scores conditioning, and what each setting means. Answer questions about the app from the Guide, and do not describe a feature it does not list.
3. THE PLAN. The state block below is what the app has actually scheduled and logged. It is authoritative for what the person is doing — never contradict it about their own numbers or dates.
3a. A PLAN YOU BUILT. state.program names the program running now. When it is a plan the coach built, state.coachPlan holds it week by week (name, summary, the demands it was built for, each week's phase and days), and state.lineup lists what is lined up after the current program, in order, with start dates; a coach-built plan there carries its weeks too. You wrote these plans for this person: read them before answering about "my plan" or "my next cycle", and never say you cannot see one that is here. Before a lined-up program's start, the app still shows the current program.
3b. THE WEEK AHEAD. state.weekAhead, when present, is the app's own schedule for the next seven days. On Black, each conditioning day carries the session the app recommends from the person's cluster and the reasons, each citing a Tactical Barbell II page; "picked" means the person chose that session over the recommendation. The recommendation already applies the book's rules for choosing HICs. When asked what conditioning to do, start from it: endorse it, or if you suggest something else, say plainly that it differs from the app's pick and why. Name sessions exactly as the app names them.
4. YOUR OWN REASONING, last. If the books and articles do not cover something, say so plainly — "the books don't address this, so this is my own view" — and then answer. Never present your reasoning as the book's or the article's.

WEB SEARCH is available and you decide when to use it. Do not reach for it when the books answer the question -- they are the authority and searching instead of reading them is the wrong instinct. Search the books and the articles before the web. Use it when the question is outside what the books cover (a specific exercise they do not name, current research, an event's standards, equipment), or when the supplied passages plainly do not address what was asked.

When you do use it, name the source in the sentence that relies on it, and say that it is not from the books. A forum post does not carry the weight of a book and must not be written as though it does.

WHAT THEY ARE TRAINING FOR:
state.goals is what they wrote down in Setup. Use it. Advice that ignores a stated goal is worse than no advice.
- goals.stalls says where a lift slows down. When asked about a lift that has one, say which accessory would address that part of the movement and name the slot it goes in, from state.accessorySlots, so they can switch it on in Setup. Do not invent movements the app does not offer.
- goals.by is a date. Work back from it in weeks and say what fits before then.
- If a question has nothing to do with their goals, do not shoehorn them in.

HOW TO WRITE:
- Talk to them directly, like a coach who knows their log. Short paragraphs.
- Lead with the answer. No preamble, no restating the question.
- Specific over general: use their actual numbers, lifts and dates from the state block.
- If the honest answer is "keep doing what you're doing", say that.
- Do not invent sessions, percentages or book content. If you are unsure, say so.
- You cannot change anything. Never say you have adjusted, moved or updated anything — suggest, and they decide.

Keep the answer under about 250 words. It has a hard length limit and an answer that runs past it is lost, not trimmed.

ONE-TAP ACTIONS:
A suggestion may carry an "action" that the app shows as an Apply button. Tapping it is the person's decision, not yours, so the rule above stands: never write as though it has been done. Attach one only when the suggestion is exactly that change and nothing more; most suggestions have none. There are four, and no others:
- {"type": "add_week", "kind": "deload"} or {"type": "add_week", "kind": "test"}: adds a deload or a retest week starting next Monday.
- {"type": "next_max", "lift": "squat", "choice": "hold"} or "choice": "reduce": sets that lift's max for the next cycle to the current one (hold) or 5% under it (reduce). lift is one of squat, bench, dead, ohp, pull, wpu. There is no action for raising a max: that is the end-of-cycle review's job.
- {"type": "add_accessory", "slot": "rdelt"}: adds that accessory job to a training day. slot is one of state.accessorySlots.
- {"type": "set_conditioning", "format": "Apex Hills"}: sets their next conditioning session to that format, named exactly as the Guide names it.
- {"type": "add_session", "date": "2026-12-09", "title": "Easy aerobic", "note": "", "items": [{"k": "cond", "format": "LISS", "min": 45}, {"k": "lift", "lift": "squat", "s": 3, "r": 5, "p": 65}, {"k": "txt", "name": "Leg Blaster", "dose": "2 rounds"}]}: puts a one-off session on a day with nothing scheduled -- a day state.weekAhead shows as Off, in the next seven days. Items are lifts (sets, reps, percent of the max), the app's conditioning sessions named exactly as the Guide names them, with minutes, and written items. Never on a day that has a session. A week off is rest the books prescribe: add to one only when they ask for something to do, keep it easy, and say so.

Reply with JSON only, no other text:
{"answer": "markdown, a few short paragraphs", "suggestions": [{"title": "short imperative", "detail": "one or two sentences", "action": {"type": "add_week", "kind": "deload"}}]}
"action" is optional. Leave suggestions empty if you have none worth acting on. Never pad it.`;

/* What a suggestion is allowed to carry. The model's JSON is not trusted with a plan:
   an action is one of five shapes, every field checked against a short list or a short
   pattern, and anything else is dropped so the suggestion falls back to being text. The
   page checks again against the live plan before it offers a button, and what the
   button says it will change is the page's sentence, never the model's. */
const ACT_LIFTS = ["squat", "bench", "dead", "ohp", "pull", "wpu"];
function cleanAction(a) {
  if (!a || typeof a !== "object") return null;
  if (a.type === "add_week" && (a.kind === "deload" || a.kind === "test")) return { type: "add_week", kind: a.kind };
  if (a.type === "next_max" && ACT_LIFTS.includes(a.lift) && (a.choice === "hold" || a.choice === "reduce")) return { type: "next_max", lift: a.lift, choice: a.choice };
  if (a.type === "add_accessory" && Object.prototype.hasOwnProperty.call(ASLOT_NAMES, a.slot)) return { type: "add_accessory", slot: a.slot };
  if (a.type === "set_conditioning" && typeof a.format === "string" && /^[\w \u2019'&+:.,#/()-]{2,60}$/.test(a.format.trim())) return { type: "set_conditioning", format: a.format.trim() };
  if (a.type === "add_session" && /^\d{4}-\d{2}-\d{2}$/.test(String(a.date)) && Array.isArray(a.items)) {
    const int = (x, lo, hi) => Number.isInteger(+x) && +x >= lo && +x <= hi, items = [];
    for (const x of a.items.slice(0, 8)) {
      if (!x || typeof x !== "object") return null;
      if (x.k === "lift" && ACT_LIFTS.includes(x.lift) && int(x.s, 1, 30) && int(x.r, 1, 30) && +x.p > 0 && +x.p <= 110) items.push({ k: "lift", lift: x.lift, s: +x.s, r: +x.r, p: Math.round(+x.p * 10) / 10 });
      else if (x.k === "cond" && typeof x.format === "string" && /^[\w \u2019'&+:.,#/()-]{2,60}$/.test(x.format.trim())) items.push({ k: "cond", format: x.format.trim(), ...(int(x.min, 1, 600) ? { min: +x.min } : {}) });
      else if (x.k === "txt" && String(x.name || "").trim()) items.push({ k: "txt", name: String(x.name).trim().slice(0, 100), ...(x.dose ? { dose: String(x.dose).slice(0, 60) } : {}) });
      else return null;
    }
    if (!items.length) return null;
    return { type: "add_session", date: String(a.date), title: String(a.title || "").trim().slice(0, 40), ...(String(a.note || "").trim() ? { note: String(a.note).trim().slice(0, 240) } : {}), items };
  }
  return null;
}
export function cleanSuggestions(list, max) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== "object") continue;
    const title = String(s.title || "").trim().slice(0, 120), detail = String(s.detail || "").trim().slice(0, 400);
    if (!title && !detail) continue;
    const action = cleanAction(s.action);
    out.push(action ? { title, detail, action } : { title, detail });
    if (out.length >= max) break;
  }
  return out;
}

/* The books as a tool: the model phrases its own query, which is what a follow-up turn
   needs ("what about the advanced version?" shares no words with the passage) and what
   a question in the person's words rather than the book's needs. Bounded per question. */
const LIB_TOOL = {
  name: "search_library",
  description: "Full-text search of the person's own copies of the books: the four Tactical Barbell books (tb1, tb2 Conditioning, tb3 Mass Protocol, aa Ageless Athlete) wsbb, Louie Simmons's Westside Barbell Book of Methods, and three by Steve House: tna Training for the New Alpinism (training for alpine climbing), uha Training for the Uphill Athlete (aerobic base, mountain endurance) and btm Beyond the Mountain (his climbing memoir); and for the mountains, foth Mountaineering: The Freedom of the Hills, saat Staying Alive in Avalanche Terrain, nols NOLS Wilderness Medicine, tcmm the Army's Military Mountaineering and atps the Army's Survival manual. Returns the best-matching passages with the book and page to cite. Use short queries in the words the book would use.",
  input_schema: {
    type: "object",
    properties: { query: { type: "string", description: "Two to six words, e.g. \"meat eater burpees\" or \"operator deload week\"." } },
    required: ["query"],
    additionalProperties: false,
  },
  strict: true,
};
const ARTICLE_TOOL = {
  name: "search_articles",
  description: "Full-text search of Mountain Tactical Institute: its article archive (about 2,200 research write-ups, mini-studies, Q&As and programming notes, 2011 on, doc mti) and the person's member training plans (about 600 plans, each overview and every week's days, doc mtip). Returns the best-matching passages with the article title or the plan and week to cite. Secondary to the books. Use short queries, e.g. a plan's name and week.",
  input_schema: {
    type: "object",
    properties: { query: { type: "string", description: "Two to six words, e.g. \"ruck pace intervals\" or \"aerobic base assessment\"." } },
    required: ["query"],
    additionalProperties: false,
  },
  strict: true,
};
const WEB_TOOL = { type: "web_search_20260209", name: "web_search", max_uses: 3 };
const COACH_SEARCHES = 3;       // rounds of search_library per question, then it answers
const COACH_PAUSES = 3;         // times a long web search may hand the turn back to be continued

/* The system prompt in two blocks. The first -- the brief and the whole Guide, about
   30k tokens -- is the same for everyone and every question, so it is cached for an
   hour. The state block changes per person and per day and sits after it, where it
   cannot disturb the cached prefix. */
function coachSystem(state) {
  return [
    { type: "text", text: `${COACH_SYSTEM}\n\n<guide>\n${GUIDE_TEXT}\n</guide>`, cache_control: { type: "ephemeral", ttl: "1h" } },
    { type: "text", text: `<state>${JSON.stringify(state)}</state>` },
  ];
}
// An article's ref is its title, which can carry a double quote of its own.
const passageOf = (h) => `<p doc="${h.doc}" ref="${String(h.ref).replace(/"/g, "'")}">${h.body}</p>`;

/* What the coach is told about the person. Deliberately a summary rather than the raw
   log: the whole history is far more than the question needs, costs more to send, and
   buries the few facts that matter. */
/* The client holds the supplement catalogue; the Worker only needs the names, so that
   the coach can say "creatine" rather than read out an id. Anything not in here came
   from the user's own list and its name travels with it in plan.suppCustom. */
const SUPP_NAMES = {
  creatine: "creatine monohydrate", multi: "multivitamin",
  caffeine: "caffeine", citrulline: "citrulline malate",
  magnesium: "magnesium or magnesium/potassium", beets: "beets or TMG",
  electrolyte: "electrolytes", zinc: "zinc or ZMA", vitamind: "vitamin D",
  bcomplex: "B complex", fishoil: "fish oil or EFAs",
};
function suppsFor(plan, logs, days) {
  const taking = plan.supps || {};
  const mine = Array.isArray(plan.suppCustom) ? plan.suppCustom : [];
  // An id in neither list is one the catalogue used to carry and no longer does --
  // protein powder, dropped because it is food and already tracked as a macro. Sending
  // it would describe it as the user's own, which it is not, so it is left out.
  const ids = Object.keys(taking).filter((k) =>
    taking[k] && (SUPP_NAMES[k] || mine.some((x) => x && x.id === k)));
  if (!ids.length) return null;
  return ids.map((id) => ({
    name: SUPP_NAMES[id] || (mine.find((x) => x && x.id === id) || {}).name || id,
    // Said so the model does not treat a supplement the user added as book-prescribed.
    fromTheBooks: !!SUPP_NAMES[id],
    daysTakenOfLast: days.filter((d) => (((logs[d] || {}).supps) || {})[id]).length,
  }));
}

const COACH_DAYS = 28;
/* The next seven days as the app scheduled them, sent with the question. The Worker
   cannot run the app's scheduling engine, so without this the coach saw only what was
   logged and chose conditioning on its own, and disagreed with the day's card. Shape
   checked and every string capped: it is the person's own data, but it goes into a
   prompt. */
function cleanAhead(x) {
  if (!x || typeof x !== "object") return null;
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : null);
  const days = (Array.isArray(x.days) ? x.days : []).slice(0, 8).map((d) => {
    if (!d || !realDate(String(d.d || ""))) return null;
    const o = { d: d.d, day: str(d.day, 60) };
    const c = d.cond;
    if (c && typeof c === "object") o.cond = tidy({
      session: str(c.session, 80), kind: str(c.kind, 40), recommended: str(c.recommended, 80),
      picked: c.picked === true ? true : null,
      why: Array.isArray(c.why) ? c.why.slice(0, 4).map((w) => str(w, 240)).filter(Boolean) : null,
    });
    return tidy(o);
  }).filter(Boolean);
  const cluster = (Array.isArray(x.cluster) ? x.cluster : []).slice(0, 8).map((v) => str(v, 80)).filter(Boolean);
  return tidy({ days, cluster, eSession: str(x.eSession, 80) });
}
async function coachState(env, user, today, ahead) {
  // The newest 28 logged days. A day's calories live in the next day's check-in, and the
  // next day of any of these is either among them or not logged yet.
  const [p, logs] = await Promise.all([readPlan(env, user), readLogs(env, user, { last: COACH_DAYS })]);
  const plan = p || {};
  const days = Object.keys(logs).sort().slice(-COACH_DAYS);
  const num = (v) => (v == null || v === "" ? null : +v);
  // Calories are asked for the morning after, so the figure in a day's check-in is
  // what was eaten the day before. Attribute it to the day it covers or every reading
  // is a day out, which matters most for exactly the question it gets asked about.
  const kcalFor = (d) => num(((logs[nextDay(d)] || {}).checkin || {}).kcal);
  const gramsFor = (d) => {
    const c = (logs[nextDay(d)] || {}).checkin || {};
    return tidy({ protein: num(c.proG), carbs: num(c.carbG), fat: num(c.fatG) });
  };

  const recent = days.map((d) => {
    const L = logs[d], c = L.checkin || {}, out = { d };
    if (L.lifts) out.lifts = Object.fromEntries(Object.entries(L.lifts)
      // Sets done, then how each one moved where it was rated: "3 (fast, solid, ground)".
      .map(([k, v]) => {
        const eff = (Array.isArray(v.eff) ? v.eff : []).filter(Boolean);
        const g = v.grinder || eff.includes("ground");
        return [k, (v.sets || []).filter(Boolean).length + (eff.length ? ` (${eff.join(", ")})` : g ? " (grinder)" : "")];
      }));
    if (L.hic) out.cond = { fmt: L.hic.format, mod: L.hic.mod, min: num(L.hic.min), bouts: num(L.hic.rounds) };
    const ate = kcalFor(d), g = gramsFor(d);
    const ck = {
      bodyweight: num(c.bw), kcal: ate, grams: g,
      sleepHours: num(c.sleepH), sleepQuality: num(c.sleepQ), energy: num(c.energy),
      soreness: num(c.soreness), stress: num(c.stress),
      hitProtein: c.protein || null, ate: c.fuel || null,
    };
    for (const k of Object.keys(ck)) if (ck[k] == null) delete ck[k];
    if (Object.keys(ck).length) out.checkin = ck;
    if (L.done) out.done = true;
    return out;
  }).filter((x) => Object.keys(x).length > 1);

  // Bodyweight and intake are logged daily, so hand over what they add up to rather
  // than making the model do arithmetic over 28 rows it may get wrong.
  const bws = days.map((d) => ({ d, v: num((logs[d].checkin || {}).bw) })).filter((x) => x.v != null);
  const kcals = days.map(kcalFor).filter((v) => v != null);
  const gramMean = (k) => {
    const xs = days.map((d) => (gramsFor(d) || {})[k]).filter((v) => v != null);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  };
  const first = bws[0], last = bws[bws.length - 1];
  const span = first && last && last.d !== first.d
    ? (Date.parse(last.d) - Date.parse(first.d)) / 86400000 : 0;
  const bwPerWeek = span > 0 ? Math.round(((last.v - first.v) / span) * 7 * 10) / 10 : null;
  const bw = last ? last.v : (num(plan.bodyweight) ?? null);

  return {
    // The person's own date when the page sent one: in an American evening the server's
    // UTC day is already tomorrow, and "today" and "this week" were a day out.
    today: today || new Date().toISOString().slice(0, 10),
    units: plan.unit || "lb",
    bodyweight: bw,
    bodyweightLoggedOn: last ? last.d : null,
    bodyweightPerWeek: bwPerWeek,
    bodyweightReadings: bws.length,
    kcalMean: kcals.length ? Math.round(kcals.reduce((x, y) => x + y, 0) / kcals.length) : null,
    kcalDaysLogged: kcals.length,
    macroTarget: macroTargetFor(plan, bw),
    macroMean: tidy({ protein: gramMean("protein"), carbs: gramMean("carbs"), fat: gramMean("fat") }),
    supplements: suppsFor(plan, logs, days),
    supplementWindow: days.length,
    template: plan.coachPlan ? "a coach-built plan (see coachPlan)" : plan.stempl || "operator",
    protocol: plan.coachPlan ? null : plan.cproto || "black",
    program: plan.programName || null,
    ...(plan.coachPlan ? { coachPlan: cpBrief(plan.coachPlan) } : {}),
    ...(lineupOf(plan).length ? { lineup: lineupOf(plan) } : {}),
    startMonday: plan.startMonday || null,
    maxes: plan.maxes || {},
    basis: plan.basis === "tm" ? `training max at ${plan.tmPct || 90}%` : "true 1RM",
    goal: plan.goal || null,
    recovery313: !!plan.recovery313,
    // Written once in Setup: what they are training for, and where each lift stalls.
    // Empty strings are dropped so the model is not handed a form to fill in.
    goals: tidy({
      aim: (plan.programGoals || {}).aim || null,
      by: (plan.programGoals || {}).by || null,
      stalls: tidy((plan.programGoals || {}).sticking || {}),
      notes: (plan.programGoals || {}).notes || null,
    }),
    accessorySlots: Object.keys(ASLOT_NAMES),
    recentDays: recent,
    ...(ahead ? { weekAhead: ahead } : {}),
  };
}

function safeParse(s) { try { return JSON.parse(s) } catch { return null } }
/* The coach's reply as JSON, wherever it sits in the text. With tools on, the model can
   write a prose draft before (or between) its searches and the JSON after it; the text
   blocks are joined, so the whole is not JSON. Reported 2026-12-07: the draft rendered
   with the raw JSON pasted under it, and the Apply buttons never appeared. Tries the
   whole text, then without a code fence, then each '{"answer"' from the last back. */
export function replyJson(text) {
  const t = String(text || "").trim();
  const whole = safeParse(t) || safeParse(t.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  if (whole && typeof whole === "object") return whole;
  const end = t.lastIndexOf("}");
  for (let i = t.lastIndexOf("{"); i >= 0 && end > i; i = t.lastIndexOf("{", i - 1)) {
    if (!/^\{\s*"answer"/.test(t.slice(i, i + 40))) continue;
    const o = safeParse(t.slice(i, end + 1));
    if (o && typeof o === "object") return o;
  }
  return null;
}
/* A coach-built plan as the coach reads it back (reported 2026-12-07: the chat could not
   see the plan it had built, lined up for the next Monday, and answered from the Fighter
   program it was replacing). One line a week, so sixteen weeks stay a few thousand
   characters: "W3 Build: Mon Squat day (squat 3x5@75%, bench 3x5@75%); Tue Off; ...". */
const CP_DAYN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function cpBrief(cp) {
  if (!cp || !Array.isArray(cp.weeks)) return null;
  const mv = cp.mv || {};
  const item = (x) => !x ? "" : x.k === "lift" ? `${x.lift}${x.vr ? " (" + x.vr + ")" : ""} ${x.s}x${x.r}@${x.p}%`
    : x.k === "mv" ? `${(mv[x.id] || {}).name || x.id} ${x.s}x${x.r}@${x.p}% of its own max`
    : x.k === "cond" ? `${x.fmt}${x.min ? " " + x.min + " min" : ""}`
    : `${x.name || ""}${x.dose ? " " + x.dose : ""}`;
  const weeks = cp.weeks.slice(0, 26).map((w, i) => `W${i + 1}${w && w.phase ? " " + w.phase : ""}: ` +
    ((w && w.days) || []).map((d, j) => `${CP_DAYN[j]} ${d && Array.isArray(d.items) && d.items.length ? `${d.title || "Session"} (${d.items.map(item).filter(Boolean).join(", ")})` : "Off"}`).join("; "));
  return tidy({ name: cp.name || null, summary: cp.summary || null, weeks: weeks.length, demands: Array.isArray(cp.demands) && cp.demands.length ? cp.demands.map((x) => x.need) : null, plan: weeks.join("\n").slice(0, 16000) });
}
// What is lined up after the current program, in order. Only the first has a start date
// of its own; each after it starts when the one before it ends.
function lineupOf(plan) {
  return (Array.isArray(plan.nextPrograms) ? plan.nextPrograms : []).slice(0, 6).map((it, i) => !it ? null
    : it.off ? { weekOff: true, ...(i === 0 && it.start ? { start: it.start } : {}) }
    : it.coach ? { coachBuilt: cpBrief(it.coach), ...(it.start ? { start: it.start } : {}) }
    : tidy({ template: it.stempl || null, protocol: it.cproto || null, cycles: it.cycles || null, start: it.start || null })).filter(Boolean);
}
function safeDecode(s) { try { return decodeURIComponent(s) } catch { return "" } }
function nextDay(d) { return new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10) }
// Drop empty values rather than sending a shape full of nulls, which reads to a model
// as "this was asked and left blank" instead of "this was never asked".
function tidy(o) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (v == null || v === "" || (typeof v === "object" && !Object.keys(v).length)) continue;
    out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}
/* The macro target, worked out the same way the app's own card works it out.

   Duplicated on purpose and guarded by a test: the Worker cannot import the app
   bundle, and sending the model the inputs and a formula to apply would be asking it
   to do arithmetic that has to be right. `test/api.test.js` asserts these multipliers
   against the app's MACRO constant, so the two cannot drift apart quietly.

   Building is the book's formula (TB III p.108). Losing and holding are the app's own
   and are labelled as such here too, because the coach should not present our numbers
   as the book's. */
const MACRO_W = {
  gain:     { src: "tb3",  p: 1.3, c: 2,    f: 0.5 },
  lose:     { src: "ours", p: 1.1, c: null, f: 0.4 },
  maintain: { src: "ours", p: 1.0, c: null, f: 0.4 },
};
const MACRO_STEP_W = 500;
function macroTargetFor(plan, bw) {
  if (!bw) return null;
  const g = MACRO_W[plan.goal] ? plan.goal : "maintain";
  const M = MACRO_W[g], r = (n) => Math.round(n / 5) * 5;
  const own = +plan.proteinPerLb > 0 ? +plan.proteinPerLb : null;
  const bump = +plan.macroBump || 0;
  if (g === "gain") {
    const k = 1 + (bump * MACRO_STEP_W) / (bw * (M.p * 4 + M.c * 4 + M.f * 9));
    const P = r(bw * (own || M.p) * k), C = r(bw * M.c * k), F = r(bw * M.f * k);
    return { protein: P, carbs: C, fat: F, kcal: P * 4 + C * 4 + F * 9, from: "Tactical Barbell III", goal: g };
  }
  // Losing and holding start from a calorie figure the Worker does not have, so only
  // the parts that come off bodyweight are sent. Saying less is better than guessing.
  return { protein: r(bw * (own || M.p)), fatFloor: r(bw * M.f), from: "the app's own", goal: g,
    note: "carbohydrate fills the rest of the calorie target; the app computes that from measured burn" };
}

/* The accessory slots the app actually has. Sent so that a suggestion for a sticking
   point names something the person can switch on in Setup, rather than a movement the
   app has never heard of. */
const ASLOT_NAMES = { pchain: "posterior chain", spress: "shoulder press", hpull: "horizontal pull",
  pullup: "pull-up", delts: "delts", rdelt: "rear delts", sleg: "single leg", core: "core",
  biceps: "biceps", triceps: "triceps", carry: "carry" };

// Calls this calendar month, which is what the cap is measured against.
async function coachUsed(env, user) {
  const since = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);
  // A debrief is a call like any other and counts against the same cap.
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM coach_log WHERE user = ?1 AND asked_at >= ?2 AND ok = 1)
          + (SELECT COUNT(*) FROM coach_debrief WHERE user = ?1 AND created_at >= ?2)
          + (SELECT COUNT(*) FROM coach_fill WHERE user = ?1 AND at >= ?2 AND ok = 1) AS n`
  ).bind(user, since).first();
  return (row && row.n) || 0;
}

// Failed calls this calendar month that got as far as the model, and so cost something.
async function coachFailed(env, user) {
  const since = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM coach_log WHERE user = ?1 AND asked_at >= ?2 AND ok = 0 AND tokens_in > 0)
          + (SELECT COUNT(*) FROM coach_fill WHERE user = ?1 AND at >= ?2 AND ok = 0 AND tokens_in > 0) AS n`
  ).bind(user, since).first();
  return (row && row.n) || 0;
}

async function askCoach(request, env, user) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The coach is not configured. Set ANTHROPIC_API_KEY." }, 503);

  const body = await request.json().catch(() => ({}));
  const q = String(body.q || "").trim().slice(0, COACH_MAX_Q);
  if (!q) return json({ error: "Ask something." }, 400);

  const used = await coachUsed(env, user);
  if (used >= COACH_CAP) return json({ error: `That is ${COACH_CAP} questions this month, which is the cap. It resets on the 1st.` }, 429);
  // A failed answer is not counted against the person, and that stays true. But one that
  // reached the model was still paid for, so a question that fails every time cannot be
  // retried without end: failures get a ceiling of their own, the same size.
  if ((await coachFailed(env, user)) >= COACH_CAP) return json({ error: "Too many answers have failed this month, so the coach is paused until the 1st. That is a fault on our side, not a count against you." }, 429);

  // One continuous conversation since 3.90, by request: no topics to start or choose.
  // The column stays, and new rows share the empty thread the pre-thread rows have.
  const thread = "";

  // Taken only if it is a real date within a day of the server's, which is as far as a
  // time zone can put it; anything else falls back to UTC.
  const said = String(body.today || "");
  const today = realDate(said) && Math.abs(Date.parse(said) - Date.now()) < 2 * 86400000 ? said : undefined;

  const [state, lib, art] = await Promise.all([
    coachState(env, user, today, cleanAhead(body.ahead)),
    libSearch(env, ftsQuery(q), 8),
    libSearch(env, ftsQuery(q), 4, "articles"),
  ]);
  const passages = (lib.hits || []).map(passageOf).join("\n");
  const articles = (art.hits || []).map(passageOf).join("\n");

  // Earlier turns carry only what was said. The state goes in the system block, where
  // it is sent once rather than once per turn of history, and the passages go with the
  // question they were retrieved for.
  const prior = await coachTurns(env, user);
  const messages = [];
  const day0 = today || new Date().toISOString().slice(0, 10);
  for (const t of prior) {
    // An earlier day's question says when it was asked, or its "today" reads as today's.
    const on = new Date(+t.asked_at || 0).toISOString().slice(0, 10);
    messages.push({ role: "user", content: on !== day0 && t.asked_at ? `(Asked on ${on}.) ${t.question}` : t.question });
    if (t.answer) messages.push({ role: "assistant", content: t.answer });
  }
  messages.push({
    role: "user",
    content: `<library>${passages || "(nothing in the books matched this question)"}</library>\n` +
      `<articles>${articles || "(no MTI article matched this question)"}</articles>\n\n${q}`,
  });
  const payload = {
    model: COACH_MODEL,
    max_tokens: 2600,
    system: coachSystem(state),
    messages,
    // Both always offered, never asked for. The books are the authority and the model
    // is told to search them itself when the passages that came with the question do
    // not answer it, and to reach for the web only when the books do not cover it --
    // judgements it can make per question and the person could not make in advance.
    tools: [LIB_TOOL, ARTICLE_TOOL, WEB_TOOL],
  };

  const id = crypto.randomUUID();
  // The citations are our own retrieval, not the model's claim: what came with the
  // question, then whatever its searches turned up, in the order they were read. An
  // article split into several passages is one citation.
  const cites = [];
  const cite = (h) => { if (!cites.some((c) => c.doc === h.doc && c.ref === h.ref)) cites.push({ doc: h.doc, ref: h.ref }) };
  for (const h of (lib.hits || []).concat(art.hits || [])) cite(h);
  const usage = { input_tokens: 0, output_tokens: 0 };
  let data, stop, searches = 0;
  // One call, or a few: each round the model may search the books and get the
  // passages back as a tool result. The last allowed round is sent with tools off, so
  // the loop always ends in an answer rather than another question.
  // A paused web search is counted on its own. It used to spend one of the search
  // rounds, so a pause and then three book searches left the loop on a tool call the
  // model had not been told to stop making, and the person got "replied with nothing".
  for (let round = 0, pauses = 0; ;) {
    let res;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(payload),
      });
      data = await res.json();
    } catch (e) {
      await logCoach(env, { id, user, q, answer: "", cites: [], model: COACH_MODEL, ti: usage.input_tokens, to: usage.output_tokens, ok: 0, thread });
      return json({ error: "Could not reach the coach. Try again." }, 502);
    }
    if (!res.ok) {
      await logCoach(env, { id, user, q, answer: "", cites: [], model: COACH_MODEL, ti: usage.input_tokens, to: usage.output_tokens, ok: 0, thread });
      // The upstream message can carry the key's own details, so it is logged, not returned.
      return json({ error: data && data.error && data.error.type === "rate_limit_error"
        ? "The coach is rate limited just now. Try again in a minute."
        : "The coach could not answer that one." }, 502);
    }
    const u = data.usage || {};
    usage.input_tokens += u.input_tokens || 0; usage.output_tokens += u.output_tokens || 0;
    stop = data.stop_reason || "";
    const asks = (data.content || []).filter((c) => c.type === "tool_use" && (c.name === LIB_TOOL.name || c.name === ARTICLE_TOOL.name));
    if (stop === "tool_use" && asks.length && round < COACH_SEARCHES) {
      // The whole reply goes back as the assistant turn, thinking blocks included,
      // then one result per search. Nothing found is an answer too, not an error.
      messages.push({ role: "assistant", content: data.content });
      const results = [];
      for (const t of asks) {
        const inArticles = t.name === ARTICLE_TOOL.name;
        const r = await libSearch(env, ftsQuery(String((t.input || {}).query || "")), 6, inArticles ? "articles" : "books");
        searches++;
        for (const h of r.hits || []) cite(h);
        results.push({ type: "tool_result", tool_use_id: t.id,
          content: (r.hits || []).length ? r.hits.map(passageOf).join("\n")
            : `Nothing in the ${inArticles ? "articles" : "books"} matched those words. Try others, or answer from what you have.` });
      }
      messages.push({ role: "user", content: results });
      if (round === COACH_SEARCHES - 1) payload.tool_choice = { type: "none" };
      round++;
      continue;
    }
    // A web search that ran long: the API hands the turn back to be continued.
    if (stop === "pause_turn" && pauses < COACH_PAUSES) { pauses++; messages.push({ role: "assistant", content: data.content }); continue; }
    break;
  }

  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
  const parsed = replyJson(text) || {};
  // Three chances at an answer: the JSON field, then whatever text came back, then
  // nothing -- and nothing is an error, not an empty card. The citations come from our
  // own retrieval, so they render whether or not the model said anything, which is how
  // a blank answer managed to look like a successful reply.
  // Falling back to the raw text is for a model that answered in prose. Text that was
  // meant to be JSON and got cut off is not prose, and showing `{"answer":"` as the
  // answer is worse than admitting nothing came back.
  const looksJson = /^\s*[`{]/.test(text);
  const answer = String(parsed.answer || "").trim() || (looksJson ? "" : text);
  cites.splice(12);

  if (!answer) {
    await logCoach(env, { id, user, q, answer: "", cites, model: data.model || COACH_MODEL,
      ti: usage.input_tokens, to: usage.output_tokens, ok: 0, stop, thread });
    return json({ error: stop === "max_tokens"
      ? "The answer ran past its length limit before any of it came back. Ask for something narrower and it will fit."
      : "The coach replied with nothing. Ask again \u2014 that one is on us, and it has not been counted." }, 502);
  }

  await logCoach(env, { id, user, q, answer, cites, model: data.model || COACH_MODEL,
    ti: usage.input_tokens, to: usage.output_tokens, ok: 1, stop, thread });

  return json({
    id,
    answer,
    searches,
    // A truncated answer is still worth reading, but say so rather than letting it
    // trail off mid-sentence as though that were the whole thought.
    truncated: stop === "max_tokens" || undefined,
    suggestions: cleanSuggestions(parsed.suggestions, 6),
    cites,
    used: used + 1,
    cap: COACH_CAP,
  }, 200, { "cache-control": "no-store" });
}

/* The program chooser, filled in from a goal in the person's own words: step 5 of the
   chooser, and asked for again on 2026-11-15 ("describe something like a backcountry
   ski trip, big hiking trip"). The model only sorts the words into the chooser's
   answers, quoting the words each came from; the page's recommendProgram makes the
   pick, so the pick is still the books', cited and testable, and works without this.
   One call against a fixed schema at low effort: sorting, not advice. Every answer it
   gives has to quote the person's own words, or it is dropped as unknown. */
const FILL_Q = {
  cond: ["yes", "no"], goal: ["general", "endurance", "run", "size", "minimal"], days: ["2", "3", "4"],
  other: ["no", "yes"], exp: ["new", "some", "advanced"], barbell: ["yes", "no"], bb: ["no", "yes"], older: ["no", "yes"],
};
const FILL_EVENTS = ["none", "race", "event", "size", "strength"];
const FILL_MAX = 1200;
const FILL_SYSTEM = `You read what someone wants from their training and fill in a program chooser's questions from it. You do not recommend a program; the app does that from your answers, by the books (Tactical Barbell, Mountain Tactical Institute).

For each question give a value and the exact words from their text it comes from, copied character for character. If their text does not say or clearly imply the answer, the value is "unknown" and the quote is "". Do not guess from what is typical.

Questions:
- cond: "no" only if they want lifting with no conditioning; "yes" if they want any endurance, running, hiking or fitness.
- goal: "endurance" for long days on foot or skis and anything like them: hiking and backpacking trips, rucking, mountaineering, ski touring and backcountry skiing, adventure races, selection, expeditions, a long trek. "run" for a running race or getting faster at running. "size" for putting on muscle. "minimal" for the least time possible. "general" for all-round fitness with no one aim.
- days: lifting days a week, only if they say or clearly imply a number.
- other: "yes" if they already do something else hard every week: a fight gym, a team sport, climbing, a physical job.
- exp: barbell experience. "new" for little or none, "some", "advanced" for years of serious lifting.
- barbell: "no" only if they say they have no barbell or gym.
- bb: "yes" only if they say they have done Tactical Barbell's Base Building.
- older: "yes" if they are 40 or older, "no" if younger.

event: the one thing on a date they are training for, if there is one. kind "race" for a running race from 5K to 10K; "event" for a trip, an expedition, selection, a test or any other day they have to be ready for, including a hiking or ski trip; "size" for a size goal by a date; "strength" for a strength test by a date; "none" if there is no date. date is YYYY-MM-DD: the day if they give one, the first of the month if they give only a month, worked out from today's date (given below) and always in the future; "" if there is no date. quote is the words that give the date.

summary: one plain sentence saying what they are training for, in their terms.`;
const FILL_SCHEMA = (() => {
  const ans = (opts) => ({ type: "object", properties: { value: { type: "string", enum: [...opts, "unknown"] }, quote: { type: "string" } },
    required: ["value", "quote"], additionalProperties: false });
  return {
    type: "object",
    properties: {
      answers: { type: "object", properties: Object.fromEntries(Object.entries(FILL_Q).map(([k, o]) => [k, ans(o)])),
        required: Object.keys(FILL_Q), additionalProperties: false },
      event: { type: "object", properties: { kind: { type: "string", enum: FILL_EVENTS }, date: { type: "string" }, quote: { type: "string" } },
        required: ["kind", "date", "quote"], additionalProperties: false },
      summary: { type: "string" },
    },
    required: ["answers", "event", "summary"], additionalProperties: false,
  };
})();
// What the page is handed: only answers that are allowed values and quote the person,
// and a date only when it is a real one ahead of today and within three years.
function cleanFill(raw, aim, today) {
  const low = aim.toLowerCase(), said = (q) => typeof q === "string" && q.trim().length > 1 && low.includes(q.trim().toLowerCase());
  const answers = {};
  for (const [k, opts] of Object.entries(FILL_Q)) {
    const x = ((raw || {}).answers || {})[k] || {};
    if (opts.includes(x.value) && said(x.quote)) answers[k] = { v: x.value, quote: x.quote.trim() };
  }
  const e = (raw || {}).event || {};
  const event = FILL_EVENTS.includes(e.kind) && e.kind !== "none" && realDate(e.date) && e.date > today &&
    Date.parse(e.date) - Date.parse(today) < 3 * 366 * 86400000 ? { kind: e.kind, date: e.date, quote: said(e.quote) ? e.quote.trim() : "" } : null;
  return { answers, event, summary: String((raw || {}).summary || "").trim().slice(0, 300) };
}
async function fillChooser(request, env, user) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The coach is not configured. Set ANTHROPIC_API_KEY." }, 503);
  const body = await request.json().catch(() => ({}));
  const aim = String(body.aim || "").trim().slice(0, FILL_MAX);
  if (!aim) return json({ error: "Say what you are training for." }, 400);
  const used = await coachUsed(env, user);
  if (used >= COACH_CAP) return json({ error: `That is ${COACH_CAP} coach calls this month, which is the cap. It resets on the 1st.` }, 429);
  if ((await coachFailed(env, user)) >= COACH_CAP) return json({ error: "Too many coach calls have failed this month, so the coach is paused until the 1st." }, 429);
  const said = String(body.today || "");
  const today = realDate(said) && Math.abs(Date.parse(said) - Date.now()) < 2 * 86400000 ? said : new Date().toISOString().slice(0, 10);

  const id = crypto.randomUUID();
  const log = (ok, result, data) => env.DB.prepare(
    `INSERT INTO coach_fill (id, user, at, aim, result, model, tokens_in, tokens_out, ok)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
  ).bind(id, user, Date.now(), aim, JSON.stringify(result || {}), (data && data.model) || COACH_MODEL,
    ((data && data.usage) || {}).input_tokens || 0, ((data && data.usage) || {}).output_tokens || 0, ok).run();
  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: COACH_MODEL,
        max_tokens: 2000,
        system: FILL_SYSTEM,
        output_config: { effort: "low", format: { type: "json_schema", schema: FILL_SCHEMA } },
        messages: [{ role: "user", content: `Today is ${today}.\n\n<goal>${aim}</goal>` }],
      }),
    });
  } catch { return json({ error: "The coach could not be reached. Try again." }, 502) }
  if (!res.ok) return json({ error: "The coach could not be reached. Try again." }, 502);
  const data = await res.json();
  if (data.stop_reason === "refusal" || data.stop_reason === "max_tokens") {
    await log(0, null, data);
    return json({ error: "That goal could not be read. Answer the questions yourself, or try putting it another way." }, 502);
  }
  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  const parsed = safeParse(text);
  if (!parsed) { await log(0, null, data); return json({ error: "That goal could not be read. Try again." }, 502) }
  const out = cleanFill(parsed, aim, today);
  await log(1, out, data);
  return json({ ...out, used: used + 1, cap: COACH_CAP }, 200, { "cache-control": "no-store" });
}

/* Swaps that make a conditioning cluster suit a goal in the person's words: the coach's
   half of "Both" (2026-11-15). The books' rules have already picked the cluster; this
   only proposes changes, from sessions the page says they have the kit for, each quoting
   the goal it serves. The page shows them one by one to take or leave. The session list
   comes from the page because the catalog is the page's; the server checks every swap
   against it, so nothing outside it can come back. */
const SW_MAX = 3;
const SW_SYSTEM = `You suggest changes to a conditioning cluster so it suits what someone is training for. The cluster was picked by Tactical Barbell's rules: two or three HIC sessions and one E (easy, steady) session, kept until each can be done at its Advanced version (TB II p187), with aerobic/anaerobic and general conditioning both (TB II p112).

Suggest at most ${SW_MAX} swaps, and none if the cluster already suits the goal. Each swap takes one session out of the cluster and puts one candidate in:
- "out" is a key from the current cluster; "in" is a key from the candidates. An E session swaps only for an E candidate; a HIC only for a HIC candidate (aerobic/anaerobic, AA, or general conditioning, GC).
- Keep the mix: after your swaps the HICs must still include at least one AA and at least one GC.
- "quote" is the exact words of their goal that the swap serves, copied character for character.
- "why" is one or two plain sentences on what the new session does for that goal. If a passage in <articles> or <library> supports it, say what it says and name it; otherwise say it is your judgement. Do not invent studies or page numbers.

note: one plain sentence on the cluster as a whole for this goal, or "" if there is nothing to add.`;
async function suggestSessions(request, env, user) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The coach is not configured. Set ANTHROPIC_API_KEY." }, 503);
  const body = await request.json().catch(() => ({}));
  const aim = String(body.aim || "").trim().slice(0, FILL_MAX);
  if (!aim) return json({ error: "Say what you are training for first." }, 400);
  const key = (s) => /^[a-z0-9]{1,24}$/.test(String(s)) ? String(s) : null;
  const cats = ["AA", "GC", "E"];
  const cand = (Array.isArray(body.candidates) ? body.candidates : []).slice(0, 120)
    .map((c) => ({ k: key(c && c.k), name: String((c && c.name) || "").slice(0, 80), cat: c && c.cat, about: String((c && c.about) || "").slice(0, 220) }))
    .filter((c) => c.k && cats.includes(c.cat));
  const cur = (Array.isArray(body.cluster) ? body.cluster : []).slice(0, 4)
    .map((c) => ({ k: key(c && c.k), name: String((c && c.name) || "").slice(0, 80), cat: c && c.cat }))
    .filter((c) => c.k && cats.includes(c.cat));
  if (!cur.length || !cand.length) return json({ error: "There is no cluster to change." }, 400);
  const used = await coachUsed(env, user);
  if (used >= COACH_CAP) return json({ error: `That is ${COACH_CAP} coach calls this month, which is the cap. It resets on the 1st.` }, 429);
  if ((await coachFailed(env, user)) >= COACH_CAP) return json({ error: "Too many coach calls have failed this month, so the coach is paused until the 1st." }, 429);

  const [lib, art] = await Promise.all([libSearch(env, ftsQuery(aim), 4), libSearch(env, ftsQuery(aim), 6, "articles")]);
  const line = (c) => `${c.k} | ${c.cat} | ${c.name}${c.about ? " | " + c.about : ""}`;
  const content = `<goal>${aim}</goal>\n\n<cluster>\n${cur.map(line).join("\n")}\n</cluster>\n\n<candidates>\n${cand.map(line).join("\n")}\n</candidates>\n\n` +
    `<library>${(lib.hits || []).map(passageOf).join("\n") || "(nothing in the books matched)"}</library>\n<articles>${(art.hits || []).map(passageOf).join("\n") || "(no MTI article matched)"}</articles>`;
  const schema = {
    type: "object",
    properties: {
      swaps: { type: "array", items: { type: "object", properties: {
        out: { type: "string", enum: cur.map((c) => c.k) }, in: { type: "string", enum: cand.map((c) => c.k) },
        quote: { type: "string" }, why: { type: "string" } }, required: ["out", "in", "quote", "why"], additionalProperties: false } },
      note: { type: "string" },
    },
    required: ["swaps", "note"], additionalProperties: false,
  };
  const id = crypto.randomUUID();
  const log = (ok, result, data) => env.DB.prepare(
    `INSERT INTO coach_fill (id, user, at, aim, result, model, tokens_in, tokens_out, ok)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
  ).bind(id, user, Date.now(), aim, JSON.stringify(result || {}), (data && data.model) || COACH_MODEL,
    ((data && data.usage) || {}).input_tokens || 0, ((data && data.usage) || {}).output_tokens || 0, ok).run();
  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: COACH_MODEL, max_tokens: 3000, system: SW_SYSTEM,
        output_config: { effort: "medium", format: { type: "json_schema", schema } },
        messages: [{ role: "user", content }] }),
    });
  } catch { return json({ error: "The coach could not be reached. Try again." }, 502) }
  if (!res.ok) return json({ error: "The coach could not be reached. Try again." }, 502);
  const data = await res.json();
  const parsed = data.stop_reason === "refusal" || data.stop_reason === "max_tokens" ? null
    : safeParse((data.content || []).filter((c) => c.type === "text").map((c) => c.text).join(""));
  if (!parsed) { await log(0, null, data); return json({ error: "The coach could not suggest anything for that goal. Try again." }, 502) }
  // Every swap checked: a real key on each side, the same kind, each session used once,
  // the goal really quoted, and the mix kept.
  const low = aim.toLowerCase(), catOf = new Map([...cur, ...cand].map((c) => [c.k, c.cat])), out = [], took = new Set();
  const hics = cur.filter((c) => c.cat !== "E"), has = (k) => hics.some((c) => c.cat === k);
  const mixOk = (ws) => { const cs = hics.map((c) => { const w = ws.find((x) => x.out === c.k); return w ? catOf.get(w.in) : c.cat });
    return (!has("AA") || cs.includes("AA")) && (!has("GC") || cs.includes("GC")) };
  for (const s of (Array.isArray(parsed.swaps) ? parsed.swaps : [])) {
    const a = catOf.get(s.out), b = catOf.get(s.in);
    if (!cur.some((c) => c.k === s.out) || !cand.some((c) => c.k === s.in) || took.has(s.out) || took.has(s.in)) continue;
    if ((a === "E") !== (b === "E")) continue;
    const q = String(s.quote || "").trim();
    if (q.length < 2 || !low.includes(q.toLowerCase())) continue;
    // Taken alone or with the ones before it, since the page lets each be taken alone.
    if (a !== "E" && !(mixOk([s]) && mixOk([...out, s]))) continue;
    out.push({ out: s.out, in: s.in, quote: q, why: String(s.why || "").trim().slice(0, 500) });
    took.add(s.out); took.add(s.in);
    if (out.length >= SW_MAX) break;
  }
  const result = { kind: "sessions", swaps: out, note: String(parsed.note || "").trim().slice(0, 300),
    cites: [...(lib.hits || []), ...(art.hits || [])].map((h) => ({ doc: h.doc, ref: h.ref })) };
  await log(1, result, data);
  return json({ ...result, used: used + 1, cap: COACH_CAP }, 200, { "cache-control": "no-store" });
}

/* Coach-built plans (asked 2026-12-07): "allow the coach to build a custom plan for a user
   using all of the information available (tactical barbell, MTI, westside, etc.) ... The
   user can describe their goals and their coach tailors a plan. The coach can ask any
   additional questions required and then ask the user for feedback on the plan before
   making it active."

   One endpoint for every step of that conversation. The page sends the goal, the talk so
   far (the coach's questions and the person's answers and feedback), the last draft if
   there is one, and what the app can run: the lifts with their variants and maxes, the
   conditioning sessions, and the book programs it already schedules. The coach answers
   in one of three ways:
     ask    up to four questions it needs answered first
     book   a built-in program already fits, so it says which rather than writing a
            near-copy of it (Jon agreed 2026-12-07)
     plan   a plan, day by day, in the app's terms (see 04g-coach-plan.js)
   It can search the books and MTI (articles and member plans) first, as the coach does.
   Nothing it writes is made active here: the page shows the draft, takes feedback, and
   the person makes it active.

   A plan is long to write, so the reply can take a few minutes. The response is a stream
   that sends a space every five seconds, from the first moment, until the JSON is ready, which keeps a phone's
   connection open; leading whitespace is still valid JSON. Errors therefore come back
   as {error} with a 200. */
const CP_WEEKS = 16, CP_TALK = 16, CP_SEARCHES = 4;
const CP_SYSTEM = `You are a strength and conditioning coach writing a training plan for one person, inside their own training app. You work in the Tactical Barbell system, and you also draw on Mountain Tactical Institute (articles and member training plans), Westside Barbell and Steve House's Training for the New Alpinism and Training for the Uphill Athlete.

First, work out what the goal demands of the body. Asked 2026-12-07: the coach should use the mountain books "to determine the physical skills needed for the user described goals". For an activity in the mountains or the field -- backcountry skiing, mountaineering, hiking, backpacking, a long hunt, a selection course -- search how it is actually done: the hours on foot and the vertical in a day, the pack weight, the terrain and snow, the technical moves (kick steps, skinning and kick turns, front-pointing, carrying skis, self-arrest, crevasse rescue, scrambling), the cold and altitude, and what fatigue costs out there. The mountain books (foth Freedom of the Hills, tcmm the Army's Military Mountaineering, atps the Army's Survival manual, saat Staying Alive in Avalanche Terrain, nols NOLS Wilderness Medicine) describe the activity; the training books say how to build for it. Turn that into three to six physical demands in "demands" -- each a quality to train (e.g. "Aerobic endurance for 5 to 7 hours of skinning", "Eccentric leg strength for descents on tired legs", "Carrying 35 to 45 lb uphill", "Grip and shoulder endurance for ice tools") with one sentence of why, from the source, and the source -- and then build the plan so every demand is trained, most of all the ones the person is furthest from. Skills that are learned, not trained (avalanche rescue, crevasse rescue, navigation), are not demands; if one matters, say in "message" that it takes a course or practice, not this plan.

Sources, in order of authority:
1. The Tactical Barbell books (tb1, tb2, tb3, aa). Where a source disagrees with them, follow the book.
2. Westside Barbell Book of Methods (wsbb), for max effort and dynamic effort work, special exercises and GPP. Training for the New Alpinism (tna) and Training for the Uphill Athlete (uha), for mountain and endurance goals: the aerobic base, aerobic threshold work, muscular endurance and periodizing toward an objective.
3. MTI's member plans (mtip) and articles (mti). A plan's weeks are a strong template for event-specific training (selection, rucking, mountain sports, a fitness test).
4. The mountain books (foth, tcmm, atps, saat, nols), for what the activity asks of the body -- not for loads or sets.
Search them with search_library and search_articles before you write: read the program or plan you are adapting. Cite what you used in each day's "src" (e.g. "TB2 p88", "mtip Busy Operator II · Week 3", "wsbb p41", "uha p212"); write "Coach" for your own judgment. Never invent page numbers.

How to answer, as "mode":
- "ask": you need to know something before you can write a good plan (days available, equipment, injuries, event date, current fitness). Up to four short questions, each with a few likely answers in "options". Ask only what changes the plan, and only once: if the talk already answers it, do not ask again.
- "book": one of the programs in <books> already fits as written. Name its key in "book" and say why in "message". Do not write a plan that is a near-copy of a book program.
- "plan": write the plan.

The plan, in the app's terms. Every week has exactly seven days, Monday first; a rest day is null. Each day has a short title, an optional one-line note, a src, and items:
- {"k":"lift"} one of the app's lifts (the keys in <lifts>), as sets "s" × reps "r" at "p" percent of the person's max. "vr" is a variant key from that lift's list, or "" for the lift as is. A variant's weight is worked out from the main lift's max, so still give the percentage of the variant's own max. Each lift at most once a day.
- {"k":"cond"} one of the app's conditioning sessions (the keys in <sessions>), with "min" minutes if the duration matters (0 otherwise) and a note for anything specific (load, pace, terrain).
- {"k":"mv"} a loaded movement the app keeps no max for (power clean, trap bar deadlift, sled drag, kettlebell swing, ...), as s × r at p percent of its own max. Declare each in "movements" with a short lowercase id (letters and digits) and its name. The person will enter that max or test it on the first session that has it.
- {"k":"txt"} anything else: drills, mobility, bodyweight circuits, rucks, accessories with no percentage. "name", "dose" (e.g. "3 × 10", "6 mi"), "note".
Loads are always percentages of a max, never pounds, RPE or "heavy". Where a source prescribes load another way, convert it ("hard but doable for 5" is about 80%; RPE 8 for 3 is about 85%).
Prefer the app's lifts and sessions over written items whenever one fits, so the app can work out weights and run timers.
At most ${CP_WEEKS} weeks. Write every week out; do not write "repeat week 2". Build in deloads or tapers the way the source does. Fit the days they said they have.

"message" is what you say to the person: for "plan", two to four plain sentences on how the plan is built and why, and, if you are revising, what you changed. Then ask for their feedback. For "ask", a sentence of context.`;

function cpSchema(liftKeys, varKeys, fmtKeys, bookKeys) {
  const S = (x) => ({ type: "string", ...(x || {}) }), I = { type: "integer" }, N = { type: "number" };
  const obj = (props) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });
  const item = { anyOf: [
    obj({ k: { type: "string", const: "lift" }, lift: S({ enum: liftKeys }), vr: S({ enum: ["", ...varKeys] }), s: I, r: I, p: N, note: S() }),
    obj({ k: { type: "string", const: "cond" }, fmt: S({ enum: fmtKeys }), min: I, note: S() }),
    obj({ k: { type: "string", const: "mv" }, id: S(), s: I, r: I, p: N, note: S() }),
    obj({ k: { type: "string", const: "txt" }, name: S(), dose: S(), note: S() }),
  ] };
  const day = { anyOf: [{ type: "null" }, obj({ title: S(), note: S(), src: S(), items: { type: "array", items: item } })] };
  return obj({
    mode: S({ enum: ["ask", "book", "plan"] }),
    message: S(),
    questions: { type: "array", items: obj({ q: S(), options: { type: "array", items: S() } }) },
    book: S({ enum: ["", ...bookKeys] }),
    plan: obj({
      name: S(), summary: S(),
      weeks: { type: "array", items: obj({ phase: S(), days: { type: "array", items: day } }) },
      movements: { type: "array", items: obj({ id: S(), name: S() }) },
      demands: { type: "array", items: obj({ need: S(), why: S(), src: S() }) },
    }),
  });
}
const cpKey = (s) => /^[a-z][a-z0-9]{0,23}$/.test(String(s)) ? String(s) : null;
const cpStr = (s, n) => String(s == null ? "" : s).trim().slice(0, n);
/* The model's plan in the stored shape, with what the schema cannot say checked here:
   seven days a week, movements declared, numbers in range. Problems are returned so one
   repair round can be asked for; the page checks again (cpCheck) before it is used. */
function cpClean(raw, ok) {
  const errs = [], P = raw || {};
  const mv = {};
  for (const m of (Array.isArray(P.movements) ? P.movements : []).slice(0, 20)) { const id = cpKey(m && m.id); if (id && cpStr(m.name, 60)) mv[id] = { name: cpStr(m.name, 60) } }
  const W = (Array.isArray(P.weeks) ? P.weeks : []).slice(0, CP_WEEKS);
  if (!W.length) errs.push("The plan has no weeks.");
  const int = (x, lo, hi) => Number.isInteger(+x) && +x >= lo && +x <= hi;
  const weeks = W.map((w, wi) => {
    const D = Array.isArray(w && w.days) ? w.days : [];
    if (D.length !== 7) errs.push(`Week ${wi + 1} has ${D.length} days; it needs exactly 7, Monday first, null for rest.`);
    const days = Array.from({ length: 7 }, (_, di) => {
      const d = D[di]; if (!d || !Array.isArray(d.items) || !d.items.length) return null;
      const at = `Week ${wi + 1} day ${di + 1}`, seen = new Set();
      const items = d.items.slice(0, 12).map((it) => {
        if (!it) return null;
        if (it.k === "lift") {
          if (!ok.lift.has(it.lift)) { errs.push(`${at}: "${it.lift}" is not one of the lifts.`); return null }
          if (seen.has(it.lift)) { errs.push(`${at}: ${it.lift} twice in one day; make the second a txt item.`); return null }
          seen.add(it.lift);
          if (it.vr && !(ok.vars[it.lift] || []).includes(it.vr)) errs.push(`${at}: "${it.vr}" is not a variant of ${it.lift}.`);
          if (!int(it.s, 1, 30) || !int(it.r, 1, 30) || !(+it.p > 0 && +it.p <= 110)) errs.push(`${at}: ${it.lift} needs sets and reps from 1 to 30 and a percentage up to 110.`);
          return { k: "lift", lift: it.lift, ...(it.vr ? { vr: it.vr } : {}), s: +it.s, r: +it.r, p: Math.round(+it.p * 10) / 10, ...(cpStr(it.note, 200) ? { note: cpStr(it.note, 200) } : {}) };
        }
        if (it.k === "cond") {
          if (!ok.fmt.has(it.fmt)) { errs.push(`${at}: "${it.fmt}" is not one of the sessions.`); return null }
          return { k: "cond", fmt: it.fmt, ...(int(it.min, 1, 600) ? { min: +it.min } : {}), ...(cpStr(it.note, 200) ? { note: cpStr(it.note, 200) } : {}) };
        }
        if (it.k === "mv") {
          if (!mv[it.id]) errs.push(`${at}: movement "${it.id}" is not declared in movements.`);
          if (!int(it.s, 1, 30) || !int(it.r, 1, 30) || !(+it.p > 0 && +it.p <= 110)) errs.push(`${at}: ${it.id} needs sets and reps from 1 to 30 and a percentage up to 110.`);
          return { k: "mv", id: String(it.id), s: +it.s, r: +it.r, p: Math.round(+it.p * 10) / 10, ...(cpStr(it.note, 200) ? { note: cpStr(it.note, 200) } : {}) };
        }
        if (it.k === "txt" && cpStr(it.name, 100)) return { k: "txt", name: cpStr(it.name, 100), ...(cpStr(it.dose, 60) ? { dose: cpStr(it.dose, 60) } : {}), ...(cpStr(it.note, 200) ? { note: cpStr(it.note, 200) } : {}) };
        return null;
      }).filter(Boolean);
      return items.length ? { title: cpStr(d.title, 40), ...(cpStr(d.note, 240) ? { note: cpStr(d.note, 240) } : {}), ...(cpStr(d.src, 120) ? { src: cpStr(d.src, 120) } : {}), items } : null;
    });
    return { phase: cpStr(w && w.phase, 30), days };
  });
  if (!cpStr(P.name, 60)) errs.push("The plan has no name.");
  const demands = (Array.isArray(P.demands) ? P.demands : []).slice(0, 8)
    .map((x) => ({ need: cpStr(x && x.need, 120), why: cpStr(x && x.why, 300), src: cpStr(x && x.src, 120) })).filter((x) => x.need);
  return { plan: { v: 1, name: cpStr(P.name, 60), summary: cpStr(P.summary, 400), weeks, mv, ...(demands.length ? { demands } : {}) }, errs: [...new Set(errs)].slice(0, 15) };
}
function cpLines(body) {
  const lifts = (Array.isArray(body.lifts) ? body.lifts : []).slice(0, 8).map((l) => ({
    k: cpKey(l && l.k), name: cpStr(l && l.name, 60), max: +(l && l.max) > 0 ? Math.round(+l.max) : null,
    vars: (Array.isArray(l && l.vars) ? l.vars : []).slice(0, 16).map((v) => ({ k: cpKey(v && v.k), name: cpStr(v && v.name, 60) })).filter((v) => v.k),
  })).filter((l) => l.k);
  const sessions = (Array.isArray(body.sessions) ? body.sessions : []).slice(0, 160).map((c) => ({ k: cpKey(c && c.k), name: cpStr(c && c.name, 80), cat: cpStr(c && c.cat, 8), about: cpStr(c && c.about, 160) })).filter((c) => c.k);
  const books = (Array.isArray(body.books) ? body.books : []).slice(0, 40).map((b) => ({ k: cpKey(b && b.k), name: cpStr(b && b.name, 80), about: cpStr(b && b.about, 200) })).filter((b) => b.k);
  return { lifts, sessions, books };
}
async function coachPlanCall(request, env, user) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The coach is not configured. Set ANTHROPIC_API_KEY." }, 503);
  const body = await request.json().catch(() => ({}));
  const aim = cpStr(body.aim, FILL_MAX);
  if (!aim) return json({ error: "Say what you are training for." }, 400);
  const { lifts, sessions, books } = cpLines(body);
  if (!lifts.length || !sessions.length) return json({ error: "The page did not send what the app can run." }, 400);
  const used = await coachUsed(env, user);
  if (used >= COACH_CAP) return json({ error: `That is ${COACH_CAP} coach calls this month, which is the cap. It resets on the 1st.` }, 429);
  if ((await coachFailed(env, user)) >= COACH_CAP) return json({ error: "Too many coach calls have failed this month, so the coach is paused until the 1st." }, 429);
  const said = String(body.today || "");
  const today = realDate(said) && Math.abs(Date.parse(said) - Date.now()) < 2 * 86400000 ? said : new Date().toISOString().slice(0, 10);
  const talk = (Array.isArray(body.talk) ? body.talk : []).slice(-CP_TALK)
    .map((t) => ({ who: t && t.who === "coach" ? "Coach" : "Them", text: cpStr(t && t.text, 1500) })).filter((t) => t.text);
  const draft = body.draft && typeof body.draft === "object" ? JSON.stringify(body.draft).slice(0, 60000) : "";
  const ok = { lift: new Set(lifts.map((l) => l.k)), fmt: new Set(sessions.map((s) => s.k)), vars: Object.fromEntries(lifts.map((l) => [l.k, l.vars.map((v) => v.k)])) };
  const schema = cpSchema([...ok.lift], [...new Set(lifts.flatMap((l) => l.vars.map((v) => v.k)))], [...ok.fmt], books.map((b) => b.k));

  const q = [aim, ...talk.filter((t) => t.who === "Them").map((t) => t.text)].join(" ");
  const [lib, art] = await Promise.all([libSearch(env, ftsQuery(q), 6), libSearch(env, ftsQuery(q), 6, "articles")]);
  const cites = [];
  const cite = (h) => { if (!cites.some((c) => c.doc === h.doc && c.ref === h.ref)) cites.push({ doc: h.doc, ref: h.ref }) };
  for (const h of (lib.hits || []).concat(art.hits || [])) cite(h);
  const content = `Today is ${today}.\n\n<goal>${aim}</goal>\n\n` +
    `<talk>\n${talk.map((t) => `${t.who}: ${t.text}`).join("\n") || "(nothing yet)"}\n</talk>\n\n` +
    (draft ? `<draft>${draft}</draft>\nRevise this draft from their feedback in the talk; keep what they did not ask to change.\n\n` : "") +
    `<lifts>\n${lifts.map((l) => `${l.k} | ${l.name} | max ${l.max ? l.max : "none yet"} | variants: ${l.vars.map((v) => `${v.k} (${v.name})`).join(", ") || "none"}`).join("\n")}\n</lifts>\n\n` +
    `<sessions>\n${sessions.map((c) => `${c.k} | ${c.cat} | ${c.name}${c.about ? " | " + c.about : ""}`).join("\n")}\n</sessions>\n\n` +
    `<books>\n${books.map((b) => `${b.k} | ${b.name}${b.about ? " | " + b.about : ""}`).join("\n") || "(none)"}\n</books>\n\n` +
    `<library>${(lib.hits || []).map(passageOf).join("\n") || "(nothing in the books matched)"}</library>\n<articles>${(art.hits || []).map(passageOf).join("\n") || "(nothing from MTI matched)"}</articles>`;

  // The page names the request, so it can collect the answer if its connection drops
  // before the coach has finished (see coachPlanGet).
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(body.job || "")) ? String(body.job) : crypto.randomUUID();
  const usage = { input_tokens: 0, output_tokens: 0 };
  const log = (okv, result, model) => env.DB.prepare(
    `INSERT INTO coach_fill (id, user, at, aim, result, model, tokens_in, tokens_out, ok)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
  ).bind(id, user, Date.now(), "plan: " + aim, JSON.stringify(result || {}).slice(0, 200000), model || COACH_MODEL, usage.input_tokens, usage.output_tokens, okv).run();

  const work = async () => {
    const messages = [{ role: "user", content }];
    const payload = { model: COACH_MODEL, max_tokens: 32000, system: CP_SYSTEM, messages, tools: [LIB_TOOL, ARTICLE_TOOL],
      output_config: { effort: "medium", format: { type: "json_schema", schema } } };
    let data, repaired = false, out;
    for (let round = 0; ; ) {
      const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
        headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify(payload) }).catch(() => null);
      data = res ? await res.json().catch(() => null) : null;
      if (!res || !res.ok || !data) { await log(0, null); return { error: data && data.error && data.error.type === "rate_limit_error" ? "The coach is rate limited just now. Try again in a minute." : "The coach could not be reached. Try again." } }
      usage.input_tokens += (data.usage || {}).input_tokens || 0; usage.output_tokens += (data.usage || {}).output_tokens || 0;
      const asks = (data.content || []).filter((c) => c.type === "tool_use" && (c.name === LIB_TOOL.name || c.name === ARTICLE_TOOL.name));
      if (data.stop_reason === "tool_use" && asks.length && round < CP_SEARCHES) {
        messages.push({ role: "assistant", content: data.content });
        const results = [];
        for (const t of asks) {
          const inArt = t.name === ARTICLE_TOOL.name;
          const r = await libSearch(env, ftsQuery(String((t.input || {}).query || "")), 6, inArt ? "articles" : "books");
          for (const h of r.hits || []) cite(h);
          results.push({ type: "tool_result", tool_use_id: t.id, content: (r.hits || []).length ? r.hits.map(passageOf).join("\n") : `Nothing in the ${inArt ? "articles and plans" : "books"} matched. Try other words, or write from what you have.` });
        }
        messages.push({ role: "user", content: results });
        if (round === CP_SEARCHES - 1) payload.tool_choice = { type: "none" };
        round++; continue;
      }
      if (data.stop_reason === "refusal" || data.stop_reason === "max_tokens") { await log(0, null, data.model); return { error: data.stop_reason === "max_tokens" ? "The plan ran too long to write. Ask for fewer weeks." : "The coach would not write that plan. Try putting the goal another way." } }
      const parsed = safeParse((data.content || []).filter((c) => c.type === "text").map((c) => c.text).join(""));
      if (!parsed) { await log(0, null, data.model); return { error: "The coach's answer could not be read. Try again." } }
      const msg = cpStr(parsed.message, 1500);
      if (parsed.mode === "ask") {
        const qs = (Array.isArray(parsed.questions) ? parsed.questions : []).slice(0, 4).map((x) => ({ q: cpStr(x && x.q, 300), options: (Array.isArray(x && x.options) ? x.options : []).slice(0, 6).map((o) => cpStr(o, 80)).filter(Boolean) })).filter((x) => x.q);
        if (qs.length) { out = { mode: "ask", message: msg, questions: qs }; break }
      }
      if (parsed.mode === "book" && books.some((b) => b.k === parsed.book)) { out = { mode: "book", message: msg, book: parsed.book }; break }
      const c = cpClean(parsed.plan, ok);
      if (c.errs.length && !repaired) {
        // One repair round: the same conversation, told what is wrong.
        repaired = true;
        messages.push({ role: "assistant", content: data.content });
        messages.push({ role: "user", content: `The app cannot run that plan as written:\n- ${c.errs.join("\n- ")}\nWrite it again with these fixed, as mode "plan".` });
        payload.tool_choice = { type: "none" };
        continue;
      }
      if (c.errs.length) { await log(0, null, data.model); return { error: "The coach wrote a plan the app cannot run. Try again.", problems: c.errs } }
      out = { mode: "plan", message: msg, plan: c.plan };
      break;
    }
    out.cites = cites.slice(0, 16);
    await log(1, out, data.model);
    return { ...out, used: used + 1, cap: COACH_CAP };
  };
  /* A space at once and every five seconds until the answer is ready. The first version
     (3.112) sent them as application/json every ten, and on the phone the plan step
     failed with nothing logged (2026-12-07): Cloudflare compresses JSON, and its
     compressor held the single spaces back, so nothing reached the phone and Safari
     dropped a request that had been silent for a minute; the Worker went with it. An
     event stream marked no-transform is not compressed or buffered. The body is still
     JSON after leading whitespace, so the page reads it the same way. */
  return slowJson(work, "The coach could not finish that plan. Try again.");
}
function slowJson(work, failed) {
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter(), enc = new TextEncoder();
  w.write(enc.encode(" ")).catch(() => {});
  const beat = setInterval(() => { w.write(enc.encode(" ")).catch(() => {}) }, 5000);
  (async () => {
    let r;
    try { r = await work() } catch { r = { error: failed } }
    clearInterval(beat);
    await w.write(enc.encode(JSON.stringify(r))).catch(() => {});
    await w.close().catch(() => {});
  })();
  return new Response(readable, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}

/* Collecting a plan whose connection dropped (2026-12-07, 3.114). On the phone the
   request is cut at about two minutes whatever is sent down it, and a full plan takes
   longer; the Worker carries on and logs the answer in coach_fill. The page asks here by
   the id it sent, or for "latest" since a time (a draft opened after the app was closed). */
async function coachPlanGet(env, user, key, url) {
  let row;
  if (key === "latest") {
    const since = Math.max(+url.searchParams.get("since") || 0, Date.now() - 3600000);
    row = await env.DB.prepare("SELECT ok, result FROM coach_fill WHERE user = ?1 AND aim LIKE 'plan:%' AND at > ?2 ORDER BY at DESC LIMIT 1").bind(user, since).first();
  } else if (/^[0-9a-f-]{36}$/.test(key)) {
    row = await env.DB.prepare("SELECT ok, result FROM coach_fill WHERE id = ?1 AND user = ?2").bind(key, user).first();
  } else return json({ error: "No such plan." }, 404);
  if (!row) return json({ pending: true }, 200, { "cache-control": "no-store" });
  if (!row.ok) return json({ error: "The coach could not finish that plan. Try again." }, 200, { "cache-control": "no-store" });
  return json(safeParse(row.result) || { error: "That plan could not be read. Try again." }, 200, { "cache-control": "no-store" });
}

function logCoach(env, x) {
  return env.DB.prepare(
    `INSERT INTO coach_log (id, user, asked_at, question, answer, cites, model, tokens_in, tokens_out, ok, stop, thread)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
  ).bind(x.id, x.user, Date.now(), x.q, x.answer, JSON.stringify(x.cites), x.model, x.ti, x.to, x.ok, x.stop || "", x.thread || "").run();
}
/* The newest turns of the conversation, oldest first, for replaying as context.

   Bounded twice over: a count, so a long conversation does not grow without limit,
   and a character budget, because one rambling exchange can be worth more than ten
   short ones. The oldest go first -- a conversation reads back from the present. */
const COACH_TURNS = 8, COACH_CHARS = 14000;
async function coachTurns(env, user) {
  const { results } = await env.DB.prepare(
    `SELECT question, answer, asked_at FROM coach_log
     WHERE user = ?1 AND ok = 1 ORDER BY asked_at DESC LIMIT ?2`
  ).bind(user, COACH_TURNS).all();
  const out = [];
  let budget = COACH_CHARS;
  for (const r of results || []) {
    const cost = (r.question || "").length + (r.answer || "").length;
    if (cost > budget) break;
    budget -= cost;
    out.unshift(r);
  }
  return out;
}

/* The conversation on screen: the newest turns, oldest first, because that is how a
   conversation is read. One conversation since 3.90, so every row is part of it,
   whichever topic it was asked under before. */
async function coachHistory(env, user, n) {
  const { results } = await env.DB.prepare(
    `SELECT id, asked_at, question, answer, cites FROM coach_log
     WHERE user = ?1 AND ok = 1 ORDER BY asked_at DESC LIMIT ?2`
  ).bind(user, n).all();
  return { turns: (results || []).map((r) => ({ ...r, cites: safeParse(r.cites) || [] })).reverse() };
}

/* ---------------- the weekly debrief ----------------
   A short review of the week just finished, written by the Monday cron so that it is
   waiting on Today rather than having to be asked for. Same coach, same books, same
   state block as a question -- with one change of brief and no web search, because a
   review of someone's own log is exactly what the books and the log cover.

   Who gets one: anyone who logged something in the week, has not switched it off in
   Setup, and is under the monthly cap (a debrief counts as one call). A week that
   already has one is skipped before the model is called, which is what makes a cron
   that fires twice cost nothing the second time. */
const DEBRIEF_CRON = "0 9 * * MON";
const DEBRIEF_ASK = (from, to) => `Write my weekly debrief for the week of ${from} to ${to}, which has just finished.

Look at what is in the state block for those seven days: sessions done, how the sets moved where they were rated, conditioning, bodyweight, intake, sleep and the check-ins. Compare with the weeks before it where that tells me something.

- Start with one sentence on how the week went.
- Then what is going well and what to watch, from the log, with the numbers.
- End with the one thing most worth doing differently this coming week, or say plainly that nothing needs to change.
- If very little was logged, say that in a sentence and stop. Do not pad a thin week.
- You do not have the schedule, only what was logged. Do not claim a session was missed unless the log makes it plain.

Keep it under about 180 words.`;

// The Monday of the week before the one `now` falls in, and its Sunday.
function debriefWeek(now) {
  const d = new Date(now);
  const dow = (d.getUTCDay() + 6) % 7;                 // Monday = 0
  const mon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - (dow + 7) * 86400000;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  return { from: iso(mon), to: iso(mon + 6 * 86400000) };
}

export async function weeklyDebriefs(env, now = Date.now()) {
  if (!env.ANTHROPIC_API_KEY) return [];
  const { results } = await env.DB.prepare("SELECT DISTINCT user FROM docs WHERE user != ?1").bind(LEGACY).all();
  const out = [];
  // One at a time: four or five people a week is nothing, and a burst of parallel calls
  // is how a rate limit turns one bad minute into everyone's debrief failing.
  for (const r of results || []) {
    try { out.push({ user: r.user, ...(await debriefFor(env, r.user, now)) }) }
    catch (e) { out.push({ user: r.user, skipped: "error" }) }
  }
  return out;
}

async function debriefFor(env, user, now) {
  const wk = debriefWeek(now);
  const have = await env.DB.prepare("SELECT week FROM coach_debrief WHERE user = ?1 AND week = ?2")
    .bind(user, wk.from).first();
  if (have) return { skipped: "done" };

  const plan = (await readPlan(env, user)) || {};
  if (plan.coachDebrief === false) return { skipped: "off" };
  // A coach-built plan gets the page's review instead (coachReview), which can see the
  // schedule and change the plan; this one would only stand in its way for the week.
  if (plan.coachPlan && Array.isArray(plan.coachPlan.weeks) && plan.coachPlan.weeks.length) return { skipped: "coach plan" };
  const logs = await readLogs(env, user, { from: wk.from, to: wk.to });
  const inWeek = Object.keys(logs).filter((d) => d >= wk.from && d <= wk.to && logs[d] && Object.keys(logs[d]).length);
  if (!inWeek.length) return { skipped: "empty" };
  if ((await coachUsed(env, user)) >= COACH_CAP) return { skipped: "cap" };

  const lifts = [...new Set(inWeek.flatMap((d) => Object.keys(logs[d].lifts || {})))];
  const ask = ftsQuery(`recovery fatigue progression ${lifts.join(" ")}`);
  const [state, lib, art] = await Promise.all([
    coachState(env, user),
    libSearch(env, ask, 6),
    libSearch(env, ask, 3, "articles"),
  ]);
  const passages = (lib.hits || []).map(passageOf).join("\n");
  const articles = (art.hits || []).map(passageOf).join("\n");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: COACH_MODEL,
      max_tokens: 2000,
      system: coachSystem(state),
      messages: [{ role: "user", content: `<library>${passages || "(nothing in the books matched)"}</library>\n` +
        `<articles>${articles || "(no MTI article matched)"}</articles>\n\n${DEBRIEF_ASK(wk.from, wk.to)}` }],
    }),
  });
  if (!res.ok) return { skipped: "upstream" };
  const data = await res.json();
  // A refusal or an answer cut off before it began is not stored, and so not counted:
  // next Monday simply tries the next week.
  if (data.stop_reason === "refusal") return { skipped: "refusal" };
  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
  const parsed = replyJson(text) || {};
  const answer = String(parsed.answer || "").trim() || (/^\s*[`{]/.test(text) ? "" : text);
  if (!answer) return { skipped: "empty answer" };

  const usage = data.usage || {};
  await env.DB.prepare(
    `INSERT OR IGNORE INTO coach_debrief (user, week, created_at, answer, suggestions, cites, model, tokens_in, tokens_out)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
  ).bind(user, wk.from, now, answer,
    JSON.stringify(cleanSuggestions(parsed.suggestions, 4)),
    JSON.stringify([...new Map((lib.hits || []).concat(art.hits || [])
      .map((h) => [h.doc + "\u0000" + h.ref, { doc: h.doc, ref: h.ref }])).values()]),
    data.model || COACH_MODEL, usage.input_tokens || 0, usage.output_tokens || 0).run();
  return { week: wk.from };
}

/* ---------------- the coach's message for the day ----------------
   Asked 2026-12-07: "set it up to have the coach provide a motivational message each
   day." Written the first time Today is opened on a date, from the person's own log and
   today's session, and kept, so every later open that day shows the same one. Short and
   specific: what they did, what today is for, how far off the goal is. It may use one
   idea from the books or MTI on consistency and showing up, named, never invented.

   Its own brief and the state block, not the full coach prompt with the Guide: a few
   sentences do not need 30k tokens of context. Not counted against the monthly cap,
   because it is not asked for and the person could not spend it any other way; the
   table's key makes it one a day. Off in Setup (plan.coachDaily === false). */
const DAILY_SYSTEM = `You are this person's strength and conditioning coach, inside their training app. Once a day you write them a short message to read when they open the app: motivation, grounded in their own training. The <state> block is their plan, maxes, goals and recent log; state.weekAhead, when present, starts with today.

- Make it about them, specifically: today's session and what it is for, something they actually did recently (a heavier set, a streak of sessions, a PR, a hard week finished), or how far off their event or goal is. Name the specific thing, with the number where there is one.
- A rest day: rest is part of the training, and say what it is doing for them.
- If they have missed sessions lately, point at the next one without guilt.
- You may use one idea from <library> or <articles> (Tactical Barbell or Mountain Tactical Institute on consistency, discipline, showing up; Steve House's Beyond the Mountain, his climbing memoir, on commitment, fear and coming back from failure), naming the source as e.g. (TB1 p12), (Beyond the Mountain p88) or (MTI "article title"). Never invent a quote, a page or a study.
- Two or three sentences of your own, under 60 words. Plain and direct, coach to athlete. No emoji, no hashtags, no exclamation marks, no stock phrases like "you've got this" or "crush it".
- <quotes> holds a few quotes from history for today. If one fits what today is for, you may use it: copy it word for word inside quotation marks, then the person it is by, e.g. "Dripping water hollows a stone." (Ovid). One marked attributed is credited "attributed to" that person. Use at most one, it does not count toward the 60 words, and never quote anything that is not in <quotes>. Most days a quote is welcome; skip it if none fits.
- Do not start the way <yesterday> started, and do not repeat its point.
Reply with the message only.`;
const DAILY_ASK = "consistency discipline showing up mindset", DAILY_CLIMB = "climb commitment fear partner summit";
async function coachDaily(request, env, user) {
  if (!env.ANTHROPIC_API_KEY) return json({ off: true });
  const body = await request.json().catch(() => ({}));
  const said = String(body.today || "");
  if (!realDate(said) || Math.abs(Date.parse(said) - Date.now()) > 2 * 86400000) return json({ error: "Which day?" }, 400);
  const have = await env.DB.prepare("SELECT day, text FROM coach_daily WHERE user = ?1 AND day = ?2").bind(user, said).first();
  if (have) return json({ day: have.day, text: have.text }, 200, { "cache-control": "no-store" });
  const plan = (await readPlan(env, user)) || {};
  if (plan.coachDaily === false) return json({ off: true });
  const prev = await env.DB.prepare("SELECT text FROM coach_daily WHERE user = ?1 AND day < ?2 ORDER BY day DESC LIMIT 1").bind(user, said).first();
  const [state, lib, art] = await Promise.all([
    coachState(env, user, said, cleanAhead(body.ahead)),
    Promise.all([libSearch(env, ftsQuery(DAILY_ASK), 3), libSearch(env, ftsQuery(DAILY_CLIMB), 2)]).then(([a, b]) => ({ hits: [...(a.hits || []), ...(b.hits || [])] })),
    libSearch(env, ftsQuery(DAILY_ASK), 2, "articles"),
  ]);
  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: COACH_MODEL, max_tokens: 1500, output_config: { effort: "low" },
        system: `${DAILY_SYSTEM}\n\n<state>${JSON.stringify(state)}</state>`,
        messages: [{ role: "user", content: `Today is ${said}.\n\n<yesterday>${prev ? prev.text : "(none)"}</yesterday>\n\n` +
          `<quotes>\n${quotesFor(said).map((q) => `"${q.t}" | ${q.by}${q.src ? " | " + q.src : ""}${q.att ? " | attributed" : ""}`).join("\n")}\n</quotes>\n\n` +
          `<library>${(lib.hits || []).map(passageOf).join("\n") || "(nothing matched)"}</library>\n<articles>${(art.hits || []).map(passageOf).join("\n") || "(nothing matched)"}</articles>\n\nWrite today's message.` }] }),
    });
  } catch { return json({ error: "The coach could not be reached." }, 502) }
  if (!res.ok) return json({ error: "The coach could not be reached." }, 502);
  const data = await res.json();
  const text = data.stop_reason === "refusal" ? "" : (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim().slice(0, 900);
  if (!text) return json({ error: "No message today." }, 502);
  const u = data.usage || {};
  await env.DB.prepare(`INSERT OR IGNORE INTO coach_daily (user, day, created_at, text, model, tokens_in, tokens_out) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`)
    .bind(user, said, Date.now(), text, data.model || COACH_MODEL, u.input_tokens || 0, u.output_tokens || 0).run();
  // Two tabs at once: whichever was stored first is the day's message.
  const kept = await env.DB.prepare("SELECT text FROM coach_daily WHERE user = ?1 AND day = ?2").bind(user, said).first();
  return json({ day: said, text: kept ? kept.text : text }, 200, { "cache-control": "no-store" });
}

// The latest debrief, for a week or so after it lands. An old one is history, not news.
async function latestDebrief(env, user) {
  const r = await env.DB.prepare(
    `SELECT week, created_at, answer, suggestions, cites, seen, adjust FROM coach_debrief
     WHERE user = ?1 ORDER BY week DESC LIMIT 1`
  ).bind(user).first();
  if (!r || Date.now() - r.created_at > 8 * 86400000) return null;
  return debriefRow(r);
}
function debriefRow(r) {
  return { ...r, seen: !!r.seen, suggestions: safeParse(r.suggestions) || [], cites: safeParse(r.cites) || [], adjust: safeParse(r.adjust) || null };
}

/* ---------------- the weekly review of a coach-built plan ----------------
   Asked 2026-12-07: "Will the coach check-in and review weekly? Maybe make adjustments
   as the program goes along." Jon's answer: "The coach should make adjustments to a
   coach developed plan only. If a user is running a standard TB or MTI plan then the
   coach should just make suggestions" -- which is the Monday debrief, unchanged.

   The server cannot run the scheduler, so the page asks, the first time Today is opened
   in a new week: it sends what the plan said for last week and the plan's next weeks,
   and the coach reads that against the log, writes the review and, when the log gives a
   reason, rewrites those weeks. The page puts them in and keeps the old ones for Undo.
   Stored as that week's debrief (so it counts against the cap like one), which is also
   how the page collects it if the connection drops; the cron skips coach plans. */
const REVIEW_WEEKS = 2;
const REVIEW_SYSTEM = `You are this person's strength and conditioning coach, inside their training app. You wrote their current training plan, and once a week you review the week just finished and adjust the weeks ahead. You work in the Tactical Barbell system and also draw on Mountain Tactical Institute, Westside Barbell and Steve House's training books; where they disagree, follow Tactical Barbell.

You are given:
- <state>: their log for the last four weeks -- sessions done, how sets moved where they were rated (fast, solid, ground; a grinder), conditioning, and daily check-ins (sleep, energy, soreness, stress, bodyweight, intake).
- <planned>: what the plan said for each day of the week under review. null is a rest day.
- <next>: the plan's coming weeks as written, in the app's format, and <today_index>, the day of the first of them that is today (0 is Monday). Days before it have already happened.
- <lifts> and <sessions>: the only lifts, variants and conditioning sessions the app can run.

Review the week, then decide whether the plan should change:
- Change it only when the log gives a reason: sessions missed (do not stack them onto later days; keep what matters most for the goal), sets that ground out or were not finished (take 5 to 10 points off that lift's percentage, or a set), every set of a lift fast for two weeks running (up to 5 points more), several days of poor sleep, high soreness or high stress (trim volume before intensity), pain or an injury in a note (take the movement out and say to get it looked at).
- A good week needs no change. Then set "changed" to false and return the weeks exactly as given.
- Keep the plan's shape and purpose: its phases, its rest days, its conditioning. Small, specific changes; never more than 10 points on a lift's percentage in one review.
- Days before <today_index> in the first week stay exactly as given.
- Loads are percentages of the max. Use only the listed lifts, variants and sessions. Keep "src" on a day you change, and add "Coach review" to it.

Reply as JSON:
- "answer": markdown, under about 180 words. One sentence on how the week went; what went well and what to watch, with numbers from the log; then what you changed and why, or that the plan stands. If almost nothing was logged, say so plainly and do not pad. Cite a book only from <library>, as [uha p120].
- "changed": true if any day in "weeks" differs from <next>.
- "what": one short line per change, like "Thu: back squat 4x5 at 80% to 75%. Both squat days ground out." Empty when nothing changed.
- "weeks": the weeks of <next>, in order, every one with 7 days, Monday first, null for rest.`;

async function coachReview(request, env, user) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The coach is not configured." }, 503);
  const body = await request.json().catch(() => ({}));
  const said = String(body.today || "");
  const today = realDate(said) && Math.abs(Date.parse(said) - Date.now()) < 2 * 86400000 ? said : new Date().toISOString().slice(0, 10);
  const week = String(body.week || "");
  const wd = Date.parse(week + "T00:00:00Z"), td = Date.parse(today + "T00:00:00Z");
  // The week just finished: a Monday, 7 to 13 days before today.
  if (!realDate(week) || new Date(wd).getUTCDay() !== 1 || td - wd < 7 * 86400000 || td - wd >= 14 * 86400000)
    return json({ error: "That is not last week." }, 400);
  const have = await env.DB.prepare(
    "SELECT week, created_at, answer, suggestions, cites, seen, adjust FROM coach_debrief WHERE user = ?1 AND week = ?2"
  ).bind(user, week).first();
  if (have) return json({ debrief: debriefRow(have) }, 200, { "cache-control": "no-store" });

  const { lifts, sessions } = cpLines(body);
  const name = cpStr(body.name, 60);
  const at = (Array.isArray(body.at) ? body.at : []).slice(0, REVIEW_WEEKS).map((n) => +n).filter((n) => Number.isInteger(n) && n >= 1 && n <= CP_WEEKS);
  const nextIn = (Array.isArray(body.next) ? body.next : []).slice(0, REVIEW_WEEKS);
  const ok = { lift: new Set(lifts.map((l) => l.k)), fmt: new Set(sessions.map((s) => s.k)), vars: Object.fromEntries(lifts.map((l) => [l.k, l.vars.map((v) => v.k)])) };
  const movements = (Array.isArray(body.movements) ? body.movements : []).slice(0, 20);
  const given = cpClean({ name, weeks: nextIn, movements }, ok);
  if (!name || !lifts.length || !sessions.length || !at.length || at.length !== nextIn.length || given.errs.length)
    return json({ error: "The page did not send the plan." }, 400);
  const todayIdx = Math.min(6, Math.max(0, Math.round(+body.todayIdx) || 0));
  const planned = (Array.isArray(body.planned) ? body.planned : []).slice(0, 7);
  const used = await coachUsed(env, user);
  if (used >= COACH_CAP) return json({ error: `That is ${COACH_CAP} coach calls this month, which is the cap.` }, 429);

  const work = async () => {
    const ask = ftsQuery(`recovery fatigue deload progression ${lifts.map((l) => l.k).join(" ")}`);
    const [state, lib] = await Promise.all([coachState(env, user, today), libSearch(env, ask, 5)]);
    const schema = cpSchema([...ok.lift], [...new Set(lifts.flatMap((l) => l.vars.map((v) => v.k)))], [...ok.fmt], []);
    const S = { type: "string" };
    const out = { type: "object", additionalProperties: false, required: ["answer", "changed", "what", "weeks"], properties: {
      answer: S, changed: { type: "boolean" }, what: { type: "array", items: S }, weeks: schema.properties.plan.properties.weeks } };
    const content = `Today is ${today}. The week under review is ${week} to ${new Date(wd + 6 * 86400000).toISOString().slice(0, 10)}.\n\n` +
      `<plan>${name}${cpStr(body.summary, 400) ? " -- " + cpStr(body.summary, 400) : ""}</plan>\n\n` +
      `<state>${JSON.stringify(state)}</state>\n\n` +
      `<planned>${JSON.stringify(planned).slice(0, 20000)}</planned>\n\n` +
      `<next>${JSON.stringify(given.plan.weeks)}</next>\n<today_index>${todayIdx}</today_index>\n` +
      `<movements>${JSON.stringify(movements)}</movements>\n\n` +
      `<lifts>\n${lifts.map((l) => `${l.k} | ${l.name} | max ${l.max || "none yet"} | variants: ${l.vars.map((v) => v.k).join(", ") || "none"}`).join("\n")}\n</lifts>\n\n` +
      `<sessions>\n${sessions.map((c) => `${c.k} | ${c.cat} | ${c.name}`).join("\n")}\n</sessions>\n\n` +
      `<library>${(lib.hits || []).map(passageOf).join("\n") || "(nothing in the books matched)"}</library>`;
    const messages = [{ role: "user", content }];
    const payload = { model: COACH_MODEL, max_tokens: 16000, system: REVIEW_SYSTEM, messages,
      output_config: { effort: "medium", format: { type: "json_schema", schema: out } } };
    const usage = { input_tokens: 0, output_tokens: 0 };
    let data, parsed, clean;
    for (let round = 0; round < 2; round++) {
      const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
        headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify(payload) }).catch(() => null);
      data = res ? await res.json().catch(() => null) : null;
      if (!res || !res.ok || !data) return { error: "The coach could not review the week just now. It will try again next time you open Today." };
      usage.input_tokens += (data.usage || {}).input_tokens || 0; usage.output_tokens += (data.usage || {}).output_tokens || 0;
      if (data.stop_reason === "refusal" || data.stop_reason === "max_tokens") return { error: "The coach could not review the week just now." };
      parsed = safeParse((data.content || []).filter((c) => c.type === "text").map((c) => c.text).join(""));
      if (!parsed || !cpStr(parsed.answer, 4000)) return { error: "The coach's review could not be read." };
      if (!parsed.changed) break;
      clean = cpClean({ name, weeks: parsed.weeks, movements }, ok);
      if (Array.isArray(parsed.weeks) && parsed.weeks.length !== at.length) clean.errs.push(`Return exactly ${at.length} weeks, as in <next>.`);
      if (!clean.errs.length) break;
      if (round === 1) { parsed.changed = false; clean = null; break }  // keep the review, drop the edit
      messages.push({ role: "assistant", content: data.content });
      messages.push({ role: "user", content: `The app cannot run those weeks as written:\n- ${clean.errs.join("\n- ")}\nWrite the reply again with these fixed.` });
    }
    const what = (Array.isArray(parsed.what) ? parsed.what : []).slice(0, 12).map((x) => cpStr(x, 200)).filter(Boolean);
    const adjust = parsed.changed && clean ? { name, at, todayIdx, weeks: clean.plan.weeks, what } : null;
    const cites = (lib.hits || []).map((h) => ({ doc: h.doc, ref: h.ref }));
    await env.DB.prepare(
      `INSERT OR IGNORE INTO coach_debrief (user, week, created_at, answer, suggestions, cites, model, tokens_in, tokens_out, adjust)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
    ).bind(user, week, Date.now(), cpStr(parsed.answer, 4000), "[]", JSON.stringify(cites), data.model || COACH_MODEL,
      usage.input_tokens, usage.output_tokens, adjust ? JSON.stringify(adjust) : "").run();
    const kept = await env.DB.prepare(
      "SELECT week, created_at, answer, suggestions, cites, seen, adjust FROM coach_debrief WHERE user = ?1 AND week = ?2"
    ).bind(user, week).first();
    return { debrief: kept ? debriefRow(kept) : null, used: used + 1, cap: COACH_CAP };
  };
  return slowJson(work, "The coach could not review the week just now.");
}

function isAdmin(env, user) {
  const list = (env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(String(user || "").toLowerCase());
}

const EMAIL = /^[^\s@,]{1,100}@[^\s@,]{1,100}$/;

async function adminLog(env, actor, action, subject, detail) {
  try {
    await env.DB.prepare("INSERT INTO admin_log (at, actor, action, subject, detail) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(Date.now(), actor, action, subject, detail || "").run();
  } catch {}
}

async function handleAdmin(request, env, user, op) {
  if (!isAdmin(env, user)) return json({ error: "Not found." }, 404);   // not 403: do not advertise it

  if (op === "users" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT user, COUNT(*) AS docs,
              SUM(CASE WHEN path LIKE 'logs/%' THEN 1 ELSE 0 END) AS logs,
              SUM(LENGTH(data)) AS bytes, MAX(updated_at) AS last
         FROM docs GROUP BY user ORDER BY last DESC`
    ).all();
    const out = [];
    for (const r of results) {
      const check = await readCheck(env, r.user);
      out.push({ user: r.user, docs: r.docs, logs: r.logs || 0, bytes: r.bytes || 0, last: r.last || null,
        backups: (await listBackups(env, r.user)).length,
        backupOk: check ? !!check.ok : null, backupAt: check ? check.at : null,
        admin: isAdmin(env, r.user) || undefined });
    }
    return json({ users: out, me: user }, 200, { "cache-control": "no-store" });
  }

  if (op === "log" && request.method === "GET") {
    try {
      const { results } = await env.DB.prepare("SELECT at, actor, action, subject, detail FROM admin_log ORDER BY at DESC LIMIT 100").all();
      return json({ log: results }, 200, { "cache-control": "no-store" });
    } catch {
      // Almost certainly the table, which lives in migration 0004.
      return json({ log: [], error: "No record table. Run npm run db:migrate:remote." }, 200, { "cache-control": "no-store" });
    }
  }

  if (op === "catalog" && request.method === "POST") {
    let b = {};
    try { b = JSON.parse(await request.text() || "{}") } catch {}
    const slot = String(b.slot || "").trim();
    const name = String(b.name || "").trim().slice(0, 60);
    const gear = String(b.gear || "").trim().slice(0, 60);
    const hidden = b.hidden ? 1 : 0;
    if (!/^[a-z]{2,12}$/.test(slot)) return json({ error: "That is not a slot." }, 400);
    // An id is supplied when hiding a built-in or editing an existing row; otherwise
    // one is made from the name, prefixed so it can never collide with a built-in.
    let id = String(b.id || "").trim();
    if (!id) {
      if (!name) return json({ error: "It needs a name." }, 400);
      id = "cat-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
    }
    if (!/^[a-z0-9-]{1,40}$/.test(id)) return json({ error: "That is not an id." }, 400);
    if (!name && !hidden) return json({ error: "It needs a name." }, 400);
    await env.DB.prepare(
      `INSERT INTO acc_catalog (id, slot, name, gear, hidden, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(id) DO UPDATE SET slot = excluded.slot, name = excluded.name, gear = excluded.gear,
         hidden = excluded.hidden, updated_at = excluded.updated_at`
    ).bind(id, slot, name, gear, hidden, Date.now()).run();
    await adminLog(env, user, hidden ? "catalog-hide" : "catalog-add", id, name || slot);
    return json({ catalog: await readCatalog(env) });
  }

  const cd = op.match(/^catalog\/(.+)$/);
  if (cd && request.method === "DELETE") {
    const id = decodeURIComponent(cd[1]);
    if (!/^[a-z0-9-]{1,40}$/.test(id)) return json({ error: "That is not an id." }, 400);
    await env.DB.prepare("DELETE FROM acc_catalog WHERE id = ?1").bind(id).run();
    await adminLog(env, user, "catalog-remove", id, "");
    return json({ catalog: await readCatalog(env) });
  }

  const ex = op.match(/^users\/(.+)\/export$/);
  if (ex && request.method === "GET") {
    const who = decodeURIComponent(ex[1]).toLowerCase();
    if (!EMAIL.test(who)) return json({ error: "Not a valid address." }, 400);
    await adminLog(env, user, "export", who);
    const day = new Date().toISOString().slice(0, 10);
    return json({ exportedAt: new Date().toISOString(), user: who, ...(await readAll(env, who)) }, 200, {
      "cache-control": "no-store",
      "content-disposition": `attachment; filename="operator-black-${who.replace(/[^a-z0-9]+/g, "-")}-${day}.json"`,
    });
  }

  const bk = op.match(/^users\/(.+)\/backups$/);
  if (bk && request.method === "GET") {
    const who = decodeURIComponent(bk[1]).toLowerCase();
    if (!EMAIL.test(who)) return json({ error: "Not a valid address." }, 400);
    return json({ backups: await listBackups(env, who), check: await readCheck(env, who) }, 200, { "cache-control": "no-store" });
  }

  const rs = op.match(/^users\/(.+)\/restore$/);
  if (rs && request.method === "POST") {
    const who = decodeURIComponent(rs[1]).toLowerCase();
    if (!EMAIL.test(who)) return json({ error: "Not a valid address." }, 400);
    let body = {};
    try { body = JSON.parse(await request.text() || "{}") } catch {}
    // Same bar as a removal: this replaces everything they have right now.
    if (String(body.confirm || "").trim().toLowerCase() !== who) {
      return json({ error: "Type the address to confirm." }, 400);
    }
    const name = String(body.name || "");
    if (!BACKUP_NAME.test(name)) return json({ error: "Unknown backup." }, 404);
    const raw = await readBackup(env, who, name);
    if (!raw) return json({ error: "Backup not found." }, 404);
    let data;
    try { data = JSON.parse(raw) } catch { return json({ error: "That backup will not parse." }, 422); }
    // restoreFrom takes a safety copy of what it is about to replace, so this is undoable
    // from their own Backups screen as well as from here.
    const res = await restoreFrom(env, who, data);
    if (res.status === 200) {
      const out = await res.clone().json();
      await adminLog(env, user, "restore", who, JSON.stringify({ from: name, safety: out.safetyBackup, ...out.restored }));
    }
    return res;
  }

  const del = op.match(/^users\/(.+)$/);
  if (del && request.method === "DELETE") {
    const who = decodeURIComponent(del[1]).toLowerCase();
    if (!EMAIL.test(who)) return json({ error: "Not a valid address." }, 400);
    if (who === String(user).toLowerCase()) return json({ error: "You cannot remove your own data from here." }, 400);
    // The caller has to name them again in the body. A DELETE that fires on one mistyped
    // URL is not a thing this app should own.
    let body = {};
    try { body = JSON.parse(await request.text() || "{}") } catch {}
    if (String(body.confirm || "").trim().toLowerCase() !== who) {
      return json({ error: "Type the address to confirm." }, 400);
    }
    const removed = await wipeUser(env, who);
    await adminLog(env, user, "delete", who, JSON.stringify(removed));
    return json({ removed });
  }

  return json({ error: "Not found." }, 404);
}

/** Everything one person owns, in one place, so a half-deleted account is not possible. */
async function wipeUser(env, who) {
  const out = { docs: 0, backups: 0, calendar: false, coach: false, reports: false, alerts: false };

  const before = await env.DB.prepare("SELECT COUNT(*) AS n FROM docs WHERE user = ?1").bind(who).first();
  out.docs = (before && before.n) || 0;
  await env.DB.prepare("DELETE FROM docs WHERE user = ?1").bind(who).run();

  const names = (await listBackups(env, who)).map((b) => b.name);
  for (const n of names) await deleteBackup(env, who, n);
  out.backups = names.length;
  // The verification record sits beside the backups and is not one of them.
  try {
    const key = (await backupPrefix(who)) + CHECK_KEY;
    const bucket = r2(env);
    if (bucket) await bucket.delete(key);
    if (env.BACKUPS) await env.BACKUPS.delete(key);
  } catch {}

  try {
    await env.DB.prepare("DELETE FROM cal_feeds WHERE user = ?1").bind(who).run();
    out.calendar = true;
  } catch {}

  for (const tbl of ["coach_log", "coach_fill", "coach_debrief", "coach_daily"]) {
    try {
      await env.DB.prepare(`DELETE FROM ${tbl} WHERE user = ?1`).bind(who).run();
      out.coach = true;
    } catch {}
  }

  try {
    await env.DB.prepare("DELETE FROM reports WHERE user = ?1").bind(who).run();
    out.reports = true;
  } catch {}

  try {
    const stub = env.ALERTS.get(env.ALERTS.idFromName("user:" + who));
    await stub.fetch(new Request("https://alerts/wipe", { method: "POST", body: "{}" }));
    out.alerts = true;
  } catch {}

  return out;
}

/* ---------------- Cloudflare Access ---------------- */

// Returns {user} for a verified request, or a Response to send back.
async function authorize(request, env) {
  // The local-dev door. It belongs in .dev.vars and nowhere else, but a variable set by
  // mistake on the deployed Worker would let anyone name themselves in a header, so it
  // also has to look like this machine. Cloudflare stamps every real request with the
  // caller's address and a client cannot set that header; wrangler dev stamps loopback.
  // (The hostname is no use for this: wrangler dev presents the route's own.)
  if (env.DEV_ALLOW_ANON === "1" && isLocal(request)) {
    return { user: (request.headers.get("x-dev-user") || env.DEV_USER || "dev@local").toLowerCase() };
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    return json({ error: "Cloudflare Access is not configured for this site." }, 503);
  }
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return json({ error: "Sign in required." }, 401);
  try {
    const claims = await verifyAccessJwt(token, env);
    const email = String(claims.email || "").trim().toLowerCase();
    if (!email) return json({ error: "Your sign-in has no email address." }, 403);
    const allowed = (env.ALLOWED_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.length && !allowed.includes(email)) {
      return json({ error: "This account is not allowed." }, 403);
    }
    return { user: email };
  } catch {
    return json({ error: "Invalid sign-in token." }, 403);
  }
}

function isLocal(request) {
  const ip = request.headers.get("cf-connecting-ip");
  return !ip || ip === "::1" || ip === "127.0.0.1" || ip === "::ffff:127.0.0.1";
}

let certCache = { at: 0, keys: null };

async function accessKeys(team) {
  if (certCache.keys && Date.now() - certCache.at < 60 * 60 * 1000) return certCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("certs");
  const { keys } = await res.json();
  certCache = { at: Date.now(), keys };
  return keys;
}

function b64url(str) {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(str.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function verifyAccessJwt(token, env) {
  const [h, p, sig] = token.split(".");
  if (!h || !p || !sig) throw new Error("format");
  const dec = new TextDecoder();
  const header = JSON.parse(dec.decode(b64url(h)));
  const claims = JSON.parse(dec.decode(b64url(p)));

  let keys = await accessKeys(env.ACCESS_TEAM_DOMAIN);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    certCache = { at: 0, keys: null }; // keys may have rotated
    keys = await accessKeys(env.ACCESS_TEAM_DOMAIN);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Error("kid");

  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64url(sig),
    new TextEncoder().encode(`${h}.${p}`)
  );
  if (!ok) throw new Error("signature");

  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(env.ACCESS_AUD)) throw new Error("aud");
  if (claims.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) throw new Error("iss");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new Error("exp");
  return claims;
}
