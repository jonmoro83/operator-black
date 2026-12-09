// Worker-side tests. These are the first: src/api.js holds the data and enforces that
// one person cannot read another's, and until now none of it was covered.
//
// No Miniflare and no wrangler dev. The bindings this code uses are small enough to
// stand in for directly, which keeps the suite a plain `node --test` run, and the fakes
// below are written against the real R2 and KV surfaces rather than a convenient subset.
const { test } = require("node:test");
const a = require("node:assert");

let api;
async function load() { return (api ||= await import("../src/api.js")); }

/* ---------------- stand-ins for the bindings ---------------- */

// KV and R2 live in fakes.js, shared with db.test.js, which runs the API against real
// SQLite. The DB fake below answers a fixed list to every query; it stays for the tests
// that are about handler logic rather than SQL.
const { fakeKV, fakeR2 } = require("./fakes.js");

function fakeEnv({ r2 = true, kv = true, docs = [] } = {}) {
  const env = {
    DB: {
      prepare: () => ({
        bind: () => ({
          all: async () => ({ results: docs }),
          first: async () => null,
          run: async () => ({}),
        }),
      }),
    },
  };
  if (kv) env.BACKUPS = fakeKV();
  if (r2) env.R2BACKUPS = fakeR2();
  return env;
}

const USER = "lifter@example.com";
const OTHER = "someone.else@example.com";

/* ---------------- retention ---------------- */

const entry = (name, at) => ({ name, at });
const weeks = (n) => Array.from({ length: n }, (_, i) => entry(`2026-${String(12 - (i % 12)).padStart(2, "0")}-0${(i % 9) + 1}`, `2026-x-${String(999 - i).padStart(3, "0")}`));

test("each kind of backup gets its own budget, so manual ones cannot eat the weeklies", async () => {
  const { backupsToPrune, backupKind } = await load();

  a.equal(backupKind("2026-10-04"), "auto");
  a.equal(backupKind("2026-10-04-manual"), "manual");
  a.equal(backupKind("2026-10-04-before-restore"), "safety");
  a.equal(backupKind("2026-10-04-before-restore-091500"), "safety");

  // 26 weeklies and nothing else: nothing to do.
  a.deepEqual(backupsToPrune(weeks(26)), [], "26 automatic backups are all kept");

  // The 27th pushes out exactly the oldest one.
  const w27 = weeks(27);
  a.deepEqual(backupsToPrune(w27), [w27[26].name], "and only the oldest");

  // The bug this replaces: a burst of manual backups used to delete weekly history.
  // The list arrives newest first, so the manual ones sit on top.
  const burst = [...Array.from({ length: 10 }, (_, i) => entry(`2026-10-0${i % 9}-manual`, `2026-z-${i}`)), ...weeks(26)];
  const gone = backupsToPrune(burst);
  a.ok(gone.every((n) => n.endsWith("-manual")), `only manual ones go, got ${gone}`);
  a.equal(gone.length, 4, "ten manual minus the six kept");
  for (const w of weeks(26)) a.ok(!gone.includes(w.name), "every weekly survives");
});

test("pruning never empties a kind, however old the last one is", async () => {
  const { backupsToPrune } = await load();
  // One ancient backup of each kind and nothing else: all three stay. An age-based
  // lifecycle rule would delete these, which is exactly why pruning counts instead.
  const old = [entry("2019-01-01", "2019-a"), entry("2019-01-02-manual", "2019-b"), entry("2019-01-03-before-restore", "2019-c")];
  a.deepEqual(backupsToPrune(old), []);

  // And a kind that is over budget never takes another kind down with it.
  const many = [...Array.from({ length: 9 }, (_, i) => entry(`2026-10-0${i}-before-restore`, `2026-s-${i}`)), entry("2019-01-01", "2019-a")];
  const gone = backupsToPrune(many);
  a.equal(gone.length, 3, "nine safety copies minus the six kept");
  a.ok(!gone.includes("2019-01-01"), "the lone weekly is untouched");
});

/* ---------------- storage ---------------- */

test("a backup is written to R2, and read back from it", async () => {
  const { backupNow, listBackups, readBackup } = await load();
  const env = fakeEnv({ docs: [{ path: "plan/main", data: '{"bar":45}' }, { path: "logs/2026-10-05", data: '{"date":"2026-10-05"}' }] });

  const res = await backupNow(env, USER, { manual: true });
  a.match(res.name, /^\d{4}-\d{2}-\d{2}-manual$/);
  a.equal(res.logs, 1, "it counted the day it saved");
  a.equal(nBackups(env.R2BACKUPS), 1, "it went to R2");
  a.equal(nBackups(env.BACKUPS), 0, "and not to KV");
  a.equal(res.verified, true, "and it read back as what it should hold");

  const body = JSON.parse(await readBackup(env, USER, res.name));
  a.deepEqual(body.plan, { bar: 45 }, "the plan is in there");
  a.deepEqual(Object.keys(body.logs), ["2026-10-05"]);
  a.equal(body.user, USER);

  const list = await listBackups(env, USER);
  a.equal(list.length, 1);
  a.equal(list[0].bytes > 0, true, "with a size");
  a.equal(list[0].logs, 1, "and the log count survives R2's strings-only metadata");
});

test("backups taken before the move to R2 are still listed, readable and prunable", async () => {
  const { listBackups, readBackup, deleteBackup, backupPrefix } = await load();
  const env = fakeEnv();
  const p = await backupPrefix(USER);

  // Two old ones in KV, one new one in R2.
  await env.BACKUPS.put(p + "2026-09-06", '{"old":1}', { metadata: { bytes: 9, logs: 3, at: "2026-09-06T09:00:00Z" } });
  await env.BACKUPS.put(p + "2026-09-13", '{"old":2}', { metadata: { bytes: 9, logs: 4, at: "2026-09-13T09:00:00Z" } });
  await env.R2BACKUPS.put(p + "2026-10-04", '{"new":1}', { customMetadata: { logs: "20", at: "2026-10-04T09:00:00Z" } });

  const list = await listBackups(env, USER);
  a.deepEqual(list.map((b) => b.name), ["2026-10-04", "2026-09-13", "2026-09-06"], "both stores, newest first");
  a.equal(list[2].logs, 3, "KV metadata is preserved");

  a.equal(await readBackup(env, USER, "2026-09-06"), '{"old":1}', "an old backup still restores");
  a.equal(await readBackup(env, USER, "2026-10-04"), '{"new":1}');
  a.equal(await readBackup(env, USER, "2026-01-01"), null, "and a name that never existed is nothing");

  // Pruning has to reach into KV or old backups would be immortal.
  await deleteBackup(env, USER, "2026-09-06");
  a.equal((await listBackups(env, USER)).length, 2);
  a.equal(nBackups(env.BACKUPS), 1, "it really went");
});

test("the same name in both stores resolves to R2, and deleting clears both", async () => {
  const { listBackups, readBackup, deleteBackup, backupPrefix } = await load();
  const env = fakeEnv();
  const p = await backupPrefix(USER);
  await env.BACKUPS.put(p + "2026-10-04", '{"from":"kv"}', { metadata: { at: "2026-10-04T09:00:00Z" } });
  await env.R2BACKUPS.put(p + "2026-10-04", '{"from":"r2"}', { customMetadata: { at: "2026-10-04T09:00:00Z" } });

  const list = await listBackups(env, USER);
  a.equal(list.length, 1, "it is one backup, not two");
  a.equal(await readBackup(env, USER, "2026-10-04"), '{"from":"r2"}', "R2 wins");

  await deleteBackup(env, USER, "2026-10-04");
  a.equal(nBackups(env.R2BACKUPS), 0);
  a.equal(nBackups(env.BACKUPS), 0, "no orphan left behind in KV");
});

test("without the R2 binding it still works, writing to KV", async () => {
  const { backupNow, listBackups, readBackup } = await load();
  const env = fakeEnv({ r2: false, docs: [{ path: "logs/2026-10-05", data: '{"date":"2026-10-05"}' }] });
  const res = await backupNow(env, USER, { manual: false });
  a.equal(nBackups(env.BACKUPS), 1, "fell back rather than failing");
  a.equal((await listBackups(env, USER)).length, 1);
  a.ok((await readBackup(env, USER, res.name)).includes("2026-10-05"));
});

/* ---------------- one person's backups are their own ---------------- */

test("backups are scoped to the person, and the key never contains their address", async () => {
  const { backupNow, listBackups, readBackup, backupPrefix } = await load();
  const env = fakeEnv({ docs: [{ path: "logs/2026-10-05", data: '{"date":"2026-10-05"}' }] });

  const mine = await backupNow(env, USER, { manual: true });
  await backupNow(env, OTHER, { manual: true });

  a.equal((await listBackups(env, USER)).length, 1, "I see one backup");
  a.equal((await listBackups(env, OTHER)).length, 1, "so do they");
  a.notEqual(await backupPrefix(USER), await backupPrefix(OTHER), "different prefixes");

  // Same name, different person: asking for mine must not hand me theirs.
  const a1 = await readBackup(env, USER, mine.name);
  const a2 = await readBackup(env, OTHER, mine.name);
  a.ok(a1.includes(USER));
  a.ok(a2.includes(OTHER));
  a.notEqual(a1, a2, "two people's backups never collide");

  for (const key of env.R2BACKUPS.m.keys()) {
    a.ok(!key.includes("@"), `the object key carries no email: ${key}`);
    a.ok(!key.includes("lifter"), "not even part of one");
  }
});

test("the weekly run backs up every real user and skips the legacy rows", async () => {
  const { backupEveryone } = await load();
  const env = fakeEnv({ docs: [{ path: "logs/2026-10-05", data: "{}" }] });
  // Two different queries run here: the roll-call of users, then each one's documents.
  let excludedFromRollCall;
  env.DB.prepare = (sql) => ({
    bind: (arg) => {
      const rollCall = /DISTINCT\s+user/i.test(sql);
      if (rollCall) excludedFromRollCall = arg;
      return {
        all: async () => ({ results: rollCall ? [{ user: USER }, { user: OTHER }] : [{ path: "logs/2026-10-05", data: "{}" }] }),
        run: async () => ({}),
        first: async () => null,
      };
    },
  });
  await backupEveryone(env);
  a.equal(excludedFromRollCall, "__legacy__", "the legacy rows are excluded in SQL, not after");
  a.equal(nBackups(env.R2BACKUPS), 2, "one each");
});

test("taking a backup prunes by kind for real, not just in the helper", async () => {
  // The helper above is tested in isolation, which proves nothing about whether
  // backupNow uses it. Reverting backupNow to the old shared-pool prune left every
  // other test in this file passing, so this one drives the whole path instead.
  const { backupNow, listBackups, backupPrefix } = await load();
  const env = fakeEnv({ docs: [{ path: "logs/2026-10-05", data: "{}" }] });
  const p = await backupPrefix(USER);

  // A full six months of real weekly dates, then a busy afternoon of manual ones.
  const weeklies = [];
  for (let i = 0; i < 26; i++) {
    const d = new Date(Date.UTC(2026, 3, 5) - i * 7 * 864e5).toISOString().slice(0, 10);
    weeklies.push(d);
    await env.R2BACKUPS.put(p + d, "{}", { customMetadata: { at: d + "T09:00:00Z" } });
  }
  for (let i = 1; i <= 8; i++) {
    await env.R2BACKUPS.put(p + `2026-10-0${i}-manual`, "{}", { customMetadata: { at: `2026-10-0${i}T09:00:00Z` } });
  }
  a.equal(nBackups(env.R2BACKUPS), 34);

  await backupNow(env, USER, { manual: true });

  const after = await listBackups(env, USER);
  const names = after.map((b) => b.name);
  a.equal(weeklies.filter((d) => names.includes(d)).length, 26, "every weekly survived the burst");
  a.equal(names.filter((n) => n.endsWith("-manual")).length, 6, "and the manual ones were capped at six");
  a.ok(!names.some((n) => n.endsWith("_check")), "the verification record is not itself a backup");
});

/* ---------------- the Access JWT check ----------------
This is what stops one person reading another's training history, so it is tested with
real cryptography rather than a stand-in for it: Node has the same WebCrypto the Worker
runs on, so the suite generates an RSA keypair, serves it as a JWKS from a stubbed
fetch, and mints genuine RS256 tokens. Nothing about the verification is faked, which
means a forged or tampered token has to actually fail the real signature check. */

const TEAM = "test-team.cloudflareaccess.com";
const AUD = "a".repeat(64);
const te = new TextEncoder();
const b64u = (b) => Buffer.from(b).toString("base64url");

async function keypair(kid) {
  const kp = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["sign", "verify"]
  );
  const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  return { kid, priv: kp.privateKey, jwk: { ...jwk, kid, alg: "RS256" } };
}

let KEYS, served, fetches = 0;
async function setupKeys() {
  if (KEYS) return KEYS;
  KEYS = { a: await keypair("key-a"), b: await keypair("key-b"), c: await keypair("key-c") };
  served = [KEYS.a.jwk, KEYS.b.jwk];
  global.fetch = async (url) => {
    fetches++;
    a.equal(url, `https://${TEAM}/cdn-cgi/access/certs`, "keys come from the team domain");
    return { ok: true, json: async () => ({ keys: served }) };
  };
  return KEYS;
}

async function mint(key, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = { aud: [AUD], iss: `https://${TEAM}`, exp: now + 3600, iat: now, email: "lifter@example.com", ...claims };
  const h = b64u(te.encode(JSON.stringify({ alg: "RS256", typ: "JWT", kid: key.kid })));
  const p = b64u(te.encode(JSON.stringify(body)));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key.priv, te.encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}

function authEnv(extra = {}) {
  return Object.assign(fakeEnv({ docs: [{ path: "plan/main", data: '{"bar":45}' }] }), { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD }, extra);
}
async function call(env, token, path = "state") {
  const { handleApi } = await load();
  const headers = token ? { "cf-access-jwt-assertion": token } : {};
  return handleApi(new Request(`https://operatorblack.com/api/${path}`, { headers }), env);
}

test("a properly signed token gets in, as whoever the token says", async () => {
  const k = await setupKeys();
  const res = await call(authEnv(), await mint(k.a));
  a.equal(res.status, 200);
  const body = await res.json();
  a.equal(body.user, "lifter@example.com", "the identity comes from the signed token");
  a.deepEqual(body.plan, { bar: 45 });
});

test("a tampered token is refused, which is the whole point of the check", async () => {
  const k = await setupKeys();
  const good = await mint(k.a, { email: "lifter@example.com" });
  const [h, p, sig] = good.split(".");

  // Rewrite the claims to someone else and keep the signature. This is the attack.
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  claims.email = "victim@example.com";
  const forged = `${h}.${b64u(te.encode(JSON.stringify(claims)))}.${sig}`;

  const res = await call(authEnv(), forged);
  a.equal(res.status, 403, "no amount of valid-looking JSON gets you someone else's data");
  a.match((await res.json()).error, /Invalid sign-in token/);
});

test("a token signed by a key the team does not publish is refused", async () => {
  await setupKeys();
  const stranger = await keypair("key-a");   // same kid, different key entirely
  const res = await call(authEnv(), await mint(stranger));
  a.equal(res.status, 403, "the kid is a hint, not an authorisation");
});

test("a token from another Access application is refused", async () => {
  const k = await setupKeys();
  // Same Cloudflare team, different app: correctly signed, wrong audience.
  const res = await call(authEnv(), await mint(k.a, { aud: ["b".repeat(64)] }));
  a.equal(res.status, 403, "the aud claim is what scopes a token to this site");

  // aud can be a bare string rather than an array, and still has to match.
  a.equal((await call(authEnv(), await mint(k.a, { aud: AUD }))).status, 200);
  a.equal((await call(authEnv(), await mint(k.a, { aud: "nope" }))).status, 403);
});

test("the wrong issuer, an expired token, and a missing one are all refused", async () => {
  const k = await setupKeys();
  a.equal((await call(authEnv(), await mint(k.a, { iss: "https://attacker.cloudflareaccess.com" }))).status, 403, "issuer");

  const then = Math.floor(Date.now() / 1000) - 60;
  a.equal((await call(authEnv(), await mint(k.a, { exp: then }))).status, 403, "expired an hour ago");
  a.equal((await call(authEnv(), await mint(k.a, { exp: undefined }))).status, 403, "no expiry at all");

  const none = await call(authEnv(), null);
  a.equal(none.status, 401, "no token is a sign-in prompt, not a rejection");

  a.equal((await call(authEnv(), "not.a.jwt")).status, 403, "nor is garbage");
  a.equal((await call(authEnv(), "onlyonepart")).status, 403);
});

test("rotated signing keys are picked up without waiting for the cache to expire", async () => {
  const k = await setupKeys();
  await call(authEnv(), await mint(k.a));       // make sure something is cached
  // key-c has never been published. A token signed with it must force a refetch rather
  // than be rejected out of a stale cache, because that is what a rotation looks like.
  served = [KEYS.a.jwk];
  let before = fetches;
  const miss = await call(authEnv(), await mint(k.c));
  a.equal(miss.status, 403, "still unknown after the refetch, so still refused");
  a.ok(fetches > before, "but it did go and look");

  // Now Cloudflare publishes it. The cached set is stale and has to be replaced.
  served = [KEYS.a.jwk, KEYS.c.jwk];
  before = fetches;
  const res = await call(authEnv(), await mint(k.c, { email: "lifter@example.com" }));
  a.equal(res.status, 200, "a token signed with the new key works without waiting an hour");
  a.ok(fetches > before, "because an unknown kid busts the cache");

  served = [KEYS.a.jwk, KEYS.b.jwk, KEYS.c.jwk];   // restore for the tests after this one
});

test("ALLOWED_EMAILS is a second lock, applied after the signature", async () => {
  const k = await setupKeys();
  const env = authEnv({ ALLOWED_EMAILS: "someone@example.com, lifter@example.com" });
  a.equal((await call(env, await mint(k.a))).status, 200, "on the list");

  const off = authEnv({ ALLOWED_EMAILS: "someone@example.com" });
  const res = await call(off, await mint(k.a));
  a.equal(res.status, 403, "a valid Access login is still not automatically allowed");
  a.match((await res.json()).error, /not allowed/);
});

test("an address is matched however it was typed, and a token without one is refused", async () => {
  const k = await setupKeys();
  const env = authEnv({ ALLOWED_EMAILS: "Lifter@Example.COM" });
  const res = await call(env, await mint(k.a, { email: "LIFTER@example.com" }));
  a.equal(res.status, 200, "case never decides who you are");
  a.equal((await res.json()).user, "lifter@example.com", "and it is stored one way");

  a.equal((await call(authEnv(), await mint(k.a, { email: "" }))).status, 403, "no email, no identity");
});

test("with Access unconfigured the API refuses everything rather than letting it through", async () => {
  const k = await setupKeys();
  const token = await mint(k.a);
  for (const env of [authEnv({ ACCESS_AUD: "" }), authEnv({ ACCESS_TEAM_DOMAIN: "" })]) {
    const res = await call(env, token);
    a.equal(res.status, 503, "a missing setting closes the door, it does not open it");
  }
});

