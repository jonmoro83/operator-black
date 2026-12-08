const { test } = require("node:test");
const a = require("node:assert");
const { loadApp } = require("./harness.js");

/* Coach-built plans (04g-coach-plan.js). Asked 2026-12-07: "allow the coach to build a
   custom plan for a user using all of the information available ... Keep all of the
   existing predefined plans but just add this additional custom plan option." Jon chose
   from previews: hybrid days (the app's lifts at a % of the max, the app's conditioning
   sessions, movements with a max of their own, written items with a tick), started from
   the Choose tab. Loads are percentages ("so we can be consistent across the app"), and a
   movement with no max is entered or tested on its first session. */

const maxes = { squat: 300, bench: 200, pull: 180, ohp: 135, dead: 400 };
const day = (title, ...items) => ({ title, items });
const lift = (k, s, r, p, extra) => Object.assign({ k: "lift", lift: k, s, r, p }, extra);
function sample(n = 2) {
  const wk = (i) => ({ phase: i === n ? "Deload" : "Build", days: [
    day("Strength", lift("squat", 4, 5, 70 + i * 5), lift("bench", 4, 5, 70), { k: "txt", name: "Copenhagen plank", dose: "3 × 20 s" }),
    day("Ruck intervals", { k: "cond", fmt: "liss", min: 45, note: "45 lb ruck" }),
    day("Speed", lift("squat", 8, 2, 55, { vr: "box" }), { k: "mv", id: "pclean", s: 5, r: 3, p: 75 }),
    null,
    day("Pull", lift("dead", 3, 5, 75), { k: "cond", fmt: "map" }),
    day("Long ruck", { k: "txt", name: "Long ruck, 45 lb", dose: "6 mi" }),
    null,
  ] });
  return { v: 1, name: "Ruck Selection Prep", summary: "Hold strength, build the ruck.",
    weeks: Array.from({ length: n }, (_, i) => wk(i + 1)), mv: { pclean: { name: "Power clean" } } };
}
function app(o) {
  const x = loadApp(o);
  Object.assign(x.plan.maxes, maxes);
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.plan.coachPlan = sample(); x.bump();
  return x;
}

test("a coach-built plan is its own run of weeks, starting again when it ends", () => {
  const x = app();
  const ws = x.weeks().slice(0, 5);
  a.deepEqual(ws.map((w) => [w.kind, w.w]), [["coach", 1], ["coach", 2], ["coach", 1], ["coach", 2], ["coach", 1]]);
  a.equal(x.weekTitle(ws[1]).t, "Week 2 of 2");
  a.equal(x.weekTitle(ws[1]).chip, "Deload");
  a.equal(x.weekTitle(ws[1]).cls, "light", "a deload phase reads light");
  // Without one, nothing changes: the book program's weeks are back.
  x.plan.coachPlan = null; x.bump();
  a.equal(x.weeks()[0].kind, "cycle");
});

test("its lifts are the app's lifts: weight from the max at the coach's percentage", () => {
  const x = app();
  const mon = "2026-10-05", dp = x.dayPlan(mon);
  a.equal(dp.t, "lift"); a.deepEqual(dp.lifts, ["squat", "bench"]); a.equal(dp.short, "Strength");
  const r = x.rx(x.weekOf(mon), "squat", mon);
  a.equal(r.s, 4); a.equal(r.r, 5); a.equal(r.p, 75);
  a.equal(r.w, x.loadFor("squat", 300, 75, mon), "75% of the squat max, rounded the app's way");
  a.equal(x.rx(x.weekOf("2026-10-12"), "squat", "2026-10-12").p, 80, "week 2 has its own numbers");
});

test("a variant on a coach day is scaled off the main lift, as a one-day swap is", () => {
  const x = app();
  const wed = "2026-10-07";
  a.equal(x.varOf("squat", wed), "box");
  a.match(x.liftName("squat", wed), /Box squat/);
  const r = x.rx(x.weekOf(wed), "squat", wed);
  a.equal(r.p, 55);
  a.ok(Math.abs(r.m.v - 300 * x.VARS.squat.box.r / x.VARS.squat.high.r) < 0.01, "the box squat max is the squat max scaled");
});

