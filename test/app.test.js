const { test } = require("node:test");
const a = require("node:assert");
const { loadApp } = require("./harness.js");
const { kindName, clashes, orderIssues, orderCrowding, fobEvery, fobCount, fobMinOpts, fobRounds } = require("./oracles.js");
const fs = require("node:fs");
const path = require("node:path");

const maxes = { squat: 300, bench: 200, pull: 180, ohp: 135, dead: 400 };
function app(o) { const x = loadApp(o); Object.assign(x.plan.maxes, maxes); x.bump(); return x }

test("personal records track the best and what it beat", () => {
  const x = app({ now: "2027-02-20" });
  x.seed({
    "2026-09-29": { date: "2026-09-29", test: { squat: { w: 260, r: 5 } } },
    "2027-02-18": { date: "2027-02-18", test: { squat: { w: 315, r: 1 } }, jumps: { broad: 101 } },
    "2026-10-01": { date: "2026-10-01", jumps: { broad: 96 } },
    "2026-10-06": { date: "2026-10-06", hic: { mod: "echo", format: "map", cal: 140 } },
    "2026-10-13": { date: "2026-10-13", hic: { mod: "echo", format: "map", cal: 151 } },
  });
  const by = Object.fromEntries(x.prList().map((r) => [r.key, r]));
  a.equal(by["lift:squat"].value, 315);
  a.equal(by["lift:squat"].prev, 295, "the 5RM it beat, as an estimated 1RM");
  a.equal(by["jump:broad"].value, 101);
  a.equal(by["hic:echo|map"].value, 151);
  a.deepEqual(x.prsOn("2027-02-18").map((r) => r.key).sort(), ["jump:broad", "lift:squat"]);
  a.equal(x.prsOn("2026-10-06").length, 0, "a first entry is not a personal best");
});

test("bodyweight uses a 7-day average and reports a weekly rate", () => {
  const x = app({ now: "2026-10-28" });
  const seed = {};
  for (let i = 0; i < 28; i++) {
    const d = x.addDays("2026-10-01", i);
    seed[d] = { date: d, checkin: { bw: 208 - i * 0.1 } };     // a clean 0.7 lb/week drop
  }
  x.seed(seed);
  const avg = x.bwAvg("2026-10-28", 7);
  a.equal(avg.n, 7);
  a.ok(Math.abs(avg.avg - 205.6) < 0.05, `average was ${avg.avg}`);
  const rate = x.bwRate("2026-10-28", 14);
  a.ok(Math.abs(rate.perWeek + 0.7) < 0.01, "about 0.7 lb down per week");
  a.ok(Math.abs(x.bwFor("2026-10-28") - avg.avg) < 1e-9, "everything else reads the average");
});

test("hold timers are offered only for real durations", () => {
  const x = app();
  a.deepEqual(x.holdSecs("45–60 sec per side"), { s: 60, sides: 2 });
  a.deepEqual(x.holdSecs("2–3 min"), { s: 180, sides: 1 });
  a.equal(x.holdSecs("8–10 slow reps"), null);
  a.equal(x.holdSecs("10 reps per side"), null);
  a.equal(x.holdSecs("5 breaths"), null);
});

test("each session type gets the mobility block that matches it", () => {
  const x = app();
  const kind = (d) => x.mobKind(x.dayPlan(d));
  a.equal(kind("2026-10-05"), "lift");
  a.equal(kind("2026-10-09"), "dead", "deadlift day gets the posterior chain block");
  a.equal(kind("2026-10-06"), "hic");
  a.equal(kind("2026-10-08"), "plyo");
  a.equal(kind("2026-10-11"), "off");
});

test("the guided runner walks every item and ticks it off", () => {
  const x = app();
  x.seed({ "2026-10-19": { date: "2026-10-19" } });
  x.gdStart("warmup");
  const items = x.gdItems("warmup", "2026-10-19");
  a.equal(items.length, 14);
  let guard = 0;
  while (x.guide && guard++ < 50) {
    const it = x.gdItems("warmup", "2026-10-19")[x.guide.pos];
    x.gdTickOff(it.i);
    x.gdGo(x.guide.pos + 1);
  }
  a.equal(x.guide, null, "it finishes");
  a.equal((x.logs["2026-10-19"].warmup || []).filter(Boolean).length, 14);
});

test("CSV export covers every program with its own plan", () => {
  const x = app({ now: "2027-02-20" });
  x.programs["p-1"] = { id: "p-1", name: "Block 1", startMonday: "2026-09-28", end: "2027-02-14", plan: JSON.parse(JSON.stringify(x.plan)) };
  x.plan.startMonday = "2027-02-15"; x.plan.programName = "Block 2"; x.plan.bridge = false; x.bump();
  x.seed({
    "2026-10-19": { date: "2026-10-19", done: true, lifts: { squat: { sets: [true, true, true] } } },
    "2027-02-15": { date: "2027-02-15", done: true, lifts: { squat: { sets: [true, true, true] } } },
  });
  const rows = x.liftsCsv().split("\r\n").filter(Boolean);
  a.equal(rows.length, 3, "a header and one row per lift");
  a.match(rows[1], /Block 1/);
  a.match(rows[2], /Block 2/);
  a.equal(x.plan.programName, "Block 2", "the current plan is restored afterwards");
  a.match(x.sessionsCsv().split("\r\n")[0], /^\uFEFF?date,program,week,session/);
});

test("undo puts back what a change overwrote", () => {
  const x = app();
  x.seed({ "2026-10-19": { date: "2026-10-19", lifts: { squat: { sets: [true, true, true] } }, rpe: 8 } });

  const restore = x.snapLog("2026-10-19");
  x.offerUndo("Set unticked", restore);
  x.setLog("2026-10-19", "lifts.squat.sets", [true, false, false]);
  x.setLog("2026-10-19", "rpe", null);
  a.deepEqual(x.logs["2026-10-19"].lifts.squat.sets, [true, false, false]);
  x.doUndo();
  a.deepEqual(x.logs["2026-10-19"].lifts.squat.sets, [true, true, true], "sets come back");
  a.equal(x.logs["2026-10-19"].rpe, 8, "and so does everything else in that day");

  const before = x.maxFor(2).squat.v;
  x.offerUndo("Lowered the max", x.snapPlan());
  x.mutatePlan((p) => { p.cycleMaxes[2] = { squat: 250 } });
  a.equal(x.maxFor(2).squat.v, 250);
  x.doUndo();
  a.equal(x.maxFor(2).squat.v, before, "the plan is restored");

  x.doUndo();                       // nothing queued: must not throw or change anything
  a.equal(x.maxFor(2).squat.v, before);
});

test("a day with no log at all is undone back to empty", () => {
  const x = app();
  const restore = x.snapLog("2026-10-20");
  x.setLog("2026-10-20", "done", true);
  a.equal(x.logs["2026-10-20"].done, true);
  x.offerUndo("Session marked done", restore);
  x.doUndo();
  a.equal(x.logs["2026-10-20"].done, undefined);
});

test("Setup still has every card it is supposed to", () => {
  const x = app();
  x.me = "jon@example.com";
  const h = x.vSetup();
  // Three cards used to be called some form of "Program", which is why they are now
  // named for what they hold.
  for (const title of ["Maxes", "Programs and archive", "Appearance", "Template and protocol",
    "Start and units", "Lift 3", "Rest alerts", "Spoken cues", "Mobility", "Accessories",
    "Conditioning", "Recovery and nutrition", "The wave", "Cycles, deloads and retests",
    "About this app", "Backups", "Export to a spreadsheet"]) {
    a.ok(h.includes(`<h2>${title}</h2>`), `Setup is missing the "${title}" card`);
  }
  // Grouping must not lose one. Every card ends up inside exactly one section.
  a.equal((h.match(/class="card/g) || []).length, (h.match(/<h2>/g) || []).length,
    "every card still has its heading");
  a.ok(!h.includes("\u0000"), "and no section marker survives into the output");
  const secs = [...h.matchAll(/<summary><b>([^<]*)<\/b><span class="small muted">(\d+) setting/g)];
  a.deepEqual(secs.map((m) => m[1]), ["Program", "Training", "Alerts and sound", "About you", "Your data", "This app"]);
  // Account sits above the sections on purpose: signing out should not be two taps
  // inside a collapsed group. So the section counts are every card but that one.
  a.equal(secs.reduce((n, m) => n + +m[2], 0), (h.match(/<h2>/g) || []).length - 1,
    "the counts on the section headers add up to every card but Account");
  a.ok(h.indexOf('id="account"') < h.indexOf("<details class=\"setup-sec\""), "and it comes first");
  // Program is open on arrival. A screen of six shut drawers is worse than the scroll
  // it replaced, because now you cannot even see what is in there.
  a.match(h, /data-sec="program" open|open data-sec="program"/, "Program starts open");
  a.equal((h.match(/<details class="setup-sec" open/g) || []).length, 1, "and only it does");

  // Setup re-renders on every field change, and a <details> keeps its open state in
  // the DOM. So more than one open section has to be remembered, or typing in a field
  // collapses the others -- the same lesson the mobility panels taught with openPx.
  const openCount = () => (x.vSetup().match(/<details class="setup-sec" open/g) || []).length;
  x.setSetupOpen("training", true);
  a.equal(openCount(), 2, "two can be open at once");
  a.equal(openCount(), 2, "and a re-render does not collapse either");
  x.setSetupOpen("program", false);
  a.equal(openCount(), 1, "closing one closes only that one");
  a.ok(/data-sec="training" open|open data-sec="training"/.test(x.vSetup()), "the right one stayed");

  // And it comes back that way next time the app is opened, which is the only reason
  // to write it down at all.
  const y = app();
  y.dom.store["ob.setupsec"] = JSON.stringify(["training", "you"]);
  y.loaded = true; y.bump();
  const yh = y.vSetup();
  a.equal((yh.match(/<details class="setup-sec" open/g) || []).length, 2, "both are restored");
  for (const k of ["training", "you"]) a.ok(new RegExp(`data-sec="${k}" open|open data-sec="${k}"`).test(yh), k);
  // Rubbish in storage falls back rather than throwing or opening nothing.
  const z = app();
  z.dom.store["ob.setupsec"] = "{not json";
  z.loaded = true; z.bump();
  a.match(z.vSetup(), /data-sec="program" open|open data-sec="program"/, "a bad value falls back to Program");
  a.match(h, /jon@example\.com/, "About this app shows who is signed in");
  a.match(h, /data-view="releases"/, "and links to the release notes");
});

test("release notes are present and newest first", () => {
  const x = app();
  const h = x.vReleases();
  a.equal((h.match(/<h3>/g) || []).length, x.RELEASES.length);
  a.match(h, /Current/, "the newest release is marked as current");
  const dates = x.RELEASES.map((r) => r.date);
  a.deepEqual(dates, [...dates].sort().reverse(), "newest first");
  for (const r of x.RELEASES) a.ok(r.items.length && r.v && r.title, `release ${r.v} is complete`);
});

test("the release version and package.json agree, so deploy tags are truthful", () => {
  const x = app();
  const pkg = require("../package.json");
  a.equal(x.APP_VERSION, x.RELEASES[0].v, "the app reports its newest release as its version");
  a.equal(pkg.version.split(".").slice(0, 2).join("."), x.APP_VERSION,
    `package.json is ${pkg.version} but the newest release is ${x.APP_VERSION}`);
  a.equal(x.tagVersion(`v${pkg.version}-abc1234`), x.APP_VERSION, "the deploy tag parses back to it");
  a.equal(x.tagVersion("abc1234"), null, "an untagged deploy reports no version");
});

test("a travel week pauses the cycle and keeps its own movements", () => {
  const x = app({ now: "2026-10-19" });
  const wasWeek3 = x.weekOf("2026-10-19");
  a.equal(wasWeek3.w, 3);

  x.plan.inserts = { "2026-10-19": "travel" };
  x.bump();
  const wk = x.weekOf("2026-10-19");
  a.equal(wk.kind, "travel");
  a.equal(x.weekTitle(wk).t, "Travel week");
  a.equal(x.weekOf("2026-10-26").w, 3, "the cycle picks up where it left off");

  const week = [0, 1, 2, 3, 4, 5, 6].map((i) => x.dayPlan(x.addDays("2026-10-19", i)));
  a.deepEqual(week.map((d) => d.t), ["travel", "hic", "travel", "hic", "travel", "hic", "off"]);
  a.deepEqual(week.map((d) => !!d.plyo), [false, false, false, true, false, false, false],
    "and the plyos sit on their own day, not on a day type of their own");
  a.deepEqual(week.map((d) => x.sessKind(d)),
    ["strength", "hic", "strength", "hic", "strength", "hic", "other"],
    "the rule about back-to-back days still holds on a travel week");
  a.equal(x.mobKind(week[4]), "dead", "the hinge day gets the posterior chain block");
  a.ok(x.travelList("day1").length >= 3);
});

test("a travel week is left out of the cycle review", () => {
  const x = app({ now: "2026-11-30" });
  const seed = {};
  for (const w of x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1)) {
    for (const i of [0, 2, 4]) {
      const d = x.addDays(w.monday, i);
      seed[d] = { date: d, done: true, rpe: 7, lifts: { squat: { sets: [true, true, true] } } };
    }
  }
  x.seed(seed);
  const before = x.cycleStats(1).stats.squat.n;

  x.plan.inserts = { "2026-10-19": "travel" };
  x.bump();
  const travelDay = "2026-10-19";
  x.seed({ [travelDay]: { date: travelDay, done: true, rpe: 9, travel: { 0: true } } });
  const after = x.cycleStats(1).stats.squat.n;
  a.ok(after < before, "the displaced week no longer counts toward the review");
  a.equal(x.dayPlan(travelDay).t, "travel");
});

test("upper-body plyos are optional, rotate with the jump phases, and swap per slot", () => {
  const x = app({ now: "2026-10-22" });        // Thursday, cycle 1 week 3
  a.equal(!!x.plan.plyoUpper, false, "off unless asked for");
  const wk = x.weekOf("2026-10-22");
  const card = () => x.plyoUpperCard(wk, false, false);
  a.ok(!/data-act="upset"/.test(card()), "no sets to tick while it is off");

  x.plan.plyoUpper = true; x.bump();
  a.match(card(), /data-act="upset"/);

  const names = x.weeks().filter((w) => w.kind === "cycle" && w.cycle <= 2)
    .map((w) => x.plyoUpperPhase(w).name);
  a.deepEqual(names.slice(0, 9),
    ["Power","Power","Power","Rotation","Rotation","Rotation","Elastic","Elastic","Elastic"],
    "three weeks per phase, in step with the jump phases");

  // Every slot offers real alternatives, and every option is documented.
  for (const ph of x.PLYO_UPPER) for (const sl of ph.slots) {
    a.ok(sl.opts.length >= 2, `${ph.name} / ${sl.name} has something to swap to`);
    a.ok(sl.s > 0);
    for (const o of sl.opts) {
      a.ok(x.PLIB[o.id], `${o.id} has a library entry`);
      a.ok(o.gear && o.r && o.rest > 0, `${o.id} says what it needs`);
    }
  }

  // The default is the first option; a pick sticks, and drives the reps and the rest.
  const ph0 = x.plyoUpperPhase(wk);
  a.equal(x.plyoUpperEx(ph0)[1].id, "chestpass");
  x.plan.plyoUp = { [x.upKey(ph0, 1)]: "speedpress" }; x.bump();
  const picked = x.plyoUpperEx(ph0)[1];
  a.equal(picked.id, "speedpress");
  a.equal(picked.rest, 90);
  a.match(card(), /Speed bench or floor press/);
  a.match(card(), /data-pbind="plyoUp\.0-1"/);

  // A pick on one phase does not leak into another.
  a.equal(x.plyoUpperEx(x.PLYO_UPPER[1])[1].id, "explpull");
});

test("both jump-test days warm up before maximal attempts", () => {
  const x = app({});
  const days = x.weeks().flatMap((w) =>
    [0, 1, 2, 3, 4, 5, 6].map((d) => [x.addDays(w.monday, d), x.dayPlan(x.addDays(w.monday, d))])
  ).filter(([, dp]) => dp.t === "plyobase" || dp.jumps);
  a.ok(days.some(([, dp]) => dp.t === "plyobase"), "the bridge week tests jumps");
  a.ok(days.some(([, dp]) => dp.t === "test"), "so does every retest week");
  for (const [date, dp] of days) {
    x.sel = date;
    const h = x.sessionHtml(x.weekOf(date), dp);
    a.match(h, /Jump warm-up/, `${date} (${dp.t}) has the jump drills`);
    a.match(h, /Warm-up<\/b>/, `${date} (${dp.t}) has the general warm-up`);
    a.ok(h.indexOf("Jump warm-up") < h.indexOf("Jump tests"), `${date} warms up first`);
  }
  // The three tested jumps all have a library entry now.
  for (const id of ["broad", "vertj", "triple"]) a.ok(x.PLIB[id], `${id} is in the library`);
  a.match(x.jumpCard("x"), /Standing triple jump/);
});

test("a day whose label promises conditioning renders a card to log it", () => {
  const x = app({});
  const days = x.weeks().flatMap((w) =>
    [0, 1, 2, 3, 4, 5, 6].map((d) => [x.addDays(w.monday, d), x.dayPlan(x.addDays(w.monday, d))])
  );
  const spin = days.find(([, dp]) => dp.short === "5RM+Spin");
  a.ok(spin, "the bridge week's two-Lift-3 Saturday exists with both lifts on it");
  x.sel = spin[0];
  const h = x.sessionHtml(x.weekOf(spin[0]), spin[1]);
  a.match(h, /Interval timer/, "the easy spin can be timed");
  a.match(h, /Minutes/, "and logged");
  a.ok(h.indexOf("5RM") < h.indexOf("Interval timer"), "lifts first, spin after");

  // Nothing whose short label mentions conditioning is left without a card for it.
  for (const [date, dp] of days) {
    if (!/hic|spin|easy|liss/i.test(dp.short || "")) continue;
    x.sel = date;
    a.match(x.sessionHtml(x.weekOf(date), dp), /Interval timer/, `${date} (${dp.short}) can log it`);
  }
});

test("the plyo phase is on the day header only where it applies", () => {
  const x = app({});
  const wk = x.weeks().find((w) => w.kind === "cycle");
  const line = (d) => { x.sel = d; return x.vToday().split("</div>").find((s) => s.includes("wkline")) || ""; };

  const thu = x.addDays(wk.monday, 3);
  a.equal(x.dayPlan(thu).plyo, true, "Thursday is the plyo day");
  a.equal(x.dayPlan(thu).t, "hic", "and it is still the week's conditioning day underneath");
  a.match(line(thu), /Plyo: Extensive · ~60 contacts/, "named, with its contact target");

  for (const i of [0, 1, 2, 4, 5, 6]) {
    const d = x.addDays(wk.monday, i);
    a.doesNotMatch(line(d), /Plyo:/, `${d} does not do plyos, so it does not label them`);
    a.match(line(d), /Cycle 1/, "but still says which week it is");
  }
  // Halving the contacts halves the target on the header too.
  x.seed({ [thu]: { date: thu, plyo: { cut: true } } });
  a.match(line(thu), /~30 contacts/);
});

test("signing out is reachable from the header and from Setup", () => {
  const x = app({});
  x.me = "jon.morozowski@gmail.com";
  a.equal(x.initials("jon.morozowski@gmail.com"), "JM");
  a.equal(x.initials("sam@example.com"), "SA");
  a.equal(x.initials(""), "•", "no email, no initials, but still a button");

  x.acctPaint();
  const el = (id) => x.dom.made[id];
  a.equal(el("acct-i").textContent, "JM");
  a.equal(el("acct-e").textContent, "jon.morozowski@gmail.com");
  a.equal(el("acct-out").textContent, "Sign out");

  const setup = x.vSetup();
  a.match(setup, /Account/);
  a.match(setup, /href="\/cdn-cgi\/access\/logout"/, "Cloudflare Access drops the session");
  a.match(setup, /jon\.morozowski@gmail\.com/);
  a.ok(setup.indexOf("Account") < setup.indexOf("Maxes"), "the account card is first");
});

test("nothing outside #main relies on the data-act delegation", () => {
  // The click handler for data-act is bound to #main. Static markup in the header that
  // carries data-act looks wired and does nothing, which is how the account menu shipped
  // with two dead items.
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  a.deepEqual(header.match(/data-act="[^"]*"/g) || [], [], "header uses its own listeners");

  // The account menu's items are routed by data-view instead.
  a.match(header, /data-view="setup"[^>]*role="menuitem"/);
  a.match(header, /data-view="releases"[^>]*role="menuitem"/);
  a.match(header, /id="acct-out"[^>]*href="\/cdn-cgi\/access\/logout"/);
});

test("conditioning minutes per week: logged minutes win, the rest are the planned length", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.bump();
  const mon = x.mondayOf("2026-11-11");
  const prev = x.addDays(mon, -7);
  // one session with minutes logged, one with only a result
  const hics = [];
  for (let i = 0; i < 7; i++) { const d = x.addDays(prev, i); if (x.dayPlan(d).t === "hic") hics.push(d) }
  a.ok(hics.length >= 2, "the week has two conditioning days");
  const [timed, map] = hics;
  x.seed({
    [timed]: { date: timed, done: true, hic: { format: "liss", mod: "echo", min: 40, cal: 300 } },
    [map]: { date: map, done: true, hic: { format: "map", mod: "echo", cal: 120 } },
  });
  x.bump();

  const wks = x.condWeeks(12);
  const row = wks.find((w) => w.mon === prev);
  a.equal(row.n, 2, "both sessions counted");
  a.equal(row.est, 1, "one of them had no minutes logged");
  const planned = Math.round(x.ivTotal(x.ivSegments("map", x.ivOpts(map, "map"))) / 60);
  a.equal(row.min, 40 + planned, "logged minutes plus the planned length of the other");

  // Weeks before the program started are not drawn at all.
  a.ok(wks.every((w) => w.mon >= x.mondayOf(x.plan.startMonday)));
  const html = x.vStatus();
  a.match(html, /Minutes per week/);
  a.match(html, /still running/, "the current week is marked as incomplete");
});

test("the adherence heatmap matches the week dots, and says nothing before the start", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.bump();
  const t = "2026-11-11";
  const h = x.heatmap(t, 12);
  a.match(h, /Last 6 weeks/, "only weeks since the start");
  const cells = h.slice(h.indexOf('<div class="heat" '));
  a.equal((cells.match(/<i class="/g) || []).length, 6 * 7, "six weeks of seven cells");

  // A done day reads done in both places; a past untouched day reads missed in both.
  const done = x.addDays(x.mondayOf(t), -7);
  x.seed({ [done]: { date: done, done: true } }); x.bump();
  a.equal(x.sessState(done, t), "done");
  a.match(x.heatmap(t, 12), new RegExp(`<i class="done" title="${x.fmtD(done, true)}`));

  // Nothing before the program start is coloured: on day one there is nothing missed.
  const early = x.heatmap(x.plan.startMonday, 12);
  a.match(early, /Last 1 week\b/);
  const grid = early.slice(early.indexOf('<div class="heat" '));   // past the legend
  a.ok(!/<i class="missed"/.test(grid), "day one has nothing behind it");
  a.ok(!/<i class="pre"/.test(grid), "and no cells from before the start");
});

test("the heaviest completed set only claims a 1RM when you logged your own weight", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  // find a heavy-week squat day (>=85%)
  const heavy = x.weeks().filter((w) => w.kind === "cycle" && x.rx(w, "squat").p >= 85)[0];
  a.ok(heavy, "a heavy week exists");
  const d = x.addDays(heavy.monday, 0), v = x.rx(heavy, "squat");

  x.seed({ [d]: { date: d, done: true, lifts: { squat: { sets: [true, true, true] } } } }); x.bump();
  const asRx = x.heavySet("squat");
  a.equal(asRx.off, false, "nothing was overridden");
  // The heaviest set is in History now, with the maxes-by-cycle table it explains.
  a.match(x.vHistory(), /Heaviest set completed/);
  a.ok(!/implies/.test(x.vHistory()), "a prescribed set restates the max, so it claims nothing");

  // Now log a heavier weight than prescribed: that is real evidence.
  const w = x.loadFor("squat", v.m.v, v.p, d) + 20;
  x.seed({ [d]: { date: d, done: true, lifts: { squat: { sets: [true, true, true], used: w } } } }); x.bump();
  const over = x.heavySet("squat");
  a.equal(over.off, true);
  a.equal(over.w, w);
  a.ok(over.e > asRx.e, "a heavier set implies a higher max");
  a.match(x.vHistory(), /implies/);
});

test("releases are a history: newest first, each version used once", () => {
  const x = app({});
  const rs = x.RELEASES;
  a.ok(rs.length > 1);
  const num = (v) => v.split(".").map(Number);
  for (let i = 1; i < rs.length; i++) {
    const [aMaj, aMin] = num(rs[i - 1].v), [bMaj, bMin] = num(rs[i].v);
    a.ok(aMaj > bMaj || (aMaj === bMaj && aMin > bMin), `${rs[i - 1].v} comes after ${rs[i].v}`);
    a.ok(rs[i - 1].date >= rs[i].date, `${rs[i - 1].v} (${rs[i - 1].date}) is not older than ${rs[i].v} (${rs[i].date})`);
  }
  for (const r of rs) {
    a.match(r.v, /^\d+\.\d+$/, "major.minor, which is what APP_VERSION reports");
    a.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    a.ok(r.title && r.items.length, `${r.v} says what changed`);
  }
  a.equal(new Set(rs.map((r) => r.v)).size, rs.length, "no version reused");
  a.equal(x.APP_VERSION, rs[0].v);
});

test("bodyweight charts every weigh-in and the average it feeds", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const set = (r) => { x.dom.store["ob.bwRange"] = JSON.stringify(r) };

  set("90");
  a.match(x.bwCard("2026-11-30"), /Log your weight in the daily check-in/, "nothing logged yet");

  // 60 days of weigh-ins, noisy, trending down
  let w = 210;
  for (let i = 59; i >= 0; i--) {
    const d = x.addDays("2026-11-30", -i);
    w -= 0.05;
    x.seed({ [d]: { date: d, checkin: { bw: Math.round((w + [0.8, -0.9, 0.2, -0.3, 0.6][i % 5]) * 10) / 10 } } });
  }
  x.bump();

  const h = x.bwCard("2026-11-30");
  a.match(h, /class="ch-line2"/, "the raw weigh-ins are drawn");
  a.match(h, /class="ch-pt2"/);
  a.match(h, /Weighed on 60 of the last 60 days/);
  a.match(h, /7-day average/);

  // The series carries both numbers per point, and the average is steadier than the raw.
  const xs = x.bwSeries("2026-11-30");
  a.equal(xs.length, 60);
  a.ok(xs.every((p) => p.raw != null && p.v != null));
  const spread = (f) => Math.max(...xs.map(f)) - Math.min(...xs.map(f));
  a.ok(spread((p) => p.v) < spread((p) => p.raw), "the average smooths the weigh-ins");

  // The range picker changes the window, and is per device.
  set("30");
  a.equal(x.bwSeries("2026-11-30").length, 30);
  a.match(x.bwCard("2026-11-30"), /aria-pressed="true">30 days/);
  set("all");
  a.equal(x.bwSeries("2026-11-30").length, 60, "all = back to the program start");
  set("nonsense");
  a.equal(x.bwRange(), 90, "an unknown range falls back to the default");

  // Change over the range compares the ends the same way, so one noisy first
  // weigh-in cannot set the headline.
  set("all");
  const xs2 = x.bwSeries("2026-11-30");
  const mean = (a0) => a0.reduce((s, p) => s + p.raw, 0) / a0.length;
  const want = mean(xs2.slice(-7)) - mean(xs2.slice(0, 7));
  a.match(x.bwCard("2026-11-30"), new RegExp(">" + (want > 0 ? "\\+" : "") + x.r1(want) + "<"));
  a.match(x.bwCard("2026-11-30"), /first 7 vs last 7/);
});

test("measured TDEE is energy balance, not a formula", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();

  // 28 days: ate exactly 2500, lost exactly 2 lb of trend weight.
  // 2 lb over 27 days = 7000 kcal = 259/day, so the burn is 2500 + 259.
  const start = x.addDays("2026-11-30", -27);
  for (let i = 0; i <= 27; i++) {
    const d = x.addDays(start, i);
    const bw = 200 - (2 * i) / 27;
    // calories for day d are logged on the check-in the next morning
    x.seed({ [d]: { date: d, checkin: { bw: Math.round(bw * 100) / 100, kcal: 2500 } } });
  }
  x.bump();
  const m = x.tdeeMeasured("2026-11-30", 28);
  a.ok(m, "28 days of both is enough");
  a.equal(m.mean, 2500);
  // the end groups are centred 21 days apart, so they differ by 21/27 of the 2 lb
  a.equal(m.gap, 21);
  a.ok(Math.abs(m.dw + 2 * 21 / 27) < 0.05, `end groups differ by ${m.dw}`);
  a.ok(Math.abs(m.tdee - 2759) < 40, `burn ${m.tdee} should be about 2759`);

  // Eating at maintenance: burn equals intake.
  for (let i = 0; i <= 27; i++) {
    const d = x.addDays(start, i);
    x.seed({ [d]: { date: d, checkin: { bw: 200, kcal: 2800 } } });
  }
  x.bump();
  a.equal(x.tdeeMeasured("2026-11-30", 28).tdee, 2800, "flat weight means you ate your burn");

  // It refuses to guess when the data is thin.
  for (let i = 0; i <= 27; i++) {
    const d = x.addDays(start, i);
    x.seed({ [d]: { date: d, checkin: { bw: 200, kcal: i < 10 ? 2800 : null } } });
  }
  x.bump();
  a.equal(x.tdeeMeasured("2026-11-30", 28), null, "not enough days with calories");
});

test("Mifflin-St Jeor and the Navy tape method match their published formulas", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.bump();
  x.seed({ "2026-11-30": { date: "2026-11-30", checkin: { bw: 200 } } });
  Object.assign(x.plan, { sex: "m", height: 70, birthYear: 1983, activity: 1.55 });
  x.bump();

  // 200 lb = 90.72 kg, 70 in = 177.8 cm, age 43 in 2026
  // 10(90.72) + 6.25(177.8) - 5(43) + 5 = 907.2 + 1111.25 - 215 + 5 = 1808
  a.equal(x.bmr("2026-11-30"), 1808);
  a.equal(x.tdeePredicted("2026-11-30"), Math.round(1808 * 1.55));
  a.equal(x.ageNow(), 43);

  // Navy, men: 86.010*log10(waist-neck) - 70.041*log10(height) + 36.76
  const m = { neck: 15.5, waist: 34, hip: 40 };
  const want = 86.010 * Math.log10(34 - 15.5) - 70.041 * Math.log10(70) + 36.76;
  a.equal(x.navyBf(m, "2026-11-30"), Math.round(want * 10) / 10);
  a.ok(x.navyBf(m, "2026-11-30") > 14 && x.navyBf(m, "2026-11-30") < 20, "a plausible number");

  // Women use the hips, and without them it declines to answer.
  x.plan.sex = "f"; x.bump();
  const wantF = 163.205 * Math.log10(34 + 40 - 15.5) - 97.684 * Math.log10(70) - 78.387;
  a.equal(x.navyBf(m, "2026-11-30"), Math.round(wantF * 10) / 10);
  a.equal(x.navyBf({ neck: 15.5, waist: 34 }, "2026-11-30"), null);

  // Missing profile data means no estimate rather than a wrong one.
  x.plan.sex = "m"; x.plan.height = null; x.bump();
  a.equal(x.navyBf(m, "2026-11-30"), null);
  a.equal(x.bmr("2026-11-30"), null);
  a.equal(x.navyBf({ neck: 16, waist: 15 }, "2026-11-30"), null, "waist under neck is not a body fat of zero");
});

test("calories belong to the day they were eaten, not the day they were logged", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.bump();
  x.seed({ "2026-11-30": { date: "2026-11-30", checkin: { kcal: 2200 } } });
  x.bump();
  a.equal(x.kcalOn("2026-11-29"), 2200, "logged on the 30th, eaten on the 29th");
  a.equal(x.kcalOn("2026-11-30"), null, "today's intake is not known until tomorrow");
});

test("the burn estimate follows the data instead of holding day one's number", () => {
  const x = app({ now: "2026-12-31" });
  x.plan.startMonday = "2026-08-03"; x.plan.bridge = false;
  Object.assign(x.plan, { sex: "m", height: 70, birthYear: 1983, activity: 1.9 });  // a high, wrong guess
  x.bump();

  // Someone whose real burn is 2600, then drops to 2250 halfway through: same intake,
  // weight stops falling and starts rising.
  const start = "2026-08-03";
  let w = 200;
  const days = Math.round((Date.parse("2026-12-31") - Date.parse(start)) / 864e5);
  for (let i = 0; i <= days; i++) {
    const d = x.addDays(start, i);
    const burn = i < days / 2 ? 2600 : 2250;
    w += (2400 - burn) / 3500;                        // eats 2400 every day
    x.seed({ [d]: { date: d, checkin: { bw: Math.round(w * 100) / 100, kcal: 2400 } } });
  }
  x.bump();

  const early = x.tdeeOn(x.addDays(start, 40));
  const late = x.tdeeOn("2026-12-31");
  a.ok(early && late);
  a.ok(Math.abs(early.measured.tdee - 2600) < 60, `early measured ${early.measured.tdee} ~ 2600`);
  a.ok(Math.abs(late.measured.tdee - 2250) < 60, `late measured ${late.measured.tdee} ~ 2250`);
  a.ok(late.tdee < early.tdee - 200, "the headline number came down with it");

  // The formula's bad guess gets diluted as evidence builds.
  a.ok(late.w > early.w, `trust rose from ${early.w.toFixed(2)} to ${late.w.toFixed(2)}`);
  a.ok(late.w > 0.9, "with months of data the formula stops mattering");
  a.ok(late.predicted > 3000, "...which it needs to, because the formula is way off here");

  // On day one there is no data, so it is the formula alone, not a refusal.
  const x2 = app({ now: "2026-08-03" });
  x2.plan.startMonday = "2026-08-03";
  Object.assign(x2.plan, { sex: "m", height: 70, birthYear: 1983, activity: 1.55 });
  x2.seed({ "2026-08-03": { date: "2026-08-03", checkin: { bw: 200 } } });
  x2.bump();
  const day1 = x2.tdeeOn("2026-08-03");
  a.equal(day1.w, 0);
  a.equal(day1.tdee, x2.tdeePredicted("2026-08-03"));
  a.equal(day1.measured, null);

  // The series is one point per week and only covers weeks that had the data.
  const ts = x.tdeeSeries("2026-12-31", 12);
  a.equal(ts.length, 12);
  a.ok(ts[0].v > ts[ts.length - 1].v, "it drifts down across the series");
  a.match(x.energyCard("2026-12-31"), /Burn over time/);
  a.match(x.energyCard("2026-12-31"), /come down about/);
});

test("the formula's share falls as evidence builds, on one rule", () => {
  const x = app({ now: "2026-12-31" });
  x.plan.startMonday = "2026-08-03"; x.plan.bridge = false;
  Object.assign(x.plan, { sex: "m", height: 70, birthYear: 1983, activity: 1.9 });
  x.bump();
  let w = 200;
  for (let i = 0; i <= 150; i++) {
    const d = x.addDays("2026-08-03", i);
    w -= 0.03;
    x.seed({ [d]: { date: d, checkin: { bw: Math.round(w * 100) / 100, kcal: 2400 } } });
  }
  x.bump();

  // 42 days of logging both and the formula is gone; before that it is a straight ramp.
  const at = (i) => x.tdeeOn(x.addDays("2026-08-03", i));
  a.equal(Math.round(at(21).w * 100), Math.round(21 / 42 * 100));
  a.equal(Math.round(at(35).w * 100), Math.round(35 / 42 * 100));
  a.equal(at(60).w, 1);
  a.equal(at(120).w, 1, "it does not drift back");
  a.equal(at(120).tdee, at(120).measured.tdee, "at full trust the headline is your own number");

  // Stop logging calories and the estimate decays back toward the formula rather than
  // freezing on a number that is going stale.
  for (let i = 121; i <= 150; i++) {
    const d = x.addDays("2026-08-03", i);
    x.seed({ [d]: { date: d, checkin: { bw: x.lg(d).checkin.bw } } });
  }
  x.bump();
  const stale = x.tdeeOn("2026-12-31");
  a.ok(!stale.measured, "no window has enough calories any more");
  a.equal(stale.w, 0);
  a.equal(stale.tdee, x.tdeePredicted("2026-12-31"), "falls back to the formula, and says so");
  a.match(x.energyCard("2026-12-31"), /the formula only/i);
});

test("the weekly check-in asks for measurements once a week and then gets out of the way", () => {
  const x = app({ now: "2026-11-11" });        // a Wednesday
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  Object.assign(x.plan, { sex: "m", height: 70 });
  x.bump();
  const mon = x.mondayOf("2026-11-11");

  // Nothing this week: it asks.
  a.match(x.weeklyCard(), /Weekly check-in/);
  a.match(x.weeklyCard(), /data-bind="meas.waist"/, "the inputs are there");
  a.match(x.weeklyCard(), /first one/);

  // Logged this week: it folds away into a summary you can open.
  x.seed({ [mon]: { date: mon, meas: { neck: 15.5, waist: 34, hip: 40 } } }); x.bump();
  x.openPx.clear();                       // as on a fresh load, days after filling it in
  const done = x.weeklyCard();
  a.match(done, /^<details/, "collapsible once it is done");
  a.ok(!/^<details[^>]* open/.test(done), "and shut by default when it was logged another day");
  a.match(done, /done Mon 11\/9/);
  a.match(done, /% body fat/);
  a.match(done, /Measuring again today records a second set/);

  // Next week it asks again, and shows when the last one was.
  x.setToday("2026-11-18");
  const next = x.weeklyCard();
  a.match(next, /data-bind="meas.waist"/);
  a.match(next, /last Mon 11\/9 · 7 days ago/);

  // It only appears on today, never while looking back at another day.
  x.sel = "2026-11-17";
  a.equal(x.weeklyCard(), "");
  x.sel = "2026-11-18";

  // And the daily check-in no longer carries measurements.
  a.ok(!/data-bind="meas\./.test(x.checkinCard("2026-11-18")), "measurements left the daily card");

  // Without height or sex the measurements still log, they just do not estimate.
  x.plan.height = null; x.bump();
  a.match(x.weeklyCard(), /turn into a body-fat estimate/);
  a.match(x.weeklyCard(), /data-bind="meas.waist"/);
});

test("the lift you pick is the lift, and your max is that lift's max", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const wk = x.weeks().find((w) => w.kind === "cycle" && w.w === 1);
  const mon = wk.monday;
  x.sel = mon;

  // Untouched: the reference lift.
  a.equal(x.varOf("squat", mon), "high");
  a.equal(x.rx(wk, "squat", mon).m.v, 300);

  // Pick front squats and the 300 is read as a front squat max -- no conversion, because
  // that is the lift the block is built on and the number you were asked for.
  x.plan.liftVar = { squat: "front" }; x.bump();
  a.equal(x.liftName("squat", mon), "Front squat");
  const fr = x.rx(wk, "squat", mon);
  a.equal(fr.m.v, 300, "the stored max is used as it stands");
  a.equal(fr.m.src, "base");
  a.equal(fr.w, x.loadFor("squat", 300, fr.p, mon));

  // Deadlifts the same.
  const dd = x.weeks().find((w) => w.kind === "cycle");
  let dday = null;
  for (let i = 0; i < 7; i++) { const d = x.addDays(dd.monday, i); if ((x.dayPlan(d).lifts || []).includes("dead")) { dday = d; break } }
  x.plan.liftVar.dead = "trap"; x.bump();
  a.equal(x.liftName("dead", dday), "Trap bar deadlift");
  a.equal(x.rx(dd, "dead", dday).m.v, 400, "no ratio on the block lift");
});

test("a one-off swap is scaled off the block lift, and only for that session", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.liftVar = { squat: "front" }; x.bump();           // the block runs on front squats
  const wk = x.weeks().find((w) => w.kind === "cycle" && w.w === 1);
  const mon = wk.monday;
  x.sel = mon;

  // One session on the back squat: 300 front squat max is about 300 / 0.85 back squat.
  x.seed({ [mon]: { date: mon, var: { squat: "high" } } }); x.bump();
  const one = x.rx(wk, "squat", mon);
  a.equal(one.m.src, "ratio");
  a.equal(one.m.bv, "front", "scaled from the block lift, not from the reference");
  a.ok(Math.abs(one.m.v - 300 / 0.85) < 0.001);
  a.ok(one.m.v > 300, "a back squat is heavier than the front squat it is derived from");
  a.match(x.liftCard(wk, "squat", x.dayPlan(mon)), /Swapped for this session/);
  a.match(x.liftCard(wk, "squat", x.dayPlan(mon)), /This cycle is built on the front squat/);

  // The next session is back to the block lift.
  const nxt = x.addDays(mon, 2);
  a.equal(x.varOf("squat", nxt), "front");
  a.equal(x.rx(wk, "squat", nxt).m.src, "base");
});

test("a cycle can run a different lift from the one set for later cycles", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.liftVar = { squat: "high" };
  x.plan.cycleVar = { 2: { squat: "front" } };             // cycle 2 only
  x.bump();
  const c1 = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 1);
  const c2 = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 2);
  a.equal(x.blockVar("squat", c1.monday), "high");
  a.equal(x.blockVar("squat", c2.monday), "front");
  a.equal(x.liftName("squat", c2.monday), "Front squat");
  // and each uses that cycle's max as it stands
  a.equal(x.rx(c2, "squat", c2.monday).m.src !== "ratio", true);
});

test("retest and bridge weeks measure the block lift, not a one-off", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = true;
  x.plan.liftVar = { squat: "zercher", dead: "sumo" }; x.bump();

  for (const kind of ["test", "bridge"]) {
    const w = x.weeks().find((ww) => ww.kind === kind);
    if (!w) continue;
    a.equal(x.varOf("squat", w.monday), "zercher", `${kind} week tests the lift you run`);
    a.equal(x.varOf("dead", w.monday), "sumo");
    // a one-off swap does not change what the week exists to measure
    x.seed({ [w.monday]: { date: w.monday, var: { squat: "front" } } }); x.bump();
    a.equal(x.varOf("squat", w.monday), "zercher");
    a.equal(x.rx(w, "squat", w.monday).m.src !== "ratio", true, "and it is not scaled");
  }
});

test("the CSV keeps its columns lined up when variants are in play", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = true;
  x.plan.liftVar = { squat: "front" }; x.bump();
  const wk = x.weeks().find((w) => w.kind === "cycle");
  const mon = wk.monday;
  x.seed({ [mon]: { date: mon, done: true, lifts: { squat: { sets: [true, true, true] } } } });
  const br = x.weeks().find((w) => w.kind === "bridge");
  const t5 = x.addDays(br.monday, 1);
  x.seed({ [t5]: { date: t5, test: { squat: { w: 250, r: 5 } } } });
  x.bump();

  const rows = x.liftsCsv().trim().split("\n").map((l) => l.split(","));
  const head = rows[0], n = head.length;
  for (const r of rows) a.equal(r.length, n, `row has ${r.length} fields, header has ${n}: ${r.join("|")}`);
  const vi = head.indexOf("variant");
  a.ok(vi > 0, "there is a variant column");

  const work = rows.find((r) => r[vi] === "front");
  a.ok(work, "the working row names the variant actually done");
  a.equal(work[head.indexOf("lift")], "Front squat");

  const test = rows.find((r) => r[head.indexOf("kind")] === "5RM test");
  a.equal(test[vi], "high", "the bridge-week test is the block lift, whatever you swapped day to day");
});

test("a variant that no longer exists falls back instead of breaking", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  a.equal(x.VARS.dead.rdl, undefined, "RDL is not a deadlift variant");
  const wk = x.weeks().find((w) => w.kind === "cycle");
  let d = null;
  for (let i = 0; i < 7; i++) { const c = x.addDays(wk.monday, i); if ((x.dayPlan(c).lifts || []).includes("dead")) { d = c; break } }

  x.plan.liftVar = { dead: "rdl" };                       // left over from 1.13
  x.seed({ [d]: { date: d, var: { dead: "rdl" } } }); x.bump();
  a.equal(x.varOf("dead", d), "conv", "it reverts to the reference");
  a.equal(x.rx(wk, "dead", d).m.v, 400, "and the weight is the reference max, not nothing");
  a.equal(x.liftName("dead", d), "Conventional deadlift");

  // every surviving variant with no ratio is one that was asked for by name
  for (const [k, list] of Object.entries(x.VARS))
    for (const [id, v] of Object.entries(list))
      a.ok(v.r > 0, `${k}.${id} is a barbell lift with a ratio to the reference`);
});

test("a derived max is not printed to two decimal places", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.liftVar = { squat: "front" }; x.bump();
  const wk = x.weeks().find((w) => w.kind === "cycle" && w.w === 1), mon = wk.monday;
  x.sel = mon;
  x.seed({ [mon]: { date: mon, var: { squat: "high" } } }); x.bump();
  const card = x.liftCard(wk, "squat", x.dayPlan(mon));
  a.ok(!/Max \d+\.\d\d/.test(card), "no 352.94 in the header");
  a.match(card, /Max 353/);
  a.ok(Math.abs(x.rx(wk, "squat", mon).m.v - 300 / 0.85) < 1e-9, "the maths keeps full precision");
});

test("the Swiss bar and the cambered Swiss bar are bench variants, and the old neutral id still resolves", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  a.equal(x.VARS.bench.neutral.name, "Swiss bar bench", "the neutral-grip entry is the Swiss bar by name now");
  a.equal(x.VARS.bench.neutral.r, 0.92);
  a.equal(x.VARS.bench.cswiss.name, "Cambered Swiss bar bench");
  a.equal(x.VARS.bench.cswiss.short, "Cambered Swiss");
  a.ok(x.VARS.bench.cswiss.r < x.VARS.bench.neutral.r, "the camber adds range at the bottom, so it is the harder of the two");
  a.equal(x.VARS.bench.cswiss.r, 0.88);
  a.equal(x.varRef("bench"), "flat", "the straight bar stays the reference");
  // A plan saved before the rename keeps working: same id, new name.
  x.plan.liftVar = { bench: "neutral" }; x.bump();
  a.equal(x.liftName("bench", "2026-10-19"), "Swiss bar bench");
  x.plan.liftVar = { bench: "cswiss" }; x.bump();
  a.equal(x.liftName("bench", "2026-10-19"), "Cambered Swiss bar bench");
});

test("you can define a lift variant the list does not have", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  a.equal(x.VARS.squat.back, undefined, "no generic back squat alongside high and low bar");
  a.equal(x.varRef("squat"), "high", "high bar is the reference");
  a.ok(x.VARS.squat.ssb, "and the safety squat bar is in the list");

  // A custom variant behaves like any other.
  x.plan.customVar = { squat: [{ id: "cpin", name: "Pin squat", short: "Pin", r: 0.8 }] };
  x.plan.liftVar = { squat: "cpin" }; x.bump();
  const V = x.varsOf("squat");
  a.ok(V.cpin, "it joins the list");
  a.equal(V.cpin.custom, true);
  a.match(V.cpin.note, /80% of the high-bar back squat/, "it explains itself");

  const wk = x.weeks().find((w) => w.kind === "cycle" && w.w === 1), mon = wk.monday;
  x.sel = mon;
  a.equal(x.blockVar("squat", mon), "cpin");
  a.equal(x.liftName("squat", mon), "Pin squat");
  a.equal(x.rx(wk, "squat", mon).m.v, 300, "as the block lift, your max is its max");

  // Swapped for one session against a custom block lift: scaled both ways.
  x.seed({ [mon]: { date: mon, var: { squat: "front" } } }); x.bump();
  const one = x.rx(wk, "squat", mon);
  a.equal(one.m.src, "ratio");
  a.ok(Math.abs(one.m.v - 300 * (0.85 / 0.8)) < 1e-9, "front squat against a pin squat block");

  // Garbage entries are ignored rather than prescribed.
  x.plan.customVar.squat.push({ id: "bad", name: "", r: 0.5 }, { id: "bad2", name: "No ratio", r: 0 });
  x.bump();
  const V2 = x.varsOf("squat");
  a.equal(V2.bad, undefined);
  a.equal(V2.bad2, undefined);

  // Setup offers them, and the Today picker does too.
  a.match(x.vSetup(), /Pin squat/);
  a.match(x.liftCard(wk, "squat", x.dayPlan(mon)), /<option value="cpin"/);
});

test("the weekly check-in can be collapsed, and stays that way", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  Object.assign(x.plan, { sex: "m", height: 70 });
  x.bump();
  const t = "2026-11-11";

  // Nothing logged: the form is a plain card, and it marks itself open for when it fills.
  x.openPx.clear();
  a.match(x.weeklyCard(), /^<div class="card"/);
  a.ok(x.openPx.has("wkmeas"), "so completing it does not snap it shut mid-entry");

  // Filled in today: now a details, open, with the inputs still there to fix a typo.
  x.seed({ [t]: { date: t, meas: { neck: 15.5, waist: 34, hip: 40 } } }); x.bump();
  const open = x.weeklyCard();
  a.match(open, /^<details[^>]* open/, "open on the day you filled it in");
  a.match(open, /data-bind="meas.waist"/, "still editable");
  a.match(open, /data-px="wkmeas"/, "the toggle is remembered like every other details");

  // Collapsing it (what the toggle listener does) keeps it collapsed.
  x.openPx.delete("wkmeas");
  const shut = x.weeklyCard();
  a.match(shut, /^<details/);
  a.ok(!/^<details[^>]* open/.test(shut), "stays shut");
  a.match(shut, /Weekly check-in/, "the summary still says what it holds");
  a.match(shut, /34/, "and the numbers are one tap away");
});

test("minutes can be logged without using the timer", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  let d = null;
  for (const w of x.weeks()) { for (let i = 0; i < 7; i++) { const c = x.addDays(w.monday, i); const p = x.dayPlan(c); if (p.t === "hic" && p.fmt !== "liss") { d = c; break } } if (d) break }
  a.ok(d, "there is a hard conditioning day");
  x.sel = d;
  const dp = x.dayPlan(d);

  // The field is there for every format, not just LISS, with the planned length offered.
  const card = x.hicCard(dp, "");
  a.match(card, /data-bind="hic.min"/, "a minutes field on a MAP session");
  const planned = Math.round(x.ivTotal(x.ivSegments(dp.fmt, x.ivOpts(d, dp.fmt))) / 60);
  a.match(card, new RegExp(`data-act="minplan" data-v="${planned}"`), "and a one-tap way to accept it");
  a.match(card, new RegExp(`Use ${planned} min`));

  // Once logged, the offer goes away and the Status chart counts the real number.
  x.seed({ [d]: { date: d, done: true, hic: { format: dp.fmt, mod: "echo", cal: 120, min: 47 } } }); x.bump();
  a.ok(!/data-act="minplan"/.test(x.hicCard(dp, "")), "no longer asking");
  const row = x.condWeeks(12).find((w) => w.mon === x.mondayOf(d));
  a.equal(row.min, 47, "the logged minutes, not the estimate");
  a.equal(row.est, 0, "and it is not counted as an estimate");
});

test("silent mode never opens an audio channel", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.soundMode = "silent"; x.plan.voice = true; x.bump();
  a.equal(x.quiet(), true);
  // say() and the beeps all bail out before touching speechSynthesis or an AudioContext
  x.say("test");                     // would throw if it tried: the stub has neither
  x.beep();
  // Every sound the app has, not just the rest beep: the interval timer used to have a
  // path of its own, and a silent check that only covered beep() missed it.
  for (const name of Object.keys(x.SFX)) a.equal(x.sfx(name), "silent", `${name} stays silent`);
  x.audio.fire("pointerdown");       // and a tap does not open one either
  x.unlockAudio();
  a.match(x.vSetup(), /No sound at all/);
  a.match(x.vSetup(), /data-act="soundmode" data-v="silent"[^>]*aria-pressed="true"/);
  a.equal(x.audio.ctxs, 0, "and no audio context was ever created");

  x.plan.soundMode = "duck"; x.bump();
  a.equal(x.quiet(), false);
});

test("the planned length adds up, and says how", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const o = { rounds: 8, warm: true, cool: false, lissMin: 35 };

  // 8 rounds of 1:00 hard / 1:00 easy is 15 minutes, not 16: no easy after the last.
  const p = x.ivParts(x.ivSegments("map", o));
  a.equal(p.rounds, 8);
  a.equal(p.work, 15 * 60, "8 hard + 7 easy");
  a.equal(p.warm, 495, "5:00 plus three 15s pickups with their easy periods");
  a.equal(p.cool, 0);

  const L = x.ivPartsLabel("map", o);
  a.equal(L.total, 23);
  a.equal(L.text, "8 min warm-up + 15 min of intervals");

  // The other formats add up the same way.
  for (const [f, rounds, work] of [["anaerobic", 6, 6 * 30 + 5 * 120], ["threshold", 4, 4 * 240 + 3 * 180], ["long", 5, 5 * 180 + 4 * 90]]) {
    const q = x.ivParts(x.ivSegments(f, { ...o, rounds }));
    a.equal(q.rounds, rounds);
    a.equal(q.work, work, `${f}: ${rounds} hard and ${rounds - 1} easy`);
  }

  // A cool-down is counted separately, and LISS is just its minutes.
  a.equal(x.ivParts(x.ivSegments("map", { ...o, cool: true })).cool, 300);
  a.equal(x.ivPartsLabel("liss", o).text, "35 min steady");

  // And the card explains the arithmetic rather than asserting a number.
  let d = null;
  for (const w of x.weeks()) { for (let i = 0; i < 7; i++) { const c = x.addDays(w.monday, i); const dp = x.dayPlan(c); if (dp.t === "hic" && dp.fmt === "map") { d = c; break } } if (d) break }
  if (d) {
    x.sel = d;
    const card = x.hicCard(x.dayPlan(d), "");
    a.match(card, /min warm-up \+ \d+ min of intervals/);
    a.match(card, /there is no easy period after the last one/);
  }
});

test("a plan change says what it moved", () => {
  const x = app({ now: "2026-10-19" });
  // Set both: with testEvery 2 the retest wins every second cycle and no deload remains.
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.deloadEvery = 2; x.plan.testEvery = 3; x.bump();

  const before = x.milestones();
  a.ok(before.deload && before.test, "there is a deload and a retest ahead");

  // Inserting a week pushes everything after it back.
  const mon = x.mondayOf("2026-10-19");
  x.replan("Deload week added", (p) => { p.inserts[x.addDays(mon, 7)] = "deload" });
  const moved = x.milestoneDiff(before, x.milestones());
  a.match(moved, /retest \d+\/\d+ → \d+\/\d+/, "it names the retest move");
  a.ok(x.undoItem, "and it is undoable");
  a.match(x.undoItem.label, /^Deload week added · /, "the toast carries both");

  // Turning the rule off removes the scheduled deloads and says so. (An explicitly
  // inserted week is not a rule, so it survives -- hence a fresh plan here.)
  const y = app({ now: "2026-10-19" });
  y.plan.startMonday = "2026-09-07"; y.plan.bridge = false;
  y.plan.deloadEvery = 2; y.plan.testEvery = 3; y.bump();
  const b2 = y.milestones();
  y.replan("Deloads off", (p) => { p.deloadEvery = 0 });
  a.match(y.milestoneDiff(b2, y.milestones()), /no deload scheduled now/);

  // A change that moves nothing says nothing extra.
  const b3 = x.milestones();
  x.replan("Rounding changed", (p) => { p.round.squat = 5 });
  a.equal(x.milestoneDiff(b3, x.milestones()), "");
  a.equal(x.undoItem.label, "Rounding changed", "no empty separator on the toast");
});

test("the app notices when conditioning stops rotating", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  a.equal(x.hicRut("2026-11-30", 6), null, "nothing logged, nothing to say");

  // six hard sessions, all MAP on the bike
  const days = [];
  for (const w of x.weeks()) for (let i = 0; i < 7; i++) {
    const d = x.addDays(w.monday, i);
    if (d > "2026-11-30") continue;
    const dp = x.dayPlan(d);
    if (dp.t === "hic" && dp.fmt !== "liss") days.push(d);
  }
  const six = days.slice(-6);
  for (const d of six) x.seed({ [d]: { date: d, done: true, hic: { format: "map", mod: "echo", cal: 120 } } });
  x.bump();
  const rut = x.hicRut("2026-11-30", 6);
  a.ok(rut, "six of the same is a rut");
  a.equal(rut.f, "map");
  a.equal(rut.mod, "echo");

  // vary both the format and the tool and there is nothing to say
  x.seed({ [six[2]]: { date: six[2], done: true, hic: { format: "threshold", mod: "run", dist: 2000 } } }); x.bump();
  a.equal(x.hicRut("2026-11-30", 6), null, "one genuinely different session breaks it");

  // same format but different tools is still fine to flag on the tool
  for (const d of six) x.seed({ [d]: { date: d, done: true, hic: { format: "map", mod: "echo", cal: 120 } } });
  x.seed({ [six[1]]: { date: six[1], done: true, hic: { format: "anaerobic", mod: "echo", cal: 90 } } }); x.bump();
  const r2 = x.hicRut("2026-11-30", 6);
  a.ok(r2 && !r2.f && r2.mod === "echo", "all on the bike, formats mixed");
});

test("a benchmark session is picked, tracked and chased up", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  a.equal(x.benchmark(), null, "nothing to benchmark yet");

  const hard = [];
  for (const w of x.weeks()) for (let i = 0; i < 7; i++) {
    const d = x.addDays(w.monday, i);
    if (d > "2026-11-30") continue;
    const dp = x.dayPlan(d);
    if (dp.t === "hic" && dp.fmt !== "liss") hard.push(d);
  }
  // mostly bike MAP, with a couple of others
  hard.forEach((d, i) => x.seed({ [d]: { date: d, done: true, hic: i % 4 === 3 ? { format: "threshold", mod: "run", dist: 3000 } : { format: "map", mod: "echo", cal: 100 + i } } }));
  x.bump();

  const b = x.benchmark();
  a.deepEqual([b.mod, b.fmt], ["echo", "map"], "the pairing done most often");
  a.equal(b.auto, true);

  const st = x.benchmarkState("2026-11-30");
  a.ok(st.xs.length >= 3);
  a.equal(st.best, Math.max(...st.xs.map((v) => v.v)));
  a.equal(st.due, st.days >= st.every);
  a.match(x.vStatus(), /Benchmark · Echo bike MAP/);

  // An explicit choice wins over the guess.
  x.plan.benchmark = { mod: "ruck", fmt: "long" }; x.bump();
  a.deepEqual([x.benchmark().mod, x.benchmark().fmt], ["ruck", "long"]);
  a.equal(x.benchmarkState("2026-11-30").due, true, "never run, so it is due");
});

test("the pull-up road knows which rung you are on", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();

  // Nothing logged: it says how to start rather than guessing.
  a.match(x.pullupCard("2026-11-30"), /maps out the road/);
  a.equal(x.pullupState("2026-11-30").stage, 0);

  const rungs = [[0, "Hangs and negatives"], [1, "Band-assisted volume"], [4, "Band-assisted volume"],
                 [5, "Clean reps"], [9, "Clean reps"], [10, "Ready to load"], [15, "Weighted"], [22, "Weighted"]];
  for (const [reps, name] of rungs) {
    x.seed({ "2026-10-05": { date: "2026-10-05", pullups: reps } }); x.bump();
    a.equal(x.pullupState("2026-11-30").st.name, name, `${reps} reps is "${name}"`);
  }

  // It counts the gap to the next rung, from your best set.
  x.seed({ "2026-10-05": { date: "2026-10-05", pullups: 7 } }); x.bump();
  const p = x.pullupState("2026-11-30");
  a.equal(p.reps, 7);
  a.equal(p.next.at, 10);
  a.equal(p.togo, 3);
  const pc = x.pullupCard("2026-11-30");
  a.match(pc, /class="mb-v muted">3 more to /, "three reps short of the next rung");
  a.match(pc, /<span class="mb-t"> \/ \d+ reps<\/span>/, "with the rung's target as the caption");
  a.match(pc, /class="mb-bar"/, "and a bar, since a rung is a target");

  // A later, worse set does not demote you: the best stands.
  x.seed({ "2026-11-02": { date: "2026-11-02", pullups: 4 } }); x.bump();
  a.equal(x.pullupState("2026-11-30").reps, 7, "best set, not latest");

  // Added weight shows as a share of bodyweight.
  x.plan.maxes.wpu = 45;
  x.seed({ "2026-11-03": { date: "2026-11-03", checkin: { bw: 200 } } }); x.bump();
  const q = x.pullupState("2026-11-30");
  a.equal(q.wpu, 45);
  a.equal(q.pct, 23);
  a.match(x.pullupCard("2026-11-30"), /23% of bodyweight/);

  // Wednesday's accessory line tells you what the rung means today.
  const wk = x.weeks().find((w) => w.kind === "cycle");
  let wed = null;
  for (let i = 0; i < 7; i++) { const d = x.addDays(wk.monday, i); const dp = x.dayPlan(d); if (dp.t === "lift" && dp.acc === "wed") { wed = d; break } }
  if (wed) {
    x.sel = wed;
    const card = x.accCard(wk, x.dayPlan(wed));
    if (/Pull-up progression/.test(card)) {
      // the rung as it stood on that day, not today's
      const was = x.pullupState(wed).st.work.slice(0, 24);
      a.ok(card.includes(was), `the day's own prescription: ${was}`);
    }
  }
});

test("a day's note matches how many lifts that day actually has", () => {
  const seen = [];
  for (const on of [{ pull: true, ohp: true }, { pull: true, ohp: true, wpu: true }]) {
    const x = app({ now: "2026-10-01" });
    x.plan.startMonday = "2026-09-28"; x.plan.bridge = true; x.plan.l3 = { on }; x.bump();
    const br = x.weeks().find((w) => w.kind === "bridge");
    const sat = x.addDays(br.monday, 5);
    const dp = x.dayPlan(sat);
    a.equal(dp.short, "5RM+Spin");
    seen.push(dp.lifts.length);
    if (dp.lifts.length === 1) {
      a.ok(!/two lifts per day/.test(dp.note), "does not claim two lifts when there is one");
      a.ok(!/Test these/.test(dp.note), "and does not say 'these' about one lift");
      a.match(dp.note, new RegExp(x.liftName(dp.lifts[0], sat).toLowerCase()), "names the lift");
    } else {
      a.match(dp.note, /two lifts per day/);
    }
    a.match(dp.note, /ride easy for 30–40 min/, "the spin is still promised either way");
  }
  a.deepEqual(seen, [1, 2], "two Lift 3 variants leaves one for Saturday, three leaves two");
});

test("a session you added yourself counts as training, not as the program", () => {
  const x = app({ now: "2026-10-21" });
  const d = "2026-10-21";
  x.sel = d; x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();

  a.deepEqual(x.addonsOf(d), [], "nothing by default");
  const i = x.addonAdd(d, "cond");
  a.equal(i, 0);
  x.setLog(d, "addons.0.mod", "run");
  x.setLog(d, "addons.0.fmt", "liss");
  x.setLog(d, "addons.0.min", 40);
  x.setLog(d, "addons.0.val", 5);

  // It reaches everything that asks what training you did.
  const ses = x.hicSessions().filter((s) => s.extra);
  a.equal(ses.length, 1, "it is a conditioning session");
  a.equal(ses[0].mod, "run"); a.equal(ses[0].v, 5); a.equal(ses[0].min, 40);
  a.equal(x.hicMinutes(ses[0]).m, 40, "and its minutes are the ones you logged");

  // A lifting add-on is free-form: there is no max behind an exercise the app invented.
  const j = x.addonAdd(d, "lift");
  x.setLog(d, "addons." + j + ".what", "Incline bench");
  a.equal(x.addonSetAdd(d, j), true);
  x.setLog(d, "addons." + j + ".sets.0.w", 135);
  x.setLog(d, "addons." + j + ".sets.0.r", 10);
  a.equal(x.addonsOf(d).length, 2);
  a.equal(x.addonLabel(x.addonsOf(d)[j]), "Incline bench");
  a.deepEqual(x.hicSessions().filter((s) => s.extra).length, 1, "a lifting add-on is not conditioning");

  // Both show on the day, and neither is mistaken for the prescribed session.
  const h = x.addonCard(d);
  a.match(h, /Anything else today/);
  a.match(h, /Incline bench/);
  a.match(h, /do not change your maxes/, "and it says what it does not touch");

  // Removing one leaves the other alone.
  a.equal(x.addonDel(d, 0), true);
  a.equal(x.addonsOf(d).length, 1);
  a.equal(x.addonsOf(d)[0].what, "Incline bench");
});

test("a variant list is barbells only, and every entry has an honest ratio", () => {
  const x = app({ now: "2026-10-21" });
  x.plan.l3 = { on: { pull: true, ohp: true, wpu: true } }; x.bump();
  // The owner's rule: a lift variant is a barbell, straight or specialty. Dumbbell,
  // kettlebell and landmine work is accessory work. It gives the same answer as the
  // mechanical test -- a lockout to test, and a weight that does not depend on grip.
  // The weighted pull-up is the one cluster lift that is not a barbell, so it is the
  // one exception, and it is to the wording rather than to the reason.
  const banned = /dumbbell|kettlebell|landmine|goblet|machine|cable|romanian/i;
  for (const [k, list] of Object.entries(x.VARS)) {
    a.ok(x.VAR_OF[k], `${k} has a plain lift name for headings`);
    const ids = Object.keys(list);
    a.equal(ids[0], x.varRef(k), `${k}'s reference is first`);
    a.equal(list[ids[0]].r, 1, `${k}'s reference is 1.0 by definition`);
    for (const [id, v] of Object.entries(list)) {
      a.ok(v.r > 0.25 && v.r < 1.5, `${k}.${id} has a plausible ratio (${v.r})`);
      a.ok(v.name && v.short && v.note, `${k}.${id} is fully described`);
      a.doesNotMatch(v.name, banned, `${k}.${id} is a barbell`);
    }
  }
  // Every lift with variants is pickable in Setup, not just the two it started with.
  const h = x.vSetup();
  for (const k of Object.keys(x.VARS)) a.match(h, new RegExp(`data-pbind="liftVar\\.${k}"`), `${k} has a Setup picker`);
  // But only for the lifts this program runs: Lift 3 is a choice, so OHP and the
  // weighted pull-up are not always on.
  x.plan.l3 = { on: { pull: true } }; x.bump();
  const only = x.vSetup();
  a.doesNotMatch(only, /data-pbind="liftVar\.wpu"/, "no picker for a lift you do not run");
  a.match(only, /data-pbind="liftVar\.squat"/, "the ones you always run stay");
  // And the order is the order the week runs them.
  a.deepEqual(Object.keys(x.VARS), x.LK.filter((k) => x.VARS[k]), "VARS follows LK");
});

test("a pull-up variant is a share of bodyweight plus the belt, not of the belt", () => {
  const x = app({ now: "2026-10-21" });
  x.plan.l3 = { on: { wpu: true } };
  x.plan.unit = "lb"; x.plan.round = Object.assign({}, x.plan.round, { wpu: 1 });
  x.plan.maxes = Object.assign({}, x.plan.maxes, { wpu: 60 });
  x.bump();
  const d = "2026-10-21";
  x.seed({ [d]: { date: d, checkin: { bw: 180 } } });  // 180 + 60 = 240 in all
  a.equal(x.bwFor(d), 180, "the bodyweight is on file");

  // The block runs plain pull-ups; today is a chin-up.
  x.setLog(d, "var.wpu", "chin");
  const m = x.varMax("wpu", 1, d);
  // 105% of the 240 system load is 252, so the belt carries 72 -- not 63, which is
  // what scaling the stored 60 on its own would have given.
  a.equal(Math.round(m.v), 72, "scaled on what you actually lift");
  a.notEqual(Math.round(m.v), 63, "not on the added weight alone");

  // And the working weight follows from it: 80% of 252 is 201.6, less bodyweight.
  a.equal(x.loadFor("wpu", m.v, 80, d), Math.round((180 + m.v) * 0.8 - 180));

  // No bodyweight on file, no honest answer -- the same as loadFor and estMax.
  const y = app({ now: "2026-10-21" });
  y.plan.l3 = { on: { wpu: true } };
  y.plan.maxes = Object.assign({}, y.plan.maxes, { wpu: 60 }); y.bump();
  y.seed({ [d]: { date: d, var: { wpu: "chin" } } });
  a.equal(y.varMax("wpu", 1, d), null, "it says nothing rather than guessing");
});

test("a lift name asked for without a date is not handed an array index", () => {
  const x = app({ now: "2026-10-21" });
  // `.map(liftName)` passes (item, index, array), so the index arrived as the date and
  // reached weekOf() as a number. Latent until a Lift 3 option gained variants.
  a.equal(x.liftName("ohp", 1), x.liftName("ohp"), "an index is not a date");
  a.doesNotThrow(() => ["squat", "bench", "ohp", "dead"].map(x.liftName), "and mapping it bare is safe");
});

test("the Guide names everything the app can prescribe", () => {
  const x = app({ now: "2026-10-21" });
  // The Guide fell a long way behind between 3.1 and 3.41 without anything noticing:
  // lift variants, the pull-up rungs, half the conditioning activities, the whole
  // supplement list and every report the app writes were missing. Prose cannot be
  // checked, but a name can, and a feature nobody named is one nobody documented.
  const txt = x.vGuide().replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();
  const has = (n) => txt.includes(String(n).toLowerCase());
  const named = (o) => Object.values(o).map((v) => v && v.name).filter(Boolean);
  const sets = {
    "strength templates": named(x.STEMPL),
    "conditioning protocols": named(x.CPROTO),
    "HIC formats": named(x.HIC),
    "activities": named(x.MOD),
    "FOBBITs": named(x.FOBBIT),
    "plyo phases": x.PLYO.map((p) => p.name),
    "pull-up rungs": x.PULLUP.map((p) => p.name),
    "supplements": named(x.SUPP),
    "squat variants": Object.values(x.varsOf("squat")).map((v) => v.name),
    "deadlift variants": Object.values(x.varsOf("dead")).map((v) => v.name),
    // "Mine" is the write-your-own option and has no fixed content to document; the
    // Guide points at Setup for it instead of listing an empty cluster.
    "SE clusters": named(x.SE_CLUSTERS).filter((n) => n !== "Mine"),
  };
  for (const [what, names] of Object.entries(sets)) {
    const missing = names.filter((n) => !has(n));
    a.deepEqual(missing, [], `the Guide names every one of the ${what}`);
  }
});

test("the Guide explains the things that change what the app prescribes", () => {
  const x = app({ now: "2026-10-21" });
  const g = x.vGuide();
  // Each of these decides a weight, a session or a next max. A reference that leaves
  // them out sends you to the code to find out why a number moved.
  for (const [topic, needle] of [
    ["per-set effort", /how did it move\?<\/b> <b>Fast<\/b>/],
    ["the session RPE and grinders", /an RPE/],
    ["what sharp pain does to a max", /Sharp pain is the one answer that outranks/],
    ["climbing as flat-equivalent distance", /Climbing counts as distance/],
    ["benchmarks", /<b>Benchmarks\.<\/b>/],
    ["the travel week", /A travel week<\/b>/],
    ["archiving and starting over", /Starting over\.<\/b>/],
    ["the end-of-cycle review", /end-of-cycle review/],
    ["the weekly debrief", /weekly debrief/],
    ["the coach", /The coach<\/b>/],
    ["core and carries running last", /carries run last/],
    ["a block lift's max being the stored max", /uses the max you stored, unscaled/],
    ["weighted pull-up loading", /bodyweight plus the added weight/],
  ]) a.match(g, needle, `the Guide covers ${topic}`);

  // Each variant table is headed with the lift, not with a variant of it. liftName()
  // resolves whichever variant the block is running, so using it here headed the squat
  // table "High-bar back squat" above a list that included it -- and would have read
  // "Safety squat bar squat" for anyone running one.
  for (const k of Object.keys(x.VARS)) {
    const head = new RegExp(`<h4 class="sub-h">${x.VAR_OF[k]}</h4>`);
    a.match(g, head, `${k}'s table is headed with the lift`);
    // Run the block on something other than the reference and the heading must not
    // follow: that was the bug, not the heading merely matching a variant's name.
    const other = Object.keys(x.varsOf(k)).find((id) => id !== x.varRef(k));
    x.plan.liftVar = Object.assign({}, x.plan.liftVar, { [k]: other });
    x.bump();
    a.match(x.vGuide(), head, `${k}'s heading holds when the block runs the ${other}`);
  }
  // A column header names what is in the column, never the first thing in it.
  a.doesNotMatch(g, /<th>Level \d<\/th>/, "the supplement level is a heading, not a column name");
});

test("every warm-up and mobility movement has an entry, and the Guide lists them all", () => {
  const x = app({});
  // Nothing in the built-in checklists is left without an explanation.
  for (const w of x.WARMUP) a.ok(x.mlibEntry(w.n), `warm-up: ${w.n}`);
  for (const [kind, block] of Object.entries(x.MOB))
    for (const [n] of block.items) a.ok(x.mlibEntry(n), `${kind} mobility: ${n}`);

  // Every entry is complete, and every entry is reachable from the Guide.
  const guide = x.vGuide();
  for (const [id, e] of Object.entries(x.MLIB)) {
    for (const f of ["name", "setup", "exec", "cues", "errors"]) a.ok(e[f], `${id} is missing ${f}`);
    a.ok(guide.includes(`data-px="ml-${id}"`), `${id} is in the Guide`);
  }

  // A row with an entry gets a button that opens the panel; it is closed until asked for.
  x.openPx.clear();
  const shut = x.checkRow("warmup.8", false, "Couch stretch", "45–60 sec per side");
  a.match(shut, /data-act="mlib" data-k="m-warmup-8"/, "a real button, not a label");
  a.match(shut, /aria-expanded="false"/);
  a.ok(!/The pelvic tuck/.test(shut), "the explanation is not rendered yet");
  a.match(shut, /data-act="hold"/, "the hold timer survives");
  a.ok(!/<details/.test(shut), "no native disclosure to race the re-render");

  // Opening it is state, not DOM, so a re-render keeps it open.
  x.openPx.add("m-warmup-8");
  const open = x.checkRow("warmup.8", false, "Couch stretch", "45–60 sec per side");
  a.match(open, /The pelvic tuck is the whole exercise/);
  a.match(open, /aria-expanded="true"/);
  a.match(open, /class="libinfo on"/);

  // Ticking the box must not depend on the panel, and vice versa.
  const ticked = x.checkRow("warmup.8", true, "Couch stretch", "45–60 sec per side");
  a.match(ticked, /checked/);
  a.match(ticked, /The pelvic tuck/, "still open after a tick");

  // A movement the library does not know still renders as a plain row with no button.
  const custom = x.checkRow("mobility.0", true, "Jefferson curl", "3 × 5");
  a.match(custom, /^<div class="crow">/);
  a.ok(!/data-act="mlib"/.test(custom));
  a.match(custom, /checked/);
});

test("new component classes do not collide with the banner modifiers", () => {
  const x = app({});
  const css = fs.readFileSync(path.join(__dirname, "..", "public", "app.css"), "utf8");
  // .banner.info / .warn / .alert are modifiers: a bare rule for one of those names hits
  // every banner on the page. This is how the bridge-week banner became a 22px circle.
  for (const m of ["info", "warn", "alert", "light", "heavy", "mid"]) {
    const bare = new RegExp(`(^|[^.\\\\w-])\\\\.${m}\\\\s*[,{]`, "m");
    a.ok(!bare.test(css), `app.css has a bare .${m} rule, which every banner.${m} inherits`);
  }
  // and the movement button uses its own name
  x.openPx.clear();
  a.match(x.checkRow("warmup.8", false, "Couch stretch", "45 sec"), /class="libinfo"/);
});

test("a FOBBIT counts base time only, and its bursts are reps not seconds", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();

  const wk1 = x.addDays(x.weeks().find((w) => w.kind === "cycle").monday, 1);
  a.equal(x.easyCondWeek(wk1), false, "an ordinary conditioning week");
  const o = { ...x.ivOpts(wk1, "fobbit"), cool: false };
  a.equal(o.warm, false, "no separate warm-up: the base is the warm-up");
  a.equal(o.rounds, 10, "ten sets, so the base adds up to the standard 20 minutes");
  a.deepEqual(o.bouts.map((b) => [b.name, b.reps]), x.FOBBIT.kb.mv, "prescribed in reps, taken from the chosen FOBBIT");
  a.ok(o.bouts.every((b) => b.hold && b.secs == null), "and held, not timed");
  a.equal(o.burst, undefined, "there is no burst duration to pick");

  const segs = x.ivSegments("fobbit", o);
  const base = segs.filter((s) => s.k === "easy"), sets = segs.filter((s) => s.k === "work");
  a.equal(segs[0].l, "Base", "it opens on the base, unlike every other format");
  a.equal(base.length, 10);
  a.equal(sets.length, 10, "one set of reps per base, alternating two movements");
  const [kbA, kbB] = x.FOBBIT.kb.mv;
  a.deepEqual(sets.slice(0, 4).map((s) => s.l), [kbA[0], kbB[0], kbA[0], kbB[0]]);
  a.equal(sets[0].reps, kbA[1]);
  a.equal(sets[1].reps, kbB[1]);
  a.ok(sets.every((s) => s.hold), "every set holds the clock until you say it is done");

  // The base is the session. The sets sit on top and are not counted.
  a.equal(base.reduce((t, s) => t + s.s, 0) / 60, 20, "20 minutes of base");
  a.equal(x.ivParts(segs).work / 60, 20, "and that is what the session reports");
  a.equal(x.ivParts(segs).warm, 0);
  a.equal(x.ivPartsLabel("fobbit", o).total, 20);

  // Session length scales by base, and the easy week takes the book's lighter version.
  a.equal(x.ivSegments("fobbit", { ...o, rounds: 7 }).filter((s) => s.k === "easy").reduce((t, s) => t + s.s, 0) / 60, 14);
  a.equal(x.ivSegments("fobbit", { ...o, rounds: 15 }).filter((s) => s.k === "easy").reduce((t, s) => t + s.s, 0) / 60, 30);

  const hw = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  const eo = x.ivOpts(x.addDays(hw.monday, 1), "fobbit");
  a.equal(eo.mins, 15, "the easy week drops to the 15-minute version");
  a.equal(eo.rounds, 8, "which is eight two-minute blocks, and the card says so rather than rounding it away");
  a.deepEqual(eo.bouts, x.fobBouts("kb", true), "with the reps halved too");
  a.deepEqual(eo.bouts.map((b) => b.reps), [x.halveReps(kbA[1]), x.halveReps(kbB[1])], "and halving only touches the count");

  // Every other format still opens on work, is timed, and drops the trailing easy period.
  for (const f of ["map", "anaerobic", "threshold", "long"]) {
    const s2 = x.ivSegments(f, { ...x.ivOpts(wk1, f), warm: false, cool: false });
    a.equal(s2[0].k, "work", `${f} still starts hard`);
    a.ok(!s2.some((g) => g.hold), `${f} is timed throughout`);
  }

  // No distance or calorie number: the work is a movement, not a distance.
  a.equal(x.metricFor("echo", "fobbit"), null);
  a.ok(x.metricFor("echo", "map"), "other formats keep theirs");

  // Logged by minutes and sets, and it still counts as a session.
  const d = "2026-09-30";
  x.seed({ [d]: { date: d, done: true, hic: { format: "fobbit", mod: "run", what: "KB swings / snatches", min: 29, rounds: 10 } } });
  x.bump();
  a.equal(x.hicSessions(true).filter((h) => h.f === "fobbit").length, 1);
  a.equal(x.condWeeks(12).find((w) => w.mon === x.mondayOf(d)).min, 29);

  x.sel = wk1;
  x.seed({ [wk1]: { date: wk1, hic: { format: "fobbit", mod: "run" } } }); x.bump();
  const card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
  a.match(card, /Kettlebell swing × 20, then kettlebell snatch × 10 \/ arm/, "the card names the prescription");
  a.match(card, /A bout of reps is not on the clock/);
  a.match(card, /data-act="ivopt" data-k="mins" data-v="20"/, "session length is what you pick, in minutes");
  a.ok(!/data-k="burst"/.test(card), "the invented burst-seconds picker is gone");
  a.match(card, /Use 20 min/, "the base total, with the clock reading longer");
  a.match(card, /10 × 2 min of base/);
});
test("the FOBBIT card explains the format in general and the movements only once one is picked", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = x.addDays(x.weeks().find((w) => w.kind === "cycle").monday, 1);
  x.sel = d;

  // Every movement the catalog knows about. None of them may appear in the general blurb.
  const allMoves = Object.values(x.FOBBIT).flatMap((F) => (F.mv || []).map((m) => m[0].toLowerCase()));
  const words = [...new Set(allMoves.flatMap((m) => m.split(/[^a-z-]+/)))].filter((w) => w.length > 3 && w !== "with" && w !== "alternating" && w !== "sides");
  a.ok(words.length > 8, "a real vocabulary to check against");

  const blurbs = new Set(), lines = [];
  for (const id of Object.keys(x.FOBBIT)) {
    x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: id } } }); x.bump();
    const card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
    const blurb = (card.match(/Hold an easy aerobic base[^<]*/) || [""])[0];
    a.ok(blurb, id + " describes the format at all");
    a.match(blurb, /step off it every .* for a bout of work/, "it says how a FOBBIT is structured");
    for (const w of words) a.ok(!blurb.includes(w), `the general blurb must not name "${w}" (on ${id}): ${blurb}`);
    blurbs.add(blurb);
    lines.push([id, (card.match(/<b>([^<]*)<\/b>, between /) || ["", ""])[1], card]);
  }
  // Two things may differ between blurbs, and both are structural: the base interval,
  // and whether there is more than one movement to rotate through. Neither names one.
  const norm = (b) => b.replace(/every .*? for a bout/, "every X for a bout").replace(/ The movements rotate in order\./, "");
  a.equal(new Set([...blurbs].map(norm)).size, 1, "otherwise one description of the format, shared by every FOBBIT");
  a.ok([...blurbs].length > 2, "and the blurbs really do vary, so the check is not vacuous");

  // The named movements follow the selection, and "something else" names none.
  for (const [id, line] of lines) {
    if (!x.fobDef(id)) { a.equal(line, "", "a free-text FOBBIT prescribes nothing"); continue }
    const bouts = x.fobBouts(id, false);
    a.equal(line, x.fobLine(id), id + " prints its own rotation and nobody else's");
    for (const b of bouts) a.ok(line.toLowerCase().includes(b.name.toLowerCase()), `${id} names ${b.name}`);

    // And the timer runs the rotation it just advertised, in order and on a cycle.
    x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: id } } }); x.bump();
    const sets = x.ivSegments("fobbit", x.ivOpts(d, "fobbit")).filter((g) => g.k === "work");
    a.ok(sets.length >= bouts.length * 2, `${id} runs the rotation round at least twice`);
    for (let i = 0; i < bouts.length * 2; i++) {
      const b = bouts[i % bouts.length];
      a.equal(sets[i].l, b.name, `${id} bout ${i + 1} is the one the card named`);
      a.equal(sets[i].reps, b.reps, `${id} bout ${i + 1} carries its own dose`);
    }
  }
  // The bug this all exists to prevent: one FOBBIT's movements showing up under another.
  a.deepEqual(lines.filter(([, l]) => /swing/i.test(l)).map(([id]) => id).sort(), ["kb", "massfob"],
    "only the kettlebell ones mention swings");

  // A FOBBIT with no rotation still gives the timer something to show, and a slash in
  // what you typed is read as two movements, because that is how people write them.
  x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: "other", what: "Sled push / sit-ups" } } }); x.bump();
  const free = x.ivSegments("fobbit", x.ivOpts(d, "fobbit")).filter((g) => g.k === "work");
  a.deepEqual(free.slice(0, 4).map((g) => g.l), ["Sled push", "sit-ups", "Sled push", "sit-ups"]);
  a.equal(free.length, 10, "and still runs the full count");
  x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: "other" } } }); x.bump();
  a.equal(x.ivSegments("fobbit", x.ivOpts(d, "fobbit")).filter((g) => g.k === "work")[0].l, "Burst",
    "and with nothing typed it still has a shape");

  // The card knows how many bouts the session is, so the field says so rather than
  // leaving you to count. A blank here was the bug.
  for (const id of Object.keys(x.FOBBIT)) {
    x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: id } } }); x.bump();
    const card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
    const m = card.match(/Bouts done<input[^>]*placeholder="([^"]*)"/);
    a.ok(m, id + " has a bouts field");
    a.equal(m[1], String(x.ivOpts(d, "fobbit").rounds), id + " suggests the session's bout count");
    a.ok(+m[1] > 0, id + " suggests a real number");
  }

  // The bout count is the number you act on, so it goes where you cannot miss it: the
  // headline, a one-tap fill, and the field's placeholder. Three places, one source.
  for (const id of Object.keys(x.FOBBIT)) {
    x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: id } } }); x.bump();
    const card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
    const n = x.ivOpts(d, "fobbit").rounds;
    a.match(card, new RegExp(`font-size:18px;font-weight:700">${n} bouts · [^<]*of base between<`), id + ": the headline");
    a.match(card, new RegExp(`data-act="boutplan" data-v="${n}">Use ${n} bouts<`), id + ": the one-tap fill");
  }
  // Predator is a lead format too, and gets the same treatment.
  x.seed({ [d]: { date: d, hic: { format: "predator", mod: "run" } } }); x.bump();
  const pc = x.hicCard({ t: "hic", fmt: "predator" }, "");
  a.match(pc, new RegExp(`${x.ivOpts(d, "predator").rounds} bouts · `), "Predator's headline counts bouts");

  // A format that is not base-then-bout keeps its own description and grows no button.
  x.seed({ [d]: { date: d, hic: { format: "map", mod: "run" } } }); x.bump();
  const mc = x.hicCard({ t: "hic", fmt: "map" }, "");
  a.match(mc, new RegExp(`font-size:18px;font-weight:700">${x.HIC.map.sess.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`), "MAP keeps its format line");
  a.ok(!/boutplan/.test(mc), "and has no bouts to suggest");

  // Once you have logged bouts the offer goes away, as the minutes one does.
  x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: "kb", rounds: 8 } } }); x.bump();
  a.ok(!/boutplan/.test(x.hicCard({ t: "hic", fmt: "fobbit" }, "")), "nothing to offer once it is logged");

  // Provenance reads as a sentence. A bare "Ours." under the picker said nothing.
  for (const id of Object.keys(x.FOBBIT)) {
    x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: id } } }); x.bump();
    const card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
    a.ok(!/>(Ours|Tactical Barbell II|Mass Protocol|TB article[^<]*)\.</.test(card),
      id + ": the source must not be a bare label on its own line");
    if (!x.fobDef(id)) { a.ok(!/The shape is the book/.test(card), "nothing to attribute on the free-text one"); continue }
    if (x.FOBBIT[id].src === "ours") a.match(card, /The shape is the book’s; these movements are the app’s own\./, id);
    else a.match(card, new RegExp("From " + x.fobSrcLabel(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\."), id);
  }

  // On the easy week the card shows the halved rotation and says so.
  const hw = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  const ed = x.addDays(hw.monday, 1); x.sel = ed;
  x.seed({ [ed]: { date: ed, hic: { format: "fobbit", mod: "run", fob: "kb" } } }); x.bump();
  const easy = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
  a.match(easy, /<b>Kettlebell swing × 10, then kettlebell snatch × 5 \/ arm<\/b>/, "the halved rotation, not the full one");
  a.match(easy, /Reps are halved today/, "and the card says why the numbers look light");
  a.ok(!/Reps are halved today/.test(lines.find((l) => l[0] === "kb")[2]), "an ordinary week says nothing of the sort");
});
test("a FOBBIT's base interval, rotation length and dose all come from the one you picked", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = x.addDays(x.weeks().find((w) => w.kind === "cycle").monday, 1); x.sel = d;
  const segs = (id) => { x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: id } } }); x.bump();
    const o = x.ivOpts(d, "fobbit"); return { o, segs: x.ivSegments("fobbit", o) } };

  // TB2: two minutes of base, two movements, held reps, and the base is what counts.
  const kb = segs("kb");
  a.equal(kb.o.every, 120); a.equal(kb.o.count, "base");
  a.equal(kb.segs.filter((g) => g.k === "easy")[0].s, 120, "two-minute base blocks");

  // Mod #1: three to five minutes of base, ONE movement, and sized by total time.
  const ms = segs("maxstrength");
  a.equal(ms.o.every, 180, "the timer takes the low end of 3 to 5 minutes");
  a.equal(x.fobEveryLabel("maxstrength"), "3 min to 5 min", "and the prose keeps the range");
  a.equal(ms.o.count, "total", "the Mods measure the whole session, not just the base");
  a.equal(ms.segs.filter((g) => g.k === "easy")[0].s, 180, "and the timer really runs that base");
  a.equal(new Set(ms.segs.filter((g) => g.k === "work").map((g) => g.l)).size, 1, "a single lift, repeated");
  a.ok(ms.segs.filter((g) => g.k === "work").every((g) => g.hold), "a set of three is held, not timed");

  // Mod #3 runs the other way round: the drill is longer than the base, and timed.
  const cb = segs("combat");
  a.equal(cb.o.every, 60, "sixty to ninety seconds of base");
  a.equal(cb.segs.filter((g) => g.k === "easy")[0].s, 60, "and the timer really runs that base");
  const work = cb.segs.filter((g) => g.k === "work");
  a.equal(work[0].s, 120, "two to three minutes of drill");
  a.ok(work[0].s > cb.o.every, "the work is longer than the base, which no other FOBBIT does");
  a.ok(work.every((g) => !g.hold), "a striking round is on the clock");
  a.deepEqual(work.slice(0, 4).map((g) => g.l), ["Heavy bag", "Straight punches", "Shadow boxing", "Heavy bag"],
    "three drills, rotating in order");

  // Mod #2 ships twice: ten reps held, or sixty seconds on the clock.
  const se = segs("se"), am = segs("seamrap");
  a.equal(se.segs.filter((g) => g.k === "work").length % 3, 0, "three movements divide evenly");
  a.ok(se.segs.filter((g) => g.k === "work").every((g) => g.hold && g.reps === "10"));
  a.ok(am.segs.filter((g) => g.k === "work").every((g) => !g.hold && g.s === 60), "the AMRAP version is timed");

  // A held bout is not part of the session; a timed one is. That is the whole difference.
  a.equal(x.ivParts(se.segs).work, se.segs.filter((g) => g.k === "easy").reduce((t, g) => t + g.s, 0),
    "the reps version reports base only");
  a.ok(x.ivParts(am.segs).work > am.segs.filter((g) => g.k === "easy").reduce((t, g) => t + g.s, 0),
    "the AMRAP version counts the bouts too");
});

test("a FOBBIT is sized in minutes, and over thirty of them it stops being a HIC", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = x.addDays(x.weeks().find((w) => w.kind === "cycle").monday, 1); x.sel = d;

  // The rule, in the author's words: over 30 minutes it is an E, under it is a HIC.
  a.equal(x.fobIsE(20), false); a.equal(x.fobIsE(30), false, "thirty exactly is still a HIC");
  a.equal(x.fobIsE(31), true); a.equal(x.fobIsE(60), true);

  // Base-counted: the minutes are base, so rounds are minutes over the interval.
  a.equal(fobRounds(x, "kb", 20), 10); a.equal(fobRounds(x, "kb", 30), 15);
  // Total-counted: the bouts have to be paid for out of the same minutes, so fewer fit.
  a.ok(fobRounds(x, "maxstrength", 30) < Math.round(30 * 60 / 180), "the held sets cost time too");
  a.ok(fobRounds(x, "combat", 30) < Math.round(30 * 60 / 60), "and so do the drills");

  // Each FOBBIT offers its own lengths: Mass Protocol refuses to go past twenty.
  a.deepEqual(fobMinOpts(x, "massfob"), [15, 20], "fifteen to twenty minutes, no longer");
  a.ok(fobMinOpts(x, "maxstrength").every((m) => m >= 30), "and Mod #1 starts where the others stop");

  // Picking a length is picking minutes, and the card says what that makes the session.
  x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: "se" } } }); x.bump();
  a.equal(x.ivOpts(d, "fobbit").mins, 30, "its own default");
  a.equal(x.ivOpts(d, "fobbit").isE, false);
  let card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
  a.match(card, /counts as a HIC/);
  a.match(card, /data-act="ivopt" data-k="mins" data-v="60"/, "and the longer options are there");

  x.setLog(d, "hic.iv.mins", 60); x.bump();
  a.equal(x.ivOpts(d, "fobbit").isE, true);
  card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
  a.match(card, /counts as an E session rather than a HIC/, "and the card says the length changed what it is");

  // Scheduling follows it: a default FOBBIT that is an E is not a hard session, so the
  // rule against two hard conditioning days running does not apply to it.
  a.equal(x.sessHard({ fmt: "liss" }), false);
  a.equal(x.sessHard({ fmt: "map" }), true);
  a.equal(x.sessHard({ fmt: "fobbit" }), true, "the default FOBBIT is twenty minutes");
  x.plan.fobbit = "maxstrength"; x.bump();
  a.equal(x.sessHard({ fmt: "fobbit" }), false, "but Mod #1 is half an hour at least, so it is an E");
  x.plan.fobbit = "kb"; x.bump();

  // And counting what you actually did follows it too.
  a.equal(x.hicWasHard({ f: "fobbit", min: 20 }), true);
  a.equal(x.hicWasHard({ f: "fobbit", min: 45 }), false, "logged long, counted as an E");
  a.equal(x.hicWasHard({ f: "map", min: 45 }), true, "which is a FOBBIT rule, not a length rule");
  a.equal(x.hicWasHard({ f: "liss", min: 20 }), false);

  // A length stored before FOBBITs had their own interval was a count of two-minute
  // rounds, so it has to keep meaning that or old sessions silently change length.
  x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: "kb", iv: { rounds: 15 } } } }); x.bump();
  a.equal(x.ivOpts(d, "fobbit").mins, 30, "fifteen old rounds is thirty minutes");
  a.equal(x.ivOpts(d, "fobbit").rounds, 15, "and it still runs fifteen of them");
});

test("a FOBBIT dosed as a percentage turns into a weight when there is a max on file", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = x.addDays(x.weeks().find((w) => w.kind === "cycle").monday, 1); x.sel = d;
  x.seed({ [d]: { date: d, hic: { format: "fobbit", mod: "run", fob: "maxstrength" } } }); x.bump();

  const b = x.fobBouts("maxstrength", false)[0];
  a.equal(b.reps, "3"); a.deepEqual(b.pct, [70, 75]); a.equal(b.lift, "ohp");
  a.equal(x.doseLabel(b), "3 at 70% to 75%", "the dose reads as a percentage, not a weight");
  a.deepEqual(x.fobBouts("maxstrength", true), x.fobBouts("maxstrength", false),
    "and the easy week does not halve it: three reps at 70% is already light, and the week shortens the session instead");

  // 135 lb press: 70% is 94.5 and 75% is 101.25, both rounded to the nearest 5.
  const card = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
  a.match(card, /at 70–75% of 135: <b>95 to 100 lb<\/b>/, "worked out for you");

  // Without a max it still prescribes the session, it just cannot do the arithmetic.
  x.plan.maxes.ohp = ""; x.bump();
  const bare = x.hicCard({ t: "hic", fmt: "fobbit" }, "");
  a.match(bare, /70–75% of your 1RM/);
  a.match(bare, /Put a 1RM in Setup/);
  a.ok(!/<b>\d+ to \d+ lb<\/b>/.test(bare), "and invents no weight");

  // Nothing else in the catalog is dosed this way, so nothing else grows a load line.
  for (const id of Object.keys(x.FOBBIT)) {
    if (id === "maxstrength") continue;
    a.equal(x.fobLoadLine(x.fobBouts(id, false)), "", id + " has no percentage to resolve");
  }
});

test("halving a FOBBIT's reps touches the count and leaves the units alone", () => {
  const x = app({ now: "2026-10-01" });
  a.equal(x.halveReps("20"), "10");
  a.equal(x.halveReps("10 / arm"), "5 / arm", "the unit survives");
  a.equal(x.halveReps("5"), "3", "odd counts round up");
  a.equal(x.halveReps("1"), "1", "and never reach zero");
  a.equal(x.halveReps("30 m"), "15 m");
  a.equal(x.halveReps("Sled push"), "Sled push", "free text is left alone");
  a.equal(x.halveReps("20 with the 24 kg bell"), "10 with the 24 kg bell", "the load in the unit is not a rep count");
  a.equal(x.halveReps("Max reps in 60 s"), "Max reps in 60 s", "a number that is not the leading count is left alone");
  // Every rep-dosed movement in the catalog halves; timed bouts and percentage sets do
  // not, because an AMRAP is self-limiting and three reps at 70% is already light.
  let halved = 0, left = 0;
  for (const id of Object.keys(x.FOBBIT)) {
    if (!x.fobDef(id)) continue;
    const full = x.fobBouts(id, false), easy = x.fobBouts(id, true);
    a.equal(easy.length, full.length, id + " keeps its rotation");
    for (let i = 0; i < full.length; i++) {
      a.equal(easy[i].name, full[i].name, id + " renames nothing");
      if (full[i].secs != null || full[i].pct) { a.deepEqual(easy[i], full[i], id + " leaves a timed or loaded bout alone"); left++ }
      else { a.equal(easy[i].reps, x.halveReps(full[i].reps), id + " halves its reps"); halved++ }
    }
  }
  a.ok(halved > 10, "plenty of rep doses to halve");
  a.ok(left > 3, "and some that must not be");
});
test("conditioning eases on the weeks the lifting is heaviest", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();

  // TB2 puts the easy conditioning week on the wave's 90-95% weeks on purpose.
  const seen = [];
  for (const w of x.weeks().filter((w) => w.kind === "cycle").slice(0, 6)) {
    const d = x.addDays(w.monday, 1), p = +x.wkRx(w).p;
    const easy = x.easyCondWeek(d);
    a.equal(easy, x.tier(p) === "heavy", `week ${w.w} at ${p}%`);
    seen.push([w.w, p, easy, x.ivOpts(d, "fobbit").rounds, x.ivOpts(d, "liss").lissMin]);
  }
  a.deepEqual(seen.filter((r) => r[2]).map((r) => r[0]), [3, 6], "weeks 3 and 6, the 90% and 95% weeks");

  // An easy week means fewer rounds and a shorter steady session.
  const [, , , hardRounds, hardLiss] = seen.find((r) => r[2]);
  const [, , , normRounds, normLiss] = seen.find((r) => !r[2]);
  a.ok(hardRounds < normRounds, `${hardRounds} rounds vs ${normRounds}`);
  a.ok(hardLiss < normLiss, `${hardLiss} min vs ${normLiss}`);

  // And the day says why, so it does not read as a week you let slip.
  const hw = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  let d = null;
  for (let i = 0; i < 7; i++) { const c = x.addDays(hw.monday, i); if (x.dayPlan(c).t === "hic") { d = c; break } }
  a.ok(d, "a heavy week has a conditioning day");
  x.sel = d;
  const card = x.hicCard(x.dayPlan(d), "");
  a.match(card, /Easy conditioning week/);
  a.match(card, /deliberate, not a missed week/);

  // A deload week is not a cycle week, so the rule does not fire there.
  const dl = x.weeks().find((w) => w.kind === "deload");
  if (dl) a.equal(x.easyCondWeek(x.addDays(dl.monday, 1)), false, "deloads are already easy");
});
test("a format with no comparable number cannot be a benchmark", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();

  // Setup only offers formats that produce a number you can compare.
  const setup = x.vSetup();
  const opts = (setup.match(/data-pbind="benchmark\.fmt">([\s\S]*?)<\/select>/) || [])[1] || "";
  a.ok(opts, "the benchmark format picker exists");
  for (const [k, f] of Object.entries(x.HIC)) {
    const listed = opts.includes(`value="${k}"`);
    if (k === "liss" || f.noMetric || f.noCompare) a.ok(!listed, `${k} is not offerable as a benchmark`);
    else a.ok(listed, `${k} is`);
  }

  // A stale pin is ignored rather than left nagging: before, a pinned FOBBIT benchmark
  // showed "never run, due" however many you had done, because it has no result to find.
  const d = "2026-09-30";
  x.seed({ [d]: { date: d, done: true, hic: { format: "fobbit", mod: "run", what: "swings", min: 20, rounds: 6 } } });
  x.plan.benchmark = { mod: "run", fmt: "fobbit" }; x.bump();
  const b = x.benchmark();
  a.ok(!b || b.fmt !== "fobbit", "the pin does not stick");

  // But the session itself still counts everywhere a session should.
  a.equal(x.hicSessions(true).filter((h) => h.f === "fobbit").length, 1);
  a.equal(x.condWeeks(12).find((w) => w.mon === x.mondayOf(d)).min, 20);
  a.ok(x.hicRut(d, 1), "and it counts toward the rotation check");
});

test("the shipped defaults are the book's cadence", () => {
  const x = app();
  // TB1: six-week blocks, retest after two of them, and no deload week anywhere in it.
  a.equal(x.DEF.testEvery, 2, "twelve weeks between retests");
  a.equal(x.DEF.deloadEvery, 0, "no scheduled deload");

  // A fresh plan therefore runs cycles straight into a retest.
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const ws = x.weeks().slice(0, 26);
  a.equal(ws.filter((w) => w.kind === "deload").length, 0, "no deloads turn up on their own");
  const tests = ws.filter((w) => w.kind === "test");
  a.ok(tests.length >= 2, "retests do");
  a.deepEqual(tests.slice(0, 2).map((w) => w.after), [2, 4], "after every second cycle");

  // Twelve weeks of training between them, which is what the book calls optimal.
  const gap = (x.D(tests[1].monday) - x.D(tests[0].monday)) / 864e5 / 7;
  a.equal(gap, 13, "12 training weeks plus the retest week itself");

  // The deload is still there for anyone who wants it, and it is reachable in one tap.
  x.plan.deloadEvery = 2; x.plan.testEvery = 0; x.bump();
  a.ok(x.weeks().slice(0, 20).some((w) => w.kind === "deload"), "still available");

  // And one tap puts it back to the book, with the usual undo.
  x.replan("Set to the book's cadence", (p) => { p.testEvery = 2; p.deloadEvery = 0 });
  a.equal(x.plan.testEvery, 2);
  a.equal(x.plan.deloadEvery, 0);
  a.ok(x.undoItem, "undoable like any plan change");
  a.match(x.vSetup(), /By the book/, "and Setup says so rather than offering the button");
});

test("a wave week can carry an optional set ceiling, which is Operator I/A's volume choice", () => {
  const x = app({ now: "2026-10-05" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const w1 = x.weeks().filter((w) => w.kind === "cycle" && w.w === 1)[0];
  const mon = w1.monday, dp = x.dayPlan(mon);
  a.equal(dp.t, "lift", "week 1 day 1 is a lifting day");

  // Out of the box nothing changes: the wave prescribes three sets and that is all you get.
  a.equal(x.rx(w1, "squat", mon).sMax, x.rx(w1, "squat", mon).s, "no ceiling by default");
  let card = x.liftCard(w1, "squat", dp);
  a.match(card, /<span class="rx">3 × 5 @ 70%/, "a plain count, not a range");
  a.equal((card.match(/data-act="set"/g) || []).length, 3, "three buttons");
  a.ok(!/setb[^"]*\bopt\b/.test(card), "none of them optional");

  // Deadlift has always been a range, and now it says so through rx() like everything else.
  const fri = x.addDays(mon, 4), fdp = x.dayPlan(fri);
  a.ok(fdp.lifts.includes("dead"), "day 3 is the deadlift day");
  const rd = x.rx(w1, "dead", fri);
  a.deepEqual([rd.s, rd.sMax], [1, 3], "one set required, up to three");
  const dcard = x.liftCard(w1, "dead", fdp);
  a.match(dcard, /<span class="rx">1–3 ×/, "shown as a range");
  a.equal((dcard.match(/class="setb opt"/g) || []).length, 2, "sets two and three are optional");

  // Now ask for I/A on week 1: three prescribed, up to ten, the lifter's call on the day.
  x.plan.waves.operator[0].sMax = 10; x.bump();
  const r = x.rx(w1, "squat", mon);
  a.deepEqual([r.s, r.sMax], [3, 10]);
  card = x.liftCard(w1, "squat", dp);
  a.match(card, /<span class="rx">3–10 × 5 @ 70%/);
  a.equal((card.match(/data-act="set"/g) || []).length, 10, "ten buttons");
  a.equal((card.match(/class="setb opt"/g) || []).length, 7, "seven of them dashed");
  a.match(card, /3 sets is the prescription/, "and the card says which are optional");
  a.match(card, /two-minute rest still applies/, "the Golden Rule survives the extra volume");

  // Session mode offers the same ten, and skipping the optional ones is not a gap.
  const work = x.lsSteps(mon).filter((s) => s.type === "work" && s.k === "squat");
  a.equal(work.length, 10, "ten work steps");
  a.deepEqual(work.map((s) => !!s.opt), [false, false, false, true, true, true, true, true, true, true]);

  // A ceiling at or below the prescription is meaningless, so it is ignored.
  x.plan.waves.operator[0].sMax = 2; x.bump();
  a.equal(x.rx(w1, "squat", mon).sMax, 3, "never fewer than the wave asks for");
  x.plan.waves.operator[0].sMax = null; x.bump();
  a.equal(x.rx(w1, "squat", mon).sMax, 3, "and clearing it goes back to a plain three");

  // Setup exposes it per week, blank by default.
  const setup = x.vSetup();
  a.match(setup, /data-pbind="waves\.operator\.0\.sMax"/, "an input on the wave table");
  a.match(setup, /Operator I\/A/, "named, so the field is not a mystery");
});

test("a set can be added on the day itself, without going near Setup", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const w1 = x.weeks().filter((w) => w.kind === "cycle" && w.w === 1)[0];
  const mon = w1.monday, dp = x.dayPlan(mon);
  a.equal(mon, "2026-09-07", "today is the day we are rendering");

  // Nothing configured: three sets, and a + tile offering a fourth.
  a.equal(x.rx(w1, "squat", mon).sMax, 3);
  let card = x.liftCard(w1, "squat", dp);
  a.equal((card.match(/data-act="set"/g) || []).length, 3);
  a.match(card, /data-act="addset" data-lift="squat"/, "the + tile is there");
  a.ok(!/data-act="rmset"/.test(card), "nothing to remove yet");

  // Add one. It lands in the day's log, not the plan.
  a.equal(x.addSet("squat", 1, mon), true);
  a.equal(((x.logs[mon].lifts || {}).squat || {}).extra, 1, "stored on the day");
  a.equal(x.plan.waves.operator[0].sMax, undefined, "the program itself is untouched");
  a.deepEqual([x.rx(w1, "squat", mon).s, x.rx(w1, "squat", mon).sMax], [3, 4]);
  card = x.liftCard(w1, "squat", dp);
  a.equal((card.match(/data-act="set"/g) || []).length, 4, "a fourth button");
  a.equal((card.match(/class="setb opt"/g) || []).length, 1, "and it is optional");
  a.match(card, /data-act="rmset"/, "which can be taken back");

  // The next session is unaffected: this was a decision about today.
  a.equal(x.rx(w1, "squat", x.addDays(mon, 2)).sMax, 3, "Wednesday is back to three");

  // The full-screen stepper offers the same fourth set rather than ending at three.
  a.equal(x.lsSteps(mon).filter((s) => s.type === "work" && s.k === "squat").length, 4);

  // A ticked set cannot be pulled out from under its own tick.
  x.seed({ [mon]: { date: mon, lifts: { squat: { extra: 1, sets: [true, true, true, true] } } } }); x.bump();
  a.equal(x.addSet("squat", -1, mon), false, "set four is logged, so it stays");
  a.ok(!/data-act="rmset"/.test(x.liftCard(w1, "squat", dp)), "and the button is not offered");
  x.seed({ [mon]: { date: mon, lifts: { squat: { extra: 1, sets: [true, true, true, false] } } } }); x.bump();
  a.equal(x.addSet("squat", -1, mon), true, "untick it and it can go");
  a.equal(x.rx(w1, "squat", mon).sMax, 3);

  // The + stops at the book\u2019s ten.
  for (let i = 0; i < 20; i++) x.addSet("squat", 1, mon);
  a.equal(x.rx(w1, "squat", mon).sMax, 10, "ten sets per lift is the ceiling");
  a.ok(!/data-act="addset"/.test(x.liftCard(w1, "squat", dp)), "and the + tile goes away");

  // Deadlift keeps its own range and grows from there.
  const fri = x.addDays(mon, 4);
  a.deepEqual([x.rx(w1, "dead", fri).s, x.rx(w1, "dead", fri).sMax], [1, 3]);
  x.addSet("dead", 1, fri);
  a.deepEqual([x.rx(w1, "dead", fri).s, x.rx(w1, "dead", fri).sMax], [1, 4], "a fourth deadlift set");
});

test("the generic timer counts both ways and survives pausing", () => {
  const x = loadApp();
  a.deepEqual([30, 90, 600, 3600, 3725].map(x.gtFmt), ["0:30", "1:30", "10:00", "1:00:00", "1:02:05"]);

  const realNow = Date.now;
  let t = realNow();
  Date.now = () => t;                                  // a clock the test can move
  try {
    x.gtStart("down", 120);
    a.equal(x.gtSecs(), 120);
    t += 45000;
    a.equal(x.gtSecs(), 75);

    x.gtPause();
    t += 20000;                                        // 20 s spent paused
    a.equal(x.gtSecs(), 75);                           // frozen, not draining
    x.gtPause();
    a.equal(x.gtSecs(), 75);                           // resumed with nothing lost
    t += 15000;
    a.equal(x.gtSecs(), 60);

    x.gtAdd(30);
    a.equal(x.gtSecs(), 90);
    x.gtAdd(-30);
    a.equal(x.gtSecs(), 60);

    x.gtStart("up");                                   // the stopwatch counts the other way
    a.equal(x.gtSecs(), 0);
    t += 65000;
    a.equal(x.gtSecs(), 65);
    x.gtPause(); t += 30000;
    a.equal(x.gtSecs(), 65);                           // and pauses the same way
    x.gtPause(); t += 5000;
    a.equal(x.gtSecs(), 70);

    x.gtStop();
    a.equal(x.gt, null);
  } finally { Date.now = realNow }
});

test("the screen is held for a whole session, not just while a rest counts", () => {
  const x = loadApp();
  a.equal(x.wantScreen(), false);                      // nothing going on

  x.rest = { k:"squat", end: Date.now() + 60000, dur:60, done:false };
  a.equal(x.wantScreen(), true);
  x.rest.done = true;
  a.equal(x.wantScreen(), false);                      // a finished rest alone doesn't

  x.ls = { date:"2026-10-19", i:0 };                   // but the session it belongs to does
  a.equal(x.wantScreen(), true);
  x.ls = null;
  x.guide = { date:"2026-10-19" };
  a.equal(x.wantScreen(), true);
  x.guide = null;

  x.gt = { mode:"down", end: Date.now() + 60000, dur:60, paused:null, done:false };
  a.equal(x.wantScreen(), true);
  x.gt.paused = Date.now();                            // a paused timer lets it sleep
  a.equal(x.wantScreen(), false);
  x.gt = null;

  x.iv = { done:false };
  a.equal(x.wantScreen(), true);
  x.iv = null;
  x.rest = null;
  a.equal(x.wantScreen(), false);
});

test("trail running and hiking log elevation gain", () => {
  const x = loadApp();
  a.ok(x.MOD.trail, "trail run is an activity");
  a.equal(x.MOD.trail.elev, true);
  a.equal(x.MOD.hike.elev, true);
  a.equal(x.MOD.ruck.elev, true);
  a.ok(!x.MOD.run.elev, "road running doesn't ask for it");
  a.ok(!x.MOD.echo.elev);

  a.equal(x.elevUnit(), "ft");                         // follows the weight unit
  x.plan.unit = "kg"; x.bump();
  a.equal(x.elevUnit(), "m");
  x.plan.unit = "lb"; x.bump();

  x.seed({ "2026-10-17": { date:"2026-10-17", hic:{ mod:"trail", format:"liss", min:70, dist:5, elev:1800 } } });
  const s = x.hicSessions(true).find((e) => e.d === "2026-10-17");
  a.equal(s.mod, "trail");
  a.equal(s.elev, 1800);                               // carried through for history and CSV
  a.deepEqual(x.metricFor("trail", "liss"), ["dist", "mi"]);
  a.deepEqual(x.metricFor("trail", "map"), ["dist", "yd"], "imperial by default in tests");
});

test("climbing counts as distance, and ranks sessions by the flat equivalent", () => {
  const x = loadApp();
  a.equal(x.elevPerDist(), 1000);                      // 1,000 ft of gain = 1 mile
  a.equal(x.flatEquiv({ v:5, u:"mi", elev:2000 }), 7);
  a.equal(x.flatEquiv({ v:5, u:"mi", elev:0 }), null); // flat stays flat
  a.equal(x.flatEquiv({ v:400, u:"m", elev:300 }), null, "metres of repeats aren't miles");
  a.equal(x.hicValue({ v:6, u:"mi" }), 6);
  a.equal(x.hicValue({ v:5, u:"mi", elev:2000 }), 7);

  x.plan.unit = "kg"; x.bump();
  a.equal(x.elevPerDist(), 190);
  x.plan.elevPer = { kg: 200 }; x.bump();
  a.equal(x.elevPerDist(), 200);
  x.plan.unit = "lb"; x.bump();

  // the longer flat day wins on raw distance; the climbing day wins once the hills count
  x.seed({
    "2026-10-10": { date:"2026-10-10", hic:{ mod:"trail", format:"liss", dist:6, elev:200 } },
    "2026-10-17": { date:"2026-10-17", hic:{ mod:"trail", format:"liss", dist:5, elev:3000 } },
  });
  const runs = x.hicSessions(true).filter((e) => e.mod === "trail");
  a.deepEqual(runs.map((e) => e.v), [6, 5]);
  a.deepEqual(runs.map(x.hicValue), [6.2, 8]);
  a.equal(x.lastHic("liss", "trail", "2026-10-20").best.d, "2026-10-17");
});

test("sharp pain holds a lift back; a niggle only gets reported", () => {
  const x = loadApp();
  const base = { n:6, grind:0, heavyGrind:0, lightGrind:0, missed:0, rpe:[7,7], sharp:0, niggle:0, where:{} };
  a.equal(x.recommend({ ...base }, 70)[0], "bigger");                      // clean cycle

  a.equal(x.recommend({ ...base, niggle:3 }, 70)[0], "bigger");            // a niggle doesn't move it
  a.ok(x.recommend({ ...base, niggle:3 }, 70)[1].includes("niggle"));      // but it is said out loud

  a.equal(x.recommend({ ...base, sharp:1, where:{ elbow:1 } }, 70)[0], "hold");
  a.ok(x.recommend({ ...base, sharp:1, where:{ elbow:1 } }, 70)[1].includes("elbow"));
  a.equal(x.recommend({ ...base, sharp:2 }, 70)[0], "reduce");
  a.equal(x.recommend({ ...base, n:1, sharp:1 }, 70)[0], "hold", "outranks too-few-sessions");
});

test("Base Building inserts eight weeks and hands back to the cycle after", () => {
  const x = loadApp();
  Object.assign(x.plan.maxes, { squat:300, bench:200, pull:180, ohp:135, dead:400 });
  const mon = "2026-11-16";
  x.plan.inserts[mon] = "bb"; x.bump();

  const L = x.weeks(), i = L.findIndex((w) => w.monday === mon);
  a.equal(L[i - 1].kind, "cycle");
  a.deepEqual(L.slice(i, i + 8).map((w) => w.kind + w.w), ["bb1","bb2","bb3","bb4","bb5","bb6","bb7","bb8"]);
  a.equal(L[i + 8].kind, "cycle");
  a.equal(L[i + 8].cycle, L[i - 1].cycle + 1, "the next cycle, not a repeat");

  // weeks 1-5 have no barbell work; 6-8 bring back two strength days
  const week = (w) => [0,1,2,3,4,5,6].map((d) => x.dayPlan(x.addDays(x.addDays(mon, (w-1)*7), d)).t);
  a.deepEqual(week(1), ["se","hic","hic","se","off","hic","off"]);
  a.deepEqual(week(6), ["lift","hic","off","lift","hic","hic","off"]);
  a.equal(week(1).filter((t) => t === "lift").length, 0);

  const d1 = x.dayPlan(mon);
  a.equal(d1.circuits, 3); a.equal(d1.reps, 20);
  a.equal(x.dayPlan(x.addDays(mon, 3)).circuits, 2);
  a.equal(x.dayPlan(x.addDays(mon, 1)).eMin, 30);                 // E 30M
  a.equal(x.dayPlan(x.addDays(mon, 21 + 1)).eMin, 60);            // week 4 is E 60M

  // the lifting weeks walk up the wave
  a.deepEqual(L.slice(i + 5, i + 8).map((w) => w.rx.p), [70, 80, 90]);

  // strength-first swaps the two
  x.plan.bbVer = { [mon]: "strength" }; x.bump();
  a.deepEqual(week(1), ["lift","hic","hic","lift","off","hic","off"]);
  a.equal(x.dayPlan(x.addDays(mon, 35)).t, "se", "week 6 day 1 is SE now");
  a.equal(x.dayPlan(x.addDays(mon, 35)).reps, 30);
});

test("SE circuits take a cluster, per day or by default", () => {
  const x = loadApp();
  a.equal(x.seCluster("2026-11-16"), "bw");                        // the default
  a.equal(x.seList("bw").length, 6);
  a.ok(x.seList("bar").includes("Front squat"));
  a.deepEqual(x.seList("mine"), []);                               // nothing set yet

  x.plan.se = { cluster:"kb", custom:["Thrusters","Burpees"], rest:45 }; x.bump();
  a.equal(x.seCluster("2026-11-16"), "kb");
  a.equal(x.seRestSecs(), 45);
  a.deepEqual(x.seList("mine"), ["Thrusters","Burpees"]);

  x.seed({ "2026-11-16": { date:"2026-11-16", se:{ cluster:"bar" } } });
  a.equal(x.seCluster("2026-11-16"), "bar", "the day overrides the default");
});

test("an SE day's exercise list can be changed just for that day", () => {
  const x = loadApp();
  const d = "2026-11-16";
  x.plan.inserts[d] = "bb"; x.plan.se = { cluster:"bar", custom:[], rest:60 }; x.bump();

  a.deepEqual(x.seDayList(d), x.seList("bar"));
  a.equal(x.seEdited(d), false);

  // the bar is taken: swap row 2 for a kettlebell movement
  const ex = x.seDayList(d).slice();
  ex[2] = "Swings";
  x.seed({ [d]: { date:d, se:{ cluster:"bar", ex, done:[[true],[true],[true]] } } });
  a.equal(x.seDayList(d)[2], "Swings");
  a.equal(x.seEdited(d), true);
  a.deepEqual(x.seList("bar"), x.seList("bar"), "the cluster itself is untouched");
  a.equal(x.plan.se.cluster, "bar");

  // another day in the same block is unaffected
  a.deepEqual(x.seDayList(x.addDays(d, 3)), x.seList("bar"));

  // the swap list offers movements from every cluster, minus what's already in today's
  const vocab = x.seVocab();
  a.ok(vocab.includes("Swings") && vocab.includes("Push-ups") && vocab.includes("Front squat"));
  a.equal(new Set(vocab).size, vocab.length, "no duplicates");
});

test("stored data carries a schema version, and old shapes are migrated once", () => {
  const x = app({ now: "2026-10-19" });

  // A log written the old way: numeric-keyed objects where arrays belong.
  const d = "2026-10-19";
  x.logs[d] = { date: d, warmup: { 0: true, 1: false }, lifts: { squat: { sets: { 0: true, 1: true }, warmup: { 0: { w: 95, r: 5 } } } } };
  x.programs.old = { id: "old", logs: { "2026-01-05": { date: "2026-01-05", mobility: { 0: true } } } };
  x.plan.schema = 0;
  x.outbox = {}; x.bump();

  a.equal(x.migrate(), true, "there was something to do");
  a.equal(x.plan.schema, x.SCHEMA, "and the plan is stamped with the current version");

  const L = x.logs[d];
  a.ok(Array.isArray(L.warmup), "top-level warm-up flags");
  a.deepEqual(L.warmup, [true, false], "in order, values intact");
  a.ok(Array.isArray(L.lifts.squat.sets), "set ticks");
  a.ok(Array.isArray(L.lifts.squat.warmup), "per-lift warm-up rows");
  a.deepEqual(L.lifts.squat.warmup, [{ w: 95, r: 5 }], "with the row untouched");
  a.ok(Array.isArray(x.programs.old.logs["2026-01-05"].mobility), "archived programs too");

  // Only what changed is sent, and the plan always is (it carries the new stamp).
  a.ok("plan/main" in x.outbox, "the plan is saved");
  a.ok("logs/" + d in x.outbox, "the log it rewrote is saved");

  // Running again is a no-op: no second pass, nothing re-sent.
  x.outbox = {};
  a.equal(x.migrate(), false, "nothing left to do");
  a.deepEqual(Object.keys(x.outbox), [], "and nothing is written");
  a.equal(x.schemaAhead, false);
});

test("a log already in the right shape is not rewritten by a migration", () => {
  const x = app({ now: "2026-10-19" });
  const d = "2026-10-19";
  x.logs[d] = { date: d, lifts: { squat: { sets: [true, true, true] } } };
  x.plan.schema = 0; x.outbox = {}; x.bump();
  x.migrate();
  a.ok(!("logs/" + d in x.outbox), "untouched documents stay untouched");
  a.deepEqual(x.logs[d].lifts.squat.sets, [true, true, true], "and keep their value");
});

test("data from a newer app makes this one read-only instead of overwriting it", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.schema = x.SCHEMA + 1; x.bump();

  a.equal(x.migrate(), false, "there is no forward migration to run");
  a.equal(x.schemaAhead, true, "it knows it is behind");

  // Everything that writes now refuses.
  a.equal(x.readOnly(), true);
  x.outbox = {};
  x.setLog("2026-10-19", "lifts.squat.sets", [true]);
  x.setPlan("bodyweight", 999);
  a.deepEqual(Object.keys(x.outbox), [], "nothing was queued");
  a.notEqual(x.plan.bodyweight, 999, "and the plan in memory is unchanged");

  // And it says why, rather than looking broken.
  const b = x.archiveBanner();
  a.match(b, /out of date/i);
  a.match(b, /data-act="reload"/, "with a way out");
});

test("every migration is numbered in order and matches SCHEMA", () => {
  const x = app({});
  const tos = x.MIGRATIONS.map((m) => m.to);
  a.deepEqual(tos, tos.slice().sort((p, q) => p - q), "in ascending order");
  a.equal(new Set(tos).size, tos.length, "no number used twice");
  a.equal(tos[tos.length - 1], x.SCHEMA, "the last one brings data to SCHEMA");
  a.equal(tos[0], 1, "and they start at 1, since 0 means unversioned");
  for (const m of x.MIGRATIONS) a.ok(m.note && typeof m.run === "function", `migration ${m.to} is complete`);
  a.equal(x.DEF.schema, 0, "a brand new plan starts unversioned and migrates like any other");
});

test("the calendar feed is valid iCalendar that a phone will accept", () => {
  const x = app({ now: "2026-09-14" });   // week 1 inside the feed window
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const t = x.icsFeed();
  const lines = t.split("\r\n");

  a.ok(t.startsWith("BEGIN:VCALENDAR\r\n"), "opens as a calendar");
  a.ok(t.endsWith("END:VCALENDAR\r\n"), "and closes as one");
  a.match(t, /\r\nVERSION:2\.0\r\n/, "RFC 5545 version");
  a.match(t, /\r\nPRODID:/, "and identifies itself");
  a.ok(!/[^\r]\n/.test(t), "every break is CRLF, which strict parsers require");
  a.ok(lines.every((l) => Buffer.byteLength(l, "utf8") <= 75), "no line over 75 octets");

  const open = (t.match(/BEGIN:VEVENT/g) || []).length, close = (t.match(/END:VEVENT/g) || []).length;
  a.equal(open, close, "every event is closed");
  a.ok(open > 50, `a useful horizon, got ${open} events`);
  const uids = t.match(/^UID:.*$/gm);
  a.equal(new Set(uids).size, uids.length, "UIDs are unique, so a refresh updates rather than duplicates");
  a.ok(uids.every((u) => /^UID:ob-\d{4}-\d{2}-\d{2}(-\d)?@/.test(u)), "and stable per session, not random");

  // All-day events, with the end on the following day as the spec requires.
  a.match(t, /DTSTART;VALUE=DATE:20260907\r\nDTEND;VALUE=DATE:20260908\r\n/);
  // Commas and semicolons in a title have to be escaped or the line splits.
  a.match(t, /SUMMARY:Op 1 · Squat\\, Bench\\, Pulldown/);
});

test("a doubled-up day is two calendar events, booked back to back", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-14", day = (i) => x.addDays(mon, i);
  const sl = [0, 1, 2, 3, 4, 5, 6].find((i) => x.dayPlans(day(i)).length === 1 && x.dayPlan(day(i)).t !== "lift");
  const lift = [0, 1, 2, 3, 4, 5, 6].find((i) => x.dayPlan(day(i)).t === "lift");
  a.ok(sl != null && lift != null, "the week has a lifting day and a conditioning day");
  a.equal(x.moveSession(mon, sl, day(lift)), true);
  a.equal(x.dayPlans(day(lift)).length, 2, "the lifting day now holds two sessions");

  const ymd = day(lift).replace(/-/g, "");
  let t = x.icsFeed();
  a.equal((t.match(new RegExp("DTSTART;VALUE=DATE:" + ymd, "g")) || []).length, 2, "two events on that date");
  a.match(t, new RegExp("UID:ob-" + day(lift) + "@"), "the first keeps the per-day UID");
  a.match(t, new RegExp("UID:ob-" + day(lift) + "-2@"), "the second gets its own");
  a.ok(!/SUMMARY:[^\r]* \+ /.test(t), "and no title runs two sessions together");

  x.plan.cal = { mode: "timed", time: "06:00" }; x.bump();
  t = x.icsFeed();
  const starts = [...t.matchAll(new RegExp("DTSTART:" + ymd + "T(\\d{4})00\r\nDTEND:" + ymd + "T(\\d{4})00", "g"))];
  a.equal(starts.length, 2);
  a.equal(starts[0][1], "0600", "lifting first, at the usual time");
  a.equal(starts[1][1], starts[0][2], "the second starts when the first ends");
});

test("the feed carries the weights, and leaves rest days out", () => {
  const x = app({ now: "2026-09-14" });   // week 1 inside the feed window
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  Object.assign(x.plan.maxes, { squat: 315, bench: 225, pull: 180, ohp: 135, dead: 405 });
  x.bump();

  const t = x.icsFeed();
  const got = new Set([...t.matchAll(/^DTSTART;VALUE=DATE:(\d{8})$/gm)].map((m) => m[1]));

  // Week 1 day 1 is a lifting day at 70%: the event says so, with the bar weight on it.
  const mon = "2026-09-07", r = x.rx(x.weeks().find((w) => w.monday === mon), "squat", mon);
  a.equal(r.p, 70);
  a.ok(got.has("20260907"), "the lifting day is in the feed");
  a.ok(t.includes("3 × 5 @ 70%"), "with the prescription");
  a.ok(t.includes(x.n(r.w) + " lb"), `and the working weight (${r.w})`);

  // Sunday is off, and nothing is emitted for it.
  const sun = x.addDays(mon, 6);
  a.equal(x.dayPlan(sun).t, "off", "Sunday is a rest day");
  a.ok(!got.has(sun.replace(/-/g, "")), "so it gets no calendar entry");

  // Every date in the feed is a day the programme actually asks for something.
  for (const d of got) {
    const iso = d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6);
    a.ok(!["off", "pre"].includes(x.dayPlan(iso).t), `${iso} is a training day`);
  }
});

test("the feed is only re-uploaded when it actually changes", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();

  const before = x.icsKey(x.icsFeed());
  a.equal(before, x.icsKey(x.icsFeed()), "generating twice gives the same calendar");
  a.notEqual(x.icsFeed().indexOf("DTSTAMP:"), -1, "even though DTSTAMP is in there");
  a.ok(!before.includes("DTSTAMP:2"), "the comparison key drops it");

  // A change to the plan does change it.
  x.plan.maxes.squat = 400; x.bump();
  a.notEqual(x.icsKey(x.icsFeed()), before, "a new max rewrites the weights");
});

test("the feed is all-day with no reminder until you ask for one", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const t = x.icsFeed();
  a.match(t, /DTSTART;VALUE=DATE:20260907\r\nDTEND;VALUE=DATE:20260908\r\nTRANSP:TRANSPARENT/);
  a.ok(!t.includes("BEGIN:VALARM"), "nothing nags you by default");
  a.ok(!/DTSTART:\d{8}T/.test(t), "and nothing is given a time");
});

test("a usual training time books the session for as long as it takes", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.cal = { mode: "timed", time: "06:00", weekend: "", alarm: null }; x.bump();
  const t = x.icsFeed();
  const ev = (d) => t.split("BEGIN:VEVENT").find((b) => b.includes("DTSTART:" + d)) || "";

  // No Z and no TZID: 06:00 stays 06:00 when you travel instead of shifting.
  a.ok(!/DTSTART:\d{8}T\d{6}Z/.test(t), "times float with the local clock");
  a.ok(!t.includes("TZID"), "so no VTIMEZONE block is needed");
  a.match(t, /TRANSP:OPAQUE/, "a timed session blocks the time out");

  // A lifting day gets 75 minutes.
  a.match(ev("20260907"), /DTSTART:20260907T060000\r\nDTEND:20260907T071500/);
  // Conditioning asks the interval timer, so the calendar and the session card agree.
  const mins = x.ivPartsLabel("map", x.ivOpts("2026-09-08", "map")).total;
  const end = 360 + mins;
  a.match(ev("20260908"), new RegExp("DTEND:20260908T" + String(Math.floor(end / 60)).padStart(2, "0") + String(end % 60).padStart(2, "0") + "00"));
});

test("weekends can run on their own clock, and a late start rolls past midnight", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.cal = { mode: "timed", time: "06:00", weekend: "09:30", alarm: null }; x.bump();
  let t = x.icsFeed();
  a.equal(x.dow("2026-09-12"), 5, "Saturday");
  a.match(t, /DTSTART:20260912T093000/, "Saturday uses the weekend time");
  a.match(t, /DTSTART:20260911T060000/, "Friday does not");

  // Blank weekend box means the same time every day.
  x.plan.cal.weekend = ""; x.bump();
  a.match(x.icsFeed(), /DTSTART:20260912T060000/, "same time at the weekend");

  // 23:30 + 75 min is 00:45 the next morning, and the end date has to say so.
  x.plan.cal.time = "23:30"; x.bump();
  a.match(x.icsFeed(), /DTSTART:20260907T233000\r\nDTEND:20260908T004500/);
});

test("the reminder is whatever you picked, and nonsense falls back to something sane", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.cal = { mode: "timed", time: "06:00", weekend: "", alarm: 30 }; x.bump();
  let t = x.icsFeed();
  const events = (t.match(/BEGIN:VEVENT/g) || []).length;
  a.equal((t.match(/BEGIN:VALARM/g) || []).length, events, "every session carries it");
  a.match(t, /ACTION:DISPLAY\r\nDESCRIPTION:.*\r\nTRIGGER:-PT30M/, "a display alarm, 30 min before");

  for (const [mins, trig] of [[0, "-PT0S"], [60, "-PT1H"], [120, "-PT2H"], [15, "-PT15M"]]) {
    x.plan.cal.alarm = mins; x.bump();
    a.match(x.icsFeed(), new RegExp("TRIGGER:" + trig.replace("-", "\\-")), `${mins} min`);
  }

  // All-day mode offers the evening before, which is 4 hours back from midnight.
  x.plan.cal = { mode: "allday", alarm: 240 }; x.bump();
  a.match(x.icsFeed(), /TRIGGER:-PT4H/);

  // A time the picker could never produce should not produce a broken calendar.
  x.plan.cal = { mode: "timed", time: "nonsense", weekend: "25:99", alarm: null }; x.bump();
  t = x.icsFeed();
  a.match(t, /DTSTART:20260907T060000/, "falls back to 06:00");
  a.ok(t.split("\r\n").every((l) => Buffer.byteLength(l, "utf8") <= 75), "and is still valid");
});

test("the records list is built once per change, not once per lookup", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.startMonday = "2026-08-03"; x.plan.bridge = false; x.bump();
  // Two entries: prsOn only reports a record that beat an earlier one, so a lone
  // result is a first, not a personal best.
  const was = "2026-09-21", d = "2026-09-28";
  x.seed({ [was]: { date: was, pullups: 10 }, [d]: { date: d, pullups: 12 } }); x.bump();

  // Building it walks every log several times over. One Today render asks for it eight
  // times -- weekRecap checks each of the week's seven days, then prCard asks again --
  // so without this it was most of the cost of the view.
  const first = x.prList();
  a.equal(x.prList(), first, "the same list comes back, not a rebuilt one");
  a.equal(first.find((r) => r.key === "pullups").value, 12);

  // A log write has to invalidate it, or a new best would not show until a reload.
  x.setLog(d, "pullups", 20);
  const after = x.prList();
  a.notEqual(after, first, "a log write rebuilds it");
  a.equal(after.find((r) => r.key === "pullups").value, 20, "with the new best in it");
  a.equal(x.prList(), after, "and then it is cached again");

  // So does a plan change: records are formatted and rounded off plan settings.
  x.plan.round.squat = 1; x.bump();
  a.notEqual(x.prList(), after, "a plan change rebuilds it too");

  // The thing that reads it still works.
  a.deepEqual(x.prsOn(d).map((r) => r.key), ["pullups"], "and the day's PR is still found");
  a.equal(x.prsOn(was).length, 0, "while the first result it beat is not itself a best");
});

test("a thrown view leaves a banner you can act on, not a blank screen", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  x.render();
  const main = x.dom.made.main;
  a.ok(main.innerHTML.length > 100, "a normal render fills the page");
  a.equal(x.crashList().length, 0, "and records nothing");

  // Break the view the way a real bug would: the rounding table is read for every
  // working weight, and there is no sensible fallback for it.
  const round = x.plan.round;
  Object.defineProperty(x.plan, "round", { get() { throw new Error("no round") }, configurable: true });
  x.bump();
  a.doesNotThrow(() => x.render(), "render swallows it rather than dying halfway");

  a.match(main.innerHTML, /Something went wrong/, "the page says so");
  a.match(main.innerHTML, /data-act="reload"/, "with a way out");
  a.match(main.innerHTML, /data-act="errcopy"/, "and a way to report it");
  a.ok(!/<script/i.test(main.innerHTML), "and nothing unescaped");

  const errs = x.crashList();
  a.equal(errs.length, 1, "the error is kept");
  a.equal(errs[0].where, "render");
  a.ok(errs[0].msg.length > 0, `a message: ${errs[0].msg}`);
  a.ok(errs[0].at.startsWith("20"), "stamped with when");

  // It recovers: fix the cause and the next render is normal again.
  Object.defineProperty(x.plan, "round", { value: round, writable: true, configurable: true });
  x.bump();
  x.render();
  a.ok(!/Something went wrong/.test(main.innerHTML), "back to normal once the cause is gone");
});

test("the last few errors are kept, shown in Setup, and can be copied or cleared", () => {
  const x = app({ now: "2026-10-07" });
  a.equal(x.crashCard(), "", "no card when nothing has gone wrong");

  for (let i = 0; i < x.CRASH_KEEP + 3; i++) x.crashLog(new Error("boom " + i), "test");
  const list = x.crashList();
  a.equal(list.length, x.CRASH_KEEP, "only the last few are kept");
  a.match(list[0].msg, /boom 7$/, "newest first");

  const card = x.crashCard();
  a.match(card, /Problems/);
  a.match(card, /boom 7/, "the newest is on it");
  a.match(card, /never sent anywhere/, "and it says where they go");
  a.match(card, /data-act="errclear"/);
  a.match(x.vSetup(), /Problems/, "it is in Setup");

  const report = x.crashReport();
  a.match(report, /boom 7/);
  a.match(report, /node/, "with the browser, so a report is actionable");

  x.crashClear();
  a.deepEqual(x.crashList(), []);
  a.equal(x.crashCard(), "", "and the card goes away");
});

test("a crash in one view does not take the rest of the app with it", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.waves.operator = [null]; x.bump();
  x.render();
  a.equal(x.crashList().length, 1);

  // The banner is self-sufficient: Copy details works without reaching any other
  // screen, which matters because a plan broken enough to kill Today could kill the
  // screen you would go to for help.
  a.match(x.dom.made.main.innerHTML, /data-act="errcopy"/);
  a.match(x.crashReport(), /wave|null|undefined|read/i, "and the report has something to go on");

  // Setup is the recovery screen, so it has to survive a plan this broken.
  a.doesNotThrow(() => x.vSetup(), "Setup still renders");
  a.match(x.vSetup(), /Problems/, "with the errors on it");
  a.doesNotThrow(() => x.vGuide(), "and an unrelated view is unaffected");
});

test("an implausible number gets a note, and a plausible one does not", () => {
  const x = app({ now: "2026-10-07" });

  // Nothing normal is ever flagged, including genuinely strong or light people.
  for (const [bind, v] of [["bodyweight", 196], ["bodyweight", 95], ["bodyweight", 310],
                           ["maxes.squat", 500], ["maxes.squat", 95], ["checkin.kcal", 3800],
                           ["meas.waist", 31], ["pullups", 25], ["checkin.sleepH", 7.5]]) {
    a.equal(x.oddNote(bind, v), "", `${bind}=${v} is ordinary`);
  }

  // The cases from the roadmap.
  a.match(x.oddNote("bodyweight", 2050), /outside the usual/, "a fat-fingered weigh-in");
  a.match(x.oddNote("maxes.squat", 4000), /outside the usual/, "a 4000 lb squat");
  a.match(x.oddNote("bodyweight", 2050), /60–400/, "and it says what it expected");
  a.match(x.oddNote("bodyweight", 2050), /Kept as typed/, "while making clear it is not a block");

  // Blank is not wrong, it is just blank.
  for (const v of [null, undefined, "", NaN]) a.equal(x.oddNote("bodyweight", v), "", `${v} says nothing`);

  // Fields with no sensible band say nothing rather than guessing.
  a.equal(x.oddNote("hic.cal", 99999), "");
  a.equal(x.oddNote("lifts.squat.warmup.0.w", 9999), "", "ramp rows are left alone");

  // It reaches the real inputs, both kinds.
  a.match(x.numIn("bodyweight", 2050, ""), /oddnote/);
  a.match(x.numIn("bodyweight", 196, ""), /^<input/);
  a.ok(!/oddnote/.test(x.numIn("bodyweight", 196, "")));
});

test("the bands move with the units, so kilograms are not all flagged", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.unit = "kg"; x.bump();
  a.equal(x.u(), "kg");

  a.equal(x.oddNote("bodyweight", 89), "", "89 kg is an ordinary bodyweight");
  a.equal(x.oddNote("maxes.squat", 200), "", "a 200 kg squat is strong, not impossible");
  a.match(x.oddNote("bodyweight", 930), /outside the usual/, "930 kg is not");
  a.match(x.oddNote("bodyweight", 930), /kg/, "and it says so in kilograms");

  // Measurements switch to centimetres with the same treatment.
  a.equal(x.oddNote("meas.waist", 84), "", "84 cm waist");
  a.match(x.oddNote("meas.waist", 400), /cm/);

  x.plan.unit = "lb"; x.bump();
  a.match(x.oddNote("bodyweight", 930), /lb/, "and back again");
});

test("a day changed on two devices at once is noticed, not silently dropped", () => {
  const x = app({ now: "2026-10-07" });
  const d = "2026-10-05";
  a.deepEqual(x.conflicts(), [], "nothing to say by default");

  // This device has an unsent change for that day.
  x.setLog(d, "lifts.squat.sets", [true, true, true]);
  a.equal(x.pending("logs/" + d), true, "it is queued");

  // The server comes back with a different version of the same day: the other device
  // got there first. Ours is kept — that is the rule — but it is now written down.
  x.applyState({ logs: { [d]: { date: d, lifts: { squat: { sets: [true] } } } } });
  a.deepEqual(x.lg(d).lifts.squat.sets, [true, true, true], "this device's version wins");
  const c = x.conflicts();
  a.equal(c.length, 1, "and the clash is recorded");
  a.equal(c[0].path, "logs/" + d);

  // Setup says so, in words.
  const card = x.syncCard();
  a.match(card, /Changes that crossed/);
  a.match(card, /version was kept/);
  a.match(card, /data-act="syncclear"/);
  a.match(x.vSetup(), /Changes that crossed/);

  x.clearConflicts();
  a.deepEqual(x.conflicts(), []);
  a.equal(x.syncCard(), "");
});

test("the same document arriving unchanged is not a clash", () => {
  const x = app({ now: "2026-10-07" });
  const d = "2026-10-05";
  x.setLog(d, "pullups", 12);
  const same = JSON.parse(JSON.stringify(x.lg(d)));

  x.applyState({ logs: { [d]: same } });
  a.deepEqual(x.conflicts(), [], "identical copies are not a disagreement");

  // Nor is a server change to a day this device is not holding.
  x.applyState({ logs: { [d]: same, "2026-10-06": { date: "2026-10-06", pullups: 9 } } });
  a.deepEqual(x.conflicts(), [], "a day we have nothing to say about just arrives");
  a.equal(x.lg("2026-10-06").pullups, 9, "and is taken");
});

test("repeat clashes on one day stay one entry, and the list is capped", () => {
  const x = app({ now: "2026-10-07" });
  const d = "2026-10-05";
  x.setLog(d, "pullups", 12);
  for (let i = 0; i < 3; i++) x.applyState({ logs: { [d]: { date: d, pullups: i } } });
  a.equal(x.conflicts().length, 1, "one day, one entry, however often it polls");

  for (let i = 0; i < x.CONFLICT_KEEP + 4; i++) x.noteConflict("logs/2026-01-" + String((i % 28) + 1).padStart(2, "0"));
  a.equal(x.conflicts().length, x.CONFLICT_KEEP, "and it does not grow forever");
});

test("accessories are slots filled by a choice, not a list of text", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";

  a.deepEqual(x.accSlots("mon"), ["pchain", "spress", "rdelt", "core", "biceps", "triceps"],
    "a day covers jobs, biggest first");
  a.deepEqual(x.accSlots("fri"), ["sleg", "pchain", "biceps", "triceps", "carry"], "carries last");
  for (const d of ["mon", "wed", "fri"]) {
    a.ok(x.accSlots(d).includes("biceps") && x.accSlots(d).includes("triceps"), `arms on ${d}`);
  }
  // Operator squats three times a week and deadlifts on one of them, so the hamstrings
  // get two days rather than the one they used to.
  a.equal(["mon", "wed", "fri"].filter((d) => x.accSlots(d).includes("pchain")).length, 2);
  a.equal(x.accName(x.accOn(mon, "biceps")), "Barbell curl", "with a sensible default in each");

  // Every slot has something that can fill it, and nothing is tagged to a slot that
  // does not exist.
  for (const s of Object.keys(x.ASLOT)) a.ok(x.accFor(s).length > 0, `${s} has exercises`);
  for (const [id, e] of Object.entries(x.ALIB)) a.ok(x.ASLOT[e.slot], `${id} points at a real slot`);
  for (const [s, id] of Object.entries(x.ACC_DEF)) a.equal(x.ALIB[id].slot, s, `${s}'s default fills it`);

  // The day's list is editable without touching anything logged.
  x.plan.accSlots = { mon: ["hpull", "core"] }; x.bump();
  a.deepEqual(x.accSlots("mon"), ["hpull", "core"]);
  a.ok(!x.accSlots("mon").includes("delts"), "and an edited day is exactly what you set");
  a.deepEqual(x.accSlots("wed"), ["hpull", "delts", "pullup", "biceps", "triceps"], "other days are untouched");
});

test("a swap on the day beats the block, and the block beats the default", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";
  a.equal(x.accName(x.accOn(mon, "biceps")), "Barbell curl");
  a.equal(x.accSwapped(mon, "biceps"), false);

  // This block runs EZ-bar curls on Monday.
  x.plan.accCycle = { 1: { mon: { biceps: "ezcurl" } } }; x.bump();
  a.equal(x.accName(x.accOn(mon, "biceps")), "EZ-bar curl", "the cycle's pick wins over the default");
  a.equal(x.accSwapped(mon, "biceps"), false, "which is not a swap");

  // The barbell is taken today.
  x.setLog(mon, "acc.ex.biceps", "dbcurl");
  a.equal(x.accName(x.accOn(mon, "biceps")), "Dumbbell curl", "today's choice wins over the block");
  a.equal(x.accSwapped(mon, "biceps"), true, "and is marked as a one-off");

  // Tomorrow is back to the block's choice.
  const nextMon = x.addDays(mon, 7);
  a.equal(x.accName(x.accOn(nextMon, "biceps")), "EZ-bar curl", "the swap was for that session only");

  // A later cycle can run something else again.
  x.plan.accPick = { mon: { biceps: "hammer" } }; x.bump();
  const c2 = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 2);
  a.ok(c2, "there is a second cycle");
  a.equal(x.accName(x.accOn(c2.monday, "biceps")), "Hammer curl", "later cycles start on their own pick");
});

test("accessory work is logged against the slot, with sets, weight and reps", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";

  a.equal(x.accDone(mon, "spress"), false);
  x.setLog(mon, "acc.sets.spress", [{ w: 95, r: 10 }, { w: 95, r: 9 }]);
  a.deepEqual(x.accSets(mon, "spress"), [{ w: 95, r: 10 }, { w: 95, r: 9 }]);
  a.equal(x.accDone(mon, "spress"), true, "logging a set is the record that you did it");

  // Or just a tick, for work you do not want to count.
  x.setLog(mon, "acc.done.core", true);
  a.equal(x.accDone(mon, "core"), true);
  a.equal(x.accDoneCount(mon, "mon"), 2);

  // Changing the day's slot list does not re-point anything already logged. This is
  // the whole reason for the change: ticks used to be stored by position.
  x.plan.accSlots = { mon: ["core", "biceps", "spress"] }; x.bump();
  a.equal(x.accDone(mon, "spress"), true, "still the horizontal pull");
  a.equal(x.accDone(mon, "biceps"), false, "and biceps did not inherit a tick");
  a.deepEqual(x.accSets(mon, "spress"), [{ w: 95, r: 10 }, { w: 95, r: 9 }], "with its sets intact");
});

test("ticking an accessory set starts the rest and fills in the next one", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";

  x.setLog(mon, "acc.sets.spress", [{ w: 95, r: 10 }, {}]);
  a.equal(x.accTick(mon, "spress", 0), true);
  a.deepEqual(x.accSets(mon, "spress"), [{ w: 95, r: 10, done: true }, { w: 95, r: 10 }],
    "the set you just did is already in the next one");
  a.ok(x.rest, "and the rest is running without being asked for");
  a.equal(x.rest.dur, 90, "for 90 seconds by default");

  // Carried numbers are a guess. Changing one before the tick is the point of them.
  x.setLog(mon, "acc.sets.spress.1.r", 8);
  a.equal(x.accTick(mon, "spress", 1), true);
  a.deepEqual(x.accSets(mon, "spress")[1], { w: 95, r: 8, done: true }, "the edit stands");

  // And it comes off again.
  a.equal(x.accTick(mon, "spress", 1), false);
  a.deepEqual(x.accSets(mon, "spress")[1], { w: 95, r: 8 }, "unticked, numbers kept");
});

test("a ticked set with nothing typed into it still counts, and copies what came before", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";

  x.setLog(mon, "acc.sets.core", [{ r: 30 }, {}]);
  x.accTick(mon, "core", 1);
  a.deepEqual(x.accSets(mon, "core")[1], { r: 30, done: true }, "a blank set takes the one before it");
  a.equal(x.accDone(mon, "core"), true);
});

test("a new accessory set starts as a copy of the one before it", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";
  x.setLog(mon, "acc.sets.biceps", [{ w: 35, r: 12 }]);
  x.ls = { date: mon, i: 0, warm: false };
  x.ls.i = x.lsSteps(mon).findIndex((s) => s.type === "acc" && s.slot === "biceps");

  x.lsAct("accadd", { dataset: { slot: "biceps" } });
  a.deepEqual(x.accSets(mon, "biceps"), [{ w: 35, r: 12 }, { w: 35, r: 12 }], "typed once, not twice");
  a.equal(x.accDone(mon, "biceps"), true, "and the copy is not a claim that you did it");
});

test("the accessory rest is per job, with the old single number standing behind it", () => {
  const x = app({ now: "2026-09-07" });
  a.equal(x.accRestSecs("spress"), 90, "90 seconds unless told otherwise");
  x.plan.accRest = 60; x.bump();
  a.equal(x.accRestSecs("spress"), 60, "the one number everything used to share still applies");
  x.plan.accRestBy = { spress: 180 }; x.bump();
  a.equal(x.accRestSecs("spress"), 180, "a job can have its own");
  a.equal(x.accRestSecs("core"), 60, "and only that job");
  x.plan.accRestBy = { spress: 5 }; x.bump();
  a.equal(x.accRestSecs("spress"), 60, "nonsense is ignored");
});

test("a superset rests once, after both halves of the set", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  const slots = x.accSlots("mon");
  x.plan.accSuper = { mon: [slots[0]] }; x.bump();
  const mon = "2026-09-07";
  a.deepEqual(x.accGroupOf(mon, slots[1]), [slots[0], slots[1]], "they run as a pair");

  x.rest = null;
  x.accTick(mon, slots[0], 0);
  a.equal(x.rest.dur, 20, "half a superset gets the short switch, not the rest");
  a.match(x.rest.lbl, /^Switch /, "and it says so");
  x.accTick(mon, slots[1], 0);
  a.equal(x.rest.dur, 90, "both halves done, now the pair's own rest");
});

test("the switch between the halves of a superset is yours to set, Off included", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  const slots = x.accSlots("mon");
  x.plan.accSuper = { mon: [slots[0]] }; x.bump();
  const mon = "2026-09-07";

  a.equal(x.accSwitchSecs(slots[0]), 20, "20 seconds unless told otherwise");

  // Offered once per pair, against the job that leads it, like the pair's own rest.
  x.setLog(mon, "acc.sets." + slots[0], [{ w: 35, r: 12 }]);
  x.setLog(mon, "acc.sets." + slots[1], [{ w: 20, r: 12 }]);
  a.match(x.accSlotRow(mon, slots[0]), /data-act="accswitchset"[^>]*data-v="30"/, "and set where the sets are");
  a.doesNotMatch(x.accSlotRow(mon, slots[1]), /restsel/, "once for the pair, not once per half");

  x.plan.accSwitchBy = { [slots[0]]: 30 }; x.bump();
  x.rest = null;
  x.accTick(mon, slots[0], 0);
  a.equal(x.rest.dur, 30);

  // Off means back to back with no clock at all, which is what some people mean by a
  // superset. The pair's own rest is untouched by it.
  x.accTick(mon, slots[0], 0);                 // untick
  x.plan.accSwitchBy = { [slots[0]]: 0 }; x.bump();
  x.rest = null;
  x.accTick(mon, slots[0], 0);
  a.equal(x.rest, null, "no switch at all");
  x.accTick(mon, slots[1], 0);
  a.equal(x.rest.dur, 90, "and the rest after the pair still runs");
});

test("a job on its own never gets a switch, or the offer of one", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";
  x.setLog(mon, "acc.sets.biceps", [{ w: 35, r: 12 }]);

  a.doesNotMatch(x.accSlotRow(mon, "biceps"), /accswitchset/, "nothing to switch to");
  x.rest = null;
  x.accTick(mon, "biceps", 0);
  a.equal(x.rest.dur, 90, "ticking it is the end of a set, so it is the full rest");
});

test("a rest only starts for the day you are actually training", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  x.rest = null;
  x.accTick("2026-09-07", "spress", 0);
  a.equal(x.rest, null, "filling in last Monday is not a set you just did");
  a.equal(x.accSets("2026-09-07", "spress")[0].done, true, "but it is still logged");
});

test("every accessory set has a tick, and the rest length sits with the sets", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";
  x.setLog(mon, "acc.sets.biceps", [{ w: 35, r: 12 }]);
  const h = x.accSlotRow(mon, "biceps");

  a.match(h, /data-act="accset"[^>]*data-i="0"/, "the set can be ticked");
  a.match(h, /data-act="accrestset"[^>]*data-v="120"/, "and the rest after it chosen");
  a.match(h, /Rest after a set/);

  // Nothing to rest between until there is a set.
  a.doesNotMatch(x.accSlotRow(mon, "core"), /accrestset/, "not before you have logged anything");
});

test("ticks stored by position are migrated to slots, and old programs still read", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  const mon = "2026-09-07";
  // The old shape: a boolean per position in that day's list. Which slot a position
  // means depends on the list as it stands now, which is the whole reason migration 2
  // pins them once rather than reading them by position forever.
  const slots = x.accSlots("mon");
  x.seed({ [mon]: { date: mon, acc: [true, false, true, false] } });
  x.plan.schema = 1; x.bump();

  a.equal(x.accDone(mon, slots[0]), true, "readable even before migrating");
  a.equal(x.accDone(mon, slots[1]), false);

  a.equal(x.migrate(), true);
  a.equal(x.plan.schema, x.SCHEMA);
  a.deepEqual(x.logs[mon].acc, { done: { [slots[0]]: true, [slots[2]]: true } },
    "pinned to what they meant");
  a.equal(x.accDone(mon, slots[0]), true);
  a.equal(x.accDone(mon, slots[2]), true);

  // And now the list can move without dragging them along.
  x.plan.accSlots = { mon: ["biceps", slots[0]] }; x.bump();
  a.equal(x.accDone(mon, slots[0]), true, "still attached to the job, not the position");
  a.equal(x.accDone(mon, "biceps"), false);
});

test("your own exercises join the catalogue everywhere the built-in ones are", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.accCustom = [{ id: "mine-spider", slot: "biceps", name: "Spider curl", gear: "EZ bar" }];
  x.bump();

  a.ok(x.accFor("biceps").includes("mine-spider"), "it is offered for its job");
  a.equal(x.accName("mine-spider"), "Spider curl");
  a.equal(x.accEx("mine-spider").mine, true, "and is marked as yours");

  x.plan.accPick = { mon: { biceps: "mine-spider" } }; x.bump();
  a.equal(x.accName(x.accOn("2026-09-07", "biceps")), "Spider curl", "and can fill the slot");

  // Rubbish in the list is ignored rather than breaking the picker.
  x.plan.accCustom = [{ id: "x", slot: "nosuchslot", name: "Nope" }, { name: "No id" }, null]; x.bump();
  a.deepEqual(x.accCustom(), [], "nothing malformed gets through");
  a.equal(x.accName(x.accOn("2026-09-07", "biceps")), "Barbell curl", "and a pick that vanished falls back");
});

test("the same job on two days can run different movements", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07", wed = "2026-09-09", fri = "2026-09-11";
  a.equal(x.dayPlan(mon).acc, "mon");
  a.equal(x.dayPlan(wed).acc, "wed");
  a.equal(x.dayPlan(fri).acc, "fri");

  // Arms are on all three Operator days, which is the whole reason the pick is keyed
  // by day: one curl three times a week is a choice, not a default.
  x.plan.accPick = { mon: { biceps: "bbcurl" }, wed: { biceps: "hammer" }, fri: { biceps: "inccurl" } };
  x.bump();
  a.equal(x.accName(x.accOn(mon, "biceps")), "Barbell curl");
  a.equal(x.accName(x.accOn(wed, "biceps")), "Hammer curl");
  a.equal(x.accName(x.accOn(fri, "biceps")), "Incline dumbbell curl");

  // A swap is still only for its own session, and only where it differs.
  x.setLog(wed, "acc.ex.biceps", "hammer");
  a.equal(x.accSwapped(wed, "biceps"), false, "picking what was already set is not a swap");
  x.setLog(wed, "acc.ex.biceps", "dbcurl");
  a.equal(x.accSwapped(wed, "biceps"), true);
  a.equal(x.accName(x.accOn(mon, "biceps")), "Barbell curl", "Monday is unaffected");
});

test("picks made before the per-day change are spread across the days that use them", () => {
  const x = app({ now: "2026-09-14" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  // The 1.53 shape: one exercise per job, with no notion of which day.
  x.plan.accPick = { biceps: "ezcurl", carry: "suitcase" };
  x.plan.accCycle = { 1: { triceps: "dip" } };
  x.plan.schema = 2; x.bump();

  a.equal(x.migrate(), true);
  a.equal(x.plan.schema, x.SCHEMA);

  // Biceps is on all three days, so the choice follows to all three.
  for (const d of ["mon", "wed", "fri"]) a.equal(x.plan.accPick[d].biceps, "ezcurl", `kept on ${d}`);
  // Carry is only on Friday, so it lands there and nowhere else.
  a.equal(x.plan.accPick.fri.carry, "suitcase");
  a.ok(!x.plan.accPick.mon.carry, "and not on a day that has no carry");
  a.equal(x.plan.accCycle[1].mon.triceps, "dip", "the cycle's picks move the same way");

  // Running it again leaves the already-converted shape alone.
  const before = JSON.stringify(x.plan.accPick);
  x.plan.schema = 2; x.bump();
  x.migrate();
  a.equal(JSON.stringify(x.plan.accPick), before, "it is not spread a second time");
});

// A month of identical days, so bodyweight and intake are established rather than
// guessed at. `bw` moves by `drift` pounds a week.
function fed(x, from, { bw = 185, drift = 0, kcal = 3000, macros = null, days = 28 } = {}) {
  const seed = {};
  for (let i = days - 1; i >= 0; i--) {
    const d = x.addDays(from, -i);
    const w = Math.round((bw - (drift / 7) * i) * 10) / 10;
    seed[d] = { checkin: { bw: w, kcal, ...(macros || {}) } };
  }
  x.seed(seed); x.bump();
  return seed;
}

test("the macro target for building is the book's formula, to its own worked example", () => {
  const x = app({ now: "2026-10-15" });
  fed(x, "2026-10-15", { bw: 185 });
  x.plan.goal = "gain"; x.plan.proteinPerLb = 0; x.bump();

  // TB III p.108: bodyweight x 1.3 protein, x 2 carb, half for fat. The book works it
  // through for a 185 lb trainee and gets 240 and 370.
  const t = x.macroTarget("2026-10-15");
  a.equal(t.p, 240); a.equal(t.c, 370); a.equal(t.f, 95);
  a.equal(t.src, "tb3", "and it is the book's, not ours");
  a.equal(t.kcal, 240 * 4 + 370 * 4 + 95 * 9, "calories follow from the grams");
  a.deepEqual([x.MACRO.gain.p, x.MACRO.gain.c, x.MACRO.gain.f], [1.3, 2, 0.5]);

  // A protein setting of your own wins over the book's multiplier; the rest does not move.
  x.plan.proteinPerLb = 1; x.bump();
  const own = x.macroTarget("2026-10-15");
  a.equal(own.p, 185, "your own figure");
  a.equal(own.c, 370, "and the book's for everything else");

  // With nothing logged it uses the Setup figure, which is what everything else that
  // needs a bodyweight already does. With neither, it says so rather than guessing.
  const y = app({ now: "2026-10-15" });
  y.plan.goal = "gain"; y.plan.proteinPerLb = 0; y.plan.bodyweight = 185; y.bump();
  a.equal(y.macroTarget("2026-10-15").p, 240, "the Setup weight will do until one is logged");
  y.plan.bodyweight = null; y.bump();
  a.equal(y.macroTarget("2026-10-15"), null);
  a.match(y.macroCard("2026-10-15"), /Log your bodyweight/);
});

test("losing and holding are the app's own numbers, and say so", () => {
  const x = app({ now: "2026-10-15" });
  fed(x, "2026-10-15", { bw: 185, kcal: 3000 });
  for (const goal of ["lose", "maintain"]) {
    x.plan.goal = goal; x.plan.proteinPerLb = 0; x.bump();
    const t = x.macroTarget("2026-10-15");
    a.ok(t, goal + " has a target once there is a burn to work from");
    a.equal(t.src, "ours", goal + " is not in any of the books");
    // Protein and a fat floor off bodyweight; carbohydrate takes what is left.
    a.equal(t.p, Math.round(185 * x.MACRO[goal].p / 5) * 5);
    a.equal(t.f, Math.round(185 * x.MACRO[goal].f / 5) * 5);
    a.ok(Math.abs(t.kcal - x.kcalTarget("2026-10-15")) <= 30, goal + " splits up the calorie target");
    x.setMacroWhy(true);
    a.match(x.macroCard("2026-10-15"), /so these are ours/, goal + " says whose they are on the card");
    a.match(x.macroCard("2026-10-15"), /<span class="chip ">Ours<\/span>/, goal + " is badged as ours, not as the book's");
    x.setMacroWhy(false);
  }
  // Losing eats less than holding, which is the whole point of the goal setting.
  x.plan.goal = "lose"; x.bump(); const lose = x.macroTarget("2026-10-15");
  x.plan.goal = "maintain"; x.bump(); const hold = x.macroTarget("2026-10-15");
  a.ok(lose.kcal < hold.kcal, "a deficit is a deficit");
});

test("grams belong to the day they were eaten, not the day they were typed", () => {
  const x = app({ now: "2026-10-15" });
  // The check-in asks the morning after, so the 15th's entry is the 14th's eating --
  // the same offset the calories have, and the same trap.
  x.seed({ "2026-10-15": { checkin: { bw: 185, proG: 200, carbG: 300, fatG: 80 } } }); x.bump();
  a.equal(x.macroOn("2026-10-14", "proG"), 200, "attributed to the day before");
  a.equal(x.macroOn("2026-10-15", "proG"), null, "and not to the day it was entered");

  fed(x, "2026-10-15", { bw: 185, macros: { proG: 210, carbG: 320, fatG: 85 } });
  const m = x.macroMean("2026-10-15", 14);
  a.equal(m.p, 210); a.equal(m.c, 320); a.equal(m.f, 85);
  a.equal(m.days, 13, "thirteen of the fortnight have a morning-after entry");
});

test("the 500-calorie step is offered on evidence and applied in the book's ratio", () => {
  const x = app({ now: "2026-10-15" });
  x.plan.goal = "gain"; x.plan.proteinPerLb = 0;

  // Gaining as intended: nothing to say.
  fed(x, "2026-10-15", { bw: 185, drift: 1 });
  a.equal(x.macroAdvice("2026-10-15"), null, "it is working, leave it alone");

  // Flat for a fortnight is the book's trigger.
  fed(x, "2026-10-15", { bw: 185, drift: 0 });
  const adv = x.macroAdvice("2026-10-15");
  a.equal(adv.dir, 1);
  a.match(adv.text, /another 500 calories a day in the same ratio/);
  // Treatment B: the advice is its own card, and the action a full-width button in it.
  a.match(x.macroAdviceCard("2026-10-15"), /class="btn primary wide" data-act="macrobump" data-v="1"/, "with a button to take it");
  a.ok(!/data-act="macrobump"/.test(x.macroCard("2026-10-15")), "and not inside the numbers card");

  // Applied, it moves every macro in proportion and lands near 500 more.
  const before = x.macroTarget("2026-10-15");
  x.mutatePlan((p) => { p.macroBump = 1 }); x.bump();
  const after = x.macroTarget("2026-10-15");
  // Not exactly 500: grams round to the nearest five, which is the right unit for a
  // food target and costs up to about fifty calories either way on a figure this size.
  a.ok(Math.abs(after.kcal - before.kcal - 500) <= 60, `about five hundred more, got ${after.kcal - before.kcal}`);
  // Every macro moves by the same proportion, which is what "in the same ratio" means.
  // Fat has the most slack because it is the smallest number, so rounding to five
  // grams is a larger share of it.
  const ratio = (k) => after[k] / before[k];
  for (const k of ["p", "c", "f"]) a.ok(ratio(k) > 1, k + " went up");
  a.ok(Math.abs(ratio("p") - ratio("c")) < 0.03, "protein and carbs move together");
  a.ok(Math.abs(ratio("c") - ratio("f")) < 0.06, "and fat with them, within gram rounding");
  a.match(x.macroCard("2026-10-15"), /incl\. \+500/, "and the total says it includes the step");

  // Holding is never nagged, and losing gets our wording rather than the book's.
  x.mutatePlan((p) => { p.macroBump = 0 });
  x.plan.goal = "maintain"; x.bump();
  a.equal(x.macroAdvice("2026-10-15"), null, "holding steady is the goal being met");
  x.plan.goal = "lose"; x.bump();
  a.match(x.macroAdvice("2026-10-15").text, /ours, not the book’s/);

  // One week of readings is noise, not a stall.
  const y = app({ now: "2026-10-15" });
  y.plan.goal = "gain";
  fed(y, "2026-10-15", { bw: 185, drift: 0, days: 5 });
  a.equal(y.macroAdvice("2026-10-15"), null, "not enough history to call it");
});

test("the macro boxes are in the check-in, carrying the target", () => {
  const x = app({ now: "2026-10-15" });
  fed(x, "2026-10-15", { bw: 185 });
  x.plan.goal = "gain"; x.plan.proteinPerLb = 0; x.sel = "2026-10-15"; x.bump();
  const html = x.vToday();
  for (const f of ["proG", "carbG", "fatG"]) a.match(html, new RegExp(`data-bind="checkin\\.${f}"`), f + " has a box");
  // The target is the placeholder, so the box tells you what it is for.
  a.match(html, /data-bind="checkin\.proG"[^>]*placeholder="240"/);
  a.match(html, /data-bind="checkin\.carbG"[^>]*placeholder="370"/);
  a.match(html, /data-bind="checkin\.fatG"[^>]*placeholder="95"/);
});

test("the coach calls the API the way the API is actually shaped", async () => {
  const x = app({ now: "2026-10-15" });
  // The one bug a server-side test cannot see: the client calling its own helper
  // wrongly. api() is api(method, path, body) and the body is an object it stringifies
  // -- getting that wrong produced a POST to /apiundefined with the method "coach".
  // Only the coach's own calls: the app syncs in the background and those land here too.
  const all = [], seen = [];
  global.fetch = (url, init) => {
    const c = { url, method: init.method, body: init.body ? JSON.parse(init.body) : null };
    all.push(c); if (String(url).startsWith("/api/coach")) seen.push(c);
    // A POST answers like the real endpoint, thread and all, or the client's handling
    // of the thread is never actually exercised.
    const body = init.method === "POST"
      ? { id: "t1", thread: "server-thread", answer: "Yes.", suggestions: [], cites: [], used: 1, cap: 300 }
      : { turns: [], thread: null, used: 0, cap: 300, configured: true };
    return Promise.resolve({ ok: true, status: 200, type: "basic", json: async () => body });
  };
  try {
    x.view = "coach"; x.loaded = true; x.render();            // triggers the history load
    await new Promise((r) => setImmediate(r));
    a.equal(seen.length, 1, "the history is fetched once, and from the coach route");
    a.ok(!all.some((c) => String(c.url).includes("undefined")), "no request to a route built from a bad argument");
    a.equal(seen[0].url, "/api/coach", "at the route the Worker serves");
    a.equal(seen[0].method, "GET");

    x.coach.q = "how much protein";
    a.equal(x.coachAsk(), true, "the ask goes out");

    // Checked before the reply lands: the question appears straight away with nothing
    // under it, so a slow answer reads as thinking rather than as nothing happening.
    a.equal(x.coach.q, "", "the box is cleared");
    const pend = x.coach.turns[x.coach.turns.length - 1];
    a.equal(pend.question, "how much protein");
    a.equal(pend.pending, true);
    a.match(x.dom.made.main.innerHTML, /Thinking/);

    await new Promise((r) => setImmediate(r));
    a.ok(!x.coach.turns.some((t) => t.pending), "and the placeholder is replaced by the answer");
    const post = seen[1];
    a.equal(post.body.today, "2026-10-15", "the phone's own date goes with the question");
    a.equal(post.url, "/api/coach");
    a.equal(post.method, "POST");
    // 3.88: the week ahead goes with it, so the coach starts from the day's recommendation.
    a.ok(post.body.ahead && Array.isArray(post.body.ahead.days), "the week ahead, as an object");
    const bare = (b) => Object.fromEntries(Object.entries(b).filter(([k0]) => k0 !== "ahead"));
    a.deepEqual(bare(post.body), { q: "how much protein", today: "2026-10-15" }, "a real object, stringified once");
    a.ok(!("web" in post.body), "the client no longer decides about searching");

    // One continuous conversation (3.90): a follow-up is just the next question, and
    // there is no New topic to press.
    x.coach.busy = false; x.coach.q = "why?";
    a.equal(x.coachAsk(), true);
    await new Promise((r) => setImmediate(r));
    a.deepEqual(bare(seen[2].body), { q: "why?", today: "2026-10-15" });
    await new Promise((r) => setImmediate(r));
    a.doesNotMatch(x.vCoach(), /data-act="coachnew"|New topic/);

    // Nothing to ask is not a request.
    const before = seen.length;
    x.coach.q = "   ";
    a.equal(x.coachAsk(), false);
    a.equal(seen.length, before, "and nothing was sent");
  } finally { global.fetch = () => new Promise(() => {}) }
});

test("the Admin tab is in the markup but hidden until the server says you are one", () => {
  const x = app({ now: "2026-10-07" });
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const nav = html.slice(html.indexOf('<nav id="nav"'), html.indexOf("</nav>"));

  a.match(nav, /data-view="admin"[^>]*hidden/, "it ships hidden, not absent");
  a.ok(!/data-act=/.test(nav), "the header navigates by view, never by action");
  const tabs = [...nav.matchAll(/data-view="([a-z]+)"/g)].map((m) => m[1]);
  // The Guide went to the account menu in 3.1 to get the tab bar under a thumb's
  // width, and came back by request: it is the reference for the programs and the
  // lifts, and a menu is not where anybody looks for that. The row scrolls instead.
  // Coach moved to the account menu in 3.70 so the row fits a phone without scrolling.
  // Choose joined in 3.107 by request ("It needs to be its own tab"), between Plan and
  // History, the user's call from the prototype.
  a.deepEqual(tabs, ["today", "status", "plan", "choose", "history", "setup", "guide", "admin"], "admin is last");
  const acct = html.slice(html.indexOf('id="acct-m"'), html.indexOf('<nav id="nav"'));
  a.match(acct, /data-view="guide"/, "and the menu route is kept, since it has been there a week");
  a.match(acct, /data-view="coach"/, "Coach is reached from the menu");

  // Every tab the nav offers has a view behind it.
  x.view = "admin"; x.amAdmin = true; x.loaded = true;
  a.doesNotThrow(() => x.render());
  a.match(x.dom.made.main.innerHTML, /People/, "the admin view renders for an admin");
  a.equal(x.dom.made["nav-admin"].hidden, false, "and the tab is revealed");

  // Not an admin: the tab goes back to hidden on the next render, it does not linger.
  x.amAdmin = false; x.view = "today"; x.render();
  a.equal(x.dom.made["nav-admin"].hidden, true, "and hidden again for anyone else");
});

test("a non-admin who lands on the admin view is put somewhere useful", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();

  // Stored from a previous session, or a different account on the same phone.
  x.view = "admin"; x.amAdmin = false; x.loaded = true;
  x.render();
  a.equal(x.view, "setup", "bounced rather than shown a screen that would only refuse");
  a.ok(!/People/.test(x.dom.made.main.innerHTML));

  // Before the server has answered, nothing is assumed either way: an admin reopening
  // the app should not be thrown off their own tab by a slow network.
  x.view = "admin"; x.amAdmin = false; x.loaded = false;
  x.render();
  a.equal(x.view, "admin", "left alone until we actually know");

  // And Setup no longer carries a second way in, so there is one entry point.
  x.amAdmin = true; x.loaded = true;
  a.ok(!/Open administration/.test(x.vSetup()), "no duplicate entry point in Setup");
});

test("the audit log shows what happened, and can be refreshed after it happens", () => {
  const x = app({ now: "2026-10-07" });
  x.view = "admin"; x.amAdmin = true; x.loaded = true;
  x.admin = { me: "me@example.com", list: [], log: [
    { at: Date.parse("2026-10-07T20:04:59Z"), actor: "me@example.com", action: "export", subject: "them@example.com", detail: "" },
    { at: Date.parse("2026-10-07T20:06:00Z"), actor: "me@example.com", action: "restore", subject: "them@example.com",
      detail: JSON.stringify({ from: "2026-10-01-manual", safety: "2026-10-07-before-restore-200600", plan: true, logs: 4, programs: 1 }) },
    { at: Date.parse("2026-10-07T20:07:00Z"), actor: "me@example.com", action: "catalog-add", subject: "cat-spider-curl", detail: "Spider curl" },
    { at: Date.parse("2026-10-07T20:08:00Z"), actor: "me@example.com", action: "catalog-hide", subject: "curl", detail: "Bicep curl" },
    { at: Date.parse("2026-10-07T20:09:00Z"), actor: "me@example.com", action: "catalog-remove", subject: "cat-spider-curl", detail: "" },
    { at: Date.parse("2026-10-07T20:10:00Z"), actor: "me@example.com", action: "delete", subject: "gone@example.com",
      detail: JSON.stringify({ docs: 11, backups: 3, calendar: true, coach: true, reports: true, alerts: true }) },
  ] };

  const h = x.vAdmin();
  a.match(h, /<h2>Audit log<\/h2>/, "named for what it is");
  a.ok(!/What administrators have done/.test(h));

  a.match(h, /Exported<\/b> them@example\.com/, "an export reads as an export");
  a.match(h, /Restored<\/b> them@example\.com/, "a restore reads as a restore");
  a.match(h, /from 2026-10-01-manual, 4 logged days, 1 program, safety 2026-10-07-before-restore-200600/, "restore details render cleanly");
  a.match(h, /Added \/ restored exercise<\/b> cat-spider-curl/, "catalog additions read cleanly");
  a.match(h, /Retired exercise<\/b> curl/, "catalog retirements read cleanly");
  a.match(h, /Removed exercise<\/b> cat-spider-curl/, "catalog removals read cleanly");
  a.match(h, /Removed<\/b> gone@example\.com/, "and a removal as a removal");
  a.match(h, /11 documents, 3 backups, calendar feed, coach history, reports, alerts/, "with what a removal actually took");
  a.match(h, /by me@example\.com/, "and who did it");

  // The old version loaded once and had no way back; an export is a plain download the
  // app never sees, so a refresh has to be reachable at all times.
  a.match(h, /data-act="adminlog"[^>]*>Refresh/, "refreshable");

  // Nothing logged yet says so, rather than looking broken.
  x.admin = { me: "me@example.com", list: [], log: [] };
  a.match(x.vAdmin(), /Nothing yet/);

  // A server that cannot reach the table says so.
  x.admin = { me: "me@example.com", list: [], log: [], logErr: "No record table. Run npm run db:migrate:remote." };
  a.match(x.vAdmin(), /No record table/);
});

test("an input that survives a re-render has an id, or the caret jumps out of it", () => {
  // render() replaces the whole of #main, and renderMain restores focus and the caret
  // position by looking the element up by id. An input with no id is therefore unusable:
  // every keystroke re-renders, the element is replaced, and focus goes nowhere. That is
  // exactly what the admin confirmation box did.
  const files = fs.readdirSync(path.join(__dirname, "..", "src", "app")).filter((f) => f.endsWith(".js"));
  const src = files.map((f) => fs.readFileSync(path.join(__dirname, "..", "src", "app", f), "utf8")).join("\n");

  // Attributes whose handler calls render(). Keep this list in step with 22-events.js.
  const RERENDERS = ["data-bind", "data-pbind", "data-adminconfirm", "data-accnew", "data-suppnew", "data-cmax", "data-calc"];
  const bad = [];
  for (const tag of src.match(/<(?:input|select|textarea)\b[^>]*>/g) || []) {
    if (!RERENDERS.some((d) => tag.includes(d + "=") || tag.includes(d + " ") || tag.includes(d + ">"))) continue;
    if (!/\sid=/.test(tag)) bad.push(tag.replace(/\s+/g, " ").slice(0, 100));
  }
  a.deepEqual(bad, [], "these re-render on input but cannot be focused again afterwards");
});

test("typing in the admin confirmation keeps the caret, and only one box is ever open", () => {
  const x = app({ now: "2026-10-07" });
  x.view = "admin"; x.amAdmin = true; x.loaded = true;
  x.admin = { me: "me@example.com", log: [], list: [{ user: "them@example.com", docs: 2, logs: 1, bytes: 10, last: Date.now(), backups: 0, backupOk: null }] };

  // The removal confirmation.
  x.admin.confirm = "them@example.com"; x.admin.typed = "them@";
  const clear = x.vAdmin();
  a.match(clear, /id="admin-confirm-clear"[^>]*data-adminconfirm/, "it can be found again after a re-render");
  a.match(clear, /value="them@"/, "and keeps what has been typed so far");

  // The restore confirmation, with its own id so the two never collide.
  x.admin.confirm = null; x.admin.bkFor = "them@example.com";
  x.admin.bk = [{ name: "2026-10-04", logs: 3, bytes: 2048 }];
  x.admin.rsFor = "them@example.com|2026-10-04"; x.admin.typed = "them@ex";
  const rs = x.vAdmin();
  a.match(rs, /id="admin-confirm-restore"[^>]*data-adminconfirm/);
  a.ok(!/admin-confirm-clear/.test(rs), "and the other one is not also on screen");

  // Both ids are distinct wherever they appear, so focus restoration is unambiguous.
  a.equal((rs.match(/id="admin-confirm-restore"/g) || []).length, 1);
});

test("Silent stops the beep, not every way of telling you the rest is over", () => {
  const x = app({ now: "2026-10-07" });
  const buzzes = () => global.navigator.__buzzes;
  buzzes().length = 0;

  // Sound on: it buzzes (and would beep, with an AudioContext to beep through).
  x.plan.soundMode = "duck"; x.bump();
  x.beep();
  a.equal(buzzes().length, 1, "a buzz with sound on");

  // Silent on: still buzzes. Silent exists so iOS does not take the audio session off
  // your music; vibration never touches audio, so there is no reason to suppress it.
  x.plan.soundMode = "silent"; x.bump();
  x.beep();
  a.equal(buzzes().length, 2, "and a buzz with sound off");
  a.deepEqual(buzzes()[1], [200, 100, 200], "the same pattern either way");

  a.equal(x.quiet(), true, "while the sound itself is genuinely off");
});

test("a silenced rest timer says so, and offers one tap to turn sound back on", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.soundMode = "silent"; x.bump();
  x.startRest("squat", "Squat · set 2", 180, "Rest");
  x.showRest();
  a.equal(x.dom.made["rest-quiet"].hidden, false, "the tag is up while Silent is on");

  x.plan.soundMode = "duck"; x.bump();
  x.showRest();
  a.equal(x.dom.made["rest-quiet"].hidden, true, "and gone when it is not");

  // Tapping the tag turns sound back on, and the tag goes with it.
  x.plan.soundMode = "silent"; x.bump();
  x.startRest("squat", "Squat \u00b7 set 2", 180, "Rest");
  x.showRest();
  a.equal(x.dom.made["rest-quiet"].hidden, false);
  x.unquiet();
  a.equal(x.quiet(), false, "sound is back on");
  a.equal(x.quiet(), false);
  a.equal(x.dom.made["rest-quiet"].hidden, true, "and the tag has gone");

  // Setup is honest about what Silent costs on an iPhone.
  x.plan.soundMode = "silent"; x.bump();
  const setup = x.vSetup();
  a.match(setup, /no way to vibrate/i, "it says Safari cannot vibrate");
  a.ok(!/the countdown, the vibration and the screen still work/i.test(setup),
    "and no longer promises vibration as though it were universal");
});

test("session mode walks the accessories one at a time, like the working sets", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  Object.assign(x.plan.maxes, { squat: 315, bench: 225, pull: 180, ohp: 135, dead: 405 });
  x.bump();
  const mon = "2026-09-07";

  const steps = x.lsSteps(mon).filter((s) => s.type === "acc");
  // The day's order, except core work, which always runs last.
  const want = x.accSlots("mon").filter((k) => k !== "core").concat(x.accSlots("mon").filter((k) => k === "core"));
  a.deepEqual(steps.map((s) => s.slot), want, "one step per job, in the day's order, core last");
  a.ok(steps.length >= 4, `and there are several: ${steps.length}`);

  // They count towards the session's progress rather than sitting outside it.
  const counted = x.lsSteps(mon).filter((s) => ["warm", "work", "test", "pullups", "acc"].includes(s.type));
  a.ok(counted.length > x.lsSteps(mon).filter((s) => s.type === "work").length, "progress includes them");
});

test("an accessory step logs weight and reps, and knows when it is finished", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07", slot = x.accSlots("mon")[0];
  x.ls = { date: mon, i: 0, warm: false };   // lsStepDone reads the open session's date

  a.equal(x.accDone(mon, slot), false);
  a.equal(x.lsStepDone({ type: "acc", slot }), false, "the stepper agrees it is not done");

  x.setLog(mon, "acc.sets." + slot, [{ w: 40, r: 12 }, { w: 40, r: 10 }]);
  a.equal(x.lsStepDone({ type: "acc", slot }), true, "logging a set finishes it");
  a.deepEqual(x.accSets(mon, slot), [{ w: 40, r: 12 }, { w: 40, r: 10 }]);
});

test("the accessory step offers the swap and the sets, not just a tick", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";
  x.setLog(mon, "acc.sets.biceps", [{ w: 35, r: 12 }]);
  x.ls = { date: mon, i: 0, warm: false };
  const i = x.lsSteps(mon).findIndex((s) => s.type === "acc" && s.slot === "biceps");
  a.ok(i >= 0, "biceps is a step");
  x.ls.i = i;
  x.lsRender();
  const h = x.dom.made["ls-in"].innerHTML;

  a.match(h, /Biceps/, "it says which job");
  a.match(h, /data-lsaccex="biceps"/, "with a picker to swap today's movement");
  a.match(h, /Barbell curl/, "showing what is currently doing it");
  a.match(h, /data-lsacc="biceps\|0\|w"/, "a weight box");
  a.match(h, /data-lsacc="biceps\|0\|r"/, "and a reps box");
  a.match(h, /value="35"/, "carrying what is already logged");
  a.match(h, /data-ls="accadd"/, "a way to add another set");
  a.match(h, /data-ls="accset"[^>]*data-i="0"/, "a tick to finish the set with");
  a.match(h, /data-ls="accrestset"[^>]*data-v="45"/, "the rest length, set here");
  a.match(h, /data-ls="accrest"[^>]*>Rest 90s/, "and a rest timer, defaulting to 90 seconds");

  // Every input in the overlay can be found again, same rule as the main view.
  for (const tag of h.match(/<input\b[^>]*>/g) || []) a.match(tag, /\sid=/, `needs an id: ${tag.slice(0, 80)}`);
});

test("you pick up to three things that matter, and only three", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07";

  a.match(x.aimsCard(mon), /pick up to 3/);
  a.deepEqual(x.aimsOn(mon), []);

  x.setLog(mon, "aims", ["sets", "technique", "mob"]);
  a.equal(x.aimsOn(mon).length, 3);
  a.match(x.aimsCard(mon), /Three is the limit/, "and it says why there is a cap");
  a.match(x.aimsCard(mon), /disabled/, "the rest cannot be added");

  // The cap is enforced where it is decided, not only in the markup.
  x.setLog(mon, "aims", []);
  for (const id of ["sets", "warmup", "technique"]) a.equal(x.pickAim(mon, id), true, id);
  a.equal(x.pickAim(mon, "mob"), false, "a fourth is refused");
  a.deepEqual(x.aimsOn(mon), ["sets", "warmup", "technique"], "and does not sneak in");
  a.equal(x.pickAim(mon, "warmup"), true, "but you can always drop one");
  a.deepEqual(x.aimsOn(mon), ["sets", "technique"]);
  a.equal(x.pickAim(mon, "nosuchaim"), false, "and an unknown id is not an aim");

  // Rating only takes the three answers it offers, and tapping again clears it.
  x.rateAim(mon, "technique", "part");
  a.equal(x.aimRating(mon, "technique"), "part");
  x.rateAim(mon, "technique", "nonsense");
  a.equal(x.aimRating(mon, "technique"), "part", "rubbish is ignored");
  x.rateAim(mon, "technique", "part");
  a.equal(x.aimRating(mon, "technique"), null, "tapping the same one clears it");

  x.setLog(mon, "aims", ["sets", "technique", "mob"]);
  // Rubbish in the stored list is ignored rather than rendering a blank row.
  x.setLog(mon, "aims", ["sets", "nosuchaim", null]);
  a.deepEqual(x.aimsOn(mon), ["sets"]);

  // Every aim is either scorable or self-rated, and all have a label.
  for (const aim of [...x.AIMS_LIFT, ...x.AIMS_COND]) {
    a.ok(aim.id && aim.label, "an aim needs both");
    a.ok(aim.check === undefined || typeof aim.check === "function");
  }
  a.equal(x.AIM_MAX, 3);

  // Rest days are not something you set an aim for.
  const sun = x.addDays(mon, 6);
  a.equal(x.dayPlan(sun).t, "off");
  a.equal(x.aimsCard(sun), "");
});

test("the report scores what it can see and asks about what it cannot", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  Object.assign(x.plan.maxes, { squat: 315, bench: 225, pull: 180, ohp: 135, dead: 405 });
  x.bump();
  const mon = "2026-09-07";

  x.setLog(mon, "aims", ["sets", "short", "technique"]);
  x.setLog(mon, "done", true);
  const wk = x.weekOf(mon), need = x.rx(wk, "squat", mon).s;
  x.setLog(mon, "lifts.squat.sets", Array(need).fill(true));
  x.setLog(mon, "lifts.bench.grinder", true);

  const h = x.aimsCard(mon);
  a.match(h, /How it went/, "it becomes the report once the day is done");
  a.match(h, /of \d+\./, "the sets aim is counted, not asked about");
  a.match(h, /✗ Stop short of failure/, "a grinder fails that aim");
  a.match(h, /Bench.*ground/, "and names what ground");
  a.match(h, /data-act="aimrate" data-id="technique"/, "technique asks you, because nothing logged can tell it");
  a.ok(!/data-act="aimrate" data-id="sets"/.test(h), "and what can be counted is never asked");

  // Your note, with the reason for writing it.
  a.match(h, /data-bind="notes"/);
  a.match(h, /shown to you before your next/i);
});

test("a note written after one session greets you before the next comparable one", () => {
  const x = app({ now: "2026-09-09" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-09-07", tue = "2026-09-08", wed = "2026-09-09";
  a.equal(x.dayPlan(mon).t, "lift");
  a.equal(x.dayPlan(wed).t, "lift");

  x.seed({
    [mon]: { date: mon, done: true, notes: "Left hip tight on squats." },
    [tue]: { date: tue, done: true, notes: "Bike felt easy." },
  });
  x.bump();

  const n = x.lastNote(wed);
  a.equal(n.date, mon, "the last lifting note, not yesterday's bike session");
  a.equal(n.same, true);
  a.match(x.noteCard(wed), /Left hip tight on squats/);
  a.match(x.noteCard(wed), /From your last Op 1/i, "labelled with where it came from");

  // Dismissed, and it stays dismissed.
  x.setLog(wed, "noteSeen", true);
  a.equal(x.noteCard(wed), "");

  // Once the session is done the note is history, not a prompt.
  x.setLog(wed, "noteSeen", null); x.setLog(wed, "done", true);
  a.equal(x.noteCard(wed), "");

  // With no comparable session it falls back to the most recent of any kind.
  const x2 = app({ now: "2026-09-08" });
  x2.plan.startMonday = "2026-09-07"; x2.plan.bridge = false;
  x2.seed({ [mon]: { date: mon, done: true, notes: "Only note there is." } }); x2.bump();
  const n2 = x2.lastNote(tue);
  a.equal(n2.date, mon);
  a.equal(n2.same, false, "and says it is not a like-for-like");
});

test("a focus that keeps slipping is pointed out, once there is a pattern", () => {
  const x = app({ now: "2026-09-21" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = (n) => x.addDays("2026-09-07", n);

  // One bad session is not a pattern.
  x.seed({ [d(0)]: { date: d(0), done: true, aims: ["technique"], aimsRated: { technique: "no" } } });
  x.bump();
  a.equal(x.aimPattern(d(14), "technique"), "", "one is nothing");

  // Two out of three is.
  x.seed({
    [d(2)]: { date: d(2), done: true, aims: ["technique"], aimsRated: { technique: "yes" } },
    [d(4)]: { date: d(4), done: true, aims: ["technique"], aimsRated: { technique: "part" } },
  });
  x.bump();
  const p = x.aimPattern(d(14), "technique");
  a.match(p, /sessions running/);
  a.match(p, /the weight, not the focus/, "with the advice that fits that aim");

  // It only looks at sessions where the aim was actually picked and rated.
  a.equal(x.aimPattern(d(14), "unhurried"), "", "nothing to say about one you never chose");
});

test("hill sprints are an activity of their own, with elevation and a warm-up", () => {
  const x = app({ now: "2026-10-08" });
  const m = x.MOD.hill;
  a.ok(m, "it exists");
  a.equal(m.name, "Hill sprints");
  a.equal(m.elev, true, "elevation counts, as it does for trail, ruck and hike");
  a.ok(m.wu && m.tip, "with a warm-up and the thing worth knowing");

  // Distance on a hard day; nothing to measure on an easy one, so it asks for minutes
  // instead of inventing a number, exactly as Other does.
  a.deepEqual(x.metricFor("hill", "map"), ["dist", "yd"]);
  a.equal(x.metricFor("hill", "liss"), null);
  a.equal(x.metricFor("other", "liss"), null, "the same shape that already works");

  // It is offered wherever the other activities are.
  const setup = x.vSetup();
  a.match(setup, /<option value="hill"[^>]*>Hill sprints/, "as a default activity");
  a.match(setup, /value="hill"/, "and as a benchmark activity");

  // Every activity is well formed, hill included.
  for (const [k, v] of Object.entries(x.MOD)) {
    a.ok(v.name, `${k} has a name`);
    for (const f of ["hic", "liss"]) {
      a.ok(v[f] === null || v[f] === undefined || (Array.isArray(v[f]) && v[f].length === 2), `${k}.${f} is a metric or nothing`);
    }
  }
});

test("a hill sprint session logs and reads back like any other", () => {
  const x = app({ now: "2026-10-08" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  // Find a hard conditioning day and run it on the hill.
  const d = [...Array(14)].map((_, i) => x.addDays("2026-09-28", i)).find((dd) => {
    const p = x.dayPlan(dd); return p && p.fmt && p.fmt !== "liss";
  });
  a.ok(d, "there is a hard conditioning day");

  x.seed({ [d]: { date: d, hic: { mod: "hill", format: x.dayPlan(d).fmt, dist: 900, elev: 120, min: 28 } } });
  x.bump();
  a.equal(x.modOf(d), "hill", "the day knows what it was done on");
  const sess = x.hicSessions(true).find((s) => s.d === d);
  a.ok(sess, "it shows up as a logged session");
  a.equal(sess.mod, "hill");
  a.equal(sess.v, 900, "with its distance");
  a.equal(sess.elev, 120, "and its climb");
});

test("a distance you measure yourself follows the units you chose", () => {
  const x = app({ now: "2026-10-08" });
  const unit = (mod, fmt) => { const m = x.metricFor(mod, fmt); return m ? m[1] : null };

  x.plan.unit = "lb"; x.bump();
  for (const mod of ["run", "trail", "hill"]) a.equal(unit(mod, "map"), "yd", `${mod} on imperial`);
  for (const mod of ["run", "trail", "ruck", "hike"]) a.equal(unit(mod, "liss"), "mi", `${mod} LISS on imperial`);

  x.plan.unit = "kg"; x.bump();
  for (const mod of ["run", "trail", "hill"]) a.equal(unit(mod, "map"), "m", `${mod} on metric`);
  for (const mod of ["run", "trail", "ruck", "hike"]) a.equal(unit(mod, "liss"), "km", `${mod} LISS on metric`);

  // Elevation already followed the setting; distance now matches it.
  x.plan.unit = "lb"; x.bump(); a.equal(x.elevUnit(), "ft");
  x.plan.unit = "kg"; x.bump(); a.equal(x.elevUnit(), "m");

  // Some units are not a preference. The ergs read metres on their own displays and a
  // pool is measured in metres, whatever you have the app set to. `fixedUnit` says so.
  for (const unitSet of ["lb", "kg"]) {
    x.plan.unit = unitSet; x.bump();
    a.equal(unit("rower", "liss"), "m", `rower stays metres on ${unitSet}`);
    a.equal(unit("ski", "liss"), "m", `ski erg stays metres on ${unitSet}`);
    a.equal(unit("swim", "liss"), "m", `swimming stays metres on ${unitSet}`);
    a.equal(unit("swim", "map"), "m", `swim intervals too, on ${unitSet}`);
  }

  // The conversion works from either side, so a new activity can be declared in
  // whichever unit is natural to write and still follow the setting. Nothing in MOD is
  // currently declared in metric, so without this the imperial half is never exercised.
  x.MOD.__probe = { name: "Probe", hic: ["dist", "m"], liss: ["dist", "km"] };
  try {
    x.plan.unit = "lb"; x.bump();
    a.equal(unit("__probe", "map"), "yd", "metres declared, yards shown on imperial");
    a.equal(unit("__probe", "liss"), "mi", "and kilometres become miles");
    x.plan.unit = "kg"; x.bump();
    a.equal(unit("__probe", "map"), "m", "unchanged on metric");
    a.equal(unit("__probe", "liss"), "km");

    x.MOD.__probe.fixedUnit = true;
    x.plan.unit = "lb"; x.bump();
    a.equal(unit("__probe", "map"), "m", "and fixedUnit pins it whichever way it is declared");
  } finally { delete x.MOD.__probe }

  // Every distance is either pinned by fixedUnit or declared so the setting reaches it.
  // Without this, the next activity added could quietly be stuck in one system.
  for (const [k, v] of Object.entries(x.MOD)) {
    for (const f of ["hic", "liss"]) {
      if (!v[f] || v[f][0] !== "dist") continue;
      if (v.fixedUnit) { a.equal(v[f][1], "m", `${k}.${f} is pinned, so it should be metres`); continue }
      a.ok(["mi", "yd"].includes(v[f][1]), `${k}.${f} must be declared imperial to convert, got ${v[f][1]}`);
    }
  }
});

test("two strength-endurance circuits may be put together, and the app says so", () => {
  const x = app({ now: "2026-10-08" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.inserts = { "2026-10-12": "bb" }; x.bump();
  const bb = x.weeks(30).find((w) => w.kind === "bb");
  a.ok(bb, "a Base Building block is scheduled");

  // Block I's own week still spreads them: three days between the two circuits.
  const kinds = [...Array(7)].map((_, i) => x.sessKind(x.dayPlan(x.addDays(bb.monday, i))));
  a.equal(kinds.filter((k) => k === "se").length, 2, "two circuits");
  a.ok(!kinds.some((k, i) => i && k === "se" && kinds[i - 1] === "se"), "not next to each other by default");

  // But putting them together is allowed. TB II's guidelines for Block I are weekly
  // counts and a rest day -- "2-3 Strength-Endurance circuits per week", "Rest
  // completely at least one day per week" -- and say nothing about which days.
  const bad = [0, 3, 1, 2, 4, 5, 6];
  a.equal(x.sessKind(x.dayPlanSlot(bb.monday, bad[0])), "se");
  a.equal(x.sessKind(x.dayPlanSlot(bb.monday, bad[1])), "se", "now back to back");
  a.deepEqual(orderIssues(x, bb.monday, bad), [], "which is not a clash");
  // It is still worth remarking on, which is a different thing from refusing it.
  const near = orderCrowding(x, bb.monday, bad);
  a.ok(near.some((i) => i.kind === "se"), `reported as crowding: ${JSON.stringify(near)}`);
  a.equal(kindName("se"), "strength-endurance", "and named in words");
});
test("a retest splits the cluster across two days once it is bigger than a pair", () => {
  const x = app({ now: "2026-10-08" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.l3 = { on: { pull: true, ohp: true, wpu: true }, mode: "alt-day", primary: "pull" };
  x.bump();
  const t = x.weeks(60).find((w) => w.kind === "test");
  a.ok(t, "a retest week exists");

  const days = [...Array(7)].map((_, i) => x.dayPlan(x.addDays(t.monday, i)));
  const tests = days.map((p, i) => ({ i, p })).filter(({ p }) => p.t === "test");
  a.equal(tests.length, 3, "Thursday, Friday and Saturday");
  for (const { i, p } of tests) a.ok(p.lifts.length <= 2, `day ${i} tests ${p.lifts.length} lifts, not more`);

  // Every lift in the cluster is still tested exactly once, and the apply card is last.
  const all = tests.flatMap(({ p }) => p.lifts);
  a.deepEqual([...all].sort(), ["bench", "dead", "ohp", "pull", "squat", "wpu"].sort());
  a.equal(new Set(all).size, all.length, "nothing tested twice");
  a.equal(days[5].apply, true, "results are fed forward from Saturday");
  a.equal(days[5].pullups, true);

  // A small cluster still fits in two days, with Friday left off as before.
  x.plan.l3 = { on: { pull: true, ohp: false, wpu: false }, mode: "same", primary: "pull" }; x.bump();
  const t2 = x.weeks(60).find((w) => w.kind === "test");
  const d2 = [...Array(7)].map((_, i) => x.dayPlan(x.addDays(t2.monday, i)));
  a.equal(d2.filter((p) => p.t === "test").length, 2, "two test days");
  a.equal(d2[4].t, "off", "Friday stays off when it is not needed");
});

test("the week you are in cannot be turned into a different kind of week", () => {
  const x = app({ now: "2026-11-18" });            // a Wednesday
  Object.assign(x.plan.maxes, { squat: 300, bench: 200, pull: 180, ohp: 135, dead: 400 });
  x.bump();
  const mon = x.mondayOf("2026-11-18");
  const was = x.weekOf(mon);
  x.freezePast();

  a.ok(x.plan.frozen[mon], "the current week is recorded");
  a.equal(x.plan.frozen[mon].soft, true, "but only softly: its identity, not its numbers");

  x.plan.deloadEvery = 1; x.plan.testEvery = 1; x.bump();
  const now = x.weekOf(mon);
  a.equal(now.kind, was.kind, "still the same kind of week");
  a.equal(now.cycle, was.cycle);
  a.equal(now.w, was.w);

  // The numbers are not frozen: Setup promises the wave applies from this week on.
  x.plan.waves.operator[was.w - 1].p = 62; x.bump();
  a.equal(x.rx(x.weekOf(mon), "squat").p, 62, "the edited wave reaches the week you are in");

  // And Setup says which is which rather than promising the old behaviour.
  a.match(x.vSetup(), /takes effect from <b>next<\/b> week/);
  a.match(x.vSetup(), /wave and your maxes still apply from this week/);
});

test("the shared catalogue adds to the built-in list for everyone", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  a.ok(!x.accFor("biceps").includes("cat-spider-curl"));

  x.catalog = [{ id: "cat-spider-curl", slot: "biceps", name: "Spider curl", gear: "EZ bar", hidden: false }];
  x.bump();
  a.ok(x.accFor("biceps").includes("cat-spider-curl"), "offered to everyone");
  a.equal(x.accName("cat-spider-curl"), "Spider curl");
  a.equal(x.accEx("cat-spider-curl").shared, true, "and marked as a shared addition");

  x.plan.accPick = { mon: { biceps: "cat-spider-curl" } }; x.bump();
  a.equal(x.accName(x.accOn("2026-09-07", "biceps")), "Spider curl", "and usable like any other");
});

test("retiring a movement stops it being offered but leaves it with whoever has it", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.accPick = { mon: { biceps: "bbcurl" } };          // this person is mid-cycle on it
  x.catalog = [{ id: "bbcurl", slot: "biceps", name: "", gear: "", hidden: true }];
  x.bump();
  const mon = "2026-09-07";

  // Still resolves, still named, still theirs.
  a.equal(x.accName("bbcurl"), "Barbell curl", "a retired movement keeps its name");
  a.equal(x.accEx("bbcurl").hidden, true);
  a.equal(x.accName(x.accOn(mon, "biceps")), "Barbell curl", "and they keep doing it");

  // Not offered to anyone choosing fresh.
  a.ok(!x.accFor("biceps").includes("bbcurl"), "nobody new is offered it");
  // But it stays in the picker of the person who has it, or their dropdown would lie.
  a.ok(x.accFor("biceps", "bbcurl").includes("bbcurl"), "their own picker still shows it");

  // Someone who had not chosen it gets the default, not a blank.
  const other = app({ now: "2026-09-07" });
  other.plan.startMonday = "2026-09-07"; other.plan.bridge = false;
  other.catalog = [{ id: "bbcurl", slot: "biceps", name: "", gear: "", hidden: true }];
  other.bump();
  a.ok(other.accName(other.accOn(mon, "biceps")), "they still have something to do");
});

test("a shared movement that is deleted outright falls back rather than breaking", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.catalog = [{ id: "cat-gone", slot: "biceps", name: "Gone curl", hidden: false }];
  x.plan.accPick = { mon: { biceps: "cat-gone" } }; x.bump();
  a.equal(x.accName(x.accOn("2026-09-07", "biceps")), "Gone curl");

  x.catalog = []; x.bump();   // the admin removed it entirely
  a.equal(x.accEx("cat-gone"), null, "it is gone");
  a.equal(x.accName(x.accOn("2026-09-07", "biceps")), "Barbell curl", "and the slot falls back to its default");
  a.ok(x.accFor("biceps").length > 0, "the picker still has options");
});

test("a personal addition from before the shared list still works, and is named as such", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.accCustom = [{ id: "mine-old", slot: "biceps", name: "My old curl", gear: "" }];
  x.plan.accPick = { mon: { biceps: "mine-old" } }; x.bump();

  a.equal(x.accName(x.accOn("2026-09-07", "biceps")), "My old curl");
  a.equal(x.accEx("mine-old").mine, true);
  a.match(x.vSetup(), /of your own from before the list was shared/);
  a.ok(!/Add it<\/button>/.test(x.vSetup()), "and Setup no longer offers to add more");

  // A shared entry wins if an id ever collides, since that is the curated one.
  x.catalog = [{ id: "mine-old", slot: "biceps", name: "Curated version", hidden: false }]; x.bump();
  a.equal(x.accName("mine-old"), "Curated version");
});

test("each kind of day gets its own questions, and some get none", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const day = (i) => x.addDays("2026-09-07", i);
  const ids = (d) => x.aimSet(d).map((a) => a.id);

  for (const i of [0, 2, 4]) {
    a.equal(x.dayPlan(day(i)).t, "lift");
    a.ok(ids(day(i)).includes("sets"), `day ${i} asks about sets`);
    a.ok(!ids(day(i)).some((v) => v.startsWith("c")), "and nothing about rounds");
  }
  for (const i of [1, 3, 5]) {
    a.notEqual(x.dayPlan(day(i)).t, "lift");
    const got = ids(day(i));
    a.ok(got.length, `day ${i} has questions of its own`);
    a.ok(got.every((v) => v.startsWith("c")), `day ${i} asks only conditioning ones: ${got}`);
    a.match(x.aimsCard(day(i)), /What matters today/);
  }

  // Rest days, test days and circuits get none: there is no set that fits them.
  a.equal(x.aimsCard(day(6)), "", "not a rest day");
  const x2 = app({ now: "2026-09-14" });
  x2.plan.startMonday = "2026-09-07"; x2.plan.bridge = true; x2.bump();
  const br = x2.weeks(10).find((w) => w.kind === "bridge");
  for (let i = 0; i < 7; i++) {
    const d = x2.addDays(br.monday, i);
    if (["rm5", "test"].includes(x2.dayPlan(d).t)) a.equal(x2.aimsCard(d), "", "a test day sets no aims");
  }

  // The note loop is not lifting-only.
  x.seed({ [day(1)]: { date: day(1), done: true, notes: "Bike seat too low." } }); x.bump();
  a.match(x.noteCard(day(3)), /Bike seat too low/, "it reaches the next conditioning day");
  a.equal(x.noteCard(day(6)), "", "but not a rest day");
});

test("a question that cannot apply to the day is not offered", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const day = (i) => x.addDays("2026-09-07", i);
  const ids = (d) => x.aimSet(d).map((a) => a.id);

  const hard = day(1);
  a.ok(x.ivRounds(hard) > 0, "Tuesday is intervals");
  a.ok(ids(hard).includes("crounds") && ids(hard).includes("ceasy"));
  a.ok(ids(hard).includes("cwarm"), "and a warm-up to tick");

  // A steady session has no rounds and no easy periods, so it is not asked about them.
  const easy = day(5);
  x.setLog(easy, "hic.format", "liss"); x.bump();
  a.equal(x.effFmt(easy), "liss");
  a.equal(x.ivRounds(easy), 0);
  const e = ids(easy);
  a.ok(!e.includes("crounds"), "no rounds to hit");
  a.ok(!e.includes("ceasy"), "no easy periods to keep easy");
  a.ok(!e.includes("cwarm"), "and no separate warm-up on a steady day");
  a.ok(e.includes("cspare") && e.includes("clog"), "but the ones that still apply remain");
});

test("the conditioning report counts what was logged and asks about the pacing", () => {
  const x = app({ now: "2026-09-08" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = "2026-09-08";
  const want = x.ivRounds(d);
  a.ok(want > 0);

  x.setLog(d, "aims", ["crounds", "cwarm", "cpace"]);
  x.setLog(d, "hic.rounds", want);
  x.setLog(d, "hic.iv.warm", true);
  x.setLog(d, "done", true);

  const h = x.aimsCard(d);
  a.match(h, /How it went/);
  a.match(h, /\u2713 Hit every round as prescribed/, "rounds are counted, not asked about");
  a.match(h, new RegExp(want + " of " + want));
  a.match(h, /\u2713 Warm up properly/);
  a.match(h, /data-act="aimrate" data-id="cpace"/, "pacing is a judgement, so it asks");
  a.ok(!/data-act="aimrate" data-id="crounds"/.test(h));

  x.setLog(d, "hic.rounds", 1);
  a.match(x.aimsCard(d), /\u2717 Hit every round/, "falling short says so");

  // Nothing logged is not the same as nothing to report: an unlogged session must not
  // be counted as a success just because there is no number to argue with.
  x.setLog(d, "hic.rounds", null);
  const none = x.aimsCard(d);
  a.match(none, /\u2717 Hit every round/, "unlogged is not a pass");
  a.match(none, /No rounds logged/);

  // The same for the warm-up and for the number itself.
  x.setLog(d, "aims", ["cwarm", "clog"]);
  x.setLog(d, "hic.iv.warm", null);
  const h2 = x.aimsCard(d);
  a.match(h2, /\u2717 Warm up properly/, "an unticked warm-up is not a pass either");
  a.match(h2, /\u2717 Log the number/, "nor is a session with no number on it");
});

test("a conditioning focus that keeps slipping gets conditioning advice", () => {
  const x = app({ now: "2026-09-29" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = (n) => x.addDays("2026-09-08", n * 7);     // successive Tuesdays
  x.seed({
    [d(0)]: { date: d(0), done: true, aims: ["cpace"], aimsRated: { cpace: "no" } },
    [d(1)]: { date: d(1), done: true, aims: ["cpace"], aimsRated: { cpace: "part" } },
  });
  x.bump();
  const p = x.aimPattern(d(3), "cpace");
  a.match(p, /sessions running/);
  a.match(p, /too hard on the first rounds/, "advice about pacing, not about the weight");
  a.ok(!/the weight, not the focus/.test(p), "the lifting advice does not leak across");
});

test("plyos move around the week on their own, a week at a time", () => {
  const x = app({ now: "2026-10-19" });        // Monday, cycle 1 week 3
  const mon = "2026-10-19";
  const on = () => [0, 1, 2, 3, 4, 5, 6].filter((d) => !!x.dayPlan(x.addDays(mon, d)).plyo);

  a.deepEqual(on(), [3], "Thursday unless you say otherwise");
  // The label says so, so the week strip and the calendar feed carry it too.
  a.equal(x.dayPlan(x.addDays(mon, 3)).short, "Plyo+HIC");

  a.equal(x.setPlyoDay(mon, 5), true);
  a.deepEqual(on(), [5], "moved to Saturday, and only one day holds them");
  a.equal(x.plyoMoved(mon), true);
  a.equal(x.dayPlan(x.addDays(mon, 3)).t, "hic", "Thursday keeps the session it always had");
  a.equal(x.dayPlan("2026-10-26").plyo, undefined, "next week is untouched");
  a.equal(x.plyoDow("2026-10-26"), 3);

  // Choosing the usual day again clears the override rather than pinning it.
  a.equal(x.setPlyoDay(mon, 3), true);
  a.equal(x.plyoMoved(mon), false);
  a.deepEqual(on(), [3]);

  // Days gone by are not on offer: not in a week that has passed, nor earlier in this one.
  x.setToday("2026-10-22");                    // Thursday
  a.equal(x.plyoDayOpen(mon, 1), false, "Tuesday has been and gone");
  a.equal(x.setPlyoDay(mon, 1), false);
  a.deepEqual(on(), [3], "so nothing moved");
  a.equal(x.plyoDayOpen(mon, 4), true, "tomorrow is fine");
  a.equal(x.setPlyoDay("2026-10-12", 4), false, "and last week is closed");

  a.equal(x.setPlyoDay(mon, 7), false, "7 is not a day");
  a.equal(x.setPlyoDay(mon, "nope"), false);

  // A bridge week runs no plyos, so there is no day to put them on.
  const bridge = x.weeks().find((w) => w.kind === "bridge");
  x.setToday(bridge.monday);
  a.equal(x.setPlyoDay(bridge.monday, 2), false);
  a.equal(x.plyoMoved(bridge.monday), false, "and nothing is written for it");
});

test("a moved plyo day shows the plyos and keeps what was already on it", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  const wk = x.weekOf(mon);

  // Onto Monday, which lifts: plyos first, then the lifting, and the week header says so.
  a.equal(x.setPlyoDay(mon, 0), true);
  x.sel = mon;
  const dp = x.dayPlan(mon);
  a.equal(dp.t, "lift", "still a lifting day");
  a.equal(dp.short, "Plyo+Op 1", "named on the week strip as both");
  a.equal(x.dayPlan(x.addDays(mon, 3)).short, "HIC", "and Thursday is plain again");
  const h = x.sessionHtml(wk, dp);
  a.match(h, /Plyos ·/, "with the plyos on it");
  a.match(h, /before you lift/, "told in the right order");
  a.ok(h.indexOf("Plyos ·") < h.indexOf("Working weight"), "and drawn before the lifts");
  a.match(x.vToday(), /Plyo: Extensive/, "named on the week header");

  // Onto Sunday, which is a rest day: the plyos are the session, so no rest-day copy.
  a.equal(x.setPlyoDay(mon, 6), true);
  x.sel = x.addDays(mon, 6);
  const sun = x.dayPlan(x.sel);
  a.equal(sun.t, "off");
  a.equal(sun.short, "Plyo", "a day with nothing else on it is just the plyos");
  const hs = x.sessionHtml(wk, sun);
  a.match(hs, /Plyos ·/);
  a.doesNotMatch(hs, /Full rest/, "it is not a rest day any more");

  // Thursday, now plyo-free, is a plain conditioning day again.
  x.sel = x.addDays(mon, 3);
  const thu = x.dayPlan(x.sel);
  a.equal(!!thu.plyo, false);
  a.doesNotMatch(x.sessionHtml(wk, thu), /Plyos ·/);
  a.doesNotMatch(x.vToday(), /Plyo:/);
});

test("the move sheet offers the plyo day only where plyos happen", () => {
  const x = app({ now: "2026-10-21" });        // Wednesday
  const sheet = x.moveCard();
  a.match(sheet, /Plyometrics/);
  for (const d of ["Mon", "Thu", "Sun"]) a.match(sheet, new RegExp(`data-act="plyoday"[^>]*>${d}<`));
  a.match(sheet, /data-act="plyoday" data-d="3"[^>]*aria-pressed="true"/, "Thursday is the one marked");
  a.match(sheet, /data-act="plyoday" data-d="0"[^>]*disabled/, "Monday has gone, so it is closed off");
  a.doesNotMatch(sheet, /data-act="plyoday" data-d="4"[^>]*disabled/, "Friday is still open");

  // A bridge week has no plyo phase, so it is not offered one.
  const bridge = x.weeks().find((w) => w.kind === "bridge");
  a.equal(x.plyoMovePicker(bridge.monday), "");
});

test("ramp rests set below a minute are raised to 90 s once", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.warmRest = { squat: 30, bench: 45, dead: 120, ohp: 90 };
  x.plan.schema = 3; x.outbox = {}; x.bump();

  a.equal(x.migrate(), true);
  a.equal(x.plan.schema, x.SCHEMA);
  a.equal(x.plan.warmRest.squat, 90, "30 s was the old floor, not a choice");
  a.equal(x.plan.warmRest.bench, 90);
  a.equal(x.plan.warmRest.dead, 120, "a longer rest is someone's decision and stays");
  a.equal(x.plan.warmRest.ohp, 90);
  a.ok("plan/main" in x.outbox, "and the change is saved");
});

test("the warm-up checklist times its own holds, without the guided run-through", () => {
  const x = app({ now: "2026-10-19" });        // Monday, a lifting day
  x.lsStart();
  const st = x.lsSteps("2026-10-19");
  a.equal(st[0].type, "gwarm", "session mode opens on the warm-up");
  x.ls.i = 0;
  x.lsRender();
  const h = x.dom.made["ls-in"].innerHTML;

  a.match(h, /data-ls="guide"/, "the guided run is still offered");
  // "4–5 min" on the bike and "45–60 sec per side" on the couch stretch both get a clock.
const clock = (name) => {
    const i = x.WARMUP.findIndex((w) => w.n === name);
    a.match(h, new RegExp(`data-ls="hold" data-i="${i}"`), `${name} has a clock`);
    return i;
  };
  clock("Bike, rower or easy jog");
  clock("Couch stretch");
  // Rep-counted items have nothing to time, so they get no button.
  const rows = h.split('class="ls-wrow"').slice(1);
  const cat = rows.find((r) => r.includes("Cat / cow"));
  a.ok(cat, "the rep items are still listed");
  a.doesNotMatch(cat, /data-ls="hold"/, "but not given a timer");

  // Through the dispatcher the ⏱ is actually wired to.
  const ci = x.WARMUP.findIndex((w) => w.n === "Couch stretch");
  x.ls.i = 0;
  x.lsAct("hold", { dataset: { i: String(ci) } });
  a.ok(x.rest, "tapping the clock starts a timer");
  a.equal(x.rest.lbl, "Couch stretch");
  a.equal(x.guide, null, "and not the guided overlay");
  x.stopRest();

  // Tapping one starts the shared rest/hold timer rather than opening the overlay.
  a.equal(x.lsHold("warmup", ci), true);
  a.equal(x.guide, null, "no guided overlay");
  a.equal(x.rest.lbl, "Couch stretch");
  a.equal(x.rest.dur, 60, "the dose read off the item itself");
  a.equal(x.rest.sides, 2, "both sides");
  a.match(x.lsRestHtml(), /Couch stretch/, "and it shows inside session mode");
  // "4–5 min" on the bike is a timer too; a rep count is not.
  a.equal(x.lsHold("warmup", x.WARMUP.findIndex((w) => w.n === "Bike, rower or easy jog")), true);
  a.equal(x.rest.dur, 300);
  a.equal(x.lsHold("warmup", x.WARMUP.findIndex((w) => w.n === "Cat / cow")), false);
  a.equal(x.rest.dur, 300, "and the running clock is left alone");
  a.equal(x.lsHold("warmup", 999), false, "an index that is not on the list does nothing");

  // The short warm-up drops most of the list. Items are still addressed by their place in
  // WARMUP, not their place in what is shown, so the clock stays on the right movement.
  x.setLog("2026-10-19", "warmShort", true);
  const couch = x.WARMUP.findIndex((w) => w.n === "Couch stretch");
  a.ok(x.gdItems("warmup", "2026-10-19").length < x.WARMUP.length, "fewer items on offer");
  a.equal(x.lsHold("warmup", couch), true);
  a.equal(x.rest.lbl, "Couch stretch", "still the couch stretch, not whatever sits there now");
});

test("a ramp set nudges by the lift's increment and the whole step follows", () => {
  const x = app({ now: "2026-10-19" });
  x.lsStart();
  const mon = "2026-10-19";
  const first = () => x.lsSteps(mon).filter((s) => s.type === "warm" && s.k === "squat");
  const calc = first().map((s) => s.w);
  a.ok(calc.length >= 4, "squat ramps");

  // 45 lb bar, 5 lb increment: the bar set goes to 50, then 55.
  a.equal(x.adjustWarm(mon, "squat", 0, +1, calc[0]), calc[0] + 5);
  a.equal(x.adjustWarm(mon, "squat", 0, +1, calc[0]), calc[0] + 10, "and again from where it got to");
  a.equal(first()[0].w, calc[0] + 10, "the step itself carries the new weight");
  a.deepEqual(first().slice(1).map((s) => s.w), calc.slice(1), "the other ramp sets are untouched");

  // Down the way, and never below the bar.
  x.setLog(mon, "lifts.squat.warmup.0.w", x.plan.bar);
  a.equal(x.adjustWarm(mon, "squat", 0, -1, calc[0]), x.plan.bar, "an empty bar is the floor");

  // A lift with a different increment uses its own.
  x.plan.round = Object.assign({}, x.plan.round, { bench: 2.5 });
  x.bump();
  const b0 = x.lsSteps(mon).find((s) => s.type === "warm" && s.k === "bench").w;
  a.equal(x.adjustWarm(mon, "bench", 0, +1, b0), b0 + 2.5);

  // It is the same field the day's card writes to, so both screens agree.
  a.equal(x.wuList("bench")[0].w, b0 + 2.5);

  // Through the dispatcher the button actually goes to, not just the function behind it.
  x.ls.i = x.lsSteps(mon).findIndex((s) => s.type === "warm" && s.k === "squat");
  const now = () => x.lsSteps(mon)[x.ls.i].w;
  const was = now();
  x.lsAct("ww+", { dataset: {} });
  a.equal(now(), was + 5, "tapping + adds the increment");
  x.lsAct("ww-", { dataset: {} });
  a.equal(now(), was, "and − takes it back off");
  a.equal(x.ls.i, x.lsSteps(mon).findIndex((s) => s.type === "warm" && s.k === "squat"),
    "nudging the weight does not advance the step");

  // The buttons are on the ramp step and not on a working set.
  x.ls.i = x.lsSteps(mon).findIndex((s) => s.type === "warm");
  x.lsRender();
  a.match(x.dom.made["ls-in"].innerHTML, /data-ls="ww\+"/, "a ramp set can be nudged");
  x.ls.i = x.lsSteps(mon).findIndex((s) => s.type === "work");
  x.lsRender();
  const work = x.dom.made["ls-in"].innerHTML;
  a.doesNotMatch(work, /data-ls="ww\+"/, "a working set has its own control");
  a.match(work, /data-ls="w\+"/);
  // And that one moves the working weight, which is a different field from a ramp set's.
  const T = x.lsSteps(mon)[x.ls.i].w;
  x.lsAct("w+", { dataset: {} });
  a.equal(x.lsSteps(mon)[x.ls.i].w, T + 5, "the working weight goes up");
  a.equal(((x.logs[mon].lifts || {}).squat || {}).used, T + 5, "written as the day's working weight");
});

// Lets the resume's promise chain run: resume() is one microtask, beepTones' .then another.
const settle = () => new Promise((r) => setTimeout(r, 0));

test("the rest beep shares the speaker by default and seizes it only if asked", async () => {
  const x = app({ now: "2026-10-19" });
  a.equal(x.soundMode(), "duck", "sharing is the default");
  x.unlockAudio();
  await settle();                                  // the context resumes asynchronously
  a.equal(navigator.audioSession.type, "transient", "which is the mixable category");
  x.audio.tones.length = 0; x.audio.plays.length = 0; x.buzzes.length = 0;

  const r = x.beep();
  a.equal(r.vib, true, "it buzzes");
  a.deepEqual(x.buzzes, [[200, 100, 200]]);
  a.equal(x.audio.tones.length, 3, "three tones through Web Audio");
  a.deepEqual(x.audio.tones.map((t) => t.hz), [880, 880, 1320]);
  a.equal(x.audio.plays.length, 0,
    "and no media clip: playing one would take the speaker, which is what ducking avoids");

  // Taking over adds the clip, because beating the ring switch means holding the channel.
  x.setSoundMode("takeover");
  await settle();
  a.equal(navigator.audioSession.type, "playback");
  x.audio.tones.length = 0; x.audio.plays.length = 0; x.buzzes.length = 0;
  x.beep();
  a.equal(x.audio.tones.length, 3);
  a.equal(x.audio.plays.length, 1, "the clip goes out too");
  a.match(x.audio.plays[0], /^data:audio\/wav/);
  x.setSoundMode("duck");

  // Silent takes the sound, not the buzz.
  x.plan.soundMode = "silent";
  x.audio.tones.length = 0; x.audio.plays.length = 0; x.buzzes.length = 0;
  const q = x.beep();
  a.equal(q.vib, true, "a silent timer still buzzes, or it cannot tell you anything");
  a.equal(x.audio.tones.length, 0, "no tones");
  a.equal(x.audio.plays.length, 0, "and no clip");
});

test("a suspended channel is resumed before the tones are scheduled against its clock", async () => {
  const x = app({ now: "2026-10-19" });
  // Exactly the state after the phone has locked: a context whose clock is frozen.
  x.unlockAudio();
  a.equal(x.audioState().ctx, "suspended", "it starts suspended, as iOS leaves it");
  x.audio.tones.length = 0;

  const r = x.beep();
  a.equal(r.tones, "resuming");
  a.equal(x.audio.tones.length, 0, "nothing is scheduled while the clock is still stale");

  await settle();
  a.equal(x.audio.tones.length, 3, "the tones go out once the resume has landed");
  a.equal(x.audioState().ctx, "running", "and the channel is awake");
  // The clock jumps on resume. Reading it first would have queued all three in the past.
  const at = x.audio.tones.map((t) => t.at);
  a.ok(at[0] >= 5, `first tone at ${at[0]}, on the post-resume clock, not the frozen one`);
  a.deepEqual([at[1] - at[0], at[2] - at[0]].map((d) => Math.round(d * 100) / 100), [0.28, 0.56],
    "spaced as a three-note beep");
});

test("the sound mode picks the audio session, and only three modes exist", () => {
  const x = app({ now: "2026-10-19" });
  // iOS splits sessions into mixable and exclusive. That is the whole choice: a native
  // app can ask for playback *and* mixWithOthers, the web cannot ask for both.
  for (const [mode, want] of [["duck", "transient"], ["takeover", "playback"]]) {
    a.equal(x.setSoundMode(mode), true);
    x.unlockAudio();
    a.equal(navigator.audioSession.type, want, `${mode} asks for ${want}`);
    a.equal(x.beepDiag().session, want, "and the diagnostic reports it");
    a.equal(x.beepDiag().mode, mode);
  }
  a.equal(x.setSoundMode("silent"), true);
  a.equal(x.quiet(), true);
  a.equal(x.setSoundMode("loud"), false, "there is no fourth mode");
  a.equal(x.setSoundMode(""), false);
  a.equal(x.soundMode(), "silent", "and a bad value changes nothing");
});

test("an older plan's Silent switch becomes the three-way choice", () => {
  const x = app({ now: "2026-10-19" });
  delete x.plan.soundMode;
  x.plan.quietTimer = true; x.plan.schema = 5; x.outbox = {}; x.bump();
  a.equal(x.soundMode(), "silent", "read correctly even before the migration runs");
  a.equal(x.migrate(), true);
  a.equal(x.plan.soundMode, "silent");
  a.equal(x.plan.quietTimer, undefined, "the old flag is gone");

  const y = app({ now: "2026-10-19" });
  delete y.plan.soundMode;
  y.plan.quietTimer = false; y.plan.schema = 5; y.bump();
  y.migrate();
  a.equal(y.plan.soundMode, "duck", "someone who had sound on now shares the speaker");
});

test("one rest ending makes exactly one noise", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio();
  await settle();
  x.startRest("squat", "set 2", 90, "Rest \u00b7 Squat");
  a.equal(x.rest.done, false);
  x.audio.tones.length = 0; x.audio.plays.length = 0; x.buzzes.length = 0;

  x.tickRest();
  a.equal(x.audio.tones.length, 0, "nothing while it is still counting");

  x.rest.end = Date.now() - 500;
  x.tickRest();
  await settle();
  a.equal(x.rest.done, true, "the rest is marked finished");
  a.equal(x.audio.tones.length, 3, "and it beeps");
  a.equal(x.buzzes.length, 1);

  // Every later tick is silent: a finished rest sits on screen until it is dismissed.
  x.tickRest(); x.tickRest();
  await settle();
  a.equal(x.audio.tones.length, 3, "it does not beep again");
  a.equal(x.buzzes.length, 1);
});

test("the beep test reports what it found and says what to try", () => {
  const x = app({ now: "2026-10-19" });
  a.equal(x.beepReport(), "No beep test run yet.");

  x.beepTest();
  a.ok(x.beepSeen, "the result is kept for the card");
  a.equal(x.beepSeen.silent, false);
  a.match(x.beepReport(), /beep test/);
  a.match(x.beepReport(), /audio session: transient/);
  a.equal(x.audioState().silent, false, "and reading the state does not need a beep");

  // Silent is a setting, not a fault, and the advice says so first.
  x.plan.soundMode = "silent";
  x.beepTest();
  a.match(x.beepAdvice(x.beepSeen)[0], /on purpose/);

  // An iPhone can never buzz, and that is worth saying rather than looking broken.
  const ip = { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
    mode: "duck", silent: false, canVibrate: false, vibrated: false, media: "skipped-duck",
    tones: "running", ctx: "running", session: "transient" };
  const adv = x.beepAdvice(ip).join(" ");
  a.match(adv, /no way to vibrate/);
  a.match(adv, /ring switch/, "and points at the thing that actually silences it");
  a.match(adv, /always be audible/, "with the way out named, since ducking cannot beat it");

  // On a phone set to take the speaker, that advice would be wrong and is not given.
  const over = x.beepAdvice(Object.assign({}, ip, { mode: "takeover", session: "playback" })).join(" ");
  a.doesNotMatch(over, /always be audible/);

  // A channel that never opened, and one the phone suspended, get their own advice.
  a.match(x.beepAdvice(Object.assign({}, ip, { ctx: "none" })).join(" "), /nothing has been tapped/);
  a.match(x.beepAdvice(Object.assign({}, ip, { ctx: "suspended" })).join(" "), /suspended/);

  // Nothing wrong that the app can see is its own answer, not silence.
  const ok = { ua: "Android Chrome", silent: false, canVibrate: true, vibrated: true,
    media: "played", tones: "running", ctx: "running", session: "unsupported" };
  a.match(x.beepAdvice(ok).join(" "), /came back fine/);
  a.equal(x.beepAdvice(ok).length, 1, "and it does not pile on advice that does not apply");
});

test("the Sound card offers the beep test and shows the result", () => {
  const x = app({ now: "2026-10-19" });
  x.view = "setup";
  const before = x.vSetup();
  a.match(before, /data-act="beeptest"/, "the button is there before any test");
  a.doesNotMatch(before, /data-act="beepcopy"/, "the report only appears once there is one");

  x.beepTest();
  const after = x.vSetup();
  a.match(after, /data-act="beepcopy"/, "with a way to send it on");
  a.match(after, /What the app saw/, "behind a disclosure");
  a.match(after, /channel (running|suspended)/, "with the raw facts in it");
  a.match(after, /session transient/);
});

test("the composed Operator week is exactly the week that used to be hardcoded", () => {
  const x = app({ now: "2026-10-19" });
  // Since 3.86 Black recommends its sessions. A week before plan.hicRecFrom keeps the
  // fixed rotation it was trained under, and that rotation must still be this literal.
  x.plan.hicRecFrom = "2099-01-05"; x.bump();
  const wk = x.weeks().find((w) => w.kind === "cycle" && w.w % 2 === 1);
  const ev = x.weeks().find((w) => w.kind === "cycle" && w.w % 2 === 0);

  // The literal that lived in dayPlanSlot before templates existed, verbatim.
  const was = (week, date) => {
    const SBP = ["squat", "bench", x.l3For(date)], SBD = ["squat", "bench", "dead"];
    return [
      { t: "lift", day: 1, lifts: SBP, acc: "mon", short: "Op 1" },
      { t: "hic", fmt: "map", short: "HIC" },
      { t: "lift", day: 2, lifts: SBP, acc: "wed", short: "Op 2" },
      { t: "hic", fmt: "anaerobic", short: "HIC" },
      { t: "lift", day: 3, lifts: SBD, acc: "fri", short: "Op 3" },
      { t: "hic", fmt: week.w % 2 ? "threshold" : "long", short: "HIC", note: "Swap to LISS if the week has been heavy." },
      { t: "off", short: "Off" },
    ];
  };
  for (const week of [wk, ev]) {
    for (let d = 0; d < 7; d++) {
      const date = x.addDays(week.monday, d);
      a.deepEqual(x.composeSlot(date, week, d), was(week, date)[d],
        `week ${week.w} slot ${d} is unchanged`);
    }
  }
});

test("a week puts the lifting days where the book puts them, then fills around them", () => {
  const x = app({ now: "2026-10-19" });

  // Operator trains on days 1, 3 and 5, which with Black's three sessions alternates.
  a.deepEqual(x.weekShape([0, 2, 4], 3), ["S", "C", "S", "C", "S", "C", "R"]);

  // Fighter is days 1 and 4. Three conditioning sessions still fit without touching.
  a.deepEqual(x.weekShape([0, 3], 3), ["S", "C", "R", "S", "C", "R", "C"]);

  // Zulu's days 1, 2, 4 and 5 are deliberately paired — A and B work different lifts —
  // so the layout honours the template rather than prising them apart. The third
  // conditioning session will not fit in what is left, so it rides on the first lifting
  // day: this is TB II's own "Black + Zulu" week, day for day.
  a.deepEqual(x.weekShape([0, 1, 3, 4], 2), ["S", "S", "C", "S", "S", "C", "R"]);
  a.deepEqual(x.weekShape([0, 1, 3, 4], 3), ["SC", "S", "C", "S", "S", "C", "R"]);

  // Riding along beats two conditioning days back to back, and the rest day is kept.
  a.deepEqual(x.weekShape([0, 3], 4), ["SC", "C", "R", "S", "C", "R", "C"]);
  a.deepEqual(x.weekShape([0, 2, 4], 4), ["SC", "C", "S", "C", "S", "C", "R"]);

  // A template naming a day outside the week is ignored rather than losing the week.
  a.deepEqual(x.weekShape([0, 9, -1, 3], 1), ["S", "C", "R", "S", "R", "R", "R"]);

  // With nothing to ride on, the rest day is spent rather than a session dropped.
  a.deepEqual(x.weekShape([], 7), ["C", "C", "C", "C", "C", "C", "C"]);

  // Whatever the counts, it is seven days and never loses a session.
  for (const slots of [[], [0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 2, 4, 6]]) {
    for (let c = 0; c <= 5; c++) {
      const sh = x.weekShape(slots, c);
      a.equal(sh.length, 7, `${slots}+${c} is a week`);
      a.equal(sh.filter((v) => v === "S" || v === "SC").length, slots.length,
        `${slots}+${c} keeps every lifting day`);
      a.equal(sh.filter((v) => v === "C" || v === "SC").length, c,
        `${slots}+${c} keeps every conditioning session`);
      for (const i of slots) a.ok(sh[i] === "S" || sh[i] === "SC",
        `${slots}+${c}: day ${i} is where the template says`);
      // A week with a slot to spare keeps a rest day.
      if (slots.length && 7 - slots.length > 1) {
        a.ok(sh.includes("R"), `${slots}+${c}: ${sh.join("|")} keeps a rest day`);
      }
      // Conditioning days only touch when there is nothing left to ride on.
      if (slots.length) for (let i = 1; i < 7; i++) {
        if (sh[i] === "C" && sh[i - 1] === "C") {
          a.ok(sh.filter((v) => v === "SC").length === slots.length,
            `${slots}+${c}: ${sh.join("|")} doubled up with a lifting day still free`);
        }
      }
    }
  }

  // The real one has no clash, checked the way the Move tool checks it.
  const kinds = [0, 1, 2, 3, 4, 5, 6].map((d) => {
    const date = x.addDays("2026-10-19", d);
    return x.sessKind(x.dayPlanSlot(date, d));
  });
  for (let i = 1; i < kinds.length; i++) a.equal(clashes(x, kinds[i], kinds[i - 1]), false,
    `${kinds[i - 1]} then ${kinds[i]}`);
});

test("an unknown template or protocol falls back rather than emptying the week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "nope"; x.plan.cproto = "also-nope"; x.bump();
  const dp = x.dayPlan("2026-10-19");
  a.equal(dp.t, "lift", "a plan naming a template this build does not have still trains");
  a.equal(dp.short, "Op 1");
  a.equal(x.stemplOf().name, "Operator");
  a.equal(x.cprotoOf().name, "Black");
});

test("a protocol can name its own sessions, which is what E and SE days need", () => {
  const x = app({ now: "2026-10-19" });
  // Stand in a protocol of the shape Green needs: a hard session, an endurance session
  // that is not a HIC, and a strength-endurance circuit. Registered rather than shipped,
  // so this is a test of the extension point, not of a protocol.
  x.CPROTO.scratch = {
    name: "Scratch", book: "test",
    sessions: () => [
      { t: "hic", fmt: "map" },
      { t: "hic", fmt: "liss", short: "E 45m", note: "Conversational." },
      { t: "se", circuits: 3, reps: 20, short: "SE 3×20" },
    ],
  };
  x.plan.cproto = "scratch"; x.bump();

  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays("2026-10-19", d), d));
  const byShort = Object.fromEntries(days.filter((p) => p.short).map((p) => [p.short, p]));

  a.ok(byShort["E 45m"], "a session's own label is kept, not overwritten with HIC");
  a.equal(byShort["E 45m"].fmt, "liss");
  a.equal(byShort["E 45m"].note, "Conversational.");
  a.ok(byShort["SE 3×20"], "and a circuit stays a circuit");
  a.equal(byShort["SE 3×20"].t, "se", "its day type is its own, not forced to hic");
  a.equal(byShort["SE 3×20"].circuits, 3);
  a.equal(byShort["HIC"].fmt, "map", "a session that names nothing still gets the default label");

  // Three lifting days and three conditioning, so the week is still the alternating one.
  a.deepEqual(days.map((p) => p.t), ["lift", "hic", "lift", "hic", "lift", "se", "off"]);

  delete x.CPROTO.scratch;
});

test("Fighter is two lifting days on the book's days, with its own wave", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "fighter"; x.bump();
  const mon = "2026-10-19";
  const week = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(mon, d), d));

  a.deepEqual(week.map((p) => p.t), ["lift", "hic", "off", "lift", "hic", "off", "hic"],
    "days 1 and 4 lift, as TB1's Fighter table has it");
  a.deepEqual(week.filter((p) => p.t === "lift").map((p) => p.short), ["Ftr 1", "Ftr 2"]);
  a.deepEqual(week[0].lifts, ["squat", "bench", x.l3For(mon)], "first day is the press cluster");
  a.deepEqual(week[3].lifts, ["squat", "bench", "dead"], "second is the deadlift one");

  // Its own accessory jobs, because two days have to cover what three did.
  a.equal(week[0].acc, "f1");
  a.equal(week[3].acc, "f2");
  const jobs = [...x.accSlots("f1"), ...x.accSlots("f2")];
  for (const k of ["pullup", "carry", "core", "biceps", "triceps"]) {
    a.ok(jobs.includes(k), `${k} still has a day to live on`);
  }

  // Fighter's wave: 3-4 sets, a three-week block run twice.
  const pct = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1).map((w) => x.wkRx(w).p);
  a.deepEqual(pct, [75, 80, 90, 75, 80, 90], "two three-week blocks, not Operator's six");
  const w1 = x.weeks().find((w) => w.kind === "cycle" && w.w === 1);
  a.equal(x.rx(w1, "squat", mon).s, 3);
  a.equal(x.rx(w1, "squat", mon).sMax, 4, "the book's 3-4 sets is the existing ceiling");

  // Switching back leaves Operator exactly as it was.
  x.plan.stempl = "operator"; x.bump();
  a.deepEqual(x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1).map((w) => x.wkRx(w).p),
    [70, 80, 90, 75, 85, 95]);
  a.equal(x.dayPlanSlot(mon, 0).short, "Op 1");
});

test("each template keeps its own wave, and editing one leaves the other alone", () => {
  const x = app({ now: "2026-10-19" });
  a.deepEqual(x.waveOf().map((w) => w.p), [70, 80, 90, 75, 85, 95], "Operator's");
  a.deepEqual(x.waveOf("fighter").map((w) => w.p), [75, 80, 90, 75, 80, 90], "Fighter's");

  x.plan.waves.operator[0].p = 65; x.bump();
  a.equal(x.waveOf()[0].p, 65, "an edit sticks");
  a.equal(x.waveOf("fighter")[0].p, 75, "and does not reach the other template");

  // An unknown template reads the default rather than an empty wave.
  a.deepEqual(x.waveOf("nope").map((w) => w.p), [65, 80, 90, 75, 85, 95]);
});

test("a week already trained keeps the programme it was trained under", () => {
  const x = app({ now: "2026-11-16" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  x.freezePast();
  const past = "2026-10-19";
  a.ok(x.plan.frozen[past], "the week is frozen");
  a.equal(x.plan.frozen[past].tpl, "operator", "stamped with the template it ran under");

  const before = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(past, d), d).short);
  // Saturday is Black's HIC-or-E slot (TB II p59), and with no history an E is due.
  a.deepEqual(before, ["Op 1", "HIC", "Op 2", "HIC", "Op 3", "E", "Off"]);

  // Switch programme now. History must not be rewritten into something never done.
  x.plan.stempl = "fighter"; x.bump();
  const after = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(past, d), d).short);
  a.deepEqual(after, before, "October is still the Operator week it was");

  // The week you are in is not history yet: a programme switch reaches it, the same way
  // a changed wave or a changed max does. Only weeks fully past are stamped and kept.
  a.equal(x.plan.frozen["2026-11-16"].soft, true, "the current week is held loosely");
  a.equal(x.plan.frozen["2026-11-16"].tpl, undefined, "and is not stamped with a programme");
  a.equal(x.dayPlanSlot("2026-11-16", 0).short, "Ftr 1", "so it follows the switch");

  // The weeks ahead are the new programme.
  const soon = x.weeks().find((w) => w.kind === "cycle" && w.monday > "2026-11-16");
  a.ok(soon, "there is a cycle week still to come");
  a.equal(x.plan.frozen[soon.monday], undefined, "not frozen, so it follows the plan");
  a.equal(x.dayPlanSlot(soon.monday, 0).short, "Ftr 1", "and from here on it is Fighter");
});

test("an edited wave moves under the template it was edited for", () => {
  const x = app({ now: "2026-10-19" });
  // The 1.75 shape: one global wave, no templates.
  delete x.plan.waves;
  x.plan.wave = [{ s: 5, r: 5, p: 70 }, { s: 5, r: 5, p: 80 }, { s: 5, r: 3, p: 90 }];
  x.plan.schema = 4; x.outbox = {}; x.bump();

  a.equal(x.migrate(), true);
  a.equal(x.plan.schema, x.SCHEMA);
  a.equal(x.plan.wave, undefined, "the global wave is gone");
  a.deepEqual(x.plan.waves.operator.map((w) => w.s), [5, 5, 5], "and is Operator's now");
  a.equal(x.waveOf()[0].s, 5, "which is what the app reads");
  a.deepEqual(x.waveOf("fighter").map((w) => w.p), [75, 80, 90, 75, 80, 90], "Fighter is untouched");
  a.ok("plan/main" in x.outbox, "and it is saved");

  // A three-week wave means three-week cycles, derived rather than hardcoded at six.
  a.equal(x.cycleWeeks(), 3);
  a.deepEqual(x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1).map((w) => w.w), [1, 2, 3]);
});

test("Zulu runs half the cluster at a time, four days a week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "zulu"; x.bump();
  const mon = "2026-10-19";
  const week = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(mon, d), d));

  // TB II's own Black + Zulu week, day for day: lift, lift, HIC, lift, lift, E, rest —
  // with the third conditioning session riding on day 1 after the barbell work.
  a.deepEqual(week.map((p) => p.t), ["lift", "lift", "hic", "lift", "lift", "hic", "off"]);
  a.equal(week[0].cardio, true, "day 1 carries a conditioning session too");
  a.equal(week[0].short, "Zulu A + HIC");
  a.ok(!week[1].cardio && !week[3].cardio && !week[4].cardio, "the other lifting days do not");

  // A session that carries a note keeps it when it rides along, because Green's
  // endurance days say what they are for and that is most of their value.
  x.CPROTO.noted = { name: "Noted", book: "test",
    sessions: () => [{ t: "hic", fmt: "liss", short: "E 60m", note: "Keep it conversational." },
                     { t: "hic", fmt: "map" }, { t: "hic", fmt: "map" }] };
  x.plan.cproto = "noted"; x.bump();
  const ride = x.dayPlanSlot(mon, 0);
  a.equal(ride.cardio, true);
  a.equal(ride.fmt, "liss", "the session's own format, not a default");
  a.equal(ride.short, "Zulu A + E 60m", "and its own label");
  a.equal(ride.condNote, "Keep it conversational.");
  x.sel = mon;
  a.match(x.sessionHtml(x.weekOf(mon), ride), /Keep it conversational/, "shown on the day");
  delete x.CPROTO.noted;
  x.plan.cproto = "black"; x.bump();

  // And it is a card you can actually log, after the barbell work rather than before.
  x.sel = mon;
  const h = x.sessionHtml(x.weekOf(mon), week[0]);
  a.match(h, /Then, conditioning/, "the day says what comes next");
  a.match(h, /Interval timer/, "with the session on it to run and log");
  a.ok(h.indexOf("Working weight") < h.indexOf("Then, conditioning"), "lifting first");

  // The default split is the book's: bench and squat against deadlift and the press.
  a.deepEqual(week[0].lifts, ["squat", "bench"], "A");
  a.deepEqual(week[1].lifts, ["dead", x.l3For(x.addDays(mon, 1))], "B");
  a.deepEqual(week[3].lifts, week[0].lifts, "and each half runs twice");
  a.deepEqual(week[4].lifts, week[1].lifts);

  // Its wave: one prescription a week, 4×3 on the heavy weeks.
  const pct = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1).map((w) => x.wkRx(w).p);
  a.deepEqual(pct, [70, 80, 90, 75, 85, 90]);
  a.equal(x.wkRx(x.weeks().find((w) => w.kind === "cycle" && w.w === 3)).s, 4);
});

test("Zulu's paired days are the template, not a clash", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "zulu"; x.bump();
  const mon = "2026-10-19";

  // A and B work different lifts, so back to back is the point of the template.
  a.equal(x.sessKind(x.dayPlanSlot(mon, 0)), "strengthA");
  a.equal(x.sessKind(x.dayPlanSlot(x.addDays(mon, 1), 1)), "strengthB");
  a.equal(clashes(x, "strengthA", "strengthB"), false, "different halves may touch");
  a.equal(clashes(x, "strengthA", "strengthA"), true, "the same half may not");
  a.deepEqual(orderIssues(x, mon, [0, 1, 2, 3, 4, 5, 6]), [], "so the week reads clean");

  // Moving a day so the same half lands twice running is still reported.
  const bad = orderIssues(x, mon, [0, 3, 2, 1, 4, 5, 6]);
  a.ok(bad.length, "two A days in a row is a clash");
  a.equal(kindName(bad[0].kind), "strength", "and is named in words, not as a code");

  // Operator is unaffected: its days are plain strength and still must not touch.
  x.plan.stempl = "operator"; x.bump();
  a.equal(x.sessKind(x.dayPlanSlot(mon, 0)), "strength");
  a.deepEqual(orderIssues(x, mon, [0, 1, 2, 3, 4, 5, 6]), []);
});

test("the two halves can be rearranged, and neither can be emptied", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "zulu"; x.bump();
  const mon = "2026-10-19";
  a.deepEqual(x.halvesOf(), { a: ["squat", "bench"], b: ["dead", "l3"] }, "the book's split");

  // Move the deadlift across.
  a.equal(x.setHalf("dead", "a"), true);
  a.deepEqual(x.halvesOf().a, ["squat", "bench", "dead"]);
  a.deepEqual(x.halvesOf().b, ["l3"]);
  a.deepEqual(x.dayPlanSlot(mon, 0).lifts, ["squat", "bench", "dead"], "and the day follows");

  // Drop a lift out of both halves entirely.
  a.equal(x.setHalf("bench", ""), true);
  a.deepEqual(x.halvesOf().a, ["squat", "dead"]);

  // But not the last one in a half: an empty half is not a session.
  a.equal(x.setHalf("l3", "a"), false, "that would leave B with nothing");
  a.deepEqual(x.halvesOf().b, ["l3"], "so nothing moved");
  a.equal(x.setHalf("l3", ""), false);

  // Stored halves are data, and data can be junk: an older build, a hand-edited export,
  // a lift that no longer exists. Neither case may produce a day with no lifts on it.
  x.plan.halves = { a: ["squat", "banana"], b: ["dead"] }; x.bump();
  a.deepEqual(x.halvesOf().a, ["squat"], "a lift the app does not track is dropped");
  a.deepEqual(x.dayPlanSlot(mon, 0).lifts, ["squat"]);

  x.plan.halves = { a: [], b: ["dead"] }; x.bump();
  a.deepEqual(x.halvesOf().a, ["squat", "bench"], "an emptied half falls back to the default");
  a.ok(x.dayPlanSlot(mon, 0).lifts.length, "so the day is never blank");

  x.plan.halves = { a: ["banana"], b: ["kiwi"] }; x.bump();
  a.deepEqual(x.halvesOf(), { a: ["squat", "bench"], b: ["dead", "l3"] }, "and nonsense falls back whole");

  x.plan.halves = {}; x.bump();
  a.equal(x.setHalf("nope", "a"), false, "a lift the app does not track");
  a.equal(x.setHalf("squat", "c"), false, "and there is no third half");

  // Setup offers it only for a template that splits.
  x.view = "setup";
  a.match(x.vSetup(), /data-act="half" data-k="squat"/);
  x.plan.stempl = "operator"; x.bump();
  a.doesNotMatch(x.vSetup(), /data-act="half"/, "Operator has nothing to split");
});

test("Green is endurance-led: easy days, a circuit, and a hard one every other week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "fighter"; x.plan.cproto = "green"; x.bump();
  const mon = "2026-10-19";
  const week = (m) => [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(m, d), d));
  const w = week(mon);

  // The shape TB II's Green guidelines ask for: two lifting days, three easy aerobic
  // sessions, one circuit, one rest day — and nothing riding along, because it fits.
  a.deepEqual(w.map((p) => p.t), ["lift", "hic", "hic", "lift", "hic", "se", "off"]);
  a.equal(w.filter((p) => p.fmt === "liss").length, 3, "three easy sessions");
  a.ok(!w.some((p) => p.ride), "all on their own days");

  // Two easy days may sit next to each other — Green's own template does exactly that.
  a.equal(x.sessKind(w[1]), "easy");
  a.deepEqual(orderIssues(x, mon, [0, 1, 2, 3, 4, 5, 6]), [], "and that is not a clash");

  // The hard session arrives on even weeks only.
  const odd = x.weeks().find((k) => k.kind === "cycle" && k.w % 2 === 1);
  const even = x.weeks().find((k) => k.kind === "cycle" && k.w % 2 === 0);
  a.ok(!week(odd.monday).some((p) => p.fmt === "map"), `week ${odd.w} has no HIC`);
  a.ok(week(even.monday).some((p) => p.fmt === "map"), `week ${even.w} has one`);

  // The circuits climb over a three-week block and start again.
  const reps = x.weeks().filter((k) => k.kind === "cycle" && k.cycle === 1)
    .map((k) => week(k.monday).find((p) => p.t === "se").reps);
  a.deepEqual(reps, [30, 40, 50, 30, 40, 50]);
});

test("Green's Progressive SE does no barbell work, whatever template is set", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "zulu"; x.plan.cproto = "greense"; x.bump();
  const mon = "2026-10-19";
  const w = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(mon, d), d));

  // The book's Progressive SE week, day for day: three circuits, three easy sessions,
  // one rest — and no maximal strength, which it is explicit about.
  a.deepEqual(w.map((p) => p.t), ["se", "hic", "se", "hic", "se", "hic", "off"]);
  a.ok(!w.some((p) => p.t === "lift"), "Zulu's lifting days are set aside");

  // Its rep table, straight off the book's grid.
  const byWeek = (n) => {
    const k = x.weeks().filter((y) => y.kind === "cycle")[n - 1];
    return [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(k.monday, d), d))
      .filter((p) => p.t === "se").map((p) => p.circuits + "x" + p.reps);
  };
  a.deepEqual(byWeek(1), ["3x30", "3x30", "2x35"]);
  a.deepEqual(byWeek(2), ["3x40", "3x40", "2x45"]);
  a.deepEqual(byWeek(3), ["3x50", "3x50", "2x50"]);

  // Setup says the barbell work is parked rather than silently vanishing.
  x.view = "setup";
  a.match(x.vSetup(), /does no barbell work at all/);
  a.doesNotMatch(x.vSetup(), /data-act="half"/, "and the Zulu halves editor is out of the way");

  // Switching off it brings the lifting back.
  x.plan.cproto = "black"; x.bump();
  a.equal(x.dayPlanSlot(mon, 0).t, "lift");
});

test("a circuit that rides on a lifting day is drawn as a circuit, not a bike session", () => {
  const x = app({ now: "2026-10-19" });
  // Four lifting days and a protocol whose only session is a circuit: it has to ride.
  x.plan.stempl = "zulu"; x.bump();
  x.CPROTO.allse = { name: "All SE", book: "test",
    sessions: () => [{ t: "se", circuits: 3, reps: 20, short: "SE 3×20" },
                     { t: "se", circuits: 3, reps: 20, short: "SE 3×20" },
                     { t: "se", circuits: 2, reps: 25, short: "SE 2×25" },
                     { t: "se", circuits: 2, reps: 25, short: "SE 2×25" }] };
  x.plan.cproto = "allse"; x.bump();
  const mon = "2026-10-19";
  const d0 = x.dayPlanSlot(mon, 0);

  a.equal(d0.t, "lift", "still a lifting day");
  a.equal(d0.ride, "se", "with a circuit on it");
  a.equal(d0.circuits, 3);
  a.equal(d0.reps, 20);
  a.ok(!d0.cardio, "and it is not a conditioning-machine session");

  x.sel = mon;
  const h = x.sessionHtml(x.weekOf(mon), d0);
  a.match(h, /Then, conditioning/);
  a.doesNotMatch(h, /Interval timer/, "a circuit gets no interval timer");
  a.ok(h.indexOf("Working weight") < h.indexOf("Then, conditioning"), "lifting first");

  delete x.CPROTO.allse;
});

test("Tactical Barbell III's Base Building is six weeks of SE and E, and nothing else", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.inserts = { "2026-10-19": "bb" }; x.plan.bbVer = { "2026-10-19": "mass" }; x.bump();

  const bb = x.weeks().filter((w) => w.kind === "bb");
  a.equal(bb.length, 6, "six weeks, not TB II's eight");
  a.match(x.weekTitle(bb[0]).t, /Week 1 of 6/, "and the header counts to six");
  a.equal(x.bbLen("mass"), 6);
  a.equal(x.bbLen("standard"), 8, "TB II's is untouched");
  a.equal(x.bbLen("strength"), 8);
  a.equal(x.bbLen(undefined), 8, "and an unset version is the standard one");

  const day = (wk, d) => x.dayPlanSlot(x.addDays(wk.monday, d), d);
  for (const wk of bb) {
    const ds = [0, 1, 2, 3, 4, 5, 6].map((d) => day(wk, d));
    a.deepEqual(ds.map((p) => p.t), ["se", "hic", "se", "hic", "se", "hic", "off"], `week ${wk.w} shape`);
    a.ok(ds.filter((p) => p.t === "hic").every((p) => p.fmt === "liss" && p.eMin === 30 && p.eMax === 30),
      `week ${wk.w}: E is thirty minutes exactly, which the book means as a cap`);
    // No barbell strength week, no HIC, no recovery day: the three things TB II has.
    a.ok(!ds.some((p) => p.bbLift || p.bbHic || p.recovery), `week ${wk.w} has none of TB II's furniture`);
    a.equal(wk.rx, null, `week ${wk.w} takes no wave prescription, having no lifting day`);
  }

  // The book's SE table: reps climb inside the week, loads step up at week four.
  const pct = bb.map((wk) => [0, 2, 4].map((d) => day(wk, d).pct));
  const reps = bb.map((wk) => [0, 2, 4].map((d) => day(wk, d).reps));
  a.deepEqual(reps, Array(6).fill([10, 20, 30]), "ten, twenty, thirty, every week");
  a.deepEqual(pct, [[15, 20, 25], [15, 20, 25], [15, 20, 25], [20, 25, 30], [20, 25, 30], [20, 25, 30]]);
  a.ok(bb.every((wk) => [0, 2, 4].every((d) => day(wk, d).circuits === 3)), "three sets throughout");

  // The percentage reaches the card, because a range to guess at is not what this is.
  const d0 = x.addDays(bb[3].monday, 4); x.sel = d0; x.bump();
  const card = x.seCard(day(bb[3], 4));
  a.match(card, /3 circuits × 30 reps @ 30%/);
  a.match(card, /<b>30% of your one-rep max<\/b>/);
  a.ok(!/roughly 15–30%/.test(card), "the generic range gives way to the block's own number");
  // TB II's block has no percentage, so it keeps the range.
  x.plan.bbVer = { "2026-10-19": "standard" }; x.bump();
  const std = x.weeks().filter((w) => w.kind === "bb");
  a.equal(std.length, 8);
  a.equal(x.dayPlanSlot(std[0].monday, 0).pct, null, "TB II prescribes no percentage");

  // And the block hands back to the cycle after six weeks rather than eight.
  x.plan.bbVer = { "2026-10-19": "mass" }; x.bump();
  const after = x.weeks().filter((w) => w.kind !== "bb")[0];
  a.equal(after.kind, "cycle"); a.equal(after.w, 1);
  a.equal(x.weeks()[6].kind, "cycle", "week seven is the program again");
});

test("3-1-3-1 puts a recovery week after every third training week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.plan.testEvery = 0; x.bump();
  const shape = () => x.weeks().slice(0, 8).map((w) => w.kind === "cycle" ? "w" + w.w : w.kind);

  a.deepEqual(shape(), ["w1", "w2", "w3", "w4", "w5", "w6", "w1", "w2"], "off by default");
  x.plan.recovery313 = true; x.bump();
  a.deepEqual(shape(), ["w1", "w2", "w3", "recovery", "w4", "w5", "w6", "recovery"],
    "six training weeks now take eight, which the book says is the point");
  a.equal(x.weeks()[8].kind, "cycle", "and then the next block starts");
  a.equal(x.weeks()[8].w, 1);

  // The recovery weeks are the back-off, so a scheduled deload on top is suppressed.
  x.plan.deloadEvery = 1; x.bump();
  a.equal(x.weeks().filter((w) => w.kind === "deload").length, 0, "no deload while this is on");
  x.plan.recovery313 = false; x.bump();
  a.ok(x.weeks().filter((w) => w.kind === "deload").length > 0, "and it comes back when this is off");
  x.plan.recovery313 = true; x.plan.deloadEvery = 0; x.bump();

  // What a recovery week is: no barbells, no HIC, two easy sessions, nothing else.
  const r = x.weeks().find((w) => w.kind === "recovery");
  a.equal(x.weekTitle(r).chip, "No barbells, no HIC");
  const ds = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(r.monday, d), d));
  a.ok(!ds.some((p) => p.t === "lift"), "no barbells");
  const cond = ds.filter((p) => p.t === "hic");
  a.equal(cond.length, 2, "two sessions, which is the book's cap");
  a.ok(cond.every((p) => p.fmt === "liss"), "and no HIC among them");
  a.ok(ds.every((p) => p.recovery), "every day knows what week it is in");
  a.ok(!x.weekHasPlyo(r), "and no plyos either, since the point is to recharge the CNS");
});

test("the in-block check is offered only where the book puts it", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.testEvery = 0; x.plan.recovery313 = true; x.bump();

  const flagged = [];
  for (const wk of x.weeks().filter((w) => w.kind === "cycle").slice(0, 6))
    for (let i = 0; i < 7; i++) { const d = x.addDays(wk.monday, i); if (x.inBlockCheck(d)) flagged.push([wk.w, i]) }
  a.deepEqual(flagged, [[3, 4], [6, 4]], "the last lifting day of the weeks a recovery week follows");

  // It is tied to the recovery weeks, so it is silent without them.
  x.plan.recovery313 = false; x.bump();
  a.equal(x.weeks().filter((w) => w.kind === "cycle").slice(0, 6)
    .some((wk) => [0, 1, 2, 3, 4, 5, 6].some((i) => x.inBlockCheck(x.addDays(wk.monday, i)))), false);

  x.plan.recovery313 = true; x.bump();
  const wk3 = x.weeks().filter((w) => w.kind === "cycle")[2];
  const d = x.addDays(wk3.monday, 4); x.sel = d; x.bump();
  const h = x.banners(wk3, x.dayPlanSlot(d, 4));
  a.match(h, /Last lifting day before a recovery week/);
  a.match(h, /heavy-ish single above 95%, or a rep max/);
});

test("Old Warhorse walks its four blocks down the book's volume table", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.stempl = "warhorse"; x.plan.testEvery = 0; x.bump();

  a.equal(x.STEMPL.warhorse.book, "Ageless Athlete");
  a.deepEqual(x.OW_BLOCKS.map((b) => [b.s, b.sMax]), [[5, 10], [4, 8], [4, 5], [3, 4]],
    "high, moderate, moderate, low");
  a.deepEqual(x.OW_BLOCKS.map((b) => b.ia), [true, true, false, false],
    "I/A for the light blocks, Standard Operator once it gets heavy");

  // The percentages stay Operator's; only the volume moves block to block.
  const first = (c) => { const wk = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === c)[0];
    return x.rx(wk, "squat", x.addDays(wk.monday, 0)) };
  for (let c = 1; c <= 4; c++) {
    const r = first(c), b = x.OW_BLOCKS[c - 1];
    a.equal(r.p, x.STEMPL.operator.wave[0].p, `block ${c} keeps Operator's percentage`);
    a.equal(r.s, b.s, `block ${c} sets`);
    a.equal(r.sMax, b.sMax, `block ${c} ceiling`);
    a.match(r.note, new RegExp("Block " + c + " of 4"), `block ${c} says where you are`);
  }
  a.equal(first(5).sMax, 10, "and block five starts the four over");
  // The training-max step is a judgment call in the book, so the app prompts rather
  // than inventing a number.
  a.match(first(2).note, /2 to 5%/);
  a.match(first(4).note, /3-rep max at 100 to 107%/);
});

test("Back Break works up to a best set rather than off a percentage", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();

  for (const [t, k, reps, down] of [["backsquat", "squat", [6, 5, 3], 3], ["backdead", "dead", [5, 4, 3], 2]]) {
    x.plan.stempl = t; x.bump();
    const wks = x.weeks().filter((w) => w.kind === "cycle");
    const lift = [0, 1, 2, 3, 4, 5, 6].map((i) => x.dayPlanSlot(x.addDays(wks[0].monday, i), i)).filter((p) => p.t === "lift");
    a.equal(lift.length, 3, t + ": three days, Operator's");
    a.equal(lift.filter((p) => p.lifts.includes(k)).length, 1, t + ": the lower-body lift runs once a week");
    a.ok(lift[2].lifts.includes(k), t + ": on the last day of the week");

    // Three weeks of top sets, run twice over the six-week block.
    for (let w = 0; w < 6; w++) {
      const wk = wks[w], d = x.addDays(wk.monday, 4), r = x.rx(wk, k, d);
      a.equal(r.top, true, `${t} week ${w + 1} is a top set`);
      a.equal(r.r, reps[w % 3], `${t} week ${w + 1} reps`);
      a.equal(r.down, down, `${t} down sets`);
      a.equal(r.downPct, [80, 85, 90][w % 3], `${t} week ${w + 1} down-set percentage`);
      // Upper body is untouched: it runs Operator's wave as the book says.
      a.equal(x.rx(wk, "bench", d).p, x.STEMPL.operator.wave[w].p, `${t} week ${w + 1} bench`);
      a.ok(!x.rx(wk, "bench", d).top, "and the bench is not a top-set lift");
    }

    // The card has to say so, because there is no percentage to work from.
    const wk = wks[0], d = x.addDays(wk.monday, 4); x.sel = d; x.bump();
    const card = x.liftCard(wk, k, x.dayPlanSlot(d, 4));
    a.match(card, new RegExp("Best " + reps[0] + " of the day"), t + ": the header");
    a.match(card, new RegExp("Work up to your best " + reps[0] + " for today"), t + ": the instruction");
    a.match(card, new RegExp("at 80% of what you just lifted"), t + ": the down sets are off today's set");
    a.ok(!/@ \d+%/.test(card.split("</span></div>")[0]), t + ": and no percentage of a 1RM in the header");
  }
});

test("the Ageless Athlete preset writes settings rather than hiding a mode", () => {
  const x = app({ now: "2026-10-19" });
  a.equal(x.agelessOn(), false);
  x.mutatePlan(x.agelessPreset); x.bump();
  a.equal(x.agelessOn(), true);
  a.equal(x.plan.recovery313, true, "recovery weeks on");
  a.equal(x.plan.basis, "tm", "training max rather than a true 1RM");
  a.equal(x.plan.tmPct, 90);
  a.equal(+x.plan.deloadEvery, 0, "and no scheduled deload, because the recovery weeks are it");

  // Every one of them is an ordinary setting, so undoing one undoes the preset.
  x.plan.recovery313 = false; x.bump();
  a.equal(x.agelessOn(), false, "nothing is locked in");
  a.match(x.vSetup(), /Set all three/, "and Setup offers it again");

  // A training max already lower than 90% is not raised to it.
  x.plan.tmPct = 85; x.mutatePlan(x.agelessPreset); x.bump();
  a.equal(x.plan.tmPct, 85, "a more conservative setting of your own survives");
});

test("TB III's named conditioning sessions are the ones the book provides", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.plan.cproto = "massgreen"; x.bump();

  for (const f of ["predator", "sprints", "reset20", "hillsprint"]) {
    a.ok(x.HIC[f], f + " is a format");
    a.ok(x.IV[f], f + " can be run on the timer");
    const segs = x.ivSegments(f, { ...x.ivOpts("2026-10-20", f), warm: false, cool: false });
    a.ok(segs.length > 2, f + " builds a session");
    a.ok(segs.some((g) => g.k === "work"), f + " has work in it");
  }

  // The Black sessions are short and maximal, so the rests are long on purpose.
  a.equal(x.IV.reset20.work, 20); a.ok(x.IV.reset20.rest >= 120, "two to five minutes between efforts");
  a.deepEqual(x.IV.reset20.rounds, [3, 5]);
  a.deepEqual(x.IV.sprints.rounds, [5, 10]);
  a.deepEqual(x.IV.hillsprint.rounds, [3, 10]);

  // Endurance Predator is the same shape as a FOBBIT, and runs on the same machinery
  // with its own spec rather than a second copy of it.
  const o = x.ivOpts("2026-10-20", "predator");
  a.equal(o.count, "total"); a.equal(o.every, 300, "a sprint every five to ten minutes");
  a.equal(x.specEveryLabel(x.IV.predator), "5 min to 10 min");
  a.deepEqual(o.bouts.map((b) => b.name), ["Sprint 50 to 100 m"]);
  a.equal(o.mins, 45);
  a.equal(o.isE, true, "and at 45 minutes it is an E, which is what the book calls it");
  a.equal(x.hicWasHard({ f: "predator", min: 45 }), false, "so it does not eat a hard day");
  a.equal(x.hicWasHard({ f: "sprints", min: 20 }), true, "a Black session does");

  // It must not borrow the FOBBIT picker just because it reports no distance.
  x.sel = "2026-10-20";
  x.seed({ "2026-10-20": { date: "2026-10-20", hic: { format: "predator", mod: "run" } } }); x.bump();
  const card = x.hicCard({ t: "hic", fmt: "predator" }, "");
  a.ok(!/data-act-fob/.test(card), "no FOBBIT picker on a session that is not a FOBBIT");
  a.ok(!/Pick which FOBBIT/.test(card), "and no invitation to pick one");
  a.match(card, /Hold an easy aerobic base/, "but it still explains the shape");
});

test("TB III's Green and Black protocols respect the book's own limits", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false;

  // Green: no more than three a week, all of them easy, none of them intervals.
  x.plan.stempl = "mass"; x.plan.cproto = "massgreen"; x.bump();
  const g = x.CPROTO.massgreen.sessions({ w: 1 });
  a.equal(g.length, 3, "three, which is the book's cap");
  a.ok(g.every((p) => p.t === "hic"), "all conditioning");
  a.ok(g.every((p) => p.fmt === "liss" || p.fmt === "predator"), "nothing lactic in Green");
  a.ok(g.some((p) => p.mod === "ruck"), "one of them is the ruck");

  // Black: no more than two, and both must stay off lifting days.
  x.plan.cproto = "massblack";
  for (const t of ["specalpha", "specbravo"]) {
    x.plan.stempl = t; x.bump();
    a.equal(x.CPROTO.massblack.sessions({ w: 1 }).length, 2, "two, which is the book's cap");
    const w = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(mon, d), d));
    const cond = w.filter((p) => p.t === "hic");
    a.equal(cond.length, 2, t + ": both scheduled");
    a.ok(!w.some((p) => p.t === "lift" && p.ride), t + ": and neither rides along on a lifting day, which the book forbids");
    a.ok(cond.every((p) => ["sprints", "reset20", "hillsprint"].includes(p.fmt)), t + ": Black sessions only");
  }

  // The second Black session alternates, so both of the book's options get used.
  const seen = new Set();
  for (let w = 1; w <= 4; w++) seen.add(x.CPROTO.massblack.sessions({ w })[1].fmt);
  a.deepEqual([...seen].sort(), ["hillsprint", "reset20"], "RESET-20 and Hill Sprints take turns");
});

test("the Mass template's own layout does not read as a clash", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.stempl = "mass"; x.bump();

  // The book puts the deadlift day straight after day 5. Those are different sessions,
  // so the adjacency rule has to see them as different -- it used to warn about the
  // template's own table, on every protocol.
  const w = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(mon, d), d)).filter((p) => p.t === "lift");
  a.equal(w.length, 4, "four lifting days in a non-peak week");
  a.deepEqual(w.map((p) => p.half), ["a", "a", "a", "b"], "three main days and the deadlift day");
  for (const c of Object.keys(x.CPROTO)) {
    x.plan.cproto = c; x.bump();
    a.deepEqual(orderIssues(x, mon, [0, 1, 2, 3, 4, 5, 6]), [], "mass + " + c);
  }
});

test("TB III's bridge week is a week off, with testing offered rather than imposed", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.inserts = { "2026-11-16": "bridge3" }; x.bump();

  const wk = x.weeks().find((w) => w.kind === "bridge3");
  a.ok(wk, "it can be inserted like any other week");
  a.match(x.weekTitle(wk).t, /Bridge week · TB III/);
  a.equal(x.weekTitle(wk).chip, "A week off");

  const ds = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(wk.monday, d), d));
  a.deepEqual(ds.map((p) => p.t), ["off", "off", "off", "test", "test", "off", "off"],
    "light days, two optional test days on 4 and 5, rest");
  a.ok(ds.every((p) => p.bridge3), "every day knows which week it is in");

  // No training. The book bans weights, HIC and E for the week.
  a.ok(!ds.some((p) => p.t === "lift" || p.t === "hic" || p.t === "se"), "nothing to train");
  for (const p of ds.filter((q) => q.short === "Light")) {
    a.match(p.note, /Light activity only/);
    a.match(p.note, /No weights, no HIC, no E/);
  }
  // The test days say outright that they are optional, because the book does.
  for (const p of ds.filter((q) => q.t === "test")) a.match(p.note, /[Oo]ptional/);
  a.deepEqual(ds[3].lifts, ["squat", "bench"]);
  a.ok(ds[4].lifts.includes("dead"), "and the rest of the cluster on day 5");
  a.equal(ds[4].apply, true, "day 5 is where new maxes get applied");

  // It is one week, inserted, and the program picks up straight after.
  a.equal(x.weeks().filter((w) => w.kind === "bridge3").length, 1);
  a.equal(x.weeks().find((w) => w.monday > wk.monday).kind, "cycle");

  // And it is distinct from the app's own calibration bridge, which is not the book's.
  x.plan.inserts = {}; x.plan.bridge = true; x.bump();
  const own = x.weeks().find((w) => w.kind === "bridge");
  a.ok(own && own.kind !== "bridge3", "two different weeks, not one renamed");
  a.match(x.weekTitle(own).chip, /Calibration/);
});

test("the book's own SE cluster for the TB III block is on offer", () => {
  const x = app({ now: "2026-10-19" });
  a.ok(x.SE_CLUSTERS.mass, "a cluster for it");
  a.deepEqual(x.SE_CLUSTERS.mass.ex, ["Bench press", "Squat", "Romanian deadlift", "Abs"],
    "the General Mass lifts, with the RDL standing in for the deadlift");
  a.match(x.SE_CLUSTERS.mass.note, /conventional deadlift/, "and it says why the deadlift is not in it");
});

test("Specificity Alpha is half maximal strength and half hypertrophy, on the book's table", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.stempl = "specalpha"; x.plan.cproto = "black"; x.bump();

  a.equal(x.cycleWeeks(), 3, "a Specificity block is three weeks");
  const wks = x.weeks().filter((w) => w.kind === "cycle").slice(0, 4);
  const lift = (wk) => [0, 1, 2, 3, 4, 5, 6].map((i) => [i, x.dayPlanSlot(x.addDays(wk.monday, i), i)])
    .filter(([, p]) => p.t === "lift");

  // Days 1, 2, 4 and 5, which is what the book's table shows.
  a.deepEqual(lift(wks[0]).map(([i]) => i), [0, 1, 3, 4]);
  a.deepEqual(lift(wks[0]).map(([, p]) => p.short.replace(/ \+ .*/, "")), ["Spec MS", "Spec H1", "Spec MS", "Spec H2"]);

  // MS days: bench, squat, deadlift. H days: no barbell work at all, just the cluster.
  const [ms1, h1, ms2, h2] = lift(wks[0]).map(([, p]) => p);
  a.deepEqual(ms1.lifts, ["bench", "squat", "dead"], "the standard MS cluster, in the book's order");
  a.deepEqual(ms2.lifts, ["bench", "squat", "dead"]);
  a.deepEqual(h1.lifts, [], "a hypertrophy day has no barbell prescription");
  a.equal(h1.acc, "sp1", "its session is the first half of the H cluster");
  a.equal(h2.acc, "sp2", "and the second half on the other day");
  a.ok(!ms1.acc, "the MS days carry no supplementary work in Alpha");

  // The three-week wave, read off the book's table: 3x6/75, 3x5/80, 3x3/85.
  const want = [[3, 6, 75], [3, 5, 80], [3, 3, 85]];
  const wantDL = [[1, 5, 75], [1, 4, 80], [1, 3, 85]];
  for (let w = 0; w < 3; w++) {
    const wk = wks[w], [i] = lift(wk)[0], d = x.addDays(wk.monday, i);
    for (const k of ["bench", "squat"]) {
      const r = x.rx(wk, k, d);
      a.deepEqual([r.s, r.r, r.p], want[w], `week ${w + 1} ${k}`);
    }
    // The deadlift has its own programming in this block: one work set per session.
    const dl = x.rx(wk, "dead", d);
    a.deepEqual([dl.s, dl.r, dl.p], wantDL[w], `week ${w + 1} deadlift is one work set`);
    // And the H cluster's own numbers.
    a.deepEqual([x.accRxFor(wk).s, x.accRxFor(wk).r, x.accRxFor(wk).p], [[4, 12, 65], [4, 10, 70], [4, 8, 75]][w]);
  }
  // Week four starts the block again rather than running off the end of the table.
  const wk4 = wks[3], d4 = x.addDays(wk4.monday, 0);
  a.deepEqual([x.rx(wk4, "bench", d4).s, x.rx(wk4, "bench", d4).r, x.rx(wk4, "bench", d4).p], [3, 6, 75]);
});

test("Specificity Bravo drops the barbell work and runs its back half heavier", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.stempl = "specbravo"; x.plan.cproto = "black"; x.bump();

  const wks = x.weeks().filter((w) => w.kind === "cycle").slice(0, 3);
  const days = (wk) => [0, 1, 2, 3, 4, 5, 6].map((i) => x.dayPlanSlot(x.addDays(wk.monday, i), i)).filter((p) => p.t === "lift");

  const ds = days(wks[0]);
  a.equal(ds.length, 4, "four days a week");
  a.ok(ds.every((p) => !(p.lifts || []).length), "and not one of them lifts a barbell, which is the point");
  a.deepEqual(ds.map((p) => p.acc), ["sp1", "sp2", "sp1", "sp2"], "each half trained twice a week");

  // The book's table: 50/55, 60/65, 70/75, four to five sets throughout.
  const want = [[12, 50, 55], [10, 60, 65], [8, 70, 75]];
  for (let w = 0; w < 3; w++) {
    const wk = wks[w], [reps, early, late] = want[w];
    const got = days(wk).map((p) => x.accRxFor(wk, p.day));
    a.deepEqual(got.map((r) => r.r), [reps, reps, reps, reps], `week ${w + 1} reps`);
    a.deepEqual(got.map((r) => r.p), [early, early, late, late], `week ${w + 1} runs the back half five percent heavier`);
    a.ok(got.every((r) => r.s === 4 && r.sMax === 5), "four to five sets, the ceiling being yours to take");
  }

  // The day card has to show the ceiling, or the prescription silently loses the "to 5".
  const d = x.addDays(wks[0].monday, 3); x.sel = d; x.bump();
  const card = x.accCard(wks[0], x.dayPlanSlot(d, 3));
  a.match(card, /4–5 × 12 @ 55%/, "the set ceiling and the heavier back half both reach the card");
  a.match(card, /4 or 5 sets of 12/);
});

test("a Specificity hypertrophy day is a session even though it lifts no barbell", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.cproto = "black";

  for (const t of ["specalpha", "specbravo"]) {
    x.plan.stempl = t; x.bump();
    const d = x.addDays("2026-10-19", 1); x.sel = d; x.bump();
    const wk = x.weekOf(d), dp = x.dayPlanSlot(d, 1);
    a.equal(dp.t, "lift", t + ": it is a training day");
    a.deepEqual(dp.lifts, [], t + ": with no barbell lifts");
    a.ok(x.accSlots(dp.acc).length >= 4, t + ": and a cluster to work through");
    const card = x.accCard(wk, dp);
    a.match(card, /Supplementary/, t + ": the card prescribes it rather than calling it optional");
    a.ok(!/No accessory slots/.test(card), t + ": and it is not empty");
    // The session view renders without a single liftCard, which is the part most likely
    // to assume a lifting day has lifts.
    a.ok(x.sessionHtml(wk, dp).length > 200, t + ": the day still renders");
  }

  // Two training days back to back is the book's layout, so it must not read as a clash.
  for (const t of ["specalpha", "specbravo"]) {
    x.plan.stempl = t; x.bump();
    a.deepEqual(orderIssues(x, "2026-10-19", [0, 1, 2, 3, 4, 5, 6]), [], t + " has no clash");
  }
});

test("Setup counts a template's days even when they depend on the week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "mass"; x.bump();
  const h = x.vSetup();
  // `days` is a function on Mass and Grey Man, so reading `.length` off it gave the
  // function's arity -- every one of them listed as a one-day template.
  for (const [k, n] of [["operator", 3], ["mass", 4], ["greyman", 3], ["specalpha", 4], ["specbravo", 4]]) {
    a.match(h, new RegExp(`<option value="${k}"[^>]*>[^<]*· ${n} days?`), `${k} is listed as ${n} days`);
    a.equal(x.tplDays(x.STEMPL[k], { w: 1 }).length, n);
  }
  a.ok(!/· 1 day ·/.test(h), "and nothing claims to be a one-day template");
});

test("every template and protocol pairing gives a legal week", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  // Start the plan here, so every template is in week 1 of a cycle and showing its
  // fullest week. Without this the matrix ran against a plan that had not begun, Mass
  // never reached its four-day layout, and a clash in it went unseen.
  x.plan.startMonday = mon; x.plan.bridge = false;
  for (const t of Object.keys(x.STEMPL)) for (const c of Object.keys(x.CPROTO)) {
    x.plan.stempl = t; x.plan.cproto = c; x.bump();
    a.equal(x.weekOf(mon).kind, "cycle", `${t} + ${c}: a real training week`);
    const w = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(mon, d), d));
    const tag = `${t} + ${c}`;

    a.equal(w.length, 7, tag);
    a.ok(w.some((p) => p.t === "off"), `${tag} keeps a rest day`);
    // A lifting day must have something to do. Usually that is barbell lifts; on a
    // Specificity hypertrophy day the whole session is the cluster, so an accessory
    // day counts. What is banned is a training day with neither.
    a.ok(!w.some((p) => p.t === "lift" && !(p.lifts || []).length && !p.acc), `${tag}: no empty lifting day`);
    // Every session the protocol asked for is somewhere, on its own day or riding along.
    const want = x.CPROTO[c].sessions({ w: 1 }).length;
    const got = w.filter((p) => p.t === "hic" || p.t === "se" || p.ride).length;
    a.equal(got, want, `${tag} keeps all ${want} conditioning sessions`);
    // And nothing the Move tool would call a clash.
    a.deepEqual(orderIssues(x, mon, [0, 1, 2, 3, 4, 5, 6]), [], `${tag} has no clash`);
  }
});

test("a stale phone cannot overwrite the server just by migrating", () => {
  const x = app({ now: "2026-10-12" });
  // Exactly what happened on 2026-10-12: a device still holding a 30 September plan
  // opened the build that bumped the schema, and uploaded it over eight days of newer
  // prescription. The maxes are the real ones, before and after the bridge week.
  const stale = { schema: 4, startMonday: "2026-09-28", bridge: true,
    maxes: { squat: null, bench: null, pull: 170, ohp: 135, wpu: null, dead: null } };
  const fresh = { schema: 4, startMonday: "2026-09-28", bridge: true,
    maxes: { squat: 255, bench: 235, pull: 165, ohp: 135, wpu: null, dead: 315 } };

  // Boot the way the app boots: off the phone's cached copy. It migrates so the screen
  // is right...
  x.dom.store["ob.cache"] = JSON.stringify({ plan: stale, logs: {}, programs: {} });
  x.outbox = {}; x.plan = x.clone(x.DEF); x.bump();
  a.equal(x.loadLocal(), true, "the cache is loaded");
  a.equal(x.plan.schema, x.SCHEMA);
  // ...but nothing is queued, so it has not claimed the right to win.
  a.deepEqual(Object.keys(x.outbox), [], "and nothing is queued off a cache alone");
  a.equal(x.pending("plan/main"), false);

  // The server answers with the newer plan, which is therefore adopted.
  x.applyState({ plan: fresh, logs: {}, programs: {} });
  a.equal(x.plan.maxes.squat, 255, "the server's maxes survive");
  a.equal(x.plan.maxes.bench, 235);
  a.equal(x.plan.maxes.dead, 315);
  a.equal(x.plan.schema, x.SCHEMA, "and the adopted plan is migrated in turn");
  a.ok("plan/main" in x.outbox, "now it is written back, carrying the right numbers");
  a.equal(JSON.parse(JSON.stringify(x.outbox["plan/main"])).maxes.squat, 255,
    "what goes up is the server's plan, not the phone's");
});

test("an unsent edit still beats the server, which is the point of pending", () => {
  const x = app({ now: "2026-10-12" });
  const server = { schema: x.SCHEMA, maxes: { squat: 255, bench: 235, pull: 165, ohp: 135, wpu: null, dead: 315 } };
  x.plan = x.deepMerge(x.clone(x.DEF), server);
  x.outbox = {}; x.bump();

  // A real change made on this phone and not yet sent.
  x.setPlan("maxes.squat", 275);
  a.equal(x.pending("plan/main"), true, "it is queued");

  // The server's older copy must not wipe it.
  x.applyState({ plan: server, logs: {}, programs: {} });
  a.equal(x.plan.maxes.squat, 275, "the edit you made here is kept");
});

test("the week you were in gets its stamp once it has passed", () => {
  // Monday of cycle 1 week 2, the shape a real account was found in.
  const x = app({ now: "2026-10-12" });
  x.plan.startMonday = "2026-09-28"; x.plan.bridge = true; x.bump();
  x.freezePast();

  const w2 = x.plan.frozen["2026-10-12"];
  a.equal(w2.soft, true, "the week under way is held loosely");
  a.equal(w2.rx, undefined, "so its numbers still follow the plan");
  a.equal(w2.tpl, undefined);

  // Freezing is idempotent: nothing to write on a second pass, or every render would
  // queue one and the app would talk to the server forever.
  a.equal(x.freezePast(), false, "a second pass finds nothing to do");
  a.equal(x.plan.frozen["2026-10-12"].soft, true, "and the current week is still loose");

  const w1 = x.plan.frozen["2026-10-05"];
  a.ok(w1 && !w1.soft, "last week is history");
  a.ok(w1.rx, "and carries the prescription it was trained at");
  a.equal(w1.tpl, "operator", "and the programme it was trained under");

  // Roll on a week. The week that was current has now passed and must gain its stamp —
  // it used to only have `soft` removed, and went on following whatever the plan said.
  x.setToday("2026-10-19");
  x.bump();
  a.equal(x.freezePast(), true, "there is something to write");
  const was = x.plan.frozen["2026-10-12"];
  a.equal(was.soft, undefined, "no longer loose");
  a.ok(was.rx, "it now carries its own prescription");
  a.equal(was.tpl, "operator");
  a.equal(was.cpr, "black");
  a.ok(was.l3, "and which Lift 3 each session used");
  a.equal(was.w, 2, "while keeping what it always was");
  a.equal(was.cycle, 1);

  // Which means changing the plan now cannot rewrite it.
  const before = JSON.stringify(x.plan.frozen["2026-10-12"].rx);
  x.plan.waves.operator[1] = { s: 9, r: 9, p: 99 };
  x.plan.stempl = "fighter"; x.bump();
  a.equal(JSON.stringify(x.plan.frozen["2026-10-12"].rx), before, "the stamp holds");
  a.equal(x.dayPlanSlot("2026-10-12", 0).short, "Op 1", "and the week still reads as Operator");
  a.equal(x.wkRx(x.weekOf("2026-10-12")).p, JSON.parse(before).p, "at the numbers it was done at");
});

test("a cycle's maxes lock on its own last week, not on a hardcoded six", () => {
  const x = app({ now: "2026-10-12" });
  // A three-week wave: cycle 1 ends at week 3, and that is when its maxes lock.
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.waves.operator = [{ s: 3, r: 5, p: 70 }, { s: 3, r: 5, p: 80 }, { s: 3, r: 3, p: 90 }];
  x.bump();
  a.equal(x.cycleWeeks(), 3);

  x.freezePast();
  const last = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 1 && w.w === 3);
  a.ok(last.monday < "2026-10-12", "cycle 1 is behind us");
  a.ok(x.plan.lockedMax[1], "so its maxes are locked");
  a.ok(Object.keys(x.plan.lockedMax[1]).length, "with numbers in them");

  // And it is the week's own wave that decides, not whatever is selected today.
  // Switching to a six-week template must not unlock a cycle that already ended.
  x.plan.lockedMax = {};
  x.plan.stempl = "fighter"; x.bump();
  a.equal(x.waveOf().length, 6, "today's template runs six");
  a.equal(x.plan.frozen[last.monday].tpl, "operator", "but that week ran a three-week one");
  x.freezePast();
  a.ok(x.plan.lockedMax[1], "so cycle 1 still locks on its own last week");
});

test("Fighter HT runs TB III's table, which is per day and not per week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "fighterht"; x.bump();
  const cyc = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1);
  a.equal(cyc.length, 3, "three-week blocks, off the wave's own length");

  const dayOf = (wk, n) => {
    for (let d = 0; d < 7; d++) {
      const date = x.addDays(wk.monday, d), p = x.dayPlanSlot(date, d);
      if (p.t === "lift" && p.day === n) return { date, p };
    }
  };
  const got = (wk, n, k) => { const { date } = dayOf(wk, n); const r = x.rx(wk, k, date);
    return r.s + "x" + r.r + "@" + r.p + (r.amrap ? "+" : ""); };

  // Squat and bench twice a week, deadlift on its own day.
  a.deepEqual(dayOf(cyc[0], 1).p.lifts, ["squat", "bench"]);
  a.deepEqual(dayOf(cyc[0], 2).p.lifts, ["squat", "bench"]);
  a.deepEqual(dayOf(cyc[0], 3).p.lifts, ["dead"]);

  // Week 1: everything the same. Week 2: the deadlift day drops to fives.
  a.equal(got(cyc[0], 1, "squat"), "5x8@60");
  a.equal(got(cyc[0], 3, "dead"), "5x8@60");
  a.equal(got(cyc[1], 1, "squat"), "5x6@70");
  a.equal(got(cyc[1], 3, "dead"), "5x5@70", "the deadlift day runs its own numbers");

  // Week 3 finishes on an all-out set of whichever lift the day is named for.
  a.equal(got(cyc[2], 1, "squat"), "5x3@80+", "squat on day 1");
  a.equal(got(cyc[2], 1, "bench"), "5x3@80", "but not the bench beside it");
  a.equal(got(cyc[2], 2, "bench"), "5x3@80+", "bench on day 2");
  a.equal(got(cyc[2], 2, "squat"), "5x3@80");
  a.equal(got(cyc[2], 3, "dead"), "1x3@80");
  a.match(x.rx(cyc[2], "dead", dayOf(cyc[2], 3).date).note, /ten sets of three/);

  // The generic "deadlift is one to three sets" rule is Operator's, and must not reach
  // a template that prescribes the deadlift itself.
  a.equal(x.rx(cyc[0], "dead", dayOf(cyc[0], 3).date).s, 5);
  a.equal(x.rx(cyc[0], "dead", dayOf(cyc[0], 3).date).sMax, 5);

  // It shows on the card, not just in the data.
  x.sel = dayOf(cyc[2], 1).date;
  const h = x.sessionHtml(cyc[2], dayOf(cyc[2], 1).p);
  a.match(h, /as many reps as you can/i);
});

test("a template without its own table still runs off the wave", () => {
  const x = app({ now: "2026-10-19" });
  for (const t of ["operator", "fighter", "zulu"]) {
    x.plan.stempl = t; x.bump();
    const wk = x.weeks().find((w) => w.kind === "cycle" && w.w === 1);
    const v = x.wkRx(wk);
    const date = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays(wk.monday, d))
      .find((dt) => x.dayPlan(dt).t === "lift");
    const r = x.rx(wk, "squat", date);
    a.equal(r.p, v.p, `${t} takes its percentage from the wave`);
    a.equal(r.r, v.r);
    a.equal(r.amrap, false, `${t} has no all-out set`);
    a.equal(r.note, null);
    // And Operator's deadlift rule still applies where no template overrides it.
    const dd = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays(wk.monday, d))
      .find((dt) => (x.dayPlan(dt).lifts || []).includes("dead"));
    if (dd) a.equal(x.rx(wk, "dead", dd).s, 1, `${t} keeps one required deadlift set`);
  }
});

test("a template's own table does not reach into a deload or a retest week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "fighterht";
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  const mon = "2026-10-19";
  x.plan.inserts = { [mon]: "deload" }; x.bump();

  const wk = x.weekOf(mon);
  a.equal(wk.kind, "deload");
  const date = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays(mon, d))
    .find((dt) => x.dayPlan(dt).t === "lift");
  const r = x.rx(wk, "squat", date);
  a.equal(r.p, x.plan.deload.p, "a deload is a deload, whatever the template prescribes");
  a.equal(r.r, x.plan.deload.r);
  a.equal(r.amrap, false, "and carries no all-out set");
});

test("a frozen week keeps reading the table it was trained under", () => {
  const x = app({ now: "2026-10-26" });
  x.plan.stempl = "fighterht";
  x.plan.startMonday = "2026-09-28"; x.plan.bridge = false; x.bump();
  x.freezePast();

  // Week 2's deadlift day is where Fighter HT diverges from its own wave, so it is the
  // day that tells the two apart.
  const w2 = x.weeks().find((w) => w.kind === "cycle" && w.w === 2);
  a.ok(w2.monday < "2026-10-26", "it is behind us");
  a.equal(x.plan.frozen[w2.monday].tpl, "fighterht");
  const dd = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays(w2.monday, d))
    .find((dt) => (x.dayPlanSlot(dt, x.slotOf(dt)).lifts || []).includes("dead"));
  const before = x.rx(x.weekOf(dd), "dead", dd);
  a.equal(before.s + "x" + before.r, "5x5", "the deadlift day's own numbers");

  // Switch to a template with no table of its own. History must not start reading it.
  x.plan.stempl = "operator"; x.bump();
  const after = x.rx(x.weekOf(dd), "dead", dd);
  a.equal(after.s + "x" + after.r, "5x5", "still Fighter HT's, because that is what was done");
});

test("Grey Man alternates A-B-A then B-A-B, with its own supplementary numbers", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "greyman"; x.bump();
  const cyc = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1);
  a.equal(cyc.length, 3, "three-week blocks");

  const week = (wk) => [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(wk.monday, d), d))
    .filter((p) => p.t === "lift");

  // The book's GM exercise schedule: the pair that opens the week swaps every week.
  a.deepEqual(week(cyc[0]).map((p) => p.short), ["GM A", "GM B", "GM A"]);
  a.deepEqual(week(cyc[1]).map((p) => p.short), ["GM B", "GM A", "GM B"], "swapped over");
  a.deepEqual(week(cyc[2]).map((p) => p.short), ["GM A", "GM B", "GM A"], "and back");
  a.deepEqual(week(cyc[0])[0].lifts, ["bench", "squat"]);
  a.deepEqual(week(cyc[0])[1].lifts, ["ohp", "dead"]);

  // Main lifts and supplementary work run different numbers, both off the book's table.
  const main = cyc.map((wk) => { const v = x.wkRx(wk); return v.s + "-" + v.sMax + "x" + v.r + "@" + v.p });
  a.deepEqual(main, ["4-5x8@70", "4-5x6@75", "4-5x3@80"]);
  const supp = cyc.map((wk) => { const v = x.accRxFor(wk); return v.s + "x" + v.r + "@" + v.p });
  a.deepEqual(supp, ["4x12@55", "4x10@60", "4x8@65"]);

  // Each day's supplementary cluster is its own list, and A days share one.
  a.equal(week(cyc[0])[0].acc, "gm1");
  a.equal(week(cyc[0])[1].acc, "gm2");
  a.equal(week(cyc[0])[2].acc, "gm1", "both A days draw on the same cluster");
});

test("a prescribed supplementary cluster is not skipped on a heavy week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "greyman"; x.bump();
  // The book's Grey Man tops out at 80%, which is not a heavy week by the app's
  // reckoning — but the wave is yours to edit, so this is reachable by anyone who
  // pushes week 3 up, and silently dropping their programmed work would be wrong.
  x.plan.waves.greyman = x.clone(x.STEMPL.greyman.wave);
  x.plan.waves.greyman[2].p = 90; x.bump();
  const heavy = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1)[2];
  a.equal(x.tier(+x.wkRx(heavy).p), "heavy", "week 3 is now a heavy week");

  const date = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays(heavy.monday, d))
    .find((dt) => x.dayPlan(dt).t === "lift");
  x.sel = date;
  const card = x.accCard(heavy, x.dayPlan(date));
  a.doesNotMatch(card, /Skip them/, "Grey Man programmes it, so it happens");
  a.match(card, /Supplementary/, "and it is called what the book calls it");
  a.match(card, /4 × 8 @ 65%/, "with the numbers on it");
  // And no note weighing up whether to drop them: the book programmed this work, so
  // there is nothing for the reader to judge and nothing for us to say about it.
  a.doesNotMatch(card, /Heavy week\./, "a programmed template is told nothing about cutting back");

  // Operator's accessories are the unprogrammed kind. They used to be hidden on a
  // heavy week on our say-so; no book says that, so they are shown with what the book
  // does say and the decision is left where TB1 leaves it.
  x.plan.stempl = "operator"; x.bump();
  const oh = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  const od = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays(oh.monday, d))
    .find((dt) => x.dayPlan(dt).t === "lift");
  x.sel = od;
  const ocard = x.accCard(oh, x.dayPlan(od));
  a.doesNotMatch(ocard, /Skip them\. Heavy week/, "the week does not decide any more");
  a.match(ocard, /Heavy week\./, "it is still flagged as one");
  a.match(ocard, /affecting your main lifts/, "with TB1's actual test");
  a.match(ocard, /<b>Ours:<\/b>/, "and our part of it labelled as ours");
  a.match(ocard, /data-act="accskip"/, "and one tap to skip if the test is failed");
  a.match(ocard, /acc-slot/, "the accessories themselves are there to do");
  a.equal(x.accRxFor(oh), null, "because it prescribes nothing");
});

test("the accessory editor lists each cluster once, not once per day", () => {
  const x = app({ now: "2026-10-19" });
  for (const [t, want] of [["operator", 3], ["fighter", 2], ["zulu", 2], ["greyman", 2], ["fighterht", 2]]) {
    x.plan.stempl = t; x.bump();
    const card = x.accSetupCard();
    const keys = [...card.matchAll(/data-act-accadd="(\w+)"/g)].map((m) => m[1]);
    a.equal(keys.length, want, `${t} shows ${want} cluster(s)`);
    a.equal(new Set(keys).size, keys.length, `${t} shows no cluster twice`);
  }
});

test("the supplementary table belongs to the week that ran it", () => {
  const x = app({ now: "2026-10-26" });
  x.plan.stempl = "greyman";
  x.plan.startMonday = "2026-09-28"; x.plan.bridge = false; x.bump();
  x.freezePast();

  // Week 2's supplementary numbers differ from week 1's, so it tells the two apart.
  const w2 = x.weeks().find((w) => w.kind === "cycle" && w.w === 2);
  a.ok(w2.monday < "2026-10-26", "it is behind us");
  a.equal(x.plan.frozen[w2.monday].tpl, "greyman");
  a.equal(x.accRxFor(w2).r, 10, "week 2 is four sets of ten");

  // Switch to a template with no supplementary programming. History keeps its own.
  x.plan.stempl = "operator"; x.bump();
  a.equal(x.accRxFor(x.weekOf(w2.monday)).r, 10, "still Grey Man's, because that is what was done");

  // And a week that is not part of a cycle has no supplementary table to read: a deload
  // has no week number, and reading one off it would hand back week one's numbers.
  x.plan.stempl = "greyman";
  x.plan.inserts = { "2026-11-02": "deload" }; x.bump();
  const dl = x.weekOf("2026-11-02");
  a.equal(dl.kind, "deload");
  a.equal(dl.w, undefined, "with no week number of its own");
  a.equal(x.accRxFor(dl), null, "so it is given none");
  a.equal(x.accRxFor(null), null);
});

test("the Copenhagen plank is a core option, loaded by bodyweight", () => {
  const x = app({ now: "2026-10-19" });
  a.equal(x.ALIB.copen.slot, "core", "it fills the core job");
  a.ok(x.accFor("core").includes("copen"), "and is offered wherever core is");
  a.equal(x.accAll().copen.name, "Copenhagen plank");
  // Held against a bench, not loaded, so the weight field should not ask for a number.
  a.equal(x.isBWAcc("copen"), true);

  // It can be picked and logged like any other.
  const mon = "2026-10-19";
  x.setPlan("accPick.mon.core", "copen"); x.bump();
  a.equal(x.accOn(mon, "core"), "copen");
  x.sel = mon;
  a.match(x.accSlotRow(mon, "core"), /Copenhagen plank/);
  x.setLog(mon, "acc.sets.core", [{ r: 30 }]);
  a.match(x.accSlotRow(mon, "core"), /placeholder="bw"/, "weight reads as bodyweight");
});

test("a context another app interrupted is woken, not left asleep", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio();
  await settle();
  a.equal(x.audio.ctx.state, "running");

  // What starting Spotify does on a phone: WebKit moves the page's context to a state
  // of its own that is neither running nor suspended. Checking only for "suspended"
  // left it there, and the beep went nowhere for the rest of the session.
  x.audio.ctx.state = "interrupted";
  x.audio.tones.length = 0;
  const r = x.beep();
  a.equal(r.tones, "resuming", "it is woken rather than written off");
  a.equal(x.audio.tones.length, 0, "and nothing is scheduled against the stale clock");
  await settle();
  a.equal(x.audio.ctx.state, "running", "it comes back");
  a.equal(x.audio.tones.length, 3, "and the beep goes out");
});

test("the Silent tag hands back the speaker-sharing mode, not the seizing one", () => {
  const x = app({ now: "2026-10-07" });
  x.plan.soundMode = "silent"; x.bump();
  x.startRest("squat", "Squat · set 2", 180, "Rest");
  x.unquiet();
  a.equal(x.soundMode(), "duck",
    "the tap means 'let me hear it', not 'stop my music'");
});

test("reverse hyper, Cossack squat and the RDL that was already there", () => {
  const x = app({ now: "2026-10-19" });
  a.equal(x.ALIB.revhyper.slot, "pchain", "reverse hyper is posterior-chain work");
  a.equal(x.ALIB.cossack.slot, "sleg", "a Cossack squat is single-leg work");
  a.equal(x.ALIB.rdl.slot, "pchain", "and the RDL was there all along");
  a.equal(x.ALIB.slrdl.slot, "sleg", "single-leg version too");
  for (const id of ["revhyper", "cossack", "rdl"]) {
    a.ok(x.accFor(x.ALIB[id].slot).includes(id), `${id} is offered`);
    a.ok(x.accAll()[id].gear, `${id} says what it needs`);
  }
});

test("bands are a list you keep, because a color is not a number", () => {
  const x = app({ now: "2026-10-19" });
  a.deepEqual(x.bands(), [], "nothing assumed to start with");
  // A brand that is not on file adds nothing, rather than quietly seeding some other.
  a.equal(x.bandSeed("nope"), 0);
  a.equal(x.bandSeed(), 0);
  a.deepEqual(x.bands(), [], "still nothing");

  a.equal(x.bandAdd("Red", 35), true);
  a.equal(x.bandAdd("Red", 40), false, "no two bands by the same name");
  a.equal(x.bandAdd("", 35), false);
  a.equal(x.bandAdd("Blue", 0), false, "and a band has to weigh something");
  a.deepEqual(x.bands(), [{ n: "Red", w: 35 }]);
  a.equal(x.bandRemove("Red"), true);
  a.equal(x.bandRemove("Red"), false);

  // Seeding uses a maker's own chart. Rogue lists Red twice, which is exactly why the
  // number lives beside the color rather than being looked up from it.
  a.equal(x.bandSeed("rogue"), 8);
  const reds = x.bands().filter((b) => /Red/.test(b.n));
  a.equal(reds.length, 2, "two different Reds");
  a.notEqual(reds[0].w, reds[1].w, "at very different weights");
  a.equal(x.bandSeed("rogue"), 0, "seeding twice adds nothing");

  // Three makers, and every band names its brand so two charts can live side by side.
  a.deepEqual(Object.keys(x.BAND_PRESETS), ["rogue", "elitefts", "westside"]);
  a.equal(x.bandSeed("elitefts") > 0, true);
  a.equal(x.bandSeed("westside") > 0, true);
  const names = x.bands().map((b) => b.n);
  a.equal(new Set(names).size, names.length, "no two bands share a name across brands");
  for (const want of ["Rogue", "elitefts", "Westside"]) {
    a.ok(names.some((v) => v.startsWith(want)), `${want} bands are labelled as theirs`);
  }

  // elitefts and Westside publish ranges, not figures. A range is not a log entry, so
  // the midpoint is seeded and the range is what the card shows.
  const mini = x.BAND_PRESETS.westside.bands.find((b) => b.n === "Westside Mini");
  a.equal(mini.w, undefined, "no single published figure");
  a.equal(x.bandPresetW(mini), 50, "the middle of 30 to 70");
  a.equal(x.bandPresetLabel(mini), "30\u201370", "and the range is what is shown");
  a.equal(x.bandPresetLabel(x.BAND_PRESETS.rogue.bands[0]), "9", "Rogue's is a figure");

  // In kg the chart is converted, because it is published in pounds and this is new
  // data being made, not a stored number being rewritten.
  const k = app({ now: "2026-10-19" });
  k.plan.unit = "kg"; k.bump();
  k.bandSeed("rogue");
  a.equal(k.bands()[0].w, Math.round(9 * 0.4536 * 2) / 2);
  a.ok(k.bands()[7].w < 110, "and the heaviest is a kg number, not a pound one");
});

test("a band fills the weight on a band exercise, and leaves typed numbers alone", () => {
  const x = app({ now: "2026-10-19" });
  a.equal(x.isBandEx("pullapart"), true, "gear says Band");
  a.equal(x.isBandEx("facepull"), true, "cable or band counts");
  a.equal(x.isBandEx("bbcurl"), false);

  x.bandAdd("Green", 40);
  const mon = "2026-10-19";
  x.setPlan("accPick.mon.rdelt", "pullapart"); x.bump();
  x.sel = mon;
  a.match(x.accSlotRow(mon, "rdelt"), /data-act-band="rdelt"/, "the picker is offered");
  a.match(x.accSlotRow(mon, "rdelt"), /Green · 40/);

  // Nothing offered where there are no bands on file, or the movement uses none.
  x.setPlan("accPick.mon.biceps", "bbcurl"); x.bump();
  a.doesNotMatch(x.accSlotRow(mon, "biceps"), /data-act-band/, "a barbell curl needs no band");
});

test("two accessory jobs can be supersetted, and only in ways that make sense", () => {
  const x = app({ now: "2026-10-19" });
  const day = "mon", slots = x.accSlots(day);
  a.deepEqual(x.accGroups(day), slots.map((s) => [s]), "one at a time by default");

  // Pair the last two.
  const [a1, b1] = slots.slice(-2);
  a.equal(x.accSuperToggle(day, a1), true);
  a.deepEqual(x.accGroups(day).slice(-1), [[a1, b1]]);
  a.equal(x.accIsSuper(day, a1), true);
  a.equal(x.accIsSuper(day, b1), false, "the second half is not itself a pair");

  // The last job has nothing after it, and a job already in a pair cannot start another.
  a.equal(x.accCanSuper(day, b1), false);
  a.equal(x.accSuperToggle(day, b1), false);
  // Nor can the one before, because that would quietly steal the first half of a pair.
  a.equal(x.accCanSuper(day, slots[slots.length - 3]), false);
  a.equal(x.accSuperToggle(day, slots[slots.length - 3]), false);
  a.deepEqual(x.accGroups(day).slice(-1), [[a1, b1]], "so the pair is untouched");

  // Unpairing works and puts both back on their own.
  a.equal(x.accSuperToggle(day, a1), true);
  a.deepEqual(x.accGroups(day), slots.map((s) => [s]));

  // Removing a job cannot leave a pair pointing at nothing: it is positional.
  x.accSuperToggle(day, a1);
  x.setPlan("accSlots.mon", slots.slice(0, -1)); x.bump();
  a.ok(x.accGroups(day).every((g) => g.every(Boolean)), "no hole where the pair was");
  a.deepEqual(x.accGroups(day).slice(-1), [[a1]], "and the survivor stands alone");
});

test("a superset is one step in session mode, finished when both jobs are", () => {
  const x = app({ now: "2026-09-07" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  const mon = "2026-09-07", slots = x.accSlots("mon");
  const [a1, b1] = slots.slice(-2);
  x.accSuperToggle("mon", a1);
  x.ls = { date: mon, i: 0, warm: false };

  const steps = x.lsSteps(mon).filter((s) => s.type === "acc");
  a.equal(steps.length, slots.length - 1, "the pair is one step, not two");
  const pair = steps.find((s) => s.slot === a1);
  a.equal(pair.pair, b1);

  x.ls.i = x.lsSteps(mon).findIndex((s) => s.type === "acc" && s.slot === a1);
  x.lsRender();
  const h = x.dom.made["ls-in"].innerHTML;
  a.match(h, /Superset/);
  a.match(h, new RegExp(`data-lsaccex="${a1}"`), "both jobs on the one screen");
  a.match(h, new RegExp(`data-lsaccex="${b1}"`));

  // Not done until both are.
  a.equal(x.lsStepDone(pair), false);
  x.setLog(mon, "acc.done." + a1, true);
  a.equal(x.lsStepDone(pair), false, "half a superset is not a superset");
  x.setLog(mon, "acc.done." + b1, true);
  a.equal(x.lsStepDone(pair), true);

  // Done marks both, and writes nothing to the lifts.
  x.setLog(mon, "acc.done." + a1, null); x.setLog(mon, "acc.done." + b1, null);
  x.lsAct("done", { dataset: {} });
  a.equal(x.accDone(mon, a1), true);
  a.equal(x.accDone(mon, b1), true, "both, from one tap");
  a.equal(((x.logs[mon].lifts || {}).undefined), undefined, "and no phantom lift was logged");
});

test("every template reaches the posterior chain somewhere in its week", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  for (const t of Object.keys(x.STEMPL)) {
    x.plan.stempl = t; x.bump();
    const days = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(mon, d), d))
      .filter((p) => p.t === "lift");
    const jobs = new Set();
    for (const p of days) for (const sl of (p.acc ? x.accSlots(p.acc) : [])) jobs.add(sl);
    const lifts = new Set(days.flatMap((p) => p.lifts || []));
    // Either a hamstring job, or the deadlift itself — Fighter HT gives the deadlift a
    // session of its own, which is the same need met a different way.
    a.ok(jobs.has("pchain") || lifts.has("dead"),
      `${t} trains the posterior chain: jobs ${[...jobs]}, lifts ${[...lifts]}`);
  }

  // The two that had neither now have the job, on the day that lacks a hinge.
  a.ok(x.accSlots("z1").includes("pchain"), "Zulu's squat-and-bench day");
  a.ok(!x.accSlots("z2").includes("pchain"), "and not the day that already deadlifts");
  a.ok(x.accSlots("gm1").includes("pchain"), "Grey Man's bench-and-squat day");
  a.ok(!x.accSlots("gm2").includes("pchain"), "and not its overhead-and-deadlift day");

  // The book caps Grey Man's supplementary clusters at four to six exercises, and that
  // cap is the thing to honour when something has to give.
  const gm = x.accSlots("gm1").length + x.accSlots("gm2").length;
  a.ok(gm >= 4 && gm <= 6, `Grey Man runs ${gm} supplementary exercises, the book says 4 to 6`);
  a.ok(!x.accSlots("gm1").includes("sleg"), "single-leg gave way to it: Grey Man squats that day");
});

test("Mass runs three sessions and a deadlift day, and drops one in the peak week", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.l3 = { on: { pull: true, ohp: true, wpu: true }, primary: "pull" };
  x.plan.maxes.wpu = 45;
  x.plan.stempl = "mass"; x.bump();
  const cyc = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1);
  a.equal(cyc.length, 3);
  const lifts = (wk) => [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(wk.monday, d), d))
    .filter((p) => p.t === "lift");

  // Bench, squat and the weighted pull-up three times a week; the deadlift on its own.
  a.equal(lifts(cyc[0]).length, 4, "four lifting days");
  a.deepEqual(lifts(cyc[0])[0].lifts, ["bench", "squat", "wpu"]);
  a.deepEqual(lifts(cyc[0])[3].lifts, ["dead"], "the deadlift gets a day to itself");

  // Week three drops the third session: the book's table leaves that cell empty.
  a.equal(lifts(cyc[2]).length, 3, "three in the peak week");
  a.deepEqual(lifts(cyc[2]).map((p) => p.short), ["Mass 1", "Mass 2", "Mass DL"]);

  const got = (wk, n, k) => {
    const day = lifts(wk)[n - 1];
    const date = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays(wk.monday, d))
      .find((dt) => x.dayPlanSlot(dt, x.slotOf(dt)).short === day.short);
    const r = x.rx(wk, k, date);
    return r.s + "x" + r.r + "@" + r.p + (r.amrap ? "+" : "");
  };
  a.equal(got(cyc[0], 1, "squat"), "4x8@65");
  a.equal(got(cyc[0], 4, "dead"), "4x5@65", "the deadlift day runs fives, not eights");
  a.equal(got(cyc[1], 4, "dead"), "4x5@75");
  a.equal(got(cyc[2], 1, "squat"), "4x3@80+", "squat peaks on day one");
  a.equal(got(cyc[2], 1, "bench"), "4x3@80", "and only the squat");
  a.equal(got(cyc[2], 2, "bench"), "4x3@80+", "bench on day two");
  a.equal(got(cyc[2], 3, "dead"), "1x3@80");
});

test("Mass takes the weighted pull-up when you have one and a pull when you do not", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "mass";
  // The book: weighted pull-ups if you can do twelve bodyweight, otherwise a row, an
  // RDL "or some other pull". Never the overhead press — every substitute it names pulls.
  x.plan.l3 = { on: { pull: true, ohp: true, wpu: false }, primary: "ohp" };
  x.bump();
  a.deepEqual(x.dayPlanSlot("2026-10-19", 0).lifts, ["bench", "squat", "pull"],
    "no weighted pull-up on file, so a pull stands in");

  x.plan.l3 = { on: { pull: false, ohp: false, wpu: true }, primary: "wpu" };
  x.bump();
  a.deepEqual(x.dayPlanSlot("2026-10-19", 0).lifts, ["bench", "squat", "wpu"]);
});

test("a template's lifting days can move week to week, not just what is on them", () => {
  const x = app({ now: "2026-10-19" });
  // Fixed slots stay fixed, however the week is numbered.
  a.deepEqual(x.tplSlots(x.STEMPL.operator, { w: 1 }), [0, 2, 4]);
  a.deepEqual(x.tplSlots(x.STEMPL.operator, { w: 3 }), [0, 2, 4]);
  // Mass's move, and the count matches the days it offers that week.
  a.deepEqual(x.tplSlots(x.STEMPL.mass, { w: 1 }), [0, 2, 4, 5]);
  a.deepEqual(x.tplSlots(x.STEMPL.mass, { w: 3 }), [0, 2, 5]);
  for (const w of [1, 2, 3, 4, 5, 6]) {
    const wk = { w };
    a.equal(x.tplSlots(x.STEMPL.mass, wk).length, x.tplDays(x.STEMPL.mass, wk).length,
      `week ${w}: a slot for every day`);
  }
  // A template that declares neither gets evenly spaced days rather than nothing.
  a.deepEqual(x.tplSlots({ days: [1, 2, 3] }, { w: 1 }, [1, 2, 3]), [0, 2, 4]);
});

test("Gladiator runs two pairs twice a week and peaks each lift once", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.stempl = "gladiator"; x.bump();
  const cyc = x.weeks().filter((w) => w.kind === "cycle" && w.cycle === 1);
  const days = (wk) => [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, p: x.dayPlanSlot(x.addDays(wk.monday, d), d) }))
    .filter((o) => o.p.t === "lift");

  a.deepEqual(days(cyc[0]).map((o) => o.d), [0, 1, 3, 4], "the book's days 1, 2, 4 and 5");
  // Day 1 is the one the book names outright: squat and overhead press.
  a.deepEqual(days(cyc[0])[0].p.lifts, ["squat", "ohp"]);
  a.deepEqual(days(cyc[0])[1].p.lifts, ["bench", "dead"]);
  a.deepEqual(days(cyc[0])[2].p.lifts, ["squat", "ohp"], "each pair runs twice");
  a.deepEqual(days(cyc[0])[3].p.lifts, ["bench", "dead"]);

  // 4-5 sets in the build weeks, a flat 4 in the peak week.
  const r = (wk, i, k) => x.rx(wk, k, x.addDays(wk.monday, days(wk)[i].d));
  a.equal(r(cyc[0], 0, "squat").sMax, 5);
  a.equal(r(cyc[2], 0, "squat").sMax, 4, "no optional fifth set in the peak week");
  a.deepEqual(cyc.map((wk) => r(wk, 0, "squat").p), [60, 70, 80]);

  // Week three peaks one lift a session, and every lift in the cluster gets a turn.
  const peaked = [];
  for (let i = 0; i < 4; i++) for (const k of days(cyc[2])[i].p.lifts) {
    if (r(cyc[2], i, k).amrap) peaked.push(k);
  }
  a.deepEqual(peaked, ["squat", "bench", "ohp", "dead"], "one each, in the book's order");

  // Its paired days are the template, as Zulu's are, so the week reads clean.
  a.deepEqual(orderIssues(x, cyc[0].monday, [0, 1, 2, 3, 4, 5, 6]), []);

  // The deadlift is a programmed lift here, not Operator's one-to-three-set afterthought.
  a.equal(r(cyc[0], 1, "dead").s, 4);
});

test("onboarding describes every template and protocol and lets you pick", () => {
  const x = app({ now: "2026-10-19" });
  x.wz = x.wzNew(false);
  x.wz.step = 1;
  const h = x.vWelcome();

  // Every one of them is offered, named, and described rather than listed as a code.
  for (const [k, T] of Object.entries(x.STEMPL)) {
    a.match(h, new RegExp(`data-k="stempl" data-v="${k}"`), `${k} can be chosen`);
    a.ok(h.includes(x.esc(T.name)) && h.includes(x.esc(T.blurb)), `${k} is described`);
  }
  for (const [k, P] of Object.entries(x.CPROTO)) {
    a.match(h, new RegExp(`data-k="cproto" data-v="${k}"`), `${k} can be chosen`);
    a.ok(h.includes(x.esc(P.blurb)), `${k} is described`);
  }
  a.match(h, /Base Building/, "and Base Building is on offer at onboarding");
  a.match(h, /data-act-change="wzbb"/);

  // Seven steps, each reachable and none blank.
  a.equal(x.WZ_STEPS.length, 8);
  a.ok(x.WZ_STEPS.includes("Plyos"), "plyos get a step of their own");
  for (let i = 0; i < 8; i++) { x.wz.step = i; a.ok(x.vWelcome().length > 400, `step ${i} draws`) }
});

test("the books' own objections to a pairing are shown before you commit to it", () => {
  const x = app({ now: "2026-10-19" });
  const t = (st, cp, bb) => x.programWarnings(st, cp, bb).map((w) => w.k);

  a.deepEqual(t("operator", "black", false), [], "the default pairing has nothing to say");
  // TB II: "I don't recommend using TB Mass template here... no more than 2 HIC per week."
  a.deepEqual(t("mass", "black", false), ["mass-black"]);
  // TB II: "Gladiator template can be used, but I recommend using a training max."
  a.deepEqual(t("gladiator", "black", false), ["glad-black"]);
  // TB III: "Green is used alongside General Mass... Black is used during Specificity."
  a.deepEqual(t("fighterht", "black", false), ["mass-black-soft"]);
  a.deepEqual(t("greyman", "black", false), ["mass-black-soft"]);
  // TB II's Green guidelines ask for two strength sessions a week.
  a.deepEqual(t("zulu", "green", false), ["green-days"]);
  a.deepEqual(t("fighter", "green", false), [], "Fighter's two days are what Green asks for");
  // A protocol that does no barbell work at all, against any template.
  a.deepEqual(t("operator", "greense", false), ["nostrength"]);
  a.ok(t("operator", "black", true).includes("bb"), "and Base Building says what it displaces");

  // Text, not codes: every warning reads as a sentence and names the thing it is about.
  for (const w of x.programWarnings("mass", "black", true)) {
    a.ok(w.text.length > 60 && /\.$/.test(w.text.trim()), `${w.k} is a sentence`);
  }
  a.equal(x.programWarnings("nope", "black", false).length, 0, "an unknown template warns nothing");

  // Shown while choosing, and again on the summary, which is the last chance to notice.
  x.wz = x.wzNew(false); x.wz.stempl = "mass"; x.wz.cproto = "black";
  x.wz.step = 1; a.match(x.vWelcome(), /advises against Mass with Black/);
  x.wz.step = 7; a.match(x.vWelcome(), /advises against Mass with Black/);
  // And in Setup, because the pairing can be changed there too.
  x.plan.stempl = "mass"; x.plan.cproto = "black"; x.view = "setup"; x.bump();
  a.match(x.vSetup(), /advises against Mass with Black/);
});

test("onboarding can start you on Base Building, after the bridge week if there is one", () => {
  const x = app({ now: "2026-10-19" });
  x.wz = x.wzNew(false);
  x.wz.start = "2026-10-26"; x.wz.mode = "bridge"; x.wz.bb = true;
  x.wz.stempl = "fighter"; x.wz.cproto = "green";
  x.wzFinish();

  a.equal(x.plan.stempl, "fighter", "the template is saved");
  a.equal(x.plan.cproto, "green");
  a.equal(x.plan.bridge, true);
  // Base Building needs numbers for its two strength days, so it follows the bridge.
  a.equal(x.plan.inserts["2026-10-26"], undefined, "not on the bridge week");
  a.equal(x.plan.inserts["2026-11-02"], "bb", "the week after it");
  const wks = x.weeks();
  a.equal(wks.find((w) => w.monday === "2026-10-26").kind, "bridge");
  a.equal(wks.find((w) => w.monday === "2026-11-02").kind, "bb");
  a.equal(wks.filter((w) => w.kind === "bb").length, 8, "eight weeks of it");

  // With maxes already known there is no bridge, so it starts straight away.
  const y = app({ now: "2026-10-19" });
  y.wz = y.wzNew(false);
  y.wz.start = "2026-10-26"; y.wz.mode = "maxes"; y.wz.bb = true;
  y.wz.maxes = { squat: 300, bench: 200, dead: 400, pull: 180 };
  y.wzFinish();
  a.equal(y.plan.inserts["2026-10-26"], "bb");
  a.equal(y.weekOf("2026-10-26").kind, "bb");

  // Not asked for, not inserted.
  const z = app({ now: "2026-10-19" });
  z.wz = z.wzNew(false); z.wz.start = "2026-10-26"; z.wzFinish();
  a.deepEqual(Object.values(z.plan.inserts), []);
});

test("the app is written in American English", () => {
  const x = app({ now: "2026-10-19" });
  // Everything a person actually reads: the views, the guide, the release notes.
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  // The rendered views only reach the screens this test happens to draw, so the source
  // itself is what gets scanned: every string the app can ever show, plus the release
  // notes and the markup.
  const src = fs.readdirSync(path.join(__dirname, "..", "src", "app"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => fs.readFileSync(path.join(__dirname, "..", "src", "app", f), "utf8"))
    .join("\n")
    // Comments are written for whoever is building, not shown to anyone training, so
    // they are stripped: this is a test about what the app says, not about prose.
    .replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ")
    // One deliberate exception in the code itself: the pre-1.92 spelling is kept as a
    // lookup alias so a mobility list edited before then still resolves. Never shown.
    .replace(/'knee to wall ankle mobilisation'/g, "''");
  const seen = [src, fs.readFileSync(path.join(__dirname, "..", "public", "releases.js"), "utf8"),
    fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8")].join(" ")
    // ARIA's own spelling, which browsers read and nobody sees. Not ours to Americanize.
    .replace(/aria-labelledby/g, "aria-x");

  const british = [
    [/\bprogramme/i, "programme"], [/\bcolour/i, "colour"], [/\bbehaviour/i, "behaviour"],
    [/\bfavour/i, "favour"], [/\bmetres?\b/i, "metre"], [/\bcentres?\b/i, "centre"],
    [/\bcancelled/i, "cancelled"], [/\blabelled/i, "labelled"], [/\bwhilst/i, "whilst"],
    [/\bamongst/i, "amongst"], [/\btowards\b/i, "towards"], [/\bneighbour/i, "neighbour"],
    [/\bmobilisation/i, "mobilisation"], [/\bemphasis(e|ing)\b/i, "emphasise"],
    [/\bmaths\b/i, "maths"], [/\bgreyed/i, "greyed"],
  ];
  for (const [re, word] of british) {
    const m = seen.match(re);
    a.equal(m, null, m ? `"${word}" found: ${seen.slice(Math.max(0, seen.indexOf(m[0]) - 50), seen.indexOf(m[0]) + 40)}` : "");
  }

  // Grey Man is the book's name for a template, not a color, so it stays.
  a.equal(x.STEMPL.greyman.name, "Grey Man");
  a.match(x.vSetup(), /Grey Man/);

  // Someone who edited their mobility list before 1.92 has the old spelling saved in it,
  // and it still has to find the movement it names.
  a.ok(x.mlibEntry("Knee-to-wall ankle mobilisation"), "the old spelling still resolves");
  a.equal(x.mlibEntry("Knee-to-wall ankle mobilisation").name,
          x.mlibEntry("Knee-to-wall ankle mobilization").name, "to the same entry");
});

test("setup asks whether you want plyos at all, and which day", () => {
  const x = app({ now: "2026-10-19" });
  x.wz = x.wzNew(false);
  a.equal(x.wz.plyo, true, "on by default, as the program has always had them");
  a.equal(x.wz.plyoDow, 3, "Thursday by default");

  x.wz.step = 5;
  const h = x.vWelcome();
  a.match(h, /data-act-change="wzplyo"/, "it is a question, not an assumption");
  for (let i = 0; i < 7; i++) a.match(h, new RegExp(`data-act="wzplyoday" data-v="${i}"`), `day ${i} offered`);

  // Turned off, the day picker goes with it.
  x.wz.plyo = false;
  a.doesNotMatch(x.vWelcome(), /data-act="wzplyoday"/, "no day to pick when there are no plyos");
  x.wz.step = 7;
  a.match(x.vWelcome(), /<dt>Plyos<\/dt><dd>none<\/dd>/, "and the summary says so");

  // And it is saved.
  x.wz.plyo = false; x.wz.mode = "maxes"; x.wzFinish();
  a.equal(x.plan.plyoOn, false);
  // A cycle week, not the bridge week: a bridge week never has plyos anyway, so
  // checking one proves nothing about the setting.
  const cyc = x.weeks().find((k) => k.kind === "cycle");
  a.ok(![0, 1, 2, 3, 4, 5, 6].some((d) => x.dayPlan(x.addDays(cyc.monday, d)).plyo),
    "no plyo day anywhere in a cycle week");
  x.plan.plyoOn = true; x.bump();
  a.ok([0, 1, 2, 3, 4, 5, 6].some((d) => x.dayPlan(x.addDays(cyc.monday, d)).plyo),
    "and turning it back on brings them back");

  const y = app({ now: "2026-10-19" });
  y.wz = y.wzNew(false); y.wz.plyo = true; y.wz.plyoDow = 5; y.wzFinish();
  a.equal(y.plan.plyoOn, true);
  a.equal(y.plan.plyoDow, 5);
  a.equal(y.plyoDow(y.mondayOf("2026-10-19")), 5, "and that is where they land");
});

test("plyo placement warns about what is already on the day, and only then", () => {
  const x = app({ now: "2026-10-19" });
  const w = (d, cardio) => x.plyoWarnings("operator", "black", d, cardio || "echo").map((v) => v.k);

  // Operator and Black alternate lift / conditioning, with Sunday off.
  a.deepEqual(x.weekRolesFor("operator", "black"), ["S", "C", "S", "C", "S", "C", "R"]);
  a.deepEqual(w(3), [], "Thursday, the default, is a conditioning day and warns nothing");
  a.deepEqual(w(1), [], "nor any other conditioning day");
  a.deepEqual(w(0), ["lift"], "Monday lifts");
  a.deepEqual(w(6), ["rest"], "Sunday is the only rest day");
  a.deepEqual(w(3, "run"), ["impact"], "running is landing work of its own");
  a.deepEqual(w(0, "run"), ["lift"], "but that only matters on a conditioning day");
  a.deepEqual(w(7), [], "a day outside the week warns nothing");

  // Fighter and Black leave two days clear, so spending one on plyos costs no rest day.
  a.deepEqual(x.weekRolesFor("fighter", "black"), ["S", "C", "R", "S", "C", "R", "C"]);
  a.deepEqual(x.plyoWarnings("fighter", "black", 2, "echo").map((v) => v.k), [],
    "a spare day is a fine place for them");

  // A warning that would be true of every option is no warning at all: in an alternating
  // week every conditioning day follows a lifting day, so that is left to the plyo card.
  for (let d = 0; d < 7; d++) a.ok(!w(d).includes("after-lift"));

  // Setup asks the same question and shows the same warnings.
  x.view = "setup";
  a.match(x.vSetup(), /data-act="plyodow" data-v="5"/);
  a.match(x.vSetup(), /data-pbind="plyoOn"/);
  x.plan.plyoDow = 0; x.bump();
  a.match(x.vSetup(), /already lifts/, "and it says so when the day has lifting on it");
});

test("plyos can run twice a week, splitting the week's contacts rather than doubling them", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = "2026-10-19", wk = x.weekOf(mon);
  const ph = x.plyoPhase(wk);

  a.equal(x.plyoPerWeek(), 1, "one a week unless asked");
  a.deepEqual(x.plyoDows(mon), [3], "Thursday");
  const oneSets = ph.ex.map((e) => x.plyoSets(e, false));

  x.plan.plyoPerWeek = 2; x.bump();
  a.deepEqual(x.plyoDows(mon), [3, 6], "and the second falls 72 hours later by default");
  a.equal(x.plyoGap(3, 6), 3);

  // The week's work is the same, split in two. Not two full sessions.
  const twoSets = ph.ex.map((e) => x.plyoSets(e, false));
  for (let i = 0; i < oneSets.length; i++) {
    a.ok(twoSets[i] <= Math.ceil(oneSets[i] / 2) && twoSets[i] >= 1,
      `${ph.ex[i].label}: ${twoSets[i]} is about half of ${oneSets[i]}, never more`);
  }

  // Both days carry plyos, numbered, and say which session they are.
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlan(x.addDays(mon, d))).filter((p) => p.plyo);
  a.equal(days.length, 2);
  a.deepEqual(days.map((p) => p.plyoN), [1, 2]);
  a.ok(days.every((p) => /Plyo [12]/.test(p.short)), "and are labelled apart");

  // Back to one and the labels lose the number again.
  x.plan.plyoPerWeek = 1; x.bump();
  a.ok(/Plyo(\+|$)/.test(x.dayPlan(x.addDays(mon, 3)).short));
});

test("a second plyo session is warned about when it is too close to the first", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.plyoPerWeek = 2; x.plan.plyoDow = 3; x.bump();
  const k = (d2) => { x.plan.plyoDow2 = d2; x.bump();
    return x.plyoWarnings("operator", "black", 3, "echo").map((w) => w.k) };

  a.deepEqual(k(6), [], "three days apart is fine");
  a.deepEqual(k(1), [], "and so is the other way round");
  a.deepEqual(k(4), ["gap"], "back to back is not");
  a.deepEqual(k(2), ["gap"], "in either direction");
  a.deepEqual(k(3), ["same"], "and the same day is not two sessions at all");

  // With one session a week there is nothing to space out.
  x.plan.plyoPerWeek = 1; x.plan.plyoDow2 = 4; x.bump();
  a.deepEqual(x.plyoWarnings("operator", "black", 3, "echo").map((w) => w.k), []);

  // The week is a loop: Monday and Sunday are next to each other.
  x.plan.plyoPerWeek = 2; x.plan.plyoDow = 0; x.plan.plyoDow2 = 6; x.bump();
  a.equal(x.plyoGap(0, 6), 1, "one day apart, across the week boundary");
  a.deepEqual(x.plyoWarnings("operator", "black", 0, "echo").map((w) => w.k).filter((v) => v === "gap"),
    ["gap"], "and it is flagged as back to back");

  // Both sessions on one day is one session, so only one day carries them.
  x.plan.plyoDow = 3; x.plan.plyoDow2 = 3; x.bump();
  a.deepEqual(x.plyoDows("2026-10-19"), [3], "listed once, not twice");
  a.equal([0, 1, 2, 3, 4, 5, 6].filter((d) => x.dayPlan(x.addDays("2026-10-19", d)).plyo).length, 1);

  x.plan.plyoDow = 3;
  // plyoDow2 unset must not read as Monday: `+null` is 0, which it once did.
  x.plan.plyoPerWeek = 2; x.plan.plyoDow2 = null; x.bump();
  a.equal(x.plyoDow2(), 6, "unset means three days on from the first, not day zero");
  x.plan.plyoDow2 = ""; x.bump();
  a.equal(x.plyoDow2(), 6);
});

test("plyo settings live in Setup, with the rest of the program", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.view = "setup"; x.bump();

  const h = x.vSetup();
  a.match(h, /<h2>Plyometrics<\/h2>/, "a card of its own in Setup");
  a.match(h, /data-pbind="plyoOn"/, "on or off");
  a.match(h, /data-act="plyoper" data-v="2"/, "one session or two");
  a.match(h, /data-act="plyodow" data-v="3"/, "and which day");

  // The reference material is not duplicated here: the Guide has the phases, the
  // exercises and the pull-back rules, and Status has the jump trend.
  a.match(x.vGuide(), /Plyometrics/);
  a.match(x.vGuide(), /Every rep maximal/);
  a.doesNotMatch(h, /Every rep maximal/, "Setup is settings, not a second copy of the Guide");

  // One row of days, with every chosen one lit.
  const lit = (html) => [...html.matchAll(/data-act="plyodow" data-v="(\d)" aria-pressed="true"/g)].map((m) => +m[1]);
  a.deepEqual(lit(h), [3], "one session, one day lit");
  x.plan.plyoPerWeek = 2; x.plan.plyoDow = 3; x.plan.plyoDow2 = 6; x.bump();
  a.deepEqual(lit(x.vSetup()), [3, 6], "two sessions, both lit");

  // Off, and the schedule goes with it.
  x.plan.plyoOn = false; x.bump();
  const off = x.vSetup();
  a.match(off, /data-pbind="plyoOn"/, "still togglable");
  a.doesNotMatch(off, /data-act="plyoper"/, "nothing to schedule when there is none");
});

test("the wizard's plyo step carries both sessions through to the plan", () => {
  const x = app({ now: "2026-10-19" });
  x.wz = x.wzNew(false);
  a.equal(x.wz.plyoPer, 1, "one a week to start");
  a.equal(x.wz.plyoDow2, 6, "with the second day three days on if it is turned on");

  x.wz.step = 5;
  const lit = () => [...x.vWelcome().matchAll(/data-act="wzplyoday" data-v="(\d)" aria-pressed="true"/g)]
    .map((m) => +m[1]);
  a.deepEqual(lit(), [3], "one session, one day lit");
  x.wz.plyoPer = 2;
  a.deepEqual(lit(), [3, 6], "two sessions, both lit at once");

  // It warns off its own unsaved choices, not off whatever the plan happens to hold.
  x.plan.plyoPerWeek = 1; x.plan.plyoDow2 = null; x.bump();
  x.wz.plyoDow = 3; x.wz.plyoDow2 = 4;
  a.match(x.vWelcome(), /back to back/, "the wizard asks about what you just picked");
  x.wz.plyoDow2 = 6;
  a.doesNotMatch(x.vWelcome(), /back to back/);

  // Saved, both of them.
  x.wz.mode = "maxes"; x.wzFinish();
  a.equal(x.plan.plyoOn, true);
  a.equal(x.plan.plyoPerWeek, 2);
  a.equal(x.plan.plyoDow, 3);
  a.equal(x.plan.plyoDow2, 6);
  const cyc = x.weeks().find((k) => k.kind === "cycle");
  a.deepEqual(x.plyoDows(cyc.monday), [3, 6], "and the week runs both");

  // Turned off, neither day nor count is written over what was there.
  const y = app({ now: "2026-10-19" });
  y.plan.plyoPerWeek = 2; y.plan.plyoDow = 1; y.bump();
  y.wz = y.wzNew(false); y.wz.plyo = false; y.wz.mode = "maxes"; y.wzFinish();
  a.equal(y.plan.plyoOn, false);
  a.equal(y.plan.plyoDow, 1, "your old day is still there if you turn them back on");
});

test("a day you tap in the wizard actually looks chosen", () => {
  const x = app({ now: "2026-10-19" });
  x.wz = x.wzNew(false); x.wz.step = 5;
  const lit = () => [...x.vWelcome().matchAll(/data-act="wzplyoday" data-v="(\d)" aria-pressed="true"/g)]
    .map((m) => +m[1]);

  a.deepEqual(lit(), [3], "Thursday starts chosen");

  // A dataset value is a string, and the comparison is against a number. This is the
  // bug: tapping set plyoDow to "5" and "5" === 5 is false, so nothing ever lit up.
  x.wzSet("plyoDow", "5");
  a.strictEqual(x.wz.plyoDow, 5, "stored as a number, not a string");
  a.deepEqual(lit(), [5], "and the day you tapped is the one that looks chosen");

  // The string keys must stay strings.
  x.wzSet("unit", "kg");
  a.strictEqual(x.wz.unit, "kg");
  x.wzSet("deload", "4");
  a.strictEqual(x.wz.deload, 4, "the numeric ones that already worked still do");
});

test("with two sessions both days stay lit, and a third replaces the older", () => {
  const x = app({ now: "2026-10-19" });

  // One session: a tap simply moves it.
  a.deepEqual(x.plyoPick([3], 1, 5), [5]);
  a.deepEqual(x.plyoPick([3], 1, 3), [3], "tapping the chosen day changes nothing");

  // Two: the pair slides, oldest out.
  a.deepEqual(x.plyoPick([3, 6], 2, 0), [6, 0], "Thursday drops, Sunday and Monday remain");
  a.deepEqual(x.plyoPick([6, 0], 2, 2), [0, 2]);
  a.deepEqual(x.plyoPick([3, 6], 2, 3), [3, 6], "tapping a chosen day leaves the pair alone");
  a.deepEqual(x.plyoPick([3], 2, 6), [3, 6], "and a half-set pair just fills up");

  // The week runs them in weekday order whichever order they were picked.
  x.plan.plyoPerWeek = 2; x.plan.plyoDow = 6; x.plan.plyoDow2 = 2; x.bump();
  a.deepEqual(x.plyoDows("2026-10-19"), [2, 6], "sorted, so Plyo 1 is the earlier one");
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlan(x.addDays("2026-10-19", d)))
    .filter((p) => p.plyo);
  a.deepEqual(days.map((p) => p.plyoN), [1, 2], "numbered in the order you meet them");

  // Tapping through Setup writes both days back.
  x.plan.plyoDow = 3; x.plan.plyoDow2 = 6; x.bump();
  x.view = "setup";
  const lit = () => [...x.vSetup().matchAll(/data-act="plyodow" data-v="(\d)" aria-pressed="true"/g)]
    .map((m) => +m[1]);
  a.deepEqual(lit(), [3, 6]);
});

test("the stair machine logs floors, and floors are not a distance", () => {
  const x = app({ now: "2026-10-13" });
  a.equal(x.MOD.stair.name, "Stair machine");
  a.deepEqual(x.metricFor("stair", "map"), ["floors", "floors"], "hard sessions count floors");
  a.deepEqual(x.metricFor("stair", "liss"), ["floors", "floors"], "and so does easy work");
  a.equal(x.metricLabel(x.metricFor("stair", "map")), "Floors",
    "labelled as floors, not as 'Distance (floors)'");

  // A floor is a floor in both unit systems — nothing to convert.
  x.plan.unit = "kg"; x.bump();
  a.deepEqual(x.metricFor("stair", "map"), ["floors", "floors"]);
  x.plan.unit = "lb"; x.bump();

  // It is a conditioning machine, so it carries no load or elevation fields and is not
  // treated as impact work the way running and rucking are.
  a.ok(!x.MOD.stair.load && !x.MOD.stair.elev);
  a.deepEqual(x.plyoWarnings("operator", "black", 3, "stair").map((w) => w.k), [],
    "no landing-work warning: it is low impact");
  a.deepEqual(x.plyoWarnings("operator", "black", 3, "run").map((w) => w.k), ["impact"]);

  // It shows up everywhere activities are offered, without being listed by hand.
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.plyoOn = false; x.bump();
  const hicDay = [0, 1, 2, 3, 4, 5, 6].map((d) => x.addDays("2026-10-12", d))
    .find((dt) => x.dayPlan(dt).t === "hic");
  x.sel = hicDay;
  a.match(x.hicCard(x.dayPlan(hicDay), ""), /data-act="mod" data-v="stair"/);
  x.wz = x.wzNew(false); x.wz.step = 4;
  a.match(x.vWelcome(), /data-v="stair"/, "and in the setup wizard");

  // Logging one reads back as floors.
  x.setLog(hicDay, "hic.mod", "stair");
  x.setLog(hicDay, "hic.floors", 42);
  a.equal(x.modOf(hicDay), "stair");
  a.match(x.hicCard(x.dayPlan(hicDay), ""), /value="42"/);
});

test("FOBBITs are a catalog of whole sessions, not one hardcoded pair", () => {
  const x = app({ now: "2026-10-14" });
  const ids = Object.keys(x.FOBBIT);
  a.ok(ids.length >= 10, "several to choose from");
  a.ok(ids.includes("kb"), "the kettlebell one the app already had");
  // Four sandbag sessions that are genuinely four sessions. Shouldering it, carrying it,
  // throwing it over a bar and throwing it over your shoulder are different movements,
  // and the easiest mistake here would be to let them collapse into each other.
  const bags = ids.filter((k) => /sandbag/.test(k));
  a.ok(bags.length >= 4, "several sandbag ones");
  a.equal(new Set(bags.map((k) => x.fobLine(k))).size, bags.length, "each prescribing something different");
  a.match(x.fobLine("sandbagbar"), /over the bar/);
  a.match(x.fobLine("sandbagtoss"), /Over-the-shoulder toss/);
  a.ok(!/over the bar/.test(x.fobLine("sandbagtoss")), "the toss is not the over-the-bar one");
  a.equal(x.fobBouts("sandbagtoss", false).length, 1, "the toss is the whole chain, so it stands alone");
  a.equal(x.fobBouts("sandbagtoss", true)[0].reps, "5", "and halves like any other rep count");

  // Every entry is a distinct session: a catalog of one rotation repeated is not one.
  const lines = ids.filter((k) => x.fobDef(k)).map((k) => x.fobLine(k) + "|" + x.fobEveryLabel(k));
  a.equal(new Set(lines).size, lines.length, "no two prescribe the same thing");

  for (const [k, F] of Object.entries(x.FOBBIT)) {
    a.ok(F.name, `${k} has a name`);
    a.ok(x.FOB_SRC[F.src], `${k} says where it came from`);
    a.ok(F.mins.includes(F.def), `${k} defaults to one of its own lengths`);
    a.ok(["base", "total"].includes(fobCount(x, k)), `${k} says what its minutes measure`);
    a.ok(fobEvery(x, k) > 0, `${k} has a base interval`);
    if (k === "other") { a.equal(F.mv, null, "the free-text one prescribes nothing"); continue }
    a.ok(F.gear, `${k} says what kit it needs`);
    a.ok(F.mv.length >= 1, `${k} has at least one movement`);
    for (const [nm, dose] of F.mv) {
      a.ok(nm, `${k} names each movement`);
      a.ok(typeof dose === "string" || typeof dose === "object", `${k} doses each one`);
    }
    a.ok(x.fobLine(k).includes(F.mv[0][0]), `${k} reads as a line`);
  }

  // The original is untouched, so a session logged before any of this still reads right.
  a.equal(x.fobLine("kb"), "Kettlebell swing × 20, then kettlebell snatch × 10 / arm");
  a.equal(x.FOB_SRC[x.FOBBIT.kb.src], "Tactical Barbell II");
  a.equal(x.fobLine("other"), "", "nothing to print for the free-text one");
  a.equal(x.fobLine("nope"), "");

  // Provenance is recorded, because most of the catalog is ours and the Guide says so.
  a.equal(x.fobSrcLabel("kb"), "Tactical Barbell II");
  a.equal(x.fobSrcLabel("massfob"), "Mass Protocol");
  a.equal(x.fobSrcLabel("sandbagbar"), "Ours");
  a.equal(x.fobSrcLabel("nope"), "Ours", "an unknown one is not credited to a book");
  // The whole point of recording a source is that it cannot drift. Anything added from
  // here is ours until somebody has actually found it in a book.
  a.deepEqual(Object.keys(x.FOBBIT).filter((k) => x.FOBBIT[k].src !== "ours").sort(),
    ["combat", "kb", "massfob", "maxstrength", "se", "seamrap"],
    "exactly these six come from a source");
  for (const k of ["maxstrength", "se", "seamrap", "combat"]) a.match(x.fobSrcLabel(k), /^TB article, Mod #[123]$/, k);
});
test("a FOBBIT is chosen per session, over a default, like the activity is", () => {
  const x = app({ now: "2026-10-14" });
  x.plan.startMonday = "2026-09-28"; x.plan.bridge = true; x.bump();
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays("2026-10-12", i))
    .find((dt) => x.dayPlan(dt).t === "hic");

  a.equal(x.defFob(), "kb", "kettlebells unless you say otherwise");
  a.equal(x.fobOf(d), "kb");

  // A plan default.
  x.plan.fobbit = "sandbag"; x.bump();
  a.equal(x.fobOf(d), "sandbag");
  x.plan.fobbit = "nonsense"; x.bump();
  a.equal(x.defFob(), "kb", "and a default that is not on the list falls back");

  // A single session can differ from it.
  x.plan.fobbit = "kb"; x.bump();
  x.setLog(d, "hic.fob", "sandbagheavy");
  a.equal(x.fobOf(d), "sandbagheavy");
  a.equal(x.defFob(), "kb", "without changing the default");
  x.setLog(d, "hic.fob", "rubbish");
  a.equal(x.fobOf(d), "kb", "a stored value that is not on the list falls back too");

  // Choosing through the picker: only a real difference from the default is stored, so
  // changing the default later still moves the sessions that never disagreed with it.
  a.equal(x.setFob(d, "sandbag"), true);
  a.equal(((x.logs[d] || {}).hic || {}).fob, "sandbag");
  a.equal(x.setFob(d, "kb"), true, "picking the default again");
  a.equal(((x.logs[d] || {}).hic || {}).fob, null, "clears the swap rather than pinning it");
  a.equal(x.setFob(d, "nope"), false, "and a value that is not on the list is refused");
  a.equal(((x.logs[d] || {}).hic || {}).fob, null, "with nothing written");

  // It shows on the day, with the movements spelled out rather than typed by hand.
  x.sel = d;
  x.setLog(d, "hic.format", "fobbit");
  x.setLog(d, "hic.fob", "sandbag");
  const card = x.hicCard(x.dayPlan(d), "");
  a.match(card, /data-act-fob/, "a picker on the session");
  a.match(card, /Bear-hug squat|bear-hug squat/, "and the movements it prescribes");
  a.doesNotMatch(card, /placeholder="e\.g\. sandbag clean/, "no free-text box when it is prescribed");

  // Except for the one that is deliberately free text.
  x.setLog(d, "hic.fob", "other");
  a.match(x.hicCard(x.dayPlan(d), ""), /placeholder="e\.g\. sandbag clean/);

  // Setup carries the default, and the Guide lists them all.
  x.view = "setup";
  a.match(x.vSetup(), /data-pbind="fobbit"/);
  const g = x.vGuide();
  for (const [k, F] of Object.entries(x.FOBBIT)) {
    if (F.a) a.ok(g.includes(x.esc(F.name)), `${k} is in the Guide`);
  }
});

test("goals are written once in Setup and kept out of the way", () => {
  const x = app({ now: "2026-10-16" });
  x.plan.programGoals = { aim: "315 squat", by: "2027-03-01", sticking: { bench: "off the chest" }, notes: "bad left wrist" };
  x.bump();
  const h = x.vSetup();
  a.match(h, /<h2>Goals<\/h2>/);
  a.match(h, /data-pbind="programGoals\.aim"[^>]*value="315 squat"/);
  a.match(h, /data-pbind="programGoals\.by"[^>]*value="2027-03-01"/);
  a.match(h, /data-pbind="programGoals\.notes"/);
  // One box per lift you actually train, so the form matches the program.
  for (const k of x.activeLifts()) a.match(h, new RegExp(`data-pbind="programGoals\\.sticking\\.${k}"`), k);
  a.match(h, /value="off the chest"/);
  // It is explicit that nothing here reschedules anything.
  a.match(h, /Nothing here changes the program/);

  // The date is turned into something readable, and a date gone by says so.
  a.match(h, /weeks away\./);
  x.plan.programGoals.by = "2026-01-01"; x.bump();
  a.match(x.vSetup(), /That date has passed\./);
  a.equal(x.weeksUntil("2026-10-16"), "That is today.");
  a.equal(x.weeksUntil("2026-10-20"), "4 days away.");
  a.equal(x.weeksUntil(""), "");

  // And `programGoals` is not the nutrition `goal`, which is a different setting that
  // happens to be spelled almost the same.
  a.equal(typeof x.plan.goal, "string");
  a.equal(typeof x.plan.programGoals, "object");
});

test("the rest timer warns before it ends, and does not sound like the end", async () => {
  const x = app({ now: "2026-10-16" });
  a.equal(x.restWarnSecs(), 10, "ten seconds by default, which is what was asked for");
  x.plan.restWarn = 0; x.bump(); a.equal(x.restWarnSecs(), 0, "and can be turned off");
  x.plan.restWarn = 99; x.bump(); a.equal(x.restWarnSecs(), 10, "a value off the list falls back");
  x.plan.restWarn = 15; x.bump(); a.equal(x.restWarnSecs(), 15);

  // The warning is one short low tone; the finish is three rising ones. If they
  // sounded alike you would have to look at the phone to tell them apart, which is
  // the thing a beep exists to save you.
  x.plan.soundMode = "duck"; x.plan.quietTimer = false; x.bump();
  x.unlockAudio();
  await settle();                                  // the context resumes asynchronously
  x.audio.tones.length = 0; x.buzzes.length = 0;
  x.beepWarn();
  const warn = x.audio.tones.slice();
  x.audio.tones.length = 0;
  x.beep();
  const done = x.audio.tones.slice();
  a.equal(warn.length, 1, "one note");
  a.ok(done.length > warn.length, "against the finish's several");
  a.ok(warn[0].hz < Math.max(...done.map((t) => t.hz)), `lower than the finish: ${warn[0].hz} vs ${done.map((t) => t.hz)}`);
  a.deepEqual(x.buzzes[0], 120, "a single short buzz, not the finish's long-short-long");

  // Once, and not on a rest too short for it to mean anything.
  x.plan.restWarn = 10; x.plan.soundMode = "duck"; x.bump();
  a.equal(x.restWarnDue({ dur: 180 }, 10), true, "a three-minute rest warns at ten");
  a.equal(x.restWarnDue({ dur: 180 }, 11), false, "not before");
  a.equal(x.restWarnDue({ dur: 180 }, 9), false, "and not after, so it cannot repeat");
  a.equal(x.restWarnDue({ dur: 180, warned: true }, 10), false, "already warned");
  a.equal(x.restWarnDue({ dur: 20 }, 10), true, "twenty seconds is exactly twice, so it still warns");
  a.equal(x.restWarnDue({ dur: 15 }, 10), false, "but a fifteen-second rest would warn as it began");
  x.plan.restWarn = 0; x.bump();
  a.equal(x.restWarnDue({ dur: 180 }, 10), false, "off is off");
  x.plan.restWarn = 10; x.bump();

  // Silent means silent, for the warning as much as the finish.
  x.setSoundMode("silent"); x.bump();
  x.audio.tones.length = 0;
  a.equal(x.beepWarn().tones, "silent");
  a.equal(x.audio.tones.length, 0, "nothing played");
});

test("the macro averages say what they average, and over which days", () => {
  const x = app({ now: "2026-10-16" });                     // a Friday
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false;
  x.plan.goal = "gain"; x.plan.proteinPerLb = 0;
  // Five recent days at target, the rest well under, so the windows must disagree.
  const seed = {};
  for (let i = 27; i >= 0; i--) {
    const d = x.addDays("2026-10-16", -i);
    seed[d] = { checkin: { bw: 185, proG: i < 5 ? 240 : 150, carbG: 300, fatG: 90 } };
  }
  x.seed(seed); x.bump();

  a.equal(x.setMacroWin("week"), true);
  a.equal(x.macroWinDays("2026-10-16"), 5, "Monday to Friday");
  a.equal(x.setMacroWin("14"), true);
  a.equal(x.macroWinDays("2026-10-16"), 14);
  a.equal(x.setMacroWin("cycle"), true);
  a.ok(x.macroWinDays("2026-10-16") > 7, "a block reaches past this week");
  a.equal(x.setMacroWin("nonsense"), false, "and only the three exist");

  // Each window gives its own answer, which is the point of having three.
  const avg = (w) => { x.setMacroWin(w); x.bump(); return x.macroMean("2026-10-16", x.macroWinDays("2026-10-16")).p };
  a.equal(avg("week"), 240, "the good week reads as on target");
  a.ok(avg("14") < 200, "a fortnight including the bad days does not");
  a.ok(avg("cycle") < 200);

  // The card never says "eaten" alone, which reads as today and is not: grams are
  // logged the morning after, so today's are never in the average.
  x.setMacroWin("week"); x.bump();
  const h = x.macroCard("2026-10-16");
  // Treatment B: the average is the headline number, so what it is an average of has
  // to sit beside it, in sight -- not folded away, as treatment A had it.
  a.match(h, /class="mb-n">240</, "eaten is the big number");
  a.match(h, /class="note">Averages of days already eaten — 4 of the 5 days since Monday/,
    "and it says, in plain sight, that it is an average of days already eaten");
  a.ok(!/\d+ g eaten/.test(h), "never a bare 'eaten' figure");
  // The formula is the one thing still behind the disclosure.
  a.match(h, /data-act="macrowhy" aria-expanded="false"/);
  a.ok(!/bodyweight × 1.3/.test(h), "folded away by default");
  x.setMacroWhy(true);
  a.match(x.macroCard("2026-10-16"), /bodyweight × 1.3 for protein/);
  x.setMacroWhy(false);

  // On target versus short is the question being asked, so it is answered in words.
  a.match(h, /Protein[\s\S]{0,260}On target/);
  // The verdict carries color as well as words: on a card read between sets, green
  // and red are what gets seen, and a tone that never changes says nothing.
  a.match(h, /class="mb-v ok">On target/);
  a.match(h, /<i class="ok" style="width:100%">/, "and the bar is full and green");
  a.match(h, /aria-expanded="false"/, "and the note reports itself shut");
  x.setMacroWhy(true);
  a.match(x.macroCard("2026-10-16"), /aria-expanded="true"/, "and open when it is");
  x.setMacroWhy(false);
  x.setMacroWin("14"); x.bump();
  a.match(x.macroCard("2026-10-16"), /Protein[\s\S]{0,260}\d+ short/, "and short when it is short");
  a.match(x.macroCard("2026-10-16"), /class="mb-v off">\d+ short/, "in the color that says so");
  a.match(x.macroCard("2026-10-16"), /<i class="off" style="width:\d{1,2}%">/, "with a bar that stops short");

  // A window with hardly anything in it says so rather than averaging two days.
  const y = app({ now: "2026-10-16" });
  y.plan.startMonday = "2026-10-05"; y.plan.bridge = false; y.plan.goal = "gain"; y.plan.proteinPerLb = 0;
  y.seed({ "2026-10-16": { checkin: { bw: 185, proG: 240, carbG: 300, fatG: 90 } } }); y.bump();
  y.setMacroWin("14"); y.bump();
  y.setMacroWhy(true);
  a.match(y.macroCard("2026-10-16"), /Too few to read much into/);

  // Nothing at all explains where the boxes are, and that they are a day behind.
  const z = app({ now: "2026-10-16" });
  z.plan.goal = "gain"; z.plan.bodyweight = 185; z.plan.proteinPerLb = 0; z.bump();
  z.setMacroWhy(true);
  const zh = z.macroCard("2026-10-16");
  a.match(zh, /Nothing logged over/);
  a.match(zh, /they are for the day before, so today[’']s go in tomorrow/);
});

test("every CSS variable the stylesheet uses is one the stylesheet defines", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "public", "app.css"), "utf8");
  // An invented token is invisible until someone looks at it: `var(--card)` with no
  // fallback inherits, and with a wrong fallback it paints. That is how the Setup
  // section headers shipped as black text on a near-black bar -- `--card` does not
  // exist, so the hardcoded #1c1c1e behind it won in light mode.
  const defined = new Set([...css.matchAll(/(--[a-z][\w-]*)\s*:/g)].map((m) => m[1]));
  const used = [...css.matchAll(/var\((--[a-z][\w-]*)/g)].map((m) => m[1]);
  const missing = [...new Set(used)].filter((v) => !defined.has(v));
  a.deepEqual(missing, [], `used but never defined: ${missing.join(", ")}`);

  // And no fallbacks: every token here is always defined, so a fallback can only ever
  // be a wrong color waiting for the token to be misspelled.
  const fallbacks = [...css.matchAll(/var\(--[a-z][\w-]*\s*,[^)]+\)/g)].map((m) => m[0]);
  a.deepEqual(fallbacks, [], `hardcoded fallbacks hide a typo: ${fallbacks.join(" ")}`);

  // The themes must agree on what exists, or a token works in one and not the other.
  const blocks = css.split(/@media|\[data-theme/).filter((b) => b.includes("--ink:"));
  a.ok(blocks.length >= 2, "there is a light theme and a dark one");
  const names = blocks.map((b) => new Set([...b.matchAll(/(--[a-z][\w-]*)\s*:/g)].map((m) => m[1])));
  const base = [...names[0]].filter((n) => !/^--f-|^--r$/.test(n));
  for (let i = 1; i < names.length; i++)
    for (const n of base) a.ok(names[i].has(n), `theme ${i} is missing ${n}`);
});

/* ---------------- morphing ----------------
   The algorithm is tested against a small node tree built by hand rather than parsed
   from HTML: a parser is the one part of this that the browser already provides and
   that a test does not need to re-implement to check the walk. */
function mkDom() {
  let active = null;
  const node = (t, attrs, kids) => {
    const n = {
      nodeType: 1, tagName: t.toUpperCase(), childNodes: [], parentNode: null,
      attributes: Object.entries(attrs || {}).map(([name, value]) => ({ name, value: String(value) })),
      get id() { return (this.attributes.find((a) => a.name === "id") || {}).value || "" },
      get type() { return (this.attributes.find((a) => a.name === "type") || {}).value || "" },
      get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join("") },
      value: "", checked: false,
      getAttribute(k) { const a = this.attributes.find((x) => x.name === k); return a ? a.value : null },
      hasAttribute(k) { return this.attributes.some((x) => x.name === k) },
      setAttribute(k, v) { const a = this.attributes.find((x) => x.name === k); if (a) a.value = String(v); else this.attributes.push({ name: k, value: String(v) }) },
      removeAttribute(k) { this.attributes = this.attributes.filter((x) => x.name !== k) },
      appendChild(c) { c.parentNode = this; this.childNodes.push(c); return c },
      insertBefore(c, ref) {
        if (c.parentNode) c.parentNode.childNodes.splice(c.parentNode.childNodes.indexOf(c), 1);
        c.parentNode = this;
        const i = ref ? this.childNodes.indexOf(ref) : -1;
        if (i < 0) this.childNodes.push(c); else this.childNodes.splice(i, 0, c);
        return c;
      },
      removeChild(c) { this.childNodes.splice(this.childNodes.indexOf(c), 1); c.parentNode = null; return c },
      cloneNode() { const c = node(t, Object.fromEntries(this.attributes.map((a) => [a.name, a.value])));
        c.value = this.value; c.checked = this.checked;
        for (const k of this.childNodes) c.appendChild(k.cloneNode(true)); return c },
    };
    for (const k of kids || []) n.appendChild(k);
    return n;
  };
  const text = (v) => ({ nodeType: 3, nodeValue: v, parentNode: null, childNodes: [],
    cloneNode() { return text(this.nodeValue) } });
  return { node, text, focus: (n) => { active = n }, get active() { return active } };
}

test("morphing keeps the nodes it can and replaces only what changed", () => {
  const x = app();
  const d = mkDom();
  const old = d.node("div", {}, [
    d.node("p", { id: "a" }, [d.text("one")]),
    d.node("p", { id: "b" }, [d.text("two")]),
  ]);
  const keptA = old.childNodes[0], keptB = old.childNodes[1];

  // Same shape, one word changed: both elements survive, only the text is written.
  const next = d.node("div", {}, [
    d.node("p", { id: "a" }, [d.text("one")]),
    d.node("p", { id: "b" }, [d.text("TWO")]),
  ]);
  x.morphChildren(old, next);
  a.equal(old.childNodes[0], keptA, "the untouched node is the same object");
  a.equal(old.childNodes[1], keptB, "and so is the changed one");
  a.equal(keptB.textContent, "TWO", "its text was updated in place");

  // A node inserted above them must not cost them their identity, or anything the
  // browser was holding for them -- focus, caret, scroll -- goes with it.
  const withBanner = d.node("div", {}, [
    d.node("div", { id: "banner" }, [d.text("!")]),
    d.node("p", { id: "a" }, [d.text("one")]),
    d.node("p", { id: "b" }, [d.text("TWO")]),
  ]);
  x.morphChildren(old, withBanner);
  a.equal(old.childNodes.length, 3);
  a.equal(old.childNodes[1], keptA, "the id carried it to its new position");
  a.equal(old.childNodes[2], keptB);

  // And removing it puts them back without rebuilding them.
  x.morphChildren(old, next);
  a.deepEqual(old.childNodes.map((n) => n.id), ["a", "b"]);
  a.equal(old.childNodes[0], keptA);

  // A different tag in the same slot is a different element and is replaced.
  x.morphChildren(old, d.node("div", {}, [d.node("span", { id: "a" }, [d.text("one")])]));
  a.notEqual(old.childNodes[0], keptA, "a <p> is not a <span>");
  a.equal(old.childNodes.length, 1, "and the surplus went");

  // So is the same tag under a different id. Reusing one field as another would
  // carry across whatever the browser was holding for the first -- its value, its
  // caret, its checked state -- and hand it to something else.
  const two = d.node("div", {}, [d.node("input", { id: "squat" }), d.node("input", { id: "bench" })]);
  const squat = two.childNodes[0];
  squat.value = "300";
  x.morphChildren(two, d.node("div", {}, [d.node("input", { id: "dead" }), d.node("input", { id: "bench" })]));
  a.notEqual(two.childNodes[0], squat, "a different id is a different element");
  a.equal(two.childNodes[0].value, "", "so nothing of the old one came with it");
  a.equal(two.childNodes[0].id, "dead");
});

test("morphing updates attributes without rebuilding, and drops the stale ones", () => {
  const x = app();
  const d = mkDom();
  const old = d.node("div", {}, [d.node("button", { id: "go", class: "btn", disabled: "" }, [d.text("Go")])]);
  const btn = old.childNodes[0];
  x.morphChildren(old, d.node("div", {}, [d.node("button", { id: "go", class: "btn primary" }, [d.text("Send")])]));
  a.equal(old.childNodes[0], btn, "same button");
  a.equal(btn.getAttribute("class"), "btn primary", "class updated");
  a.equal(btn.hasAttribute("disabled"), false, "and the attribute that went away is gone");
  a.equal(btn.textContent, "Send");
});

test("morphing never writes into the field being typed in", () => {
  const x = app();
  const d = mkDom();
  const old = d.node("div", {}, [d.node("input", { id: "q", type: "text", value: "" })]);
  const input = old.childNodes[0];
  input.value = "half a sent";                       // what has been typed so far

  // The render is always a keystroke behind. While the field has focus the DOM is the
  // truth, and writing the stale value is what used to jump the caret to the end.
  const realDoc = global.document;
  global.document = { activeElement: input, createElement: () => d.node("div") };
  try {
    x.morphChildren(old, d.node("div", {}, [d.node("input", { id: "q", type: "text", value: "half a sen" })]));
    a.equal(input.value, "half a sent", "what was typed survives");

    // Blurred, the render wins again.
    global.document.activeElement = null;
    x.morphChildren(old, d.node("div", {}, [d.node("input", { id: "q", type: "text", value: "from the plan" })]));
    a.equal(input.value, "from the plan");

    // A checkbox follows the render either way: it has no caret to lose, and its
    // state lives in the plan rather than in what is half-typed.
    const box = d.node("div", {}, [d.node("input", { id: "c", type: "checkbox" })]);
    x.morphChildren(box, d.node("div", {}, [d.node("input", { id: "c", type: "checkbox", checked: "" })]));
    a.equal(box.childNodes[0].checked, true);
    x.morphChildren(box, d.node("div", {}, [d.node("input", { id: "c", type: "checkbox" })]));
    a.equal(box.childNodes[0].checked, false);
  } finally { global.document = realDoc }
});

test("morph falls back to replacing when there is no real DOM to walk", () => {
  const x = app();
  // Which is what the test harness is, and why every other test still passes: a stub
  // element with an innerHTML string and no children gets the old behaviour.
  const stub = { innerHTML: "" };
  a.equal(x.morph(stub, "<p>hello</p>"), false, "it reports that it could not morph");
  a.equal(stub.innerHTML, "<p>hello</p>", "and replaced instead, so nothing is lost");
});

test("anything you tap is big enough to tap", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "public", "app.css"), "utf8");
  // 44px is Apple's figure and the one worth holding to here: this app is used
  // standing, between sets, often with chalk on. Measured before the fix, the primary
  // button was 38, the small one 30, the segmented control 36 and a checkbox 18.
  const MIN = 40;

  // Things that carry cursor:pointer but are not themselves the target.
  const notTargets = [
    ".ch-hit",      // a transparent band inside an SVG chart, sized by the chart
    ".crow-n",      // the name inside a row whose whole height is already the target
    ".acct",        // the header avatar, a fixed 32px brand element with a 44px parent
    "#status.link", // a word inside a sentence, not a control
    ".libinfo",     // a wrapper around a button that has its own size
  ];

  // Braces on both sides of the body, so an @media wrapper is skipped and the
  // rules inside it are matched on their own.
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => [
    sel.replace(/\/\*[\s\S]*?\*\//g, "").trim(),
    body,
  ]);
  // The leading ; or start matters: without it line-height reads as a height.
  const HEIGHT = /(?:^|;)\s*(?:min-)?height:\s*(\d+)px/;
  const tall = (body, sel) => {
    const mh = +(body.match(/(?:^|;)\s*min-height:\s*(\d+)px/) || [])[1] || 0;
    const h = +(body.match(/(?:^|;)\s*height:\s*(\d+)px/) || [])[1] || 0;
    // A control may keep its drawn size and carry the hit area on a ::after instead.
    const hit = rules.find(([s2, b2]) => s2 === sel + "::after" && /height:\s*\d+px/.test(b2));
    return Math.max(mh, h, hit ? +hit[1].match(/height:\s*(\d+)px/)[1] : 0);
  };

  const bases = rules
    .filter(([sel, body]) => /cursor:\s*pointer/.test(body))
    .map(([sel]) => sel)
    .filter((sel) => !notTargets.some((n) => sel.includes(n)));
  a.ok(bases.length > 15, "found the interactive rules");

  // A variant is the same element with a class, state or attribute added — .btn.sm,
  // not .btn .icon and not .btn::after, both of which are something inside it.
  const VARIANT = /^(?:\.[\w-]+|:(?!:)[\w-]+(?:\([^)]*\))?|\[[^\]]*\])*$/;
  const small = [];
  for (const base of bases) {
    // A selector may be declared across several rules; the size can be in any of them.
    const px = Math.max(
      ...rules.filter(([sel]) => sel === base).map(([sel, body]) => tall(body, sel)),
    );
    if (px < MIN) small.push(`${base} (${px || "unset"})`);
  }
  for (const [sel, body] of rules) {
    // A later rule that resizes a variant of a control carries no cursor of its own,
    // so the scan above misses it: .btn.sm is how the small button got to 30px.
    if (bases.includes(sel) || !HEIGHT.test(body)) continue;
    const base = bases.find((b) => sel.startsWith(b) && VARIANT.test(sel.slice(b.length)));
    if (!base) continue;
    const px = tall(body, sel);
    if (px < MIN) small.push(`${sel} (${px})`);
  }
  a.deepEqual(small, [], `tap targets under ${MIN}px: ${small.join("; ")}`);
});

// A seeded two months: sessions done, daily check-ins, conditioning and jumps, so both
// tabs render with their charts on rather than their empty states.
function lived(now) {
  const x = app({ now });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const seed = {};
  for (let i = 60; i >= 1; i--) {
    const d = x.addDays(now, -i), dp = x.dayPlan(d);
    const L = { date: d, checkin: { bw: 185 - i * 0.05, kcal: 3000, protein: 180, carb: 330,
      fat: 90, sleepH: 7, sleepQ: 3, energy: 3, soreness: 2, stress: 2 } };
    if (dp.t !== "off") L.done = true;
    if (dp.hic) L.cond = { mod: "row", f: "gal", v: 2000 + i * 3, u: "m", min: 30 };
    if (dp.plyo) L.jumps = { broad: 90 + i * 0.1 };
    seed[d] = L;
  }
  x.seed(seed); x.bump();
  return x;
}
const charts = (h) => [...h.matchAll(/<svg[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]).filter(Boolean);

test("Status says where you are now, History holds the trend — never both", () => {
  const x = lived("2026-11-11");
  const s = charts(x.vStatus()), hi = charts(x.vHistory());
  a.ok(hi.length >= 2, "History charts something");
  const both = s.filter((c) => hi.includes(c));
  a.deepEqual(both, [], `the same line is drawn on both tabs: ${both.join("; ")}`);
  // The four that moved. Each is a trend over past cycles or weeks, which is the
  // question History answers; Status keeps the current number instead.
  for (const gone of ["max by cycle", "Readiness", "Broad jump"])
    a.ok(!s.some((c) => c.includes(gone)), `Status still charts ${gone}`);
  a.ok(hi.some((c) => c.includes("max by cycle")), "History charts max by cycle");
  a.ok(hi.includes("Readiness"), "History charts readiness");
});

test("Status keeps the current max and its direction without a chart", () => {
  const x = lived("2026-11-11");
  const h = x.vStatus();
  // Treatment B: each lift a row with its max as the big number.
  a.match(h, /<h3>Strength<\/h3>[\s\S]*?class="mbs"/, "the lifts are rows");
  a.match(h, /class="mb-l">Bench press<\/span><span><span class="mb-n">\d+</, "the max is the big number");
  a.ok(!/<h3>Strength<\/h3>[\s\S]{0,4000}class="mb-bar"[\s\S]{0,200}since C1/.test(h), "and no bar: a max has no target to fill toward");
  for (const k of x.activeLifts()) a.ok(h.includes(x.liftName(k)), `${k} is listed`);
  a.match(h, /since C1/, "each row says where the max has gone");
  a.match(h, /Open History/, "and points at the tab that holds the line");
});

test("one fact, one place: readiness and adherence are not said twice on Status", () => {
  const h = lived("2026-11-11").vStatus();
  // It was a 7-day tile here and a 28-day line four cards below. The line is History's.
  a.equal((h.match(/Readiness \u00b7 7 days/g) || []).length, 1, "the readiness tile appears once");
  a.ok(!/Readiness \u00b7 28 days/.test(h), "the 28-day readiness line is not also here");
  a.ok(!/All time/.test(h), "all-time adherence went with the heatmap that shows it");
  a.match(h, /class="heat"/, "the heatmap is the adherence picture");
});

test("what you log daily comes before what you review monthly", () => {
  const h = lived("2026-11-11").vStatus();
  const at = (s) => { const i = h.indexOf(s); a.ok(i > 0, `${s} is on the page`); return i };
  a.ok(at(">Macros<") < at(">Strength<"), "macros before strength");
  a.ok(at(">Bodyweight<") < at(">Strength<"), "bodyweight before strength");
  a.ok(at(">This week<") < at(">Macros<"), "this week stays at the top");
  a.ok(at(">Strength<") < at(">Conditioning<"), "strength before conditioning");
});

// --- The three verdicts at the top of Status ---------------------------------------
// Two of the three follow a line from the books rather than dashboard convention, and
// the tests are written against the book's standard, not against a round number.

function run(now, start, f) {
  const x = app({ now });
  x.plan.startMonday = start; x.plan.bridge = false;
  if (f) f(x);
  x.bump();
  return x;
}
// Every scheduled session in the window, done or skipped as `done` says.
function logWeeks(x, now, days, done) {
  const s = {};
  for (let i = days; i >= 1; i--) {
    const d = x.addDays(now, -i);
    if (x.dayPlan(d).t === "off") continue;
    s[d] = { date: d, done: done(i) };
  }
  x.seed(s);
}

test("TB2 asks for no missed sessions, so Keeping up counts them against none", () => {
  const now = "2026-11-11";
  const perfect = run(now, "2026-10-05", (x) => logWeeks(x, now, 37, () => true));
  const k = perfect.keepingUp(now);
  a.equal(k.cls, "ok");
  a.equal(k.v, "Nothing missed");
  a.match(k.w, /standard the book sets/, "it names the standard rather than a percentage");

  // 16 of 24 is 67%, which a dashboard would call "needs work". The book calls it missed.
  const slack = run(now, "2026-10-05", (x) => logWeeks(x, now, 37, (i) => i % 3 !== 0));
  const s = slack.keepingUp(now);
  a.equal(s.cls, "off");
  a.match(s.v, /^\d+ missed$/);
  a.match(s.w, /none missed/, "and says what the standard is when you are under it");
});

test("a three-day-old program is not told it has already missed two sessions", () => {
  const now = "2026-11-11";
  const k = run(now, "2026-11-09").keepingUp(now);
  a.equal(k.cls, "muted");
  a.equal(k.v, "Nothing to count yet");
  // Four weeks later the same program, still untouched, is judged.
  const later = run("2026-12-09", "2026-11-09").keepingUp("2026-12-09");
  a.equal(later.cls, "off");
});

test("TB2 forbids judging progress inside six months, so Progress is a clock", () => {
  const now = "2026-11-11";
  const x = run(now, "2026-10-05", (x2) => logWeeks(x2, now, 37, () => true));
  const p = x.progressLine(now);
  a.equal(p.cls, "muted", "five good weeks is not a verdict");
  a.match(p.v, /weeks in/);
  a.match(p.w, /six months/, "it says why it is not judging");
  a.ok(!/working|improving|on track/i.test(p.w), "and makes no claim either way");

  // Six months and a day: the book's interval is up and the line changes its job.
  const due = run(now, "2026-05-11", (x2) => { x2.plan.cycleMaxes = { 4: { squat: 325 } } });
  const d = due.progressLine(now);
  a.equal(d.cls, "ok");
  a.match(d.v, /compare/);
  a.match(d.w, /re-assess/);
});

test("a projected max is arithmetic, not evidence, so Progress will not count it", () => {
  const now = "2026-11-11";
  // Nothing retested: every max past cycle 1 is the increment applied over and over.
  const proj = run(now, "2026-05-11");
  a.deepEqual(proj.measuredLifts(5), [], "projections count for nothing");
  a.match(proj.progressLine(now).w, /increment doing arithmetic/);

  // A number typed into the cycle-maxes table is what a retest leaves behind.
  const real = run(now, "2026-05-11", (x) => { x.plan.cycleMaxes = { 4: { squat: 325, bench: 190 } } });
  const m = real.measuredLifts(5);
  a.equal(m.length, 2, "both entered lifts count");
  a.equal(m.find((y) => y.k === "squat").d, 25, "measured against cycle 1, not the cycle before");
  a.equal(m.find((y) => y.k === "bench").d, -10, "a retest that went down counts too");
});

test("Watch leads with the most serious thing and keeps the rest", () => {
  const now = "2026-11-11";
  const quiet = run(now, "2026-10-05", (x) => logWeeks(x, now, 37, () => true));
  a.equal(quiet.watchLine(now).cls, "ok");
  a.equal(quiet.watchLine(now).v, "Nothing flagged");

  const hurt = run(now, "2026-10-05", (x) => {
    const s = {}; let sharp = false;
    for (let i = 20; i >= 1; i--) {
      const d = x.addDays(now, -i);
      if (x.dayPlan(d).t === "off") continue;     // a rest day cannot carry a session
      const L = { date: d, done: true };
      if (i % 7 === 0) { L.pain = "niggle"; L.painAt = ["knee"] }
      if (i <= 5 && !sharp) { L.pain = "sharp"; L.painAt = ["shoulder"]; sharp = true }
      s[d] = L;
    }
    a.ok(sharp, "the fixture actually logged the sharp session");
    x.seed(s);
  });
  const w = hurt.watchLine(now);
  a.equal(w.cls, "off", "sharp pain is the red one");
  a.equal(w.v, "Sharp pain logged");
  a.match(w.w, /Shoulder/, "and the detail survives being summarised");
});

test("Watch ranks a falling readiness above sets that ground, and says both", () => {
  const now = "2026-11-11";
  const x = run(now, "2026-10-05", (x2) => {
    const s = {}, good = { sleepH: 8, sleepQ: 5, energy: 5, soreness: 1, stress: 1 },
      bad = { sleepH: 5, sleepQ: 2, energy: 2, soreness: 4, stress: 4 };
    let gr = 0;
    for (let i = 20; i >= 0; i--) {
      const d = x2.addDays(now, -i);
      const L = { date: d, checkin: i < 7 ? bad : good };
      // Three grinder sets, which is what the end-of-cycle review reads.
      if (x2.dayPlan(d).t === "lift" && gr < 3) { L.done = true; L.lifts = { squat: { grinder: true } }; gr++ }
      s[d] = L;
    }
    a.equal(gr, 3, "the fixture logged three grinders");
    x2.seed(s);
  });
  const w = x.watchLine(now);
  a.equal(w.v, "Readiness falling", "the bigger signal leads");
  a.equal(w.cls, "warn", "neither is red on its own");
  a.match(w.w, /Down \d+ points/, "it says how far");
  a.match(w.w, /grinder sets/, "and the smaller flag is kept, not dropped");
});

test("the verdicts are the first thing on Status, above the orientation", () => {
  const h = lived("2026-11-11").vStatus();
  const vb = h.indexOf('class="vb"');
  a.ok(vb > 0 && vb < h.indexOf("Cycle 2"), "the answer comes before the week number");
  for (const l of ["Keeping up", "Progress", "Watch"]) a.ok(h.includes(">" + l + "<"), l);
  a.ok(!/class="banner (alert|warn)"/.test(h), "the pain banner folded into Watch");
});

// --- what you did last time, next to what you are about to do ----------------------
// Finds an accessory day with a slot on it, and the accessory day before it.
function accDays(x, now, back) {
  const out = [];
  for (let i = back; i >= 0; i--) { const d = x.addDays(now, -i); if (x.dayPlan(d).acc) out.push(d) }
  a.ok(out.length >= 3, "the fixture has accessory days in it");
  return out;
}

test("an accessory shows what you lifted for it last time", () => {
  const now = "2026-11-11";
  const x = app({ now }); x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const days = accDays(x, now, 30), prev = days[days.length - 3], today = days[days.length - 1];
  const slot = x.accSlots(x.dayPlan(prev).acc)[0], id = x.accOn(prev, slot);
  const older = days[days.length - 5];
  x.seed({
    [older]: { date: older, done: true, acc: { sets: { [slot]: [{ w: 40, r: 15 }] } } },
    [prev]: { date: prev, done: true, acc: { sets: { [slot]: [{ w: 50, r: 12 }, { w: 45, r: 10 }] } } },
  });
  x.bump();

  const last = x.accLast(today, slot, id);
  a.equal(last.d, prev, "the most recent session, not the first one on file");
  a.ok(!x.accLastLine(today, slot, id).includes("40 × 15"), "the older one is not what you are chasing");
  a.equal(last.sets.length, 2);
  const line = x.accLastLine(today, slot, id);
  a.match(line, /Last time/);
  a.match(line, new RegExp(x.fmtD(prev, true).replace("/", "\\/")), "and says which day");
  a.match(line, /50 × 12 · 45 × 10/, "every set, in order");
  // Nothing to compare against on the day it was first done.
  a.equal(x.accLastLine(older, slot, id), "", "no line before there is a last time");
  a.match(x.accLastLine(prev, slot, id), /40 × 15/, "and the first session is the second one's target");
});

test("swapping the movement does not compare you against the one you dropped", () => {
  const now = "2026-11-11";
  const x = app({ now }); x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const days = accDays(x, now, 30), prev = days[days.length - 3], today = days[days.length - 1];
  const slot = x.accSlots(x.dayPlan(prev).acc)[0], id = x.accOn(prev, slot);
  const other = x.accFor(slot, id).find((k) => k !== id);
  a.ok(other, "the slot has more than one movement in it");
  x.seed({ [prev]: { date: prev, done: true, acc: { sets: { [slot]: [{ w: 50, r: 12 }] } } } });
  x.bump();
  a.match(x.accLastLine(today, slot, id), /50 × 12/, "same movement, compared");
  a.equal(x.accLastLine(today, slot, other), "", "different movement, nothing claimed");
});

test("a session with the slot left empty is not the one you have to beat", () => {
  const now = "2026-11-11";
  const x = app({ now }); x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const days = accDays(x, now, 40), real = days[days.length - 4], blank = days[days.length - 2],
    today = days[days.length - 1];
  const slot = x.accSlots(x.dayPlan(real).acc)[0], id = x.accOn(real, slot);
  x.seed({
    [real]: { date: real, done: true, acc: { sets: { [slot]: [{ w: 60, r: 8 }] } } },
    // Added the rows and never filled them in, which is not a session.
    [blank]: { date: blank, done: true, acc: { sets: { [slot]: [{}, { w: "", r: "" }] } } },
  });
  x.bump();
  a.equal(x.accLast(today, slot, id).d, real, "it skips back past the empty one");
  a.match(x.accLastLine(today, slot, id), /60 × 8/);
});

test("the comparison reads the way the set would be written down", () => {
  const x = app({ now: "2026-11-11" });
  a.equal(x.accSetText({ w: 60, r: 8 }, false), "60 × 8");
  a.equal(x.accSetText({ r: 12 }, true), "12 reps", "an unloaded bodyweight set is reps");
  a.equal(x.accSetText({ w: 25, r: 8 }, true), "+25 × 8", "a loaded one says so with a plus");
  a.equal(x.accSetText({ w: 60 }, false), "60", "a weight with no reps yet");
  a.equal(x.accSetText({}, false), "", "and an empty set says nothing");
});

test("the accessory card carries the comparison into the session", () => {
  const now = "2026-11-11";
  const x = app({ now }); x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const days = accDays(x, now, 30), prev = days[days.length - 3], today = days[days.length - 1];
  const slot = x.accSlots(x.dayPlan(prev).acc)[0];
  x.seed({ [prev]: { date: prev, done: true, acc: { sets: { [slot]: [{ w: 50, r: 12 }] } } } });
  x.bump();
  a.match(x.accSlotRow(today, slot), /Last time/, "the row the session renders shows it");
});

// --- supplements -------------------------------------------------------------------
function supps(o) {
  const x = app(o || { now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  return x;
}

test("the supplement list is the books', with the doses they give", () => {
  const x = supps();
  // Every entry names its source and gives the book's own dose. Nothing is ours.
  for (const [id, s] of Object.entries(x.SUPP)) {
    a.ok(s.name && s.dose && s.src && s.rec, `${id} is fully attributed`);
    a.match(s.src, /^TB[123]/, `${id} comes from a book`);
    // Only TB3 has a level scheme. TB1 recommends in prose and mandates nothing, so
    // a TB1-only entry carries no level rather than being assigned one.
    if (s.lvl != null) a.ok(s.lvl === 1 || s.lvl === 2, `${id} has TB3's level`);
    // Level 1 and Level 2 are TB3's scheme and nobody else's: TB1 recommends in prose
    // and TB2 says only that supplements "can be helpful and give you a bit of an
    // edge". Stamping a level on their entries would be inventing the book's opinion.
    if (s.lvl != null) a.match(s.src, /TB3/, `${id} only has a level because TB3 gave it one`);
    a.ok(["daily", "pre"].includes(s.when), `${id} says when`);
  }
  // TB1 has a supplements chapter of its own and it is the general one, not mass-only.
  a.match(x.SUPP.creatine.src, /TB1/, "TB1 recommends creatine too");
  a.match(x.SUPP.vitamind.src, /TB1/);
  a.match(x.SUPP.vitamind.rec, /skeptical/, "and its skepticism is carried, not dropped");
  a.match(x.SUPP.creatine.dose, /5 to 10 g/, "TB3's creatine dose");
  a.match(x.SUPP.citrulline.dose, /4 to 6 g, 30 to 45 minutes before/, "TB3's citrulline dose and window");
  a.match(x.SUPP.magnesium.dose, /200 to 300 mg/, "TB3's magnesium dose");
});

test("TB3's Level 1 is mandatory for building mass, and says so only then", () => {
  const x = supps();
  x.plan.stempl = "mass"; x.bump();
  a.equal(x.suppCtx(), "mass");
  a.match(x.suppStanding("creatine"), /Level 1 — the book calls it mandatory/);

  // Off a mass template, "mandatory" is gone -- that is TB3's word for TB3's list,
  // written for building mass. TB1 recommends creatine to everyone on the program, so
  // what is left is TB1's standing rather than nothing at all.
  x.plan.stempl = "operator"; x.bump();
  a.equal(x.suppCtx(), "cond");
  a.ok(!/mandatory/.test(x.suppStanding("creatine")), "not mandated off the mass list");
  a.match(x.suppStanding("creatine"), /TB1 and TB3 . highly recommended/, "but still recommended");
  // A multivitamin is the one the books disagree about: TB3 Level 1 for mass, TB1 on
  // the fence. So off a mass template it stays marked as the mass list's.
  a.match(x.suppStanding("multi"), /for building mass/);
  // TB2's conditioning entries are the ones that apply instead.
  a.match(x.suppStanding("beets"), /^TB2 . worth having/, "TB2's entries are in context here");
  a.ok(!/Level/.test(x.suppStanding("beets")), "and carry no level, because TB2 gives none");
});

test("your own supplements carry no dose, because the books do not give one", () => {
  const x = supps();
  x.plan.suppCustom = [{ id: "mine-fish-oil-1", name: "Fish oil", when: "daily" }];
  x.plan.supps = { "mine-fish-oil-1": true };
  x.bump();
  const e = x.suppAll()["mine-fish-oil-1"];
  a.equal(e.name, "Fish oil");
  a.equal(e.mine, true);
  a.equal(e.dose, undefined, "no dose invented");
  a.equal(e.lvl, undefined, "and no level claimed");
  a.deepEqual(x.suppOn("daily"), ["mine-fish-oil-1"]);
  const card = x.suppSetupCard();
  a.match(card, /Fish oil/);
  a.match(card, /books do not cover/, "and the card says why there is no dose");
});

test("pre-training supplements are on the session, daily ones in the day's log", () => {
  const x = supps();
  x.plan.supps = { creatine: true, caffeine: true, citrulline: true };
  x.bump();
  a.deepEqual(x.suppOn("daily"), ["creatine"]);
  a.deepEqual(x.suppOn("pre"), ["caffeine", "citrulline"]);
  const pre = x.suppCard("2026-11-11", "pre");
  a.match(pre, /20 to 30 minutes before training/, "the window travels with it");
  a.ok(!/Creatine/.test(pre), "the daily one is not on the session card");
  a.ok(!/Caffeine/.test(x.suppCard("2026-11-11", "daily")), "and the reverse");
  a.equal(x.suppCard("2026-11-11", "pre") && x.suppOn("pre").length > 0, true);
});

test("nothing ticked means no supplement cards at all", () => {
  const x = supps();
  a.equal(x.suppCard("2026-11-11", "daily"), "");
  a.equal(x.suppCard("2026-11-11", "pre"), "");
});

test("creatine is counted as a run of days, which is what TB3 cares about", () => {
  const now = "2026-11-11";
  const x = supps({ now });
  x.plan.supps = { creatine: true };
  const s = {};
  for (let i = 1; i <= 20; i++) { const d = x.addDays(now, -i); s[d] = { date: d, supps: { creatine: true } } }
  x.seed(s); x.bump();
  a.equal(x.suppStreak(now, "creatine"), 20, "today is still open, so it does not break the run");
  x.seed({ [now]: { date: now, supps: { creatine: true } } }); x.bump();
  a.equal(x.suppStreak(now, "creatine"), 21, "and ticking today extends it");

  // One skipped day ends the run, because a skipped dose is the thing the book warns about.
  const gap = x.addDays(now, -5);
  x.seed({ [gap]: { date: gap, supps: {} } }); x.bump();
  a.equal(x.suppStreak(now, "creatine"), 5, "the run is only as long as the unbroken tail");
  a.match(x.suppCard(now, "daily"), /5 days.*unbroken/, "and the card says it");
  a.match(x.suppCard(now, "daily"), /month or two without skipping/, "with the book's reason");
});

test("a supplement you stop offering keeps the days you already logged it on", () => {
  const now = "2026-11-11";
  const x = supps({ now });
  x.plan.suppCustom = [{ id: "mine-x", name: "Fish oil", when: "daily" }];
  x.plan.supps = { "mine-x": true };
  x.seed({ [now]: { date: now, supps: { "mine-x": true } } }); x.bump();
  a.equal(x.suppTook(now, "mine-x"), true);
  // What removing it from Setup does, without going through the click handler.
  x.plan.suppCustom = []; delete x.plan.supps["mine-x"]; x.bump();
  a.deepEqual(x.suppOn("daily"), [], "no longer offered");
  a.equal(x.suppTook(now, "mine-x"), true, "but the day it was taken still says so");
});

/* An extracted book that is not readable text is worse than one that is missing.

   `library/` is gitignored, so this test is a no-op on a machine that has not built
   the library -- but on the machine that has, it is the guard that was absent when it
   mattered. tb1.txt carried its special characters as BEL- and NUL-escaped sequences,
   which made the file binary. `file` called it "data" and plain grep printed nothing
   for every pattern, so searching the book for "accessory", "creatine" or "90%"
   returned zero matches and read as an answer. Two conclusions were drawn from those
   zeros and both were wrong. A control byte in a book file now fails here instead. */
test("every extracted book is readable text, not something grep will skip", () => {
  const dir = path.join(__dirname, "..", "library");
  if (!fs.existsSync(dir)) return;                       // nothing built on this machine
  const books = fs.readdirSync(dir).filter((f) => f.endsWith(".txt"));
  if (!books.length) return;
  const bad = [];
  for (const f of books) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    // Tab and newline are the only control characters that belong in extracted text.
    // eslint-disable-next-line no-control-regex -- control characters are what is being counted
    const ctrl = (text.match(/[\x00-\x08\x0b-\x1f\x7f]/g) || []).length;
    if (ctrl) bad.push(`${f}: ${ctrl} control characters — run tools/tb1repair.py`);
    // A replacement character means the bytes were not the encoding we read them as.
    const repl = (text.match(/�/g) || []).length;
    if (repl) bad.push(`${f}: ${repl} replacement characters, so the encoding is wrong`);
  }
  a.deepEqual(bad, [], bad.join("; "));
});

test("the books kept the characters their doses and percentages are written with", () => {
  const dir = path.join(__dirname, "..", "library");
  const tb1 = path.join(dir, "tb1.txt");
  if (!fs.existsSync(tb1)) return;
  const t = fs.readFileSync(tb1, "utf8");
  // Each of these was absent from the file while it was escaped, which is how a
  // percentage in TB1 became unfindable by search and by the coach.
  a.ok(/90%/.test(t), "percentages survived");
  a.ok(/\)/.test(t), "closing brackets survived");
  a.equal((t.match(/\(/g) || []).length, (t.match(/\)/g) || []).length, "and they balance");
  a.ok(/’/.test(t), "apostrophes are apostrophes");
});

test("every supplement the app offers has a name on the Worker side too", () => {
  // The catalogue lives in the client and the Worker holds only the names, so a new
  // entry in one and not the other reaches the coach as a raw id like "vitamind".
  const api = fs.readFileSync(path.join(__dirname, "..", "src", "api.js"), "utf8");
  const block = api.match(/const SUPP_NAMES = \{([\s\S]*?)\};/)[1];
  const known = new Set([...block.matchAll(/(\w+):/g)].map((m) => m[1]));
  const x = app({});
  const missing = Object.keys(x.SUPP).filter((k) => !known.has(k));
  a.deepEqual(missing, [], `the coach would read these as ids: ${missing.join(", ")}`);
});

test("skipping the accessories is a choice about today, not a rule about the week", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.stempl = "operator"; x.bump();
  const wk = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i))
    .find((dt) => x.dayPlan(dt).t === "lift");
  x.sel = d;
  a.equal(x.accSkipped(d), false);
  a.match(x.accCard(wk, x.dayPlan(d)), /acc-slot/, "there to do until you say otherwise");

  x.seed({ [d]: { date: d, acc: { skip: true } } }); x.bump();
  a.equal(x.accSkipped(d), true);
  const card = x.accCard(wk, x.dayPlan(d));
  a.match(card, /Skipped today/);
  a.match(card, /Bring them back/, "and it is reversible");
  a.doesNotMatch(card, /acc-slot/, "the slots are out of the way once skipped");

  // It is today's decision, so tomorrow starts clean.
  const next = x.addDays(d, 1);
  a.equal(x.accSkipped(next), false, "a skip does not carry to the next day");
});

test("a light week shows the accessories with no heavy-week note at all", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.stempl = "operator"; x.bump();
  const wk = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "light");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i))
    .find((dt) => x.dayPlan(dt).t === "lift");
  x.sel = d;
  const card = x.accCard(wk, x.dayPlan(d));
  a.doesNotMatch(card, /Heavy week/, "nothing to say about a light week");
  a.match(card, /acc-slot/);
});

/* The card was fixed first and the walkthrough was not, so on a heavy week the
   accessories were on the day's card and absent from session mode. Worse, session mode
   dropped them for a template that programs its own supplementary work, which the card
   had always been careful not to do: Grey Man's prescribed sets vanished on weeks 3
   and 6. Both of those were the same invented rule, in a second place. */
function liftDayIn(x, tierWanted) {
  const wk = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === tierWanted);
  a.ok(wk, `a ${tierWanted} week exists`);
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i))
    .find((dt) => x.dayPlan(dt).t === "lift");
  a.ok(d, "with a lifting day in it");
  return { wk, d };
}
function accSteps(x, d) { x.sel = d; return x.lsSteps(d).filter((s) => s.type === "acc") }

test("session mode walks the accessories on a heavy week, same as the card", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.stempl = "operator"; x.bump();
  const heavy = liftDayIn(x, "heavy"), light = liftDayIn(x, "light");
  a.ok(accSteps(x, light.d).length > 0, "a light week has them, as it always did");
  a.equal(accSteps(x, heavy.d).length, accSteps(x, light.d).length,
    "and the heavy week has exactly as many — the week does not decide");
});

test("session mode honours the day's skip, which is the decision that does count", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.stempl = "operator"; x.bump();
  const { d } = liftDayIn(x, "heavy");
  a.ok(accSteps(x, d).length > 0);
  x.seed({ [d]: { date: d, acc: { skip: true } } }); x.bump();
  a.equal(accSteps(x, d).length, 0, "skipped on the card means skipped in the walkthrough");
});

test("a template that programs its supplementary work keeps it on a heavy week", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.stempl = "greyman";
  x.plan.waves.greyman = x.clone(x.STEMPL.greyman.wave);
  x.plan.waves.greyman[2].p = 90; x.bump();
  const { d } = liftDayIn(x, "heavy");
  a.ok(accSteps(x, d).length > 0, "the book programmed this work, so the walkthrough runs it");
});

test("the week ahead no longer tells you the accessories are off", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "app", "18-week-summary.js"), "utf8");
  // The pushed string, not the file: a comment explaining the removal mentions the
  // old wording, and matching that would make this pass for the wrong reason.
  const said = [...src.matchAll(/ahead\.push\('([^']*)'\)/g)].map((m) => m[1]).join(" | ");
  a.ok(said.includes("A heavy week:"), "the heavy-week line is still said");
  a.ok(!said.includes("Accessories are off"), "but not that one, which was our rule as the book's");
  a.ok(said.includes("costing you the main lifts"), "replaced by the test the book gives");
});

test("the deload still drops the accessories, and admits whose idea that is", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.deloadEvery = 1; x.bump();
  const wk = x.weeks().find((w) => w.kind === "deload");
  a.ok(wk, "a deload week exists");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i))
    .find((dt) => x.dayPlan(dt).t === "lift");
  x.sel = d;
  const card = x.accCard(wk, x.dayPlan(d));
  a.match(card, /None this week/, "checked against the books and kept: both mean a harder stop");
  a.doesNotMatch(card, /acc-slot/);
  // The difference from the heavy-week rule, which was stated as though it were the
  // book's: this one says out loud that it is ours, and so is the deload week.
  a.match(card, /<b>Ours<\/b>/);
  a.match(card, /TB1 prescribes no strength deload/);
  // Session mode agrees with the card, which is the thing that went wrong last time.
  a.equal(x.lsSteps(d).filter((s) => s.type === "acc").length, 0, "and the walkthrough matches");
});

/* TB2, BLACK PROTOCOL - EASY WEEK PRINCIPLE: "Every third week, (3, 6, 9) make your
   conditioning sessions easy. Cut the number of rounds in half, lower the duration
   and/or intensity." The timing was already right -- the same page says the easy week
   "purposely coincides with Tactical Barbell's strength training heavy weeks (90%-95%
   loads)" -- but the amount was the lowest prescribed option rather than half, and for
   four of the seven formats the lowest option IS the default. */
test("the easy week halves the rounds, which is the number TB2 gives", () => {
  const x = app({ now: "2026-11-11" });
  for (const [fmt, r] of Object.entries(x.IV)) {
    if (!r.rounds) continue;
    const base = r.def || r.rounds[0];
    a.equal(x.easeRounds(r, fmt, false, false), base, `${fmt} is untouched normally`);
    a.equal(x.easeRounds(r, fmt, false, true), Math.max(1, Math.round(base / 2)),
      `${fmt} is halved on an easy week`);
  }
  // The four that used to change by nothing at all.
  for (const fmt of ["map", "anaerobic", "threshold", "long"]) {
    const r = x.IV[fmt], base = r.def || r.rounds[0];
    a.ok(x.easeRounds(r, fmt, false, true) < base, `${fmt} actually comes down now`);
    a.equal(x.easeRounds(r, fmt, true, false), r.rounds[0], "a soft day is still the low option");
  }
});

test("a soft day and an easy week together take the lower of the two", () => {
  const x = app({ now: "2026-11-11" });
  // hillsprint is the one where our soft-day rule bites harder than the book's half.
  const hs = x.IV.hillsprint;
  a.equal(x.easeRounds(hs, "hillsprint", true, false), 3, "soft picks the lowest option");
  a.equal(x.easeRounds(hs, "hillsprint", false, true), 3, "half of six is three as well");
  // sprints is the one where halving bites harder than the lowest option.
  const sp = x.IV.sprints;
  a.equal(x.easeRounds(sp, "sprints", true, false), 5);
  a.equal(x.easeRounds(sp, "sprints", false, true), 4, "half of eight");
  a.equal(x.easeRounds(sp, "sprints", true, true), 4, "both: the lower one wins");
});

test("your own round count is what gets halved, not the book's default", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.ivRounds = { map: 10 }; x.bump();
  a.equal(x.easeRounds(x.IV.map, "map", false, false), 10, "your setting stands normally");
  a.equal(x.easeRounds(x.IV.map, "map", false, true), 5, "and it is yours that is halved");
});

test("the easy week reaches the session, not just the helper", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const heavy = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  const light = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "light");
  const hicDay = (wk) => [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i))
    .find((d) => x.dayPlan(d).t === "hic" && x.effFmt(d) && x.effFmt(d) !== "liss");
  const hd = hicDay(heavy), ld = hicDay(light);
  a.ok(hd && ld, "both weeks have an interval session");
  const hf = x.effFmt(hd), lf = x.effFmt(ld);
  a.ok(x.ivOpts(hd, hf).rounds < x.ivOpts(ld, lf).rounds || hf !== lf,
    "the heavy week's session is shorter");
  a.equal(x.ivOpts(hd, hf).rounds, Math.max(1, Math.round(x.ivOpts(ld, hf).rounds / 2)),
    "and it is half, for the same format");
});

/* By request: TB2 says to cut the sessions in half on Operator's 95% week, and the
   Rounds buttons only offered the book's range -- half of map's eight is four, below it,
   and threshold and long had no picker at all. Any count is yours to pick now. */
test("the rounds picker takes any count, and shows the halved one on the easy week", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const heavy = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(heavy.monday, i)).find((dd) => x.dayPlan(dd).t === "hic");
  x.sel = d;
  x.seed({ [d]: { date: d, hic: { format: "map", mod: "run" } } }); x.bump();
  let card = x.hicCard({ t: "hic", fmt: "map" }, "");
  a.equal(x.ivOpts(d, "map").rounds, 4, "half of map's eight");
  a.match(card, /data-act="ivopt" data-k="rounds" data-v="4" aria-pressed="true"/, "a button for it, lit, though the book's range starts at 8");
  a.match(card, /data-bind="hic\.iv\.rounds"/, "and a field for any other number");
  a.match(card, /this week is eased below it/);

  // Threshold is four rounds and nothing else in the book, so it used to have no picker.
  x.setLog(d, "hic.format", "threshold"); x.setLog(d, "hic.iv.rounds", 2); x.bump();
  card = x.hicCard({ t: "hic", fmt: "threshold" }, "");
  a.equal(x.ivOpts(d, "threshold").rounds, 2);
  a.match(card, /data-bind="hic\.iv\.rounds"/);
  a.equal(x.ivParts(x.ivSegments("threshold", x.ivOpts(d, "threshold"))).rounds, 2, "and the timer runs two");

  // Nonsense in the field falls back, and a huge number stops at the cap.
  x.setLog(d, "hic.iv.rounds", 0); x.bump();
  a.equal(x.ivOpts(d, "threshold").rounds, x.ivOpts(d, "threshold").def);
  x.setLog(d, "hic.iv.rounds", 5000); x.bump();
  a.equal(x.ivOpts(d, "threshold").rounds, x.FREE_MAX_ROUNDS);
});

test("an eased session is not remembered as your round count", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.ivRounds = { map: 10 }; x.bump();
  const heavy = x.weeks().find((w) => w.kind === "cycle" && x.tier(+x.wkRx(w).p) === "heavy");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(heavy.monday, i)).find((dd) => x.dayPlan(dd).t === "hic");
  x.sel = d; x.bump();
  a.ok(x.ivOpts(d, "map").ease, "the 95% week");
  x.ivStart("map");
  a.equal(x.plan.ivRounds.map, 10, "the half was for this week; next week is ten again");
});

// --- warm-up routines --------------------------------------------------------------
test("90/90 breathing and hip switches are in every routine, whichever is picked", () => {
  const x = app({});
  for (const k of Object.keys(x.WARM_ROUTINES)) {
    x.plan.warmRoutine = k;
    if (k === "mine") x.plan.warmCustom = [["Hip airplane", "8 per side"]];
    x.bump();
    const names = x.warmItems().map((i) => i.n);
    a.ok(names.some((n) => /90\/90 breathing/.test(n)), `${k} has 90/90 breathing`);
    a.ok(names.some((n) => /90\/90 hip switches/.test(n)), `${k} has the hip switches`);
    a.equal(new Set(names).size, names.length, `${k} lists nothing twice`);
  }
});

test("Agile 8 is DeFranco's, at his doses, and is not claimed as the book's", () => {
  const x = app({});
  const names = x.AGILE8.map((i) => i.n).join(" | ");
  // The original, from "Training Rules for Washed-up Meatheads". Copies of this routine
  // differ: several swap in frog jumps or a bent-knee iron cross. The original has
  // mountain climbers and neither of those, so a copy drifting in should fail here.
  a.equal(x.AGILE8.length, 8, "eight, as the name says");
  for (const m of ["Foam roll IT band", "Foam roll adductors", "Rollovers into V-sits",
    "Fire hydrant circles", "Mountain climbers", "Groiners"])
    a.ok(names.includes(m), `${m} is in it`);
  a.ok(!/frog jump|iron cross/i.test(names), "and the variants' movements are not");
  const dose = (n) => x.AGILE8.find((i) => i.n.includes(n)).d;
  a.match(dose("Rollovers"), /^10 reps$/);
  a.match(dose("Mountain climbers"), /^20 total$/);
  a.match(dose("Groiners"), /10 reps, hold the last 10 sec/);
  a.match(dose("Static hip flexor"), /3 × 10 sec per leg/);
  a.match(x.WARM_ROUTINES.agile8.note, /DeFranco/, "attributed to him, not to the books");
  for (const i of x.AGILE8) a.ok(i.d, `${i.n} carries its dose`);
});

test("your own warm-up is yours, parsed the way the mobility lists are", () => {
  const x = app({});
  x.plan.warmRoutine = "mine";
  x.plan.warmCustom = [["Hip airplane", "8 per side"], ["Dead hang", ""], null, ["", "x"]];
  x.bump();
  const mine = x.warmMine();
  a.deepEqual(mine.map((i) => i.n), ["Hip airplane", "Dead hang"], "blanks are dropped");
  a.equal(mine[0].d, "8 per side");
  a.equal(mine[1].d, "", "a movement with no dose is still a movement");
  a.equal(x.warmItems().length, 4, "two of yours on top of the two that are always there");
  // Nothing is invented for it: no dose guidance, no short version.
  a.equal(x.WARM_ROUTINES.mine.short, undefined);
});

test("a short version belongs to the routine, not to whichever items are flagged", () => {
  const x = app({});
  // The core pair is marked short, so inferring from the items would offer Agile 8 an
  // empty "Short · " button.
  a.ok(x.WARM_CORE.every((i) => i.s), "the core pair is in the short version");
  a.equal(x.WARM_ROUTINES.ours.short, "7 min");
  a.equal(x.WARM_ROUTINES.agile8.short, undefined);
  x.plan.warmRoutine = "agile8"; x.bump();
  const card = x.warmupCard("2026-11-11");
  a.ok(!/Short · <\/button>|Short · "/.test(card), "no empty short button");
  a.ok(!/data-act="wshort"/.test(card), "and no version toggle at all");
  x.plan.warmRoutine = "ours"; x.bump();
  a.match(x.warmupCard("2026-11-11"), /data-act="wshort"/, "ours still has one");
});

/* The heavy-week rule was fixed in one of its three homes and shipped broken. The
   warm-up list has four readers, so this asserts they agree rather than trusting that
   I found them all. */
test("every reader of the warm-up walks the routine that is selected", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.warmRoutine = "agile8";
  x.bump();
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays("2026-11-09", i))
    .find((dt) => x.dayPlan(dt).t === "lift");
  x.sel = d;
  const want = x.warmItems().map((i) => i.n);
  a.deepEqual(x.gdItems("warmup", d).map((i) => i.name), want, "the guided walkthrough");
  const card = x.warmupCard(d);
  for (const n of want) a.ok(card.includes(esc0(n)), `the card lists ${n}`);
  a.ok(!card.includes("Couch stretch"), "and nothing from the routine that is not picked");
});
function esc0(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") }

test("every movement in every warm-up routine explains itself", () => {
  const x = app({});
  // Including yours, which cannot be explained and so must not pretend to be.
  for (const k of ["ours", "agile8"]) {
    x.plan.warmRoutine = k; x.bump();
    for (const w of x.warmItems()) {
      const e = x.mlibEntry(w.n);
      a.ok(e, `${k}: ${w.n} has an entry`);
      for (const f of ["setup", "exec", "cues", "errors"]) a.ok(e[f], `${k}: ${w.n} has ${f}`);
    }
  }
  x.plan.warmRoutine = "mine"; x.plan.warmCustom = [["Hip airplane", "8 per side"]]; x.bump();
  a.equal(x.mlibEntry("Hip airplane"), null, "nothing invented for a movement you typed in");
});

test("the Agile 8 descriptions are DeFranco's where he gave one, and say so where not", () => {
  const x = app({});
  // His own text covers these: the roll method, the cross-legged ball position, the
  // groiner cue and the one-side-at-a-time hip flexor hold.
  a.match(x.MLIB.a8itb.exec, /just under the hip/);
  a.match(x.MLIB.a8add.exec, /just below the groin crease/);
  a.match(x.MLIB.a8glute.note, /Feel free to cry/, "his whole note on it, kept");
  a.match(x.MLIB.a8groiner.cues, /push the knees outward/);
  a.match(x.MLIB.a8hipflex.exec, /Finish one side before switching/);
  // These three he shows in a video instead, so the description is the standard
  // movement and the note refuses to pass it off as his.
  for (const id of ["a8roll", "a8hydrant", "a8mtn"])
    a.match(x.MLIB[id].note, /shows this one in a video rather than describing it/,
      `${id} says where its description came from`);
  // And the ones he did describe make no such disclaimer.
  for (const id of ["a8itb", "a8add", "a8groiner", "a8hipflex"])
    a.ok(!/video/.test(x.MLIB[id].note || ""), `${id} needs no disclaimer`);
});

test("the Guide keeps Agile 8 together and names its author", () => {
  const g = app({}).vGuide();
  a.match(g, /Agile 8 · Joe DeFranco/, "one group, attributed");
  for (const id of ["a8itb", "a8add", "a8glute", "a8roll", "a8hydrant", "a8mtn", "a8groiner", "a8hipflex"])
    a.ok(g.includes(`data-px="ml-${id}"`), `${id} is reachable from the Guide`);
});

// --- the movement library, mid-session ---------------------------------------------
function gdBox() { return (global.document.getElementById("gd-in") || {}).innerHTML || "" }

test("the guided warm-up can show you how to do the movement you are on", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.warmRoutine = "agile8"; x.bump(); x.sel = "2026-11-11";
  x.guide = { kind: "warmup", date: "2026-11-11", pos: 2, how: false };
  x.gdRender();
  const shut = gdBox();
  a.match(shut, /data-gd="how"/, "there is a button for it");
  a.match(shut, /aria-expanded="false"/);
  a.ok(!/gd-how/.test(shut), "and it is closed, so the timer keeps the screen");
  a.ok(!/outer thigh/.test(shut), "the text is not rendered until asked for");

  a.equal(x.gdHow(), true, "tapping it turns it on");
  x.gdRender();
  const open = gdBox();
  a.match(open, /class="gd-how"/);
  a.match(open, /Setup\./);
  a.match(open, /Execution\./);
  a.match(open, /outer thigh/, "the entry for the movement you are actually on");
  a.match(open, /Hide how/, "and the button says what it will do now");
  a.equal(x.gdHow(), false, "and tapping it again turns it off");
  x.gdRender();
  a.ok(!/gd-how/.test(gdBox()), "the panel goes with it");
});

test("the how-to follows you from one movement to the next, and off again", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.warmRoutine = "agile8"; x.bump(); x.sel = "2026-11-11";
  x.guide = { kind: "warmup", date: "2026-11-11", pos: 2, how: true };
  x.gdRender();
  a.match(gdBox(), /outer thigh/, "IT band on movement three");
  // Someone learning a routine wants it the whole way through, so it stays on.
  x.guide.pos = 3; x.gdRender();
  const next = gdBox();
  a.match(next, /class="gd-how"/, "still open on the next movement");
  a.match(next, /inner thigh/, "and it is the next movement's entry, not the last one's");
  a.ok(!/outer thigh/.test(next), "the previous one is gone");
});

test("a movement with no entry gets no button rather than an empty panel", () => {
  const x = app({ now: "2026-11-11" });
  x.plan.warmRoutine = "mine";
  x.plan.warmCustom = [["Hip airplane", "8 per side"]];
  x.bump(); x.sel = "2026-11-11";
  const items = x.gdItems("warmup", "2026-11-11");
  const i = items.findIndex((it) => it.name === "Hip airplane");
  a.ok(i >= 0, "the movement you typed in is in the walkthrough");
  x.guide = { kind: "warmup", date: "2026-11-11", pos: i, how: true };
  x.gdRender();
  const h = gdBox();
  a.ok(!/data-gd="how"/.test(h), "nothing to offer, so nothing is offered");
  a.ok(!/class="gd-how"/.test(h), "and no empty panel even with it switched on");
  // The core pair is still explained, because those are ours.
  x.guide.pos = 0; x.gdRender();
  a.match(gdBox(), /data-gd="how"/, "90/90 breathing still explains itself");
});

test("session mode names the routine's own length, not the one it used to assume", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "app", "13-session-mode.js"), "utf8");
  a.ok(!/'7 min'|12–15 min/.test(src), "the old hardcoded pair is gone");
  a.match(src, /warmRoutine\(\)\.mins/, "it asks the routine instead");
});

/* ---------------- 3.25: the timer, taken apart again ----------------
   Each test here was written first and failed against 3.24, because each one is a way
   the timer actually went quiet. */

test("REPRO: an interrupted channel is woken straight away, before any sound needs it", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); await settle();
  // What speech, a call or another app does on iOS. Before 3.25 nothing noticed: the
  // channel sat parked until a sound was asked for, and tone() never woke it at all.
  x.audio.interrupt();
  a.equal(x.audioState().ctx, "interrupted");
  await settle();
  a.equal(x.audioState().ctx, "running", "the watcher woke it on its own");
  x.audio.tones.length = 0;
  x.sfx("go");
  a.equal(x.audio.tones.length, 1, "so the interval cue plays at once");
});

test("REPRO: if the channel is still parked when a sound is due, the sound wakes it", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); await settle();
  // Parked while the page was hidden, when the watcher deliberately leaves it alone.
  document.visibilityState = "hidden";
  x.audio.interrupt();
  document.visibilityState = "visible";
  await settle();
  a.equal(x.audioState().ctx, "interrupted", "still parked when the cue comes due");
  x.audio.tones.length = 0;
  const before = x.audio.resumes;
  a.equal(x.sfx("go"), "resuming");
  a.ok(x.audio.resumes > before, "the cue tries to wake it -- tone() never did");
  a.equal(x.audio.tones.length, 0, "and schedules nothing against the parked clock");
  await settle();
  a.equal(x.audio.tones.length, 1, "it plays once the channel is running");
  a.ok(x.audio.tones[0].at >= 5, "on the post-wake clock");
});

test("a wake iOS refuses is written down, not swallowed", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); await settle();
  document.visibilityState = "hidden"; x.audio.interrupt(); document.visibilityState = "visible";
  x.audio.refuse = true;
  x.audio.tones.length = 0;
  x.sfx("done");
  await settle(); await settle();
  a.equal(x.audio.tones.length, 0, "nothing could play");
  a.match(x.tlogText(), /sound · done · wake refused/, "and the log says why, so the next report has it");
  // Then a tap comes, which iOS does honour, and the channel is back.
  x.audio.refuse = false;
  x.audio.fire("pointerdown");
  await settle();
  a.equal(x.audioState().ctx, "running", "a tap anywhere wakes it");
  a.match(x.tlogText(), /woken by a tap/);
});

test("REPRO: the guided walkthrough's sounds use the same path as the rest beep", () => {
  // tone() had none of the fixes beep() got. If any second path exists, the next fix
  // lands in one of them and not the other, which is how this happened.
  const files = fs.readdirSync(path.join(__dirname, "..", "src", "app")).filter((f) => f.endsWith(".js"));
  const offenders = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(__dirname, "..", "src", "app", f), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const n = (src.match(/createOscillator\(/g) || []).length;
    if (n) offenders.push(`${f}:${n}`);
  }
  a.deepEqual(offenders, ["10-rest-timer.js:1"], "exactly one place makes a tone: " + offenders.join(", "));
  a.ok(!/function tone\(/.test(files.map((f) => fs.readFileSync(path.join(__dirname, "..", "src", "app", f), "utf8")).join("\n")),
    "and the old path is gone, so nothing can call it");
});

test("REPRO: the rest warning does not speak, because speech can stop the end beep", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.voice = true; x.bump();
  x.unlockAudio();
  x.audio.said.length = 0;
  x.startRest("squat", "Squat · set 2", 60);
  // Put the rest at exactly ten seconds out and let the tick find it.
  x.rest.end = Date.now() + 9500; x.tickRest();
  a.equal(x.rest.warned, true, "the warning fired");
  a.deepEqual(x.audio.said.map((s) => s.text), [], "and nothing was spoken mid-rest");
});

test("REPRO: nothing is spoken after the warning either, once its tone has finished", async () => {
  // Speech waits for a tone to end, so checking straight away would pass even if the
  // warning still spoke. Wait out the tone and look again.
  const x = app({ now: "2026-10-19" });
  x.plan.voice = true; x.bump();
  x.unlockAudio(); x.audio.ctx.state = "running"; x.audio.said.length = 0;
  x.startRest("squat", "Squat · set 2", 60);
  x.rest.end = Date.now() + 9500; x.tickRest();
  await new Promise((r) => setTimeout(r, x.sfxLen("warn") * 1000 + 250));
  a.deepEqual(x.audio.said.map((s) => s.text), [], "still nothing");
});

test("REPRO: each note is held, not a blip", () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio();
  x.audio.ctx.state = "running";
  x.audio.tones.length = 0;
  x.sfx("done");
  const n = x.audio.tones[0];
  const peak = Math.max(...n.env.map((p) => p.v));
  a.ok(peak >= 0.99, `full scale, not half: peak ${peak}`);
  // Time spent at or near the peak. The old exponential decay spent ~12 ms there.
  const atPeak = n.env.filter((p) => p.v >= peak * 0.99).map((p) => p.t);
  const held = Math.max(...atPeak) - Math.min(...atPeak);
  a.ok(held >= 0.12, `held at full volume for ${Math.round(held * 1000)} ms`);
  a.ok(!n.env.some((p) => p.k === "exp"), "no exponential decay");
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The envelope a gain node recorded: its peak, and how long it stayed within 1% of it.
function envOf(tone) {
  const peak = Math.max(...tone.env.map((p) => p.v));
  const near = tone.env.filter((p) => p.v >= peak * 0.99).map((p) => p.t);
  return { peak, held: Math.max(...near) - Math.min(...near) };
}
function running(x) { x.unlockAudio(); x.audio.ctx.state = "running"; x.audio.tones.length = 0 }

test("every sound is at least twice as loud, at the pitch it always had", () => {
  const x = app({ now: "2026-10-19" });
  // The pitches before 3.25, sound by sound. Louder was the ask, not different: the
  // finish should still sound like the finish.
  const was = { done: [880, 880, 1320], warn: [587], go: [1320], easy: [660], tick: [880],
    ivdone: [880, 880, 1320], hold: [1320], side: [660], gdone: [880, 1320] };
  // The old peaks were 0.5 (0.35 for the warning). Twice the amplitude is the floor.
  const oldPeak = { warn: 0.35 };
  for (const [name, hz] of Object.entries(was)) {
    running(x);
    x.sfx(name);
    a.deepEqual(x.audio.tones.map((t) => t.hz), hz, `${name} keeps its notes`);
    for (const t of x.audio.tones) {
      const e = envOf(t), floor = 2 * (oldPeak[name] || 0.5) * (name === "tick" ? 0.8 : 1);
      a.ok(e.peak >= Math.min(1, floor) - 1e-9, `${name} ${t.hz} Hz peaks at ${e.peak}`);
      a.ok(e.peak <= 1, `${name} never past full scale`);
      // Held for most of the note. The old envelope spent about 12 ms near its peak.
      a.ok(e.held >= 0.06, `${name} ${t.hz} Hz held ${Math.round(e.held * 1000)} ms`);
    }
  }
});

test("the tones a phone speaker cannot reproduce carry harmonics it can", () => {
  const x = app({ now: "2026-10-19" });
  // Below about 1 kHz a phone speaker loses ~12 dB an octave. The fundamental stays so
  // the ear still hears the low note; the harmonics are what reaches it.
  for (const name of ["warn", "easy", "side"]) {
    running(x); x.sfx(name);
    const t = x.audio.tones[0];
    a.ok(t.hz < 1000, `${name} is below the speaker's resonance`);
    a.equal(t.type, "custom", `${name} is a periodic wave, not a bare sine`);
    a.ok(t.wave.imag.filter((v) => v > 0).length >= 3, `${name} has a fundamental and two harmonics`);
  }
  // Above it, a sine is already where the speaker works, and harmonics would only push
  // the peak up for no gain.
  running(x); x.sfx("go");
  a.equal(x.audio.tones[0].type, "sine");
});

test("speech never starts while a tone is still sounding", async () => {
  const x = app({ now: "2026-10-19" });
  x.plan.voice = true; x.bump();
  running(x); x.audio.said.length = 0;
  x.sfx("done");
  a.ok(x.sfxUntil > Date.now(), "the sound marks how long it lasts");
  x.say("Rest over.");
  a.deepEqual(x.audio.said, [], "so speech asked for during it waits");
  // Shorten the wait rather than sit through the whole beep.
  x.sfxUntil = Date.now() + 20;
  x.say("Next: squat.");
  await sleep(60);
  a.ok(x.audio.said.some((s) => s.text === "Next: squat."), "and goes once the tone is over");
});

test("the log says how late each rest's end was noticed", () => {
  const x = app({ now: "2026-10-19" });
  running(x);
  x.startRest("squat", "Squat · set 2", 120);
  // Forty seconds past the end with no tick: the screen was asleep.
  x.rest.end = Date.now() - 40000; x.tickRest();
  a.match(x.tlogText(), /rest · over \(40 s late\)/, "a late beep is visible as late, not as missing");
  a.match(x.tlogText(), /rest · started \(120 s\)/);
});

test("the log holds a long session, folds repeats, and copies with the version attached", () => {
  const x = app({ now: "2026-10-19" });
  for (let i = 0; i < 500; i++) x.tlog("test", "event " + i);
  let lines = x.tlogText().split("\n");
  a.equal(lines.length, x.TLOG_MAX, "capped");
  a.match(lines[lines.length - 1], /event 499/, "newest last");
  a.match(x.tlogReport(), /^Operator \+ Black .* timer log/);
  // The 3-2-1 is three identical lines a segment, and three a segment is what used to
  // push the interesting part of a session off the end.
  const y = app({ now: "2026-10-19" });
  y.tlog("sound", "tick \u00b7 played"); y.tlog("sound", "tick \u00b7 played"); y.tlog("sound", "tick \u00b7 played");
  y.tlog("sound", "go \u00b7 played");
  // The page writes one line of its own when it loads; that is not what is counted here.
  lines = y.tlogText().split("\n").filter((l) => !/app · started/.test(l));
  a.equal(lines.length, 2, "the three ticks are one line");
  a.match(lines[0], /tick \u00b7 played \u00d73/, "with the count on it");
  a.match(lines[1], /go \u00b7 played/, "and a different sound is its own line");
});

test("a whole HIC session fits in the log, which is the point of keeping one", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.soundMode = "duck"; x.plan.ivRounds = { map: 8 }; x.bump();
  x.unlockAudio(); x.audio.ctx.state = "running";
  const o = Object.assign(x.ivOpts("2026-10-19", "map"), { rounds: 8, warm: true });
  const segs = x.ivSegments("map", o);
  a.equal(segs.length, 22, "warm-up plus eight rounds");
  // What a session writes: the change cue for each segment, and its 3-2-1 folded to one.
  for (const s of segs) { x.sfx(s.k === "work" ? "go" : "easy"); for (let i = 0; i < 3; i++) x.sfx("tick") }
  // Past the line the page writes when it loads, which is the app starting, not the session.
  const lines = x.tlogText().split("\n").filter((l) => !/app · started/.test(l));
  a.ok(lines.length < x.TLOG_MAX, `a session writes ${lines.length} lines, under the ${x.TLOG_MAX} cap`);
  a.match(lines[0], /channel opened|easy|go/, "and the first line is still the start of the session");
});

test("a wake that never answers leaves a line saying so, not nothing at all", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); await settle();
  // WebKit leaves resume() pending for the length of an interruption. Before, the only
  // log line came from the callback, so a sound lost this way wrote nothing.
  x.audio.ctx.state = "interrupted";
  x.audio.ctx.resume = () => new Promise(() => {});
  a.equal(x.sfx("go"), "resuming");
  a.match(x.tlogText(), /go \u00b7 waking/, "the attempt is on the record straight away");
  await new Promise((r) => setTimeout(r, 2100));
  a.match(x.tlogText(), /go \u00b7 wake never answered/, "and is marked lost once it is clear it is");
  a.equal(x.tlogText().split("\n").filter((l) => /go \u00b7/.test(l)).length, 1, "as one line, amended, not two");
});

test("a running timer says when nothing will make a sound once the screen is off", () => {
  const x = app({ now: "2026-10-19" });
  const keepN = window.Notification, keepP = window.PushManager;
  try {
    // The page is frozen while the phone is locked, so the only thing that can make a
    // noise is the alert the server holds. Off means this session goes quiet with the
    // screen, and that belongs on the timer, not three taps away in Setup.
    window.PushManager = function () {}; window.Notification = { permission: "granted" };
    global.Notification = window.Notification;
    x.startRest("squat", "Squat · set 2", 120);
    const tag = document.getElementById("rest-push");
    a.equal(tag.hidden, false, "the rest bar says so");
    a.match(tag.textContent, /tap for sound when locked/, "and offers the one tap that fixes it");
    // Turned on, there is nothing to say.
    localStorage.setItem("ob.push", JSON.stringify("https://push.example/abc"));
    x.showCover();
    a.equal(tag.hidden, true);
    // Blocked in iOS Settings is a different sentence: no tap here will fix it.
    localStorage.removeItem("ob.push");
    window.Notification = { permission: "denied" }; global.Notification = window.Notification;
    x.showCover();
    a.match(document.getElementById("rest-push").textContent, /blocked/i);
    // And it goes away with the timer.
    x.stopRest();
    a.equal(document.getElementById("rest-push").hidden, true);
  } finally { window.Notification = keepN; global.Notification = keepN; window.PushManager = keepP }
});

test("the interval panel carries the same warning, since that is the screen in front of you", () => {
  const x = app({ now: "2026-10-19" });
  const keepN = window.Notification, keepP = window.PushManager;
  try {
    window.PushManager = function () {}; window.Notification = { permission: "granted" };
    global.Notification = window.Notification;
    x.ivStart("map");
    a.equal(document.getElementById("iv-push").hidden, false);
    a.equal(document.getElementById("rest-push").hidden, true, "and the rest bar stays out of it");
    x.iv = null; x.showCover();
    a.equal(document.getElementById("iv-push").hidden, true);
  } finally { window.Notification = keepN; global.Notification = keepN; window.PushManager = keepP }
});

test("a screen lock iOS lets go of is taken back while the session is still running", async () => {
  const x = app({ now: "2026-10-19" });
  const keep = navigator.wakeLock;
  let made = 0;
  const mk = () => { made++; const L = { released: false, _h: [],
    addEventListener(ev, fn) { if (ev === "release") L._h.push(fn) },
    release() { L.released = true; L._h.forEach((f) => f()); return Promise.resolve() } }; return L };
  let live = null;
  navigator.wakeLock = { request: () => { live = mk(); return Promise.resolve(live) } };
  try {
    x.startRest("squat", "Squat · set 2", 120);
    await settle(); await settle();
    a.equal(x.wakeState, "held"); a.equal(made, 1);
    // iOS drops it mid-rest. Before 3.38 nothing asked again until the page was hidden
    // and shown, so the screen slept and the page froze for the rest of the session.
    live.release();
    await settle(); await settle(); await settle();
    a.equal(made, 2, "it is requested again straight away");
    a.equal(x.wakeState, "held", "and held again");
    a.match(x.tlogText(), /screen · taking it back/);
    // Nothing to keep awake: a release is just a release.
    x.stopRest(); await settle();
    const was = made;
    if (live) { live.release(); await settle(); await settle() }
    a.equal(made, was, "no request once the session is over");
  } finally { navigator.wakeLock = keep }
});

test("a refused screen lock is not re-asked five times a second", async () => {
  const x = app({ now: "2026-10-19" });
  const keep = navigator.wakeLock;
  let asked = 0;
  // Low Power Mode refuses. The timers call syncScreen on every tick now, so the only
  // thing stopping that being 5 requests a second is the retry window.
  navigator.wakeLock = { request: () => (asked++, Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }))) };
  try {
    x.startRest("squat", "Squat · set 2", 120);
    await settle(); await settle();
    a.equal(asked, 1);
    for (let i = 0; i < 40; i++) { x.tickRest(); await settle() }
    a.equal(asked, 1, "still one, inside the retry window");
    a.equal(x.wakeState, "refused");
    a.equal(document.getElementById("iv-wake").hidden, true, "no interval running, so no warning there");
  } finally { navigator.wakeLock = keep; x.stopRest() }
});

test("an interval session says the screen may sleep, where you are actually looking", async () => {
  const x = app({ now: "2026-10-19" });
  const keep = navigator.wakeLock;
  navigator.wakeLock = { request: () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" })) };
  try {
    x.ivStart("map");
    await settle(); await settle();
    a.equal(x.wakeState, "refused");
    a.equal(document.getElementById("iv-wake").hidden, false,
      "the interval panel is the one on screen, and it used to say nothing");
    x.iv = null; x.syncScreen(); await settle();
    a.equal(document.getElementById("iv-wake").hidden, true);
  } finally { navigator.wakeLock = keep }
});

test("coming back mid-segment picks the session up silently instead of crying a change", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); x.audio.ctx.state = "running";
  const segs = [{ k: "work", l: "Hard", s: 60, round: 1, sub: "Round 1 of 3" },
                { k: "easy", l: "Easy", s: 60, round: 1, sub: "Round 1 of 3 done" },
                { k: "work", l: "Hard", s: 60, round: 2, sub: "Round 2 of 3" },
                { k: "easy", l: "Easy", s: 60, round: 2, sub: "Round 2 of 3 done" }];
  x.iv = { date: "2026-10-19", fmt: "map", mod: "bike", segs, start: Date.now() - 100,
           paused: null, pausedMs: 0, mini: false, rounds: 3, done: false };
  x.ivRender();                                   // settle onto segment 0
  x.audio.tones.length = 0;
  // The screen slept through the whole easy minute and most of the next hard one. The
  // cue for a round that started 40 s ago is worse than no cue: it sounds like a change
  // that is not happening, and it is the beep you hear on unlocking.
  x.iv.start = Date.now() - 160000;
  x.ivRender();
  a.equal(x.audio.tones.length, 0, "no cue for a segment that began while the page was frozen");
  a.match(x.tlogText(), /came back 40 s into Hard, no cue/, "and the log says what happened");
  // A change caught normally still sounds: the tick is 200 ms, so into is near zero.
  x.audio.tones.length = 0;
  x.iv.start = Date.now() - 180100;
  x.ivRender();
  a.deepEqual(x.audio.tones.map((t) => t.hz), [660], "the easy cue, on time");
  x.iv = null;
});

test("a refused screen lock is shown on the rest bar, not discovered at the end", async () => {
  const x = app({ now: "2026-10-19" });
  const keep = navigator.wakeLock;
  // Low Power Mode does this on iOS: the request is turned down.
  navigator.wakeLock = { request: () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" })) };
  try {
    x.startRest("squat", "Squat · set 2", 120);
    await settle(); await settle();
    a.equal(x.wakeState, "refused");
    a.equal(document.getElementById("rest-wake").hidden, false, "the rest bar says the screen may sleep");
    a.match(x.tlogText(), /screen · refused/);
    // And it goes away when there is nothing left to keep awake.
    x.stopRest();
    a.equal(document.getElementById("rest-wake").hidden, true);
  } finally { navigator.wakeLock = keep }
});

test("the timer log can be sent from Setup without running a test first", () => {
  const x = app({ now: "2026-10-19" });
  x.tlog("rest", "started", "180 s");
  const h = x.vSetup();
  a.match(h, /rest · started/, "it is readable on the page");
  a.match(h, /data-act="tlogcopy"/);
  // The send button used to live inside the beep-test result, so the log from a real
  // session -- the only one worth reading -- could not be sent without running a test.
  a.match(h, /data-act="logsend"/, "and sendable on its own");
});

test("a wake that resolves but leaves the channel parked plays nothing, and says so", async () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); await settle();
  document.visibilityState = "hidden"; x.audio.interrupt(); document.visibilityState = "visible";
  x.audio.stuck = true;
  x.audio.tones.length = 0;
  x.sfx("done");
  await settle(); await settle();
  a.equal(x.audio.tones.length, 0, "notes on a parked channel never sound, so none are queued");
  a.match(x.tlogText(), /done · wake did not take/, "and the log tells the two failures apart");
});

test("the interval timer counts down 3-2-1 and marks each change, through the one engine", () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); x.audio.ctx.state = "running"; x.audio.tones.length = 0;
  const segs = [{ k: "work", l: "Hard", s: 60, round: 1, sub: "Round 1 of 2" },
                { k: "easy", l: "Easy", s: 60, round: 1, sub: "Round 1 of 2 done" },
                { k: "work", l: "Hard", s: 60, round: 2, sub: "Round 2 of 2" }];
  // Two seconds left in the first hard minute.
  x.iv = { date: "2026-10-19", fmt: "map", mod: "bike", segs, start: Date.now() - 58000,
           paused: null, pausedMs: 0, mini: false, rounds: 2, done: false };
  x.ivRender();
  a.deepEqual(x.audio.tones.map((t) => t.hz), [880], "the countdown tick");
  // Into the easy minute: the change is marked with the easy cue.
  x.audio.tones.length = 0;
  x.iv.start = Date.now() - 60300;
  x.ivRender();
  a.deepEqual(x.audio.tones.map((t) => t.hz), [660], "the easy cue, with its harmonics");
  a.equal(x.audio.tones[0].type, "custom");
  // And into the next hard minute.
  x.audio.tones.length = 0;
  x.iv.start = Date.now() - 120300;
  x.ivRender();
  a.deepEqual(x.audio.tones.map((t) => t.hz), [1320], "the go cue");
  x.iv = null;
});

test("the guided holds sound through the one engine: switch sides, then hold done", () => {
  const x = app({ now: "2026-10-19" });
  x.unlockAudio(); x.audio.ctx.state = "running"; x.audio.tones.length = 0;
  x.plan.warmRoutine = "ours"; x.plan.guideAuto = true; x.bump(); x.sel = "2026-10-19";
  const items = x.gdItems("warmup", "2026-10-19");
  const pos = items.findIndex((it) => it.name === "Couch stretch");
  a.ok(pos >= 0, "a two-sided hold");
  // The first side has just run out.
  x.guide = { kind: "warmup", date: "2026-10-19", pos, sides: 2, side: 1, dur: 60,
              end: Date.now() - 10, paused: null, wait: null };
  x.gdRender();
  a.deepEqual(x.audio.tones.map((t) => t.hz), [660], "switch sides is the low cue");
  a.equal(x.audio.tones[0].type, "custom", "with its harmonics");
  // And the second.
  x.audio.tones.length = 0;
  x.guide.side = 2; x.guide.end = Date.now() - 10; x.guide.wait = null;
  x.gdRender();
  a.equal(x.audio.tones[0].hz, 1320, "hold done is the high one");
  x.guide = null;
});

// --- core work last ------------------------------------------------------------------
function accDay(now) {
  const x = app({ now }); x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  Object.assign(x.plan.maxes, { squat: 315, bench: 225, pull: 180, ohp: 135, dead: 405 }); x.bump();
  return x;
}
const accOrder = (x, d) => x.lsSteps(d).filter((s) => s.type === "acc").map((s) => s.slot);

test("core work runs last in a session, wherever the day lists it", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  a.ok(x.accSlots("mon").indexOf("core") < x.accSlots("mon").length - 1, "Monday lists core mid-way");
  const run = accOrder(x, mon);
  a.equal(run[run.length - 1], "core", "and the session runs it last");
  // Everything else keeps the order you set.
  a.deepEqual(run.slice(0, -1), x.accSlots("mon").filter((k) => k !== "core"));
  // Even when you put it first on purpose.
  x.plan.accSlots = { mon: ["core", "pchain", "biceps"] }; x.bump();
  a.deepEqual(accOrder(x, mon), ["pchain", "biceps", "core"]);
});

test("the day's card and session mode run the accessories in the same order", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  x.sel = mon;
  const wk = x.weekOf(mon), card = x.accCard(wk, x.dayPlan(mon));
  // Read the slot order off the card's rows, in the order they appear.
  const shown = [...card.matchAll(/data-act-acc="([a-z]+)"/g)].map((m) => m[1]);
  a.deepEqual(shown, accOrder(x, mon), "two places, one order -- the heavy-week bug was two places disagreeing");
});

test("a superset with core in it moves to the end as a pair, not split", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  x.plan.accSlots = { mon: ["pchain", "core", "biceps", "triceps"] };
  x.plan.accSuper = { mon: ["core"] };            // core paired with biceps
  x.bump();
  const steps = x.lsSteps(mon).filter((s) => s.type === "acc");
  a.deepEqual(steps.map((s) => [s.slot, s.pair]), [["pchain", null], ["triceps", null], ["core", "biceps"]],
    "the pair goes last together");
  // Setup still shows the order you set, which is what pairs are defined against.
  a.deepEqual(x.accSlots("mon"), ["pchain", "core", "biceps", "triceps"]);
  a.equal(x.accIsSuper("mon", "core"), true, "and the pair is still the pair you made");
});

test("a day with no core work runs exactly as listed", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  x.plan.accSlots = { mon: ["triceps", "pchain", "carry"] }; x.bump();
  a.deepEqual(accOrder(x, mon), ["triceps", "pchain", "carry"]);
});

test("Setup says core runs last, so the order there is not mistaken for the session's", () => {
  a.match(accDay("2026-09-07").vSetup(), /core work runs last and carries after it/);
});

test("a superset with core as its second half moves too", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  x.plan.accSlots = { mon: ["pchain", "core", "biceps", "triceps"] };
  x.plan.accSuper = { mon: ["pchain"] };          // pchain paired with core
  x.bump();
  const steps = x.lsSteps(mon).filter((s) => s.type === "acc");
  a.deepEqual(steps.map((s) => [s.slot, s.pair]), [["biceps", null], ["triceps", null], ["pchain", "core"]],
    "core is in the pair, so the pair goes last");
});

test("the ab triad is a core option, prescribed exactly as given and no more", () => {
  const x = accDay("2026-09-07");
  const e = x.accEx("abtriad");
  a.ok(e, "it is in the list");
  a.equal(e.slot, "core", "as core work, so it runs last like the rest");
  a.ok(x.accFor("core").includes("abtriad"), "and it is offered in the core picker");
  // The prescription as given: 3-5 rounds of 5 / 5 / 5, in that order.
  a.match(e.rx, /^3 to 5 rounds/);
  a.match(e.rx, /5 hanging leg raises, 5 hanging knee raises, 5 toes-to-bar/);
  // Nothing invented on top of it.
  a.ok(!/rest|tempo|seconds|progress/i.test(e.rx), "no rest, tempo or progression that was never given");
  a.match(e.src, /not in this app.s library/, "and it says where it came from");
  a.equal(x.isBWAcc("abtriad"), true, "bodyweight, so the weight field reads as added load");
});

test("picking the ab triad shows its prescription where the rounds are logged", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  x.plan.accPick = { mon: { core: "abtriad" } }; x.bump();
  a.equal(x.accOn(mon, "core"), "abtriad");
  const row = x.accSlotRow(mon, "core");
  a.match(row, /5 hanging leg raises, 5 hanging knee raises, 5 toes-to-bar/);
  a.match(row, /Log each round as a set/);
  // A round logged as reps reads back as reps next time.
  x.seed({ [mon]: { date: mon, acc: { ex: { core: "abtriad" }, sets: { core: [{ r: 5 }, { r: 5 }, { r: 5 }] } } } });
  x.bump();
  a.match(x.accLastLine("2026-09-14", "core", "abtriad"), /5 reps · 5 reps · 5 reps/);
  // A plain movement shows no prescription line.
  // (On another day: the seeded Monday swapped the triad in, and a swap wins.)
  x.plan.accPick = { mon: { core: "plank" } }; x.bump();
  a.equal(x.accOn("2026-09-14", "core"), "plank");
  a.ok(!/Log each round/.test(x.accSlotRow("2026-09-14", "core")));
});

test("carries always go last, after core work", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  // Listed carry first and core second, the worst case for both rules.
  x.plan.accSlots = { mon: ["carry", "core", "pchain", "biceps"] }; x.bump();
  a.deepEqual(accOrder(x, mon), ["pchain", "biceps", "core", "carry"],
    "everything else in your order, then core, then the carry");
  // No carry that day: core is last, as before.
  x.plan.accSlots = { mon: ["core", "pchain", "biceps"] }; x.bump();
  a.deepEqual(accOrder(x, mon), ["pchain", "biceps", "core"]);
  // No core that day: the carry is last.
  x.plan.accSlots = { mon: ["carry", "pchain", "biceps"] }; x.bump();
  a.deepEqual(accOrder(x, mon), ["pchain", "biceps", "carry"]);
});

test("a superset follows its heaviest rule: with a carry in it, it goes last", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  x.plan.accSlots = { mon: ["biceps", "carry", "core", "triceps"] };
  x.plan.accSuper = { mon: ["biceps"] };          // biceps paired with carry
  x.bump();
  const steps = x.lsSteps(mon).filter((s) => s.type === "acc");
  a.deepEqual(steps.map((s) => [s.slot, s.pair]), [["triceps", null], ["core", null], ["biceps", "carry"]],
    "the carry's pair goes after core, together");
  // A pair of core and carry is a carry pair, so it is last.
  x.plan.accSlots = { mon: ["core", "carry", "pchain"] };
  x.plan.accSuper = { mon: ["core"] }; x.bump();
  const s2 = x.lsSteps(mon).filter((s) => s.type === "acc");
  a.deepEqual(s2.map((s) => [s.slot, s.pair]), [["pchain", null], ["core", "carry"]]);
});

test("grip work in the carry slot counts as a carry", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  // A dead hang fries the grip the same way, which is the reason carries go last.
  x.plan.accSlots = { mon: ["carry", "core", "biceps"] };
  x.plan.accPick = { mon: { carry: "deadhang" } }; x.bump();
  a.deepEqual(accOrder(x, mon), ["biceps", "core", "carry"]);
  a.match(x.ASLOT.carry.why, /^.*Last, because a fried grip/, "and the slot says so");
});

// --- per-set effort --------------------------------------------------------------------
function liftDay(x) {
  const wk = x.weeks().find((w) => w.kind === "cycle");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i)).find((dt) => x.dayPlan(dt).t === "lift");
  return { wk, d, k: x.dayPlan(d).lifts[0] };
}

test("each working set can be rated fast, solid or ground, and a second tap clears it", () => {
  const x = accDay("2026-09-07"), { d, k } = liftDay(x);
  a.deepEqual(x.EFFORT.map(([v]) => v), ["fast", "solid", "ground"], "the books' word for the bad one");
  x.setEffort(d, k, 1, "ground");
  a.deepEqual(x.lg(d).lifts[k].eff, [null, "ground"], "set two rated, set one left unrated");
  a.equal(x.setEff(x.lg(d).lifts[k], 1), "ground");
  x.setEffort(d, k, 1, "ground");
  a.equal(x.setEff(x.lg(d).lifts[k], 1), null, "tapping the same one again undoes it");
  a.equal(x.setEffort(d, k, 0, "easy"), false, "nothing off the scale is stored");
});

test("a set rated ground counts wherever a grinder used to", () => {
  const x = accDay("2026-09-07");
  a.equal(x.ground({ grinder: true }), true, "the old whole-lift checkbox still counts");
  a.equal(x.ground({ eff: ["fast", "ground"] }), true, "and so does any set rated ground");
  a.equal(x.ground({ eff: ["fast", "solid"] }), false);
  a.equal(x.groundSets({ eff: ["ground", null, "ground"] }), 2, "counted per set where rated");
  a.equal(x.groundSets({ grinder: true }), 1, "and once for an old checkbox day");
});

test("in session mode, rating a set is the Done tap", () => {
  const x = accDay("2026-09-07"), mon = "2026-09-07";
  x.ls = { date: mon, i: 0, warm: false };
  const steps = x.lsSteps(mon), i = steps.findIndex((s) => s.type === "work");
  x.ls.i = i;
  const st = steps[i];
  a.equal(x.lsStepDone(st), false);
  x.lsAct("eff", { dataset: { v: "fast" } });
  a.equal(x.lsStepDone(st), true, "the set is logged");
  a.equal(x.setEff(x.lg(mon).lifts[st.k], st.j), "fast", "and rated");
  a.equal(x.ls.i, i + 1, "and the session moves on, as Done does");
  // Going back and re-rating changes the rating without skipping ahead.
  x.ls.i = i;
  x.lsAct("eff", { dataset: { v: "ground" } });
  a.equal(x.setEff(x.lg(mon).lifts[st.k], st.j), "ground");
  a.equal(x.ls.i, i, "a set already done is only re-rated");
  x.ls = null;
});

test("the day card rates the set just ticked, and shows each set's rating", () => {
  const x = accDay("2026-09-07"), { wk, d, k } = liftDay(x);
  x.sel = d;
  x.setLog(d, "lifts." + k + ".sets", [true, true]);
  x.setEffort(d, k, 0, "solid");
  const html = x.sessionHtml(wk, x.dayPlan(d));
  a.match(html, /Set 2 moved/, "the latest ticked set is the one offered");
  a.match(html, new RegExp(`data-act="eff" data-lift="${k}" data-i="1"`));
  // The rating takes the set number's place on screen -- "SET 1 · SOLID" did not fit a
  // 56 px button -- and the label a screen reader reads keeps both.
  a.match(html, /aria-label="Set 1, solid"><?[^]*?<small>Solid<\/small>/, "a rated set says how it went");
  a.match(html, /<small>Set 2<\/small>/, "an unrated one keeps its number");
  a.ok(!/Whole lift marked a grinder/.test(html), "the old checkbox is gone on a day that never used it");
  x.setLog(d, "lifts." + k + ".grinder", true);
  a.match(x.sessionHtml(wk, x.dayPlan(d)), /Whole lift marked a grinder/, "but stays where it can still be cleared");
});

test("the review reads heavy-week sets that moved fast as room for a bigger jump", () => {
  const x = accDay("2026-09-07");
  const S = (o) => Object.assign({ n: 4, grind: 0, heavyGrind: 0, lightGrind: 0, missed: 0, rpe: [], sharp: 0, niggle: 0, where: {},
    heavyRated: 0, heavyFast: 0, groundSets: 0 }, o);
  a.equal(x.recommend(S({ heavyRated: 6, heavyFast: 5 }), 70)[0], "bigger", "five of six heavy sets fast");
  a.match(x.recommend(S({ heavyRated: 6, heavyFast: 5 }), 70)[1], /5 of 6 heavy sets fast/, "and it says so");
  a.equal(x.recommend(S({ heavyRated: 6, heavyFast: 3 }), 70)[0], "standard", "half fast is just on track");
  // The per-set evidence outranks a session RPE that says otherwise.
  a.equal(x.recommend(S({ heavyRated: 6, heavyFast: 2, rpe: [6, 6] }), 70)[0], "standard",
    "an easy-feeling session with slow heavy sets is not room to jump");
  // Too few ratings to judge: the session RPE decides, as before.
  a.equal(x.recommend(S({ heavyRated: 2, heavyFast: 2, rpe: [6, 7] }), 70)[0], "bigger");
  // And grinding still holds the max, whichever way it was recorded.
  a.equal(x.recommend(S({ heavyRated: 6, heavyFast: 5, grind: 1, heavyGrind: 1 }), 70)[0], "hold");
  a.equal(x.recommend(S({ heavyRated: 6, heavyFast: 6 }), 40)[0], "standard", "not with readiness this low");
});

test("cycleStats counts rated heavy sets, and a ground set as a grinder", () => {
  const x = accDay("2026-09-07");
  const heavy = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 1 && x.tier(+x.wkRx(w).p) === "heavy");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(heavy.monday, i)).find((dt) => x.dayPlan(dt).t === "lift");
  const k = x.dayPlan(d).lifts[0];
  x.seed({ [d]: { date: d, done: true, lifts: { [k]: { sets: [true, true, true], eff: ["fast", "fast", "ground"] } } } });
  x.bump();
  const S = x.cycleStats(1).stats[k];
  a.equal(S.heavyRated, 3);
  a.equal(S.heavyFast, 2);
  a.equal(S.groundSets, 1);
  a.equal(S.grind, 1, "one ground set makes the session a grinder");
  a.equal(S.heavyGrind, 1);
});

test("the export carries each set's rating, and every row still lines up", () => {
  const x = accDay("2026-09-07"), { d, k } = liftDay(x);
  x.setLog(d, "lifts." + k + ".sets", [true, true, true]);
  x.setEffort(d, k, 0, "fast"); x.setEffort(d, k, 2, "ground");
  // Simple rows here: no quoted commas in this data.
  const rows = x.liftsCsv().replace(/^\uFEFF/, "").trim().split("\r\n").map((r) => r.split(","));
  const head = rows[0], col = head.indexOf("set_effort");
  a.ok(col > 0, "a set_effort column");
  for (const r of rows) a.equal(r.length, head.length, "every row has every column: " + r.slice(0, 7).join("|"));
  const mine = rows.find((r) => r[0] === d && r[6] === "working");
  a.equal(mine[col], "fast - ground", "set by set, with the unrated one marked");
  a.equal(mine[head.indexOf("grinder")], "yes", "and a ground set marks the lift a grinder");
});

test("only heavy weeks count as heavy-week evidence", () => {
  const x = accDay("2026-09-07");
  const light = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 1 && x.tier(+x.wkRx(w).p) === "light");
  const d = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(light.monday, i)).find((dt) => x.dayPlan(dt).t === "lift");
  const k = x.dayPlan(d).lifts[0];
  x.seed({ [d]: { date: d, done: true, lifts: { [k]: { sets: [true, true, true], eff: ["fast", "fast", "fast"] } } } });
  x.bump();
  const S = x.cycleStats(1).stats[k];
  a.equal(S.heavyRated, 0, "fast sets at 70% say nothing about whether 95% has room");
  a.equal(S.heavyFast, 0);
});

test("Status counts rated ground sets toward 'sets are grinding'", () => {
  const now = "2026-11-11";
  const x = app({ now }); x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.bump();
  const d = [1, 2, 3, 4, 5, 6, 7].map((i) => x.addDays(now, -i)).find((dt) => x.dayPlan(dt).t === "lift");
  const k = x.dayPlan(d).lifts[0];
  // One session, three sets that ground, and no whole-lift checkbox anywhere.
  x.seed({ [d]: { date: d, done: true, lifts: { [k]: { sets: [true, true, true], eff: ["ground", "ground", "ground"] } } } });
  x.bump();
  const w = x.watchLine(now);
  a.equal(w.v, "Sets are grinding", "three ground sets is three grinders");
  a.match(w.w, /3 grinder sets/);
});

// --- the retest planner ----------------------------------------------------------------
function everyL3(x) {
  // Every non-empty choice of Lift 3 variants the app offers.
  const out = [];
  for (let mask = 1; mask < 1 << x.L3K.length; mask++)
    out.push(x.L3K.filter((_, i) => mask & (1 << i)));
  return out;
}

test("the retest planner never tests squat and deadlift on the same day", () => {
  const x = app({ now: "2026-10-19" });
  for (const on of everyL3(x)) {
    x.plan.l3 = { on: Object.fromEntries(on.map((k) => [k, true])) }; x.bump();
    for (const slots of [2, 3]) {
      const sp = x.testSplit(slots);
      a.equal(sp.length, slots);
      for (const day of sp) a.ok(!(day.includes("squat") && day.includes("dead")), `${on}/${slots}: ${JSON.stringify(sp)}`);
      // Every lift exactly once.
      a.deepEqual(sp.flat().sort(), x.activeLifts().slice().sort(), `every lift tested once: ${JSON.stringify(sp)}`);
    }
  }
});

test("two lifts a day while the days allow it, and three only when they do not", () => {
  const x = app({ now: "2026-10-19" });
  for (const on of everyL3(x)) {
    x.plan.l3 = { on: Object.fromEntries(on.map((k) => [k, true])) }; x.bump();
    const n = 3 + on.length;
    for (const slots of [2, 3]) {
      const most = Math.max(...x.testSplit(slots).map((d) => d.length));
      a.ok(most <= Math.max(2, Math.ceil(n / slots)), `${n} lifts over ${slots} days: at most ${most} a day`);
      if (n <= 2 * slots) a.ok(most <= 2, `${n} lifts fit two a day over ${slots}`);
    }
  }
});

test("squat goes with bench and deadlift with Lift 3, the bridge week's pairing", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.l3 = { on: { pull: true } }; x.bump();
  a.deepEqual(x.testSplit(3), [["squat", "bench"], [], ["dead", "pull"]],
    "the usual four: Thursday and Saturday, Friday left as a rest between them");
  x.plan.l3 = { on: { pull: true, ohp: true } }; x.bump();
  const sp = x.testSplit(2);
  a.deepEqual(sp[0], ["squat", "bench"], "a third Lift 3 day goes to the deadlift's day, not onto squat and bench");
  a.ok(sp[1].includes("dead") && sp[1].includes("pull") && sp[1].includes("ohp"));
});

test("a retest week puts jumps on the first test day and the results button on the last", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false;
  x.plan.l3 = { on: { pull: true, ohp: true, wpu: true } }; x.bump();
  const wk = x.weeks().find((w) => w.kind === "test");
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlanSlot(x.addDays(wk.monday, d), d));
  const tests = days.map((p, i) => [i, p]).filter(([, p]) => p.t === "test");
  a.deepEqual(tests.map(([i]) => i), [3, 4, 5], "six lifts use all three days");
  a.ok(tests[0][1].jumps, "jumps go with the first");
  a.ok(tests[2][1].pullups && tests[2][1].apply, "the pull-up test and the results button with the last");
  a.ok(!tests[0][1].apply && !tests[1][1].apply, "and the button only once");
  a.ok(tests.every(([, p]) => p.lifts.length <= 2), "two lifts each");
  a.equal(days[0].t, "hic", "the easy days before are untouched");
});

test("TB III's bridge week splits its two optional test days the same way", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false;
  x.plan.l3 = { on: { pull: true, ohp: true, wpu: true } };
  x.plan.inserts = { "2026-11-16": "bridge3" }; x.bump();
  const wk = x.weeks().find((w) => w.kind === "bridge3");
  const d4 = x.dayPlanSlot(x.addDays(wk.monday, 3), 3), d5 = x.dayPlanSlot(x.addDays(wk.monday, 4), 4);
  a.ok(!(d4.lifts.includes("squat") && d4.lifts.includes("dead")) && !(d5.lifts.includes("squat") && d5.lifts.includes("dead")));
  a.equal(d4.lifts.length + d5.lifts.length, 6, "all six across the two days");
  a.ok(d5.apply && !d4.apply, "results applied once, at the end");
});

// --- the grey wall and the type scale ---------------------------------------------------
// 10 joined in 3.72 for the readout labels (the tab bar, the panel eyebrows), set in
// B612 Mono, which was drawn for legibility at that size on cockpit displays.
const SCALE = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 26, 34, 44, 52];
const appSrc = () => fs.readdirSync(path.join(__dirname, "..", "src", "app")).filter((f) => f.endsWith(".js"))
  .map((f) => [f, fs.readFileSync(path.join(__dirname, "..", "src", "app", f), "utf8")]);
const css = () => fs.readFileSync(path.join(__dirname, "..", "public", "app.css"), "utf8");

test("every font size is on the scale, in the stylesheet and in the templates", () => {
  // Thirteen sizes by decision, where there had been twenty-five by accretion --
  // 9.5, 10.5, 11.5, 12.5, 13.5, 14.5 and 15.5 among them.
  const off = [];
  for (const [f, s] of [["app.css", css()], ...appSrc()])
    for (const m of s.matchAll(/font-size:\s*([0-9.]+)px/g)) if (!SCALE.includes(+m[1])) off.push(`${f}: ${m[1]}px`);
  a.deepEqual(off, [], "off the scale: " + off.join(", "));
});

test("explanations, captions and body text are three distinct tiers of contrast", () => {
  const s = css();
  const lum = (h) => {
    const c = [0, 2, 4].map((i) => parseInt(h.slice(i + 1, i + 3), 16) / 255)
      .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (x, y) => { const [h, l] = [lum(x), lum(y)].sort((p, q) => q - p); return (h + 0.05) / (l + 0.05) };
  // Every block that defines the palette: light, dark by preference, dark by choice.
  const blocks = [...s.matchAll(/--surface:(#[0-9a-f]{6});[^}]*?--ink:(#[0-9a-f]{6});\s*--ink-2:(#[0-9a-f]{6});\s*--muted:(#[0-9a-f]{6});/gi)];
  // Seven palettes since 3.72: graphite's light on :root and its dark twice, then three
  // blocks for each of the other six. Every one of them has to hold the three tiers.
  a.equal(blocks.length, 21, `every palette block carries ink-2: ${blocks.length}`);
  for (const [, surf, ink, ink2, muted] of blocks) {
    const [r1, r2, r3] = [ratio(ink, surf), ratio(ink2, surf), ratio(muted, surf)];
    a.ok(r1 > r2 && r2 > r3, `ink ${r1.toFixed(1)} > note ${r2.toFixed(1)} > caption ${r3.toFixed(1)}`);
    a.ok(r2 >= 7, `notes read at AAA: ${r2.toFixed(2)}`);
    a.ok(r3 >= 4.5, `captions still pass AA: ${r3.toFixed(2)}`);
    a.ok(r2 - r3 >= 3, "and the two secondary tiers are far enough apart to tell apart");
  }
  a.match(s, /\.note\{font-size:14px;[^}]*color:var\(--ink-2\)/, "a note is a step up from 13px grey");
});

test("long explanations are notes; only provenance and caveats stay as grey captions", () => {
  const allowed = [/^Ours\b/, /^The book’s own caveat/, /^Protein powder is not on this list/, /\bso these are ours\b/];
  const stray = [];
  for (const [f, s] of appSrc())
    for (const m of s.matchAll(/<(p|div) class="small muted"[^>]*>([\s\S]*?)<\/\1>/g)) {
      const t = m[2].replace(/\$\{[^}]*\}/g, "…").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (t.length > 90 && !allowed.some((r) => r.test(t))) stray.push(`${f}: ${t.slice(0, 70)}`);
    }
  a.deepEqual(stray, [], "an explanation written as a grey caption: " + stray.join(" | "));
  const notes = appSrc().reduce((n, [, s]) => n + (s.match(/class="note"/g) || []).length, 0);
  a.ok(notes >= 100, `the explanations moved: ${notes} notes`);
});

test("Setup's explanations render as notes, with the fine print still fine print", () => {
  const x = app({ now: "2026-10-20" });
  const h = x.vSetup();
  a.match(h, /<p class="note"[^>]*>Only used for the energy and body-fat estimates/, "an explanation reads as one");
  a.match(h, /class="small muted"/, "and captions are still captions");
});

// --- Macro card, treatment B ---------------------------------------------------------
test("each macro reads eaten over target, with a bar and the verdict in words", () => {
  const x = app({ now: "2026-10-16" });
  a.deepEqual(x.macroTone(240, 240), { tone: "ok", word: "On target" });
  a.deepEqual(x.macroTone(240, 236), { tone: "ok", word: "On target" }, "within 5% is on target");
  a.deepEqual(x.macroTone(240, 200), { tone: "off", word: "40 short" });
  a.deepEqual(x.macroTone(90, 120), { tone: "over", word: "30 over" }, "over is its own color, not short's red");
  a.deepEqual(x.macroTone(240, null), { tone: "muted", word: "none logged" });

  const short = x.macroRow("Protein", 240, 200);
  a.match(short, /class="mb-n">200<\/span><span class="mb-t"> \/ 240 g/, "eaten big, the target its caption");
  a.match(short, /<i class="off" style="width:83%">/, "the bar stops where eaten stops");
  a.match(short, /class="mb-v off">40 short/, "and the color is never the only way it is said");
  a.match(short, /aria-label="Protein: 200 of 240 grams"/);
  a.match(x.macroRow("Fat", 90, 120), /<i class="over" style="width:100%">/, "over fills the bar, in yellow");
  const none = x.macroRow("Carbs", 370, null);
  a.match(none, /class="mb-n">—</); a.match(none, /style="width:0%"/); a.match(none, /none logged/);
});

test("the advice is a card of its own, after the numbers, with the action full width", () => {
  const x = app({ now: "2026-10-15" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.goal = "gain"; x.plan.proteinPerLb = 0;
  // A fortnight of flat weight on the same intake: the case the book answers with +500.
  const seed = {};
  for (let i = 30; i >= 0; i--) { const d = x.addDays("2026-10-15", -i); seed[d] = { checkin: { bw: 185, kcal: 3000, proG: 240, carbG: 370, fatG: 95 } } }
  x.seed(seed); x.bump();
  a.ok(x.macroAdvice("2026-10-15"), "the fixture is the flat fortnight that earns advice");
  const st = x.vStatus();
  const iCard = st.indexOf(">Macros<"), iAdv = st.indexOf('data-act="macrobump"');
  a.ok(iCard > 0 && iAdv > iCard, "the advice comes after the numbers");
  a.ok(st.slice(iCard, iAdv).includes('</div></div><div class="card">'), "in a card of its own");
});

test("an adjusted target offers the way back, in the advice card", () => {
  const x = app({ now: "2026-10-16" });
  x.plan.goal = "gain"; x.plan.bodyweight = 185; x.plan.proteinPerLb = 0; x.plan.macroBump = 1; x.bump();
  const card = x.macroAdviceCard("2026-10-16");
  a.match(card, /Your target is adjusted by \+500 a day/);
  a.match(card, /data-act="macrobump" data-v="0">Back to the formula/);
  x.plan.macroBump = 0; x.bump();
  a.equal(x.macroAdviceCard("2026-10-16"), "", "and with nothing to say, no card at all");
});

// --- Treatment B, everywhere it applies ------------------------------------------------
test("one row for every number: a bar only with a target, the verdict in words", () => {
  const x = app({ now: "2026-10-20" });
  const withTarget = x.bRow({ label: "Sessions", value: 3, of: 5, pct: 60, tone: "muted", word: "2 to go" });
  a.match(withTarget, /class="mb-n">3<\/span><span class="mb-t"> \/ 5<\/span>/);
  a.match(withTarget, /<i class="muted" style="width:60%">/);
  a.match(withTarget, /class="mb-v muted">2 to go/);
  const direction = x.bRow({ label: "Bench", value: 205, unit: "lb", tone: "ok", word: "+5 since C1" });
  a.ok(!/mb-bar/.test(direction), "no target, no bar -- a bar there would invent one");
  a.match(direction, /class="mb-v ok">\+5 since C1/);
  a.match(x.bRow({ label: "X", value: 1, of: 2, pct: 250 }), /width:100%/, "a bar never runs past full");
  a.ok(!/mb-v/.test(x.bRow({ label: "X", value: 1 })), "no verdict line when there is nothing to say");
});

test("a trend is judged against the goal set in Setup", () => {
  const x = app({ now: "2026-10-20" });
  x.plan.goal = "gain"; x.bump();
  a.deepEqual(x.trendTone(0.5, 0.2), { tone: "ok", word: "Gaining, as planned" });
  a.deepEqual(x.trendTone(-0.5, 0.2), { tone: "off", word: "Losing while building" });
  a.equal(x.trendTone(0.1, 0.2).tone, "warn", "holding when the goal is to build is worth a look");
  x.plan.goal = "lose"; x.bump();
  a.deepEqual(x.trendTone(-0.5, 0.2), { tone: "ok", word: "Losing, as planned" });
  a.deepEqual(x.trendTone(0.5, 0.2), { tone: "off", word: "Gaining while cutting" });
  x.plan.goal = "maintain"; x.bump();
  a.deepEqual(x.trendTone(0.1, 0.2), { tone: "ok", word: "Holding, as planned" });
  a.equal(x.trendTone(0.5, 0.2).tone, "warn");
  a.deepEqual(x.readyTone(80), { tone: "ok", word: "Ready" });
  a.deepEqual(x.readyTone(60), { tone: "warn", word: "Moderate" });
  a.deepEqual(x.readyTone(40), { tone: "off", word: "Low" });
});

test("This week counts sessions against the week, and leaves the four-week rate to the verdict", () => {
  const x = lived("2026-11-11");
  const h = x.vStatus();
  const card = h.slice(h.indexOf(">This week<"), h.indexOf('class="heat"'));
  a.match(card, /class="mb-l">Sessions<\/span><span><span class="mb-n">\d+<\/span><span class="mb-t"> \/ \d+<\/span>/);
  a.match(card, /class="mb-l">Readiness · 7 days<\/span>[\s\S]*?\/ 100/, "readiness out of its 100");
  a.ok(!/Last 4 weeks/.test(card), "the four-week rate is Keeping up's, said once");
  a.match(h, />Keeping up</, "and Keeping up is still there to say it");
});

test("calories eaten are measured against the Macros card's target", () => {
  const x = lived("2026-11-11");
  x.plan.goal = "gain"; x.plan.proteinPerLb = 0; x.bump();
  const kt = x.macroTarget("2026-11-11").kcal;
  const e = x.energyCard("2026-11-11");
  a.match(e, new RegExp(`class="mb-l">Eaten per day<\\/span><span><span class="mb-n">[\\d,]+<\\/span><span class="mb-t"> \\/ ${x.n(kt).replace(/,/g, ",")} target`),
    "the target from the Macros card is the caption");
  a.match(e, /Eaten per day[\s\S]*?class="mb-bar"/, "with a bar toward it");
});

test("every bar on Status and Today has a target written beside it", () => {
  const x = lived("2026-11-11");
  x.plan.goal = "gain"; x.plan.proteinPerLb = 0; x.bump();
  const pages = [x.vStatus(), x.weekSummaryCard ? (x.sel = "2026-11-11", x.weekSummaryCard()) : ""].join("");
  const rows = [...pages.matchAll(/<div class="mb">([\s\S]*?)<\/div>\s*(?=<div class="mb">|<\/div>)/g)].map((m) => m[1]);
  let bars = 0;
  for (const r of rows) if (/mb-bar/.test(r)) { bars++; a.match(r, /class="mb-t"> \/ /, "a bar with no target: " + r.slice(0, 120)) }
  a.ok(bars >= 5, `bars rendered: ${bars}`);
});

test("the old row style is gone from the app and the stylesheet", () => {
  for (const [f, s] of appSrc()) a.ok(!/mrow/.test(s), `${f} still uses the old rows`);
  a.ok(!/\.mrow/.test(css()), "and nothing styles them");
});

test("the session rows say where you stand in words, not only in a bar", () => {
  const x = lived("2026-11-11");
  const h = x.vStatus(), card = h.slice(h.indexOf(">This week<"), h.indexOf('class="heat"'));
  a.match(card, /Sessions[\s\S]*?class="mb-v (ok|warn|off|muted)">(All done|\d+ missed|\d+ to go)</, "this week, in words");
  x.sel = "2026-11-11";
  const ws = x.weekSummaryCard();
  a.ok(ws, "last week's summary shows on a Wednesday that has one");
  a.match(ws, /Sessions[\s\S]*?class="mb-v (ok|warn|off)">(Every one|\d+ missed)</, "and last week, in words");
  a.match(ws, /Readiness[\s\S]*?\/ 100/);
});

// --- the end-of-cycle report -----------------------------------------------------------
// Cycle 1 run start to finish: 32 of 36 sessions, rated sets, daily check-ins.
function ranCycle(now = "2026-11-25") {
  const x = app({ now });
  x.plan.startMonday = "2026-09-28"; x.plan.goal = "gain"; x.plan.proteinPerLb = 0; x.bump();
  const r = x.cycleRange(1), seed = {};
  let i = 0;
  for (let d = r.from; d <= r.to; d = x.addDays(d, 1)) {
    i++; const dp = x.dayPlan(d);
    const L = { date: d, checkin: { bw: 185 + i * 0.03, kcal: 3100, proG: 225, carbG: 360, fatG: 90, sleepH: 7, sleepQ: 4, energy: 4, soreness: 2, stress: 2 } };
    if (dp.t !== "off" && i % 9) L.done = true;
    if (dp.t === "lift") L.lifts = Object.fromEntries(dp.lifts.map((k) => [k, { sets: [true, true, true],
      eff: i % 5 ? ["fast", "solid", "fast"] : ["solid", "ground", "solid"] }]));
    seed[d] = L;
  }
  x.seed(seed); x.bump();
  return { x, r };
}

test("a period is summed from the log: sessions, the body at each end, fuel and effort", () => {
  const { x, r } = ranCycle();
  const S = x.periodSummary(r.from, r.to);
  a.equal(S.days, 42, "six weeks");
  a.ok(S.sched > 0 && S.done < S.sched, `some missed: ${S.done} of ${S.sched}`);
  a.ok(S.bwTo > S.bwFrom, "bodyweight from a 7-day average at each end");
  a.equal(S.protein, 225); a.equal(S.kcal, 3100);
  a.equal(S.eff.rated, S.eff.fast + S.eff.solid + S.eff.ground, "every rated set counted once");
  a.ok(S.eff.ground > 0 && S.eff.heavyRated > 0 && S.eff.heavyFast <= S.eff.heavyRated);
});

test("the cycle report says what each max did and whether the review chose it", () => {
  const { x } = ranCycle();
  x.plan.cycleMaxes = { 2: { squat: 315 } }; x.bump();
  const h = x.cycleReport(1);
  a.match(h, /class="mb-l">Sessions<\/span>[\s\S]*?class="mb-v (warn|off)">\d+ missed/, "sessions against what was scheduled");
  a.match(h, /High-bar back squat|Squat/);
  a.match(h, /\+15 for next cycle[\s\S]*?This cycle 300 · next max chosen in the review/, "a reviewed max says so");
  a.match(h, /next max projected — not yet reviewed/, "and a projected one admits it");
  a.match(h, /How the working sets moved: \d+ fast · \d+ solid · \d+ ground · \d+ of \d+ heavy sets fast/);
  a.match(h, /Protein a day<\/span><span><span class="mb-n">225<\/span><span class="mb-t"> \/ \d+ g/, "protein against its target");
  a.match(h, /Readiness[\s\S]*?\/ 100/);
});

test("History opens on the reports, and says when the first one will appear", () => {
  const before = app({ now: "2026-10-20" });
  before.plan.startMonday = "2026-09-28"; before.bump();
  const h0 = before.vHistory();
  a.ok(h0.indexOf("Cycle reports") < h0.indexOf("Maxes by cycle"), "the summary before the tables");
  a.match(h0, /The first one appears after Sun 11\/15/, "and when the first report is due");
  const { x } = ranCycle();
  const h = x.vHistory();
  a.match(h, /<details class="plain" data-px="rep-1" open><summary>Cycle 1 · 10\/5–11\/15/, "the newest opens first");
});

test("a report you close stays closed, because the state lives in openPx", () => {
  const { x } = ranCycle();
  x.vHistory();                                   // first sight opens it
  a.ok(x.openPx.has("rep-1"));
  x.openPx.delete("rep-1");                       // what closing it does, through the toggle handler
  a.doesNotMatch(x.vHistory(), /data-px="rep-1" open/, "and it is not re-opened on the next render");
});

test("the review points at the report once the cycle is over, not before", () => {
  const { x } = ranCycle();
  a.match(x.reviewCard(1) || "", /Read the full cycle report/);
  const mid = ranCycle("2026-11-12").x;           // week 6, before it ends
  a.doesNotMatch(mid.reviewCard(1) || "", /Read the full cycle report/);
});

test("body fat is judged by one rule, on the Energy card and in the report", () => {
  const x = app({ now: "2026-10-20" });
  x.plan.goal = "gain"; x.bump();
  a.deepEqual(x.bfTone(1.2), { tone: "warn", word: "Creeping up" });
  a.deepEqual(x.bfTone(-1), { tone: "ok", word: "Coming down" });
  a.deepEqual(x.bfTone(0.3), { tone: "ok", word: "Holding" });
  x.plan.goal = "lose"; x.bump();
  a.equal(x.bfTone(-1).tone, "ok"); a.equal(x.bfTone(1).tone, "off", "rising while cutting is the red one");
});

test("a summary that runs up to today does not count today's session as missed", () => {
  const now = "2026-10-21";                       // a lifting day, not yet done
  const x = app({ now }); x.plan.startMonday = "2026-09-28"; x.bump();
  a.equal(x.dayPlan(now).t, "lift", "today is a lifting day");
  const S = x.periodSummary("2026-10-19", now);
  // Monday's lift and Tuesday's conditioning were scheduled and missed; Wednesday's
  // lift is today, still open, so it is not counted yet.
  a.equal(S.sched, 2, "two sessions behind you, not three");
  a.equal(S.done, 0);
});

// --- six months: then and now ----------------------------------------------------------
function sixMonths(now) {
  const x = app({ now });
  x.plan.startMonday = "2026-09-28"; x.plan.goal = "gain"; x.plan.proteinPerLb = 0;
  x.plan.cycleMaxes = { 4: { squat: 335, bench: 215 } }; x.bump();
  const seed = {}; let i = 0;
  const last = now < "2027-04-30" ? now : "2027-04-30";
  for (let d = "2026-09-28"; d <= last; d = x.addDays(d, 1)) {
    i++; const dp = x.dayPlan(d);
    const L = { date: d, checkin: { bw: 185 + i * 0.04, sleepH: 7, sleepQ: i > 120 ? 4 : 3, energy: i > 120 ? 4 : 3, soreness: 2, stress: 2 } };
    if (dp.t !== "off" && (i > 28 ? i % 12 : i % 5)) L.done = true;
    seed[d] = L;
  }
  x.seed(seed); x.bump();
  return x;
}

test("there is no comparison before six months, because the book says not to make one", () => {
  const x = sixMonths("2027-02-01");
  a.equal(x.assessClock("2027-02-01").period, 0);
  a.equal(x.sixMonthCard("2027-02-01"), "", "nothing to show yet");
  a.ok(!/Six months: then and now/.test(x.vStatus()), "not on Status");
  a.ok(!/Six months: then and now/.test(x.vHistory()), "nor in History");
});

test("at six months the comparison is on Status, under the line that says compare", () => {
  const now = "2027-03-30", x = sixMonths(now);
  a.equal(x.assessClock(now).due, true);
  const st = x.vStatus();
  a.ok(st.indexOf("Six months: then and now") > st.indexOf(">Keeping up<"), "after the verdicts");
  a.match(st, /The comparison is just below/, "and the Progress line points at it");
  const h = x.sixMonthCard(now);
  a.match(h, /compare yourself with yourself no earlier than every six months/, "in the book's words");
  a.match(h, /\+35 since you started[\s\S]*?Then 300 · now from your cycle 4 retest/, "a retested lift, measured");
  a.match(h, /Not retested yet — nothing measured to compare/, "and an unretested one, said plainly");
  a.match(h, /class="mb-l">Overhead press<\/span><span><span class="mb-n">—<\/span>/,
    "with no number for 'now', since nothing was measured -- not the start max passed off as today's");
  a.match(h, /Bodyweight[\s\S]*?since you started · gaining, as planned/, "bodyweight against the goal");
  a.match(h, /Readiness[\s\S]*?since you started/);
  a.match(h, /Your first four weeks[\s\S]*?Your last four weeks/, "consistency at both ends");
  a.ok(!/Conditioning a week/.test(h), "no conditioning row when there was none at either end");
});

test("after the four weeks it leaves Status for History, where it stays", () => {
  const now = "2027-05-10", x = sixMonths(now);
  const c = x.assessClock(now);
  a.equal(c.period, 1); a.equal(c.due, false);
  a.ok(!/Six months: then and now/.test(x.vStatus()), "no longer the thing to read on Status");
  const h = x.vHistory();
  a.ok(h.indexOf("Six months: then and now") >= 0 && h.indexOf("Six months: then and now") < h.indexOf("Cycle reports"),
    "but kept at the top of History");
});

test("the Monday debrief waits on Today until it has been read, and stays in Coach after", async () => {
  const x = app({ now: "2026-10-19" });
  const seen = [];
  global.fetch = (url, init) => {
    if (String(url).startsWith("/api/coach")) seen.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
    const body = init.method === "POST" ? { ok: true }
      : { turns: [], thread: null, used: 1, cap: 300, configured: true,
          debrief: { week: "2026-10-12", created_at: 1, answer: "A solid week.\n\n- Squat moved fast", seen: false,
            suggestions: [{ title: "Sleep an hour more", detail: "Three nights under six." }], cites: [{ doc: "tb3", ref: "p12" }] } };
    return Promise.resolve({ ok: true, status: 200, type: "basic", json: async () => body });
  };
  try {
    x.view = "today"; x.loaded = true; x.render();
    await new Promise((r) => setImmediate(r));
    const main = () => x.dom.made.main.innerHTML;
    a.equal(seen.filter((c) => c.method === "GET").length, 1, "Today fetches it from the coach route");
    a.match(main(), /Coach's debrief/);
    a.match(main(), /A solid week/);
    a.match(main(), /Sleep an hour more/, "suggestions come with it");
    a.match(main(), /TB III p12/, "and where it read from");
    a.match(main(), /data-act="debriefseen"/);

    a.equal(x.debriefSeen(), true);
    a.doesNotMatch(main(), /Coach's debrief/, "read, it leaves Today");
    // Today also asks for the day's message (2026-12-07); this test is about the debrief.
    const post = seen.find((c) => c.method === "POST" && c.url !== "/api/coach/daily");
    a.equal(post.url, "/api/coach/debrief/seen");
    a.deepEqual(post.body, { week: "2026-10-12" }, "the server is told which week");
    a.equal(x.debriefSeen(), false, "a second tap sends nothing");

    x.view = "coach"; x.render();
    a.match(main(), /A solid week/, "but it is still at the top of Coach");
    a.doesNotMatch(main(), /data-act="debriefseen"/, "without the dismiss button");

    x.view = "today"; x.coach.debrief.seen = false; x.render();
    a.match(main(), /Coach's debrief/, "unread, it is back on today");
    x.sel = "2026-10-18"; x.render();
    a.doesNotMatch(main(), /Coach's debrief/, "but never on another day");
  } finally { global.fetch = () => new Promise(() => {}) }
});

test("the debrief can be switched off in Setup, and says what it costs", () => {
  const x = app({ now: "2026-10-19" });
  x.view = "setup"; x.loaded = true; x.render();
  const h = x.dom.made.main.innerHTML;
  a.match(h, /id="p-debrief" data-pbind="coachDebrief" checked/, "on unless switched off");
  a.match(h, /counts as one of the month's coach questions/);
  x.plan.coachDebrief = false; x.render();
  a.match(x.dom.made.main.innerHTML, /id="p-debrief" data-pbind="coachDebrief" >/);
});

/* ---------------- moving a session ----------------
   A session is an item with a date. One verb, nothing else moves, nothing refused. */

test("a move moves one session and nothing else", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.plyoOn = false; x.bump();
  const day = (i) => x.addDays(mon, i);
  const before = [0, 1, 2, 3, 4, 5, 6].map((i) => x.dayPlan(day(i)).short);

  // Tuesday's conditioning, done on Thursday. Thursday keeps what it had.
  a.equal(x.moveSession(mon, 1, day(3)), true);
  a.equal(x.dayPlans(day(1)).length, 0, "Tuesday is now empty");
  a.equal(x.dayPlan(day(1)).t, "off", "which is what a rest day is");
  a.equal(x.dayPlans(day(3)).length, 2, "Thursday holds both");
  const after = [0, 2, 4, 5, 6].map((i) => x.dayPlan(day(i)).short);
  a.deepEqual(after, [before[0], before[2], before[4], before[5], before[6]],
    "and every other day is untouched");

  // Put it back.
  a.equal(x.moveSession(mon, 1, day(1)), true);
  a.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => x.dayPlan(day(i)).short), before);
  a.equal(x.isReordered(mon), false, "and the week is back to standard");
});

test("two sessions on a day are listed lifting first", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.plyoOn = false;
  x.plan.stempl = "operator"; x.plan.cproto = "black"; x.bump();
  const day = (i) => x.addDays(mon, i);
  // Monday lifts, Tuesday conditions. Put the lift onto Tuesday.
  x.moveSession(mon, 0, day(1));
  const ss = x.dayPlans(day(1));
  a.equal(ss.length, 2);
  a.equal(x.stackKindOf(ss[0]), "lift", "the lifting comes first, which is the book's one rule");
  a.equal(x.stackKindOf(ss[1]), "cond");
  a.match(x.dayPlan(day(1)).short, /\+/, "and the day says it holds both");
  a.ok(x.dayPlan(day(1)).more, "the rest are reachable from the main one");
});

test("a session can be moved into another week, because that is what happens", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19", next = "2026-10-26";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.plyoOn = false; x.bump();
  // Friday lost. Pick it up on Monday.
  a.equal(x.moveSession(mon, 4, next), true);
  a.equal(x.dayPlans(x.addDays(mon, 4)).length, 0);
  const landed = x.dayPlans(next).filter((d) => d.sess.monday === mon);
  a.equal(landed.length, 1, "it is there, still belonging to its own week");
  a.equal(landed[0].moved, true);
  a.equal(landed[0].sess.home, x.addDays(mon, 4), "and it remembers where it came from");
  a.equal(x.isReordered(mon), true, "both weeks know something moved");
  a.equal(x.isReordered(next), true);
});

test("nothing about a move is refused, and the warnings say what is worth knowing", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.plyoOn = false;
  x.plan.stempl = "operator"; x.plan.cproto = "black"; x.bump();
  const day = (i) => x.addDays(mon, i);
  const wed = { monday: mon, slot: 2, home: day(2) };

  // Onto the other lifting day: allowed, with the thing worth knowing.
  let w = x.moveWarn(day(0), wed);
  a.ok(w.length); a.match(w[0], /a lot of barbell work at once/);
  // Next to a lifting day: allowed, with the book's rule as a remark.
  w = x.moveWarn(day(1), wed);
  a.ok(w.some((t) => /back-to-back days/.test(t)), "it notices the day either side");
  // Sunday is empty, but next Monday lifts, so the adjacency remark still applies --
  // the week boundary is not a wall, which is the point of letting moves cross it.
  a.deepEqual(x.moveWarn(day(6), wed), [
    "That puts lifting on back-to-back days. The book asks you not to, so keep one of them light."]);
  // And every one of them actually goes through.
  for (const i of [0, 1, 6]) a.equal(x.moveSession(mon, 2, day(i)), true, `day ${i} accepts it`);
});

test("the move sheet lists the day's sessions and offers plain days to move them to", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.plyoOn = false; x.sel = mon; x.bump();
  const h = x.moveCard();
  a.match(h, /Move a session/);
  a.match(h, /data-act="moveto"[^>]*data-mon="2026-10-19"[^>]*data-sl="0"/, "Monday's session can go somewhere");
  a.doesNotMatch(h, /data-act="swap"/, "there is no swap any more");
  a.match(h, /Only the session you pick moves/);
  // Nothing is ever disabled on programming grounds.
  a.doesNotMatch(h, /data-act="moveto"[^>]*disabled/);
  // An empty day has nothing to move, and says so rather than offering a dead list.
  x.moveSession(mon, 0, x.addDays(mon, 1));
  x.sel = mon;
  a.match(x.moveCard(), /Nothing on Mon to move/);
  // Where it landed, it can be sent home again.
  x.sel = x.addDays(mon, 1);
  a.match(x.moveCard(), /data-act="moveback"/);
});

test("the calendar moves a session straight, with no mode to turn on first", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.plyoOn = false; x.bump();
  const day = (i) => x.addDays(mon, i);

  const h = x.calCard();
  a.doesNotMatch(h, /data-act="calre"/, "no Rearrange button to find first");
  a.match(h, /data-act="calpick"/, "every cell is live");
  a.doesNotMatch(h, /disabled/, "and none of them is dimmed");

  // Tap the session, tap the day: that is the whole interaction.
  a.equal(x.calTarget(day(0)), true, "picked up");
  a.deepEqual([x.calMove.monday, x.calMove.slot], [mon, 0]);
  a.equal(x.calTarget(day(5)), true, "put down");
  a.equal(x.calMove, null, "and the chooser never appears, because there is nothing to choose");
  a.equal(x.dayPlans(day(0)).length, 0);
  a.equal(x.dayPlans(day(5)).length, 2);

  // An empty day cannot be picked up, and tapping the carried one puts it down.
  a.equal(x.calTarget(day(0)), false, "nothing there to carry");
  x.calTarget(day(5)); a.ok(x.calMove);
  x.calTarget(day(5)); a.equal(x.calMove, null, "tapping it again cancels");
});

test("an old week of slots migrates into sessions with dates", () => {
  const x = app({ now: "2026-10-21" });
  const m = x.MIGRATIONS.find((v) => v.to === 7);
  a.ok(m, "schema 7 exists");
  const p = { order: { "2026-10-19": [2, 1, 0, 3, 4, 5, 6] }, stack: { "2026-10-22": "2026-10-23" } };
  m.run({}, p);
  // The swap: slot 2 was shown on Monday, slot 0 on Wednesday.
  a.equal(p.at["2026-10-19:2"], "2026-10-19");
  a.equal(p.at["2026-10-19:0"], "2026-10-21");
  // The stack was recorded against the day as the order had already arranged it, so
  // Thursday's session is slot 3, and it was being done on Friday.
  a.equal(p.at["2026-10-19:3"], "2026-10-23");
  a.equal(p.order, undefined, "and the old shapes are gone");
  a.equal(p.stack, undefined);
});

test("moving a session does not change what the session is", () => {
  const x = app({ now: "2026-10-19" });
  const mon = "2026-10-19";
  x.plan.startMonday = mon; x.plan.bridge = false; x.plan.plyoOn = false;
  x.plan.l3 = { on: { pull: true, ohp: true }, mode: "alt-day" }; x.bump();
  // Lift 3 alternates by slot, so reading the rotation off the date a session was
  // moved to would silently turn Monday's pulldown into Wednesday's press.
  const was = x.dayPlan(x.addDays(mon, 2)).lifts;
  x.moveSession(mon, 2, x.addDays(mon, 5));
  const now = x.dayPlans(x.addDays(mon, 5)).find((d) => d.sess.slot === 2);
  a.deepEqual(now.lifts, was, "it is the same session, on a different day");
  a.equal(now.sess.home, x.addDays(mon, 2), "and it knows which day is its own");
});

test("a push the server refuses is recorded, not swallowed", async () => {
  const x = app({ now: "2026-10-21" });
  localStorage.setItem("ob.push", JSON.stringify("https://push.example/abc"));
  const keepN = window.Notification;
  window.Notification = { permission: "granted" }; global.Notification = window.Notification;
  const keepF = global.fetch;
  try {
    a.equal(x.alertsOn(), true);
    // The failure that bites in silence: a clock out of step earns a 400 on every
    // rest, and every one of these calls used to end in .catch(()=>{}).
    global.fetch = () => Promise.resolve({ ok: false, status: 400, type: "basic" });
    x.startRest("squat", "Squat · set 2", 120);
    await new Promise((r) => setTimeout(r, 400));
    a.ok(x.pushLast, "the attempt is on the record");
    a.equal(x.pushLast.ok, false);
    a.match(x.pushLast.d, /400/);
    a.match(x.pushStatusText(), /REFUSED/);
    a.ok(x.pushAdvice().some((t) => /clock/.test(t)), "and it names the usual cause");
    a.match(x.tlogText(), /push · rest alert · refused/, "the timer log has it too");

    // And the happy path says so just as plainly.
    global.fetch = () => Promise.resolve({ ok: true, status: 200, type: "basic",
      json: () => Promise.resolve({ scheduled: 1, next: Date.now() + 120000 }) });
    x.stopRest(); x.startRest("bench", "Bench · set 2", 120);
    await new Promise((r) => setTimeout(r, 400));
    a.equal(x.pushLast.ok, true);
    a.match(x.pushStatusText(), /accepted/);
  } finally { global.fetch = keepF; window.Notification = keepN; global.Notification = keepN; x.stopRest() }
});

test("the alerts card asks the server what it is holding", async () => {
  const x = app({ now: "2026-10-21" });
  const keepF = global.fetch;
  try {
    global.fetch = () => Promise.resolve({ ok: true, status: 200, type: "basic",
      json: () => Promise.resolve({ devices: 0, queued: 0, pendingAt: null }) });
    await x.checkAlerts();
    a.match(x.pushStatusText(), /0 devices registered/);
    a.ok(x.pushAdvice().some((t) => /no device registered/.test(t)),
      "no device registered is the answer to 'alerts are on and nothing arrives'");
    a.match(x.pushReport(), /^Operator \+ Black .* alerts/);
  } finally { global.fetch = keepF }
});

test("a copy that cannot reach the clipboard puts the text on screen instead", () => {
  const x = app({ now: "2026-10-24" });
  const nav = globalThis.navigator;
  const btn = { textContent: "Copy for a bug report" };
  try {
    // Five buttons used to do nothing at all here: no copy, no message, no fallback.
    // "I did it but I didn't get anything to send you" is what that looks like.
    Object.defineProperty(globalThis, "navigator", {
      value: Object.assign({}, nav, { clipboard: undefined }), configurable: true, writable: true });
    document.execCommand = () => false;                 // and the old way refuses too
    x.copyOut(btn, "the report text", "Copy for a bug report");
    a.match(btn.textContent, /shown below/, "the button says what happened");
    const h = x.copyBox();
    a.match(h, /Here it is/);
    a.match(h, /the report text/, "and the text is on the page to select or photograph");
    // It shows above whatever view you are on, so it cannot be missed.
    x.view = "today";
    a.match(x.vSetup ? x.copyBox() : "", /Here it is/);
    x.copyFallback = null;
    a.equal(x.copyBox(), "", "and it closes");
  } finally {
    Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true, writable: true });
    delete document.execCommand;
  }
});

test("the alerts card leads with the failure rather than hiding it in a disclosure", () => {
  const x = app({ now: "2026-10-24" });
  const keepN = window.Notification;
  try {
    window.PushManager = function () {}; window.Notification = { permission: "granted" };
    global.Notification = window.Notification;
    localStorage.setItem("ob.push", JSON.stringify("https://push.example/abc"));
    x.pushLast = { t: Date.now(), what: "rest alert", ok: false, d: "HTTP 400" };
    const h = x.vSetup();
    a.match(h, /The last alert was not scheduled/, "it is said on the card, unprompted");
    a.match(h, /<details[^>]*open/, "and the detail is already open");
    // Nothing wrong, nothing shouted about.
    x.pushLast = { t: Date.now(), what: "rest alert", ok: true, d: "fires 10:42:00" };
    a.doesNotMatch(x.vSetup(), /The last alert was not scheduled/);
  } finally { window.Notification = keepN; global.Notification = keepN; localStorage.removeItem("ob.push") }
});

test("a subscription the push service has rejected is replaced, not handed back", async () => {
  const x = app({ now: "2026-10-24" });
  const keepN = window.Notification, keepF = global.fetch;
  const dead = "https://web.push.apple.com/DEAD";
  try {
    window.Notification = { permission: "granted" }; global.Notification = window.Notification;
    localStorage.setItem("ob.push", JSON.stringify(dead));
    let unsubscribed = false;
    navigator.serviceWorker = { ready: Promise.resolve({ pushManager: {
      getSubscription: () => Promise.resolve({ endpoint: dead, unsubscribe: () => (unsubscribed = true, Promise.resolve()) }),
      subscribe: () => Promise.resolve({ endpoint: "https://web.push.apple.com/FRESH",
        toJSON: () => ({ endpoint: "https://web.push.apple.com/FRESH", keys: { p256dh: "p", auth: "a" } }) }),
    } }) };
    const seen = [];
    global.fetch = (u, o) => {
      seen.push(String(u));
      const body = String(u).includes("push/status")
        // The server dropped it on a 410 and remembers why. Before, `devices` alone
        // decided, so a live count of 1 meant "fine" even when that 1 was dead.
        ? { devices: 1, queued: 0, pendingAt: null, dead: [dead] }
        : String(u).includes("push/key") ? { key: "BBBB" } : { devices: 1 };
      return Promise.resolve({ ok: true, status: 200, type: "basic", json: () => Promise.resolve(body) });
    };
    await x.healAlerts();
    a.equal(unsubscribed, true, "the dead one is thrown away");
    a.ok(seen.some((u) => u.includes("push/subscribe")), "and a fresh one is registered");
    a.equal(JSON.parse(localStorage.getItem("ob.push")), "https://web.push.apple.com/FRESH");
    a.match(x.pushStatusText(), /re-subscribed/, "and it is on the record");
  } finally {
    global.fetch = keepF; window.Notification = keepN; global.Notification = keepN;
    delete navigator.serviceWorker; localStorage.removeItem("ob.push");
  }
});

test("the card reports what the push service said, which nothing used to keep", () => {
  const x = app({ now: "2026-10-24" });
  x.pushStat = { at: Date.now(), devices: 1, queued: 0, pendingAt: null,
    lastSend: { at: Date.now(), title: "Rest done", results: [{ host: "web.push.apple.com", status: 410 }] }, dead: ["x"] };
  a.match(x.pushStatusText(), /Last send: .*web\.push\.apple\.com 410/);
  a.ok(x.pushAdvice().some((t) => /rejected this phone/.test(t)), "and says what 410 means");
  x.pushStat.lastSend.results = [{ host: "web.push.apple.com", status: 201 }];
  a.ok(x.pushAdvice().some((t) => /accepted by Apple/.test(t)),
    "an accepted push points at iOS rather than at the app");
});

test("the beep test does not prime speech a moment before its own tone", () => {
  const x = app({ now: "2026-10-24" });
  x.plan.voice = true; x.plan.soundMode = "duck"; x.bump();
  // Speaking parks the AudioContext on iOS, so priming it immediately before the
  // test tone hands that tone a channel that has just been interrupted.
  x.audio.said.length = 0;
  x.unlockAudio({ voice: false });
  a.equal(x.audio.said.length, 0, "nothing was spoken");
  a.ok(x.audio.ctx, "but the channel is open, which is the part the tone needs");
  // The ordinary path still primes, because iOS wants the first utterance in a tap.
  const y = app({ now: "2026-10-24" });
  y.plan.voice = true; y.plan.soundMode = "duck"; y.bump();
  y.unlockAudio();
  a.equal(y.audio.said.length, 1, "primed as usual elsewhere");
});

test("a report goes to the server, so getting it off the phone is not the user's problem", async () => {
  const x = app({ now: "2026-10-24" });
  const keepF = global.fetch;
  try {
    let sent = null;
    global.fetch = (u, o) => {
      sent = { url: String(u), body: JSON.parse(o.body) };
      return Promise.resolve({ ok: true, status: 200, type: "basic", json: () => Promise.resolve({ sent: true }) });
    };
    await x.sendReport("beep", "the diagnostic text");
    a.match(sent.url, /\/api\/report$/);
    a.equal(sent.body.kind, "beep");
    a.match(sent.body.body, /the diagnostic text/);
    a.ok(sent.body.version, "stamped with the version it came from");
    a.match(x.sendNote(), /Sent/);
    // A failure says so rather than looking like success.
    global.fetch = () => Promise.resolve({ ok: false, status: 500, type: "basic" });
    await x.sendReport("beep", "x");
    a.match(x.sendNote(), /Could not send it \(HTTP 500\)/);
  } finally { global.fetch = keepF }
});

test("waking the audio on a tap never makes a sound of its own", () => {
  const x = app({ now: "2026-10-24" });
  x.plan.voice = true; x.plan.soundMode = "duck"; x.bump();
  x.audio.said.length = 0;
  // The device log showed this every page load: channel opened, then interrupted the
  // same instant, because the capture-phase pointerdown handler primed speech before
  // the button's own handler ever ran. Priming is a sound; waking must not be.
  x.audio.fire("pointerdown");
  a.equal(x.audio.said.length, 0, "the tap woke the channel and said nothing");
  a.ok(x.audio.ctx, "but the channel is open");
});

test("the screen lock is not asked for while the page is hidden", async () => {
  const x = app({ now: "2026-10-24" });
  const keep = navigator.wakeLock;
  let asked = 0;
  navigator.wakeLock = { request: () => (asked++, Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }))) };
  try {
    document.visibilityState = "hidden";
    x.startRest("squat", "Squat · set 2", 120);
    await settle(); await settle();
    a.equal(asked, 0, "a hidden page cannot hold it, so it is not asked");
    a.notEqual(x.wakeState, "refused", "and it is not recorded as a refusal");
    // Coming back is the right moment to ask.
    document.visibilityState = "visible";
    x.syncScreen(); await settle(); await settle();
    a.equal(asked, 1);
  } finally { navigator.wakeLock = keep; document.visibilityState = "visible"; x.stopRest() }
});

test("the beep test reports what happened to the sound, not what was in flight", async () => {
  const x = app({ now: "2026-10-24" });
  x.plan.soundMode = "duck"; x.bump();
  x.unlockAudio(); await settle();
  x.audio.ctx.state = "interrupted";
  x.beepTest();
  // The first read catches it mid-wake, which is what "web audio: resuming" meant.
  a.equal(x.beepSeen.tones, "resuming");
  await new Promise((r) => setTimeout(r, 1700));
  a.equal(x.beepSeen.after, "running", "and the follow-up says where it ended up");
  a.equal(x.beepSeen.tonesAfter, "played after waking");
  a.match(x.beepReport(), /sound outcome: played after waking/);
});

test("no two top-level functions in the bundle share a name", () => {
  // Everything concatenates into one scope, so a second declaration silently wins and
  // the first one's callers get the wrong function. `hhmm` was defined twice -- a
  // formatter in 16-alerts.js and a parser in 21a-calendar.js -- and the parser won,
  // so every timestamp in the alerts diagnostic printed as "null".
  const dir = path.join(__dirname, "..", "src", "app");
  const seen = {}, clashes = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of src.matchAll(/^(?:async\s+)?function\s+\*?\s*([A-Za-z_$][\w$]*)\s*\(/gm)) {
      const name = m[1];
      if (seen[name] && seen[name] !== f) clashes.push(`${name}: ${seen[name]} and ${f}`);
      seen[name] = f;
    }
  }
  a.deepEqual(clashes, [], "the later declaration wins and the earlier one's callers break");
});

/* ---------------- the lock-screen alarm ---------------- */

// Alerts on for this phone, and a fetch that records each request and answers as told:
// `answer(post)` returns a plain {ok, status, json}, or a promise of a Response-like.
function alertsOnFor(answer) {
  const keepN = window.Notification, keepF = global.fetch;
  window.Notification = { permission: "granted" }; global.Notification = window.Notification;
  localStorage.setItem("ob.push", JSON.stringify("https://web.push.apple.com/me"));
  const posts = [];
  global.fetch = (u, o) => {
    const p = { url: String(u), body: o && o.body ? JSON.parse(o.body) : null, keepalive: !!(o && o.keepalive) };
    posts.push(p);
    const r = answer ? answer(p) : { ok: true, status: 200, json: { applied: true } };
    if (r && typeof r.then === "function") return r;
    return Promise.resolve({ ok: r.ok, status: r.status, type: "basic", json: () => Promise.resolve(r.json) });
  };
  return { posts, restore() { global.fetch = keepF; window.Notification = keepN; global.Notification = keepN; localStorage.removeItem("ob.push") } };
}
const okResponse = () => ({ ok: true, status: 200, type: "basic", json: () => Promise.resolve({ applied: true }) });
const answered = async () => { await settle(); await settle(); };

test("a rest's alert is sent at once, kept alive, to this phone's rest slot", async () => {
  const x = app({ now: "2026-11-02" });
  const h = alertsOnFor();
  try {
    // In flight by the time the tap handler returns: a pocketed phone freezes the page
    // well inside the 300 ms a debounce used to wait.
    x.startRest("squat", "Squat · set 2", 90);
    a.equal(h.posts.length, 1, "sent synchronously, not on a timer");
    const p = h.posts[0];
    a.match(p.url, /\/api\/push\/set$/);
    a.equal(p.keepalive, true, "and allowed to finish after the page is frozen around it");
    a.equal(p.body.kind, "rest");
    a.equal(p.body.endpoint, "https://web.push.apple.com/me", "for this phone, not every device");
    a.equal(p.body.alerts.length, 1); a.ok(p.body.alerts[0].at > Date.now() + 80000);
    a.ok(p.body.rev > 0);

    x.alarmSync();
    a.equal(h.posts.length, 1, "not sent twice while it is on its way");
    await answered(); x.alarmSync();
    a.equal(h.posts.length, 1, "nor once it is confirmed");
    x.rest.end += 30000; x.alarmSync();
    a.equal(h.posts.length, 2, "a changed one is");
    a.ok(h.posts[1].body.rev > p.body.rev, "with a later revision, so it outranks the first wherever they cross");
    await answered();
    x.stopRest();
    a.equal(h.posts.length, 3);
    a.deepEqual(h.posts[2].body.alerts, [], "and stopping the rest empties its slot");
  } finally { h.restore() }
});

test("the rest bar says the alert is set only once the server has said so", async () => {
  const x = app({ now: "2026-11-02" });
  let release;
  const h = alertsOnFor(() => new Promise((r) => { release = () => r(okResponse()) }));
  try {
    x.startRest("squat", "Squat · set 2", 90);
    a.equal(x.coverText("rest"), null, "nothing claimed while it is on its way");
    release(); await answered();
    a.match(x.coverText("rest"), /Lock-screen alert set ✓/);
    a.equal(x.dom.made["rest-push"].hidden, false, "and it is on the rest bar, where you look before pocketing the phone");
  } finally { h.restore(); x.stopRest() }
});

test("an alert that could not be set says so, goes again, and comes good", async () => {
  const x = app({ now: "2026-11-02" });
  let down = true;
  const h = alertsOnFor(() => down ? Promise.reject(new TypeError("Failed to fetch")) : { ok: true, status: 200, json: { applied: true } });
  try {
    x.startRest("squat", "Squat · set 2", 90);
    await answered();
    a.match(x.coverText("rest"), /Alert not set \(offline\) · tap to retry/, "said before the phone goes down, not after");
    a.match(x.tlogText(), /push · rest alert · refused \(Failed to fetch\)/);
    down = false;
    // What the retry timer, the connection coming back and the app coming back all call.
    x.alarmSync();
    a.equal(h.posts.length, 2, "a failed alert is sent again");
    await answered();
    a.match(x.coverText("rest"), /alert set ✓/);
  } finally { h.restore(); x.stopRest() }
});

test("a slow answer to an old write cannot overrule a newer one", async () => {
  const x = app({ now: "2026-11-02" });
  const pending = [];
  const h = alertsOnFor(() => new Promise((r) => pending.push(r)));
  try {
    x.startRest("squat", "Squat · set 2", 90);       // first write
    x.rest.end += 30000; x.alarmSync();               // second, for the rest as it now is
    pending[1](okResponse()); await answered();
    a.match(x.coverText("rest"), /alert set ✓/);
    // The first write's answer turns up late, and it is a failure.
    pending[0]({ ok: false, status: 500, type: "basic", json: () => Promise.resolve({}) }); await answered();
    a.match(x.coverText("rest"), /alert set ✓/, "it was about an alert that no longer exists");
  } finally { h.restore(); x.stopRest() }
});

test("starting intervals out of a running rest cancels one slot and fills another", async () => {
  const x = app({ now: "2026-11-02" });
  const h = alertsOnFor();
  try {
    x.startRest(null, "HIC: MAP", 600, "Rest before HIC");
    a.equal(h.posts[0].body.alerts[0].title, "Time for HIC");
    await answered();
    h.posts.length = 0;
    // The Plyo-into-HIC flow. These used to be a cancel and a schedule of one shared
    // queue, and whichever arrived second won -- sometimes erasing every interval alert.
    x.ivStart("map");
    const seen = h.posts.map((p) => p.body.kind + ":" + p.body.alerts.length);
    a.ok(seen.includes("rest:0"), "the rest's alert is cancelled in the rest's slot");
    const ivp = h.posts.find((p) => p.body.kind === "iv");
    a.ok(ivp && ivp.body.alerts.length > 5, "and the session's alerts go in their own");
  } finally { h.restore(); x.iv = null }
});

test("the generic timer keeps its alert while a rest comes and goes", async () => {
  const x = app({ now: "2026-11-02" });
  const h = alertsOnFor();
  try {
    x.gtStart("down", 300); await answered();
    x.startRest("squat", "Squat · set 2", 90); await answered();
    x.stopRest(); await answered();
    const gt = h.posts.filter((p) => p.body.kind === "gt");
    a.equal(gt.length, 1, "set once");
    a.equal(gt[0].body.alerts.length, 1, "and never replaced or cancelled by the rest");
  } finally { h.restore(); x.gt = null }
});

test("a confirmed alert is remembered, so a restarted page can still cancel it", async () => {
  const x = app({ now: "2026-11-02" });
  const h = alertsOnFor();
  try {
    x.startRest("squat", "Squat · set 2", 90); await answered();
    const kept = JSON.parse(localStorage.getItem("ob.alarm"));
    a.ok(kept.rest && kept.rest.ok, "kept on the phone once confirmed");
    // iOS restarts the app; the new page starts from what was kept, and the rest is
    // skipped. Without the record it would think nothing was set and the alert would fire.
    x.alarmState = kept; x.rest = null;
    h.posts.length = 0;
    x.alarmSync();
    a.equal(h.posts.length, 1); a.deepEqual(h.posts[0].body.alerts, []);
  } finally { h.restore() }
});

test("the report shows what the server holds and how late each alert went out", () => {
  const x = app({ now: "2026-11-02" });
  x.pushStat = { at: Date.now(), devices: 1, queued: 1, pendingAt: null,
    slots: [{ kind: "rest", n: 1, next: Date.now() + 60000, to: "web.push.apple.com" }],
    log: [{ kind: "rest", title: "Rest done", due: Date.now() - 1400, sent: Date.now(), late: 1400, skipped: 0, to: "device",
      results: [{ host: "web.push.apple.com", status: 201 }] }] };
  const t = x.pushStatusText();
  a.match(t, /Server holds: rest ×1/);
  // eslint-disable-next-line no-regex-spaces -- the report really has two spaces here
  a.match(t, /rest “Rest done”  1\.4 s late  → device: web\.push\.apple\.com 201/, "the one number that says whether alerts arrive on time");
});

test("the test alert goes to this phone only", async () => {
  const x = app({ now: "2026-11-02" });
  const h = alertsOnFor();
  try {
    await x.testAlert();
    a.equal(h.posts[0].body.kind, "test");
    a.equal(h.posts[0].body.endpoint, "https://web.push.apple.com/me");
  } finally { h.restore() }
});

test("a channel taken away the instant it opens is reported as the ring switch", async () => {
  const x = app({ now: "2026-10-24" });
  x.plan.soundMode = "duck"; x.bump();
  x.unlockAudio(); await settle();
  // On iPhone a ducking session is an ambient one, and the device log showed the
  // context going interrupted in the same second it was opened, every page load.
  x.audio.interrupt();
  a.match(x.tlogText(), /taken away as soon as it opened \(ringer switch\?\)/);
  a.ok(x.beepAdvice(x.audioState()).some((t) => /ring switch/.test(t)),
    "the beep card says what that looks like");
  a.ok(x.pushAdvice().some((t) => /silences notification sounds too/.test(t)),
    "and so does the alerts card, because the switch silences both");
  // Taking over the speaker is the one thing that beats the switch, so the inference
  // is not drawn in that mode.
  x.plan.soundMode = "takeover"; x.bump();
  a.equal(x.ringerSuspect(), false);
});

test("the alerts card says when only the test button has ever run", () => {
  const x = app({ now: "2026-10-24" });
  x.pushLast = null;
  a.ok(x.pushAdvice().some((t) => /No rest has scheduled an alert/.test(t)),
    "a clean report from a test alone proves less than it looks");
  x.pushLast = { t: Date.now(), what: "rest alert", ok: true, d: "" };
  a.ok(!x.pushAdvice().some((t) => /No rest has scheduled an alert/.test(t)));
});

test("the channel is woken before the beep is due, not when it sounds", async () => {
  const x = app({ now: "2026-10-24" });
  x.plan.soundMode = "duck"; x.plan.restWarn = 0; x.bump();
  x.unlockAudio(); await settle();
  // "It beeped but about a second late" is the resume() in front of the tone, not the
  // tone. A parked clock cannot be scheduled against, so the only way to be on time
  // is to already be awake.
  x.startRest("squat", "Squat · set 2", 120);
  x.audio.ctx.state = "interrupted";
  const before = x.audio.resumes;
  x.rest.end = Date.now() + 2500;                   // inside the three-second window
  x.tickRest();
  a.ok(x.audio.resumes > before, "the wake starts early");
  a.match(x.tlogText(), /woken ahead of a sound/);
  // Four ticks a second must not be four wakes.
  x.audio.ctx.state = "interrupted";
  const after = x.audio.resumes;
  x.tickRest(); x.tickRest(); x.tickRest();
  a.equal(x.audio.resumes, after, "throttled");
  // And it costs nothing while the channel is already running, which is the usual case.
  x.audio.ctx.state = "running";
  const running = x.audio.resumes;
  x.sfxArm();
  a.equal(x.audio.resumes, running);
  x.stopRest();
});

/* ---------------- StrongLifts 5x5: the beginner linear progression ---------------- */

function lpApp(now) {
  const x = app({ now: now || "2026-11-02" });
  x.plan.startMonday = "2026-11-02"; x.plan.bridge = true; x.plan.stempl = "strong5";
  x.plan.bar = 45; x.plan.deloadEvery = 3; x.plan.testEvery = 2; x.bump();
  return x;
}
// Tick n sets of a lift on a day, which is how the app records that you did them.
function lpDid(x, d, k, n) { const a = []; for (let i = 0; i < n; i++) a.push(true); x.setLog(d, "lifts." + k + ".sets", a); }

test("a linear progression runs open-ended: no bridge, no cycles, no deload, no retest", () => {
  const x = lpApp();
  // Every rule week is switched on, and none of them may appear.
  const kinds = new Set(x.weeks(60).slice(0, 60).map((w) => w.kind));
  a.deepEqual([...kinds], ["cycle"], "one kind of week, for ever");
  a.deepEqual(x.weeks(60).slice(0, 60).map((w) => w.cycle).filter((c) => c !== 1), [], "and all of it is cycle 1");
  a.equal(x.weeks(60)[51].w, 52, "week 52 is week 52, not cycle 9 week 4");
  a.equal(x.cycleWeeks(), Infinity, "which is the whole of how it is expressed");

  // It still says something sensible at the top of the week.
  const t = x.weekTitle(x.weekOf("2026-11-02"));
  a.equal(t.t, "Week 1");
  a.equal(t.chip, "5×5", "no percentage, because there is none");
});

test("StrongLifts alternates its two days, A-B-A then B-A-B", () => {
  const x = lpApp();
  const shorts = (mon) => [0, 2, 4].map((i) => x.dayPlan(x.addDays(mon, i)).short);
  a.deepEqual(shorts("2026-11-02"), ["SL A", "SL B", "SL A"]);
  a.deepEqual(shorts("2026-11-09"), ["SL B", "SL A", "SL B"], "so neither always lands on a Monday");
  a.deepEqual(x.dayPlan("2026-11-02").lifts, ["squat", "bench", "pull"]);
  a.deepEqual(x.dayPlan("2026-11-04").lifts, ["squat", "ohp", "dead"]);
  a.equal(x.liftName("pull", "2026-11-02"), "Barbell row", "and the pull slot is the row here");
});

test("the prescription is five of five with no percentage, and one set of deadlift", () => {
  const x = lpApp();
  const wk = x.weekOf("2026-11-02");
  const sq = x.rx(wk, "squat", "2026-11-02");
  a.equal(sq.s, 5); a.equal(sq.r, 5); a.equal(sq.sMax, 5, "and no optional sets");
  a.equal(sq.p, null, "nothing to take a percentage of");
  a.equal(sq.m, null, "and no max behind it");
  a.equal(sq.lp, true);

  const dl = x.rx(wk, "dead", "2026-11-04");
  a.equal(dl.s, 1, "the deadlift is one set");
  a.equal(dl.sMax, 1, "exactly one, not the usual one-to-three");

  // Week 30 is the same session as week 1. That is what linear means.
  const late = x.rx(x.weekOf("2027-05-31"), "squat", "2027-05-31");
  a.equal(late.s, 5); a.equal(late.r, 5);
});

test("the weight starts at the bar and goes up every session you finish", () => {
  const x = lpApp();
  const mon = "2026-11-02";
  a.equal(x.lpWeight("squat", mon), 45, "an empty bar");
  a.equal(x.lpWeight("dead", mon), 90, "except the deadlift, which starts plated");

  lpDid(x, mon, "squat", 5);
  a.equal(x.lpWeight("squat", x.addDays(mon, 2)), 50);
  lpDid(x, x.addDays(mon, 2), "squat", 5);
  lpDid(x, x.addDays(mon, 4), "squat", 5);
  a.equal(x.lpWeight("squat", x.addDays(mon, 7)), 60, "three sessions, three jumps");

  // And the prescription on the day is that weight, with no max in sight.
  a.equal(x.rx(x.weekOf(x.addDays(mon, 7)), "squat", x.addDays(mon, 7)).w, 60);
});

test("a missed set holds the weight; three missed sessions drop it 10%", () => {
  const x = lpApp();
  const mon = "2026-11-02";
  lpDid(x, mon, "squat", 5);
  lpDid(x, x.addDays(mon, 2), "squat", 5);         // 45, 50 -> next is 55

  lpDid(x, x.addDays(mon, 4), "squat", 4);          // missed one of five
  a.equal(x.lpWeight("squat", x.addDays(mon, 7)), 55, "same weight again, not a drop");
  a.equal(x.lpState("squat", x.addDays(mon, 7)).fails, 1, "strike one");

  lpDid(x, x.addDays(mon, 7), "squat", 4);
  a.equal(x.lpWeight("squat", x.addDays(mon, 9)), 55, "still the same weight");

  lpDid(x, x.addDays(mon, 9), "squat", 2);
  const st = x.lpState("squat", x.addDays(mon, 11));
  a.equal(st.w, 50, "three in a row and it comes down, to the nearest plate");
  a.equal(st.fails, 0, "the count starts again");
  a.equal(st.resets, 1);
});

test("a session you never logged is not a missed session", () => {
  const x = lpApp();
  const mon = "2026-11-02";
  lpDid(x, mon, "squat", 5);
  // A whole fortnight off, nothing logged.
  const later = x.addDays(mon, 21);
  a.equal(x.lpWeight("squat", later), 50, "the program waits rather than moving on without you");
  a.equal(x.lpState("squat", later).fails, 0, "and nothing was held against you");
});

test("a weight you typed in becomes the base for the next session", () => {
  const x = lpApp();
  const mon = "2026-11-02";
  // You turned up and squatted 95 on day one, whatever the app had planned.
  x.setLog(mon, "lifts.squat.used", 95);
  lpDid(x, mon, "squat", 5);
  a.equal(x.lpWeight("squat", x.addDays(mon, 2)), 100, "the bar is the truth, the plan was a guess");
});

test("the program's own lifts answer for themselves, Lift 3 rotation and maxes aside", () => {
  const x = lpApp();
  a.deepEqual(x.activeLifts(), ["squat", "bench", "pull", "ohp", "dead"],
    "press and row both, as fixed lifts rather than a rotation");
  x.plan.stempl = "operator"; x.bump();
  a.ok(x.activeLifts().includes("squat"), "and other templates are untouched");
  a.equal(x.liftName("pull", "2026-11-02"), "Lat pulldown");
});

test("two resets on a lift is the app saying the beginner program is finished", () => {
  const x = lpApp();
  const mon = "2026-11-02";
  let d = mon;
  lpDid(x, d, "squat", 5);                      // 45 -> 50
  for (let i = 0; i < 6; i++) { d = x.addDays(d, 2); lpDid(x, d, "squat", 1) }   // two resets
  const st = x.lpState("squat", x.addDays(d, 2));
  a.equal(st.resets, 2);
  a.equal(x.lpSpent("squat", x.addDays(d, 2)), true);
  a.match(x.lpSpentNote("squat", x.addDays(d, 2)), /Operator/, "and points at what comes next");
  a.equal(x.lpSpentNote("bench", x.addDays(d, 2)), "", "only for the lift it happened to");
});

test("Setup asks for starting weights instead of maxes, and drops the wave editor", () => {
  const x = lpApp();
  x.view = "setup"; x.sel = "2026-11-02";
  const h = x.vSetup();
  a.match(h, /Starting weights/, "the card a linear progression needs");
  a.doesNotMatch(h, /True 1RM for Cycle 1/, "and not the one it does not");
  a.doesNotMatch(h, /<h2>The wave<\/h2>/, "there is no wave to edit");
  a.match(h, /data-pbind="lp\.start\.squat"/, "a starting weight per lift");
  a.match(h, /data-pbind="lp\.inc\.dead"/, "and what it goes up by");
});

test("the lift card shows the weight and where it is going, not a percentage", () => {
  const x = lpApp();
  const mon = "2026-11-02";
  lpDid(x, mon, "squat", 5);
  x.sel = x.addDays(mon, 2);
  const h = x.liftCard(x.weekOf(x.sel), "squat", x.dayPlan(x.sel));

  a.match(h, /<span class="rx">5 × 5<\/span>/, "sets and reps, full stop");
  a.doesNotMatch(h, /@ \S+%/, "no percentage anywhere on the card");
  a.doesNotMatch(h, /No max entered/, "and it never asks for a max");
  a.match(h, /Up 5 lb from 45/, "it says where this weight came from");
  a.match(h, /the next one is 55 lb/, "and what finishing it buys");
});

/* ---------------- coming back from another app ----------------
   Every test of the beep passed and real sessions failed. The difference is a trip to
   another app between the tap that started a rest and the beep that ends it. */

test("coming back from another app rebuilds the sound on the next tap, whatever it claims", async () => {
  const x = app({ now: "2026-10-24" });
  x.plan.soundMode = "duck"; x.bump();
  x.unlockAudio(); await settle();
  const first = x.audio.ctx;
  a.equal(first.state, "running");
  x.ctxOpenedAt = Date.now() - 60000;

  // Away and back. The channel still reads 'running', which is the state that logged
  // "played" for weeks while nothing came out of the speaker.
  document.visibilityState = "hidden"; x.audio.fire("visibilitychange");
  document.visibilityState = "visible"; x.audio.fire("visibilitychange");
  a.equal(x.audioStale, true, "'running' is not taken on trust after a trip away");
  a.equal(x.audioProbing, true, "it is checked before anything is asked");

  const made = x.audio.ctxs;
  x.audio.fire("pointerdown");
  a.equal(x.audio.ctxs, made + 1, "the tap opens a fresh channel rather than resuming the old one");
  a.notEqual(x.audio.ctx, first);
  a.equal(first.state, "closed", "and the old one is let go");
  a.equal(x.audioStale, false);
  a.match(x.tlogText(), /audio · rebuilt by a tap/, "which the log can see");
});

// Checking before asking (3.69). The stub's clock only moves when a test moves it, so a
// test moves it partway through the check to stand for a channel that is playing.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function awayAndBack(x) {
  x.plan.soundMode = "duck"; x.bump();
  x.unlockAudio(); await settle();
  x.ctxOpenedAt = Date.now() - 60000;
  document.visibilityState = "hidden"; x.audio.fire("visibilitychange");
  document.visibilityState = "visible"; x.audio.fire("visibilitychange");
}

test("coming back to a channel that still plays asks for nothing", async () => {
  const x = app({ now: "2026-10-24" });
  await awayAndBack(x);
  const first = x.audio.ctx, made = x.audio.ctxs;
  a.equal(x.audioNeedsTap(), false, "no prompt flashes up while it checks");
  await wait(x.PROBE_MS / 2); first.currentTime += 1;
  await wait(x.PROBE_MS);
  a.equal(x.audioStale, false, "the clock moved, so the channel works");
  a.equal(x.audioProbing, false);
  a.equal(x.audioNeedsTap(), false);
  a.equal(x.audio.ctxs, made, "and it was left alone");
  a.match(x.tlogText(), /audio · still working after coming back/);
});

test("a dead channel is reopened without a tap when iOS allows it", async () => {
  const x = app({ now: "2026-10-24" });
  await awayAndBack(x);
  const first = x.audio.ctx;
  await wait(x.PROBE_MS + 100);           // the old clock never moved
  a.notEqual(x.audio.ctx, first, "a fresh channel, without a tap");
  a.equal(first.state, "closed");
  x.audio.ctx.currentTime += 1;
  await wait(x.PROBE_MS);
  a.equal(x.audioStale, false);
  a.equal(x.audioNeedsTap(), false);
  a.match(x.tlogText(), /audio · reopened without a tap/);
});

test("when iOS will not start sound without a tap, the prompt comes back", async () => {
  const x = app({ now: "2026-10-24" });
  await awayAndBack(x);
  x.audio.stuck = true;                    // resume() resolves and nothing starts
  x.audio.ctx.state = "suspended";
  await wait(x.PROBE_MS * 2 + 100);
  a.equal(x.audioProbing, false);
  a.equal(x.audioStale, true);
  a.equal(x.audioNeedsTap(), true, "asked, as before 3.69");
  a.match(x.tlogText(), /audio · needs a tap \(iOS would not start sound without one\)/);
});

test("a tap during the check settles it, and so does leaving again", async () => {
  let x = app({ now: "2026-10-24" });
  await awayAndBack(x);
  x.audio.fire("pointerdown");
  a.equal(x.audioProbing, false, "the tap repairs it the usual way");
  await wait(x.PROBE_MS * 2 + 100);
  a.doesNotMatch(x.tlogText(), /needs a tap|without a tap/, "and the check it overtook says nothing");

  x = app({ now: "2026-10-24" });
  await awayAndBack(x);
  document.visibilityState = "hidden"; x.audio.fire("visibilitychange");
  await wait(x.PROBE_MS + 100);
  a.match(x.tlogText(), /audio · check abandoned/);
  document.visibilityState = "visible";
});

test("a tap leaves a healthy channel alone", async () => {
  const x = app({ now: "2026-10-24" });
  x.unlockAudio(); await settle();
  x.ctxOpenedAt = Date.now() - 60000;
  const made = x.audio.ctxs;
  x.audio.fire("pointerdown");
  a.equal(x.audio.ctxs, made, "nothing to repair, nothing replaced");
});

test("the second half of the same tap does not undo the first", async () => {
  const x = app({ now: "2026-10-24" });
  // pointerdown opens the channel; touchend arrives while its resume is still settling.
  x.audio.fire("pointerdown");
  const first = x.audio.ctx, made = x.audio.ctxs;
  x.audio.fire("touchend");
  a.equal(x.audio.ctxs, made, "a channel opened a moment ago is not torn down again");
  a.notEqual(first.state, "closed");
});

test("a channel whose clock stands still is found out, logged and shown", async () => {
  const x = app({ now: "2026-10-24" });
  x.plan.soundMode = "duck"; x.bump();
  x.unlockAudio(); await settle();
  x.startRest("squat", "Squat · set 2", 120);
  // startRest ticks once and samples; the stub's clock does not run on its own, so start
  // more than two seconds later, which takes a fresh baseline rather than comparing.
  const t0 = Date.now() + 5000;
  x.audioClockSample(t0);
  x.audio.ctx.currentTime += 0.25;
  a.equal(x.audioClockSample(t0 + 250), "moving", "a live channel's clock keeps pace with the wall clock");
  a.equal(x.dom.made["rest-arm"].hidden, true, "and nothing is asked of you");

  // The clock stops while the channel still reads 'running'.
  a.equal(x.audioClockSample(t0 + 500), "stopped");
  a.equal(x.audioStale, true);
  a.match(x.tlogText(), /audio · clock stopped/);
  a.equal(x.dom.made["rest-arm"].hidden, false, "the rest bar asks for a tap, while there is still time");

  // A beep now says it was probably not heard, instead of a bare "played".
  x.sfx("done");
  a.match(x.tlogText(), /done · played \(clock stopped, likely silent\)/);
  x.stopRest();
});

test("a gap between samples is the page pausing, not the sound dying", async () => {
  const x = app({ now: "2026-10-24" });
  x.unlockAudio(); await settle();
  const t0 = Date.now() + 1000;
  x.audioClockSample(t0);
  a.notEqual(x.audioClockSample(t0 + 30000), "stopped", "thirty seconds frozen says nothing about the audio");
  a.equal(x.audioStale, false);
});

test("a rest with no sound behind it asks for a tap, and one tap clears it", async () => {
  const x = app({ now: "2026-10-24" });
  // The page starting is on the record: a start mid-rest is iOS having reloaded the app.
  a.match(x.tlogText(), /app · started/);
  // A rest restored from the phone into a page that has not been tapped yet.
  x.rest = { k: "squat", lbl: "Rest · Squat", next: "", end: Date.now() + 90000, dur: 90, done: false };
  x.showRest();
  a.equal(x.dom.made["rest-arm"].hidden, false, "asked before the rest ends, not discovered after");
  x.audio.fire("pointerdown"); await settle();
  a.equal(x.dom.made["rest-arm"].hidden, true, "the tap is the repair");
  x.stopRest();
});

test("session mode carries the same prompt in its own rest box", async () => {
  const x = app({ now: "2026-10-24" });
  x.ls = { date: "2026-10-24", i: 0, warm: false };
  x.rest = { k: "squat", lbl: "Rest · Squat", next: "", end: Date.now() + 90000, dur: 90, done: false };
  a.match(x.lsRestHtml(), /data-ls="arm"/, "no channel yet, so it asks");
  x.audio.fire("pointerdown"); await settle();
  a.doesNotMatch(x.lsRestHtml(), /data-ls="arm"/, "and stops asking once there is one");
  x.rest = null; x.ls = null;
});

test("silent mode never asks for a tap it does not need", () => {
  const x = app({ now: "2026-10-24" });
  x.plan.soundMode = "silent"; x.bump();
  a.equal(x.audioNeedsTap(), false);
});

test("a freeform HIC takes your own hard and easy times, and a length in minutes", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = "2026-10-01"; x.sel = d;
  x.seed({ [d]: { date: d, hic: { format: "free", mod: "echo" } } }); x.bump();

  // The default is the example that asked for it: 15 minutes of 15 s hard / 45 s easy.
  let o = x.ivOpts(d, "free");
  a.deepEqual([o.work, o.rest, o.mins, o.rounds], [15, 45, 15, 15]);
  a.equal(o.ease, false, "your own dose is not trimmed by the easy week or a soft day");
  // The last easy period is kept, so the clock reads the length you picked.
  let segs = x.ivSegments("free", o);
  a.equal(x.ivTotal(segs), 15 * 60);
  a.equal(segs.filter((g) => g.k === "work").length, 15);
  a.ok(segs.filter((g) => g.k === "work").every((g) => g.s === 15));

  let card = x.hicCard({ t: "hic", fmt: "map" }, "");
  a.match(card, /15 × 15 s hard \/ 45 s easy/, "the card leads with the shape");
  a.match(card, /data-bind="hic\.iv\.work"/); a.match(card, /data-bind="hic\.iv\.rest"/); a.match(card, /data-bind="hic\.iv\.mins"/);
  a.match(card, /data-act="ivfree" data-w="20" data-r="10" data-m="4"/, "with quick picks");

  // A length that does not divide evenly goes to the nearest whole round, and says so.
  x.setLog(d, "hic.iv.work", 30); x.setLog(d, "hic.iv.rest", 90); x.bump();
  o = x.ivOpts(d, "free");
  a.equal(o.rounds, 8);
  a.match(x.hicCard({ t: "hic", fmt: "map" }, ""), /16:00 on the clock — the nearest whole number of rounds to 15 min/);

  // Nonsense is clamped rather than producing a broken timer.
  x.setLog(d, "hic.iv.work", 0); x.setLog(d, "hic.iv.rest", -4); x.setLog(d, "hic.iv.mins", 900); x.bump();
  o = x.ivOpts(d, "free");
  a.ok(o.work >= 5 && o.rest >= 5 && o.mins <= 90 && o.rounds <= x.FREE_MAX_ROUNDS);
  // Even the longest session fits in what the server will hold for one timer.
  x.setLog(d, "hic.iv.warm", true); x.bump();
  a.ok(x.ivSegments("free", x.ivOpts(d, "free")).length <= 240);
});

test("a freeform session remembers its shape and only compares against the same one", () => {
  const x = app({ now: "2026-10-01" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const d = "2026-10-01"; x.sel = d;
  x.seed({
    "2026-09-20": { date: "2026-09-20", done: true, hic: { format: "free", mod: "echo", cal: 40, iv: { work: 30, rest: 30, mins: 20 } } },
    "2026-09-24": { date: "2026-09-24", done: true, hic: { format: "free", mod: "echo", cal: 25, iv: { work: 15, rest: 45, mins: 15 } } },
    [d]: { date: d, hic: { format: "free", mod: "echo" } },
  }); x.bump();
  x.ivStart("free");
  a.deepEqual(x.plan.ivFree, { work: 15, rest: 45, mins: 15 }, "the shape you ran becomes the next default");
  a.deepEqual(x.lg(d).hic.iv, { work: 15, rest: 45, mins: 15 }, "and the day logs it");
  x.iv = null;

  // The 30/30 day is not "your last one" for a 15/45 day.
  const card = x.hicCard({ t: "hic", fmt: "map" }, "");
  a.match(card, /Last Echo bike Freeform 15 s hard \/ 45 s easy: <span class="mono">25<\/span>/);
  // And freeform stays out of everything that assumes one number per format.
  a.ok(!x.prList().some((r) => /Freeform/.test(r.label || r.name || "")), "no records");
  a.ok(!x.benchmark() || x.benchmark().fmt !== "free", "never the benchmark");
  a.equal(x.hicSessions(true).filter((h) => h.f === "free").length, 2, "but both count as sessions");
});

test("no conditioning can be picked at setup, and then none is scheduled anywhere", () => {
  const x = app({ now: "2026-10-19" });
  x.wz = x.wzNew(false);
  x.wz.step = 1;
  a.match(x.vWelcome(), /data-k="cproto" data-v="none"/, "it is on offer with the protocols");
  x.wz.cproto = "none";
  x.wz.step = 4;
  let h = x.vWelcome();
  a.match(h, /no conditioning/);
  a.ok(!h.includes('data-k="cardio"'), "no tool to pick for sessions that will not happen");
  x.wz.step = 7;
  a.match(x.vWelcome(), /<dt>Conditioning<\/dt><dd>none<\/dd>/);
  x.wz.mode = "maxes"; x.wz.start = "2026-09-07"; x.wz.deload = 2; x.wz.test = 3;
  x.wzFinish();
  a.equal(x.plan.cproto, "none");

  // Cycle, deload and test weeks alike: lifting and rest, never a conditioning day.
  const ws = x.weeks();
  for (const kind of ["cycle", "deload", "test"]) a.ok(ws.some((w) => w.kind === kind), `there is a ${kind} week to check`);
  for (const w of ws.filter((w) => ["cycle", "deload", "test"].includes(w.kind)).slice(0, 20)) {
    for (let d = 0; d < 7; d++) {
      const p = x.dayPlan(x.addDays(w.monday, d));
      a.ok(p.t !== "hic" && !p.cardio && p.t !== "se", `${w.kind} ${w.monday} day ${d} has no conditioning (${p.t})`);
    }
    if (w.kind === "cycle") a.equal([0, 1, 2, 3, 4, 5, 6].filter((d) => x.dayPlan(x.addDays(w.monday, d)).t === "lift").length, 3, "and the lifting is untouched");
  }
  a.match(x.templateCard(), /3 lifting days and no conditioning\./);
});

test("with no conditioning the bridge week (and a travel week) carry no HIC, and with plyos off no jumps", () => {
  for (const l3 of [{ pull: true }, { pull: true, ohp: true }]) {
    const x = app({ now: "2026-10-19" });
    x.wz = x.wzNew(false); Object.assign(x.wz.l3, l3); x.wz.cproto = "none"; x.wz.mode = "bridge"; x.wz.start = "2026-10-19";
    x.wzFinish();
    const br = x.weeks().find((w) => w.kind === "bridge");
    a.ok(br, "there is a bridge week");
    const days = [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlan(x.addDays(br.monday, d)));
    a.ok(days.every((p) => p.t !== "hic" && !p.cardio), `no conditioning in the bridge week (${days.map((p) => p.short).join(" ")})`);
    a.equal(days.filter((p) => p.t === "rm5").length, l3.ohp ? 3 : 2, "every lift is still tested");
    a.ok(days.some((p) => p.t === "plyobase"), "and the jumps baseline stays: plyos are their own choice");
    a.ok(days.every((p) => !/ride/.test(p.note || "")), "no note tells you to ride");
  }
  // Plyos off works the same way: no jumps baseline in the bridge, no jump test in a retest.
  const z = app({ now: "2026-10-19" });
  z.wz = z.wzNew(false); z.wz.plyo = false; z.wz.mode = "bridge"; z.wz.start = "2026-10-19"; z.wz.test = 2;
  z.wzFinish();
  const zb = z.weeks().find((w) => w.kind === "bridge"), zt = z.weeks().find((w) => w.kind === "test");
  a.ok(zb && zt, "there is a bridge and a retest week");
  for (const w of [zb, zt]) for (let d = 0; d < 7; d++) {
    const p = z.dayPlan(z.addDays(w.monday, d));
    a.ok(p.t !== "plyobase" && !p.jumps && !p.plyo, `${w.kind} day ${d} has no jumps (${p.short})`);
  }
  a.equal(z.dayPlan(z.addDays(zb.monday, 3)).t, "off", "the bridge's jumps day is a rest day");
  a.ok([0, 1, 2, 3, 4, 5, 6].some((d) => z.dayPlan(z.addDays(zt.monday, d)).pullups), "the retest still tests pull-ups");
  // With plyos on, both are still there.
  const on = app({ now: "2026-10-19" });
  on.wz = on.wzNew(false); on.wz.mode = "bridge"; on.wz.start = "2026-10-19"; on.wz.test = 2; on.wzFinish();
  const ob = on.weeks().find((w) => w.kind === "bridge"), ot = on.weeks().find((w) => w.kind === "test");
  a.equal(on.dayPlan(on.addDays(ob.monday, 3)).t, "plyobase");
  a.ok([0, 1, 2, 3, 4, 5, 6].some((d) => on.dayPlan(on.addDays(ot.monday, d)).jumps));
  // A travel week is the same promise.
  const y = app({ now: "2026-10-19" });
  y.plan.startMonday = "2026-09-07"; y.plan.bridge = false; y.plan.cproto = "none"; y.bump();
  const mon = y.mondayOf("2026-10-26");
  y.replan("Travel week", (p) => { p.inserts[mon] = "travel" });
  a.ok([0, 1, 2, 3, 4, 5, 6].every((d) => y.dayPlan(y.addDays(mon, d)).t !== "hic"));
});

test("the setup wizard on StrongLifts shows its fixed lifts, not a Lift 3 choice", () => {
  const x = app({ now: "2026-10-19" });
  x.wz = x.wzNew(false); x.wz.stempl = "strong5";
  x.wz.step = 2;
  let h = x.vWelcome();
  a.ok(!h.includes('data-act="wzl3"'), "no Lift 3 buttons");
  a.ok(!/Lat pulldown|Weighted pull-up/.test(h), "and none of Operator's Lift 3 options");
  a.match(h, /<dt>SL A<\/dt><dd>[^<]*squat, bench press, barbell row<\/dd>/i);
  a.match(h, /<dt>SL B<\/dt><dd>[^<]*squat, overhead press, [^<]*deadlift<\/dd>/i);
  a.match(h, /3\. Lifts</, "the step is called Lifts");

  // No bridge week or maxes to choose, and no deload schedule that would never run.
  x.wz.step = 3; h = x.vWelcome();
  a.ok(!h.includes('data-k="mode"') && !h.includes('data-wz="maxes.'), "no bridge or maxes");
  a.match(h, /No maxes needed/);
  x.wz.step = 6; h = x.vWelcome();
  a.ok(!h.includes('data-k="deload"') && !h.includes('data-k="test"'));
  x.wz.step = 7; h = x.vWelcome();
  a.match(h, /<dt>Lifts<\/dt><dd>SL A: [^<]*Barbell row · SL B: [^<]*Overhead press, [^<]*deadlift<\/dd>/i);
  a.ok(!/<dt>Lift 3<\/dt>|<dt>Maxes<\/dt>/.test(h));

  x.wzFinish();
  a.equal(x.plan.stempl, "strong5");
  a.equal(x.plan.bridge, false, "no bridge week saved");
  a.equal(x.weeks()[0].kind, "cycle");
  a.equal(x.liftName("pull"), "Barbell row", "and the row is called a row once it is running");

  // Operator still gets the choice.
  const y = app({ now: "2026-10-19" });
  y.wz = y.wzNew(false); y.wz.step = 2;
  a.match(y.vWelcome(), /data-act="wzl3" data-v="wpu"/);
});

// --- Tactical Barbell II's forty HIC sessions ------------------------------------------
test("the book's forty HIC sessions are formats, numbered the way the book numbers them", () => {
  const x = app({ now: "2026-10-20" });
  // The forty carry a HIC number. Full Core and the challenge sessions are book formats
  // too, from their own lists, and have their own test below.
  const book = Object.entries(x.HIC).filter(([, f]) => f.book && f.book.n);
  const nums = book.map(([, f]) => f.book.n).sort((p, q) => p - q);
  a.deepEqual(nums, Array.from({ length: 40 }, (_, i) => i + 1), "1 to 40, each once");
  a.equal(x.HIC.fobbit.book.n, 9, "#9 is the FOBBIT, which already exists");
  for (const [k, f] of book) {
    if (k === "fobbit") continue;
    const b = f.book;
    a.ok(f.name && f.sess && f.sys, k + " has a name, a one-line session and a system");
    a.ok(b.lines.length >= 1 && b.why.length > 60, k + " carries the prescription and the book's reasoning");
    a.ok(x.IV[k] && (x.IV[k].seq || x.IV[k].lead), k + " can be run on the timer");
    a.equal(x.hicBook(k), true);
    // Scored the book's way or not at all: a session without a measure logs by rounds.
    if (b.measure) a.deepEqual(x.metricFor("echo", k), b.measure, k + " keeps its own measure on any tool");
    else a.equal(f.noMetric, true, k + " has no number to compare");
  }
  a.equal(x.HIC.meateater2.book.n, 14);
  a.equal(x.HIC.meateater2.lower, true, "for time: lower is better");
  a.equal(x.HIC.gc1.book.measure[0], "reps", "Beat Your Face counts burpees");
  a.equal(x.HIC.gc9.book.measure[0], "amrap", "GC 9 counts rounds");
  a.equal(x.hicSrcLabel("apex"), "Tactical Barbell II, HIC #17, aerobic / anaerobic");

  // Every one is in the Guide in full, not just by name.
  const g = x.vGuide();
  a.match(g, /Conditioning: the book’s HIC sessions/);
  for (const [k, f] of book) if (k !== "fobbit") {
    a.ok(g.includes(`#${f.book.n} ${f.name.replace(/’/g, "’")}`) || g.includes(`#${f.book.n} ${f.name.replace(/'/g, "&#39;")}`), f.name + " is a Guide entry");
  }
  a.match(g, /Deceptively simple, highly effective/, "with the book's reasoning");
  a.match(g, /Basic:<\/b> × 5, with a lighter bell/, "and its versions");
  a.match(g, /Kinetic Conditioning/, "#39, which the old extract lost at a page break");
});

test("a book session runs on the timer as the book writes it: reps held, rests on the clock", () => {
  const x = app({ now: "2026-10-20" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();
  const d = "2026-10-20";
  const o = x.ivOpts(d, "meateater2");
  a.equal(o.rounds, 10, "the book's ten rounds");
  const segs = x.ivSegments("meateater2", { ...o, warm: false, cool: false });
  a.equal(segs.length, 29, "ten rounds of three, minus the last rest");
  a.deepEqual(segs.slice(0, 3).map((s) => [s.k, s.l, s.s, !!s.hold]), [["work", "10 swings", 20, true], ["work", "10 burpees", 40, true], ["easy", "Rest", 60, false]]);
  a.equal(segs[segs.length - 1].l, "10 burpees", "ends on work, not on a rest");
  a.ok(segs.every((s) => !s.hold || s.est), "held bouts carry an estimate, so they count in the length");
  const p = x.ivPartsLabel("meateater2", { ...o, warm: false, cool: false });
  a.equal(p.rounds, 10, "rounds are counted once each, not once per work segment");
  a.equal(p.total, 19, "ten minutes of estimated bouts and nine of rest");

  // The ladders change with the round.
  const c = x.ivSegments("connaught", { ...x.ivOpts(d, "connaught"), warm: false, cool: false });
  a.equal(c[0].l, "10 burpees"); a.equal(c[c.length - 2].l, "1 burpees"); a.equal(c[c.length - 1].l, "Sprint 100 m");
  // A part done once before or after the rounds.
  const g12 = x.ivSegments("gc12", { ...x.ivOpts(d, "gc12"), warm: false, cool: false });
  a.equal(g12[0].l, "Run 1.5 miles"); a.equal(g12[0].lead, true, "the run comes first and is not warm-up");
  const g5 = x.ivSegments("gc5", { ...x.ivOpts(d, "gc5"), warm: false, cool: false });
  a.equal(g5[g5.length - 1].l, "10 burpees"); a.equal(g5[g5.length - 1].post, true, "B follows A");
  // Pepper Potting is a base-first shape and stops short of being an E.
  const pp = x.ivOpts(d, "pepperpot");
  a.equal(pp.every, 300); a.equal(pp.mins, 30); a.equal(pp.isE, false, "thirty minutes is still a HIC");
  // The easy week halves the rounds, like every other format.
  a.equal(x.easeRounds(x.IV.meateater2, "meateater2", false, true), 5);
  // Speech names the bout and tells you to tap, rather than reading out an estimate.
  a.equal(x.ivSpeech(segs[0]), "Round 1 of 10. 10 swings. Tap done when finished.");
  a.equal(x.ivSpeech(segs[2]), "Easy. 1 minute.");
});

test("a session done for time ranks fastest as best, on any tool, everywhere a result shows", () => {
  const x = app({ now: "2026-11-30" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  a.equal(x.toSecs("8:20"), 500); a.equal(x.toSecs("1:02:03"), 3723); a.equal(x.toSecs("500"), 500); a.equal(x.toSecs(""), null);
  a.equal(x.resStr(500, "mm:ss"), "8:20"); a.equal(x.resLine(500, "mm:ss"), "8:20"); a.equal(x.resLine(151, "cal"), "151 cal");
  const hard = [];
  for (const w of x.weeks()) for (let i = 0; i < 7; i++) {
    const d = x.addDays(w.monday, i);
    if (d > "2026-11-30") continue;
    if (x.dayPlan(d).t === "hic" && x.dayPlan(d).fmt !== "liss") hard.push(d);
  }
  const [d1, d2, d3, d4] = hard.slice(-4);
  x.seed({
    [d1]: { date: d1, done: true, hic: { format: "meateater2", mod: "echo", time: "9:10", min: 18, rounds: 10 } },
    [d2]: { date: d2, done: true, hic: { format: "meateater2", mod: "run", time: "8:20", min: 17, rounds: 10 } },
    [d3]: { date: d3, done: true, hic: { format: "resets600", mod: "run", min: 24, rounds: 6 } },
    [d4]: { date: d4, done: true, hic: { format: "gc1", mod: "run", reps: 112, min: 12 } },
  });
  x.bump();
  const hs = x.hicSessions(true);
  const me = hs.filter((h) => h.f === "meateater2");
  a.deepEqual(me.map((h) => h.v), [550, 500], "a time logged as m:ss is kept in seconds");
  a.equal(me[0].u, "mm:ss");
  a.ok(hs.some((h) => h.f === "resets600" && h.v == null), "an unscored session still counts as a session");
  a.equal(hs.find((h) => h.f === "gc1").v, 112);

  // Last and best ignore the tool and read the clock the right way round.
  const h = x.lastHic("meateater2", "stair", "2026-12-01");
  a.equal(h.last.v, 500); a.equal(h.best.v, 500, "8:20 beats 9:10");
  const by = Object.fromEntries(x.prList().map((r) => [r.key, r]));
  a.ok(by["hic:book|meateater2"], "one record for the session, not one per tool");
  a.equal(by["hic:book|meateater2"].value, 500); a.equal(by["hic:book|meateater2"].prev, 550);
  a.equal(by["hic:book|meateater2"].fmt(500), "8:20");
  a.equal(by["hic:book|meateater2"].label, "Meat Eater II");
  a.equal(x.prsOn(d2).map((r) => r.key).includes("hic:book|meateater2"), true, "and the faster day is the day it was set");
  a.equal(by["hic:book|gc1"].value, 112);

  // The benchmark: picked across tools, best is the fastest, and the status says so.
  const b = x.benchmark();
  a.equal(b.fmt, "meateater2");
  const st = x.benchmarkState("2026-11-30");
  a.equal(st.xs.length, 2); a.equal(st.best, 500);
  a.match(x.vStatus(), /Benchmark · Meat Eater II/);
  a.match(x.vStatus(), /8:20/);
  a.match(x.vStatus(), /which is faster/);
  x.plan.benchmark = { mod: "echo", fmt: "meateater2" }; x.bump();
  a.equal(x.benchmarkState("2026-11-30").xs.length, 2, "a pinned book benchmark still finds the session on the other tool");

  // History groups it once and prints the time.
  const prog = x.vPrograms ? x.vPrograms() : x.vHistory();
  a.match(prog, /Meat Eater II/); a.match(prog, /8:20/);
  a.doesNotMatch(prog, /Echo bike · Meat Eater II/, "no tool in the title of a book session");

  // Six book sessions on different formats is no rut; six of the same is one on the format alone.
  const six = hard.slice(-6);
  const fmts = ["connaught", "apex", "gc2", "bagresets", "meateater2", "trinity"];
  six.forEach((d, i) => x.seed({ [d]: { date: d, done: true, hic: { format: fmts[i], mod: "echo", min: 20, rounds: 5 } } }));
  x.bump();
  a.equal(x.hicRut("2026-11-30", 6), null, "rotating the book's sessions is the opposite of a rut");
  six.forEach((d) => x.seed({ [d]: { date: d, done: true, hic: { format: "apex", mod: "echo", min: 20, rounds: 5 } } }));
  x.bump();
  const rut = x.hicRut("2026-11-30", 6);
  a.ok(rut && rut.f === "apex" && rut.mod === null, "the tool does not come into it");
});

test("the day card shows a book session as the book gives it, and offers the whole list", () => {
  const x = app({ now: "2026-10-20" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();
  const d = "2026-10-20"; x.sel = d;
  x.seed({ [d]: { date: d, hic: { format: "meateater2", mod: "echo" } } }); x.bump();
  const card = x.hicCard({ t: "hic", fmt: "meateater2" }, "");
  a.match(card, /<span class="lift-name">Meat Eater II<\/span>/, "titled by the session, not the tool");
  a.match(card, /<li>10 Russian kettlebell swings<\/li>/, "the prescription");
  a.match(card, /<b>Basic:<\/b> × 5/); a.match(card, /<b>Advanced:<\/b> A heavier bell/);
  a.match(card, /What the book says/, "the reasoning, folded");
  a.match(card, /HIC #14/, "and where it comes from");
  a.doesNotMatch(card, /data-act="mod"/, "no activity to pick: the session says what you do");
  a.match(card, /id="in-hic-time"[^>]*data-bind="hic.time"/, "a time field, typed as m:ss");
  a.match(card, /Rounds done/);
  // Grouped by what it trains, each tagged with its source (by request, 3.89).
  a.match(card, /<optgroup label="Aerobic \/ anaerobic"><option value="map">MAP · App<\/option>/);
  a.match(card, /<option value="meateater2" selected>#14 Meat Eater II · TB II<\/option>/);
  a.match(card, /Rounds<\/span>/, "the book's range of rounds is on offer");
  a.match(card, /First logged Meat Eater II session\. Results only compare against the same session/);

  // A session the book does not score asks for rounds and minutes, nothing else.
  x.seed({ [d]: { date: d, hic: { format: "resets600", mod: "run" } } }); x.bump();
  const c2 = x.hicCard({ t: "hic", fmt: "resets600" }, "");
  a.doesNotMatch(c2, /in-hic-time/); a.match(c2, /Rounds done/); a.match(c2, /Not scored by the book/);
  // The generic formats are untouched.
  x.seed({ [d]: { date: d, hic: { format: "map", mod: "echo" } } }); x.bump();
  const c3 = x.hicCard({ t: "hic", fmt: "map" }, "");
  a.match(c3, /data-act="mod"/); a.doesNotMatch(c3, /What the book says/);
  // Setup offers the scored ones as benchmarks, grouped, and not the unscored ones.
  const setup = x.vSetup();
  const opts = (setup.match(/data-pbind="benchmark\.fmt">([\s\S]*?)<\/select>/) || [])[1] || "";
  a.ok(opts.includes('value="meateater2"')); a.ok(!opts.includes('value="resets600"'));
  a.match(opts, /<optgroup label="General conditioning"><option value="gc1">#25 GC 1: Beat Your Face · TB II/);
});

// --- Tactical Barbell II's core, grip and challenge sessions (3.80) ---------------------
test("Full Core and the five challenge sessions are formats, in their own groups, as the book lists them", () => {
  const x = app({ now: "2026-10-20" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();
  const d = "2026-10-20"; x.sel = d;
  const ch = Object.entries(x.HIC).filter(([, f]) => f.book && f.book.cat === "challenge").sort((p, q) => p[1].book.no - q[1].book.no);
  a.deepEqual(ch.map(([k]) => k), ["dukuduku", "burpeesmd", "triska", "beasting", "snakeeater"], "five, in the book's order");
  a.equal(x.HIC.fullcore.book.cat, "core");
  for (const [k, f] of ch.concat([["fullcore", x.HIC.fullcore]])) {
    a.equal(f.book.n, undefined, k + " has no HIC number: the forty are the forty");
    a.ok(f.book.lines.length >= 3 && f.book.why.length > 60 && f.sess, k + " carries the prescription and the reasoning");
    a.ok(x.IV[k] && x.IV[k].seq, k + " runs on the timer");
    a.equal(x.hicBook(k), true);
  }
  a.equal(x.hicSrcLabel("beasting"), "Tactical Barbell II, challenge session 4");
  a.equal(x.hicSrcLabel("fullcore"), "Tactical Barbell II, core and grip, session 2");

  // The format list offers them under the forty, without a # they do not have.
  const opts = x.hicOptions("triska");
  a.match(opts, /<optgroup label="Core"><option value="fullcore">Full Core · TB II<\/option><\/optgroup>/);
  a.match(opts, /<optgroup label="Challenge sessions"><option value="dukuduku">Duku-Duku/);
  a.match(opts, /<option value="triska" selected>Triska-Deka-Phobia · TB II<\/option>/);

  // The book: optional, not routine, every couple of months. Never the benchmark.
  for (const [k, f] of ch) a.equal(f.noCompare, true, k);
  const setup = x.vSetup();
  const bench = (setup.match(/data-pbind="benchmark\.fmt">([\s\S]*?)<\/select>/) || [])[1] || "";
  a.ok(!bench.includes('value="triska"') && !bench.includes('value="burpeesmd"'), "not offered as one in Setup");

  // Scored the book's way: three for time, the burpees by count, Duku-Duku by rounds.
  a.deepEqual(x.metricFor("run", "triska"), ["time", "mm:ss"]);
  a.equal(x.HIC.triska.lower, true);
  a.deepEqual(x.metricFor("run", "burpeesmd"), ["reps", "burpees"]);
  a.equal(x.HIC.dukuduku.noMetric, true);
  a.equal(x.resStr(11260, "mm:ss"), "3:07:40", "a time past the hour reads as hours");
  a.equal(x.resStr(500, "mm:ss"), "8:20");

  // Beasting's clock is the one the book describes: the ten minutes run, the bell work waits.
  const o = x.ivOpts(d, "beasting");
  const segs = x.ivSegments("beasting", { ...o, warm: false, cool: false });
  a.deepEqual(segs.slice(0, 2).map((s) => [s.l, s.s, !!s.hold]), [["March", 600, false], ["100 swings, or 100 squats", 300, true]]);
  // Full Core ends on its own finisher, 60 s plank and 45 s shank, three times.
  const fc = x.ivSegments("fullcore", { ...x.ivOpts(d, "fullcore"), warm: false, cool: false });
  a.equal(fc[0].l, "100 Romanian deadlifts");
  a.deepEqual(fc.slice(-6).map((s) => [s.l, s.s]), [["Plank", 60], ["Shank", 45], ["Plank", 60], ["Shank", 45], ["Plank", 60], ["Shank", 45]]);

  // The day card prints one like any book session, and says where it is from.
  x.seed({ [d]: { date: d, hic: { format: "dukuduku", mod: "run" } } }); x.bump();
  const card = x.hicCard({ t: "hic", fmt: "dukuduku" }, "");
  a.match(card, /The kettlebell cannot touch the ground for the whole session/);
  a.match(card, /challenge session 1/);
  a.match(card, /<b>Advanced:<\/b> 10 rounds/);

  // And the Guide has all of it, with the book's warning.
  const g = x.vGuide();
  a.match(g, /Conditioning: core, grip and the challenge sessions/);
  for (const name of ["Full Core", "Duku-Duku", "Burpees for the Mentally Disturbed", "Triska-Deka-Phobia", "Beasting", "Plank &amp; Shank", "Quarterdeck Core", "Progressive Grip Circuit"])
    a.ok(g.includes(name), name + " is in the Guide");
  a.match(g, /not meant to be a part of your regular conditioning protocol/);
  a.match(g, /cleared by your physician/);
});

test("a finisher is added to any day, under the session, and is not a conditioning session", () => {
  const x = app({ now: "2026-10-20" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();
  const d = "2026-10-20"; x.sel = d;
  a.deepEqual(Object.keys(x.FINISHERS), ["plankshank", "quarterdeck", "grip"], "the three the book calls finishers");
  a.match(x.addonCard(d), /data-act="addon" data-kind="fin">Add a finisher/);

  const i = x.addonAdd(d, "fin");
  a.equal(x.addonLabel(x.addonsOf(d)[i]), "Plank & Shank");
  let card = x.addonCard(d);
  a.match(card, /<option value="plankshank" selected>Plank &amp; Shank \u00b7 1 to 3 rounds<\/option>/);
  a.match(card, /<li>Shank 1 to 5 minutes<\/li>/, "the prescription, as the book writes it");
  a.match(card, /<b>Basic:<\/b> Shorter holds to start/);
  a.match(card, /What the book says/);
  a.match(card, /data-act="fintimer" data-v="60">1:00/, "a hold can be timed");
  a.match(card, /data-bind="addons\.0\.plank"/); a.match(card, /data-bind="addons\.0\.shank"/);
  a.match(card, /core and grip, session 1/);
  x.setLog(d, "addons.0.rounds", 2); x.setLog(d, "addons.0.plank", 60);

  // It sits outside the program like everything else in that card: no minutes, no records.
  a.deepEqual(x.hicSessions(true).filter((h) => h.d === d), []);

  // Switching the finisher switches the card.
  x.setLog(d, "addons.0.id", "quarterdeck");
  card = x.addonCard(d);
  a.match(card, /<li>V-ups \u00d7 10<\/li>/); a.doesNotMatch(card, /fintimer/, "nothing in it is a hold");
  a.equal(x.addonLabel(x.addonsOf(d)[0]), "Quarterdeck Core");
});

test("the grip circuit carries the book's progression from one session to the next", () => {
  const x = app({ now: "2026-10-27" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();
  const first = "2026-10-20", next = "2026-10-27"; x.sel = next;
  x.seed({ [first]: { date: first, addons: [{ kind: "fin", id: "grip", rounds: 2, w: 35, unbroken: true }] } }); x.bump();
  x.addonAdd(next, "fin"); x.setLog(next, "addons.0.id", "grip");
  let card = x.addonCard(next);
  a.match(card, /Each dumbbell \(lb\)/); a.match(card, /All the way round without putting them down/);
  a.match(card, /data-v="90">1:30/, "the gym version's 90 second hold");
  a.match(card, /Last time, Tue 10\/20: 2 laps, 35 lb a dumbbell\./);
  a.match(card, /go up: <b>40 to 45 lb<\/b> a dumbbell/, "all the way round means 5 to 10 lb more");

  // Had to put them down: the book says stay and link the segments.
  x.logs[first].addons[0].unbroken = false; x.bump();
  card = x.addonCard(next);
  a.match(card, /stay at that weight and link more of the segments together/);
  a.doesNotMatch(card, /go up: <b>/);

  // Nothing before it: nothing to say. And it only ever looks back.
  a.equal(x.finLastLine(first, "grip"), "");
  a.equal(x.finLast(next, "plankshank"), null, "one finisher's history is not another's");
});

// --- the retest attempt plan (3.81) -------------------------------------------------------
test("the retest attempt plan predicts from the cycle just finished, and the target opens there", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const wk = x.weeks().find((w) => w.kind === "test"), c = wk.refCycle;
  const squatDays = [];
  for (const w of x.weeks()) {
    if (w.kind !== "cycle" || w.cycle !== c) continue;
    for (let i = 0; i < 7; i++) {
      const d = x.addDays(w.monday, i), dp = x.dayPlan(d);
      if (dp.t === "lift" && dp.lifts.includes("squat")) squatDays.push([d, +x.rx(w, "squat", d).s]);
    }
  }
  // A cycle where every set of squats was done and every one moved fast.
  for (const [d, s] of squatDays) x.seed({ [d]: { date: d, done: true, lifts: { squat: { sets: Array(s).fill(true), eff: Array(s).fill("fast") } } } });
  x.bump();
  const day = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i)).find((d) => x.dayPlan(d).t === "test" && x.dayPlan(d).lifts.includes("squat"));
  x.setToday(day);
  const cur = x.maxFor(c).squat.v, opts = x.reviewOptions("squat", cur);

  const ap = x.attemptPlan("squat", day, false);
  a.equal(ap.rec, "bigger", "the same verdict the end-of-cycle review would reach");
  a.equal(ap.pred, opts.bigger); a.equal(ap.cur, cur);
  a.equal(ap.first, opts.bigger, "a heavy single aims at the predicted max");
  a.equal(ap.singles[ap.singles.length - 1], opts.bigger, "and works up to it in singles");
  a.ok(ap.singles[0] < ap.singles[1] && ap.singles[1] < opts.bigger);
  a.equal(x.testTargetOn(day, "squat", false).tgt, opts.bigger, "session mode aims at the same weight");

  const card = x.testCard("squat", 1, false);
  a.match(card, /<b>Attempt plan\.<\/b> Cycle \d+: /);
  a.match(card, /heavy sets fast/, "with the evidence, in the review's words");
  a.ok(card.includes(`Predicted max <b>${opts.bigger} lb</b> (you trained on ${cur})`));
  a.match(card, /\(from the attempt plan\)/, "the warm-up ramp is built from it");
  a.match(card, /The prediction is the app’s/, "and it does not pass the guess off as the book's");

  // One grinder on a heavy week: the plan is the max you trained on, and says so.
  const heavy = squatDays.find(([d]) => x.tier(+x.wkRx(x.weekOf(d)).p) === "heavy");
  x.logs[heavy[0]].lifts.squat.eff[0] = "ground"; x.bump();
  const held = x.attemptPlan("squat", day, false);
  a.equal(held.rec, "hold"); a.equal(held.pred, cur);
  a.match(x.testCard("squat", 1, false), /the one you trained on/);
  a.match(x.testCard("squat", 1, false), /\(from your current max\)/);

  // A typed target still wins over any plan.
  x.setLog(day, "test.squat.target", 200);
  a.equal(x.testTargetOn(day, "squat", false).tgt, 200);
});

test("with no finished cycle behind a lift the plan is the current max, as before", () => {
  const x = app({ now: "2026-10-19" });
  x.plan.startMonday = "2026-10-19"; x.plan.bridge = true; x.bump();
  const day = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays("2026-10-19", i)).find((d) => x.dayPlan(d).t === "rm5" && x.dayPlan(d).lifts.includes("squat"));
  x.setToday(day);
  const cur = x.currentMax("squat") ?? x.plan.prevMaxes.squat;
  const ap = x.attemptPlan("squat", day, true);
  if (cur == null) { a.equal(ap, null, "no max at all: no plan, and the card asks for a target"); return }
  a.equal(ap.rec, null); a.equal(ap.pred, cur);
  a.equal(ap.first, x.floorTo(cur * 0.87, x.plan.round.squat), "a set of five opens at 87%, as it always has");
  a.match(x.testCard("squat", 5, true), /Nothing to predict from yet/);
});

test("the plan reads a test set the way Tactical Barbell I does", () => {
  const x = app({ now: "2026-10-19" });
  const d = "2026-10-19";
  a.equal(x.attemptNext("squat", d, {}, true), "", "nothing lifted, nothing to say");
  // Ten at 225 estimates 300; a weight for about four off that is 270.
  const ten = x.attemptNext("squat", d, { w: 225, r: 10 }, true);
  a.match(ten, /far more weight/); a.match(ten, /Rest five minutes and repeat at about <b>270 lb<\/b>/);
  a.match(x.attemptNext("squat", d, { w: 225, r: 7 }, true), /More than five reps.*otherwise this number will do/);
  a.match(x.attemptNext("squat", d, { w: 225, r: 4 }, true), /Five or fewer: that is the number/);
  a.equal(x.attemptNext("squat", d, { w: 315, r: 1 }, false), "", "a heavy single is its own answer");
});

// --- heavier sets on a test day (3.109) -----------------------------------------------------
// Asked 2026-11-18: "add extra sets at a heavier weight during test weeks if they feel they
// can safely go up in weight when testing a 1RM". Optional, offered once the test set is in,
// and the best of them is the result; a miss never lowers it.
function testDay(x, t) {
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const wk = x.weeks().find((w) => w.kind === "test");
  const day = [0, 1, 2, 3, 4, 5, 6].map((i) => x.addDays(wk.monday, i)).find((d) => x.dayPlan(d).t === t && x.dayPlan(d).lifts.includes("squat"));
  x.setToday(day);
  return { wk, day };
}

test("a heavier set after a test single is offered once the single is in, and the best one counts", () => {
  const x = app({ now: "2026-10-19" });
  const { wk, day } = testDay(x, "test");
  a.doesNotMatch(x.testCard("squat", 1, false), /Heavier set/, "nothing to go up from yet");

  x.setLog(day, "test.squat.w", 300); x.setLog(day, "test.squat.r", 1); x.bump();
  a.match(x.testCard("squat", 1, false), /data-act="testmore" data-k="squat">\+ Heavier set at 305 lb/);
  a.match(x.testCard("squat", 1, false), /Only if the last one moved fast/);

  x.setLog(day, "test.squat.more", [{ target: 305, w: 310, r: 1 }]); x.bump();
  a.equal(x.testBest("squat", x.lg(day).test.squat, 1, day).w, 310);
  a.equal(x.weekResults(wk, "test").squat, 310, "Feed results forward takes the heavier set");
  a.match(x.testCard("squat", 1, false), /Best est\. 1RM/);
  a.match(x.testCard("squat", 1, false), /Heavier set at 315 lb/, "the next one goes up from the last weight lifted");

  // A miss, logged as 0 reps, says nothing about the max.
  x.setLog(day, "test.squat.more", [{ w: 310, r: 1 }, { w: 320, r: 0 }]); x.bump();
  a.equal(x.weekResults(wk, "test").squat, 310);
  a.match(x.testCard("squat", 1, false), /Missed/);
  a.match(x.liftsCsv(), /test heavier 2/, "every attempt is in the export");
});

// Reported 2026-11-21: "The extra sets on a test day are not being taken into account on the
// status screen when showing 1RM for the next cycle." Status reads the cycle's saved max, which
// Feed results forward had copied before the heavier sets were in.
test("a heavier set logged after Feed results forward moves the next cycle's max with it", () => {
  const x = app({ now: "2026-10-19" });
  const { wk, day } = testDay(x, "test");
  const nc = wk.nextCycle;
  x.setLog(day, "test.squat.w", 300); x.setLog(day, "test.squat.r", 1); x.bump();
  x.plan.cycleMaxes[nc] = Object.assign({}, x.plan.cycleMaxes[nc] || {}, x.weekResults(wk, "test")); x.bump();
  a.equal(x.maxFor(nc).squat.v, 300);

  x.setLog(day, "test.squat.more", [{ target: 305 }]); x.setLog(day, "test.squat.more.0.w", 310); x.bump();
  a.equal(x.maxFor(nc).squat.v, 310, "the max follows the best set");
  x.setLog(day, "test.squat.more.1.w", 320); x.setLog(day, "test.squat.more.1.r", 0); x.bump();
  a.equal(x.maxFor(nc).squat.v, 310, "a miss leaves it where it was");

  // A max typed in for the cycle is the lifter's call, not the test's.
  x.plan.cycleMaxes[nc].squat = 295; x.bump();
  x.setLog(day, "test.squat.more.0.w", 315); x.bump();
  a.equal(x.maxFor(nc).squat.v, 295);
});

test("session mode puts a heavier set straight after the lift's test, behind a five-minute rest", () => {
  const x = app({ now: "2026-10-19" });
  const { day } = testDay(x, "test");
  x.ls = { date: day, i: 0, warm: false };
  const steps = () => x.lsSteps(day);
  x.ls.i = steps().findIndex((s) => s.type === "test" && s.k === "squat");
  x.lsAct("tsave", { dataset: {} });
  const saved = x.ls.i;
  a.equal(steps()[saved].type, "test", "the card stays up once saved, so the offer can be seen");
  a.match(x.lsTestCard(steps()[saved]), /data-ls="tmore"/);

  x.lsAct("tmore", { dataset: {} });
  const st = steps()[x.ls.i];
  a.equal(st.type, "more"); a.equal(st.k, "squat"); a.equal(st.j, 0);
  a.equal(st.w, +x.lg(day).test.squat.w + x.plan.round.squat, "aimed one increment up");
  a.ok(x.rest && x.rest.end - Date.now() >= 5 * 60 * 1000 - 2000, "the book's five minutes");
  a.equal(steps()[x.ls.i - 1].type, "test", "right after the test it follows");

  x.lsAct("tsave", { dataset: {} });
  a.equal(x.lg(day).test.squat.more[0].w, st.w, "saving takes the target, as the test set does");
  a.equal(x.lsStepDone(st), true);
  a.match(x.lsTestCard(steps()[x.ls.i]), /data-ls="tmore"/, "and it can go again");
});

// --- the OMS rotation (3.82) ---------------------------------------------------------------
test("OMS is off unless it is switched on, and off changes nothing", () => {
  const x = app({ now: "2026-11-12" });
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.bump();
  a.equal(x.plan.oms.on, false, "the default");
  a.equal(x.omsCard(), "", "nothing on Today");
  const setup = x.programsCard();
  a.match(setup, /<h3>OMS rotation<\/h3>/);
  a.match(setup, /data-act="omsset" data-v="0" aria-pressed="true">Off/);
  a.doesNotMatch(setup, /p-oms-t0/, "no rotation to configure while it is off");
  a.ok(x.PREF_KEYS ? x.PREF_KEYS.includes("oms") : true);
});

test("switched on, the current program takes its place in the rotation by its template", () => {
  const x = app({ now: "2026-11-12" });           // a Thursday
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.plan.stempl = "operator"; x.bump();
  x.omsSet(true);
  const o = x.omsState();
  a.equal(o.on, true); a.equal(o.i, 0, "an Operator program is block 1");
  a.equal(o.end, "2026-11-15", "six weeks from 5 October ends that Sunday");
  a.deepEqual(x.omsBlocks().map((b) => [b.role.key, b.t, b.w, b.on]),
    [["O", "operator", 6, true], ["M", "mass", 6, true], ["S", "specalpha", 3, true]], "the book's three boxes, in its order");
  a.equal(x.omsNext().t, "mass");

  const setup = x.programsCard();
  a.match(setup, /Now: <b>Operator<\/b>, block 1 of the rotation\. Next: <b>Mass<\/b>, 6 weeks/);
  a.match(setup, /data-pbind="oms\.blocks\.1\.t"/); a.match(setup, /data-pbind="oms\.blocks\.2\.on"/);
  a.match(setup, /<option value="zulu">Zulu<\/option>/, "Zulu can stand in for Operator");
  a.doesNotMatch(setup, /p-oms-t0"[^>]*>[^]*?value="strong5"/, "and nothing else can");

  // The stored rotation is read defensively: a template the role does not allow, or a
  // length outside three to six weeks, falls back rather than being run.
  x.plan.oms.blocks[0] = { t: "strong5", w: 12 }; x.bump();
  a.deepEqual([x.omsBlocks()[0].t, x.omsBlocks()[0].w], ["operator", 6]);

  // A program that is not one of the blocks stands outside the rotation until it ends.
  x.plan.oms.blocks[0] = { t: "operator", w: 6 }; x.plan.stempl = "warhorse"; x.bump();
  x.omsSet(true);
  a.equal(x.omsState().i, -1);
  a.equal(x.omsNext().t, "operator", "and the rotation begins at its first block");
  a.match(x.programsCard(), /is not one of the rotation’s blocks/);
});

test("in a block's last week Today offers the next block, and one confirmed tap starts it", () => {
  const x = app({ now: "2026-11-05" });           // the week before the last
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.plan.stempl = "operator"; x.plan.programName = "Autumn"; x.bump();
  x.omsSet(true);
  x.sel = "2026-11-05";
  a.equal(x.omsCard(), "", "not yet: the block has more than a week to run");

  x.setToday("2026-11-12");
  const card = x.omsCard();
  a.match(card, /<h3>Operator block ends Sun 11\/15<\/h3>/);
  a.match(card, /Next in the rotation: <b>Mass<\/b>, 6 weeks, from Mon 11\/16/);
  a.match(card, /data-act="omsstart">Start Mass block/); a.match(card, /data-act="omslater">Not yet/);
  a.match(card, /Autumn is archived with everything in it, your maxes carry over/);

  const before = x.clone(x.plan.maxes), was = x.plan.startMonday;
  a.equal(x.omsStart(), true);
  const old = Object.values(x.programs).find((p) => p.startMonday === was);
  a.ok(old, "the Operator block is archived as a program");
  a.equal(old.name, "Autumn"); a.equal(old.end, "2026-11-15"); a.equal(old.plan.stempl, "operator");
  a.equal(x.plan.startMonday, "2026-11-16"); a.equal(x.plan.stempl, "mass"); a.equal(x.plan.programName, "Mass block");
  a.equal(x.plan.bridge, false, "no bridge week between blocks: the maxes carry");
  for (const k of ["squat", "bench", "dead"]) a.equal(x.plan.maxes[k], before[k], k + " carried");
  const o = x.omsState();
  a.equal(o.on, true); a.equal(o.i, 1); a.equal(o.end, "2026-12-27", "six weeks of Mass");
  a.equal(x.omsNext().t, "specalpha");
  a.equal(x.omsCard(), "", "and the offer is gone until this block's last week");
  a.ok("plan/main" in x.outbox && Object.keys(x.outbox).some((p) => p.startsWith("programs/")), "both are saved");
});

test("Not yet puts the offer off a week; without Specificity the rotation is Operator and Mass", () => {
  const x = app({ now: "2026-11-12" });
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.plan.stempl = "operator"; x.bump();
  x.omsSet(true); x.sel = "2026-11-12";
  a.notEqual(x.omsCard(), "");
  x.mutatePlan((p) => { p.oms.snooze = x.mondayOf("2026-11-12") });
  a.equal(x.omsCard(), "", "quiet for the rest of this week");
  x.setToday("2026-11-17");
  a.match(x.omsCard(), /Operator block ended Sun 11\/15/, "and back the week after, saying it is overdue");
  a.match(x.omsCard(), /from Mon 11\/23/);

  // The book's variation: rotate Operator and Mass, add Specificity as needed.
  x.plan.oms.blocks[2].on = false; x.plan.oms.i = 1; x.bump();
  a.equal(x.omsNext().t, "operator", "after Mass comes Operator again");
  x.plan.oms.blocks[2].on = true; x.bump();
  a.equal(x.omsNext().t, "specalpha");
  x.plan.oms.i = 2; x.bump();
  a.equal(x.omsNext().t, "operator", "and the three repeat");
});

test("a program started by hand while OMS is on is placed by its template, not by the old block", () => {
  const x = app({ now: "2026-11-12" });
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.plan.stempl = "operator"; x.bump();
  x.omsSet(true);
  a.equal(x.beginProgram({ name: "By hand", start: "2026-11-16", mode: "carry" }), null);
  a.equal(x.plan.oms.on, true, "the rotation travels with the settings");
  a.equal(x.omsState().i, 0); a.equal(x.omsState().end, "2026-12-27", "its six weeks run from its own start");
  a.match(x.beginProgram({ name: "Too early", start: "2026-11-16", mode: "carry" }), /has to start after/, "and the usual refusals still apply");
});

test("the Guide explains OMS, so the coach can", () => {
  const x = app({ now: "2026-11-12" });
  const g = x.vGuide();
  a.match(g, /<h3>The OMS rotation<\/h3>/);
  a.match(g, /Setup → Programs → OMS rotation/);
  a.match(g, /Each block is its own program/);
});

// --- one-tap apply for the coach (3.83) -----------------------------------------------------
test("an action is offered only if it means something against the plan as it stands", () => {
  const x = app({ now: "2026-10-22" });
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.bump();
  const wk = x.weekOf("2026-10-22"), c = wk.cycle;

  // A deload from next Monday, done the way Plan does it.
  const dl = x.coachAct({ type: "add_week", kind: "deload" });
  a.equal(dl.text, "adds a deload week starting Mon 10/26");
  dl.run();
  a.equal(x.plan.inserts["2026-10-26"], "deload");
  a.equal(x.weeks().find((w) => w.monday === "2026-10-26").kind, "deload", "the calendar really moved");
  a.match(x.undoItem.label, /^Deload week added/, "through the usual Undo");
  a.equal(x.coachAct({ type: "add_week", kind: "deload" }), null, "and it is not offered twice");
  a.equal(x.coachAct({ type: "add_week", kind: "test" }), null, "nor a retest on top of it");
  x.undoItem.restore();
  a.equal(x.plan.inserts["2026-10-26"], undefined, "Undo puts the plan back");

  // Next cycle's max, held or lowered 5%: the review's own numbers, the review's own write.
  const cur = x.maxFor(c).squat.v;
  const red = x.coachAct({ type: "next_max", lift: "squat", choice: "reduce" });
  a.ok(red.text.includes(`sets Cycle ${c + 1}’s `) && red.text.includes(`max to ${x.reviewOptions("squat", cur).reduce} lb`));
  red.run();
  a.equal(x.plan.cycleMaxes[c + 1].squat, x.reviewOptions("squat", cur).reduce);
  a.equal(x.maxFor(c).squat.v, cur, "this cycle's max is untouched");
  a.equal(x.coachAct({ type: "next_max", lift: "squat", choice: "reduce" }), null, "already so");
  a.equal(x.coachAct({ type: "next_max", lift: "squat", choice: "bigger" }), null, "there is no raising a max from here");
  a.equal(x.coachAct({ type: "next_max", lift: "nonsense", choice: "hold" }), null);

  // An accessory job, on the training day with the fewest that does not have it.
  const acc = x.coachAct({ type: "add_accessory", slot: "hpull" });
  if (acc) {
    const before = JSON.stringify(x.plan.accSlots || {});
    acc.run();
    a.notEqual(JSON.stringify(x.plan.accSlots), before);
    a.ok(Object.values(x.plan.accSlots).some((l) => l.includes("hpull")));
    a.match(acc.text, /^adds Horizontal pull to the accessories on /);
  }
  a.equal(x.coachAct({ type: "add_accessory", slot: "wings" }), null);

  // The next conditioning session, by the name the Guide uses.
  const hic = x.coachAct({ type: "set_conditioning", format: "apex hills" });
  a.match(hic.text, /conditioning to Apex Hills$/);
  hic.run();
  const day = Object.keys(x.logs).find((d) => (x.logs[d].hic || {}).format === "apex");
  a.ok(day >= "2026-10-22" && x.dayPlan(day).t === "hic", "a conditioning day from today on");
  a.equal(x.coachAct({ type: "set_conditioning", format: "Apex Hills" }), null, "already that");
  a.equal(x.coachAct({ type: "set_conditioning", format: "Made Up Session" }), null, "a format the app does not have is not guessed at");

  // Nothing at all in an archived program, or for a shape the list does not have.
  a.equal(x.coachAct({ type: "delete_everything" }), null);
  a.equal(x.coachAct(null), null);
  x.viewing = { end: "2026-10-01" };
  a.equal(x.coachAct({ type: "next_max", lift: "bench", choice: "hold" }), null);
});

test("a suggestion with an action shows what it will change and an Apply button; the rest are text", () => {
  const x = app({ now: "2026-10-22" });
  x.plan.startMonday = "2026-10-05"; x.plan.bridge = false; x.bump();
  x.coach.loaded = true; x.coach.turns = [{ id: "t1", asked_at: Date.now(), question: "am I overdoing it", answer: "Back off.", cites: [] }];
  x.coach.last = { id: "t1", suggestions: [
    { title: "Take a deload", detail: "You are grinding.", action: { type: "add_week", kind: "deload" } },
    { title: "Sleep more", detail: "Seven hours is not eight." },
    { title: "Bogus", detail: "x", action: { type: "set_conditioning", format: "Made Up Session" } },
  ] };
  let v = x.vCoach();
  a.match(v, /Will change: adds a deload week starting Mon 10\/26\./, "in the app's words, from the plan");
  a.equal((v.match(/data-act="coachapply"/g) || []).length, 1, "one button: the other two are advice");
  a.match(v, /Nothing is applied until you tap Apply/);

  a.equal(x.coachApply("last", 0), true);
  a.equal(x.plan.inserts["2026-10-26"], "deload");
  v = x.vCoach();
  a.match(v, /<b>Applied\.<\/b> Adds a deload week starting Mon 10\/26\./);
  a.doesNotMatch(v, /data-act="coachapply"/, "and it cannot be applied twice");
  a.equal(x.coachApply("last", 0), false);
  a.equal(x.coachApply("last", 1), false, "a suggestion without an action does nothing");

  // The Monday debrief's suggestions work the same way.
  x.coach.debrief = { week: "2026-10-12", answer: "Solid.", seen: false, cites: [], suggestions: [{ title: "Hold the bench", detail: "It ground.", action: { type: "next_max", lift: "bench", choice: "hold" } }] };
  a.match(x.debriefHtml(x.coach.debrief, true), /data-act="coachapply" data-src="debrief" data-i="0"/);
});

test("earlier conversations load when asked for, grouped by day", async () => {
  const x = app({ now: "2026-10-22" });
  x.coach.loaded = true; x.coach.turns = [];
  a.match(x.vCoach(), /data-act="coachlog">Earlier conversations/);
  const at = (d) => new Date(d + "T12:00:00").getTime();
  global.fetch = async (url) => ({ ok: true, status: 200, type: "basic", json: async () => (String(url) === "/api/coach/log"
    ? { turns: [{ id: "b", asked_at: at("2026-10-20"), question: "should I deload", answer: "**Yes.**", cites: [{ doc: "tb1", ref: "p40" }] },
                { id: "a", asked_at: at("2026-10-13"), question: "how much protein", answer: "A gram a pound.", cites: [] }] } : {}) });
  x.coachLogLoad();
  a.match(x.vCoach(), /Loading/);
  await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
  const v = x.vCoach();
  a.ok(v.indexOf("should I deload") < v.indexOf("how much protein"), "newest first");
  a.match(v, /Tue, Oct 20/); a.match(v, /Tue, Oct 13/);
  a.match(v, /<b>Yes\.<\/b>/, "answers render as they did when given");
  a.match(v, /Read from: TB1 p40/);
});

test("only alerts the server will accept are sent, and a long session's later ones follow", async () => {
  const x = app({ now: "2026-11-02" });
  const h = alertsOnFor();
  try {
    x.plan.startMonday = "2026-10-19"; x.plan.bridge = false; x.bump();
    // Beasting at twelve rounds runs three hours: half its changes are past the two-hour
    // mark, and the server refuses a list whole if any one of them is.
    const segs = x.ivSegments("beasting", { rounds: 12, warm: false, cool: false });
    a.ok(x.ivTotal(segs) > 2 * 3600);
    x.iv = { date: "2026-11-02", fmt: "beasting", mod: "run", segs, start: Date.now(), paused: null, pausedMs: 0, rounds: 12, done: false };
    const all = x.ivAlerts();
    x.alarmSync();
    const sent = h.posts.filter((p) => p.body && p.body.kind === "iv").pop();
    a.ok(sent, "the session's alerts went out");
    a.ok(sent.body.alerts.length > 0 && sent.body.alerts.length < all.length, "but not the ones past the window");
    a.ok(sent.body.alerts.every((q) => q.at <= Date.now() + 2 * 3600 * 1000), "every one inside what the server takes");
    await answered();

    // Later in the session more of it is in range, and that is sent without being asked.
    const n = h.posts.length, realNow = Date.now;
    Date.now = () => realNow() + 60 * 60 * 1000;
    try { x.alarmSync() } finally { Date.now = realNow }
    a.equal(h.posts.length, n + 1, "the list changed, so it goes again");
    a.ok(h.posts[n].body.alerts.some((q) => q.at > sent.body.alerts[sent.body.alerts.length - 1].at), "carrying the ones that have come into range");

    // And a long freeform session is no longer cut off at its eightieth change.
    a.equal(x.ALARM_MAX, 240, "as many as the server holds in a slot");
  } finally { x.iv = null; h.restore() }
});

// --- Black's conditioning, recommended from the book (3.86) ----------------------------
/* The user's decision, 12 November 2026: "follow the book as much as possible but make
   changes where they make the most sense". The book's Black names no MAP, Anaerobic or
   Threshold days (TB II p58–59): it asks for two HICs a week and an E every other week,
   and its advice on choosing them (p112, p187, p189) is what recommends each day. The
   app's three shapes stay as sessions and as the starting cluster. When a HIC is
   suggested, MTI's sessions meeting the same need are shown beside the books'. */
function blackApp(now) {
  const x = app({ now });
  x.plan.startMonday = "2026-11-16"; x.plan.bridge = false; x.plan.hicRecFrom = ""; x.bump();
  return x;
}
const fmtsOf = (x, mon) => [1, 3, 5].map((d) => x.dayPlan(x.addDays(mon, d)).fmt);

test("Black schedules HIC, HIC, then HIC or E, and says why with the book's pages", () => {
  const x = blackApp("2026-11-16");
  a.deepEqual(fmtsOf(x, "2026-11-16"), ["map", "anaerobic", "liss"], "the starting cluster in turn, and an E due in week one");
  const sat = x.dayPlan("2026-11-21");
  a.equal(sat.short, "E");
  a.ok(sat.rec.why.some(([t, c]) => /every other week/.test(t) && c === "TB II p59"), "the E is due by Black's own minimum");
  // Week two had an E the week before, so its last slot is a HIC, and the rotation
  // carries on from where week one left it.
  const w2 = fmtsOf(x, "2026-11-23");
  a.equal(x.hicTbCat(w2[2]), "AA", "no E two weeks running");
  a.equal(w2[0], "threshold", "the session not done yet comes round first");
  a.ok(x.dayPlan("2026-11-17").rec.why.every(([, c]) => /^TB II p\d+$/.test(c)), "every reason cites a page");
});

test("a cluster with no general conditioning is offered one, the books' and MTI's", () => {
  const x = blackApp("2026-11-17");
  x.sel = "2026-11-17";
  const h = x.vToday();
  a.match(h, /Recommended/);
  a.match(h, /no general conditioning/, "the mix the book asks for (p112)");
  const add = [...h.matchAll(/data-act="hicadd" data-f="([a-z0-9]+)"/g)].map((m) => m[1]);
  a.ok(add.some((k) => x.HIC[k].book && x.HIC[k].book.n), "a TB II session");
  a.ok(add.some((k) => x.hicMti(k)), "and an MTI one");
  a.ok(add.every((k) => x.hicTbCat(k) === "GC"), "all general conditioning");
  // Alternatives for an aerobic/anaerobic day include MTI's aerobic/anaerobic sessions.
  a.match(h, /Also aerobic \/ anaerobic, from MTI/);
});

test("the mix rule recommends general conditioning after a run of aerobic work", () => {
  const x = blackApp("2026-12-01");
  x.plan.hicCluster = [{ f: "map", since: "" }, { f: "anaerobic", since: "" }, { f: "mhinge", since: "" }]; x.bump();
  // Three weeks of nothing but MAP and Anaerobic, done.
  for (const mon of ["2026-11-16", "2026-11-23"]) for (const d of [1, 3]) {
    const day = x.addDays(mon, d);
    x.seed({ [day]: { date: day, done: true, hic: { format: d === 1 ? "map" : "anaerobic", mod: "echo", cal: 100 } } });
  }
  x.bump();
  const tue = x.dayPlan("2026-12-01");
  a.equal(tue.fmt, "mhinge", "MTI's Hinge and Step Up, filed as general conditioning");
  a.ok(tue.rec.why.some(([, c]) => c === "TB II p112"));
  a.equal(x.hicTbCat("mhinge"), "GC");
});

test("a finished week keeps what it was recommended when the cluster changes", () => {
  const x = blackApp("2026-11-18");
  const tue = "2026-11-17";
  a.equal(x.dayPlan(tue).fmt, "map");
  x.setLog(tue, "hic.cal", 120);
  a.equal(x.logs[tue].hic.format, "map", "logging the day stamps the session it was");
  x.plan.hicCluster = [{ f: "apex", since: "2026-11-18" }, { f: "gc1", since: "2026-11-18" }]; x.bump();
  a.equal(x.effFmt(tue), "map", "so a new cluster does not rewrite it");
  // A week that has passed is frozen with its recommendations.
  const y = blackApp("2026-12-02");
  y.freezePast();
  a.deepEqual(y.plan.frozen["2026-11-16"].recs, ["map", "anaerobic", "liss"]);
  y.plan.hicCluster = [{ f: "apex", since: "" }]; y.bump();
  a.deepEqual(fmtsOf(y, "2026-11-16"), ["map", "anaerobic", "liss"], "history stays what it was");
});

test("weeks before the change keep the old rotation; a new plan starts on the book", () => {
  const x = blackApp("2026-11-18");
  x.plan.hicRecFrom = "2026-11-23"; x.bump();
  a.deepEqual(fmtsOf(x, "2026-11-16"), ["map", "anaerobic", "threshold"], "the week under way is not rewritten");
  a.equal(x.dayPlan("2026-11-21").rec, undefined, "and makes no recommendation");
  a.equal(x.dayPlan("2026-11-24").rec.f, x.dayPlan("2026-11-24").fmt, "next week is recommended");
  // The migration: a plan with history waits for next Monday, a new one does not.
  const y = app({ now: "2026-11-12" });
  y.seed({ "2026-11-10": { date: "2026-11-10", done: true } });
  y.plan.schema = 7; y.migrate(false);
  a.equal(y.plan.hicRecFrom, "2026-11-16");
  const z = app({ now: "2026-11-12" });
  for (const k of Object.keys(z.logs)) delete z.logs[k];
  z.plan.schema = 7; z.migrate(false);
  a.equal(z.plan.hicRecFrom, "");
});

test("logging the Advanced version offers a swap, as the book says", () => {
  const x = blackApp("2026-11-24");
  x.plan.hicCluster = [{ f: "resets600", since: "2026-11-01" }, { f: "mhinge", since: "2026-11-01" }]; x.bump();
  x.seed({ "2026-11-17": { date: "2026-11-17", done: true, hic: { format: "resets600", ver: "advanced", rounds: 6 } } }); x.bump();
  a.equal(x.hicGrad("resets600"), true);
  x.sel = "2026-11-24";
  x.plan.hicCluster = [{ f: "resets600", since: "2026-11-01" }]; x.bump();
  const h = x.vToday();
  a.match(h, /Ready to swap/);
  a.match(h, /data-act="hicswap" data-from="resets600"/);
  a.match(h, /data-act="hicver"/, "the version is logged on the card");
});

test("MTI's sessions are formats: filed by the book's rule, timed, sourced", () => {
  const x = app({ now: "2026-10-20" });
  const ks = Object.keys(x.HIC).filter(x.hicMti);
  a.ok(ks.length >= 19);
  for (const k of ks) {
    const b = x.HIC[k].book;
    a.ok(b.lines.length && b.why.length > 40 && b.a, k + " carries the prescription and its article");
    a.ok(["AA", "GC", "PD", "E"].includes(x.hicTbCat(k)), k + " is filed in a TB category");
    a.ok(x.IV[k] && x.IV[k].seq, k + " runs on the timer");
    a.match(x.hicSrcLabel(k), /^Mountain Tactical Institute, “.+”, filed as .+ \(TB II p189\)$/);
    if (b.measure) a.deepEqual(x.metricFor("echo", k), b.measure);
    else a.equal(x.HIC[k].noMetric, true);
  }
  a.match(x.hicOptions("m300"), /<option value="m300" selected>300 m Shuttle · MTI<\/option>/);
  a.equal(x.hicTbCat("liss"), "E");
  a.equal(x.hicTbCat("gc1"), "GC");
  a.equal(x.hicTbCat("map"), "AA", "the app's shapes are aerobic/anaerobic work");
});

test("Start this week brings the recommendations forward without rewriting logged days", () => {
  // By request (3.87): the user wanted the picker in the week already under way.
  const x = app({ now: "2026-11-19" });
  x.plan.startMonday = "2026-11-09"; x.plan.bridge = false; x.plan.hicRecFrom = "2026-11-23"; x.bump();
  x.seed({ "2026-11-17": { date: "2026-11-17", done: true, hic: { mod: "echo", cal: 110 } } }); x.bump();
  const tue = x.dayPlan("2026-11-17").fmt;
  x.sel = "2026-11-19";
  a.match(x.vToday(), /data-act="hicnow"/, "offered on today's card");
  a.match(x.vSetup(), /data-act="hicnow"/, "and in Setup");
  x.hicStartNow();
  a.equal(x.plan.hicRecFrom, "2026-11-16");
  a.equal(x.effFmt("2026-11-17"), tue, "Tuesday stays what was done");
  a.ok(x.dayPlan("2026-11-19").rec, "Thursday is recommended");
  a.doesNotMatch(x.vToday(), /data-act="hicnow"/, "and the offer goes away");
});

test("the coach is sent the week ahead with Black's recommendations and their reasons", () => {
  const x = app({ now: "2026-11-17" });
  x.plan.startMonday = "2026-11-16"; x.plan.bridge = false; x.plan.hicRecFrom = ""; x.bump();
  x.realToday = () => "2026-11-17";
  const ah = x.coachAhead();
  a.ok(ah, "built");
  const tue = ah.days.find((d) => d.d === "2026-11-17");
  a.equal(tue.cond.recommended, x.HIC[x.dayPlan("2026-11-17").rec.f].name);
  a.ok(tue.cond.why.every((w) => /\(TB II p\d+\)$/.test(w)), "every reason with its page");
  a.deepEqual(ah.cluster, ["MAP", "Anaerobic", "Threshold"]);
  a.equal(ah.eSession, "LISS");
  x.setLog("2026-11-17", "hic.format", "gc1");
  a.equal(x.coachAhead().days.find((d) => d.d === "2026-11-17").cond.picked, true, "a pick over the recommendation says so");
});

test("the format list is grouped by what a session trains, each tagged with its source", () => {
  // The user's call (3.89): "By what it trains but a designation for what's sourced from
  // TB and what's sourced from MTI". The books' and MTI's sessions of one kind together.
  const x = app({ now: "2026-11-17" });
  x.plan.startMonday = "2026-11-16"; x.plan.bridge = false; x.plan.hicRecFrom = ""; x.bump();
  const h = x.hicOptions("map");
  const groups = [...h.matchAll(/<optgroup label="([^"]+)">/g)].map((m) => m[1]);
  a.deepEqual(groups, ["Aerobic / anaerobic", "General conditioning", "Power development", "Endurance (E)", "Core", "Challenge sessions", "Your own"]);
  const inGroup = (g) => (h.split(`<optgroup label="${g}">`)[1] || "").split("</optgroup>")[0];
  const e = inGroup("Endurance (E)");
  for (const k of ["liss", "predator", "mz2", "m21"]) a.ok(e.includes(`value="${k}"`), k + " is endurance");
  a.match(inGroup("Aerobic / anaerobic"), /MAP · App[\s\S]*#1 Connaught[\s\S]*300 m Shuttle · MTI/, "the app's, then TB II by number, then MTI");
  a.match(inGroup("Power development"), /Anabolic Sprints · TB III/);
  for (const m of h.matchAll(/<option[^>]*>([^<]+)</g)) a.match(m[1], / · (TB II|TB III|MTI|App)$/, m[1] + " says where it is from");
  // On a recommended day the cluster leads, and the selection is marked once.
  x.sel = "2026-11-17";
  const card = x.vToday();
  const sel = (card.match(/id="hic-fmt"[^>]*>([\s\S]*?)<\/select>/) || [])[1] || "";
  a.match(sel, /^<optgroup label="Your cluster">/);
  a.equal((sel.match(/ selected>/g) || []).length, 1);
});

test("the coach's one conversation is marked where the day changes", () => {
  const x = app({ now: "2026-11-12" });
  x.coach.loaded = true;
  const at = (d) => new Date(d + "T12:00:00").getTime();
  x.coach.turns = [
    { id: "1", asked_at: at("2026-11-10"), question: "first", answer: "a", cites: [] },
    { id: "2", asked_at: at("2026-11-10"), question: "second", answer: "b", cites: [] },
    { id: "3", asked_at: at("2026-11-12"), question: "third", answer: "c", cites: [] },
  ];
  const h = x.vCoach();
  a.equal((h.match(/<div class="divider">/g) || []).length, 2, "one for each day, not each turn");
  a.match(h, /<div class="divider">Today<\/div>[\s\S]*third/);
});

// Reported: the review arrived on Friday with the last lift moved to Saturday. It waits
// for that session -- logged done, or its day gone by -- not for a weekday.
test("the cycle review waits for the last lift of the cycle, wherever it was moved", () => {
  const x = app({ now: "2026-10-16" });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.bump();
  const mon = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 1 && w.w === 6).monday;
  const day = (i) => x.addDays(mon, i);
  const lifts = [0, 1, 2, 3, 4, 5, 6].filter((i) => x.dayPlan(day(i)).t === "lift");
  const last = lifts[lifts.length - 1];
  a.equal(x.reviewCycleFor(day(last - 1)), null, "not before the last lift");
  a.equal(x.reviewCycleFor(day(last)), null, "nor on its day until it is logged done");
  x.seed({ [day(last)]: { date: day(last), done: true } });
  a.equal(x.reviewCycleFor(day(last)), 1, "and there once it is");

  x.seed({});
  a.equal(x.moveSession(mon, last, day(last + 1)), true);
  a.equal(x.reviewCycleFor(day(last)), null, "moved a day later, the old day no longer brings it");
  a.equal(x.reviewCycleFor(day(last + 1)), null, "nor the new one before it is done");
  x.seed({ [day(last + 1)]: { date: day(last + 1), done: true } });
  a.equal(x.reviewCycleFor(day(last + 1)), 1, "done on the day it was moved to");
  a.equal(x.reviewCycleFor(x.addDays(mon, 7)), 1, "and a session never logged stops holding it back once its day is past");
});

/* ---------- choosing a program and a cluster (3.93) ----------
The user's decisions, 2026-11-15: follow the books as much as possible; where a beginner
has a real choice, offer both with a clear description of each (TB I's beginner path and
StrongLifts); and offer to run the chooser again, for what comes next, for a change
mid-program (discouraged), and for lining up programs ahead. Step one is the engine and
the cluster suggestion; the chooser screens come after a prototype. */
const CITE = /^(TB (I|II|III) p\d+|Ageless Athlete p\d+(, p\d+)*|ours)$/;

test("every TB II session #1–36 and every MTI session but power says what kit it needs", () => {
  const x = app({ now: "2026-11-15" });
  for (const [k, h] of Object.entries(x.HIC)) {
    const b = h.book; if (!b) continue;
    // #9 is the FOBBIT, a shape with its own machinery that the recommender leaves out.
    const want = b.src === "mti" ? b.tb !== "power" : b.n && b.n <= 36 && k !== "fobbit";
    if (want) a.ok(Array.isArray(x.HIC_KIT[k]), k + " has a kit entry");
  }
  for (const [k, ks] of Object.entries(x.HIC_KIT)) {
    a.ok(x.HIC[k], k + " is a real format");
    a.ok(ks.every((t) => x.KIT[t]), k + " uses only known kit");
  }
});

test("a suggested cluster mixes the book's kinds and fits the kit", () => {
  const x = app({ now: "2026-11-15" });
  const kits = [[], ["run"], ["machine"], ["kb", "run", "bar"], ["bag", "kb", "sledge", "rope"], ["ruck", "run", "hill"], Object.keys(x.KIT)];
  for (const kit of kits) for (const goal of [undefined, "combat", "endurance"]) {
    const s = x.recommendCluster({ kit, goal }), cats = s.fs.map(x.hicTbCat);
    a.equal(s.fs.length, 3, "two or three HICs, three by default (TB II p187)");
    a.equal(new Set(s.fs).size, 3, "no session twice");
    a.ok(cats.includes("AA") && cats.includes("GC"), `both kinds for ${kit} (TB II p112)`);
    a.ok(cats.every((c) => c === "AA" || c === "GC"), "never power, core, a challenge or an E (TB II p164)");
    a.ok(s.fs.every((f) => !x.HIC_KIT[f] || x.kitOk(f, kit)), `only what ${kit} allows`);
    a.equal(x.hicTbCat(s.e), "E");
    a.ok(!x.HIC_KIT[s.e] || x.kitOk(s.e, kit), "the E fits the kit too");
    a.ok(s.why.every(([t, c]) => t && CITE.test(c)), "every reason cites a page or says it is ours");
  }
  a.deepEqual(x.recommendCluster({ kit: [] }).fs.slice(0, 2), ["map", "gc1"], "with nothing, MAP and Beat Your Face");
  a.equal(x.recommendCluster({ kit: ["run"], n: 2 }).fs.length, 2);
  a.equal(x.recommendCluster({ kit: ["ruck", "run"], goal: "endurance" }).e, "m21");
  a.ok(x.recommendCluster({ kit: ["bag", "kb"], goal: "combat" }).fs.some((f) => x.HIC_KIT[f].includes("bag")), "a fighter gets the bag");
});

test("the kit starts from your main tool, and taking a suggestion sets the cluster", () => {
  const x = blackApp("2026-11-15");
  x.plan.cardio = { def: "rower" }; delete x.plan.kit; x.bump();
  a.deepEqual(x.kitHave(), ["machine"], "a rower means a machine, before you say anything");
  x.kitToggle("kb");
  a.deepEqual(x.plan.kit, ["machine", "kb"], "the first tap keeps what was assumed");
  x.kitToggle("machine");
  a.deepEqual(x.plan.kit, ["kb"]);
  a.equal(x.kitToggle("jetpack"), false);
  const s = x.recommendCluster({ kit: x.kitHave() });
  x.useClusterSuggestion(s);
  a.deepEqual(x.hicCluster().map((c) => c.f), s.fs);
  a.ok(x.hicCluster().every((c) => c.since === "2026-11-15"), "joined today, for the swap rule");
  a.equal(x.hicE(), s.e);
  const h = x.clusterSuggest((k) => k);
  a.match(h, /data-act="hicsuguse"/);
  a.match(h, /TB II p187/);
  a.match(h, /data-act="kit" data-k="kb"[^>]*aria-pressed="true"/);
});

test("the program follows the books, with both beginner paths offered", () => {
  const x = app({ now: "2026-11-15" });
  const rp = (q) => x.recommendProgram(q);
  const first = (q) => { const p = rp(q).picks[0]; return [p.stempl, p.cproto, p.bb] };
  const cites = (q) => rp(q).picks.flatMap((p) => p.why.map(([, c]) => c));
  // Black for most (TB II p19); the template by days and circumstances (TB I).
  a.deepEqual(first({ bbDone: true, exp: "some", days: 4 }), ["zulu", "black", ""], "Zulu is TB I's main template (p31)");
  a.deepEqual(first({ bbDone: true, exp: "some", days: 3 }), ["operator", "black", ""]);
  a.deepEqual(rp({ bbDone: true, exp: "some", days: 3 }).alts.map((p) => p.stempl), ["zulu"], "and Zulu, with a fourth day");
  a.deepEqual(first({ bbDone: true, exp: "some", days: 2 }), ["fighter", "black", ""]);
  a.deepEqual(first({ bbDone: true, exp: "some", days: 3, other: true }), ["fighter", "black", ""], "the boxer (TB I p52)");
  a.ok(cites({ exp: "advanced", days: 3 }).includes("TB I p31"), "Operator's warning for the very strong");
  // Base Building first, whatever the goal (TB II p19).
  a.equal(first({ exp: "some" })[2], "standard");
  a.ok(cites({ exp: "some" }).includes("TB II p19"));
  // Beginners: both, the book's path and ours (by request).
  for (const q of [{ exp: "new" }, { exp: "some", bench: 185, squat: 275 }]) {
    const ps = rp(q).picks;
    a.deepEqual(ps.map((p) => p.stempl), ["operator", "strong5"]);
    a.equal(ps[0].path, "tb1beg");
    a.ok(ps[0].why.some(([, c]) => c === "TB I p29"));
    a.ok(ps[1].why.some(([, c]) => c === "ours"), "StrongLifts says it is ours");
  }
  a.equal(rp({ exp: "some", bench: 220, squat: 275 }).picks.length, 1, "TB I's beginner benches under 200 and squats under 300");
  // Endurance, or more E than Black holds: Green with Fighter (TB II p69, p66, p71).
  a.deepEqual(first({ goal: "endurance", bbDone: true }), ["fighter", "green", ""]);
  a.ok(cites({ eWeek: 3 }).includes("TB II p66"));
  // Size: Mass Protocol, General Mass with Green, Mass Base Building (TB III).
  a.deepEqual(first({ goal: "size", days: 4 }), ["mass", "massgreen", "mass"]);
  a.deepEqual(first({ goal: "size", days: 3 }), ["greyman", "massgreen", "mass"]);
  a.deepEqual(first({ goal: "size", days: 2 }), ["fighterht", "massgreen", "mass"]);
  a.ok(cites({ goal: "size" }).includes("TB III p129"));
  // No barbell; no conditioning; past forty.
  a.deepEqual(first({ barbell: false }), [null, "greense", ""]);
  a.deepEqual(first({ cond: false, days: 4, exp: "some" }), ["zulu", "none", ""], "no conditioning, no Base Building");
  const old = rp({ older: true, exp: "some", bbDone: true });
  a.ok(old.notes.some(([, c]) => /Ageless Athlete/.test(c)));
  a.ok(old.alts.some((p) => p.stempl === "warhorse"));
  // Every pick names a real template and protocol, and every reason a source.
  const qs = [{}, { days: 2 }, { days: 4 }, { exp: "new" }, { goal: "endurance" }, { goal: "size" }, { goal: "minimal" }, { barbell: false }, { older: true }, { cond: false }];
  for (const q of qs) {
    const r = rp(q);
    for (const p of [...r.picks, ...r.alts]) {
      a.ok(p.stempl === null || x.STEMPL[p.stempl], JSON.stringify(q) + " template");
      a.ok(x.CPROTO[p.cproto], JSON.stringify(q) + " protocol");
      a.ok(p.why.length && p.why.every(([t, c]) => t && CITE.test(c)), JSON.stringify(q) + " reasons cite");
    }
    a.ok(r.notes.every(([t, c]) => t && CITE.test(c)));
  }
});

test("what comes next follows the books' sequences", () => {
  const x = app({ now: "2026-11-15" });
  const nx = (cur, m) => x.nextProgram(cur, m);
  a.equal(nx({ stempl: "operator", cproto: "black", path: "tb1beg" }, { bench: 255, squat: 310 }).stempl, "operator", "until both thresholds");
  a.equal(nx({ stempl: "operator", cproto: "black", path: "tb1beg" }, { bench: 260, squat: 300 }).stempl, "zulu", "TB I p29");
  x.plan.unit = "kg"; x.bump();
  a.equal(nx({ stempl: "operator", cproto: "black", path: "tb1beg" }, { bench: 118, squat: 137 }).stempl, "zulu", "in kilograms too");
  a.equal(nx({ stempl: "operator", cproto: "black" }, { bench: 300, squat: 400 }).stempl, "operator", "off the path, the same again (TB I p49)");
  const m = nx({ stempl: "greyman", cproto: "massgreen" });
  a.deepEqual([m.stempl, m.cproto], ["specalpha", "massblack"], "General Mass, then Specificity with Black (TB III p129)");
  a.deepEqual([nx({ stempl: "specbravo", cproto: "massblack" }).stempl], ["mass"]);
  a.equal(nx({ stempl: "operator", cproto: "greense" }).cproto, "green", "Progressive SE is nine weeks at most (TB II p74)");
  x.plan.unit = "lb"; x.plan.stempl = "greyman"; x.plan.cproto = "massgreen"; x.bump();
  a.match(x.nextProgramNote(), /What the books suggest next:<\/b> Specificity Alpha with Black · TB III\..*TB III p129/, "said beside the new-program form");
  x.plan.stempl = "zulu"; x.plan.cproto = "black"; x.bump();
  a.match(x.nextProgramNote(), /the same again\..*TB I p49/);
  for (const c of [{ stempl: "zulu", cproto: "black" }, { stempl: "mass", cproto: "massgreen" }, { stempl: "fighter", cproto: "greense" }])
    a.ok(nx(c).why.every(([, cite]) => CITE.test(cite)));
});

/* ---------- the chooser, in setup and in Programs (3.94) ----------
The user's calls from the prototype (2026-11-15): one sheet of questions preset to the
commonest answers with the pick following (B; the goal box on top comes with the coach,
step 5); the mid-program change as prototyped, the books' reasons first and "line it
up" the main button, a stated reason before switching now, then the form's second tap;
and TB I's beginner path in 9-week blocks, "rearrange to match the book". */
test("TB I's beginner path runs Operator in 9-week blocks: the wave, then weeks 1–3 again", () => {
  const x = blackApp("2026-11-18");
  a.equal(x.cycleWeeks(), 6);
  x.plan.progPath = "tb1beg"; x.plan.testEvery = 1; x.bump();
  a.equal(x.cycleWeeks(), 9, "TB I p29");
  const W = x.waveOf();
  a.deepEqual(W.slice(6), W.slice(0, 3), "weeks 7 to 9 repeat 1 to 3");
  a.equal(x.baseWave().length, 6, "Setup still edits the six");
  const wk9 = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 1 && w.w === 9);
  a.ok(wk9, "a ninth cycle week");
  a.equal(x.weeks()[wk9.idx + 1].kind, "test", "then the retest");
  a.equal(x.reviewCycleFor(x.addDays(wk9.monday, 6)), 1, "the review comes at the end of week 9");
  const wk6 = x.weeks().find((w) => w.kind === "cycle" && w.cycle === 1 && w.w === 6);
  a.equal(x.reviewCycleFor(x.addDays(wk6.monday, 6)), null, "not at week 6");
  x.plan.stempl = "zulu"; x.bump();
  a.equal(x.cycleWeeks(), 6, "the path is Operator's alone");
});

test("the welcome setup opens on the chooser, and a pick carries through to Start", () => {
  const x = app({ now: "2026-11-15" });
  x.wz = x.wzNew(false); x.wz.step = 1; x.wz.cardio = "rower";
  a.equal(x.chz.ctx, "wz", "a first run opens on it");
  let h = x.vWelcome();
  a.match(h, /Help me choose/); a.match(h, /data-act="chz" data-k="days" data-v="4"/);
  a.match(h, /The books suggest/);
  // A beginner gets both, and takes the book's path.
  a.ok(x.chzSet("exp", "new"));
  a.equal(x.chzSet("exp", "nonsense"), false);
  h = x.vWelcome();
  a.match(h, /Choose Operator/); a.match(h, /Choose StrongLifts/);
  a.ok(x.chzUse(0));
  a.equal(x.wz.stempl, "operator"); a.equal(x.wz.progPath, "tb1beg"); a.equal(x.wz.test, 1);
  a.match(x.vWelcome(), /✓ Set\./);
  x.wzFinish();
  a.equal(x.plan.progPath, "tb1beg");
  a.equal(x.plan.testEvery, 1, "a retest after every 9-week block");
  a.equal(x.plan.programGoals.chooser.exp, "new", "the answers are kept for next time");
  a.ok(Object.values(x.plan.inserts).includes("bb"), "Base Building first (TB II p19)");
  a.equal(x.hicCluster().length, 3, "Black's cluster chosen with the program");
  a.ok(x.hicCluster().every((c) => !x.HIC_KIT[c.f] || x.kitOk(c.f, ["machine"])), "from the rower's kit");
  a.equal(x.cycleWeeks(), 9);
  // Mass Protocol starts with its own Base Building.
  const y = app({ now: "2026-11-15" });
  y.wz = y.wzNew(false); y.wz.step = 1;
  y.chzSet("goal", "size"); y.chzSet("days", "4"); y.chzUse(0);
  y.wzFinish();
  a.equal(y.plan.stempl, "mass"); a.equal(y.plan.cproto, "massgreen");
  const at = Object.keys(y.plan.inserts).find((k) => y.plan.inserts[k] === "bb");
  a.equal(y.plan.bbVer[at], "mass", "TB III p129");
  // A re-run keeps the program it has and starts with the chooser shut.
  y.wz = y.wzNew(true);
  a.equal(y.chz, null);
  y.wz.step = 1;
  a.match(y.vWelcome(), /data-act="chzwz"/);
});

/* The chooser moved out of Setup into its own tab in 3.107 (asked 2026-11-15: "It needs
   to be its own tab and much more user friendly"), one question at a time. Tests that
   read what the chooser says read every step of the tab at once. */
function chooseAll(x) {
  if (!x.chz && x.chzDone) return x.vChoose();
  x.vChoose(); if (!x.chz) return "";
  const st = x.chz.step; let h = "";
  for (let i = 0; i <= 3; i++) { x.chz.step = i; h += x.vChoose() }
  x.chz.step = st; return h;
}

test("what's next is lined up for the handover, then started with its settings", () => {
  const x = blackApp("2026-11-18");
  const sw = x.progSwitchMonday();
  a.equal(sw, "2027-02-15", "the Monday after the retest that ends two cycles");
  a.equal(x.progWeeksLeft(), 13);
  x.chzOpen("next");
  const h = chooseAll(x);
  a.match(h, /The books’ next step/); a.match(h, /TB I p49/, "the same again, by the book");
  // The tab always asks (3.107); the books' next step is offered beside the first question.
  a.match(h, /What are you training for\?/);
  x.chz.full = true; x.chzSet("days", "4");
  a.match(chooseAll(x), /data-act="chzschedule">Schedule /, "one button that schedules the pick");
  const i = x.chzResult().all.findIndex((p) => p.stempl === "zulu");
  a.ok(x.chzUse(i));
  a.equal(x.chz, null);
  a.deepEqual([x.plan.nextPrograms[0].stempl, x.plan.nextPrograms[0].cproto, x.plan.nextPrograms[0].start], ["zulu", "black", sw]);
  a.match(x.programsCard(), /Lined up next/);
  a.doesNotMatch(x.programsCard(), /data-act="nextstart"/, "not offered until its last week");
  // The last week before it: offered, and starting it takes the pick.
  x.setToday("2027-02-09"); x.bump();
  a.ok(x.nextDue());
  a.match(x.programsCard(), /data-act="nextstart"/);
  x.nextStart();
  a.equal(x.newProg.start, sw);
  a.match(x.programsCard(), /Starting <b>Zulu with Black/);
  x.plan.hicCluster = [{ f: "gc1", since: "2026-11-16" }]; x.plan.programGoals = { aim: "315 squat" }; x.bump();
  x.newProg.arm = true; x.startProgram();
  a.equal(x.plan.stempl, "zulu"); a.equal(x.plan.startMonday, sw);
  a.deepEqual(x.plan.nextPrograms, [], "used up, and the rest of the queue (none) carried");
  // Since 3.105 the chooser picks the sessions too (asked 2026-11-15), so a program it
  // picked brings its own cluster, shown on the pick before it is scheduled.
  a.notDeepEqual(x.hicCluster().map((c) => c.f), ["gc1"], "the pick's sessions, not the old cluster");
  a.ok(x.hicCluster().every((c) => c.since === sw), "joining when it starts");
  a.equal(x.plan.programGoals.aim, "315 squat", "and so do the goals");
});

test("changing mid-program: the books' reasons, a stated reason, then the form's second tap", () => {
  const x = blackApp("2026-11-18");
  x.plan.programGoals = { chooser: { days: "2", exp: "nonsense" } }; x.bump();
  x.chzOpen("warn");
  a.equal(x.chz.a.days, "2", "last time's answers come back");
  a.equal(x.chz.a.exp, "some", "only valid ones");
  let h = chooseAll(x);
  a.match(h, /13 weeks from the end/);
  a.match(h, /TB I p49/); a.match(h, /TB I p33/);
  a.match(h, /data-act="chzctx" data-v="next">Line up the change/, "lining it up is the main button");
  x.chz.ctx = "reason"; x.chz.reason = "event";
  h = chooseAll(x);
  a.match(h, /Fighter/); a.match(h, /TB II p69, p71/);
  a.ok(x.chzSwitch(x.CHZ_WHY.event.pick()));
  a.equal(x.newProg.start, "2026-11-23", "next week");
  a.deepEqual([x.newProg.pick.stempl, x.newProg.pick.cproto], ["fighter", "green"]);
  a.match(x.programsCard(), /Archive and start/, "the form's own confirmation still stands");
  // Wanting something different has no program: the book says finish the block.
  x.newProg = null; x.chzOpen("reason"); x.chz.reason = "other";
  a.match(chooseAll(x), /finish the block/);
  a.equal(x.CHZ_WHY.other.pick(), null);
  // In the last week before the handover there is nothing to warn about.
  x.setToday("2027-02-09"); x.bump();
  a.equal(x.progWeeksLeft(), 1);
});

test("a lined-up program can start when the cycle ends or after the retest, and the queue carries on", () => {
  // Asked for 2026-11-15: begin the next program "after my current cycle ends", as well
  // as switching mid-cycle (Change program now) and the book's handover after the retest.
  const x = blackApp("2026-11-18");
  const hs = x.progHandovers();
  a.deepEqual(hs.map((h) => [h.k, h.start]), [["cycle", "2026-12-28"], ["handover", "2027-02-15"]]);
  a.match(hs[1].label, /After the retest/);
  x.chzOpen("next");
  a.equal(x.chzStart(), "2027-02-15", "the book's point by default");
  x.chz.start = "2026-12-28";
  const h = chooseAll(x);
  a.match(h, /data-act="chzstart" data-v="2026-12-28" aria-pressed="true"/);
  a.match(h, /will not be retested/);
  a.match(h, /Line it up for Mon 12\/28/);
  x.chzLineUp(x.chzBookNext());
  a.equal(x.plan.nextPrograms[0].start, "2026-12-28");
  // Two queued: starting the first carries the second into the new program.
  x.plan.nextPrograms.push({ stempl: "zulu", cproto: "black", bb: "", path: "", start: "2027-03-01" }); x.bump();
  x.setToday("2026-12-23"); x.bump();
  a.ok(x.nextDue()); x.nextStart(); x.startProgram();
  a.equal(x.plan.startMonday, "2026-12-28");
  a.deepEqual(x.plan.nextPrograms.map((n) => n.stempl), ["zulu"]);
  a.match(x.programsCard(), /Lined up next/);
});

/* ---------- the year planner (3.95) ----------
The user's calls from the prototype (2026-11-15): plan back from a goal date with the
books' sequences, then see and change the year as a list ("C feeding A"); and the week
off every few months (TB I p58) as a warning with a fix, never added for you. */
test("the year is the queue: blocks laid end to end, with cycles and a week off", () => {
  const x = blackApp("2026-11-18");
  const sw = x.progSwitchMonday();
  a.equal(x.yrBlocks().length, 0);
  a.match(x.programsCard(), /Your year/);
  a.match(x.programsCard(), /Nothing planned after it yet/);
  // The books' next step, then a week off, then Zulu by the chooser.
  x.yrInsert(0, x.pickOf(x.yrBookAfter(0)));
  x.yrOffBefore(1);
  x.yrInsert(2, { stempl: "zulu", cproto: "black", bb: "", path: "" });
  const bl = x.yrBlocks();
  a.deepEqual(bl.map((b) => b.weeks), [13, 1, 13], "two six-week cycles and the retest");
  a.equal(bl[0].start, sw, "the first starts at the handover");
  a.equal(bl[1].start, x.addDays(sw, 91));
  a.equal(bl[2].start, x.addDays(sw, 98));
  a.equal(x.plan.nextPrograms[0].start, undefined, "added by the planner, the handover is worked out");
  a.ok(bl[0].warn, "13 weeks of this program and 13 more: no week off in 26 (TB I p58)");
  a.equal(bl[0].since, 13);
  a.ok(!bl[2].warn, "the week off resets the count");
  x.yrOffBefore(0);
  a.ok(!x.yrBlocks()[1].warn, "fixed by the button");
  // Cycles before the retest, and moving.
  x.yrCycles(3, 1);
  a.equal(x.yrBlocks()[3].weeks, 19);
  x.yrCycles(3, 5);
  a.equal(x.plan.nextPrograms[3].cycles, 4, "four at most");
  a.ok(x.yrMove(3, -1));
  a.deepEqual(x.yrItems().map((it) => (it.off ? "off" : it.stempl)), ["off", "operator", "zulu", "off"]);
  a.equal(x.yrMove(0, -1), false);
  a.ok(x.yrRemove(3));
  // Drawn: the dates, the lined-up chip, the warning and its fix.
  x.yrSel = 1;
  const h = x.programsCard();
  a.match(h, /Lined up next · 13 weeks/, "the first program after the week off is the one lined up");
  a.match(h, /Week off/);
  a.match(h, /data-act="yrmv" data-i="1" data-v="-1"/);
  a.match(h, /data-act="yrcyc" data-i="1"/);
});

test("starting from the year: a week off first, the cycles as its retest, the rest pinned", () => {
  const x = blackApp("2026-11-18");
  const sw = x.progSwitchMonday();
  x.yrInsert(0, { off: true });
  x.yrInsert(1, { stempl: "zulu", cproto: "black", bb: "standard", path: "", cycles: 1 });
  x.yrInsert(2, { off: true });
  x.yrInsert(3, { stempl: "operator", cproto: "black", bb: "", path: "" });
  const n = x.nextQueued();
  a.deepEqual([n.stempl, n.offFirst, n.qi, n.start], ["zulu", true, 1, sw]);
  x.setToday(x.addDays(sw, -6)); x.bump();
  a.ok(x.nextDue());
  x.nextStart(); x.newProg.arm = true; x.startProgram();
  a.equal(x.plan.startMonday, sw);
  a.equal(x.plan.inserts[sw], "off", "the week off is the new program's first week");
  a.equal(x.plan.inserts[x.addDays(sw, 7)], "bb", "Base Building after it");
  a.equal(x.plan.testEvery, 1, "one cycle before the retest");
  a.equal(x.weeks()[0].kind, "off");
  // Zulu: 8 + 6 + 1 weeks after the week off, and the rest of the year pinned to that.
  a.deepEqual(x.plan.nextPrograms.map((it) => (it.off ? "off" : it.stempl)), ["off", "operator"]);
  a.equal(x.plan.nextPrograms[0].start, x.addDays(sw, 16 * 7));
});

test("planning back from a goal: the books' sequence ends on the date", () => {
  const x = blackApp("2026-11-18");
  const sw = x.progSwitchMonday();
  x.ygOpen();
  a.equal(x.yg.goal, "event");
  // Selection 40 weeks after the handover: one filler block, then TB II p200's 17.
  const date = x.addDays(sw, 39 * 7 + 5);
  let r = x.ygPlan("event", date);
  a.equal(r.gap, 40);
  a.deepEqual(r.items.map((it) => (it.off ? "off" : it.stempl + "/" + it.cproto + (it.bb ? "+bb" : ""))), ["off", "operator/black", "off", "fighter/black+bb"]);
  a.equal(r.extra, 40 - 14 - 18, "the rest is this program running longer");
  a.equal(r.items[0].start, x.addDays(sw, r.extra * 7));
  const lay = x.yrLay(r.items);
  a.equal(lay[lay.length - 1].end, x.addDays(x.mondayOf(date), 6), "the last block ends the week of the event");
  // Short of room: Black without Base Building, said so; shorter still, refused.
  r = x.ygPlan("event", x.addDays(sw, 12 * 7));
  a.ok(!r.short); a.match(r.cut, /No room for Base Building/);
  a.deepEqual(r.items.map((it) => it.off || it.bb), [true, undefined]);
  r = x.ygPlan("event", x.addDays(sw, 3 * 7));
  a.ok(r.short);
  x.yg.date = x.addDays(sw, 3 * 7);
  a.match(x.programsCard(), /Shorter than the book’s shortest/);
  a.equal(x.ygUse(), false);
  // Size: Mass Base Building, General Mass, then Specificity.
  r = x.ygPlan("size", x.addDays(sw, 18 * 7));
  a.deepEqual(r.items.map((it) => (it.off ? "off" : it.stempl + "/" + it.cproto)), ["off", "mass/massgreen", "specalpha/massblack"]);
  a.equal(r.items[1].bb, "mass", "TB III p129");
  // Taking it replaces the year and keeps the goal.
  x.yg = { goal: "event", date };
  let h = x.programsCard();
  a.match(h, /Worked back from the date/); a.match(h, /Use this plan/);
  a.ok(x.ygUse());
  a.equal(x.yg, null);
  a.equal(x.plan.yearGoal.date, date);
  a.equal(x.yrBlocks().length, 4);
  x.ygOpen();
  a.match(x.programsCard(), /Replace your year with this/);
});

test("adding to the year: the books' next step, a week off, or the chooser", () => {
  const x = blackApp("2026-11-18");
  x.yrAdd = 0;
  let h = x.programsCard();
  a.match(h, /The books’ next step/); a.match(h, /data-act="yraddchz"/);
  x.chzOpen("add").at = 0; x.yrAdd = null;
  h = chooseAll(x);
  a.match(h, /Add to your year/);
  x.chzSet("days", "4");
  const i = x.chzResult().all.findIndex((p) => p.stempl === "zulu");
  a.ok(x.chzUse(i));
  a.equal(x.yrItems()[0].stempl, "zulu");
  a.equal(x.chz, null);
  // Lining up from the chooser replaces the first program and keeps a week off before it.
  x.yrOffBefore(0);
  x.chzOpen("next");
  x.chzLineUp(x.chzBookNext());
  a.deepEqual(x.yrItems().map((it) => (it.off ? "off" : it.stempl)), ["off", "operator"]);
  a.ok(x.yrItems()[0].start, "the handover goes on the first");
});

/* ---------- MTI's running plan (3.96) ----------
Asked 2026-11-15: a beginner running program and progressions for intermediate
runners. Neither TB nor MTI has a separate beginner program; the user picked MTI's
Running Improvement Plan, paced from your own tests, as blocks lined up like programs.
The paces are MTI's published calculator factors; the repeat counts, test weeks and
rest are ours and the Guide says so. */
function runApp(from) {
  const x = blackApp("2026-11-16");
  x.plan.stempl = "fighter"; x.plan.cproto = "mtirun"; x.plan.runFrom = from; x.bump();
  return x;
}
test("the running plan: a test, repeats and two easy runs a week, at MTI's entry week", () => {
  let x = runApp(1);
  const wk1 = [0, 1, 2, 3, 4, 5, 6].map((i) => x.dayPlan(x.addDays("2026-11-16", i)));
  a.deepEqual(wk1.filter((d) => d.t === "hic").map((d) => d.fmt), ["mtit15", "mti800", "liss", "liss"]);
  a.equal(wk1.filter((d) => d.t === "lift").length, 2, "Fighter's two days in place of MTI's strength days");
  a.match(wk1.find((d) => d.fmt === "liss").short, /Easy 3 mi/, "3 miles in week one");
  // Week 2 repeats, week 4 tests again (ours), week 15's easy runs are 12 miles.
  const fmts = (mon) => [0, 1, 2, 3, 4, 5, 6].map((i) => x.dayPlan(x.addDays(mon, i)).fmt).filter(Boolean);
  a.ok(!fmts("2026-11-23").includes("mtit15"));
  a.ok(fmts("2026-12-07").includes("mtit15"), "the fourth week of the block retests");
  a.ok(fmts(x.addDays("2026-11-16", 5 * 7)).includes("mtit3"), "week 6: the 3-mile test");
  a.equal(x.runWeekOf(x.weekOf(x.addDays("2026-11-16", 14 * 7))).w, 15);
  a.equal(x.runEasyMiles(15), 12);
  a.equal(x.runWeekOf(x.weekOf(x.addDays("2026-11-16", 15 * 7))).w, 11, "past 15, the last block again");
  x = runApp(11);
  a.ok(fmts("2026-11-16").includes("mtit6"), "from week 11: the 6-mile test");
  // Not a cluster session: a repeat paced from a test you have not run.
  a.ok(!x.recommendCluster().fs.some((f) => x.HIC[f].runPlan));
});

test("paces come from your test time, by MTI's Running Calculator", () => {
  const x = runApp(6);
  a.match(x.dayPlan("2026-11-20").note, /Log a 3-mile test/, "no test yet: run them by feel");
  x.sel = "2026-11-17";
  x.setLog("2026-11-17", "hic.time", "30:00");
  x.runTestStamp("2026-11-17");
  a.equal(x.logs["2026-11-17"].hic.format, "mtit3", "the test day keeps its format");
  a.equal(x.runTestTime("mtit3").s, 1800);
  x.bump();
  const fri = x.dayPlan("2026-11-20");
  a.match(fri.note, /3 × 1 mile, each in 9:12–9:18/, ".3067 and .31 of 30:00");
  a.match(fri.note, /From your 3-mile test of 30:00/);
  a.match(x.dayPlan("2026-11-21").note, /6 mi at 12:48–13:44 per mile/, ".4266 and .4577 of 30:00");
  a.equal(x.ivOpts("2026-11-20", "mti1mi").rounds, 3, "the timer counts the day's repeats");
  x.plan.unit = "kg"; x.bump();
  a.match(x.dayPlan("2026-11-21").note, /9\.7 km at 7:57–8:32 per km/);
});

test("choosing running: the chooser's goal, Setup's entry week, and a race in the year", () => {
  const x = blackApp("2026-11-18");
  const r = x.recommendProgram({ cond: true, goal: "run", days: 3, exp: "some", barbell: true });
  a.deepEqual(r.picks.map((p) => [p.stempl, p.cproto, p.runFrom]), [["fighter", "mtirun", 6]]);
  a.deepEqual(r.alts.map((p) => p.runFrom), [1, 11]);
  a.match(x.pickLine(r.picks[0]), /Fighter with MTI running from week 6/);
  a.equal(x.itemWeeks(x.pickOf(r.picks[0])), 10);
  // Setup shows where you are in it, and lets you change the entry.
  x.plan.cproto = "mtirun"; x.plan.runFrom = 6; x.bump();
  a.match(x.templateCard(), /data-act="runfrom" data-v="11"/);
  a.match(x.templateCard(), /week 6 of 15/);
  // A race: Base Building, then the plan from week 6, ending on race day; shorter, from 11.
  const sw = x.progSwitchMonday();
  let p = x.ygPlan("race", x.addDays(sw, 19 * 7));
  a.deepEqual(p.items.map((it) => (it.off ? "off" : `${it.cproto}/${it.runFrom}${it.bb ? "+bb" : ""}`)), ["off", "mtirun/6+bb"]);
  p = x.ygPlan("race", x.addDays(sw, 7 * 7));
  a.deepEqual(p.items.map((it) => it.off || it.runFrom), [true, 11]);
  a.match(p.cut, /starts at week 11/);
  // Starting it from the year sets the entry week; afterwards the books' next step is Black.
  x.plan.cproto = "black"; x.bump();
  x.yrInsert(0, p.items[1]);
  x.setToday(x.addDays(sw, -6)); x.bump();
  x.nextStart(); x.startProgram();
  a.deepEqual([x.plan.cproto, x.plan.runFrom], ["mtirun", 11]);
  a.equal(x.chzBookNext().cproto, "black");
});

/* ---------- What's next on Today (3.97, 3.99) ----------
Step 4 of the chooser. The prototype's call (2026-11-15): a lined-up program shows on
the Programs card and, in the last week, on Today. Then, the same day, after lining up
Fighter with Green and finding the Plan still on Operator with Black: show it from its
start, and start it by itself on that Monday ("Show it, start by itself"). */
test("Today says what's next in the last week, and a lined-up program starts by itself on its Monday", () => {
  const x = blackApp("2026-11-18");
  x.view = "today"; x.sel = "2026-11-18";
  a.doesNotMatch(x.vToday(), /Lined up|Nothing lined up/, "weeks to go: nothing on Today");
  // The last week, nothing lined up: the books' next step to line up, or Not yet.
  x.setToday("2027-02-09"); x.sel = "2027-02-09"; x.bump();
  let h = x.vToday();
  a.match(h, /Nothing lined up/); a.match(h, /data-act="chzlinebook"/); a.match(h, /TB I p49/);
  a.match(h, /data-act="nextchoose"/);
  x.plan.nextSnooze = "2027-02-08"; x.bump();
  a.doesNotMatch(x.vToday(), /Nothing lined up/);
  x.chzLineUp({ stempl: "fighter", cproto: "green", bb: "standard", why: [["Green.", "TB II p69"]] });
  x.plan.nextPrograms.push({ off: true }, { stempl: "zulu", cproto: "black", bb: "", path: "" }); x.bump();
  h = x.vToday();
  a.match(h, /Lined up/, "a lined-up program is never snoozed out of sight"); a.match(h, /starts by itself/);
  a.doesNotMatch(h, /data-act="nextgo"/, "no button to start it: it starts itself");
  a.match(h, /data-act="nextlater">Put it off a week/);
  // Put off: the year moves a week.
  a.ok(x.nextLater());
  a.equal(x.plan.nextPrograms[0].start, "2027-02-22");
  a.ok(!x.nextAuto(), "not before its Monday");
  x.plan.nextPrograms[0].start = "2027-02-15"; x.bump();
  // On its Monday, the first sync starts it.
  x.setToday("2027-02-15"); x.sel = "2027-02-15"; x.bump();
  a.ok(x.nextAuto());
  a.equal(x.plan.startMonday, "2027-02-15");
  a.deepEqual([x.plan.stempl, x.plan.cproto], ["fighter", "green"]);
  a.equal(x.weekOf("2027-02-15").kind, "bb", "Base Building first");
  a.deepEqual(x.plan.nextPrograms.map((it) => it.off ? "off" : it.stempl), ["off", "zulu"], "the rest of the year carries");
  a.ok(x.plan.nextPrograms[0].start, "pinned to when it ends");
  a.match(x.vToday(), /started today/);
  a.ok(!x.nextAuto(), "once");
  // On the OMS rotation its own card asks instead, and nothing starts by itself.
  const y = blackApp("2027-02-09"); y.sel = "2027-02-09"; y.plan.oms = { on: true, end: "2027-02-14" }; y.bump();
  a.doesNotMatch(y.nextCard(), /chzlinebook/);
});

test("a lined-up program shows in the Plan, the calendar and on its days before it starts", () => {
  const x = blackApp("2026-11-18");
  x.chzLineUp({ stempl: "fighter", cproto: "green", bb: "standard" });
  x.plan.nextPrograms[0].start = "2026-12-28"; x.bump();
  a.equal(x.cprotoKey(), "black", "the program you are on is untouched");
  a.equal(x.withFuture("2026-12-29", () => x.cprotoKey()), "green");
  a.equal(x.withFuture("2026-12-22", () => x.cprotoKey()), "black", "before its start, the current one");
  a.equal(x.withFuture("2026-12-29", () => x.weekOf("2026-12-28").kind), "bb");
  a.equal(x.weekOf("2026-12-28").kind, "cycle", "and the swap is undone");
  // The Plan's weeks: the current program up to the handover, then the lined-up one.
  x.planMode = "list";
  const pl = x.vPlanList();
  a.match(pl, /Lined up/); a.match(pl, /Starts by itself Mon 12\/28/);
  const after = pl.slice(pl.indexOf("Starts by itself"));
  a.doesNotMatch(after, /data-act="insert"/, "its weeks are not changed from the Plan yet");
  // The calendar: its days open, they do not move.
  x.calMonth = "2027-01";
  const cal = x.calCard();
  a.match(cal, /Lined up/);
  a.match(cal, /data-act="open" data-date="2027-01-05"/);
  a.doesNotMatch(cal, /data-act="calpick" data-date="2027-01-05"/);
  // A day of it: as it will be, with no Move.
  x.sel = "2026-12-29"; x.view = "today";
  const d = x.vToday();
  a.match(d, /this is the day as it will be/);
  a.doesNotMatch(d, /data-act="move"/);
});

test("a planned year can start when the cycle ends, from the goal planner or Your year", () => {
  // Asked 2026-11-15: "If I'm planning a year in advance can I choose to start the
  // planned training after my current cycle?" The same two starts the chooser offers.
  const x = blackApp("2026-11-18");
  x.ygOpen(); x.yg.goal = "event"; x.yg.date = "2027-06-12";
  a.equal(x.yg.from, "handover", "after the retest by default, the book's point");
  let h = x.programsCard();
  a.match(h, /data-act="ygfrom" data-v="cycle"/);
  const late = x.ygPlan("event", "2027-06-12", "handover"), early = x.ygPlan("event", "2027-06-12", "cycle");
  a.equal(early.gap - late.gap, 7, "seven weeks more from the end of cycle 1");
  x.yg.from = "cycle";
  h = x.programsCard();
  a.match(h, /will not be retested/); a.match(h, /the end of this cycle \(Sun 12\/27\)/);
  a.ok(x.ygUse());
  a.equal(x.plan.yearGoal.from, "cycle");
  a.equal(x.yrFirstStart() >= "2026-12-28" && x.yrFirstStart() < "2027-02-15", true);
  // Your year: the same choice moves the whole plan.
  a.ok(x.yrStartAt("2027-02-15"));
  a.equal(x.yrFirstStart(), "2027-02-15");
  a.match(x.programsCard(), /data-act="yrfrom" data-v="2026-12-28" aria-pressed="false"/);
  a.ok(x.yrStartAt("2026-12-28"));
  a.equal(x.yrBlocks()[0].start, "2026-12-28");
  a.ok(!x.yrStartAt("2027-01-06"), "a Monday, not any day (since 3.103 any Monday from next week on, by request)");
});

/* ---------- the chooser from your own words (3.100) ----------
Step 5, and asked again 2026-11-15: "describe what I want to achieve and let the app
help me pick a program ... a backcountry ski trip, big hiking trip". The prototype's
"C on top of B": the goal box over the questions, each answer tagged with where it came
from, the pick still made by recommendProgram. Without the coach, plain B. */
test("a goal in your own words fills in the chooser's answers, quoted, and the books still pick", () => {
  const x = blackApp("2026-11-18");
  x.coach.loaded = true; x.coach.configured = false;
  x.chzOpen("add"); x.chz.at = 0;
  a.doesNotMatch(chooseAll(x), /data-chzaim/, "no coach, no goal box: the questions alone");
  x.coach.configured = true; x.coach.used = 0; x.coach.cap = 300;
  x.chz.say = true; // behind "Or describe it in your own words" on the tab
  let h = chooseAll(x);
  a.match(h, /What are you training for\?/); a.match(h, /data-act="chzmanual"/);
  a.doesNotMatch(h, /From your goal|Assumed/, "no tags before a goal is read");
  x.chz.aim = "Backcountry ski trip in March. I'm 44 and lift twice a week.";
  x.chzSet("barbell", "yes");
  a.ok(x.chzApply({
    answers: { goal: { v: "endurance", quote: "Backcountry ski trip" }, days: { v: "2", quote: "lift twice a week" },
      older: { v: "yes", quote: "I'm 44" }, barbell: { v: "no", quote: "x" }, bogus: { v: "1", quote: "y" } },
    event: { kind: "event", date: "2027-03-01", quote: "in March" }, summary: "A ski touring trip in March.",
  }));
  a.deepEqual([x.chz.a.goal, x.chz.a.days, x.chz.a.older], ["endurance", "2", "yes"]);
  a.equal(x.chz.a.barbell, "yes", "an answer you set yourself is not overwritten");
  h = chooseAll(x);
  a.match(h, /From your goal<\/span> <span class="small muted" style="font-weight:400">“Backcountry ski trip”/);
  a.match(h, /You set this/); a.match(h, /Assumed/);
  a.match(h, /3 answers came from your goal/);
  const pk = x.chzResult().picks[0];
  a.deepEqual([pk.stempl, pk.cproto], ["fighter", "green"], "the books' pick for a two-day endurance goal");
  a.equal(x.plan.programGoals.aim, x.chz.aim, "the goal is kept for the coach and next time");
  a.equal(x.plan.programGoals.by, "2027-03-01");
  // A dated goal offers the year planned back to it.
  a.match(h, /data-act="chzyear"/); a.match(h, /selection or a test/);
  a.ok(x.chzYear());
  a.deepEqual([x.yg.goal, x.yg.date], ["event", "2027-03-01"]);
  a.equal(x.chz, null);
  // Answer the questions myself: plain B.
  x.yg = null; x.chzOpen("now"); x.chz.manual = true;
  a.doesNotMatch(chooseAll(x), /data-chzaim/);
  // At the cap, plain B too.
  x.chz.manual = false; x.coach.used = 300;
  a.doesNotMatch(chooseAll(x), /data-chzaim/);
});

test("Start over clears the goal, the answers and the tags, and they do not come back", () => {
  // Asked 2026-11-15: "I need to be able to reset the chooser if I didn't enter the
  // right information."
  const x = blackApp("2026-11-18");
  x.coach.loaded = true; x.coach.configured = true; x.coach.used = 0; x.coach.cap = 300;
  x.plan.programGoals = { aim: "315 squat", chooser: { days: "4" } }; x.bump();
  x.chzOpen("now");
  a.equal(x.chz.a.days, "4", "last time's answers came back");
  a.match(chooseAll(x), /data-act="chzreset">Start over/);
  x.chz.aim = "ski trip in March"; x.chzSet("older", "yes");
  x.chzApply({ answers: { goal: { v: "endurance", quote: "ski trip" } }, event: null, summary: "" });
  a.equal(x.plan.programGoals.aim, "ski trip in March");
  a.ok(x.chzReset());
  a.deepEqual(x.chz.a, { cond: "yes", goal: "general", days: "3", other: "no", exp: "some", barbell: "yes", bb: "no", older: "no" });
  a.equal(x.chz.aim, ""); a.equal(x.chzTag("goal"), null, "no tags");
  a.equal(x.plan.programGoals.chooser, undefined, "forgotten");
  a.equal(x.plan.programGoals.aim, "", "the goal the chooser saved goes");
  a.doesNotMatch(chooseAll(x), /data-act="chzreset"/, "nothing to start over from");
  x.chz = null; x.chzOpen("now");
  a.equal(x.chz.a.days, "3", "and the old answers do not come back");
  // A goal typed in Setup, not by the chooser, stays.
  x.plan.programGoals = { aim: "315 squat" }; x.bump();
  x.chzOpen("now"); x.chzSet("days", "2"); x.chzReset();
  a.equal(x.plan.programGoals.aim, "315 squat");
});

test("a start date of your own, from the chooser, Your year and the goal planner", () => {
  // Asked 2026-11-15: "I need to be able to select a specific start date from the
  // chooser too." Any Monday from next week on; the handovers stay as the quick picks.
  const x = blackApp("2026-11-18");
  x.chzOpen("next");
  let h = chooseAll(x);
  a.match(h, /data-startpick="chzstart"/); a.match(h, /min="2026-11-23"/);
  a.ok(!x.progStartOk("2026-11-16"), "not this week, which has begun");
  a.ok(!x.progStartOk("2026-12-02"), "a Monday, not a Wednesday");
  a.ok(x.progStartOk("2026-12-07"));
  x.chz.start = "2026-12-07";
  a.equal(x.chzStart(), "2026-12-07");
  h = chooseAll(x);
  a.match(h, /Partway through/, "before the handover: said what it costs"); a.match(h, /Line it up for Mon 12\/7/);
  x.chzLineUp(x.chzBookNext());
  a.equal(x.plan.nextPrograms[0].start, "2026-12-07");
  // Your year: the same, and later than the handover says the program runs on.
  a.ok(x.yrStartAt("2027-03-01"));
  a.equal(x.yrFirstStart(), "2027-03-01");
  a.match(x.programsCard(), /carries on past its handover/);
  a.ok(!x.yrStartAt("2026-11-16"));
  // The goal planner counts from it.
  x.ygOpen(); x.yg.from = "2026-12-07"; x.yg.date = "2027-06-12";
  a.equal(x.ygPlan("event", "2027-06-12", "2026-12-07").gap, 27);
  a.match(x.programsCard(), /between your start \(Mon 12\/7\)/);
});

test("the chooser's pinned bar schedules the pick, and says where to see it", () => {
  // Asked 2026-11-15: "The chooser is choosing but I'm not seeing it reflected on the
  // calendar. We need an obvious button on the chooser to apply the scheduling." The
  // prototype's pinned bar (B), with one button, then a way to the calendar.
  const x = blackApp("2026-11-18");
  x.chzOpen("next");
  let h = chooseAll(x);
  a.match(h, /class="chz-bar"/); a.match(h, /data-act="chzschedule">Schedule Operator from Mon 2\/15/, "the books' next step until you ask for something else");
  x.chz.full = true; x.chzSet("goal", "endurance"); x.chzSet("days", "2"); x.chz.start = "2026-12-07";
  h = chooseAll(x);
  a.match(h, /data-act="chzschedule">Schedule Fighter from Mon 12\/7/, "the answers' pick, live");
  a.ok(x.chzSchedule());
  a.deepEqual([x.plan.nextPrograms[0].cproto, x.plan.nextPrograms[0].start], ["green", "2026-12-07"]);
  a.equal(x.chz, null);
  h = x.programsCard();
  a.match(h, /Scheduled: Fighter with Green/); a.match(h, /data-act="chzsee">See it on the calendar/);
  a.equal(x.withFuture("2026-12-08", () => x.weekOf("2026-12-07").kind), "bb", "and it is on the calendar");
  // Adding to the year: the same bar, saying when it lands.
  x.chzDone = null; x.chzOpen("add"); x.chz.at = 1;
  a.match(chooseAll(x), /data-act="chzschedule">Add Fighter to your year/, "last time's answers came back");
  a.ok(x.chzSchedule());
  a.equal(x.plan.nextPrograms.length, 2); a.ok(x.chzDone.start > "2026-12-07");
  // Changing now still goes through the form's own second tap.
  x.chzDone = null; x.chzOpen("now");
  a.match(chooseAll(x), /Switch to Fighter next week/);
  a.ok(x.chzSchedule()); a.ok(x.newProg); a.equal(x.chzDone, null);
});

/* ---------- the sessions, chosen and changed through the year (3.105) ----------
Asked 2026-11-15: "I also want the chooser to choose the specific HIC and E sessions.
Maybe modify them through the year based upon weekly check-ins." The user's calls: the
books' rules pick (the coach's goal swaps come next); changes are suggested on Today
and taken by you; the weekly check-in asks how hard conditioning felt. */
test("the chooser's pick comes with its sessions, which go with it when it starts", () => {
  const x = blackApp("2026-11-18");
  x.plan.kit = ["run", "ruck", "hill", "kb"]; x.bump();
  x.chzOpen("next"); x.chz.full = true; x.chzSet("goal", "endurance"); x.chzSet("days", "2");
  const pk = x.chzResult().picks[0];
  a.equal(pk.cproto, "green"); a.ok(pk.cl && pk.cl.fs.length === 3);
  a.equal(pk.cl.e, "m21", "a rucker's E for an endurance goal with a ruck");
  const h = chooseAll(x);
  a.match(h, /Conditioning sessions/); a.match(h, /these in turn on the HIC weeks/);
  x.chzSchedule();
  a.deepEqual(x.plan.nextPrograms[0].cl.fs, pk.cl.fs);
  // In the preview, and so on the calendar: Green's E days run the chosen E.
  const st = x.plan.nextPrograms[0].start;
  a.deepEqual(x.withFuture(st, () => [x.hicCluster().map((c) => c.f), x.hicE()]), [pk.cl.fs, "m21"]);
  // A protocol with no sessions to choose has none on its pick.
  x.chzOpen("now"); x.chzSet("cond", "no");
  a.equal(x.chzResult().picks[0].cl, null);
});

test("Green runs your E session and your cluster in turn, from when the cluster joined", () => {
  const x = blackApp("2026-11-18");
  x.plan.cproto = "green"; x.plan.stempl = "fighter"; x.bump();
  const fmts = (mon) => x.CPROTO.green.sessions(x.weekOf(mon)).map((s) => s.fmt);
  a.deepEqual(fmts("2026-11-23").slice(0, 3), ["liss", "liss", "map"], "no cluster of your own: as before");
  x.plan.hicCluster = [{ f: "gc1", since: "2026-11-30" }, { f: "boo2", since: "2026-11-30" }]; x.plan.hicE = "mz2"; x.bump();
  a.deepEqual(fmts("2026-11-23").slice(0, 3), ["liss", "liss", "map"], "a week before it joined keeps what it had");
  a.deepEqual(fmts("2026-12-07").slice(0, 2), ["mz2", "mz2"]);
  const hics = ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"].map((m) => fmts(m)[2]).filter((f) => f !== "mz2");
  a.deepEqual([...new Set(hics)].sort(), ["boo2", "gc1"], "the HIC weeks take turns");
});

test("the weekly rating and what you log suggest changes, which you take or put off", () => {
  const x = blackApp("2026-11-18");
  x.plan.kit = ["run", "kb"]; x.plan.hicCluster = [{ f: "gc1", since: "2026-11-16" }, { f: "boo2", since: "2026-11-16" }]; x.bump();
  x.view = "today"; x.sel = "2026-11-18";
  a.match(x.vToday(), /This week’s conditioning felt/, "asked in the weekly check-in");
  a.deepEqual(x.condSuggest(), [], "nothing to suggest yet");
  // Too hard two weeks running, on Black: the third day an E for now.
  x.logs["2026-11-16"] = { date: "2026-11-16", wkfeel: "hard" };
  x.logs["2026-11-09"] = { date: "2026-11-09", wkfeel: "hard" }; x.bump();
  let ss = x.condSuggest();
  a.deepEqual(ss.map((s) => s.id), ["thirdE"]); a.match(ss[0].why[1], /TB II p58/);
  a.match(x.vToday(), /data-act="condok" data-id="thirdE"/);
  a.ok(x.condAccept("thirdE")); a.equal(x.plan.hicThirdE, true);
  const third = x.recWeek("2026-11-23").slots[2];
  a.equal(third.need, "E", "the third day is an E"); a.match(third.why[0][0], /as you chose/);
  // Too easy two running: back to a HIC on the third day.
  x.logs["2026-11-16"].wkfeel = "easy"; x.logs["2026-11-09"].wkfeel = "easy"; x.bump();
  a.deepEqual(x.condSuggest().map((s) => s.id), ["thirdE-off"]);
  // Not now: gone until next week.
  x.condLater("thirdE-off"); a.deepEqual(x.condSuggest(), []);
  // Advanced done: swap it for one that meets the same need and fits the kit.
  const adv = Object.keys(x.HIC).find((k) => x.HIC[k].book && x.HIC[k].book.advanced && x.hicTbCat(k) === "GC" && (x.HIC_KIT ? true : true));
  x.plan.hicCluster = [{ f: adv, since: "2026-11-16" }, { f: "boo2", since: "2026-11-16" }];
  x.logs["2026-11-17"] = { date: "2026-11-17", done: true, hic: { format: adv, ver: "advanced" } }; x.bump();
  ss = x.condSuggest().filter((s) => s.kind === "swap");
  a.equal(ss.length, 1); a.equal(ss[0].from, adv); a.equal(x.hicTbCat(ss[0].to), "GC");
  a.ok(x.condAccept(ss[0].id));
  a.deepEqual(x.plan.hicCluster.map((c) => c.f), [ss[0].to, "boo2"]);
  a.equal(x.plan.hicCluster[0].since, "2026-11-18", "joining today");
});

/* The coach's swaps (3.106): the second half of "Both". Shown on the pick the bar
   schedules once you have written a goal, and in Setup on the cluster you have; each
   taken on its own, none applied until you take it. */
test("the coach's swaps go on the pick one by one, and into Setup's cluster at once", () => {
  const x = blackApp("2026-11-18");
  x.plan.kit = ["run", "ruck", "hill", "kb"]; x.coach.configured = true; x.coach.loaded = true; x.bump();
  x.chzOpen("next"); x.chz.full = true; x.chzSet("goal", "endurance"); x.chzSet("days", "2");
  x.chz.aim = "A backcountry ski trip in March";
  const pk = x.chzResult().picks[0], base = pk.cl;
  a.match(chooseAll(x), /data-act="chzswap"/, "offered once there is a goal");
  const cand = x.swapCands(base);
  a.ok(cand.every((c) => !base.fs.includes(c.k) && c.k !== base.e), "not what is already in it");
  a.ok(cand.every((c) => !x.HIC_KIT[c.k] || x.kitOk(c.k, x.kitHave())), "only kit you have");
  const to = cand.find((c) => c.cat === x.hicTbCat(base.fs[0])).k;
  x.chz.sw = { res: { swaps: [{ out: base.fs[0], in: to, quote: "backcountry ski trip", why: "Uphill." }], note: "" }, taken: {} };
  let h = chooseAll(x);
  a.match(h, /“backcountry ski trip”/); a.match(h, /Take this swap/);
  a.deepEqual(x.chzResult().picks[0].cl.fs, base.fs, "nothing changes until you take it");
  x.chzSwapTake(0, true);
  a.equal(x.chzResult().picks[0].cl.fs[0], to);
  a.match(chooseAll(x), /Taken — undo/);
  x.chzSchedule();
  a.equal(x.plan.nextPrograms[0].cl.fs[0], to, "scheduled with the swap");
  // Setup: on the cluster you have, with the goal you wrote.
  x.plan.programGoals = { aim: "A backcountry ski trip in March" };
  x.plan.hicCluster = [{ f: "gc1", since: "2026-11-02" }, { f: "boo2", since: "2026-11-02" }]; x.plan.hicE = "liss"; x.bump();
  x.clSw = { res: { swaps: [{ out: "liss", in: "m21", quote: "ski trip", why: "Loaded." }, { out: "boo2", in: "stdhills", quote: "ski trip", why: "Hills." }], note: "" }, taken: {} };
  x.clSwapTake(1, true);
  a.deepEqual(x.plan.hicCluster.map((c) => [c.f, c.since]), [["gc1", "2026-11-02"], ["stdhills", "2026-11-18"]]);
  x.clSwapTake(0, true); a.equal(x.plan.hicE, "m21");
  x.clSwapTake(1, false); a.equal(x.plan.hicCluster[1].f, "boo2", "undo puts it back");
});

/* The Choose tab (3.107). Asked 2026-11-15: "The chooser is way too cumbersome. It
   needs to be its own tab and much more user friendly." The user picked A from the
   prototype, one question at a time, as a tab between Plan and History. */
test("the Choose tab asks one thing at a time and ends on one button", () => {
  const x = blackApp("2026-11-18");
  x.view = "choose"; x.chz = null;
  let h = x.vChoose();
  a.match(h, /Step 1 of 3/); a.match(h, /data-act="chzgoal" data-v="endurance"/);
  a.doesNotMatch(h, /data-act="chzschedule"/, "nothing to schedule until the answer");
  // A fight gym is a tile, and it answers two questions.
  x.chzSetTile("fight");
  a.deepEqual([x.chz.a.goal, x.chz.a.other], ["general", "yes"]);
  x.chzSetTile("endurance");
  a.deepEqual([x.chz.a.goal, x.chz.a.other], ["endurance", "no"], "another tile takes it back");
  x.chz.step = 1; a.match(x.vChoose(), /How many days a week can you lift/);
  x.chzSet("days", "2");
  x.chz.step = 2; h = x.vChoose();
  for (const k of x.CHZ_QUICK) a.match(h, new RegExp(`data-k="${k}"`));
  x.chz.step = 3; h = x.vChoose();
  a.match(h, /Your program/); a.match(h, /<h2 class="chz-pick">Fighter<\/h2>/);
  a.match(h, /data-act="chzschedule">Schedule Fighter from/);
  a.match(h, /data-startpick="chzstart"/, "when it starts, on the same screen");
  a.ok(x.chzSchedule());
  h = x.vChoose();
  a.match(h, /Scheduled/); a.match(h, /data-act="chzdoneok">Choose again/);
  x.chzDone = null; x.chz = null;
  a.match(x.vChoose(), /Step 1 of 3/, "and again from the top, last time's answers selected");
  a.equal(x.chz.a.goal, "endurance");
});

/* A move for every week (3.108). Asked 2026-11-15, after the coach had to say no: "In my
   next cycle (Fighter) can you move the Friday E session to Saturday and the Saturday SE
   session to Friday?" Move had only ever done one week. Now it does every training week
   of the program, or of the one lined up, which keeps it until it starts. */
test("a session moved for every week, in this program and in the one lined up", () => {
  const x = blackApp("2026-11-18");
  x.plan.stempl = "fighter"; x.plan.cproto = "green"; x.bump();
  const kinds = (m) => [0, 1, 2, 3, 4, 5, 6].map((d) => x.dayPlans(x.addDays(m, d)).map((p) => p.t === "se" ? "SE" : p.t === "hic" ? p.fmt : p.t === "lift" ? "L" : "").join("+"));
  // Green lays out a HIC week and an E week differently, so the SE is not on the same
  // weekday every week. A move is by session, so the same session moves every week.
  const [w1, w2] = [kinds("2026-11-23"), kinds("2026-11-30")];
  const keyOf = (m, t) => x.slotKey(m, kinds(m).indexOf(t));
  a.equal(keyOf("2026-11-23", "SE"), keyOf("2026-11-30", "SE"), "the SE is one session");
  const se = keyOf("2026-11-23", "SE");
  a.ok(x.setStanding("2026-11-23", se, 4));
  for (const m of ["2026-11-23", "2026-11-30", "2026-12-07"]) a.match(kinds(m)[4], /SE/, `${m}: the SE is on Friday`);
  a.deepEqual(kinds("2026-11-16").filter(Boolean).length, w1.filter(Boolean).length, "a week before it keeps its layout");
  const d = x.dayPlans("2026-11-27").find((p) => p.t === "se");
  a.ok(d.standing && !d.moved, "the week's layout, not a one-off move");
  // The Move sheet offers it, with the week's own warnings.
  x.sel = "2026-11-27"; x.view = "today"; x.moveOpen = true; x.moveAll = true;
  let h = x.vToday();
  a.match(h, new RegExp(`data-act="movestd" data-k="${se}"`)); a.match(h, /Put every week back/);
  a.ok(x.clearStanding("2026-11-30"));
  a.deepEqual(kinds("2026-11-30"), w2, "put back from a week on");
  a.match(kinds("2026-11-23")[4], /SE/, "and not before it");

  // The next program, before it starts: kept on its queue item, applied from its start.
  x.plan.weekOrder = []; x.bump();
  x.chzOpen("next"); x.chz.full = true; x.chzSet("goal", "endurance"); x.chzSet("days", "2"); x.chz.start = "2026-12-07";
  a.ok(x.chzSchedule());
  // Its first training week: Base Building, if it comes first, keeps the book's layout.
  const fut = (m) => x.withFuture(m, () => kinds(m));
  let st = x.plan.nextPrograms[0].start;
  while (x.withFuture(st, () => x.weekOf(st).kind) !== "cycle") st = x.addDays(st, 7);
  const nk = x.withFuture(st, () => x.slotKey(st, fut(st).indexOf("SE")));
  x.sel = x.addDays(st, fut(st).indexOf("SE"));
  a.ok(x.withFuture(x.sel, () => x.moveStdOk(x.sel)), "Move is offered on a lined-up week");
  a.match(x.vToday(), /data-act="move"/);
  x.setStandingNext(nk, 4);
  a.deepEqual(x.plan.nextPrograms[0].weekOrder, { [nk]: 4 });
  for (const m of [st, x.addDays(st, 7)]) a.match(fut(m)[4], /SE/, "every week of it");
  a.deepEqual(kinds("2026-11-30"), w2, "the program you are on is untouched");
  x.setStandingNext(null, "all"); a.deepEqual(x.plan.nextPrograms[0].weekOrder, {});
});