/* ---------------- a D1 stand-in ----------------
Restore deletes every document a person has and writes the file's in their place, in one
batch. Testing that against a map would prove nothing, so this interprets the handful of
statements src/api.js actually issues, over real rows. Narrow on purpose: it answers the
queries this code sends and throws on anything it does not recognise, so a new query
cannot pass by being quietly ignored. */
function fakeDB() {
  const docs = [], feeds = [], adminLog = [], cat = [], libDoc = [], libChunk = [], coachRows = [], debriefs = [], fills = [], dailies = [], reports = [];
  // A stand-in for FTS5 MATCH, honest about the only two shapes the code builds:
  // quoted terms joined by AND or by OR. Score is -(matches), so ordering ascending
  // puts the best first, which is the direction bm25() works in.
  const fts = (match) => {
    const terms = (match.match(/"([^"]+)"/g) || []).map((t) => t.slice(1, -1).toLowerCase());
    const every = / AND /.test(match);
    return libChunk
      .map((c) => ({ c, hits: terms.filter((t) => c.body.toLowerCase().includes(t)).length }))
      .filter((x) => (every ? x.hits === terms.length : x.hits > 0))
      .sort((p, q) => q.hits - p.hits)
      .map((x) => ({ doc: x.c.doc, ref: x.c.ref, body: x.c.body, score: -x.hits }));
  };
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const exec = (sql, a) => {
    const q = norm(sql);
    if (/^SELECT path, data FROM docs WHERE user = \?1$/.test(q))
      return docs.filter((d) => d.user === a[0]).map((d) => ({ path: d.path, data: d.data }));
    if (/^SELECT data FROM docs WHERE user = \?1 AND path = 'plan\/main'$/.test(q))
      return docs.filter((d) => d.user === a[0] && d.path === "plan/main").map((d) => ({ data: d.data }));
    if (/^SELECT path, data FROM docs WHERE user = \?1 AND path >= \?2 AND path < \?3 ORDER BY path DESC LIMIT \?4$/.test(q))
      return docs.filter((d) => d.user === a[0] && d.path >= a[1] && d.path < a[2])
        .sort((x, y) => (x.path < y.path ? 1 : -1)).slice(0, a[3]).map((d) => ({ path: d.path, data: d.data }));
    if (/^SELECT \(SELECT COUNT\(\*\) FROM coach_log WHERE user = \?1 AND asked_at >= \?2 AND ok = 0 AND tokens_in > 0\) \+ \(SELECT COUNT\(\*\) FROM coach_fill WHERE user = \?1 AND at >= \?2 AND ok = 0 AND tokens_in > 0\) AS n$/.test(q))
      return [{ n: coachRows.filter((r) => r.user === a[0] && r.asked_at >= a[1] && r.ok === 0 && r.tokens_in > 0).length
        + fills.filter((r) => r.user === a[0] && r.at >= a[1] && r.ok === 0 && r.tokens_in > 0).length }];
    if (/^SELECT day, text FROM coach_daily WHERE user = \?1 AND day = \?2$/.test(q))
      return dailies.filter((r) => r.user === a[0] && r.day === a[1]).map((r) => ({ day: r.day, text: r.text }));
    if (/^SELECT text FROM coach_daily WHERE user = \?1 AND day = \?2$/.test(q))
      return dailies.filter((r) => r.user === a[0] && r.day === a[1]).map((r) => ({ text: r.text }));
    if (/^SELECT text FROM coach_daily WHERE user = \?1 AND day < \?2 ORDER BY day DESC LIMIT 1$/.test(q))
      return dailies.filter((r) => r.user === a[0] && r.day < a[1]).sort((x, y) => (x.day < y.day ? 1 : -1)).slice(0, 1).map((r) => ({ text: r.text }));
    if (/^INSERT OR IGNORE INTO coach_daily/.test(q)) {
      if (!dailies.some((r) => r.user === a[0] && r.day === a[1])) dailies.push({ user: a[0], day: a[1], created_at: a[2], text: a[3], model: a[4], tokens_in: a[5], tokens_out: a[6] });
      return [];
    }
    if (/^SELECT ok, result FROM coach_fill WHERE id = \?1 AND user = \?2$/.test(q))
      return fills.filter((r) => r.id === a[0] && r.user === a[1]).map((r) => ({ ok: r.ok, result: r.result }));
    if (/^SELECT ok, result FROM coach_fill WHERE user = \?1 AND aim LIKE 'plan:%' AND at > \?2 ORDER BY at DESC LIMIT 1$/.test(q))
      return fills.filter((r) => r.user === a[0] && r.aim.startsWith("plan:") && r.at > a[1]).sort((x, y) => y.at - x.at).slice(0, 1).map((r) => ({ ok: r.ok, result: r.result }));
    if (/^INSERT INTO coach_fill/.test(q)) {
      fills.push({ id: a[0], user: a[1], at: a[2], aim: a[3], result: a[4], model: a[5], tokens_in: a[6], tokens_out: a[7], ok: a[8] });
      return [];
    }
    if (/^SELECT COUNT\(\*\) AS n FROM docs WHERE user = \?1$/.test(q))
      return [{ n: docs.filter((d) => d.user === a[0]).length }];
    if (/^SELECT DISTINCT user FROM docs WHERE user != \?1$/.test(q))
      return [...new Set(docs.filter((d) => d.user !== a[0]).map((d) => d.user))].map((user) => ({ user }));
    if (/^UPDATE docs SET user = \?1 WHERE user = \?2$/.test(q)) {
      for (const d of docs) if (d.user === a[1]) d.user = a[0];
      return [];
    }
    if (/^INSERT INTO docs/.test(q)) {
      const hit = docs.find((d) => d.user === a[0] && d.path === a[1]);
      if (hit) { hit.data = a[2]; hit.updated_at = a[3] }
      else docs.push({ user: a[0], path: a[1], data: a[2], updated_at: a[3] });
      return [];
    }
    if (/^DELETE FROM docs WHERE user = \?1 AND path != 'plan\/main'$/.test(q)) {
      const keep = docs.filter((d) => d.user !== a[0] || d.path === "plan/main");
      docs.length = 0; docs.push(...keep);
      return [];
    }
    if (/^DELETE FROM docs WHERE user = \?1$/.test(q)) {
      const keep = docs.filter((d) => d.user !== a[0]);
      docs.length = 0; docs.push(...keep);
      return [];
    }
    if (/^SELECT \(SELECT COUNT\(\*\) FROM coach_log WHERE user = \?1 AND asked_at >= \?2 AND ok = 1\) \+ \(SELECT COUNT\(\*\) FROM coach_debrief WHERE user = \?1 AND created_at >= \?2\) \+ \(SELECT COUNT\(\*\) FROM coach_fill WHERE user = \?1 AND at >= \?2 AND ok = 1\) AS n$/.test(q))
      return [{ n: coachRows.filter((r) => r.user === a[0] && r.asked_at >= a[1] && r.ok === 1).length
        + debriefs.filter((r) => r.user === a[0] && r.created_at >= a[1]).length
        + fills.filter((r) => r.user === a[0] && r.at >= a[1] && r.ok === 1).length }];
    if (/^SELECT week FROM coach_debrief WHERE user = \?1 AND week = \?2$/.test(q))
      return debriefs.filter((r) => r.user === a[0] && r.week === a[1]).map((r) => ({ week: r.week }));
    if (/^INSERT OR IGNORE INTO coach_debrief/.test(q)) {
      if (!debriefs.some((r) => r.user === a[0] && r.week === a[1]))
        debriefs.push({ user: a[0], week: a[1], created_at: a[2], answer: a[3], suggestions: a[4], cites: a[5],
          model: a[6], tokens_in: a[7], tokens_out: a[8], seen: 0, adjust: a[9] || "" });
      return [];
    }
    if (/^SELECT week, created_at, answer, suggestions, cites, seen, adjust FROM coach_debrief WHERE user = \?1 ORDER BY week DESC LIMIT 1$/.test(q))
      return debriefs.filter((r) => r.user === a[0]).sort((x, y) => (x.week < y.week ? 1 : -1)).slice(0, 1);
    if (/^SELECT week, created_at, answer, suggestions, cites, seen, adjust FROM coach_debrief WHERE user = \?1 AND week = \?2$/.test(q))
      return debriefs.filter((r) => r.user === a[0] && r.week === a[1]);
    if (/^UPDATE coach_debrief SET seen = 1 WHERE user = \?1 AND week = \?2$/.test(q)) {
      for (const r of debriefs) if (r.user === a[0] && r.week === a[1]) r.seen = 1;
      return [];
    }
    if (/^INSERT INTO coach_log/.test(q)) {
      // Date.now() can repeat within a test, and a conversation has to keep its order.
      coachRows.push({ id: a[0], user: a[1], asked_at: a[2] + coachRows.length / 1000, question: a[3], answer: a[4],
        cites: a[5], model: a[6], tokens_in: a[7], tokens_out: a[8], ok: a[9], stop: a[10], thread: a[11] });
      return [];
    }
    if (/^SELECT question, answer, asked_at FROM coach_log WHERE user = \?1 AND ok = 1 ORDER BY asked_at DESC LIMIT \?2$/.test(q))
      return coachRows.filter((r) => r.user === a[0] && r.ok === 1)
        .sort((x, y) => y.asked_at - x.asked_at).slice(0, a[1])
        .map((r) => ({ question: r.question, answer: r.answer, asked_at: r.asked_at }));
    if (/^SELECT id, asked_at, question, answer, cites FROM coach_log WHERE user = \?1 AND ok = 1 ORDER BY asked_at DESC LIMIT \?2$/.test(q))
      return coachRows.filter((r) => r.user === a[0] && r.ok === 1)
        .sort((x, y) => y.asked_at - x.asked_at).slice(0, a[1])
        .map((r) => ({ id: r.id, asked_at: r.asked_at, question: r.question, answer: r.answer, cites: r.cites }));
    if (/^SELECT id, asked_at, question, answer, cites, thread FROM coach_log WHERE user = \?1 AND ok = 1 ORDER BY asked_at DESC LIMIT \?2$/.test(q))
      return coachRows.filter((r) => r.user === a[0] && r.ok === 1).sort((x, y) => y.asked_at - x.asked_at).slice(0, a[1])
        .map((r) => ({ id: r.id, asked_at: r.asked_at, question: r.question, answer: r.answer, cites: r.cites, thread: r.thread }));
    if (/^SELECT id, title, short, chunks, updated_at FROM lib_doc ORDER BY id$/.test(q))
      return libDoc.slice().sort((x, y) => (x.id < y.id ? -1 : 1));
    // MTI (articles and plans) is searched apart from the books: `doc IN` for it, `NOT IN` for the rest.
    if (/^SELECT doc, ref, body, bm25\(lib_chunk\) AS score FROM lib_chunk WHERE lib_chunk MATCH \?1 AND doc (IN|NOT IN) \(\?3, \?4\) ORDER BY score LIMIT \?2$/.test(q)) {
      const only = / AND doc IN /.test(q);
      return fts(a[0]).filter((h) => [a[2], a[3]].includes(h.doc) === only).slice(0, a[1]);
    }
    if (/^SELECT token, updated_at FROM cal_feeds WHERE user = \?1$/.test(q))
      return feeds.filter((f) => f.user === a[0]).map((f) => ({ token: f.token, updated_at: f.updated_at }));
    if (/^SELECT ics FROM cal_feeds WHERE token = \?1$/.test(q))
      return feeds.filter((f) => f.token === a[0]).map((f) => ({ ics: f.ics }));
    if (/^INSERT INTO cal_feeds/.test(q)) {
      const hit = feeds.find((f) => f.user === a[1]);
      if (hit) { hit.token = a[0]; hit.ics = ""; hit.updated_at = a[2] }
      else feeds.push({ token: a[0], user: a[1], ics: "", updated_at: a[2] });
      return [];
    }
    if (/^UPDATE cal_feeds SET ics = \?1, updated_at = \?2 WHERE user = \?3$/.test(q)) {
      const hit = feeds.find((f) => f.user === a[2]);
      if (hit) { hit.ics = a[0]; hit.updated_at = a[1] }
      return [];
    }
    if (/^DELETE FROM cal_feeds WHERE user = \?1$/.test(q)) {
      const keep = feeds.filter((f) => f.user !== a[0]);
      feeds.length = 0; feeds.push(...keep);
      return [];
    }
    if (/^SELECT user, COUNT\(\*\) AS docs,.*FROM docs GROUP BY user/.test(q)) {
      const by = new Map();
      for (const d of docs) {
        const r = by.get(d.user) || { user: d.user, docs: 0, logs: 0, bytes: 0, last: 0 };
        r.docs++; if (d.path.startsWith("logs/")) r.logs++;
        r.bytes += d.data.length; r.last = Math.max(r.last, d.updated_at);
        by.set(d.user, r);
      }
      return [...by.values()].sort((x, y) => y.last - x.last);
    }
    if (/^INSERT INTO admin_log/.test(q)) {
      adminLog.push({ at: a[0], actor: a[1], action: a[2], subject: a[3], detail: a[4] });
      return [];
    }
    if (/^SELECT at, actor, action, subject, detail FROM admin_log/.test(q))
      return [...adminLog].sort((x, y) => y.at - x.at).slice(0, 100);
    if (/^SELECT id, slot, name, gear, hidden FROM acc_catalog$/.test(q))
      return cat.map((c) => ({ ...c }));
    if (/^INSERT INTO acc_catalog/.test(q)) {
      const row = { id: a[0], slot: a[1], name: a[2], gear: a[3], hidden: a[4], updated_at: a[5] };
      const i = cat.findIndex((c) => c.id === row.id);
      if (i >= 0) cat[i] = row; else cat.push(row);
      return [];
    }
    if (/^DELETE FROM acc_catalog WHERE id = \?1$/.test(q)) {
      const keep = cat.filter((c) => c.id !== a[0]);
      cat.length = 0; cat.push(...keep);
      return [];
    }
    if (/^DELETE FROM coach_log WHERE user = \?1$/.test(q)) {
      const keep = coachRows.filter((r) => r.user !== a[0]);
      coachRows.length = 0; coachRows.push(...keep);
      return [];
    }
    if (/^DELETE FROM coach_fill WHERE user = \?1$/.test(q)) {
      const keep = fills.filter((r) => r.user !== a[0]);
      fills.length = 0; fills.push(...keep);
      return [];
    }
    if (/^DELETE FROM coach_debrief WHERE user = \?1$/.test(q)) {
      const keep = debriefs.filter((r) => r.user !== a[0]);
      debriefs.length = 0; debriefs.push(...keep);
      return [];
    }
    if (/^DELETE FROM coach_daily WHERE user = \?1$/.test(q)) {
      const keep = dailies.filter((r) => r.user !== a[0]);
      dailies.length = 0; dailies.push(...keep);
      return [];
    }
    if (/^DELETE FROM reports WHERE user = \?1$/.test(q)) {
      const keep = reports.filter((r) => r.user !== a[0]);
      reports.length = 0; reports.push(...keep);
      return [];
    }
    throw new Error("fakeDB does not know this query: " + q);
  };
  const batches = [];
  // The library is loaded by wrangler rather than through the API, so tests seed it.
  const seedLib = (d, cs) => { libDoc.push({ ...d, chunks: cs.length });
    for (const c of cs) libChunk.push({ doc: d.id, ...c }) };
  return {
    docs, feeds, adminLog, cat, batches, seedLib, coachRows, debriefs, fills, dailies, reports,
    prepare(sql) {
      // A statement can be run with or without parameters, like the real binding.
      const made = (args) => ({
        __sql: sql, __args: args,
        all: async () => ({ results: exec(sql, args) }),
        first: async () => exec(sql, args)[0] || null,
        run: async () => (exec(sql, args), {}),
      });
      return Object.assign(made([]), { bind: (...args) => made(args) });
    },
    async batch(stmts) { batches.push(stmts.map((s) => norm(s.__sql))); for (const s of stmts) exec(s.__sql, s.__args); return [] },
  };
}

function dbEnv(extra = {}) {
  const db = fakeDB();
  return Object.assign({ DB: db, BACKUPS: fakeKV(), R2BACKUPS: fakeR2(), ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD }, extra);
}
const put = (env, path, body, token) => call2(env, "doc/" + path, { method: "PUT", body: JSON.stringify(body) }, token);
async function call2(env, route, init, token) {
  const { handleApi } = await load();
  const headers = Object.assign({}, init?.headers, token ? { "cf-access-jwt-assertion": token } : {});
  return handleApi(new Request("https://operatorblack.com/api/" + route, Object.assign({}, init, { headers })), env);
}
const nBackups = (store) => [...store.m.keys()].filter((k) => !k.endsWith("_check")).length;
// The fake's exec() closes over its own arrays, so reassigning env.DB.docs silently
// detaches the test from the database. Mutate in place.
const clearUser = (env, user) => { const keep = env.DB.docs.filter((d) => d.user !== user); env.DB.docs.length = 0; env.DB.docs.push(...keep) };
const seedDocs = (env, user, obj) => { for (const [p, v] of Object.entries(obj)) env.DB.docs.push({ user, path: p, data: JSON.stringify(v), updated_at: 1 }) };

/* ---------------- restore ---------------- */

test("restoring replaces everything you have with the file's", async () => {
  const k = await setupKeys(); const token = await mint(k.a);
  const env = dbEnv();
  seedDocs(env, "lifter@example.com", {
    "plan/main": { bar: 45, old: true },
    "logs/2026-01-01": { date: "2026-01-01" },
    "logs/2026-01-02": { date: "2026-01-02" },
  });

  const file = {
    backedUpAt: "2026-09-01T09:00:00Z",
    plan: { bar: 20, fresh: true },
    logs: { "2026-05-05": { date: "2026-05-05", done: true } },
    programs: { "block-1": { id: "block-1" } },
  };
  const res = await call2(env, "restore", { method: "POST", body: JSON.stringify(file) }, token);
  a.equal(res.status, 200);
  const out = await res.json();
  a.deepEqual(out.restored, { plan: true, logs: 1, programs: 1 });
  a.equal(out.from, "2026-09-01T09:00:00Z");

  const mine = env.DB.docs.filter((d) => d.user === "lifter@example.com");
  a.deepEqual(mine.map((d) => d.path).sort(), ["logs/2026-05-05", "plan/main", "programs/block-1"]);
  a.deepEqual(JSON.parse(mine.find((d) => d.path === "plan/main").data), { bar: 20, fresh: true }, "the old plan is gone, not merged");
  a.ok(!mine.some((d) => d.path === "logs/2026-01-01"), "and days not in the file are gone");

  // One batch, delete first: a half-finished restore would be worse than none.
  a.equal(env.DB.batches.length, 1, "it is a single batch");
  a.match(env.DB.batches[0][0], /^DELETE FROM docs WHERE user/, "clearing out comes first");
  a.equal(env.DB.batches[0].length, 4, "then one insert per document");
});

test("a restore takes a safety copy of what it is about to destroy", async () => {
  const k = await setupKeys(); const token = await mint(k.a);
  const env = dbEnv();
  seedDocs(env, "lifter@example.com", { "plan/main": { bar: 45 }, "logs/2026-01-01": { date: "2026-01-01" } });

  const res = await call2(env, "restore", { method: "POST", body: JSON.stringify({ logs: {}, plan: { bar: 20 } }) }, token);
  const out = await res.json();
  a.match(out.safetyBackup, /^\d{4}-\d{2}-\d{2}-before-restore-\d{6}$/, "time-stamped, so two restores in a day both keep one");

  const { readBackup } = await load();
  const saved = JSON.parse(await readBackup(env, "lifter@example.com", out.safetyBackup));
  a.deepEqual(saved.plan, { bar: 45 }, "it holds what was there before, not after");
  a.deepEqual(Object.keys(saved.logs), ["2026-01-01"]);
});

test("a file that is not a backup is refused before anything is touched", async () => {
  const k = await setupKeys();
  for (const [body, status, why] of [
    ["not json at all", 400, "not JSON"],
    [JSON.stringify(null), 400, "null"],
    [JSON.stringify({ plan: {} }), 400, "no logs in it"],
    [JSON.stringify({ logs: "nope" }), 400, "logs is not an object"],
  ]) {
    const env = dbEnv();
    seedDocs(env, "lifter@example.com", { "plan/main": { bar: 45 } });
    const res = await call2(env, "restore", { method: "POST", body }, await mint(k.a));
    a.equal(res.status, status, why);
    a.equal(env.DB.docs.length, 1, `${why}: existing data is untouched`);
    a.equal(env.DB.batches.length, 0, `${why}: nothing was written`);
  }
  a.ok(k);
});