test("conditioning is the app's session, alone or after the lifting", () => {
  const x = app();
  const tue = x.dayPlan("2026-10-06");
  a.equal(tue.t, "hic"); a.equal(tue.fmt, "liss"); a.match(tue.note, /45 min · 45 lb ruck/);
  const fri = x.dayPlan("2026-10-09");
  a.equal(fri.t, "lift"); a.deepEqual(fri.lifts, ["dead"]); a.equal(fri.cardio, true); a.equal(fri.fmt, "map");
  a.equal(x.dayPlan("2026-10-08").t, "off", "an empty day is rest");
  a.equal(x.dayPlan("2026-10-10").t, "cp", "a day of written items only");
});

test("written items and movements are drawn with a tick, in the accessories' place", () => {
  const x = app(); x.setToday("2026-10-05");
  const h = x.dayHtml(x.weekOf("2026-10-05"), "2026-10-05");
  a.match(h, /Copenhagen plank/); a.match(h, /data-act="cptick" data-i="2"/);
  a.doesNotMatch(h, /<h3>Accessories<\/h3>/, "the coach's day replaces the Setup accessories");
});

test("a movement with no max is tested on its first session, then loaded as a percentage", () => {
  const x = app(); x.setToday("2026-10-07");
  a.equal(x.cpTestDate("pclean"), "2026-10-07", "the first day it appears");
  let h = x.cpCard(x.dayPlan("2026-10-07"));
  a.match(h, /Test day for Power clean/);
  x.setLog("2026-10-07", "cp.mv.pclean.w", 155); x.setLog("2026-10-07", "cp.mv.pclean.r", 5); x.bump();
  h = x.cpCard(x.dayPlan("2026-10-07"));
  a.match(h, /data-act="cpmaxset" data-id="pclean" data-v="175"/, "155 × 5 estimates 178, floored to 175");
  x.cpSetMax("pclean", 175, "tested");
  a.equal(x.cpTestDate("pclean"), null, "no test once there is a max");
  a.equal(x.cpMvLoad({ id: "pclean", p: 75 }), 130, "75% of 175, to the nearest 5");
  // Choosing to enter it instead means no test day, and the card asks for the number.
  const y = app(); y.plan.cpMaxWay = { pclean: "enter" }; y.bump(); y.setToday("2026-10-07");
  a.equal(y.cpTestDate("pclean"), null);
  a.match(y.cpCard(y.dayPlan("2026-10-07")), /No max for this yet/);
});

