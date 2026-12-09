// The UI pass of 3.71, through the real DOM: the find boxes on Setup and the Guide, the
// Status fold for cards with nothing to show, the Start session button on the week line,
// and the stylesheet's floors for type and touch targets.
const { test } = require("node:test");
const a = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { loadDom } = require("./dom.js");

const root = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(root, "public", "app.css"), "utf8");
const html = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");

function ready({ now = "2026-10-19", maxes = true } = {}) {
  const x = loadDom({ now });
  x.plan.startMonday = "2026-09-07"; x.plan.bridge = false; x.plan.onboarded = true;
  if (maxes) Object.assign(x.plan.maxes, { squat: 300, bench: 200, pull: 180, ohp: 135, dead: 400 });
  x.bump(); x.render();
  return x;
}
const type = (x, el, v) => { el.value = v; x.fire(el, "input") };

test("the stylesheet has no type under 10px, and small buttons reach 44px", () => {
  // The floor was 12px until 3.72. The instrument-panel labels are set in B612 Mono,
  // a face designed for legibility at small sizes on cockpit displays, and sit at 10px;
  // gym mode lifts them. Anything under 10px is still a mistake.
  a.equal((css.match(/font-size:\s*(\d+(\.\d+)?)px/g) || []).filter((m) => parseFloat(m.replace(/[^\d.]/g, "")) < 10).length, 0, "10px is the floor");
  a.match(css, /^\.btn\.sm\{[^}]*min-height:44px/m, "the small button meets the 44pt target");
  a.match(css, /\[data-gym="1"\] \.day \.dn[^{]*\{font-size:13px\}/, "gym mode lifts the day-strip labels");
  a.match(css, /input\[type=search\]/, "the find box is styled with the other inputs");
});

test("the header menus are labelled with the attribute browsers actually read", () => {
  a.equal((html.match(/aria-labeledby/g) || []).length, 0, "no misspelled attribute");
  a.ok(html.includes('id="acct-m" class="acct-m" hidden role="menu" aria-labelledby="acct"'), "the account menu is labelled by its button");
  a.ok(html.includes('aria-labelledby="tmr-b"'), "and so is the timer menu");
});

test("Find a setting keeps only the cards that mention the word, and opens their section", () => {
  const x = ready();
  x.view = "setup"; x.render();
  const before = x.$$("#main .setup-sec").length;
  a.ok(before >= 5, `Setup has its sections: ${before}`);
  const box = x.$("#setup-find");
  a.ok(box, "the box is at the top of Setup");
  a.equal(box.type, "search");

  type(x, box, "calendar");
  const secs = x.$$("#main .setup-sec");
  a.ok(secs.length < before, `fewer sections: ${secs.length} of ${before}`);
  for (const s of secs) a.ok(s.hasAttribute("open"), `${s.dataset.sec} is opened for the result`);
  const heads = x.$$("#main .setup-sec h2").map((h) => h.textContent);
  a.ok(heads.includes("Calendar feed"), `Calendar feed is among ${heads}`);
  a.ok(!heads.includes("Maxes"), "Maxes is not");
  a.match(x.$("#main .setup-sec summary").textContent, /found/, "the summary says these are hits");
  a.equal(x.$("#setup-find").value, "calendar", "the field keeps what was typed across the render");
  a.ok(x.$('#main [data-act="findclear"]'), "and offers to clear");

  type(x, box, "zzzxq");
  a.equal(x.$$("#main .setup-sec").length, 0);
  a.match(x.$("#main").textContent, /No setting mentions “zzzxq”/);

  x.fire(x.$('#main [data-act="findclear"]'), "click");
  a.equal(x.$("#setup-find").value, "");
  a.equal(x.$$("#main .setup-sec").length, before, "clearing brings everything back");
  a.ok(x.$("#main #account"), "the account card is never filtered");
});

test("the Guide's box keeps the cards that match and opens what they fold away", () => {
  const x = ready();
  x.view = "guide"; x.render();
  const all = x.$$("#main .card").length;
  const closed = x.$$("#main details:not([open])").length;
  a.ok(closed > 10, `the guide folds most of itself: ${closed} closed disclosures`);
  type(x, x.$("#guide-find"), "pull-up");
  const hits = x.$$("#main .card").length;
  a.ok(hits > 0 && hits < all, `${hits} of ${all} cards mention pull-ups`);
  a.equal(x.$$("#main details:not([open])").length, 0, "every disclosure in a hit is open");
  for (const c of x.$$("#main .card")) a.match(c.textContent.toLowerCase(), /pull-up/);
});

test("Status folds the cards that have nothing to show into one, and lets them back as data arrives", () => {
  const x = ready();
  x.view = "status"; x.render();
  const heads = () => x.$$("#main .card h3").map((h) => h.textContent);
  a.ok(heads().includes("Not tracking yet"), `the fold is there: ${heads()}`);
  for (const gone of ["Macros", "Bodyweight", "Energy and composition", "Pull-ups", "Personal records"]) {
    a.ok(!heads().includes(gone), `${gone} is not its own card while empty`);
  }
  const fold = x.$$("#main .card").find((c) => /Not tracking yet/.test(c.textContent));
  a.match(fold.textContent, /Macros.*Bodyweight.*Energy and composition.*Pull-ups.*Personal records/s, "listed in the order the cards would have come");
  a.match(fold.textContent, /daily check-in/, "each says where the data comes from");
  a.ok(heads().includes("Strength"), "cards with something to show are untouched");

  // One weigh-in: Bodyweight has a partial card of its own again, and leaves the fold.
  x.seed({ "2026-10-18": { date: "2026-10-18", checkin: { bw: 185 } } });
  x.render();
  a.ok(heads().includes("Bodyweight"), "a weigh-in brings the card back");
  a.doesNotMatch(x.$$("#main .card").find((c) => /Not tracking yet/.test(c.textContent)).textContent, /Bodyweight/);
});

test("a card that is empty outside Status still renders as itself", () => {
  const x = ready();
  x.view = "history"; x.render();
  a.match(x.prBoard(), /<h3>Personal records<\/h3>/, "called from anywhere else it is the usual card");
});

test("Start session is at the top of today's lifting day, on the brief, and only then", () => {
  // 3.71 put it on the week line; 3.73's session brief is the first thing on the screen
  // and carries it instead. The week line keeps Move….
  const x = ready({ now: "2026-10-19" });   // Monday: Operator day 1
  const line = x.$("#main .wkline");
  a.ok(line, "the week line is drawn");
  a.ok(line.querySelector('[data-act="move"]'), "Move… is on the week line");
  const btn = x.$('#main .brief [data-act="lsstart"]');
  a.ok(btn, "Start session sits on the brief");
  a.equal(btn.textContent, "Start session");
  const html = x.$("#main").innerHTML;
  a.ok(html.indexOf('class="brief"') < html.indexOf('class="lift-pane"'), "which comes before the lifts");
  a.ok(html.indexOf('class="brief"') < html.indexOf("Warm-up"), "and before the warm-up");

  x.fire(btn, "click");
  a.ok(x.ls && x.ls.date === "2026-10-19", "the tap opens session mode for today");

  const y = ready({ now: "2026-10-25" });   // Sunday: off
  a.equal(y.$('#main [data-act="lsstart"]'), null, "a rest day has no session to start");
  const z = ready({ now: "2026-10-19" });
  z.sel = "2026-10-21"; z.render();           // Wednesday, looked at from Monday
  a.equal(z.$('#main [data-act="lsstart"]'), null, "not for a day that is not today");
});

test("a panel or bar that covers the app is opaque in every state", () => {
  // 3.76. The timer's work, easy and paused states borrowed the chip tints, which are
  // the tone over transparent. On a full-screen panel that let the whole app show
  // through: "basically translucent, very distracting". The covering layers take the
  // same tint mixed over the page color instead. Chips and banners keep the sheer tint.
  a.match(css, /--red-panel:color-mix\(in srgb, var\(--red\) \d+%, var\(--bg\)\)/, "the panel tints are mixed over the page background");
  const covers = ["#iv", "#gd", "#rest", "#gt"];
  for (const id of covers) {
    const rules = css.match(new RegExp(`^${id.replace("#", "\\#")}(\\.[\\w-]+)?\\{[^}]*\\}`, "gm")) || [];
    a.ok(rules.length, `${id} has rules`);
    for (const r of rules) {
      a.doesNotMatch(r, /var\(--(red|green|yellow|accent)-bg\)/, `${r} is a sheer tint over the app`);
      a.doesNotMatch(r, /transparent/, `${r} is transparent`);
    }
  }
  a.match(css, /^#iv\.work\{background:var\(--red-panel\)\}/m);
  a.match(css, /^#iv\.paused\{background:var\(--yellow-panel\)\}/m);
  a.match(css, /^#gd\.rest\{background:var\(--green-panel\)\}/m);
});

test("Today puts ambient cards in a collapsible digest above the session brief", () => {
  const x = ready({ now: "2026-10-19" });
  const dig = x.$('#main details.digest[data-px="today-digest"]');
  a.ok(dig, "the collapsible digest is rendered");
  a.equal(dig.hasAttribute("open"), false, "starts collapsed so the brief sits near the top");
  a.match(dig.querySelector("summary").textContent, /Daily digest/);
  a.match(dig.querySelector("summary").textContent, /Check-in/);
  a.match(dig.querySelector(".digest-body").textContent, /Daily check-in/);
  a.match(dig.querySelector(".digest-body").textContent, /What matters today/);
  a.match(dig.querySelector(".digest-body").textContent, /Weekly check-in/);
  // Brief sits outside and right below the digest.
  a.equal(dig.querySelector(".brief"), null, "session brief is not folded inside the digest");
  const html = x.$("#main").innerHTML;
  a.ok(html.indexOf('class="wkline"') < html.indexOf('class="digest"'), "digest follows week line");
  a.ok(html.indexOf('class="digest"') < html.indexOf('class="brief"'), "brief sits immediately after the digest");
  // Opening it stays open across renders via openPx.
  dig.open = true; x.fire(dig, "toggle");
  a.ok(x.openPx.has("today-digest"), "toggle records state in openPx");
  x.render();
  a.equal(x.$('#main details.digest[data-px="today-digest"]').hasAttribute("open"), true, "stays open on re-render");
  // Empty ambient state (future non-training day with no notes/supps) omits the digest cleanly.
  x.sel = "2026-10-25"; x.render();
  a.equal(x.$('#main details.digest'), null, "no empty digest box when nothing is ambient");
});

test("Test and 5RM days open on one session brief with a single Start session button", () => {
  const probe = ready({ now: "2026-10-19" });
  probe.plan.testEvery = 2; probe.bump();
  const tw = probe.weeks().find((w) => w.kind === "test");
  a.ok(tw, "a retest week is scheduled");
  let testDay = null;
  for (let i = 0; i < 7 && !testDay; i++) {
    const d = probe.addDays(tw.monday, i);
    const t = probe.dayPlan(d).t;
    if (t === "test" || t === "rm5") testDay = d;
  }
  a.ok(testDay, "retest week includes a test/rm5 day");
  const y = ready({ now: testDay });
  y.plan.testEvery = 2; y.bump(); y.render();
  const brief = y.$("#main .brief");
  a.ok(brief, "renders a session brief on test/5RM days");
  a.equal(y.$$('#main [data-act="lsstart"]').length, 1, "only one Start session button on the page");
  a.equal(y.$('#main .wkline [data-act="lsstart"]'), null, "none duplicated on the week line");
  a.ok(brief.querySelector('[data-act="lsstart"]'), "Start session sits on the brief");
});

test("Coach folds intro when turns exist and collapses earlier days", () => {
  const x = ready({ now: "2026-10-22" });
  x.coach.loaded = true;
  x.coach.turns = [
    { id: "t1", asked_at: new Date("2026-10-20T12:00:00").getTime(), question: "First day question?", answer: "First answer.", cites: [] },
    { id: "t2", asked_at: new Date("2026-10-22T12:00:00").getTime(), question: "Today question?", answer: "Today answer.", cites: [] },
  ];
  x.view = "coach"; x.render();
  a.ok(x.$('#main details[data-px="coach-about"]'), "library disclaimer collapses once conversation exists");
  a.ok(x.$('#main [data-act="coachjump"]'), "quick Ask jump button is shown at top");
  const earlier = x.$('#main details.coach-day[data-px="cday-2026-10-20"]');
  a.ok(earlier, "earlier day is grouped in a collapsible details block");
  a.equal(earlier.hasAttribute("open"), false, "earlier day starts collapsed");
  a.match(earlier.querySelector("summary").textContent, /1 question/);
  a.match(x.$("#main").innerHTML, /Today question\?/);
});

test("History filters by section and Status links jump straight to a History section", () => {
  const x = ready({ now: "2026-10-22" });
  x.view = "status"; x.render();
  const maxLink = x.$('#main [data-act="histgo"][data-sec="maxes"]');
  a.ok(maxLink, "Status Strength card links straight to Maxes in History");
  x.fire(maxLink, "click");
  a.equal(x.view, "history");
  a.equal(x.$('#main [data-act="histsec"][data-v="maxes"]').getAttribute("aria-selected"), "true");
  a.match(x.$("#main").textContent, /Maxes by cycle/);
  a.doesNotMatch(x.$("#main").textContent, /Recent sessions/, "only the chosen section renders");
  // Switching back to All shows every section again.
  x.fire(x.$('#main [data-act="histsec"][data-v="all"]'), "click");
  a.match(x.$("#main").textContent, /Recent sessions/);
  a.match(x.$("#main").textContent, /Maxes by cycle/);
});