test("rubbish inside a backup is skipped, not restored", async () => {
  const k = await setupKeys(); const token = await mint(k.a);
  const env = dbEnv();
  const file = {
    plan: [1, 2, 3],                                   // an array is not a plan
    logs: { "2026-05-05": { ok: true }, "not-a-date": { x: 1 }, "2026-05-06": null },
    programs: { "good-1": { id: "good-1" }, "BAD ID": { x: 1 } },
  };
  const res = await call2(env, "restore", { method: "POST", body: JSON.stringify(file) }, token);
  const out = await res.json();
  a.deepEqual(out.restored, { plan: false, logs: 1, programs: 1 }, "only the well-formed entries");
  const paths = env.DB.docs.filter((d) => d.user === "lifter@example.com").map((d) => d.path).sort();
  a.deepEqual(paths, ["logs/2026-05-05", "programs/good-1"]);
});

test("restoring is scoped to you, and cannot reach anyone else's rows", async () => {
  const k = await setupKeys();
  const env = dbEnv();
  seedDocs(env, "lifter@example.com", { "plan/main": { mine: true } });
  seedDocs(env, "someone.else@example.com", { "plan/main": { theirs: true }, "logs/2026-02-02": { date: "2026-02-02" } });

  await call2(env, "restore", { method: "POST", body: JSON.stringify({ logs: {}, plan: { replaced: true } }) }, await mint(k.a));

  const theirs = env.DB.docs.filter((d) => d.user === "someone.else@example.com");
  a.equal(theirs.length, 2, "their documents are all still there");
  a.deepEqual(JSON.parse(theirs.find((d) => d.path === "plan/main").data), { theirs: true }, "and unchanged");
});

/* ---------------- document routes ---------------- */

test("documents are stored under the signed-in person and nobody else", async () => {
  const k = await setupKeys();
  const env = dbEnv();
  seedDocs(env, "someone.else@example.com", { "plan/main": { theirs: true }, "logs/2026-02-02": { date: "2026-02-02" } });

  a.equal((await put(env, "plan/main", { bar: 45 }, await mint(k.a))).status, 204, "stored, nothing to say back");
  a.equal((await put(env, "logs/2026-03-03", { date: "2026-03-03" }, await mint(k.a))).status, 204);

  const state = await (await call2(env, "state", {}, await mint(k.a))).json();
  a.equal(state.user, "lifter@example.com");
  a.deepEqual(state.plan, { bar: 45 });
  a.deepEqual(Object.keys(state.logs), ["2026-03-03"], "their day is not in my state");
  a.ok(!JSON.stringify(state).includes("theirs"), "nothing of theirs leaks through");

  // A second write replaces rather than duplicating.
  await put(env, "plan/main", { bar: 20 }, await mint(k.a));
  a.equal(env.DB.docs.filter((d) => d.user === "lifter@example.com" && d.path === "plan/main").length, 1);
});

test("only the three document shapes are writable, and only by PUT", async () => {
  const k = await setupKeys(); const env = dbEnv();
  for (const bad of ["plan/other", "logs/nope", "programs/Has Spaces", "../plan/main", "backups/x",
                     "logs/2026-13-99", "logs/2026-02-31", "logs/2026-00-00"]) {
    const res = await put(env, bad, { x: 1 }, await mint(k.a));
    a.equal(res.status, 404, `${bad} is not a document path`);
  }
  for (const good of ["plan/main", "logs/2026-03-03", "logs/2024-02-29", "programs/block-1"]) {
    a.equal((await put(env, good, { x: 1 }, await mint(k.a))).status, 204, good);
  }
  a.equal(env.DB.docs.filter((d) => d.path.startsWith("logs/")).length, 2, "both real days, no impossible ones");
  const get = await call2(env, "doc/plan/main", { method: "GET" }, await mint(k.a));
  a.equal(get.status, 405, "documents are written, not read, through this route");
});

test("a document body has to be a JSON object of a sane size", async () => {
  const k = await setupKeys(); const env = dbEnv();
  const send = (body) => call2(env, "doc/plan/main", { method: "PUT", body }, undefined);
  const tok = async () => mint(k.a);

  a.equal((await call2(env, "doc/plan/main", { method: "PUT", body: "{oops" }, await tok())).status, 400, "not JSON");
  a.equal((await call2(env, "doc/plan/main", { method: "PUT", body: "[1,2]" }, await tok())).status, 400, "an array is not a document");
  a.equal((await call2(env, "doc/plan/main", { method: "PUT", body: "null" }, await tok())).status, 400, "null is not a document");
  a.equal((await call2(env, "doc/plan/main", { method: "PUT", body: JSON.stringify({ big: "x".repeat(300 * 1024) }) }, await tok())).status, 413, "too large");
  a.equal(env.DB.docs.length, 0, "and none of that was stored");
  a.ok(send);
});

/* ---------------- the calendar endpoints ---------------- */

test("the calendar feed is off until you turn it on, and then has an address", async () => {
  const k = await setupKeys(); const env = dbEnv();
  const tok = async () => mint(k.a);

  a.deepEqual(await (await call2(env, "calendar", {}, await tok())).json(), { enabled: false });

  const on = await (await call2(env, "calendar/on", { method: "POST" }, await tok())).json();
  a.equal(on.enabled, true);
  a.match(on.url, /^https:\/\/operatorblack\.com\/cal\/[0-9a-f]{32}\.ics$/, "an unguessable address");

  const again = await (await call2(env, "calendar/on", { method: "POST" }, await tok())).json();
  a.equal(again.url, on.url, "turning it on twice keeps the same address");
});

test("the feed serves what the app uploaded, to anyone with the address and nobody else", async () => {
  const { calendarFeed } = await load();
  const k = await setupKeys(); const env = dbEnv();
  const on = await (await call2(env, "calendar/on", { method: "POST" }, await mint(k.a))).json();
  const token = on.url.match(/cal\/([0-9a-f]{32})\.ics/)[1];

  a.equal((await calendarFeed(token, env)).status, 404, "nothing to serve before the app uploads");

  const ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n";
  a.equal((await call2(env, "calendar/ics", { method: "PUT", body: ics }, await mint(k.a))).status, 200);

  const feed = await calendarFeed(token, env);
  a.equal(feed.status, 200);
  a.match(feed.headers.get("content-type"), /^text\/calendar/, "served as a calendar, not a download");
  a.equal(await feed.text(), ics);

  a.equal((await calendarFeed("0".repeat(32), env)).status, 404, "an unknown token gets nothing");
  a.equal((await calendarFeed("../../etc/passwd", env)).status, 404, "and nothing that is not a token");
});

test("only a calendar can be uploaded, and only to a feed that exists", async () => {
  const k = await setupKeys(); const env = dbEnv();
  const ics = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n";
  a.equal((await call2(env, "calendar/ics", { method: "PUT", body: ics }, await mint(k.a))).status, 409, "no feed to upload to yet");

  await call2(env, "calendar/on", { method: "POST" }, await mint(k.a));
  a.equal((await call2(env, "calendar/ics", { method: "PUT", body: "<html>hello" }, await mint(k.a))).status, 400, "that is not a calendar");
  a.equal((await call2(env, "calendar/ics", { method: "PUT", body: "B".repeat(300 * 1024) }, await mint(k.a))).status, 413, "too large");
});

test("a new address kills the old one, and turning it off removes it", async () => {
  const { calendarFeed } = await load();
  const k = await setupKeys(); const env = dbEnv();
  const first = await (await call2(env, "calendar/on", { method: "POST" }, await mint(k.a))).json();
  const t1 = first.url.match(/cal\/([0-9a-f]{32})\.ics/)[1];
  await call2(env, "calendar/ics", { method: "PUT", body: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n" }, await mint(k.a));
  a.equal((await calendarFeed(t1, env)).status, 200);

  const second = await (await call2(env, "calendar/rotate", { method: "POST" }, await mint(k.a))).json();
  const t2 = second.url.match(/cal\/([0-9a-f]{32})\.ics/)[1];
  a.notEqual(t2, t1, "a different address");
  a.equal((await calendarFeed(t1, env)).status, 404, "the shared link stops working immediately");
  a.equal((await calendarFeed(t2, env)).status, 404, "and the new one is empty until the app uploads again");

  await call2(env, "calendar/ics", { method: "PUT", body: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n" }, await mint(k.a));
  a.equal((await calendarFeed(t2, env)).status, 200);
  await call2(env, "calendar/off", { method: "POST" }, await mint(k.a));
  a.equal((await calendarFeed(t2, env)).status, 404, "off means gone");
  a.equal(env.DB.feeds.length, 0);
});

test("a day that cannot happen is not restored either", async () => {
  const k = await setupKeys(); const env = dbEnv();
  const file = { logs: { "2026-02-31": { x: 1 }, "2026-13-01": { x: 1 }, "2024-02-29": { ok: true }, "2026-03-03": { ok: true } } };
  const out = await (await call2(env, "restore", { method: "POST", body: JSON.stringify(file) }, await mint(k.a))).json();
  a.equal(out.restored.logs, 2, "the leap day and the ordinary day, not the impossible ones");
  a.deepEqual(env.DB.docs.filter((d) => d.user === "lifter@example.com").map((d) => d.path).sort(),
    ["logs/2024-02-29", "logs/2026-03-03"]);
});

test("a backup is read straight back and checked, and a bad write is caught", async () => {
  const { backupNow, readCheck } = await load();
  const env = fakeEnv({ docs: [{ path: "plan/main", data: "{}" }, { path: "logs/2026-10-05", data: "{}" }] });

  const good = await backupNow(env, USER, { manual: true });
  a.equal(good.verified, true, "a healthy round trip verifies");
  const check = await readCheck(env, USER);
  a.equal(check.ok, true);
  a.equal(check.name, good.name, "and the record says which backup it checked");
  a.equal(check.logs, 1);

  // A store that accepts a write and gives back something else is the failure this
  // exists to catch: it looks fine until the day you need the file.
  const env2 = fakeEnv({ docs: [{ path: "logs/2026-10-05", data: "{}" }] });
  const realPut = env2.R2BACKUPS.put.bind(env2.R2BACKUPS);
  // Truncate the backup itself but not the record of the check, or the test would be
  // measuring the wrong write.
  env2.R2BACKUPS.put = async (key, body, opts) => realPut(key, key.endsWith("_check") ? body : body.slice(0, 20), opts);
  const bad = await backupNow(env2, USER, { manual: true });
  a.equal(bad.verified, false, "a truncated write does not pass");
  a.equal((await readCheck(env2, USER)).ok, false, "and the record says so");

  // A store that loses it entirely.
  const env3 = fakeEnv({ docs: [{ path: "logs/2026-10-05", data: "{}" }] });
  env3.R2BACKUPS.put = async () => {};
  a.equal((await backupNow(env3, USER, { manual: true })).verified, false, "nor does a write that vanished");

  // The subtle one: a store that hands back valid JSON of the right shape, but not the
  // bytes we gave it. Counts alone would say this is fine.
  const env4 = fakeEnv({ docs: [{ path: "logs/2026-10-05", data: "{}" }] });
  const realPut4 = env4.R2BACKUPS.put.bind(env4.R2BACKUPS);
  env4.R2BACKUPS.put = async (key, body, opts) =>
    realPut4(key, key.endsWith("_check") ? body : JSON.stringify({ ...JSON.parse(body), meddled: true }), opts);
  a.equal((await backupNow(env4, USER, { manual: true })).verified, false, "nor one that came back altered");
});

test("the verification record is reported alongside the backups, not as one", async () => {
  const k = await setupKeys();
  const { backupNow } = await load();
  const env = dbEnv();
  seedDocs(env, "lifter@example.com", { "logs/2026-10-05": { date: "2026-10-05" } });
  await backupNow(env, "lifter@example.com", { manual: true });

  const out = await (await call2(env, "backups", {}, await mint(k.a))).json();
  a.equal(out.backups.length, 1, "one backup");
  a.ok(!out.backups.some((b) => b.name.includes("_check")), "the record is not listed as one");
  a.equal(out.check.ok, true, "it comes back on its own");
  a.equal(out.check.name, out.backups[0].name);
});

/* ---------------- administration ---------------- */

const adminEnv = () => dbEnv({ ADMIN_EMAILS: "lifter@example.com" });
const asOther = async (k) => mint(k.a, { email: "someone.else@example.com" });

test("the admin routes do not exist unless you are one", async () => {
  const k = await setupKeys();
  // Not an admin: every route is a 404, not a 403. A 403 would confirm it is there.
  const plain = dbEnv();
  for (const [r, m] of [["admin/users", "GET"], ["admin/log", "GET"], ["admin/users/x@y.com", "DELETE"]]) {
    const res = await call2(plain, r, { method: m, body: m === "DELETE" ? "{}" : undefined }, await mint(k.a));
    a.equal(res.status, 404, `${m} ${r} is invisible`);
  }
  // Being on the list is what grants it, and only for that address.
  const env = adminEnv();
  a.equal((await call2(env, "admin/users", {}, await mint(k.a))).status, 200, "the admin gets in");
  a.equal((await call2(env, "admin/users", {}, await asOther(k))).status, 404, "nobody else does");
  // And the signed-in identity decides it, not anything the page sends.
  a.equal((await call2(env, "admin/users", { headers: { "x-admin": "1" } }, await asOther(k))).status, 404);
});

test("the people list is counts and dates, never anyone's training", async () => {
  const k = await setupKeys(); const env = adminEnv();
  seedDocs(env, "lifter@example.com", { "plan/main": { bar: 45 }, "logs/2026-10-01": { date: "2026-10-01" } });
  seedDocs(env, "someone.else@example.com", {
    "plan/main": { bar: 20, secretNote: "my back hurts" },
    "logs/2026-10-02": { date: "2026-10-02", bodyweight: 196 },
    "logs/2026-10-03": { date: "2026-10-03" },
  });

  const res = await call2(env, "admin/users", {}, await mint(k.a));
  const body = await res.json();
  const them = body.users.find((u) => u.user === "someone.else@example.com");
  a.equal(them.docs, 3);
  a.equal(them.logs, 2, "logged days are counted");
  a.ok(them.bytes > 0, "and sized");
  a.ok(them.last, "with a last-activity date");

  const raw = JSON.stringify(body);
  a.ok(!raw.includes("my back hurts"), "no plan contents");
  a.ok(!raw.includes("196"), "no bodyweight");
  a.equal(body.users.find((u) => u.user === "lifter@example.com").admin, true, "admins are marked");
  a.equal(body.me, "lifter@example.com");
});

test("clearing someone takes everything they have, and nothing of anyone else's", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const { backupNow, listBackups, readCheck } = await load();
  const victim = "someone.else@example.com";

  seedDocs(env, victim, { "plan/main": { bar: 20 }, "logs/2026-10-02": { date: "2026-10-02" } });
  seedDocs(env, "lifter@example.com", { "plan/main": { bar: 45 }, "logs/2026-10-01": { date: "2026-10-01" } });
  env.DB.coachRows.push({ id: "c1", user: victim }, { id: "c2", user: "lifter@example.com" });
  env.DB.fills.push({ id: "f1", user: victim }, { id: "f2", user: "lifter@example.com" });
  env.DB.debriefs.push({ user: victim, week: "2026-10-05" }, { user: "lifter@example.com", week: "2026-10-05" });
  env.DB.dailies.push({ user: victim, day: "2026-10-05" }, { user: "lifter@example.com", day: "2026-10-05" });
  env.DB.reports.push({ user: victim, body: "bug" }, { user: "lifter@example.com", body: "mine" });
  await backupNow(env, victim, { manual: true });
  await call2(env, "calendar/on", { method: "POST" }, await asOther(k));
  a.equal(env.DB.feeds.length, 1, "they have a calendar feed");
  a.ok((await listBackups(env, victim)).length === 1, "and a backup");

  const res = await call2(env, "admin/users/" + encodeURIComponent(victim),
    { method: "DELETE", body: JSON.stringify({ confirm: victim }) }, await mint(k.a));
  a.equal(res.status, 200);
  const out = (await res.json()).removed;
  a.equal(out.docs, 2);
  a.equal(out.backups, 1);
  a.equal(out.calendar, true);
  a.equal(out.coach, true);
  a.equal(out.reports, true);

  a.equal(env.DB.docs.filter((d) => d.user === victim).length, 0, "no documents left");
  a.equal((await listBackups(env, victim)).length, 0, "no backups left");
  a.equal(await readCheck(env, victim), null, "and the backup check record went too");
  a.equal(env.DB.feeds.length, 0, "the calendar feed is gone");
  for (const list of [env.DB.coachRows, env.DB.fills, env.DB.debriefs, env.DB.dailies, env.DB.reports]) {
    a.equal(list.filter((r) => r.user === victim).length, 0, "victim coach/report rows gone");
    a.equal(list.filter((r) => r.user === "lifter@example.com").length, 1, "other user coach/report rows kept");
  }

  // Everyone else is untouched.
  a.equal(env.DB.docs.filter((d) => d.user === "lifter@example.com").length, 2, "my data is still here");
});

test("a removal needs the address typed back, and cannot be aimed at yourself", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const victim = "someone.else@example.com";
  seedDocs(env, victim, { "plan/main": { bar: 20 } });
  seedDocs(env, "lifter@example.com", { "plan/main": { bar: 45 } });
  const del = (who, body) => call2(env, "admin/users/" + encodeURIComponent(who), { method: "DELETE", body: JSON.stringify(body) }, mintSync);
  let mintSync = await mint(k.a);

  for (const body of [{}, { confirm: "" }, { confirm: "someone.else@example.co" }, { confirm: "lifter@example.com" }]) {
    const res = await call2(env, "admin/users/" + encodeURIComponent(victim),
      { method: "DELETE", body: JSON.stringify(body) }, await mint(k.a));
    a.equal(res.status, 400, `confirm=${JSON.stringify(body.confirm)} is refused`);
  }
  a.equal(env.DB.docs.filter((d) => d.user === victim).length, 1, "and they still have their data");

  // Your own account is not removable from here: that is a mistake with no undo.
  const self = await call2(env, "admin/users/" + encodeURIComponent("lifter@example.com"),
    { method: "DELETE", body: JSON.stringify({ confirm: "lifter@example.com" }) }, await mint(k.a));
  a.equal(self.status, 400);
  a.equal(env.DB.docs.filter((d) => d.user === "lifter@example.com").length, 1);

  // A nonsense address is rejected before anything is touched.
  a.equal((await call2(env, "admin/users/" + encodeURIComponent("not-an-address"),
    { method: "DELETE", body: JSON.stringify({ confirm: "not-an-address" }) }, await mint(k.a))).status, 400);
  a.ok(del);
});

test("exports and removals are written down, and the record is not editable from the app", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const victim = "someone.else@example.com";
  seedDocs(env, victim, { "plan/main": { bar: 20 }, "logs/2026-10-02": { date: "2026-10-02" } });

  const ex = await call2(env, "admin/users/" + encodeURIComponent(victim) + "/export", {}, await mint(k.a));
  a.equal(ex.status, 200);
  a.match(ex.headers.get("content-disposition"), /attachment; filename=/, "it downloads");
  const file = await ex.json();
  a.equal(file.user, victim);
  a.deepEqual(Object.keys(file.logs), ["2026-10-02"], "the whole file, which is what handing it back means");

  await call2(env, "admin/users/" + encodeURIComponent(victim),
    { method: "DELETE", body: JSON.stringify({ confirm: victim }) }, await mint(k.a));

  const log = (await (await call2(env, "admin/log", {}, await mint(k.a))).json()).log;
  a.equal(log.length, 2, "both actions recorded");
  a.deepEqual(log.map((e) => e.action).sort(), ["delete", "export"]);
  a.ok(log.every((e) => e.actor === "lifter@example.com"), "with who did it");
  a.ok(log.every((e) => e.subject === victim), "and to whom");

  // There is no route that writes or clears the record.
  for (const m of ["POST", "PUT", "DELETE"]) {
    a.equal((await call2(env, "admin/log", { method: m, body: "{}" }, await mint(k.a))).status, 404, `${m} /admin/log`);
  }
});

test("state tells the page whether it is an admin, and tells nobody else", async () => {
  const k = await setupKeys(); const env = adminEnv();
  a.equal((await (await call2(env, "state", {}, await mint(k.a))).json()).admin, true);
  a.equal((await (await call2(env, "state", {}, await asOther(k))).json()).admin, undefined, "absent, not false");
  a.equal((await (await call2(dbEnv(), "state", {}, await mint(k.a))).json()).admin, undefined, "nobody is an admin by default");
});

test("an administrator is an ordinary user too, with the sharp edges guarded", async () => {
  const k = await setupKeys();
  // The secret is typed by hand into a prompt, so spacing and case must not decide it.
  for (const secret of ["lifter@example.com", " lifter@example.com ", "LIFTER@Example.COM",
                        "someone@else.com, lifter@example.com", "lifter@example.com,"]) {
    const env = dbEnv({ ADMIN_EMAILS: secret });
    a.equal((await (await call2(env, "state", {}, await mint(k.a))).json()).admin, true, `secret ${JSON.stringify(secret)}`);
  }
  // A near-miss is not a match.
  for (const secret of ["lifter@example.co", "lifter@example.com.au", "ifter@example.com", ""]) {
    const env = dbEnv({ ADMIN_EMAILS: secret });
    a.equal((await (await call2(env, "state", {}, await mint(k.a))).json()).admin, undefined, `secret ${JSON.stringify(secret)}`);
  }

  // Being an admin changes nothing about using the app normally.
  const env = adminEnv();
  seedDocs(env, "lifter@example.com", { "plan/main": { bar: 45 }, "logs/2026-10-01": { date: "2026-10-01" } });
  const st = await (await call2(env, "state", {}, await mint(k.a))).json();
  a.deepEqual(st.plan, { bar: 45 }, "my own training still comes back");
  a.deepEqual(Object.keys(st.logs), ["2026-10-01"]);

  // I appear in my own list, flagged, and cannot be removed from there however hard I try.
  const list = (await (await call2(env, "admin/users", {}, await mint(k.a))).json()).users;
  const me = list.find((u) => u.user === "lifter@example.com");
  a.equal(me.admin, true);
  a.equal(me.logs, 1, "with my real counts, like anyone else");
  for (const confirm of ["lifter@example.com", "LIFTER@EXAMPLE.COM"]) {
    const res = await call2(env, "admin/users/" + encodeURIComponent("lifter@example.com"),
      { method: "DELETE", body: JSON.stringify({ confirm }) }, await mint(k.a));
    a.equal(res.status, 400, "the self-delete guard holds");
  }
  a.equal(env.DB.docs.filter((d) => d.user === "lifter@example.com").length, 2, "and my data is intact");

  // Deleting my ordinary data is still possible the ordinary way, through restore.
  a.equal((await call2(env, "restore", { method: "POST", body: JSON.stringify({ logs: {} }) }, await mint(k.a))).status, 200,
    "being an admin does not lock me out of my own account's normal routes");
});

test("an admin can put a person's backup back, with their current data saved first", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const { backupNow, listBackups, readBackup } = await load();
  const who = "someone.else@example.com";

  // They have a week of training, and a backup of it.
  seedDocs(env, who, { "plan/main": { bar: 45, maxes: { squat: 255 } }, "logs/2026-10-01": { date: "2026-10-01" }, "logs/2026-10-02": { date: "2026-10-02" } });
  const good = await backupNow(env, who, { manual: true });
  a.equal(good.verified, true);

  // Then they wreck it.
  clearUser(env, who);
  seedDocs(env, who, { "plan/main": { bar: 45, maxes: {} } });
  a.equal(env.DB.docs.filter((d) => d.user === who).length, 1, "a day later, almost nothing left");

  const list = await (await call2(env, "admin/users/" + encodeURIComponent(who) + "/backups", {}, await mint(k.a))).json();
  a.equal(list.backups.length, 1, "their backups are listed");
  a.equal(list.backups[0].name, good.name);

  const res = await call2(env, "admin/users/" + encodeURIComponent(who) + "/restore",
    { method: "POST", body: JSON.stringify({ name: good.name, confirm: who }) }, await mint(k.a));
  a.equal(res.status, 200);
  const out = await res.json();
  a.equal(out.restored.logs, 2, "both days are back");
  a.match(out.safetyBackup, /before-restore/, "and what they had a moment ago was kept");

  const back = env.DB.docs.filter((d) => d.user === who);
  a.deepEqual(back.map((d) => d.path).sort(), ["logs/2026-10-01", "logs/2026-10-02", "plan/main"]);
  a.deepEqual(JSON.parse(back.find((d) => d.path === "plan/main").data).maxes, { squat: 255 }, "with their maxes");

  // The safety copy really holds the broken state, so this is undoable.
  const safety = JSON.parse(await readBackup(env, who, out.safetyBackup));
  a.deepEqual(safety.plan.maxes, {}, "the before-restore copy is what they had, not what they got");
  a.ok((await listBackups(env, who)).length >= 2);
});