test("the check refuses what the app cannot run", () => {
  const x = app();
  a.deepEqual(x.cpCheck(sample()), []);
  const bad = sample();
  bad.weeks[0].days[0].items.push(lift("snatch", 3, 3, 70));
  bad.weeks[0].days[1].items[0].fmt = "zumba";
  bad.weeks[0].days[2].items[0].vr = "hack";
  bad.weeks[1].days.pop();
  bad.weeks[0].days[4].items.push({ k: "mv", id: "swing", s: 3, r: 10, p: 60 });
  const errs = x.cpCheck(bad).join("\n");
  a.match(errs, /"snatch" is not one of the app's lifts/);
  a.match(errs, /"zumba" is not one of the app's conditioning sessions/);
  a.match(errs, /"hack" is not a squat variant/);
  a.match(errs, /Week 2 needs seven days/);
  a.match(errs, /movement "swing" is not in the plan's list/);
  const pct = sample(); pct.weeks[0].days[0].items[0].p = 0;
  a.match(x.cpCheck(pct).join(), /needs a percentage/, "loads are percentages, never blank");
});

test("a trained week keeps its days when the plan is revised later", () => {
  const x = app(); x.setToday("2026-10-14");
  x.freezePast();
  a.ok(x.plan.frozen["2026-10-05"].cw, "the first week, done, keeps its own copy");
  x.plan.coachPlan.weeks[0].days[0].items[0].p = 50; x.bump();
  a.equal(x.rx(x.weekOf("2026-10-05"), "squat", "2026-10-05").p, 75, "what was trained stays");
});

/* The Choose tab's flow (21g-coach-plan-ui.js), as in the prototype: a card beside the
   books' programs, the goal, the coach's questions, a draft to read and give feedback
   on, then "Make it active", which lines it up like any pick. */
function onChoose(x) { x.coach.configured = true; x.coach.used = 0; x.coach.cap = 300; x.coach.loaded = true; x.coachLoad = () => {} }
const later = () => new Promise((r) => setTimeout(r, 0));

test("Choose offers the coach-built plan beside the books' programs", () => {
  const x = app(); x.plan.coachPlan = null; x.bump(); onChoose(x);
  const h = x.vChoose();
  a.match(h, /Have the coach build my plan/); a.match(h, /data-act="cpzopen"/);
  a.match(h, /chz-tiles/, "the books' questions are still there");
});

test("the coach's questions, then a draft, are kept with the plan until it is made active", async () => {
  const x = app(); x.plan.coachPlan = null; x.plan.coachDaily = false; x.bump(); onChoose(x);
  const replies = [
    { mode: "ask", message: "Two things first.", questions: [{ q: "Days a week?", options: ["3", "4", "5"] }], used: 1 },
    { mode: "plan", message: "Here is the plan. What would you change?", plan: sample(3), cites: [{ doc: "mtip", ref: "Ruck Based Selection · Week 1" }], used: 2 },
  ];
  const sent = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push({ path: String(url).replace(/^\/api/, ""), body: JSON.parse(init.body) });
    const r = replies[Math.min(sent.length - 1, replies.length - 1)]; return { ok: true, status: 200, type: "basic", json: async () => r } };
  try {
  x.cpzOpen(); x.cpz.aim = "Selection in March, ruck based.";
  x.cpzAsk(); await later();
  a.equal(sent[0].path, "/coach/plan");
  a.ok(sent[0].body.lifts.find((l) => l.k === "squat").vars.some((v) => v.k === "box"), "the variants go with the lifts");
  a.ok(sent[0].body.sessions.some((s) => s.k === "liss" && s.cat === "E"));
  a.equal(x.cpz.step, "ask"); a.match(x.cpzView(), /Days a week\?/);
  a.equal(x.plan.cpDraft.aim, "Selection in March, ruck based.", "kept, so closing the app loses nothing");
  x.cpzAsk("Days a week? 4"); await later();
  a.deepEqual(sent[1].body.talk.map((t) => t.who), ["coach", "coach", "you"]);
  a.equal(x.cpz.step, "draft");
  let h = x.cpzView();
  a.match(h, /Week 1 of 3/); a.match(h, /Copenhagen plank/); a.match(h, /data-act="cpzfb"/);
  a.match(h, /back squat<\/b><\/span><span class="mono small">4×5 @ 75% · 225 lb/, "75% of 300");
  // Feedback sends the draft back to be revised.
  x.cpzAsk("Less on Wednesday."); await later();
  a.ok(sent[2].body.draft && sent[2].body.draft.weeks.length === 3);
  } finally { globalThis.fetch = orig }
});

test("making it active asks how to get each missing max, then lines it up like any pick", () => {
  const x = app(); x.plan.coachPlan = null; x.bump(); onChoose(x);
  x.cpzOpen(); x.cpz.draft = sample(3); x.cpz.step = "active";
  let h = x.cpzView();
  a.match(h, /Maxes it needs/); a.match(h, /Power clean/); a.match(h, /Test it on the first session/);
  x.chzOpen("next");
  a.match(h, /When do you want to start\?/, "the coach asks, and nothing is chosen for them");
  a.equal(x.cpzGo(), false); a.match(x.cpzView(), /Choose when it starts/);
  x.cpz.when = "end";
  a.ok(x.cpzGo());
  a.equal(x.cpz, null); a.equal(x.plan.cpDraft, undefined, "the draft is done with");
  a.equal(x.yrItems().length, 1, "a lined-up coach plan stays in the queue (it was dropped before 3.118)");
  const q = x.plan.nextPrograms[0];
  a.equal(q.coach.name, "Ruck Selection Prep"); a.deepEqual(q.cpMaxWay, {});
  a.equal(x.itemWeeks(q), 3); a.equal(x.pickLine(q), "Ruck Selection Prep, 3 weeks, coach-built");
  // When it starts, the program it becomes is the plan's weeks.
  const next = x.planFor({ start: q.start, mode: "carry" }, x.pickPatch(q));
  a.equal(next.coachPlan.weeks.length, 3); a.equal(next.bridge, false);
  // And a book program after it carries none of it.
  const book = x.planFor({ start: q.start, mode: "carry" }, x.pickPatch({ stempl: "operator", cproto: "black", why: [] }));
  a.equal(book.coachPlan, undefined);
});

// The coach's message for the day, on Today (21c-coach.js; asked 2026-12-07).
test("Today shows the coach's message for the day, and Got it puts it away until tomorrow", async () => {
  const x = app(); onChoose(x); x.setToday("2026-10-07");
  const sent = [], orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(String(url)); return { ok: true, status: 200, type: "basic", json: async () => ({ day: "2026-10-07", text: "Speed day: fast bar, not heavy." }) } };
  try {
    a.equal(x.dailyCard(), "", "nothing until it arrives");
    await later();
    a.deepEqual(sent, ["/api/coach/daily"]);
    a.match(x.dailyCard(), /From your coach[\s\S]*Speed day: fast bar, not heavy\./);
    x.dailyCard(); a.equal(sent.length, 1, "asked once a day");
    x.dailyHide(); a.equal(x.dailyCard(), "");
    x.plan.coachDaily = false; x.coach.dailyOff = null; x.bump();
    a.equal(x.dailyCard(), "", "off in Setup");
  } finally { globalThis.fetch = orig }
});

// 2026-12-07, on the phone: the plan request is cut at about two minutes whatever is sent
// down it (3.112, then 3.113 at 115 s), while the coach carried on and finished. A dropped
// connection is now waiting: the page asks for the answer by the id it sent.
test("a dropped plan request waits for the coach and collects the plan by its id", async () => {
  const x = app(); x.plan.coachPlan = null; x.plan.coachDaily = false; x.bump(); onChoose(x);
  const calls = [], orig = globalThis.fetch, origT = globalThis.setTimeout;
  let gets = 0;
  globalThis.setTimeout = (f) => origT(f, 0);
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : null });
    if (init.method === "POST") throw new TypeError("Load failed");
    gets++;
    const r = gets < 2 ? { pending: true } : { mode: "plan", message: "Here.", plan: sample(2) };
    return { ok: true, status: 200, type: "basic", json: async () => r } };
  try {
    x.cpzOpen(); x.cpz.aim = "Selection."; x.cpz.q = [{ q: "Days?", options: ["4"] }]; x.cpz.step = "ask";
    x.cpzAsk("Days? 4");
    for (let i = 0; i < 20 && x.cpz.step !== "draft"; i++) await new Promise((r) => origT(r, 1));
    const job = calls[0].body.job;
    a.match(job, /^[0-9a-f-]{36}$/, "the request is named");
    a.ok(calls.filter((c) => c.method === "GET").every((c) => c.url === "/api/coach/plan/" + job), "and collected by that name");
    a.equal(x.cpz.step, "draft"); a.equal(x.cpz.err, "", "no error shown");
    a.deepEqual(x.cpz.talk.map((t) => t.who), ["you", "coach"], "what was said is kept once it is answered");
  } finally { globalThis.fetch = orig; globalThis.setTimeout = origT }
});

/* The weekly review (21c-coach.js; asked 2026-12-07: "Will the coach check-in and review
   weekly? Maybe make adjustments as the program goes along."). Jon: the coach adjusts a
   plan it built; on a TB or MTI program it only suggests. The page asks the first time
   Today opens in a new week, puts the coach's weeks in, keeps the days already behind
   you, and Undo puts the plan back. */
test("the weekly review sends last week's plan, puts the coach's changes in, and Undo puts them back", async () => {
  const x = app(); onChoose(x); x.plan.coachDaily = false; x.setToday("2026-10-14");   // a Wednesday in week 2
  const w2 = JSON.parse(JSON.stringify(x.plan.coachPlan.weeks[1]));
  w2.days[0].items[0].p = 60;                     // Monday: already behind them, stays
  w2.days[4].items[0].p = 65;                     // Friday: deadlift 75% to 65%
  const debrief = { week: "2026-10-05", created_at: 1, answer: "Both squat days ground out.", suggestions: [], cites: [], seen: false,
    adjust: { name: "Ruck Selection Prep", at: [2, 1], todayIdx: 2, weeks: [w2, x.plan.coachPlan.weeks[0]], what: ["Fri: deadlift 3x5 at 75% to 65%."] } };
  const sent = [], orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
    return { ok: true, status: 200, type: "basic", json: async () => ({ debrief, used: 4 }) } };
  try {
    a.match(x.debriefCard(), /reading last week against your plan/);
    await later();
    a.equal(sent[0].url, "/api/coach/review");
    const b = sent[0].body;
    a.equal(b.week, "2026-10-05"); a.deepEqual(b.at, [2, 1]); a.equal(b.todayIdx, 2);
    a.equal(b.planned.length, 7); a.equal(b.planned[0].day.title, "Strength"); a.equal(b.planned[3].day, null, "a rest day");
    a.ok(b.lifts.length && b.sessions.length, "what the app can run");
    const W = x.plan.coachPlan.weeks[1].days;
    a.equal(W[0].items[0].p, 80, "a day already behind you is kept");
    a.equal(W[4].items[0].p, 65, "the coach's change is in");
    const h = x.debriefCard();
    a.match(h, /Coach's weekly review/); a.match(h, /Changed in your plan/); a.match(h, /Fri: deadlift 3x5 at 75% to 65%\./);
    a.match(h, /data-act="reviewundo"/);
    // The same review loaded again (another device, the Coach tab) is not applied twice.
    x.plan.coachPlan.weeks[1].days[4].items[0].p = 70; x.bump();
    a.equal(x.reviewApply(debrief), false);
    x.plan.coachPlan.weeks[1].days[4].items[0].p = 65; x.bump();
    x.reviewUndo();
    a.equal(x.plan.coachPlan.weeks[1].days[4].items[0].p, 75, "Undo puts the plan back");
    a.match(x.debriefCard(), /Changes undone/);
    x.debriefCard(); a.deepEqual(sent.map((s) => s.url).filter((u) => u.includes("/coach")), ["/api/coach/review"], "asked once; the rest is the plan being saved");
  } finally { globalThis.fetch = orig }
});