test("restoring for someone needs the same bar as removing them", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const { backupNow } = await load();
  const who = "someone.else@example.com";
  seedDocs(env, who, { "plan/main": { bar: 45 }, "logs/2026-10-01": { date: "2026-10-01" } });
  const good = await backupNow(env, who, { manual: true });
  const before = JSON.stringify(env.DB.docs.filter((d) => d.user === who));

  const post = (body, token) => call2(env, "admin/users/" + encodeURIComponent(who) + "/restore",
    { method: "POST", body: JSON.stringify(body) }, token);

  a.equal((await post({ name: good.name }, await mint(k.a))).status, 400, "no confirmation");
  a.equal((await post({ name: good.name, confirm: "wrong@example.com" }, await mint(k.a))).status, 400, "the wrong address");
  a.equal((await post({ confirm: who }, await mint(k.a))).status, 404, "no backup named");
  a.equal((await post({ name: "2099-01-01", confirm: who }, await mint(k.a))).status, 404, "a backup that is not there");
  a.equal((await post({ name: "../../etc/passwd", confirm: who }, await mint(k.a))).status, 404, "nor a path");
  // The verification record sits beside the backups under a name no backup can have.
  // It must not be reachable as one: it parses as JSON and would otherwise get as far
  // as the restore itself before being turned away.
  a.equal((await post({ name: "_check", confirm: who }, await mint(k.a))).status, 404, "the check record is not a backup");

  // And not at all unless you are an admin.
  a.equal((await call2(dbEnv(), "admin/users/x@y.com/restore", { method: "POST", body: "{}" }, await mint(k.a))).status, 404);

  a.equal(JSON.stringify(env.DB.docs.filter((d) => d.user === who)), before, "none of that touched their data");
});

test("a restore done for someone is written to the audit log", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const { backupNow } = await load();
  const who = "someone.else@example.com";
  seedDocs(env, who, { "plan/main": { bar: 45 }, "logs/2026-10-01": { date: "2026-10-01" } });
  const good = await backupNow(env, who, { manual: true });

  await call2(env, "admin/users/" + encodeURIComponent(who) + "/restore",
    { method: "POST", body: JSON.stringify({ name: good.name, confirm: who }) }, await mint(k.a));

  const log = (await (await call2(env, "admin/log", {}, await mint(k.a))).json()).log;
  const entry = log.find((e) => e.action === "restore");
  a.ok(entry, "it is recorded");
  a.equal(entry.subject, who);
  a.equal(entry.actor, "lifter@example.com");
  const d = JSON.parse(entry.detail);
  a.equal(d.from, good.name, "which backup it came from");
  a.match(d.safety, /before-restore/, "and where their previous data went");
});

test("the shared catalogue is readable by everyone and writable only by an admin", async () => {
  const k = await setupKeys(); const env = adminEnv();

  // It reaches every user with their state, admin or not.
  a.deepEqual((await (await call2(env, "state", {}, await asOther(k))).json()).catalog, []);

  const add = (body, token) => call2(env, "admin/catalog", { method: "POST", body: JSON.stringify(body) }, token);
  a.equal((await add({ slot: "biceps", name: "Spider curl", gear: "EZ bar" }, await asOther(k))).status, 404, "not for an ordinary user");

  const res = await add({ slot: "biceps", name: "Spider curl", gear: "EZ bar" }, await mint(k.a));
  a.equal(res.status, 200);
  const cat = (await res.json()).catalog;
  a.equal(cat.length, 1);
  a.equal(cat[0].id, "cat-spider-curl", "the id is made from the name and cannot collide with a built-in");
  a.equal(cat[0].name, "Spider curl");
  a.equal(cat[0].hidden, false);

  // And now everyone sees it, including people who are not admins.
  const theirs = (await (await call2(env, "state", {}, await asOther(k))).json()).catalog;
  a.equal(theirs.length, 1);
  a.equal(theirs[0].name, "Spider curl");
});

test("retiring a built-in is a row, and removing an addition takes it away", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const post = (b) => call2(env, "admin/catalog", { method: "POST", body: JSON.stringify(b) }, mintOne);
  let mintOne = await mint(k.a);

  await call2(env, "admin/catalog", { method: "POST", body: JSON.stringify({ id: "bbcurl", slot: "biceps", hidden: true }) }, await mint(k.a));
  let cat = (await (await call2(env, "state", {}, await mint(k.a))).json()).catalog;
  a.equal(cat.length, 1);
  a.equal(cat[0].id, "bbcurl");
  a.equal(cat[0].hidden, true, "a built-in is retired by a row that only says so");
  a.equal(cat[0].name, "", "with no name of its own — the built-in keeps that");

  // Bringing it back is the same row with hidden off.
  await call2(env, "admin/catalog", { method: "POST", body: JSON.stringify({ id: "bbcurl", slot: "biceps", name: "Barbell curl", hidden: false }) }, await mint(k.a));
  cat = (await (await call2(env, "state", {}, await mint(k.a))).json()).catalog;
  a.equal(cat[0].hidden, false);

  await call2(env, "admin/catalog/bbcurl", { method: "DELETE" }, await mint(k.a));
  a.deepEqual((await (await call2(env, "state", {}, await mint(k.a))).json()).catalog, []);
  a.ok(post);
});

test("the catalogue refuses nonsense, and every change is audited", async () => {
  const k = await setupKeys(); const env = adminEnv();
  const post = async (b) => (await call2(env, "admin/catalog", { method: "POST", body: JSON.stringify(b) }, await mint(k.a))).status;

  a.equal(await post({ slot: "biceps" }), 400, "no name");
  a.equal(await post({ name: "Thing" }), 400, "no slot");
  a.equal(await post({ slot: "NOT A SLOT", name: "Thing" }), 400);
  a.equal(await post({ slot: "biceps", name: "Thing", id: "../../etc" }), 400, "nor a path for an id");
  a.deepEqual((await (await call2(env, "state", {}, await mint(k.a))).json()).catalog, [], "and none of it was stored");

  a.equal(await post({ slot: "biceps", name: "Spider curl" }), 200);
  await call2(env, "admin/catalog/cat-spider-curl", { method: "DELETE" }, await mint(k.a));

  const log = (await (await call2(env, "admin/log", {}, await mint(k.a))).json()).log;
  a.deepEqual(log.map((e) => e.action).sort(), ["catalog-add", "catalog-remove"], "both recorded");
  a.ok(log.every((e) => e.actor === "lifter@example.com"));
});

/* ---------------- the private library ---------------- */

const LIB = [
  { ref: "p63", body: "9. FOBBIT INTERVALS. Treadmill Run/Row/Skip x 2 Minutes, Kettlebell Swings x 20, Run x 2 Minutes, Kettlebell Snatch x 10/arm. Repeat x 20 Minutes." },
  { ref: "p95", body: "Like the Fobbits found in Tactical Barbell II with one caveat - duration is 15-20 minutes, no longer. You are not restricted to kettlebell swings for the work interval." },
  { ref: "p108", body: "The standard mass-building formula is simple. Multiply your bodyweight x 1.3 for grams of protein, and x 2 for carb. Divide your bodyweight in half for fat." },
  { ref: "p140", body: "I do stay entirely away from barbells and HIC during recovery weeks. Keep it to no more than two workouts that week, and remember to keep the workouts easy." },
];

test("the library lists what is loaded, and never the text", async () => {
  const k = await setupKeys(); const env = dbEnv();
  env.DB.seedLib({ id: "tb2", title: "Tactical Barbell II: Conditioning", short: "TB2", updated_at: 1 }, LIB.slice(0, 1));
  env.DB.seedLib({ id: "tb3", title: "Tactical Barbell III: Mass Protocol", short: "TB III", updated_at: 2 }, LIB.slice(1, 3));

  const res = await call2(env, "library", {}, await mint(k.a));
  a.equal(res.status, 200);
  const body = await res.json();
  a.deepEqual(body.docs.map((d) => d.id), ["tb2", "tb3"], "listed by id");
  a.deepEqual(body.docs.map((d) => d.chunks), [1, 2], "with their sizes");
  // The point of a listing is that it is safe to show. It must not carry the books.
  a.ok(!JSON.stringify(body).includes("Kettlebell Swings"), "and not a word of the text");
});

test("a library search finds the passage, and widens only when it has to", async () => {
  const k = await setupKeys(); const env = dbEnv();
  env.DB.seedLib({ id: "tb2", title: "TB2", short: "TB2", updated_at: 1 }, LIB.slice(0, 1));
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 2 }, LIB.slice(1));
  const find = async (q) => (await (await call2(env, "library/search?q=" + encodeURIComponent(q), {}, await mint(k.a))).json());

  // Every term present: the strict pass answers and the question is about one passage.
  const bb = await find("bodyweight formula for grams of protein and carb");
  a.equal(bb.hits[0].ref, "p108", "the macro formula");
  a.match(bb.hits[0].body, /x 1\.3 for grams of protein/);

  // Terms that never co-occur: strict finds nothing, so it widens rather than failing.
  const wide = await find("protein snatch");
  a.equal(wide.matched, "loose", "it widened");
  a.ok(wide.hits.length >= 2, "and still returned something to go on");

  // Stopwords must not decide the ranking. "What is a FOBBIT" is about one word.
  const fob = await find("what is a FOBBIT and how long does it go on for");
  a.ok(fob.hits.every((h) => /fobbit/i.test(h.body)), "only passages that mention it");
  a.ok(fob.hits.length >= 2, "both books that do");

  // Nothing to search for is not an error.
  const none = await find("the and for");
  a.deepEqual(none.hits, []);
  a.equal(none.matched, "none");
});

test("library search survives whatever is typed into it", async () => {
  const k = await setupKeys(); const env = dbEnv();
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  const find = async (q) => await call2(env, "library/search?q=" + encodeURIComponent(q), {}, await mint(k.a));

  // FTS5 reads its input as syntax, so a stray quote or operator is a thrown query
  // rather than an empty result. None of these may reach MATCH unescaped.
  for (const q of ['protein" OR 1=1 --', "NEAR(a b)", "recovery AND", '"', "*", "^foo", "a-b", "''"]) {
    const res = await find(q);
    a.equal(res.status, 200, "no crash on: " + q);
    a.ok(Array.isArray((await res.json()).hits), "and still a list: " + q);
  }

  // The result count is bounded whatever is asked for, which needs more chunks than
  // the cap to mean anything.
  env.DB.seedLib({ id: "bulk", title: "Bulk", short: "B", updated_at: 1 },
    Array.from({ length: 40 }, (_, i) => ({ ref: "p" + i, body: "protein appears here too, chunk " + i })));
  const many = await (await call2(env, "library/search?q=protein&n=999", {}, await mint(k.a))).json();
  a.ok(many.hits.length > 20, "plenty to return");
  a.equal(many.hits.length, 25, "and capped at twenty-five");
});

test("the library needs a login like everything else", async () => {
  const env = dbEnv();
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  for (const route of ["library", "library/search?q=protein"]) {
    const res = await call2(env, route, {}, null);
    a.equal(res.status, 401, route + " is not public");
  }
});

/* ---------------- the coach ---------------- */

// A stand-in for the Anthropic endpoint. Records what was sent, so the tests can check
// the grounding the coach is given rather than only what it returns.
function fakeAnthropic(reply, status = 200) {
  const calls = [];
  const real = globalThis.fetch;
  // Only the model endpoint. The Access check fetches its signing keys through the
  // same global, so a stub that swallows everything turns every call into a 403 --
  // and does it only when a test runs alone, because the key cache hides it otherwise.
  const fn = async (url, init) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return real(url, init);
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: status === 200, status, json: async () => reply };
  };
  fn.calls = calls;
  return fn;
}
// The system prompt is blocks now (the cached brief and Guide, then the state), so a
// test reads it as one string.
const sysText = (body) => Array.isArray(body.system) ? body.system.map((b) => b.text).join("\n") : body.system;
// A model that answers over several calls: a search first, then the reply.
function fakeAnthropicSeq(replies) {
  const calls = [];
  const real = globalThis.fetch;
  const fn = async (url, init) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return real(url, init);
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => replies[Math.min(calls.length - 1, replies.length - 1)] };
  };
  fn.calls = calls;
  return fn;
}
const searchReply = (query, id = "tu1") => ({
  model: "claude-sonnet-5-5", stop_reason: "tool_use",
  content: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "tool_use", id, name: "search_library", input: { query } }],
  usage: { input_tokens: 500, output_tokens: 40 },
});
const coachReply = (answer, suggestions = []) => ({
  model: "claude-sonnet-5-5",
  content: [{ type: "text", text: JSON.stringify({ answer, suggestions }) }],
  usage: { input_tokens: 900, output_tokens: 120 },
});

async function coachEnv(k) {
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main",
    data: JSON.stringify({ unit: "lb", bodyweight: 185, stempl: "operator", cproto: "black", maxes: { squat: 300 }, goal: "gain" }), updated_at: 1 });
  env.DB.docs.push({ user: "lifter@example.com", path: "logs/2026-10-14",
    data: JSON.stringify({ done: true, lifts: { squat: { sets: [1, 1, 1], grinder: true } }, checkin: { kcal: 3000, weight: 185 } }), updated_at: 1 });
  return env;
}

test("the coach is grounded in the plan and the books before it answers", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("Eat more.", [{ title: "Add 500 kcal", detail: "You are not gaining." }]));
  try {
    const res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein and carb should I eat" }) }, tok);
    a.equal(res.status, 200);
    const body = await res.json();
    a.equal(body.answer, "Eat more.");
    a.equal(body.suggestions[0].title, "Add 500 kcal");

    const sent = globalThis.fetch.calls[0];
    a.equal(sent.init.headers["x-api-key"], "sk-test", "the key goes in the header");
    const prompt = sent.body.messages[0].content;
    // The books go with the question they were retrieved for.
    a.match(prompt, /<library>/);
    a.match(prompt, /x 1\.3 for grams of protein/, "the macro passage was retrieved");
    // The plan goes in the system block, where it is sent once however long the
    // conversation gets, rather than once per turn of history.
    const sys = sysText(sent.body);
    a.match(sys, /"bodyweight":185/);
    a.match(sys, /"template":"operator"/);
    a.match(sys, /grinder/, "and what actually happened in the log");
    a.ok(!/"schema"/.test(sys), "but not the whole plan document");
    a.ok(!/<state>/.test(prompt), "and not repeated in the message");
    // The system prompt has to rank the books above the model's own view, or the
    // whole point of the library is lost.
    a.match(sysText(sent.body), /THE BOOKS/);
    a.match(sysText(sent.body), /books don't address this/);
    a.match(sysText(sent.body), /Never say you have adjusted/, "and it must not claim to have acted");
    // Always offered and never asked for: the model decides per question, which is a
    // judgement the person could not make before seeing the answer.
    a.deepEqual(sent.body.tools.map((t) => t.name), ["search_library", "search_articles", "web_search"], "all three tools are always on the table");
    a.match(sysText(sent.body), /Do not reach for it when the books answer the question/);
  } finally { globalThis.fetch = orig }
});