test("on a book program the weekly review is not asked for; the Monday debrief suggests", () => {
  const x = app(); onChoose(x); x.plan.coachPlan = null; x.plan.coachDaily = false; x.bump(); x.setToday("2026-10-14");
  const orig = globalThis.fetch, sent = [];
  globalThis.fetch = async (url) => { sent.push(String(url)); return { ok: true, status: 200, json: async () => ({}) } };
  try { x.debriefCard(); a.deepEqual(sent, []); a.equal(x.reviewBody(), null) } finally { globalThis.fetch = orig }
});

/* When it starts (asked 2026-12-07): "have the coach schedule a new plan right away or on
   a user defined date ... If they want to replace their current calendar then they should
   be able to do so." */
function activeDraft(today) {
  const x = app(); x.plan.coachPlan = null; x.plan.coachDaily = false; x.setToday(today); x.bump(); onChoose(x);
  x.cpzOpen(); x.cpz.draft = sample(3); x.cpz.step = "active";
  return x;
}
test("right away replaces the current program this week and keeps it in history", () => {
  const x = activeDraft("2026-11-04");                       // a Wednesday
  const was = x.progName();
  a.match(x.cpzView(), /Monday and Tuesday are already behind you/);
  x.cpz.when = "now";
  a.ok(x.cpzGo());
  a.equal(x.plan.startMonday, "2026-11-02"); a.equal(x.plan.coachPlan.name, "Ruck Selection Prep");
  a.ok(Object.values(x.programs).some((p) => p.name === was && p.end === "2026-11-01"), "the old program is in history");
  a.equal(x.weekOf("2026-11-04").kind, "coach");
  a.equal(x.view, "today");
});

test("a date of their own lines it up from that Monday; the current program stops there", () => {
  const x = activeDraft("2026-11-04");
  x.cpz.when = "date";
  x.cpz.whenDate = "2026-10-26"; a.equal(x.cpzGo(), false, "not a past week");
  x.cpz.whenDate = "2026-11-23";
  a.match(x.cpzView(), /Starts <b>Mon 11\/23<\/b>/);
  a.ok(x.cpzGo());
  a.equal(x.plan.nextPrograms[0].start, "2026-11-23"); a.ok(x.plan.nextPrograms[0].coach);
  a.equal(x.nextQueued().start, "2026-11-23");
});

test("what is lined up after it is kept behind the plan, or cleared", () => {
  let x = activeDraft("2026-11-04");
  x.plan.nextPrograms = [{ stempl: "operator", cproto: "black", why: [] }]; x.bump();
  a.match(x.cpzView(), /Lined up after it: Operator/);
  x.cpz.when = "next"; a.ok(x.cpzGo());
  a.deepEqual(x.plan.nextPrograms.map((q) => (q.coach ? "coach" : q.stempl)), ["coach", "operator"]);
  a.equal(x.plan.nextPrograms[0].start, "2026-11-09");
  x = activeDraft("2026-11-04");
  x.plan.nextPrograms = [{ stempl: "operator", cproto: "black", why: [] }]; x.bump();
  x.cpz.when = "now"; x.cpz.keepQ = false; a.ok(x.cpzGo());
  a.deepEqual(x.plan.nextPrograms, [], "cleared");
});