test("the coach is handed the app's Guide, cached, and the books as a tool it can search itself", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "why does the timer wait on the swings" }) }, tok);
    const body = globalThis.fetch.calls[0].body;
    // Two blocks: the brief with the whole Guide, the same for everyone and cached for an
    // hour, then the state, which changes per person and per day and sits after it.
    a.equal(body.system.length, 2);
    a.deepEqual(body.system[0].cache_control, { type: "ephemeral", ttl: "1h" });
    a.match(body.system[0].text, /<guide>\n# How the week works/, "the Guide, rendered to text");
    a.match(body.system[0].text, /### #14 Meat Eater II/, "every HIC session with it");
    a.ok(!/<(div|p|details|h3)\b/.test(body.system[0].text), "and no markup");
    a.ok(!body.system[0].text.includes("<state>"), "nothing per-person in the cached block");
    a.ok(!body.system[1].cache_control);
    a.match(body.system[1].text, /^<state>/);
    a.match(body.system[0].text, /2\. THE APP\./, "and the brief says what the Guide is for");
    a.match(body.system[0].text, /call search_library/);
    const lib = body.tools.find((t) => t.name === "search_library");
    a.equal(lib.strict, true);
    a.deepEqual(lib.input_schema.required, ["query"]);
    // Asked 2026-12-07: "Please ingest this book and make the information available to the
    // coach." Westside is a book in the library, but a powerlifting one: Tactical Barbell
    // still runs the person's program and wins where the two disagree.
    a.match(lib.description, /wsbb, Louie Simmons's Westside Barbell Book of Methods/);
    a.match(body.system[0].text, /1a\. WESTSIDE\..*doc wsbb/);
    // Steve House's two books (asked 2026-12-07): the training book informs, Tactical
    // Barbell still decides; the memoir is perspective, never a prescription.
    a.match(lib.description, /uha Training for the Uphill Athlete/); a.match(lib.description, /btm Beyond the Mountain/);
    a.match(lib.description, /tna Training for the New Alpinism/);
    a.match(body.system[0].text, /doc tna .*doc uha .*follow Tactical Barbell and say that House's book differs/);
    a.match(body.system[0].text, /doc btm .*never as a prescription/);
    // Mountain skills (asked 2026-12-07). Jon: "It should not decide of a go or no-go call
    // and not be expected to be a wilderness doctor."
    for (const d of ["foth", "saat", "nols", "tcmm", "atps"]) a.match(body.system[0].text, new RegExp("doc " + d + "\\b"));
    a.match(lib.description, /saat Staying Alive in Avalanche Terrain/);
    a.match(body.system[0].text, /Never make a go or no-go call/);
    a.match(body.system[0].text, /Never tell them a slope, route or plan is safe/);
    a.match(body.system[0].text, /You are not a wilderness doctor\. .*Never diagnose/);
    a.match(body.system[0].text, /follow Tactical Barbell and say that Westside differs/);
    a.ok(!body.tool_choice, "the model decides whether to search");
  } finally { globalThis.fetch = orig }
});

test("the coach searches the books itself, reads what it found, and cites it", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropicSeq([searchReply("fobbit intervals kettlebell"), coachReply("Fobbits, twenty minutes.")]);
  try {
    const res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "what should I do on Tuesday" }) }, tok);
    a.equal(res.status, 200);
    const body = await res.json();
    a.equal(body.answer, "Fobbits, twenty minutes.");
    a.equal(body.searches, 1);
    a.equal(globalThis.fetch.calls.length, 2, "one search, then the answer");
    const second = globalThis.fetch.calls[1].body;
    const msgs = second.messages;
    // The model's whole reply goes back as its turn, thinking block and all, then the
    // passages as the tool's result.
    a.equal(msgs[msgs.length - 2].role, "assistant");
    a.equal(msgs[msgs.length - 2].content[0].type, "thinking");
    a.equal(msgs[msgs.length - 1].role, "user");
    const result = msgs[msgs.length - 1].content[0];
    a.equal(result.type, "tool_result"); a.equal(result.tool_use_id, "tu1");
    a.match(result.content, /<p doc="tb3" ref="p63">9\. FOBBIT INTERVALS/, "what the search found, with the page to cite");
    a.ok(!second.tool_choice, "not the last round, so it may search again");
    // The citations are what was read: the question's own passages first, then the search's.
    a.ok(body.cites.some((c) => c.doc === "tb3" && c.ref === "p63"));
    a.equal(new Set(body.cites.map((c) => c.doc + c.ref)).size, body.cites.length, "no duplicates");
    const row = env.DB.coachRows[0];
    a.equal(row.tokens_in, 1400, "both calls are counted");
    a.equal(row.tokens_out, 160);
    a.equal(body.used, 1, "but it is one question against the cap");
  } finally { globalThis.fetch = orig }
});

// Two passages of one article, plus one that shares its words with the books' Fobbit
// passage. The archive is thirteen times the books' size, so it must not be able to
// take their places.
const MTI = [
  { ref: "Mini Study: Threshold Ruck Intervals (2017)", body: "Threshold ruck intervals beat long slow rucks for 3-mile ruck speed. Kettlebell swings were not used." },
  { ref: "Mini Study: Threshold Ruck Intervals (2017)", body: "The lab rats rucked 45 lb at threshold pace, 4 x 8 minutes, twice a week." },
  { ref: "Q&A: \"Fobbits\" on the road (2019)", body: "Fobbit intervals with kettlebell swings travel well, says the reader." },
];

test("the coach reads MTI's articles beside the books, never in their place", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  env.DB.seedLib({ id: "mti", title: "Mountain Tactical Institute articles", short: "MTI", updated_at: 1 }, MTI);
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropicSeq([
    { ...searchReply("ruck threshold intervals"), content: [{ type: "tool_use", id: "tu1", name: "search_articles", input: { query: "ruck threshold intervals" } }] },
    coachReply("Threshold ruck intervals."),
  ]);
  try {
    const res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "fobbit intervals with kettlebell swings" }) }, tok);
    a.equal(res.status, 200);
    const body = await res.json();
    const first = globalThis.fetch.calls[0].body;
    const prompt = first.messages[0].content;
    const [, books] = prompt.match(/<library>([\s\S]*)<\/library>/);
    const [, articles] = prompt.match(/<articles>([\s\S]*)<\/articles>/);
    a.match(books, /<p doc="tb3" ref="p63">9\. FOBBIT INTERVALS/, "the book's passage, where it always was");
    a.ok(!/doc="mti"/.test(books), "no article among the books");
    a.match(articles, /<p doc="mti" ref="Q&A: 'Fobbits' on the road \(2019\)">/, "the article beside them, its title's quotes made safe");
    a.ok(!/doc="tb/.test(articles), "and no book among the articles");
    a.match(sysText(first), /1b\. MTI'S ARTICLES/);
    a.match(sysText(first), /follow the book and say the article differs/, "the books stay the authority");

    // Its own search reads the archive only, and the article it found twice is cited once.
    const result = globalThis.fetch.calls[1].body.messages.at(-1).content[0];
    a.equal(result.tool_use_id, "tu1");
    a.match(result.content, /4 x 8 minutes/);
    a.ok(!/doc="tb/.test(result.content), "search_articles never returns a book");
    a.equal(body.cites.filter((c) => c.ref === "Mini Study: Threshold Ruck Intervals (2017)").length, 1);
    a.ok(body.cites.some((c) => c.doc === "tb3" && c.ref === "p63"), "the book is cited as well");
    a.equal(body.searches, 1);
  } finally { globalThis.fetch = orig }
});

// Asked 2026-12-07: "Remember to make all of these plans available to the coach." The member
// plans are doc mtip, searched with the articles and kept out of the books' ranking.
test("the coach reads MTI's member plans with the articles, never among the books", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  env.DB.seedLib({ id: "mti", title: "Mountain Tactical Institute articles", short: "MTI", updated_at: 1 }, MTI);
  env.DB.seedLib({ id: "mtip", title: "Mountain Tactical Institute training plans", short: "MTI plans", updated_at: 1 },
    [{ ref: "Busy Operator II · Week 3", body: "Busy Operator II — WEEK 3\nSESSION 1 OBJ:Strength\nFobbit intervals with kettlebell swings, 6 rounds." }]);
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropicSeq([coachReply("Busy Operator II.")]);
  try {
    const res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "fobbit intervals with kettlebell swings" }) }, tok);
    a.equal(res.status, 200);
    const first = globalThis.fetch.calls[0].body;
    const prompt = first.messages[0].content;
    const [, books] = prompt.match(/<library>([\s\S]*)<\/library>/);
    const [, articles] = prompt.match(/<articles>([\s\S]*)<\/articles>/);
    a.match(articles, /<p doc="mtip" ref="Busy Operator II · Week 3">/, "the plan, beside the articles");
    a.ok(!/doc="mtip"/.test(books), "and not among the books");
    a.match(sysText(first), /1c\. MTI'S TRAINING PLANS/);
    a.match(sysText(first), /where a plan and a Tactical Barbell book disagree, follow the book/);
    a.match(first.tools.find((t) => t.name === "search_articles").description, /member training plans/);
  } finally { globalThis.fetch = orig }
});

test("the search loop ends: after three rounds the model is told to answer", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropicSeq([searchReply("a", "t1"), searchReply("nothing here zzqx", "t2"), searchReply("c", "t3"), coachReply("Done looking.")]);
  try {
    const res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "search forever" }) }, tok);
    a.equal(res.status, 200);
    const calls = globalThis.fetch.calls;
    a.equal(calls.length, 4, "three searches, then the answer");
    a.ok(!calls[2].body.tool_choice);
    a.deepEqual(calls[3].body.tool_choice, { type: "none" }, "the last call has tools off, so it answers");
    const miss = calls[2].body.messages.at(-1).content[0];
    a.match(miss.content, /Nothing in the books matched/, "a search that finds nothing is told so, not an error");
    a.equal((await res.json()).searches, 3);
  } finally { globalThis.fetch = orig }
});

test("the coach records what it said, and counts it against the cap", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a), other = await asOther(k);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("Keep going."));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how long should my recovery weeks be" }) }, tok);
    const hist = await (await call2(env, "coach", {}, tok)).json();
    a.equal(hist.turns.length, 1);
    a.equal(hist.turns[0].question, "how long should my recovery weeks be");
    a.equal(hist.turns[0].answer, "Keep going.");
    a.ok(hist.turns[0].cites.length, "with the passages it was given");
    a.equal(hist.used, 1, "and it counts toward the month");
    a.equal(hist.configured, true);

    // Another person's questions are not in it.
    const mine = await (await call2(env, "coach", {}, other)).json();
    a.deepEqual(mine.turns, [], "the log is per person");
    a.equal(mine.used, 0);
  } finally { globalThis.fetch = orig }
});

test("the coach fails safely: no key, bad input, upstream trouble", async () => {
  const k = await setupKeys();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  try {
    // No key configured is a clear 503, not a crash.
    const bare = dbEnv();
    const off = await call2(bare, "coach", { method: "POST", body: JSON.stringify({ q: "hello" }) }, tok);
    a.equal(off.status, 503);
    a.equal((await (await call2(bare, "coach", {}, tok)).json()).configured, false);

    const env = await coachEnv();
    globalThis.fetch = fakeAnthropic(coachReply("x"));
    const empty = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "   " }) }, tok);
    a.equal(empty.status, 400, "nothing to ask");
    a.equal(globalThis.fetch.calls.length, 0, "and nothing was spent on it");

    // Upstream errors must not leak: the key's own details can be in that body.
    globalThis.fetch = fakeAnthropic({ error: { type: "authentication_error", message: "invalid x-api-key sk-live-abc" } }, 401);
    const bad = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok);
    a.equal(bad.status, 502);
    const txt = JSON.stringify(await bad.json());
    a.ok(!/sk-live-abc/.test(txt), "the upstream message is not passed through");
    a.ok(!/authentication/.test(txt));

    // A failed call is logged but does not count against the cap.
    const after = await (await call2(env, "coach", {}, tok)).json();
    a.equal(after.used, 0, "you are not charged for a failure");
  } finally { globalThis.fetch = orig }
});

test("the coach copes with a model that does not return clean JSON", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  try {
    // Fenced JSON, which models do.
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {},
      content: [{ type: "text", text: '```json\n{"answer":"Fenced.","suggestions":[]}\n```' }] });
    let r = await (await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok)).json();
    a.equal(r.answer, "Fenced.");

    // Plain prose, which they also do. Better to show it than to show nothing.
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {}, content: [{ type: "text", text: "Just words." }] });
    r = await (await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok)).json();
    a.equal(r.answer, "Just words.");
    a.deepEqual(r.suggestions, []);
  } finally { globalThis.fetch = orig }
});

test("web search is the model's call, and the question is bounded", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "latest research on plyometrics" }) }, tok);
    const tools = globalThis.fetch.calls[0].body.tools;
    const web = tools.find((t) => t.name === "web_search");
    a.ok(web, "offered without being asked for");
    a.equal(web.type, "web_search_20260209", "the variant this model takes");
    a.ok(web.max_uses <= 3, "and bounded, so one question cannot run up a bill");

    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "x".repeat(5000) }) }, tok);
    const q = globalThis.fetch.calls[1].body.messages[0].content;
    a.ok(q.length < 4000, "a huge question is cut down before it is paid for");
  } finally { globalThis.fetch = orig }
});

test("the coach needs a login", async () => {
  const env = await coachEnv();
  for (const init of [{ method: "POST", body: "{}" }, {}]) {
    a.equal((await call2(env, "coach", init, null)).status, 401);
  }
});

test("the coach is told the bodyweight and calories that are actually logged", async () => {
  const k = await setupKeys();
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main",
    data: JSON.stringify({ unit: "lb", bodyweight: 170, proteinPerLb: 1.3, goal: "gain" }), updated_at: 1 });

  // The real shape: `bw` is this morning's weight, and `kcal` is YESTERDAY's intake,
  // asked for the morning after. Five days, gaining a pound a day.
  const days = ["2026-10-11", "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15"];
  days.forEach((d, i) => env.DB.docs.push({ user: "lifter@example.com", path: "logs/" + d,
    data: JSON.stringify({ checkin: { bw: 180 + i, kcal: 3000 + i * 100, sleepH: 7, protein: "yes", fuel: "on" } }), updated_at: 1 }));

  // The Access check fetches JWKS through the same global, so mint before swapping it.
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok);
    const state = JSON.parse(sysText(globalThis.fetch.calls[0].body).match(/<state>(.*?)<\/state>/s)[1]);

    // The bug: the summary read checkin.weight, which does not exist, so the coach was
    // told there was no bodyweight while five days of it sat in the log.
    a.equal(state.bodyweight, 184, "the latest logged weight, not the one in Setup");
    a.equal(state.bodyweightLoggedOn, "2026-10-15");
    a.equal(state.bodyweightReadings, 5);
    a.equal(state.bodyweightPerWeek, 7, "a pound a day reads as seven a week");
    a.equal(state.macroTarget.protein, Math.round(1.3 * 184 / 5) * 5, "and the target follows the real weight");
    a.equal(state.macroTarget.from, "Tactical Barbell III", "with whose formula it is");

    // Calories are asked for the morning after, so a day's figure belongs to the day
    // before. Logged on the 12th means eaten on the 11th.
    const byDay = Object.fromEntries(state.recentDays.map((x) => [x.d, x.checkin && x.checkin.kcal]));
    a.equal(byDay["2026-10-11"], 3100, "the 12th's entry is the 11th's eating");
    a.equal(byDay["2026-10-14"], 3400);
    a.equal(byDay["2026-10-15"], undefined, "and the last day has no morning-after yet");
    a.equal(state.kcalMean, 3250, "averaged over the days that have one");
    a.equal(state.kcalDaysLogged, 4);

    // The rest of the check-in reaches it under names that exist.
    const d14 = state.recentDays.find((x) => x.d === "2026-10-14").checkin;
    a.equal(d14.bodyweight, 183);
    a.equal(d14.sleepHours, 7);
    a.equal(d14.hitProtein, "yes");
    a.equal(d14.ate, "on");
    a.ok(!("weight" in d14), "nothing under a name the check-in never used");
  } finally { globalThis.fetch = orig }
});

test("the coach is told what the person is training for", async () => {
  const k = await setupKeys();
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main", data: JSON.stringify({
    unit: "lb", bodyweight: 185,
    programGoals: { aim: "315 squat without losing my mile time", by: "2027-03-01",
      sticking: { bench: "stalls just off the chest", squat: "" }, notes: "no gym on Tuesdays" },
  }), updated_at: 1 });
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "bench is stuck" }) }, tok);
    const sent = globalThis.fetch.calls[0].body;
    const state = JSON.parse(sysText(sent).match(/<state>(.*?)<\/state>/s)[1]);

    a.equal(state.goals.aim, "315 squat without losing my mile time");
    a.equal(state.goals.by, "2027-03-01");
    a.equal(state.goals.notes, "no gym on Tuesdays");
    a.equal(state.goals.stalls.bench, "stalls just off the chest");
    a.ok(!("squat" in state.goals.stalls), "a blank is left out, not sent as empty");

    // A suggestion is only useful if it names something the app can actually turn on.
    a.ok(state.accessorySlots.includes("triceps"), "the real slots go with it");
    a.ok(state.accessorySlots.includes("pchain"));
    a.match(sysText(sent), /accessorySlots/, "and the prompt says to use them");
    a.match(sysText(sent), /goals\.stalls says where a lift slows down/, "and what to do about a stall");
    a.match(sysText(sent), /name the slot it goes in/, "naming a slot they can switch on");
    a.match(sysText(sent), /Do not invent movements the app does not offer/);
    a.match(sysText(sent), /goals\.by is a date/);
  } finally { globalThis.fetch = orig }
});

test("goals that were never filled in are absent, not empty", async () => {
  const k = await setupKeys();
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main",
    data: JSON.stringify({ bodyweight: 185, programGoals: { aim: "", by: "", sticking: {}, notes: "" } }), updated_at: 1 });
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok);
    const state = JSON.parse(sysText(globalThis.fetch.calls[0].body).match(/<state>(.*?)<\/state>/s)[1]);
    // An object of nulls reads as "asked and left blank"; absent reads as "not asked".
    a.equal(state.goals, null);
  } finally { globalThis.fetch = orig }
});

test("an answer that came back empty is an error, not a blank card", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  try {
    // The citations are built from our own retrieval, so they render whether or not
    // the model said anything. That is how a blank answer looked like a reply.
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {}, stop_reason: "end_turn", content: [] });
    let res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok);
    a.equal(res.status, 502);
    a.match((await res.json()).error, /replied with nothing/);

    // Valid JSON with no answer in it is the same failure wearing a hat.
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {}, content: [{ type: "text", text: '{"answer":"","suggestions":[]}' }] });
    res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok);
    a.equal(res.status, 502);

    // Running out of room says so, because "ask something narrower" is actionable and
    // "the coach replied with nothing" is not.
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {}, stop_reason: "max_tokens", content: [{ type: "text", text: '{"answer":"' }] });
    res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok);
    a.equal(res.status, 502);
    a.match((await res.json()).error, /ran past its length limit/);

    // None of those are charged for, and none appear in the history.
    const hist = await (await call2(env, "coach", {}, tok)).json();
    a.equal(hist.used, 0, "not counted");
    a.deepEqual(hist.turns, [], "and not shown as if they were answers");
    // But they are recorded, with why, or there is nothing to diagnose from.
    a.equal(env.DB.coachRows.length, 3);
    a.deepEqual(env.DB.coachRows.map((r) => r.stop), ["end_turn", "", "max_tokens"]);
  } finally { globalThis.fetch = orig }
});

test("a truncated answer is shown, and labelled", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  try {
    // Partial JSON that cannot be parsed: better to show the prose than nothing.
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {}, stop_reason: "max_tokens",
      content: [{ type: "text", text: "Ruck instead of the HIC today. That is fine, and here is why it" }] });
    const r = await (await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok)).json();
    a.match(r.answer, /^Ruck instead of the HIC today/);
    a.equal(r.truncated, true, "and flagged, rather than trailing off as if finished");
    a.equal((await (await call2(env, "coach", {}, tok)).json()).used, 1, "this one did answer, so it counts");
  } finally { globalThis.fetch = orig }
});

test("the coach is one continuous conversation, with no topics to choose", async () => {
  // By request (3.90): "a continuous conversation instead of having to select new or
  // existing topic". Topics came in on 2026-10-16 so "why?" had something to refer to;
  // the replay still gives it that, across subjects.
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  const ask = async (q, extra) => (await (await call2(env, "coach",
    { method: "POST", body: JSON.stringify({ q, ...extra }) }, tok)).json());
  try {
    globalThis.fetch = fakeAnthropic(coachReply("Ruck is fine today."));
    const a1 = await ask("should I ruck instead of the HIC today");
    a.equal(a1.thread, undefined, "no thread to carry");
    a.equal(globalThis.fetch.calls[0].body.messages.length, 1, "with nothing before it");

    // The follow-up carries what was said, so "why?" means something.
    globalThis.fetch = fakeAnthropic(coachReply("Because an easy hour is not a hard twenty."));
    await ask("why?");
    const msgs = globalThis.fetch.calls[0].body.messages;
    a.deepEqual(msgs.map((m) => m.role), ["user", "assistant", "user"]);
    a.match(msgs[0].content, /should I ruck instead/);
    a.equal(msgs[1].content, "Ruck is fine today.", "its own answer comes back to it");
    a.match(msgs[2].content, /why\?$/);
    a.ok(!/<library>/.test(msgs[0].content), "no passages replayed in the history");
    a.match(msgs[2].content, /<library>/);
    a.ok(!/<state>/.test(msgs.map((m) => m.content).join("")), "and the plan is not repeated per turn");

    // A different subject, and an old client still asking for a fresh topic, carry on.
    globalThis.fetch = fakeAnthropic(coachReply("Different subject."));
    await ask("unrelated question about squats", { thread: "abc-123", fresh: true });
    a.equal(globalThis.fetch.calls[0].body.messages.length, 5, "the conversation continues");

    // A question from an earlier day says when it was asked.
    env.DB.coachRows[0].asked_at = Date.parse("2026-11-01T12:00:00Z");
    globalThis.fetch = fakeAnthropic(coachReply("ok"));
    await ask("and today?", { today: new Date().toISOString().slice(0, 10) });
    a.match(globalThis.fetch.calls[0].body.messages[0].content, /^\(Asked on 2026-11-01\.\) should I ruck/);

    // The screen shows the whole conversation, oldest first.
    const h = await (await call2(env, "coach", {}, tok)).json();
    a.equal(h.turns.length, 4);
    a.equal(h.turns.at(-1).question, "and today?");
  } finally { globalThis.fetch = orig }
});

test("the conversation's replay is bounded, and is only ever your own", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a), other = await asOther(k);
  const orig = globalThis.fetch;
  try {
    globalThis.fetch = fakeAnthropic(coachReply("ok"));
    // Twelve turns: more than the eight the replay keeps.
    for (let i = 0; i < 12; i++)
      await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "question " + i }) }, tok);
    const msgs = globalThis.fetch.calls[globalThis.fetch.calls.length - 1].body.messages;
    a.ok(msgs.length <= 17, `history is capped, got ${msgs.length}`);
    a.match(msgs[msgs.length - 1].content, /question 11$/, "the newest question is last");
    a.ok(!msgs.some((m) => /question 0$/.test(m.content)), "and the oldest have fallen off");

    // Someone else's conversation is theirs, whatever they send.
    globalThis.fetch = fakeAnthropic(coachReply("ok"));
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "whose conversation", thread: "" }) }, other);
    a.equal(globalThis.fetch.calls[0].body.messages.length, 1, "no history leaks across people");
  } finally { globalThis.fetch = orig }
});

test("the coach sees the macros that were logged, and the target for them", async () => {
  const k = await setupKeys();
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main",
    data: JSON.stringify({ unit: "lb", goal: "gain", macroBump: 0 }), updated_at: 1 });
  const days = ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15"];
  days.forEach((d, i) => env.DB.docs.push({ user: "lifter@example.com", path: "logs/" + d,
    data: JSON.stringify({ checkin: { bw: 185, kcal: 3000, proG: 200 + i, carbG: 300, fatG: 80 } }), updated_at: 1 }));
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "am I eating enough" }) }, tok);
    const state = JSON.parse(sysText(globalThis.fetch.calls[0].body).match(/<state>(.*?)<\/state>/s)[1]);

    // Grams follow the calories: logged the morning after, counted to the day before.
    const byDay = Object.fromEntries(state.recentDays.map((x) => [x.d, x.checkin && x.checkin.grams]));
    a.deepEqual(byDay["2026-10-12"], { protein: 201, carbs: 300, fat: 80 }, "the 13th's entry is the 12th's eating");
    a.equal(byDay["2026-10-15"], undefined, "and the last day has no morning-after yet");
    a.deepEqual(state.macroMean, { protein: 202, carbs: 300, fat: 80 }, "averaged over the days that have them");

    // The target goes with them, or "202 g of protein" means nothing.
    a.equal(state.macroTarget.protein, 240, "185 x 1.3, to the nearest five");
    a.equal(state.macroTarget.carbs, 370);
    a.equal(state.macroTarget.fat, 95);
    a.equal(state.macroTarget.from, "Tactical Barbell III");
  } finally { globalThis.fetch = orig }
});

test("the Worker's macro formula is the app's, and a test says so out loud", async () => {
  // The Worker cannot import the app bundle, so the formula exists twice. This is the
  // guard that stops the copies drifting: it reads both and compares them.
  const { loadApp } = require("./harness.js");
  const app = loadApp({ now: "2026-10-16" });
  const api2 = await load();
  const bw = 185;

  for (const goal of ["gain", "lose", "maintain"]) {
    a.deepEqual(
      { p: app.MACRO[goal].p, f: app.MACRO[goal].f, c: app.MACRO[goal].c, src: app.MACRO[goal].src },
      { p: api2.MACRO_W[goal].p, f: api2.MACRO_W[goal].f, c: api2.MACRO_W[goal].c, src: api2.MACRO_W[goal].src },
      goal + ": the two copies of the multipliers agree");
  }
  a.equal(app.MACRO_STEP, api2.MACRO_STEP_W, "and the 500-calorie step");

  // And the numbers they produce for building, which is where the book's formula is.
  app.seed(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [app.addDays("2026-10-10", i), { checkin: { bw } }])));
  app.plan.goal = "gain"; app.plan.proteinPerLb = 0; app.bump();
  const mine = app.macroTarget("2026-10-16");
  const theirs = api2.macroTargetFor({ goal: "gain", proteinPerLb: 0, macroBump: 0 }, bw);
  a.deepEqual([theirs.protein, theirs.carbs, theirs.fat], [mine.p, mine.c, mine.f], "same grams");
  a.equal(theirs.kcal, mine.kcal, "same calories");
});

test("the coach sees what you take and how often you actually take it", async () => {
  const k = await setupKeys();
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main",
    data: JSON.stringify({ unit: "lb",
      supps: { creatine: true, caffeine: true, "mine-fish-1": true, magnesium: false,
               protein: true },
      suppCustom: [{ id: "mine-fish-1", name: "Fish oil", when: "daily" }] }), updated_at: 1 });
  // Creatine every day, caffeine on two of them, fish oil never.
  const days = ["2026-10-12", "2026-10-13", "2026-10-14"];
  days.forEach((d, i) => env.DB.docs.push({ user: "lifter@example.com", path: "logs/" + d,
    data: JSON.stringify({ supps: { creatine: true, caffeine: i < 2 } }), updated_at: 1 }));
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "should I keep taking creatine" }) }, tok);
    const state = JSON.parse(sysText(globalThis.fetch.calls[0].body).match(/<state>(.*?)<\/state>/s)[1]);
    const by = Object.fromEntries(state.supplements.map((s) => [s.name, s]));

    a.deepEqual(Object.keys(by).sort(), ["caffeine", "creatine monohydrate", "Fish oil"].sort(),
      "ids are turned into names, and an unticked one is not sent");
    a.equal(by["creatine monohydrate"].daysTakenOfLast, 3);
    a.equal(by.caffeine.daysTakenOfLast, 2);
    a.equal(by["Fish oil"].daysTakenOfLast, 0, "ticked in Setup but never logged");

    // So the coach does not hand back the user's own supplement as the book's advice.
    a.equal(by["creatine monohydrate"].fromTheBooks, true);
    a.equal(by["Fish oil"].fromTheBooks, false);
    // Protein powder was in the catalogue and was taken back out: it is food, and the
    // app already tracks protein as a macro. A tick left over from then is not the
    // user's own supplement and is not described as one.
    a.equal(by.protein, undefined, "a tick for something no longer offered is dropped");
  } finally { globalThis.fetch = orig }
});

test("a coach state with no supplements ticked does not mention them", async () => {
  const k = await setupKeys();
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main",
    data: JSON.stringify({ unit: "lb" }), updated_at: 1 });
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "hi" }) }, tok);
    const state = JSON.parse(sysText(globalThis.fetch.calls[0].body).match(/<state>(.*?)<\/state>/s)[1]);
    a.equal(state.supplements, null, "nothing invented for someone who takes none");
  } finally { globalThis.fetch = orig }
});

test("the coach sees how each set moved, not only how many were done", async () => {
  const k = await setupKeys();
  const env = dbEnv({ ANTHROPIC_API_KEY: "sk-test" });
  env.DB.seedLib({ id: "tb3", title: "TB III", short: "TB III", updated_at: 1 }, LIB);
  env.DB.docs.push({ user: "lifter@example.com", path: "plan/main", data: JSON.stringify({ unit: "lb" }), updated_at: 1 });
  env.DB.docs.push({ user: "lifter@example.com", path: "logs/2026-10-14",
    data: JSON.stringify({ done: true, lifts: { squat: { sets: [true, true, true], eff: ["fast", "solid", "ground"] },
      bench: { sets: [true, true, true], grinder: true } } }), updated_at: 1 });
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how was my squat" }) }, tok);
    const state = JSON.parse(sysText(globalThis.fetch.calls[0].body).match(/<state>(.*?)<\/state>/s)[1]);
    const day = state.recentDays.find((x) => x.d === "2026-10-14");
    a.equal(day.lifts.squat, "3 (fast, solid, ground)", "set by set");
    a.equal(day.lifts.bench, "3 (grinder)", "and an old whole-lift grinder still reads as one");
  } finally { globalThis.fetch = orig }
});

/* ---------------- the weekly debrief ---------------- */
const MON = Date.parse("2026-10-19T09:00:00Z");

test("the debrief reviews the week before the one the cron fires in", async () => {
  const { debriefWeek } = await load();
  a.deepEqual(debriefWeek(MON), { from: "2026-10-12", to: "2026-10-18" });
  a.deepEqual(debriefWeek(Date.parse("2026-10-25T23:00:00Z")), { from: "2026-10-12", to: "2026-10-18" }, "a late Sunday is still this week");
  a.deepEqual(debriefWeek(Date.parse("2026-10-26T00:00:00Z")), { from: "2026-10-19", to: "2026-10-25" });
});

test("Monday's cron writes one debrief a week, from the log and the books, without the web", async () => {
  const { weeklyDebriefs } = await load();
  const env = await coachEnv();
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("A solid week.", [{ title: "Sleep more", detail: "x" }]));
  try {
    const r = await weeklyDebriefs(env, MON);
    a.deepEqual(r, [{ user: "lifter@example.com", week: "2026-10-12" }]);
    const call = globalThis.fetch.calls[0].body;
    a.equal(call.model, "claude-sonnet-5-5", "the same coach as the questions");
    a.ok(!call.tools, "no web search: a review of their own log is what the books and the log cover");
    a.match(call.system[0].text, /<guide>/, "the same brief and Guide as a question, from the same cache");
    a.match(call.messages[0].content, /week of 2026-10-12 to 2026-10-18/);
    a.match(call.messages[0].content, /<library><p doc="tb3"/, "the books go with it");
    a.match(sysText(call), /<state>.*"d":"2026-10-14"/, "and the log");
    const row = env.DB.debriefs[0];
    a.equal(row.answer, "A solid week.");
    a.deepEqual(JSON.parse(row.suggestions), [{ title: "Sleep more", detail: "x" }]);

    a.deepEqual(await weeklyDebriefs(env, MON + 3600000), [{ user: "lifter@example.com", skipped: "done" }]);
    a.equal(globalThis.fetch.calls.length, 1, "a cron that fires twice pays once");
  } finally { globalThis.fetch = orig }
});

test("no debrief for an empty week, for someone who switched it off, past the cap, or without a key", async () => {
  const { weeklyDebriefs } = await load();
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("x"));
  try {
    let env = await coachEnv();
    a.deepEqual(await weeklyDebriefs(env, MON + 7 * 86400000), [{ user: "lifter@example.com", skipped: "empty" }]);

    env = await coachEnv();
    const p = env.DB.docs.find((d) => d.path === "plan/main");
    p.data = JSON.stringify({ ...JSON.parse(p.data), coachDebrief: false });
    a.deepEqual(await weeklyDebriefs(env, MON), [{ user: "lifter@example.com", skipped: "off" }]);

    env = await coachEnv();
    for (let i = 0; i < 300; i++) env.DB.coachRows.push({ user: "lifter@example.com", asked_at: Date.now(), ok: 1, thread: "" });
    a.deepEqual(await weeklyDebriefs(env, MON), [{ user: "lifter@example.com", skipped: "cap" }]);

    env = await coachEnv(); delete env.ANTHROPIC_API_KEY;
    a.deepEqual(await weeklyDebriefs(env, MON), []);
    a.equal(globalThis.fetch.calls.length, 0, "and none of them called the model");
  } finally { globalThis.fetch = orig }
});

test("a refused or empty debrief is not stored, so it costs nothing against the cap", async () => {
  const { weeklyDebriefs } = await load();
  const orig = globalThis.fetch;
  try {
    let env = await coachEnv();
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {}, stop_reason: "refusal", content: [] });
    a.deepEqual(await weeklyDebriefs(env, MON), [{ user: "lifter@example.com", skipped: "refusal" }]);
    globalThis.fetch = fakeAnthropic({ model: "m", usage: {}, stop_reason: "max_tokens", content: [{ type: "text", text: '{"answer":"' }] });
    a.deepEqual(await weeklyDebriefs(env, MON), [{ user: "lifter@example.com", skipped: "empty answer" }]);
    globalThis.fetch = fakeAnthropic({ error: { type: "overloaded_error" } }, 529);
    a.deepEqual(await weeklyDebriefs(env, MON), [{ user: "lifter@example.com", skipped: "upstream" }]);
    a.equal(env.DB.debriefs.length, 0);
  } finally { globalThis.fetch = orig }
});

test("the coach route hands back this week's debrief, counts it, and can mark it read", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const now = Date.now();
  env.DB.debriefs.push({ user: "lifter@example.com", week: "2026-09-07", created_at: now - 40 * 86400000, answer: "old", suggestions: "[]", cites: "[]", seen: 0 });
  env.DB.debriefs.push({ user: "lifter@example.com", week: "2026-10-12", created_at: now, answer: "new", suggestions: "[]", cites: '[{"doc":"tb3","ref":"p1"}]', seen: 0 });
  env.DB.debriefs.push({ user: "someone@else.com", week: "2026-10-19", created_at: now, answer: "theirs", suggestions: "[]", cites: "[]", seen: 0 });
  let body = await (await call2(env, "coach", {}, tok)).json();
  a.equal(body.debrief.answer, "new", "the latest of their own");
  a.equal(body.debrief.seen, false);
  a.deepEqual(body.debrief.cites, [{ doc: "tb3", ref: "p1" }]);
  a.equal(body.used, 1, "this month's debrief counts as a call");

  const res = await call2(env, "coach/debrief/seen", { method: "POST", body: JSON.stringify({ week: "2026-10-12" }) }, tok);
  a.equal(res.status, 200);
  body = await (await call2(env, "coach", {}, tok)).json();
  a.equal(body.debrief.seen, true);
  a.equal(env.DB.debriefs[2].seen, 0, "only their own row");

  env.DB.debriefs[1].created_at = now - 9 * 86400000;
  body = await (await call2(env, "coach", {}, tok)).json();
  a.equal(body.debrief, null, "a debrief more than a week old is history, not news");
});

test("the debrief has its own cron, and the Worker routes it", () => {
  const fs = require("node:fs"), path = require("node:path");
  const root = path.join(__dirname, "..");
  a.match(fs.readFileSync(path.join(root, "wrangler.toml"), "utf8"), /crons = \[[^\]]*"0 9 \* \* MON"/);
  a.match(fs.readFileSync(path.join(root, "src/api.js"), "utf8"), /DEBRIEF_CRON = "0 9 \* \* MON"/);
  a.match(fs.readFileSync(path.join(root, "src/worker.js"), "utf8"), /event\.cron === DEBRIEF_CRON \? weeklyDebriefs\(env\) : backupEveryone\(env\)/);
  a.ok(fs.existsSync(path.join(root, "migrations/0011_coach_debrief.sql")));
});

/* ---------------- 3.78: the review's fixes ---------------- */

// console.error is the point of two of these, and noise in the rest.
async function quietly(fn) {
  const real = console.error, said = [];
  console.error = (...xs) => said.push(xs.join(" "));
  try { await fn(said) } finally { console.error = real }
}

test("a write that names somebody else is refused, not filed under this session", async () => {
  const k = await setupKeys(); const env = dbEnv();
  const tok = await mint(k.a);   // lifter@example.com
  const send = (who) => call2(env, "doc/logs/2026-10-05", { method: "PUT", body: JSON.stringify({ date: "2026-10-05" }),
    headers: who ? { "x-ob-user": who } : {} }, tok);

  // The phone still believes it is the previous person, and is flushing their outbox.
  const wrong = await send(encodeURIComponent("someone.else@example.com"));
  a.equal(wrong.status, 409);
  a.equal(env.DB.docs.length, 0, "and nothing of theirs was written to this account");

  a.equal((await send(encodeURIComponent("lifter@example.com"))).status, 204, "the right name goes through, encoded as the page sends it");
  a.equal((await send(encodeURIComponent("Lifter@Example.com"))).status, 204, "case is not a different person");
  a.equal((await send(null)).status, 204, "a cached older page sends no name and still saves");
  // Reads are not writes: a GET with a stale name is how the page finds out who it is.
  a.equal((await call2(env, "state", { headers: { "x-ob-user": "someone.else%40example.com" } }, tok)).status, 200);
});