// Reported 2026-12-07: "Discard this draft" did nothing you could see. Opening the flow again
// asked the server for the coach's latest plan (kept for a dropped connection) and brought
// the discarded draft straight back. A draft that was discarded or made active is over.
test("a discarded draft stays discarded when the flow is opened again", async () => {
  const x = app(); x.plan.coachPlan = null; x.plan.coachDaily = false; x.bump(); onChoose(x);
  const urls = [], orig = globalThis.fetch;
  globalThis.fetch = async (url) => { urls.push(String(url)); return { ok: true, status: 200, type: "basic", json: async () => ({ pending: true }) } };
  try {
    x.cpzOpen(); x.cpz.aim = "Selection."; x.cpz.draft = sample(2); x.cpz.step = "draft"; x.cpzKeep();
    const t = Date.now();
    x.cpzForget();
    a.equal(x.plan.cpDraft, undefined); a.ok(x.plan.cpDone >= t);
    x.cpzOpen(); x.cpzRecover(); await later();
    a.equal(x.cpz.step, "goal"); a.equal(x.cpz.draft, null);
    const since = +new URL(urls.find((u) => u.includes("/coach/plan/latest")), "http://x").searchParams.get("since");
    a.ok(since >= x.plan.cpDone, "only a plan finished after it was discarded");
    // And making one active ends it the same way, carried into the program it starts.
    x.cpz.draft = sample(2); x.cpz.step = "active"; x.cpz.when = "now"; x.setToday("2026-11-04");
    a.ok(x.cpzGo()); a.ok(x.plan.cpDone >= t);
  } finally { globalThis.fetch = orig }
});

test("the draft shows what the goal asks of the body, with its sources", () => {
  const x = app(); x.plan.coachPlan = null; x.plan.coachDaily = false; x.bump(); onChoose(x);
  x.cpzOpen(); x.cpz.aim = "Rainier in July."; x.cpz.step = "draft";
  x.cpz.draft = Object.assign(sample(2), { demands: [{ need: "Carrying 40 lb uphill for 6 hours", why: "Summit day climbs 9,000 ft.", src: "foth p512" }] });
  const h = x.cpzView();
  a.match(h, /What your goal asks of you/); a.match(h, /Carrying 40 lb uphill for 6 hours<\/b>\. Summit day climbs 9,000 ft\./); a.match(h, /foth p512/);
  x.cpz.draft = sample(2);
  a.doesNotMatch(x.cpzView(), /What your goal asks of you/, "nothing when a plan has none");
});

test("the week ahead the coach is sent shows a lined-up coach plan's days from its start", () => {
  const x = app(); x.plan.coachPlan = null; x.bump(); x.setToday("2026-11-04");
  x.plan.nextPrograms = [{ coach: sample(2), cpMaxWay: {}, start: "2026-11-09" }]; x.bump();
  const days = x.coachAhead().days;
  const mon = days.find((o) => o.d === "2026-11-09"), tue = days.find((o) => o.d === "2026-11-10");
  a.deepEqual(mon, { d: "2026-11-09", from: "Ruck Selection Prep", day: "Strength", week: 1 });
  a.equal(tue.day, "Ruck intervals"); a.ok(days.find((o) => o.d === "2026-11-04").from === undefined, "before it, the current program");
});

/* Swapping a lift across a coach-built plan (asked 2026-12-07: "I don't see an option to
   swap a lift for an entire coach generated plan"). Jon chose, from previews, both the
   lift card and Setup, and variants only. Written into the plan's days, scaled off the
   main lift's max, past weeks kept. */