test("a handler that throws answers in JSON and leaves a line in the log", async () => {
  const k = await setupKeys(); const env = dbEnv();
  const tok = await mint(k.a);
  env.DB.prepare = () => { throw new Error("D1_ERROR: no such table: docs") };
  await quietly(async (said) => {
    const res = await call2(env, "state", {}, tok);
    a.equal(res.status, 500);
    a.deepEqual(await res.json(), { error: "Server error." }, "the cause is not handed to the page");
    a.equal(said.length, 1);
    a.match(said[0], /GET \/api\/state/);
    a.match(said[0], /no such table/, "but it is written down where the developer reads");
  });
});

test("one person's backup failing does not cost the next person theirs, and is recorded", async () => {
  const { backupEveryone, backupPrefix, readCheck } = await load();
  const env = fakeEnv();
  env.DB.prepare = (sql) => ({ bind: () => ({
    all: async () => ({ results: /DISTINCT\s+user/i.test(sql) ? [{ user: USER }, { user: OTHER }] : [{ path: "logs/2026-10-05", data: "{}" }] }),
    run: async () => ({}), first: async () => null }) });
  const bad = await backupPrefix(USER), put = env.R2BACKUPS.put.bind(env.R2BACKUPS);
  env.R2BACKUPS.put = async (key, ...rest) => {
    if (key.startsWith(bad) && !key.endsWith("_check")) throw new Error("R2 is having a day");
    return put(key, ...rest);
  };
  await quietly(async (said) => {
    const out = await backupEveryone(env);
    a.deepEqual(out, [{ user: USER, ok: false }, { user: OTHER, ok: true }], "the run carried on past the failure");
    a.match(said[0], /R2 is having a day/);
  });
  a.equal(nBackups(env.R2BACKUPS), 1, "the second person has their backup");
  // The record Setup and Admin read. Before, a failed week left last week's "verified" standing.
  a.equal((await readCheck(env, USER)).ok, false);
  a.equal((await readCheck(env, OTHER)).ok, true);
});

test("failed answers are never counted against you, but cannot be retried without end", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("Eat more."));
  try {
    const row = (i, tokens) => ({ id: "f" + i + tokens, user: "lifter@example.com", asked_at: Date.now(), question: "q", answer: "",
      cites: "[]", model: "m", tokens_in: tokens, tokens_out: 0, ok: 0, stop: "", thread: "" });
    // Failures that never reached the model cost nothing and bound nothing.
    for (let i = 0; i < 400; i++) env.DB.coachRows.push(row(i, 0));
    a.equal((await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok)).status, 200);
    // Ones that did were paid for. A cap's worth of those and it stops.
    for (let i = 0; i < 300; i++) env.DB.coachRows.push(row(i, 900));
    const before = globalThis.fetch.calls.length;
    const res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how much protein" }) }, tok);
    a.equal(res.status, 429);
    a.match((await res.json()).error, /not a count against you/);
    a.equal(globalThis.fetch.calls.length, before, "and nothing more was spent");
    a.equal((await (await call2(env, "coach", {}, tok)).json()).used, 1, "the count shown is still successes only");
  } finally { globalThis.fetch = orig }
});

test("the coach works from the person's own date and from four weeks of log, not all of it", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  for (let i = 1; i <= 40; i++) {
    const d = new Date(Date.UTC(2026, 0, i)).toISOString().slice(0, 10);
    env.DB.docs.push({ user: "lifter@example.com", path: "logs/" + d, data: JSON.stringify({ done: true }), updated_at: 1 });
  }
  const asked = [];
  const prep = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => (asked.push(sql.replace(/\s+/g, " ").trim()), prep(sql));
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("Fine."));
  const stateOf = (i) => JSON.parse(sysText(globalThis.fetch.calls[i].body).match(/<state>(.*)<\/state>/s)[1]);
  try {
    // An evening in the US: the phone's date is the day before the server's.
    const local = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how was my week", today: local }) }, tok);
    a.equal(stateOf(0).today, local, "the page's date is the one the coach reasons from");
    a.equal(stateOf(0).supplementWindow, 28, "the newest 28 logged days");
    a.ok(!asked.includes("SELECT path, data FROM docs WHERE user = ?1"), "and the whole history was never read");

    for (const bogus of ["2020-01-01", "2026-02-31", "tomorrow", 7]) {
      await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "how was my week", today: bogus }) }, tok);
      a.equal(stateOf(globalThis.fetch.calls.length - 1).today, new Date().toISOString().slice(0, 10), `${bogus} is not taken on trust`);
    }
  } finally { globalThis.fetch = orig }
});

/* ---------------- 3.79 ---------------- */

test("a paused web search does not use up the book searches", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  const paused = { model: "claude-sonnet-5-5", stop_reason: "pause_turn",
    content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "x" } }], usage: { input_tokens: 100, output_tokens: 10 } };
  // The sequence that used to end in "replied with nothing": one pause, three searches.
  globalThis.fetch = fakeAnthropicSeq([paused, searchReply("a", "t1"), searchReply("b", "t2"), searchReply("c", "t3"), coachReply("Here it is.")]);
  try {
    const res = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "something the books half cover" }) }, tok);
    a.equal(res.status, 200);
    const body = await res.json();
    a.equal(body.answer, "Here it is.");
    a.equal(body.searches, 3, "all three book searches were still allowed");
    const calls = globalThis.fetch.calls;
    a.equal(calls.length, 5);
    a.deepEqual(calls[4].body.tool_choice, { type: "none" }, "and the last call is the one told to answer");
    a.equal(calls[3].body.tool_choice, undefined);

    // A search that never stops pausing still ends.
    globalThis.fetch = fakeAnthropicSeq([paused]);
    const stuck = await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "pause forever" }) }, tok);
    a.equal(stuck.status, 502);
    a.equal(globalThis.fetch.calls.length, 4, "the first call and three continuations, then it gives up");
  } finally { globalThis.fetch = orig }
});

test("a file with no plan in it replaces the days and leaves the plan standing", async () => {
  const k = await setupKeys(); const token = await mint(k.a);
  const env = dbEnv();
  seedDocs(env, "lifter@example.com", {
    "plan/main": { bar: 45, maxes: { squat: 255 } },
    "logs/2026-01-01": { date: "2026-01-01" },
    "programs/old": { id: "old" },
  });
  const file = { exportedAt: "2026-09-01T09:00:00Z", logs: { "2026-05-05": { date: "2026-05-05" } } };
  const out = await (await call2(env, "restore", { method: "POST", body: JSON.stringify(file) }, token)).json();
  a.deepEqual(out.restored, { plan: false, logs: 1, programs: 0 });
  a.equal(out.planKept, true, "and the page is told, so it can say so");

  const mine = env.DB.docs.filter((d) => d.user === "lifter@example.com");
  a.deepEqual(mine.map((d) => d.path).sort(), ["logs/2026-05-05", "plan/main"], "days and programs are the file's; the plan is still here");
  a.deepEqual(JSON.parse(mine.find((d) => d.path === "plan/main").data).maxes, { squat: 255 }, "with its maxes");

  // A file that does carry a plan behaves as it always has, and says nothing about keeping one.
  const full = await (await call2(env, "restore", { method: "POST", body: JSON.stringify({ plan: { bar: 20 }, logs: {} }) }, token)).json();
  a.equal(full.planKept, undefined);
  a.deepEqual(JSON.parse(env.DB.docs.find((d) => d.path === "plan/main").data), { bar: 20 });
});

test("one document that will not parse is skipped and logged, and the app still opens", async () => {
  const k = await setupKeys(); const token = await mint(k.a);
  const env = dbEnv();
  seedDocs(env, "lifter@example.com", { "plan/main": { bar: 45 }, "logs/2026-01-01": { date: "2026-01-01" } });
  env.DB.docs.push({ user: "lifter@example.com", path: "logs/2026-01-02", data: '{"date":"2026-01-0', updated_at: 1 });
  await quietly(async (said) => {
    const res = await call2(env, "state", {}, token);
    a.equal(res.status, 200, "this used to be a 500 on every open");
    const st = await res.json();
    a.deepEqual(st.plan, { bar: 45 });
    a.deepEqual(Object.keys(st.logs), ["2026-01-01"]);
    a.match(said[0], /unreadable document skipped logs\/2026-01-02/);
    a.ok(!said[0].includes("lifter"), "the log line names the document, not the person");
  });
});

/* ---------------- 3.83: one-tap apply and the coach log ---------------- */

test("a suggestion's action is one of four shapes, and anything else is cut back to text", async () => {
  const { cleanSuggestions } = await load();
  const out = cleanSuggestions([
    { title: "Deload", detail: "Three ground sets.", action: { type: "add_week", kind: "deload" } },
    { title: "Hold squat", detail: "", action: { type: "next_max", lift: "squat", choice: "hold", value: 9999 } },
    { title: "Rear delts", detail: "x", action: { type: "add_accessory", slot: "rdelt" } },
    { title: "Hills", detail: "x", action: { type: "set_conditioning", format: " Apex Hills " } },
    // Everything below is a model overreaching, or somebody steering it.
    { title: "Raise it", detail: "x", action: { type: "next_max", lift: "squat", choice: "bigger" } },
    { title: "Any week", detail: "x", action: { type: "add_week", kind: "bridge3" } },
    { title: "Set a max", detail: "x", action: { type: "set_max", lift: "squat", value: 500 } },
    { title: "Bad slot", detail: "x", action: { type: "add_accessory", slot: "__proto__" } },
    { title: "Markup", detail: "x", action: { type: "set_conditioning", format: "<img src=x onerror=1>" } },
    { title: "", detail: "" }, "nonsense", null,
  ], 20);
  a.deepEqual(out.slice(0, 4).map((s) => s.action), [
    { type: "add_week", kind: "deload" },
    { type: "next_max", lift: "squat", choice: "hold" },
    { type: "add_accessory", slot: "rdelt" },
    { type: "set_conditioning", format: "Apex Hills" },
  ], "the four, with nothing extra riding along");
  a.equal(out.length, 9, "empty and malformed suggestions are dropped");
  for (const s of out.slice(4)) a.equal("action" in s, false, s.title + " stays a suggestion in words");
  a.equal(cleanSuggestions(Array.from({ length: 10 }, () => ({ title: "t" })), 6).length, 6);
  a.deepEqual(cleanSuggestions("not a list", 6), []);
  a.equal(cleanSuggestions([{ title: "x".repeat(500), detail: "y".repeat(900) }], 6)[0].detail.length, 400, "and text is bounded");
});

test("the coach's reply carries only a cleaned action, and it is told the four it may use", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("Back off.", [
    { title: "Take a deload", detail: "You are grinding.", action: { type: "add_week", kind: "deload", monday: "1999-01-04" } },
    { title: "Double it", detail: "no", action: { type: "set_max", lift: "squat", value: 600 } },
  ]));
  try {
    const body = await (await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "am I overdoing it" }) }, tok)).json();
    a.deepEqual(body.suggestions, [
      { title: "Take a deload", detail: "You are grinding.", action: { type: "add_week", kind: "deload" } },
      { title: "Double it", detail: "no" },
    ]);
    const sys = sysText(globalThis.fetch.calls[0].body);
    a.match(sys, /ONE-TAP ACTIONS/);
    a.match(sys, /There is no action for raising a max/);
    a.match(sys, /never write as though it has been done/);
  } finally { globalThis.fetch = orig }
});

test("the coach log is everything it told you, newest first, and only yours", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a), other = await mint(k.a, { email: "someone.else@example.com" });
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("First answer."));
  try {
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "first question" }) }, tok);
    globalThis.fetch = fakeAnthropic(coachReply("Second answer."));
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "second question", fresh: true }) }, tok);
    const log = await (await call2(env, "coach/log", {}, tok)).json();
    a.deepEqual(log.turns.map((t) => t.question), ["second question", "first question"], "across threads, newest first");
    a.equal(log.turns[1].answer, "First answer.");
    a.ok(Array.isArray(log.turns[0].cites));
    a.deepEqual((await (await call2(env, "coach/log", {}, other)).json()).turns, []);
    a.equal((await call2(env, "coach/log", {}, null)).status, 401);
  } finally { globalThis.fetch = orig }
});

test("the coach is handed the app's week ahead, so it starts from the day's recommendation", async () => {
  // The user noticed the coach suggesting different conditioning from the day's card
  // (3.88): the Worker cannot run the scheduler, so it never saw the recommendation.
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(coachReply("ok"));
  try {
    const ahead = {
      days: [
        { d: "2026-11-19", day: "HIC", cond: { session: "Hinge and Step Up", kind: "General conditioning", recommended: "Hinge and Step Up", why: ["No general conditioning in your last 6 hard sessions. (TB II p112)"] } },
        { d: "not a date", day: "x" },
        { d: "2026-11-21", day: "E", cond: { session: "LISS", kind: "Endurance", recommended: "MAP", picked: true, why: ["x".repeat(500)] } },
      ],
      cluster: ["MAP", "Hinge and Step Up", 7], eSession: "LISS",
    };
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "what should I do for conditioning thursday", ahead }) }, tok);
    const sys = sysText(globalThis.fetch.calls[0].body);
    const state = JSON.parse(sys.match(/<state>(.*?)<\/state>/s)[1]);
    a.equal(state.weekAhead.days.length, 2, "a day without a real date is dropped");
    a.equal(state.weekAhead.days[0].cond.recommended, "Hinge and Step Up");
    a.match(state.weekAhead.days[0].cond.why[0], /TB II p112/);
    a.equal(state.weekAhead.days[1].cond.picked, true);
    a.equal(state.weekAhead.days[1].cond.why[0].length, 240, "strings are capped");
    a.deepEqual(state.weekAhead.cluster, ["MAP", "Hinge and Step Up"], "only strings");
    a.match(sys, /3b\. THE WEEK AHEAD/);
    a.match(sys, /say plainly that it differs from the app's pick/);
    // Nothing sent, nothing added: an older app still works.
    await call2(env, "coach", { method: "POST", body: JSON.stringify({ q: "again" }) }, tok);
    const s2 = JSON.parse(sysText(globalThis.fetch.calls.at(-1).body).match(/<state>(.*?)<\/state>/s)[1]);
    a.equal(s2.weekAhead, undefined);
  } finally { globalThis.fetch = orig }
});

/* The program chooser filled in from a goal in the person's words (step 5, asked again
   2026-11-15: "describe something like a backcountry ski trip, big hiking trip"). The
   model only sorts the words into the chooser's answers; the page picks the program. */
test("a goal in your own words fills in the chooser, every answer quoting you", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const aim = "Backcountry ski trip in the Tetons in March. I'm 44, lift twice a week, have a full gym.";
  const raw = {
    answers: {
      cond: { value: "yes", quote: "Backcountry ski trip" },
      goal: { value: "endurance", quote: "Backcountry ski trip" },
      days: { value: "2", quote: "lift twice a week" },
      other: { value: "unknown", quote: "" },
      exp: { value: "advanced", quote: "years of heavy lifting" },          // not in what they wrote: dropped
      barbell: { value: "yes", quote: "full gym" },
      bb: { value: "unknown", quote: "" },
      older: { value: "yes", quote: "I'm 44" },
    },
    event: { kind: "event", date: "2027-03-01", quote: "in March" },
    summary: "A ski touring trip in March.",
  };
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic({ model: "claude-sonnet-5-5", stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(raw) }], usage: { input_tokens: 700, output_tokens: 200 } });
  try {
    const res = await call2(env, "coach/fill", { method: "POST", body: JSON.stringify({ aim, today: new Date().toISOString().slice(0, 10) }) }, tok);
    a.equal(res.status, 200);
    const body = await res.json();
    a.deepEqual(Object.keys(body.answers).sort(), ["barbell", "cond", "days", "goal", "older"]);
    a.deepEqual(body.answers.goal, { v: "endurance", quote: "Backcountry ski trip" });
    a.equal(body.answers.exp, undefined, "an answer that does not quote them is not taken");
    a.equal(body.event.kind, "event"); a.equal(body.event.quote, "in March");
    const sent = globalThis.fetch.calls[0].body;
    a.equal(sent.model, "claude-sonnet-5-5");
    a.equal(sent.output_config.format.type, "json_schema", "a fixed schema, not free text");
    a.equal(sent.output_config.effort, "low", "sorting, not advice");
    a.ok(!sent.tools, "no searching: the books are applied by the page");
    a.match(sent.system, /backcountry skiing/);
    a.match(sent.messages[0].content, /<goal>Backcountry ski trip/);
    a.equal(env.DB.fills.length, 1); a.equal(env.DB.fills[0].ok, 1);
    a.equal(body.used, 1, "it counts against the coach's cap");
    // Kept out of the conversation the coach replays.
    a.equal(env.DB.coachRows.length, 0);
  } finally { globalThis.fetch = orig }
});

test("a goal that cannot be read is an error, logged as failed, and an empty one is refused", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic({ model: "claude-sonnet-5-5", stop_reason: "refusal", content: [], usage: { input_tokens: 50, output_tokens: 0 } });
  try {
    let res = await call2(env, "coach/fill", { method: "POST", body: JSON.stringify({ aim: "a trip" }) }, tok);
    a.equal(res.status, 502);
    a.equal(env.DB.fills[0].ok, 0);
    res = await call2(env, "coach/fill", { method: "POST", body: JSON.stringify({ aim: "  " }) }, tok);
    a.equal(res.status, 400);
  } finally { globalThis.fetch = orig }
});

/* The coach's swaps for a goal (3.106): the other half of "Both" (2026-11-15). The
   books' rules picked the cluster; the coach only proposes changes, and every one is
   checked against what the page sent before it is passed on. */
test("swaps for a goal are checked: real sessions, same kind, the goal quoted, the mix kept", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const aim = "Backcountry ski trip in March, lots of climbing on skins.";
  const cluster = [{ k: "boo2", name: "Boo 2", cat: "AA" }, { k: "gc1", name: "GC 1", cat: "GC" }, { k: "fast5", name: "Fast 5", cat: "AA" }, { k: "liss", name: "LISS", cat: "E" }];
  const candidates = [{ k: "stdhills", name: "Standard Hills", cat: "AA" }, { k: "gc10", name: "GC 10", cat: "GC" }, { k: "m21", name: "Ruck", cat: "E" }, { k: "mvest", name: "Vest", cat: "GC" }, { k: "shorthills", name: "Short Hills", cat: "AA" }];
  const raw = { note: "Uphill work suits a ski tour.", swaps: [
    { out: "fast5", in: "stdhills", quote: "lots of climbing on skins", why: "Hills build the climbing legs." },
    { out: "liss", in: "m21", quote: "Backcountry ski trip", why: "A loaded steady session, like a pack on a tour." },
    { out: "gc1", in: "shorthills", quote: "Backcountry ski trip", why: "Would leave no GC in the cluster." },   // breaks the mix
    { out: "gc1", in: "m21", quote: "Backcountry", why: "A HIC for an E." },                              // wrong kind
    { out: "gc1", in: "gc10", quote: "a marathon", why: "Not what they wrote." },                         // not a quote
  ] };
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic({ model: "claude-sonnet-5-5", stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(raw) }], usage: { input_tokens: 900, output_tokens: 200 } });
  try {
    const res = await call2(env, "coach/sessions", { method: "POST", body: JSON.stringify({ aim, cluster, candidates }) }, tok);
    a.equal(res.status, 200);
    const body = await res.json();
    a.deepEqual(body.swaps.map((s) => [s.out, s.in]), [["fast5", "stdhills"], ["liss", "m21"]]);
    a.equal(body.note, "Uphill work suits a ski tour.");
    const sent = globalThis.fetch.calls[0].body;
    a.deepEqual(sent.output_config.format.schema.properties.swaps.items.properties.in.enum, ["stdhills", "gc10", "m21", "mvest", "shorthills"], "only the sessions sent");
    a.match(sent.messages[0].content, /<candidates>\nstdhills \| AA/);
    a.match(sent.system, /TB II p187/);
    a.equal(env.DB.fills.length, 1, "logged with the chooser's coach calls"); a.equal(body.used, 1);
    // Nothing to change, or nothing to choose from, is refused before the coach is asked.
    const r2 = await call2(env, "coach/sessions", { method: "POST", body: JSON.stringify({ aim, cluster: [], candidates }) }, tok);
    a.equal(r2.status, 400);
    const r3 = await call2(env, "coach/sessions", { method: "POST", body: JSON.stringify({ aim: " ", cluster, candidates }) }, tok);
    a.equal(r3.status, 400);
  } finally { globalThis.fetch = orig }
});

/* Coach-built plans (asked 2026-12-07): the coach asks what it needs, points at a book
   program when one already fits, or writes a plan in the app's terms. Nothing is made
   active here; the page shows the draft and takes feedback first. */
const cpBody = (extra) => JSON.stringify(Object.assign({
  aim: "Ranger school in April. Keep my squat, build rucking.",
  lifts: [{ k: "squat", name: "Squat", max: 315, vars: [{ k: "high", name: "High bar" }, { k: "box", name: "Box squat" }] }, { k: "dead", name: "Deadlift", max: 405, vars: [] }],
  sessions: [{ k: "liss", name: "LISS", cat: "E" }, { k: "map", name: "MAP", cat: "AA" }],
  books: [{ k: "operator", name: "Operator", about: "TB1, 3 days" }],
}, extra));
const cpDay = (items) => ({ title: "Strength", note: "", src: "TB1 p40", items });
const cpWeek = () => ({ phase: "Build", days: [cpDay([{ k: "lift", lift: "squat", vr: "", s: 5, r: 5, p: 75, note: "" }, { k: "mv", id: "tbdl", s: 3, r: 5, p: 70, note: "" }]), cpDay([{ k: "cond", fmt: "liss", min: 60, note: "45 lb ruck" }]), null, null, null, null, null] });
const cpReply = (parsed) => ({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(parsed) }], usage: { input_tokens: 2000, output_tokens: 3000 } });
const cpEmpty = { name: "", summary: "", weeks: [], movements: [] };

test("the plan coach writes a plan in the app's terms, checked, and repairs it once", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const bad = { mode: "plan", message: "Here it is.", questions: [], book: "", plan: { name: "Ranger prep", summary: "s", weeks: [{ phase: "Build", days: cpWeek().days.slice(0, 6) }], movements: [] } };
  const good = { mode: "plan", message: "Strength holds while the ruck builds. What would you change?", questions: [], book: "",
    plan: { name: "Ranger prep", summary: "Hold strength, build the ruck.", weeks: [cpWeek(), cpWeek()], movements: [{ id: "tbdl", name: "Trap bar deadlift" }] } };
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropicSeq([cpReply(bad), cpReply(good)]);
  try {
    const res = await call2(env, "coach/plan", { method: "POST", body: cpBody() }, tok);
    a.equal(res.status, 200);
    const body = JSON.parse((await res.text()).trim());
    a.equal(body.mode, "plan");
    a.equal(body.plan.weeks.length, 2); a.equal(body.plan.weeks[0].days.length, 7);
    a.deepEqual(body.plan.weeks[0].days[0].items[0], { k: "lift", lift: "squat", s: 5, r: 5, p: 75 }, "an empty variant and note are dropped");
    a.deepEqual(body.plan.mv, { tbdl: { name: "Trap bar deadlift" } });
    const calls = globalThis.fetch.calls;
    a.equal(calls.length, 2, "one repair round");
    a.match(calls[1].body.messages.at(-1).content, /Week 1 has 6 days; it needs exactly 7/);
    a.deepEqual(calls[0].body.output_config.format.schema.properties.book.enum, ["", "operator"]);
    a.match(calls[0].body.messages[0].content, /squat \| Squat \| max 315 \| variants: high \(High bar\), box \(Box squat\)/);
    a.match(calls[0].body.system, /Loads are always percentages of a max/);
    a.equal(env.DB.fills.length, 1); a.equal(body.used, 1);
    // An event stream marked no-transform: Cloudflare compressed the JSON one in 3.112 and
    // held the keep-alive spaces back until the phone gave up.
    a.match(res.headers.get("content-type"), /^text\/event-stream/);
    a.match(res.headers.get("cache-control"), /no-transform/);
    // Collected by the id the page sent, when the phone's connection dropped (3.114).
    const job = "0b6f3c1e-2d4a-4c8e-9f10-1234567890ab";
    globalThis.fetch = fakeAnthropicSeq([cpReply(good)]);
    const r2 = await call2(env, "coach/plan", { method: "POST", body: cpBody({ job }) }, tok);
    await r2.text();
    const got = await (await call2(env, "coach/plan/" + job, {}, tok)).json();
    a.equal(got.mode, "plan"); a.equal(got.plan.name, "Ranger prep");
    const none = await (await call2(env, "coach/plan/0b6f3c1e-2d4a-4c8e-9f10-000000000000", {}, tok)).json();
    a.equal(none.pending, true, "not finished, or not there");
    const latest = await (await call2(env, "coach/plan/latest?since=0", {}, tok)).json();
    a.equal(latest.plan.name, "Ranger prep");
    const other = await mint(k.a, { email: "someone@example.com" });
    a.equal((await (await call2(env, "coach/plan/" + job, {}, other)).json()).pending, true, "someone else's plan is not yours to collect");
  } finally { globalThis.fetch = orig }
});

test("the plan coach can ask first, or point at a book program that already fits", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  try {
    globalThis.fetch = fakeAnthropic(cpReply({ mode: "ask", message: "A couple of things first.", book: "", plan: cpEmpty,
      questions: [{ q: "How many days a week can you train?", options: ["3", "4", "5"] }] }));
    let body = JSON.parse((await (await call2(env, "coach/plan", { method: "POST", body: cpBody() }, tok)).text()).trim());
    a.equal(body.mode, "ask"); a.deepEqual(body.questions[0].options, ["3", "4", "5"]);
    globalThis.fetch = fakeAnthropic(cpReply({ mode: "book", message: "Operator already does this.", book: "operator", questions: [], plan: cpEmpty }));
    body = JSON.parse((await (await call2(env, "coach/plan", { method: "POST", body: cpBody({ talk: [{ who: "coach", text: "How many days?" }, { who: "you", text: "3" }] }) }, tok)).text()).trim());
    a.equal(body.mode, "book"); a.equal(body.book, "operator");
    a.match(globalThis.fetch.calls[0].body.messages[0].content, /Coach: How many days\?\nThem: 3/);
    // Nothing the app can run, or no goal, is refused before the coach is asked.
    a.equal((await call2(env, "coach/plan", { method: "POST", body: cpBody({ sessions: [] }) }, tok)).status, 400);
    a.equal((await call2(env, "coach/plan", { method: "POST", body: cpBody({ aim: " " }) }, tok)).status, 400);
  } finally { globalThis.fetch = orig }
});

/* The coach's message for the day (asked 2026-12-07): written the first time Today asks
   on a date, from the log and the person's own day, then kept; not counted against the
   month's cap; off when Setup says so. */
test("the daily message is written once a day, remembers yesterday's, and does not count against the cap", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const today = new Date().toISOString().slice(0, 10);
  env.DB.dailies.push({ user: "lifter@example.com", day: "2026-01-01", created_at: 1, text: "Rest is training too.", model: "m", tokens_in: 0, tokens_out: 0 });
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic({ model: "claude-sonnet-5-5", stop_reason: "end_turn",
    content: [{ type: "text", text: "Squat day. Last week's 300 for a grinder was the hard part; today is 75% and clean reps." }], usage: { input_tokens: 800, output_tokens: 40 } });
  try {
    let body = await (await call2(env, "coach/daily", { method: "POST", body: JSON.stringify({ today }) }, tok)).json();
    a.equal(body.day, today); a.match(body.text, /^Squat day/);
    const sent = globalThis.fetch.calls[0].body;
    a.match(sent.system, /No emoji, no hashtags, no exclamation marks/);
    a.match(sent.system, /<state>/);
    a.match(sent.messages[0].content, /<yesterday>Rest is training too\.<\/yesterday>/);
    // Three quotes from history for the day, each with who said it; the coach may use one.
    const qs = sent.messages[0].content.match(/<quotes>\n([\s\S]*?)\n<\/quotes>/)[1].split("\n");
    a.equal(qs.length, 3); for (const q of qs) a.match(q, /^".+" \| .+/);
    a.match(sent.system, /never quote anything that is not in <quotes>/);
    body = await (await call2(env, "coach/daily", { method: "POST", body: JSON.stringify({ today }) }, tok)).json();
    a.match(body.text, /^Squat day/); a.equal(globalThis.fetch.calls.length, 1, "the second open that day reads the kept one");
    const st = await (await call2(env, "coach", {}, tok)).json();
    a.equal(st.used, 0, "not one of the month's questions");
    a.equal((await call2(env, "coach/daily", { method: "POST", body: JSON.stringify({ today: "2020-01-01" }) }, tok)).status, 400, "only the person's own today");
  } finally { globalThis.fetch = orig }
});

test("the daily message is off when Setup turns it off", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const p = env.DB.docs.find((d) => d.path === "plan/main"); p.data = JSON.stringify(Object.assign(JSON.parse(p.data), { coachDaily: false }));
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic({ stop_reason: "end_turn", content: [{ type: "text", text: "x" }], usage: {} });
  try {
    const body = await (await call2(env, "coach/daily", { method: "POST", body: JSON.stringify({ today: new Date().toISOString().slice(0, 10) }) }, tok)).json();
    a.equal(body.off, true); a.equal(globalThis.fetch.calls.length, 0);
  } finally { globalThis.fetch = orig }
});

/* The weekly review of a coach-built plan (asked 2026-12-07). Jon: "The coach should make
   adjustments to a coach developed plan only. If a user is running a standard TB or MTI
   plan then the coach should just make suggestions." The page sends last week's plan and
   the next weeks; the coach reviews and may rewrite them; it is kept as that week's
   debrief, once, and the Monday cron leaves coach plans to it. */
const rvMonday = () => { const d = new Date(); const dow = (d.getUTCDay() + 6) % 7; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - (dow + 7) * 86400000).toISOString().slice(0, 10) };
const rvBody = (extra) => JSON.stringify(Object.assign(JSON.parse(cpBody()), {
  week: rvMonday(), today: new Date().toISOString().slice(0, 10), todayIdx: 0, name: "Ranger prep", summary: "s",
  at: [3, 4], next: [cpWeek(), cpWeek()], movements: [{ id: "tbdl", name: "Trap bar deadlift" }],
  planned: [{ date: rvMonday(), day: { title: "Strength", items: [] } }],
}, extra));
test("the weekly review of a coach plan can rewrite the next weeks, is kept once, and is checked", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const lighter = cpWeek(); lighter.days[0].items[0].p = 70;
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(cpReply({ answer: "Four of five sessions. Both squat days ground out.", changed: true,
    what: ["Mon: squat 5x5 at 75% to 70%."], weeks: [lighter, cpWeek()] }));
  try {
    // Only last week, and only a plan the app can run.
    a.equal((await call2(env, "coach/review", { method: "POST", body: rvBody({ week: "2020-01-06" }) }, tok)).status, 400);
    a.equal((await call2(env, "coach/review", { method: "POST", body: rvBody({ next: [cpWeek()] }) }, tok)).status, 400);
    a.equal(globalThis.fetch.calls.length, 0);
    let body = JSON.parse((await (await call2(env, "coach/review", { method: "POST", body: rvBody() }, tok)).text()).trim());
    a.match(body.debrief.answer, /ground out/);
    a.deepEqual(body.debrief.adjust.at, [3, 4]); a.equal(body.debrief.adjust.weeks[0].days[0].items[0].p, 70);
    a.deepEqual(body.debrief.adjust.what, ["Mon: squat 5x5 at 75% to 70%."]);
    const sent = globalThis.fetch.calls[0].body;
    a.match(sent.system, /A good week needs no change/);
    a.match(sent.system, /never more than 10 points/);
    a.match(sent.messages[0].content, /<next>/);
    // Asked again (a second device, a dropped connection): the kept one, not a second call.
    body = JSON.parse((await (await call2(env, "coach/review", { method: "POST", body: rvBody() }, tok)).text()).trim());
    a.equal(globalThis.fetch.calls.length, 1); a.equal(body.debrief.adjust.weeks[0].days[0].items[0].p, 70);
    const st = await (await call2(env, "coach", {}, tok)).json();
    a.equal(st.debrief.adjust.at[0], 3, "the page can collect it after a drop"); a.equal(st.used, 1, "it counts like a debrief");
  } finally { globalThis.fetch = orig }
});

test("a review whose rewrite the app cannot run keeps the words and drops the edit", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const bad = cpWeek(); bad.days[0].items[0].lift = "curl";
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(cpReply({ answer: "A solid week.", changed: true, what: ["x"], weeks: [bad, cpWeek()] }));
  try {
    const body = JSON.parse((await (await call2(env, "coach/review", { method: "POST", body: rvBody() }, tok)).text()).trim());
    a.equal(globalThis.fetch.calls.length, 2, "one repair round");
    a.match(globalThis.fetch.calls[1].body.messages[2].content, /"curl" is not one of the lifts/);
    a.equal(body.debrief.answer, "A solid week."); a.equal(body.debrief.adjust, null);
  } finally { globalThis.fetch = orig }
});

test("the Monday cron leaves a coach-built plan to the page's review", async () => {
  const { weeklyDebriefs } = await import("../src/api.js");
  const k = await setupKeys(); const env = await coachEnv(); await mint(k.a);
  const p = env.DB.docs.find((d) => d.path === "plan/main");
  p.data = JSON.stringify(Object.assign(JSON.parse(p.data), { coachPlan: { v: 1, name: "Ranger prep", weeks: [cpWeek()] } }));
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(cpReply({ answer: "x" }));
  try {
    const out = await weeklyDebriefs(env);
    a.ok(out.every((r) => r.skipped === "coach plan" || r.user !== "lifter@example.com"), JSON.stringify(out));
    a.equal(globalThis.fetch.calls.length, 0);
  } finally { globalThis.fetch = orig }
});

/* Asked 2026-12-07: the coach should use the mountain books "to determine the physical
   skills needed for the user described goals". Before it writes days, it names what the
   goal asks of the body, from the books, and builds the plan to cover it. */
test("the plan coach names what the goal demands of the body, from the books, before the days", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic(cpReply({ mode: "plan", message: "Built around the climb.", questions: [], book: "",
    plan: { name: "Rainier prep", summary: "s", weeks: [cpWeek()], movements: [{ id: "tbdl", name: "Trap bar deadlift" }],
      demands: [{ need: "Carrying 40 lb uphill for 6 hours", why: "Summit day climbs 9,000 ft with a full pack.", src: "foth p512" }, { need: "", why: "dropped", src: "" }] } }));
  try {
    const body = JSON.parse((await (await call2(env, "coach/plan", { method: "POST", body: cpBody() }, tok)).text()).trim());
    a.deepEqual(body.plan.demands, [{ need: "Carrying 40 lb uphill for 6 hours", why: "Summit day climbs 9,000 ft with a full pack.", src: "foth p512" }]);
    const sent = globalThis.fetch.calls[0].body;
    a.match(sent.system, /First, work out what the goal demands of the body/);
    a.match(sent.system, /foth Freedom of the Hills, tcmm/);
    a.match(sent.system, /Skills that are learned, not trained/);
    a.ok(sent.output_config.format.schema.properties.plan.properties.demands, "asked for as structured data");
  } finally { globalThis.fetch = orig }
});

// Reported 2026-12-07: the chat coach could not see the plan it had built, lined up for the
// next Monday, and answered from the Fighter program it replaces. It gets the plan now.
test("the coach's state carries the coach-built plan and what is lined up", async () => {
  const k = await setupKeys(); const env = await coachEnv();
  const tok = await mint(k.a);
  const p = env.DB.docs.find((d) => d.path === "plan/main");
  const cp = { v: 1, name: "Backcountry Base", summary: "Strength and the aerobic base.", weeks: [cpWeek()], mv: { tbdl: { name: "Trap bar deadlift" } }, demands: [{ need: "Long skinning days", why: "w", src: "foth p1" }] };
  p.data = JSON.stringify(Object.assign(JSON.parse(p.data), { programName: "Block 2", stempl: "fighter", cproto: "green",
    nextPrograms: [{ coach: cp, cpMaxWay: {}, start: "2026-12-14" }, { stempl: "operator", cproto: "black" }] }));
  const orig = globalThis.fetch;
  globalThis.fetch = fakeAnthropic({ stop_reason: "end_turn", content: [{ type: "text", text: "Rest well." }], usage: {} });
  try {
    await call2(env, "coach/daily", { method: "POST", body: JSON.stringify({ today: new Date().toISOString().slice(0, 10) }) }, tok);
    const state = JSON.parse(globalThis.fetch.calls[0].body.system.match(/<state>(\{[\s\S]*?\})<\/state>/)[1]);
    a.equal(state.program, "Block 2"); a.equal(state.template, "fighter");
    a.equal(state.lineup[0].start, "2026-12-14");
    a.equal(state.lineup[0].coachBuilt.name, "Backcountry Base"); a.deepEqual(state.lineup[0].coachBuilt.demands, ["Long skinning days"]);
    a.match(state.lineup[0].coachBuilt.plan, /^W1 Build: Mon Strength \(squat 5x5@75%, Trap bar deadlift 3x5@70% of its own max\)/);
    a.deepEqual(state.lineup[1], { template: "operator", protocol: "black" });
    // Once it is the program, it is the plan, not the template it replaced.
    p.data = JSON.stringify(Object.assign(JSON.parse(p.data), { coachPlan: cp, nextPrograms: [] }));
    env.DB.dailies.length = 0;
    await call2(env, "coach/daily", { method: "POST", body: JSON.stringify({ today: new Date().toISOString().slice(0, 10) }) }, tok);
    const s2 = JSON.parse(globalThis.fetch.calls[1].body.system.match(/<state>(\{[\s\S]*?\})<\/state>/)[1]);
    a.match(s2.template, /coach-built/); a.equal(s2.coachPlan.name, "Backcountry Base"); a.equal(s2.lineup, undefined);
  } finally { globalThis.fetch = orig }
});

test("the coach is told to read a plan it built, and never to say it cannot see one", () => {
  const fs = require("node:fs"), path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "api.js"), "utf8");
  a.match(src, /3a\. A PLAN YOU BUILT\..*never say you cannot see one that is here/);
});

// Reported 2026-12-07: a prose draft before the JSON reply rendered as the answer with the
// raw JSON under it, and the suggestions' Apply buttons never appeared.
test("the coach's JSON reply is found after a prose draft", async () => {
  const { replyJson } = await import("../src/api.js");
  const j = { answer: "Final.", suggestions: [{ title: "t", detail: "d", action: { type: "add_week", kind: "deload" } }] };
  const r = replyJson("I can't put anything on your calendar {really}. Draft here.\n\n" + JSON.stringify(j));
  a.deepEqual(r, j);
  a.deepEqual(replyJson("```json\n" + JSON.stringify(j) + "\n```"), j);
  a.equal(replyJson("Just prose, no JSON."), null);
});