test("a variant can be swapped for one weekday or the whole plan, from the lift card", () => {
  const x = app(); x.setToday("2026-10-14");                 // week 2, Wednesday: box squat 8x2 (the coach's variant)
  x.freezePast(); x.bump();
  a.equal(x.cpSwapScope("squat", "2026-10-14"), "dow", "the coach wrote box squat for Wednesdays");
  x.setToday("2026-10-12");                                  // Monday: back squat 4x5
  a.equal(x.cpSwapScope("squat", "2026-10-12"), "");
  const fr = Object.keys(x.varsOf("squat")).find((v) => /front/i.test(x.varsOf("squat")[v].name));
  a.ok(fr, "a front squat variant exists");
  x.setLog("2026-10-12", "var", { squat: fr });
  let h = x.liftCard(x.weekOf("2026-10-12"), "squat", x.dayPlan("2026-10-12"));
  a.match(h, /This plan<\/span>/); a.match(h, /data-act="cpswap" data-k="squat" data-s="dow"[^>]*>Every Mon/); a.match(h, /Whole plan/);
  a.equal(x.cpSwapScope("squat", "2026-10-12"), "day");
  // Every Monday in the plan.
  x.cpSwapSet("run", "squat", fr, 0); x.setLog("2026-10-12", "var", { squat: null });
  a.equal(x.plan.coachPlan.weeks[0].days[0].items[0].vr, fr); a.equal(x.plan.coachPlan.weeks[1].days[0].items[0].vr, fr);
  a.equal(x.plan.coachPlan.weeks[1].days[2].items[0].vr, "box", "other days keep theirs");
  a.equal(x.cpSwapScope("squat", "2026-10-12"), "dow");
  a.equal(x.varOf("squat", "2026-10-12"), fr);
  h = x.liftCard(x.weekOf("2026-10-12"), "squat", x.dayPlan("2026-10-12"));
  a.match(h, /every Monday in this plan\. The weight is scaled from your/);
  a.equal(x.plan.frozen["2026-10-05"].cw.days[0].items[0].vr, undefined, "the week already trained keeps its copy");
  // Scaled off the main lift's max: a front squat carries less than the 300 back squat.
  const r = x.rx(x.weekOf("2026-10-12"), "squat", "2026-10-12");
  a.equal(r.vr, fr); a.equal(r.m.src, "ratio"); a.ok(r.w < 0.80 * 300, "less than 80% of the back squat");
  // The whole plan, and back to the main lift.
  x.cpSwapSet("run", "squat", fr, null);
  a.equal(x.cpSwapScope("squat", "2026-10-14"), "plan");
  x.cpSwapSet("run", "squat", x.varDefault("squat"), null);
  a.ok(x.plan.coachPlan.weeks.every((w) => w.days.every((d) => !d || d.items.every((it) => it.k !== "lift" || it.lift !== "squat" || !it.vr))));
});

test("Setup lists the plan's lifts by weekday, for a plan running or lined up", () => {
  const x = app(); x.plan.coachPlan = null; x.bump(); x.setToday("2026-11-04");
  x.plan.nextPrograms = [{ coach: sample(2), cpMaxWay: {}, start: "2026-11-09" }]; x.bump();
  const h = x.cpSwapCard();
  a.match(h, /Your coach-built plan/); a.match(h, /lined up, starts Mon 11\/9/);
  a.match(h, /data-cpvar="squat:0"/); a.match(h, /data-cpvar="squat:2"/); a.match(h, /data-cpvar="bench:0"/);
  a.match(h, /For a different lift altogether, ask the coach/);
  const fr = Object.keys(x.varsOf("squat")).find((v) => /front/i.test(x.varsOf("squat")[v].name));
  x.cpSwapSet("q", "squat", fr, 0);
  a.equal(x.plan.nextPrograms[0].coach.weeks[1].days[0].items[0].vr, fr, "changed before it starts");
});

// Reported 2026-12-07: on a plan lined up for next Monday, "Every Fri" and "Whole plan" put
// the day back to high-bar. The day is drawn from a preview of the lined-up plan, and the
// change went to the running program, which is not a coach plan.
test("This plan on a day of a lined-up plan changes the plan lined up", () => {
  const x = app(); x.plan.coachPlan = null; x.plan.stempl = "fighter"; x.bump(); x.setToday("2026-11-04");
  x.plan.nextPrograms = [{ coach: sample(2), cpMaxWay: {}, start: "2026-11-09" }]; x.bump();
  const day = "2026-11-09";                                   // Monday of the plan's week 1
  const fr = Object.keys(x.varsOf("squat")).find((v) => /front/i.test(x.varsOf("squat")[v].name));
  x.setLog(day, "var", { squat: fr });                       // "This session": front squat
  a.equal(x.withFuture(day, () => x.weekOf(day).kind), "coach", "the day is the lined-up plan's");
  a.ok(x.cpSwapTap("squat", "dow", day));
  a.equal(x.plan.nextPrograms[0].coach.weeks[0].days[0].items[0].vr, fr, "saved into the plan lined up");
  a.equal(x.plan.nextPrograms[0].coach.weeks[1].days[0].items[0].vr, fr);
  a.equal(x.withFuture(day, () => x.varOf("squat", day)), fr, "and the day still runs it");
  a.equal(x.withFuture(day, () => x.cpSwapScope("squat", day)), "dow");
  a.ok(x.cpSwapTap("squat", "plan", day));
  a.equal(x.withFuture(day, () => x.cpSwapScope("squat", day)), "plan");
});

// Reported 2026-12-07: a revised coach plan, made active, went in ahead of the first one,
// which stayed lined up after it. An earlier coach plan is now replaced unless kept.
test("making a coach plan active replaces an earlier coach plan lined up, unless both are wanted", () => {
  let x = activeDraft("2026-11-04");
  const old = sample(2); old.name = "First draft";
  x.plan.nextPrograms = [{ coach: old, cpMaxWay: {}, start: "2026-11-16" }, { stempl: "operator", cproto: "black" }]; x.bump();
  const h = x.cpzView();
  a.match(h, /Your earlier coach-built plan, First draft, is lined up\./); a.match(h, /Replace it with this one/);
  a.match(h, /Lined up after it: Operator/, "the book program is asked about on its own");
  x.cpz.when = "next"; a.ok(x.cpzGo());
  a.deepEqual(x.plan.nextPrograms.map((q) => (q.coach ? q.coach.name : q.stempl)), ["Ruck Selection Prep", "operator"]);
  x = activeDraft("2026-11-04");
  x.plan.nextPrograms = [{ coach: old, cpMaxWay: {}, start: "2026-11-16" }]; x.bump();
  x.cpz.when = "next"; x.cpz.keepCp = true; a.ok(x.cpzGo());
  a.deepEqual(x.plan.nextPrograms.map((q) => q.coach.name), ["Ruck Selection Prep", "First draft"]);
});

/* One-off sessions from the coach (asked 2026-12-07: "give the coach the ability to
   schedule one off sessions between plan weeks when there's nothing scheduled"). A
   suggestion's Apply puts it in plan.extraDays; it shows only on a day with nothing else. */
test("the coach can add a one-off session to an empty day, and only an empty day", () => {
  const x = app(); x.setToday("2026-10-12");                  // week 2 of the sample plan
  const ds = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays("2026-10-12", i));
  const off = ds.find((d) => !x.dayPlans(d).length), busy = ds.find((d) => x.dayPlans(d).length);
  a.ok(off && busy, "the week has an empty day and a busy one");
  const act = { type: "add_session", date: off, title: "Easy aerobic", items: [{ k: "cond", format: "LISS", min: 40 }, { k: "lift", lift: "squat", s: 3, r: 5, p: 60 }, { k: "txt", name: "Leg Blaster", dose: "2 rounds" }] };
  a.equal(x.coachAct(Object.assign({}, act, { date: busy })), null, "never on a day with a session");
  a.equal(x.coachAct(Object.assign({}, act, { date: "2026-12-30" })), null, "only in the week ahead");
  a.equal(x.coachAct(Object.assign({}, act, { items: [{ k: "cond", format: "Not a session" }] })), null);
  const c = x.coachAct(act); a.match(c.text, /adds \u201cEasy aerobic\u201d on .*a day with nothing scheduled/);
  c.run();
  const dp = x.dayPlan(off); a.ok(dp.extra); a.equal(dp.t, "lift");
  a.equal(x.rx(x.weekOf(off), "squat", off).w, x.rnd(0.6 * 300, 5), "60% of the 300 squat");
  x.sel = off; a.match(x.cpCard(dp), /From your coach/); a.match(x.cpCard(dp), /data-act="exdel"/);
  a.equal(x.coachAct(act), null, "not twice");
  // A session moved onto the day takes it back; the one-off steps aside.
  x.plan.extraDays[busy] = x.plan.extraDays[off]; x.bump();
  a.ok(!x.dayPlan(busy).extra, "a scheduled day keeps its own session");
});

test("the server keeps a one-off session's shape and drops anything else", async () => {
  const { cleanSuggestions } = await import("../src/api.js");
  const [s] = cleanSuggestions([{ title: "t", detail: "d", action: { type: "add_session", date: "2026-12-09", title: "Easy", items: [{ k: "cond", format: "LISS", min: 45 }, { k: "lift", lift: "squat", s: 3, r: 5, p: 65 }] } }], 4);
  a.deepEqual(s.action, { type: "add_session", date: "2026-12-09", title: "Easy", items: [{ k: "cond", format: "LISS", min: 45 }, { k: "lift", lift: "squat", s: 3, r: 5, p: 65 }] });
  const [b] = cleanSuggestions([{ title: "t", action: { type: "add_session", date: "2026-12-09", items: [{ k: "lift", lift: "curl", s: 3, r: 5, p: 65 }] } }], 4);
  a.equal(b.action, undefined, "an unknown lift drops the action");
});
