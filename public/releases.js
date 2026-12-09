// Release notes for the What's new page. Newest first.
// One entry per release, and a release is what went out in one deploy run. Once an entry
// has shipped it is history: never add to it, start a new one and bump the minor version.
// Rewording a shipped entry is allowed, since the facts are what is history, not the prose.
// Keep it spoken-aloud plain: contractions, few dashes, no neat closing aphorism per bullet.
// package.json's version has to match the top entry (a test enforces it, and the deploy
// tag carries it), so the two move together.
const RELEASES=[
  {v:'3.130',date:'2026-12-09',title:"Cleaner Coach threads, History filters and test-day briefs",items:[
    "Coach now folds the book list away once you've started talking, marks your questions apart from answers, tucks earlier days behind a tap and adds an Ask button at the top to jump straight to the reply box.",
    "Test and 5RM days now open with the same session brief as lifting days, showing your target weights and one Start session button instead of two.",
    "History now has section tabs across the top so you can jump straight to Maxes, Recovery, Conditioning, Jumps or Recent sessions, and Status's History links take you right to the section you tapped.",
  ]},
  {v:'3.129',date:'2026-12-09',title:"Five-tab bar and Today’s workout up front",items:[
    "The bottom bar now holds five tabs — Today, Status, Plan, History and Coach — so everything fits on a phone without sideways scrolling. Choose program, Profile and settings, Guide and Admin moved into the top-right account menu.",
    "Today now folds ambient cards like your coach note, check-in, weekly summary, focus aims and daily supplements into a single Daily digest bar above the session brief. Tap it to expand or collapse, and the session brief and Start button stay right near the top.",
  ]},
  {v:'3.128',date:'2026-12-09',title:"Complete account removal and accurate audit log",items:[
    "Fixed: clearing an account from the admin screen now removes that user's coach history, plan fills, weekly debriefs, daily coach notes and bug reports along with their training log, backups, calendar feed and alerts.",
    "Fixed: the audit log in the admin screen now labels backup restores and exercise catalog edits as what they are instead of showing every non-removal entry as an export.",
  ]},
  {v:'3.127',date:'2026-12-07',title:"Coach replies with their buttons",items:[
    "Fixed: when the coach wrote a draft before its final reply, the draft showed with the raw reply pasted under it and the suggestions' Apply buttons were missing. The app now finds the reply and shows it with its buttons.",
  ]},
  {v:'3.126',date:'2026-12-07',title:"One-off sessions from the coach",items:[
    "The coach can now suggest a one-off session for an empty day in the week ahead, such as easy aerobic work in a week off or between plans. Tap Apply and it appears on that day, marked From your coach.",
    "It can hold lifts at a percentage of your max, the app's conditioning sessions, and written items like a Leg Blaster. Remove on the card or Undo takes it away.",
    "It only goes on a day with nothing scheduled, and if a session is later moved onto that day, the session wins.",
  ]},
  {v:'3.125',date:'2026-12-07',title:"A new coach plan replaces the old one",items:[
    "When you make a coach-built plan active and an earlier one is already lined up, the new plan now replaces it unless you choose Run both. Before, the earlier plan stayed lined up and ran after the new one.",
    "Book and MTI programs lined up after it are still yours to keep or clear, as before.",
  ]},
  {v:'3.124',date:'2026-12-07',title:"Swapping a lift in a plan that has not started",items:[
    "Fixed: on a coach-built plan lined up to start later, choosing Every Friday or Whole plan on the lift card put the day back to the main lift. The change was going to the program running now instead of the plan lined up. It now goes into the lined-up plan, and the day keeps the variant you picked.",
  ]},
  {v:'3.123',date:'2026-12-07',title:"Swap a lift across your coach-built plan",items:[
    "On a coach-built plan, pick a variant under This session on the lift card, then choose how far it goes under This plan: today, every one of that weekday, or the whole plan.",
    "Setup has a new Your coach-built plan card listing each lift by the weekdays it falls on, with a variant for each. It works on a plan that is lined up too, so you can make the change before it starts.",
    "The weight is scaled from the main lift's max, so your max and the retest stay on the main lift. Weeks already trained stay as they were. Variants only: for a different lift, ask the coach to revise the plan.",
  ]},
  {v:'3.122',date:'2026-12-07',title:"The coach can read the plan it built",items:[
    "Fixed: the coach chat could not see a plan it had built for you. It was told only the current program's template and the next seven days, so a coach-built plan lined up for next Monday was invisible, and it answered from the program being replaced.",
    "Now it reads your current program by name, a coach-built plan week by week (running or lined up, with the demands it was built for), and everything lined up after it with start dates.",
    "When a lined-up plan starts within the next seven days, the week ahead the coach sees shows that plan's days, not the program it replaces.",
  ]},
  {v:'3.121',date:'2026-12-07',title:"Your plan starts from what your goal demands",items:[
    "Before it writes a single day, the coach now works out what your goal asks of your body. For a trip in the mountains it reads how the activity is actually done: hours on foot, vertical gain, pack weight, terrain, the technical moves. It draws on Freedom of the Hills, the Army's mountaineering and survival manuals and the other books.",
    "The draft opens with \"What your goal asks of you\": three to six demands, each with the reason and the page. The plan is built to train every one, most of all the ones you are furthest from.",
    "Skills you learn rather than train, like avalanche rescue, crevasse rescue and navigation, are not in the plan. The coach says when one needs a course or practice.",
  ]},
  {v:'3.120',date:'2026-12-07',title:"The coach knows the mountains",items:[
    "Five more books in the coach's library: Mountaineering: The Freedom of the Hills, Bruce Tremper's Staying Alive in Avalanche Terrain, NOLS Wilderness Medicine, and the US Army's Military Mountaineering (2025) and Survival manuals.",
    "Ask about backcountry skiing, mountaineering, hiking, camping, navigation, glacier travel, avalanches, cold weather, first aid or survival, and the coach answers from the books with the page.",
    "Two limits it keeps: it never decides whether a slope, route or day is safe. It explains how to judge one and sends you to the avalanche forecast and a course. And it is not a doctor: it says what the book says to do until help arrives, and when to call for it.",
  ]},
  {v:'3.119',date:'2026-12-07',title:"Discarding a coach draft discards it",items:[
    "Fixed: after Discard this draft, opening Have the coach build my plan again brought the discarded draft back. The app was collecting the coach's last plan as though your connection had dropped. Once a draft is discarded or made active, it stays gone.",
  ]},
  {v:'3.118',date:'2026-12-07',title:"Start a coach plan when you choose",items:[
    "When you make a coach-built plan active, the coach now asks when you want to start: right away, next Monday, when your current program ends, or on a date you pick.",
    "Right away replaces your current program this week; it is kept in your history. Next Monday or a date of your own lets your current program run until then and stops it there. When it ends replaces nothing.",
    "If other programs are lined up after it, keep them after the coach's plan or clear them.",
    "Fixed: a coach-built plan lined up to start later was dropped from the queue and never started.",
  ]},
  {v:'3.117',date:'2026-12-07',title:"The coach reviews your plan every week",items:[
    "On a plan the coach built for you, the first time you open Today in a new week, the coach reads last week against the plan: what you did and missed, how your sets moved, your sleep, soreness and stress.",
    "When your log gives a reason, it adjusts the next two weeks itself: lighter where sets ground out, trimmed after poor sleep, a missed session moved rather than piled on. A good week changes nothing.",
    "The review lists every change, the days already behind you stay as they were, and Undo these changes puts the plan back.",
    "On a Tactical Barbell or MTI program, nothing changes: the Monday debrief still only suggests, and any change is yours to make.",
  ]},
  {v:'3.116',date:'2026-12-07',title:"The coach knows every MTI plan",items:[
    "All 614 plans on Mountain Tactical Institute's member site are now in the coach's library, with every week's days as written: the Operator Sessions, the Greek Hero, Pirate and Virtue series, selection, school and fitness-test plans, and run, ruck, strength and mountain plans.",
    "Ask the coach about one, or how a plan trains for an event, and it answers from the plan itself, naming the plan and week. A coach-built plan can use one as its template.",
  ]},
  {v:'3.115',date:'2026-12-07',title:"The coach reads Steve House",items:[
    "Three books by the alpinist Steve House are now in the coach's library: Training for the New Alpinism, Training for the Uphill Athlete and Beyond the Mountain. Ask about building an aerobic base, the aerobic threshold, training zones, muscular endurance, or training for a climb, a mountain race or a ski tour, and it answers from the books with the page.",
    "Tactical Barbell still decides your program. Where House's training books differ from it, the coach says so rather than quietly switching.",
    "Beyond the Mountain is House's climbing memoir, so the coach uses it for perspective, not prescriptions, and it can turn up in your daily message.",
    "A coach-built plan can draw on the two training books for mountain and endurance goals.",
  ]},
  {v:'3.114',date:'2026-12-07',title:"Coach plans arrive however long they take",items:[
    "Fixed: on a phone the connection to the coach is cut after about two minutes, and a full plan can take longer, so drafting a plan still failed. The coach was finishing anyway. Now, if the connection drops, the app waits and collects the plan as soon as it's done.",
    "If you closed the app while the coach was writing, opening your draft picks up anything it finished in the last half hour.",
  ]},
  {v:'3.113',date:'2026-12-07',title:"Coach plans finish on the phone",items:[
    "Fixed: asking the coach to draft a plan could fail on a phone with \u201cThat did not go through\u201d while it was still writing. The connection is now kept open the whole time.",
    "If a connection does drop, the message says so and how long it waited, and trying again sends your answers once. An answer you typed yourself stays in its box.",
  ]},
  {v:'3.112',date:'2026-12-07',title:"The coach builds your plan, and a word each day",items:[
    "Choose has a new option beside the books' programs: Have the coach build my plan. Say what you're training for in your own words. The coach asks what it needs, reads Tactical Barbell, Westside and MTI, and drafts a plan day by day. You read it week by week, tell it what to change, and nothing is scheduled until you make it active.",
    "A coach-built plan runs like any program: barbell lifts as a percentage of your max, with the weight, plates, set ticks and rest timer; the app's conditioning sessions with their timers; and anything else as an item you tick off. If a book program already fits, the coach says so instead of writing a copy of it.",
    "A movement the app keeps no max for, like a power clean or a trap bar deadlift, is still a percentage: enter the max you know, or its first session is a test that finds it.",
    "A message from your coach is at the top of Today each morning: a few lines on what today is for, something you've done lately, or how far off your goal is, sometimes with a quote from history to go with it. It doesn't count against your coach questions, and Setup can turn it off.",
    "Fixed: turning off the weekly debrief in Setup no longer turns itself back on when a new program starts.",
  ]},
  {v:'3.111',date:'2026-12-07',title:"The coach reads Westside",items:[
    "Louie Simmons's Westside Barbell Book of Methods is now in the coach's library, next to the four Tactical Barbell books. Ask it why a lift stalls, what a special exercise is for, or how box squats, speed work, bands and chains work, and it answers from the book with the page.",
    "Westside is a powerlifting system, so the coach uses it for ideas and explanations, not to rewrite your program. Where it and Tactical Barbell disagree about your training, it goes with Tactical Barbell and tells you Westside says otherwise.",
  ]},
  {v:'3.110',date:'2026-11-21',title:"Heavier sets reach next cycle",items:[
    "A heavier set logged after you've fed results forward now moves next cycle's max too, so Status and the weights you train on show your best attempt, not the first one.",
    "The same goes for changing a result's weight or reps afterwards. A max you typed in yourself stays as you set it.",
  ]},
  {v:'3.109',date:'2026-11-18',title:"Heavier sets on test day",items:[
    "Once a test set is logged, + Heavier set lets you go up one plate jump and try again, on the day's card and in session mode. It's there for days the bar moved fast and your form held, not something the week asks for.",
    "Session mode keeps the card up after you save a test, so you can choose. Going heavier starts a five-minute rest and puts the new set straight after the one you just did.",
    "Your best attempt is the result: it's what Feed results forward, Save as my maxes and Records use. Missed one? Enter 0 reps and the number you already earned stands.",
  ]},
  {v:'3.108',date:'2026-11-15',title:"Move a session for every week",items:[
    "Move… on a training week now asks: This week only, or Every week. Every week puts that session on that day in every training week of the program from here on.",
    "It works on the program lined up next too, before it starts. Open one of its training days on the calendar, tap Move…, and the move goes with it.",
    "It moves the session, not the weekday, so on Green the SE stays where you put it in both HIC and E weeks. To swap two days, move one, then the other.",
    "Test, deload and Base Building weeks keep their own layout. Put every week back undoes it from that week on.",
  ]},
  {v:'3.107',date:'2026-11-15',title:"A Choose tab",items:[
    "The program chooser has its own tab, Choose, between Plan and History.",
    "It asks one thing at a time with big buttons: what you're training for, how many days you can lift, then a few quick ones. Your last answers come back selected.",
    "The last screen shows the books' pick, when it starts, and one button to schedule it. Why this, the conditioning sessions, the other path and anything else that fits are folded underneath.",
    "Setup's Help me choose and Change program now buttons, Add in Your year, and Today's card all open the tab.",
  ]},
  {v:'3.106',date:'2026-11-15',title:"Swaps for your goal",items:[
    "Once you've written what you're training for, Suggest swaps for my goal asks the coach for up to three changes to your conditioning sessions, like hills for a ski tour or a loaded E for a big hiking trip.",
    "Each swap quotes your goal and says why. The app keeps only sessions you have the kit for, swaps like for like, and keeps the mix of kinds.",
    "Take them one at a time, in the chooser before the program starts or in Setup on the sessions you're running now. Undo puts one back.",
  ]},
  {v:'3.105',date:'2026-11-15',title:"The chooser picks your sessions",items:[
    "A pick on Black or Green now comes with its conditioning sessions: two or three HICs and an E session, chosen by the book's rules from your goal and the kit you have. They're shown on the pick and start with the program.",
    "Green uses them too. Your E session runs on the E days, and the cluster takes turns on the every-other-week HIC. Weeks before the cluster joined keep the sessions they had.",
    "The weekly check-in asks how the week's conditioning felt: too easy, about right or too hard.",
    "From that and what you log, Today suggests changes for you to take or put off. You'll see a swap once you've done a session's Advanced version. Two weeks of too hard suggests an E on Black's third day. Two weeks of too easy suggests going back to a HIC on that day, or trying an Advanced version.",
  ]},
  {v:'3.104',date:'2026-11-15',title:"One button to schedule it",items:[
    "The chooser now has one button pinned at the bottom of the screen that schedules what it picked: Schedule it from your date, Add it to your year, or Switch to it. Changing answers only changes the pick. Nothing goes on the calendar until you tap it.",
    "After you tap it, Setup tells you what was scheduled and when, with See it on the calendar, which opens the calendar on that month.",
    "The week-off warning in Your year now counts the block it's on, so it no longer says 3 weeks about a 21-week block.",
  ]},
  {v:'3.103',date:'2026-11-15',title:"Pick your own start date",items:[
    "When you line up what's next, you can pick a date as well as when the cycle ends or after the retest. Any week from next week on works, and it starts on that week's Monday.",
    "Pick a date before the handover and the screen tells you the program you're on stops there without its retest. Pick one after and it carries on with more cycles until then.",
    "Start the plan in Your year and in Plan a year from a goal take a date too, and the goal plan counts its weeks from it.",
  ]},
  {v:'3.102',date:'2026-11-15',title:"Start the chooser over",items:[
    "Put the wrong thing in the chooser? Start over clears your goal and puts every answer back to its usual value, and the chooser forgets your last answers so they don't come back next time. The goal saved in Setup goes too if the chooser put it there.",
  ]},
  {v:'3.101',date:'2026-11-15',title:"The chooser, in the Guide",items:[
    "The Guide has a new section, Choosing a program. It covers where the chooser is, describing your goal and what the tags mean, every question, how the books pick for each kind of answer with the pages, what's next and when it starts, changing program now, Your year, the week off, and planning a year from a goal.",
  ]},
  {v:'3.100',date:'2026-11-15',title:"Say what you're training for",items:[
    "The program chooser starts with a box: what are you training for? Write it your way, like a backcountry ski trip in March or a week of big hiking days this summer, and tap Fill these in from my goal.",
    "The coach reads it and fills in the questions. Each answer it took from you says so and quotes your words. The rest are marked Assumed, and anything you tap yourself is marked You set this and stays as you set it. The program is still picked by the books from those answers, with the pages cited.",
    "Give it a date and it offers to plan your year back from it, the same as Plan a year from a goal. Your goal is saved too, so the coach knows it.",
    "It uses one of your coach calls for the month. Without the coach, or if you tap Answer the questions myself, the chooser is just the questions.",
  ]},
  {v:'3.99',date:'2026-11-15',title:"Lined up means scheduled",items:[
    "A program you line up now shows in the Plan and the calendar from the week it starts. Line up Fighter with Green and the weeks after the handover show Base Building and Green, not more of what you're on. Open one of those days and you see it as it will be.",
    "It starts by itself on that Monday, the first time you open the app that week. Your current program is archived with everything in it and your maxes carry over. Today tells you when it's coming in the last week, and Put it off a week moves it, and the rest of your year, back a week.",
    "Those future weeks can't be moved or changed from the Plan until they start. Change what's lined up in Setup, under Programs.",
  ]},
  {v:'3.98',date:'2026-11-15',title:"Start your year when the cycle ends",items:[
    "Your year and Plan a year from a goal can now start when the cycle you're on ends, not just after the retest. Pick one under Start the plan, and every block after it moves with it.",
    "Planning from a goal counts its weeks from whichever you pick, so ending the cycle early gives you more room before the date. The catch, which the screen says too: the block you're on isn't retested, so the plan starts from the maxes you have then.",
  ]},
  {v:'3.97',date:'2026-11-15',title:"What's next, on Today",items:[
    "In your program's last week, Today shows what comes next. If you've lined something up, start it from there: tap Start, then tap again to confirm. Your maxes carry over and the rest of your year moves along with it.",
    "Nothing lined up yet? Today offers the books' next step to line up, or opens the chooser for something else. If you do nothing, your program just carries on with another cycle.",
    "Not yet hides it until next week. To change what's lined up, or start with a bridge week and a retest, go to Setup, under Programs.",
  ]},
  {v:'3.96',date:'2026-11-15',title:"A running plan",items:[
    "New conditioning protocol: MTI running, Mountain Tactical Institute's Running Improvement Plan. Fifteen weeks in three blocks: a 1.5-mile test and 800 m repeats, a 3-mile test and 1-mile repeats, then a 6-mile test and 2-mile repeats, with two easy distance runs a week growing from 3 miles to 12.",
    "Start at week 1 if you're new to running, week 6 with some running behind you, or week 11 if you're experienced. That's MTI's own advice, and you set it in Setup → Program. Run it with Fighter: its two lifting days take the place of MTI's strength days.",
    "Paced from your own times. Log a test and every repeat and easy run after it gets a target time from MTI's Running Calculator. Test again and the paces move with you. The interval timer counts the day's repeats.",
    "The chooser has a Running goal, and Plan a year has a race: Base Building, then the plan from week 6, ending on race day. If time is short, it starts at week 11.",
    "MTI doesn't publish the plan's day-by-day sessions, so how many repeats, which weeks test, and the 5-minute rest are the app's own. The Guide says so.",
  ]},
  {v:'3.95',date:'2026-11-15',title:"Plan your year",items:[
    "Setup → Programs now shows Your year: the program you're on, then everything lined up after it, each with its dates and length. Tap a block to move it, change how many cycles it runs before its retest, add a block after it, or remove it.",
    "Plan a year from a goal: say what the year is for (selection or a test, putting on size, or getting stronger) and the date. The planner works the books' sequence back from that date: TB II's 8 weeks of Base Building then 9 of Black, or TB III's Mass Base Building, General Mass, then Specificity. Blocks of what the books suggest after your current program fill the weeks before it.",
    "If the date is too close for the whole sequence, it shortens it and tells you what it left out. If it's too close for even the shortest version, it says so.",
    "A week off every few months, as TB I has it: any block that comes after more than 18 weeks without one gets a note and an Add a week off button. A week off lined up before a program becomes that program's first week.",
    "Adding a block offers the books' next step first, a week off, or the chooser's questions.",
    "Only the first block is lined up for real. When it starts, the next one is set to start when it ends, and the rest follow.",
  ]},
  {v:'3.94',date:'2026-11-15',title:"Help choosing your program",items:[
    "Welcome setup now opens its Program step on a Help me choose sheet. Eight quick questions, each already set to the most common answer, and the books' pick shows below with the page behind every reason. Tap Use this and it's selected for you; the full lists are still there underneath.",
    "If you're new to the barbell you get two choices side by side: TB I's own beginner path and StrongLifts, each with what it asks of you.",
    "TB I's beginner path runs Operator in 9-week blocks, the six-week wave and then its first three weeks again, before each retest, the way the book has it. Once your bench reaches 260 lb and your squat 300, the books suggest moving to Zulu.",
    "On Black, setup also picks your starting conditioning cluster and E session from your main conditioning tool.",
    "In Programs, Help me choose what's next lines up the next program. It can start when the cycle you're in ends, or after your retest, which is the book's point to change. It shows on the Programs card, with a Start it button in its last week.",
    "Change program now shows the books' reasons to finish the block first, then asks what's changed: a back that needs a break, a new schedule, or an event moved up each get the program the books have for it.",
    "Starting a new program no longer drops your goals, your conditioning cluster and E session, or your kit list.",
  ]},
  {v:'3.93',date:'2026-11-15',title:"A cluster suggested from your kit",items:[
    "The conditioning cluster card in Setup has a Suggest a cluster button. Tick what you've got to train with, a kettlebell, a heavy bag, a hill, room to run, and it picks two or three of the book's sessions plus an E session you can actually do.",
    "The picks follow Tactical Barbell II: a mix of aerobic/anaerobic and general conditioning, nothing from the power sessions, and sessions with an Advanced version first, so the book's swap rule has something to aim for. Every reason shows its page.",
    "If you never fill in the list, it goes by your main conditioning tool, so a rower gets rower-friendly sessions.",
    "Starting a new program now says what the books suggest coming next: Zulu once TB I's beginner path has done its job, Specificity after a General Mass block, or the same template again with new maxes.",
    "Operator's and Zulu's descriptions now match TB I: Zulu is the book's main template, and Operator is its minimalist one and its starting point for beginners.",
  ]},
  {v:'3.92',date:'2026-11-13',title:"The cycle review waits for your last lift",items:[
    "The end-of-cycle review used to show up on Friday of week 6 whether or not you'd lifted yet, so moving that session to Saturday brought the review in a day early. Now it waits until the cycle's last lifting session is marked done, on whatever day you moved it to.",
    "If that session never gets logged, the review still appears once its day has passed.",
  ]},
  {v:'3.91',date:'2026-11-12',title:"Pick any number of rounds",items:[
    "Interval sessions take any number of rounds now, not just the book's range. Tactical Barbell II says to cut sessions in half during Operator's 95% week, and the field under Rounds lets you do that for every format, including threshold and long, which had no picker before.",
    "On an easy week the halved count gets its own button, even when it's below the book's range.",
    "Running an easy-week session no longer saves the halved count as your usual. The next week starts from your normal number again.",
  ]},
  {v:'3.90',date:'2026-11-12',title:"One conversation with the coach",items:[
    "The coach is now one running conversation. There's no New topic button and nothing to pick: just ask. It remembers your recent exchanges whatever they were about, so a follow-up like \"why?\" still works.",
    "The conversation shows a date wherever the day changes. When the coach looks back at something you asked on an earlier day, it knows which day that was, so \"today\" in an old question isn't taken to mean today.",
  ]},
  {v:'3.89',date:'2026-11-12',title:"A tidier conditioning list",items:[
    "The conditioning format list is now grouped by what each session trains: aerobic/anaerobic, general conditioning, power, endurance, then core and the challenge sessions. The books' and MTI's sessions of the same kind sit together instead of in separate places.",
    "Each session shows where it's from after its name: TB II, TB III, MTI, or App for the app's own shapes.",
    "On Black's days, your cluster is at the top of the list.",
  ]},
  {v:'3.88',date:'2026-11-12',title:"The coach sees the week ahead",items:[
    "The coach could suggest a different conditioning session from the one on your day's card, because it only saw what you'd logged, not what the app had planned. Now each question sends the next seven days along with it, including the recommended session, why it was picked, and your cluster.",
    "The coach starts from the app's recommendation. If it suggests something else, it says so and explains why.",
  ]},
  {v:'3.87',date:'2026-11-12',title:"Start Black's recommendations this week",items:[
    "The new conditioning recommendations were set to begin Monday. If you'd rather not wait, there's now a Start this week button on today's conditioning card and in Setup, under your cluster. Sessions you've already logged this week keep what they were.",
  ]},
  {v:'3.86',date:'2026-11-12',title:"Black's conditioning, the way the book sets it",items:[
    "The book's Black never named MAP, Anaerobic and Threshold days. That rotation was the app's own. What the book asks for is at least two hard sessions a week and an easy endurance session at least every other week, so that's what Black schedules now: HIC, HIC, then HIC or E.",
    "Each conditioning day recommends a session and says why, with the book page for each reason. It rotates through your cluster, the book's preferred way to progress: two or three sessions, each kept until you can do its Advanced version, then swapped for a new one. You can always pick something else.",
    "It also keeps the mix the book asks for. After a run of interval work it recommends general conditioning, and if your cluster has none it offers some to add. Set your cluster in Setup, under Program.",
    "Nineteen of Mountain Tactical Institute's conditioning sessions are now formats, with timers: shuttle intervals, work capacity events, a Zone 2 run, ruck runs. They're filed into the book's categories the way the book says to file outside sessions. Wherever a session is suggested, MTI's that meet the same need are shown beside the book's.",
    "If you've been training, this week stays as it was. The new way starts Monday.",
  ]},
  {v:'3.85',date:'2026-11-12',title:"The coach has read Mountain Tactical Institute",items:[
    "The coach can now read Mountain Tactical Institute's whole article archive: about 2,200 pieces from 2011 on, including Rob Shaul's mini-studies, research reviews and Q&As. It's especially useful for rucking, event prep and assessments, which the books cover only briefly.",
    "The books still come first. When an article and a book disagree, the coach goes with the book and tells you the article says something different. It also reminds you that MTI's studies are small groups over a few weeks.",
    "When an answer leans on an article, the article's title and year show under it, so you can look it up on MTI's site.",
  ]},
  {v:'3.84',date:'2026-11-12',title:"Recovery weeks that actually arrive",items:[
    "If you run Ageless Athlete's 3-1-3-1, the recovery week after every third training week was showing on the plan ahead and then never arriving: when the week came, it had turned into the next training week. That's fixed. The recovery week now lands when the calendar says it will.",
    "Lock-screen alerts for very long sessions were being refused altogether, because the server only takes alerts up to two hours ahead and the app was sending the whole session at once. It now sends what's in range and follows up with the rest as the session goes on.",
    "A long freeform interval session no longer goes quiet after its eightieth change.",
    "A timer for a session that's meant to run longer than three hours is no longer dropped if the app reloads part way through.",
  ]},
  {v:'3.83',date:'2026-11-12',title:"Apply a coach suggestion with one tap",items:[
    "Some of the coach's suggestions now come with an Apply button. There are four things it can offer: a deload or retest week starting next Monday, holding or lowering a lift's max for the next cycle, adding an accessory job to a training day, and changing your next conditioning session.",
    "Before you tap, the card says exactly what will change, in the app's words rather than the coach's. Nothing happens until you tap Apply, and the usual Undo follows. It can't raise a max: that stays with the end-of-cycle review.",
    "Suggestions in the Monday debrief work the same way.",
    "Earlier conversations, at the bottom of Coach, lists everything it has told you by date, so you can read its advice back against what happened next.",
  ]},
  {v:'3.82',date:'2026-11-12',title:"The OMS rotation, if you want it",items:[
    "Tactical Barbell III's long-term model is in: a block of Operator, a block of Mass, a block of Specificity, three to six weeks each, repeated. It's off unless you turn it on, in Setup under Programs.",
    "When it's on you choose the template and the number of weeks for each block. Zulu can stand in for Operator and any of the mass templates for Mass. You can leave Specificity out and rotate just Operator and Mass, which is the book's own variation.",
    "Each block is its own program. In a block's last week, Today tells you what's next, and one button starts it the following Monday: the block you finished is archived, your maxes carry over and your settings stay put. Not yet puts it off a week.",
    "The Guide has a new section on it.",
  ]},
  {v:'3.81',date:'2026-11-12',title:"A plan for test day",items:[
    "Each lift on a test day now comes with an attempt plan. It predicts your new max from the cycle you just finished: how your heavy sets were rated, grinders, missed sets and any pain. That's the same evidence the end-of-cycle review uses.",
    "The target and the warm-up ramp open at the prediction instead of at your old max, and session mode aims at the same weight. If you type your own target, yours wins.",
    "Once you log the set, the plan tells you what Tactical Barbell I would: ten or more reps means it was far too light, so rest five minutes and go again at the weight it gives you. Five or fewer and you're done with that lift.",
    "In a bridge week, or any time there's no finished cycle to go on, nothing changes: the plan is your current max.",
  ]},
  {v:'3.80',date:'2026-11-12',title:"The book's core, grip and challenge sessions",items:[
    "Tactical Barbell II's three finishers are in: Plank & Shank, Quarterdeck Core and the Progressive Grip Circuit. The book tacks them on after a main session, so that's where they go. On any day, open Anything else today and tap Add a finisher.",
    "Each finisher shows the book's prescription, its basic and advanced versions and what the book says about it. Plank & Shank and the gym version of the grip circuit have buttons that time a hold.",
    "The grip circuit remembers your last session and applies the book's rule: get all the way round without putting the dumbbells down and it tells you to go up 5 to 10 lb next time. If you had to put them down, it tells you to stay and link more of it together.",
    "Full Core, the one core session the book calls a workout in itself, is in the format list on a conditioning day.",
    "So are the five challenge sessions: Duku-Duku, Burpees for the Mentally Disturbed, Triska-Deka-Phobia, Beasting and Snake-Eater's Delight. The book says they're optional, not for regular use and to get cleared by a physician first, so the app never schedules one and never uses one as your benchmark.",
    "The Guide has a new section with all nine in full.",
  ]},
  {v:'3.79',date:'2026-11-12',title:"Three small fixes",items:[
    "The coach could come back with \"replied with nothing\" when it had searched both the web and the books for one question. It answers now.",
    "Restoring from a file that has no plan in it, like a logs-only export, used to wipe your maxes and settings back to defaults. Now it replaces your days and leaves your plan alone, and tells you it did.",
    "One damaged entry on the server can no longer stop the app from opening. It's skipped and logged for the developer.",
  ]},
  {v:'3.78',date:'2026-11-12',title:"Opens offline after an update, and safer syncing",items:[
    "After an update, the first time you opened the app with no signal could give you a blank screen: the page loaded but its code didn't. That's fixed, so it opens offline whether or not you've opened it since the update.",
    "\"Changes that crossed\" in Setup is accurate now. It used to list a day just because you switched apps before it had finished saving. Now it only lists something that really was changed on another device, and it covers your plan and settings as well as your days.",
    "If your phone runs out of room for the app's offline copy, Setup now says so instead of carrying on as though everything was saved. Changes you haven't sent yet get the space first.",
    "If a second person signs in on a phone that still holds the first person's unsent changes, those changes can no longer be saved to the wrong account.",
    "The weekly backup carries on past a failure. If one person's backup fails, everyone else's still runs, and the failure shows as a failed check rather than last week's pass.",
    "The coach goes by your date rather than the server's, so a question asked in the evening isn't answered as though it were already tomorrow.",
  ]},
  {v:'3.77',date:'2026-11-11',title:"The coach reads the Guide and searches the books itself",items:[
    "The coach now has this app's whole Guide in front of it for every question, so it can explain what the app does, why a timer waits, what a setting means, and what each conditioning session asks of you.",
    "It searches the books for itself. Before, each question got eight passages picked by its own words, so a follow-up like \"what about the advanced version?\" found nothing. Now it writes its own searches, up to three a question, and reads what comes back before answering. The citations under an answer are everything it read.",
    "Tactical Barbell II's text was reloaded from a cleaner read of the book. The old copy lost the first line after every page break, which took the basic version of most sessions with it.",
  ]},
  {v:'3.76',date:'2026-11-10',title:"The timer is solid again",items:[
    "The interval timer had gone see-through: its red, green and yellow states were the same sheer tints the chips use, so the whole app showed through the numbers. The timer, the guided warm-up and the rest bars are opaque again in every state.",
  ]},
  {v:'3.75',date:'2026-11-10',title:"All forty of the book's HIC sessions",items:[
    "Every named High Intensity Conditioning session from Tactical Barbell II is in the app now: Meat Eater, Apex Hills, 600 Meter Resets, Beat Your Face, all forty. Pick one from the format list on any conditioning day, under the usual formats in three groups, numbered the way the book numbers them.",
    "The day's card shows the session as the book gives it: the prescription, the basic and advanced versions, what you need, and a fold that says what the book says about it. The Guide has a new section with every session in full and the book's advice on choosing between them.",
    "The timer walks you through each round. Timed parts run on the clock. Swings, burpees and sprints wait until you tap Done, with a stopwatch running, and the whole session's time is ready to save at the end.",
    "Sessions the book does for time are scored by time, and the fastest is your best. AMRAPs are scored by rounds and Beat Your Face by burpees. A book session compares against itself whatever you ran it on, so it works as a benchmark too."]},
  {v:'3.74',date:'2026-11-10',title:"Session mode stays put",items:[
    "On an iPhone, typing a number in session mode could leave the screen zoomed in a touch, with the left edge cut off. Every input is now the size Safari leaves alone, and the session screen can't slide sideways any more."]},
  {v:'3.73',date:'2026-11-08',title:"Today opens on the session",items:[
    "On a lifting day, Today now starts with the session: every lift with its sets, its weight and a small lamp per set, what conditioning follows, how long the whole thing should take, and the Start session button. Everything you need before the bar is loaded, in one block at the top.",
    "Below it, one lift at a time. A switcher names the lifts with their progress; the pane shows the one you're on with the weight large, the plates, the sets, the rest and the warm-up ramp. Tap another lift to switch. The first lift with sets left is the one that opens.",
    "The week strip is drawn as seven cells with a lamp for each day done, and the date is set large. The check-ins, notes and the rest of the day are unchanged for now; they're redrawn in the next release."]},
  {v:'3.72',date:'2026-11-08',title:"A new look begins: palettes and a bottom bar",items:[
    "The app is being redrawn as an instrument panel, and this is the foundation: new typefaces (B612, which was designed for cockpit displays, for text and readouts, and a condensed face for the big numbers), and seven color worlds to choose from under Setup → Appearance → Palette. Graphite is the default; try Night ops, Olive or Blackout. Your pick stays on this device, like the theme.",
    "The tabs moved to the bottom of the screen, under your thumb, with an icon each. The timer button sits up by your initials. The rest and interval bars now sit just above the tabs.",
    "Everything still works the way it did. The screens themselves are redrawn in the next releases, one tab at a time."]},
  {v:'3.71',date:'2026-11-08',title:"Find a setting, and a shorter Status",items:[
    "Setup has a search box at the top. Type a word, say calendar or bands, and only the settings that mention it stay, with their section opened. Clear it and everything comes back. The Guide has the same box and opens every folded section that matches.",
    "Status no longer spends a card each on things you haven't logged yet. Macros, bodyweight, energy, pull-ups and records fold into one short list of what's not tracking yet and where each gets its data. As soon as you log something, that card comes back on its own.",
    "On a lifting day there's a Start session button at the top of Today, next to the week, so you don't scroll past the check-ins and warm-up to find it. The big one below the lifts is still there.",
    "The smallest text in the app (day names, chart labels, chips) went up a size, and gym mode makes it bigger still. Small buttons are a little taller to hit."]},
  {v:'3.70',date:'2026-11-08',title:"Swiss bars, a shorter tab bar, and a review pass",items:[
    "Swiss bar bench and cambered Swiss bar bench are bench press variants now. The old neutral-grip bar entry is the Swiss bar, and the cambered one sits a little under it, since your hands travel past your chest. Pick either in Setup → Program or from the lift card, and give it its own max if the usual gap doesn't match yours.",
    "Coach has moved into the account menu, up by your initials, so the tab bar fits a phone without scrolling. Guide stays where it is.",
    "Coming back to the app now checks whether anything changed on the server before downloading your history again, so switching back from another app is quicker and uses less data.",
    "The release notes load when you open What's new, instead of ahead of the app every time it starts.",
    "Under the hood, from a full review of the app: deploys apply database changes themselves, every page comes with stricter security headers, and the tests now run against a real database and a real page. None of that changes what you see."]},
  {v:'3.69',date:'2026-11-03',title:"Fewer taps for the beep",items:[
    "Coming back from another app mid-rest used to ask for a tap every time, just in case the sound had broken while you were away. Now the app checks first. If the sound still works there's no prompt, and if it's broken the app tries to restart it on its own.",
    "You'll only see \u201cSound needs a tap\u201d when iOS won't let the app restart its sound by itself. That's most likely when iOS closed the app in the background while you were away. Any tap still fixes it, logging a set included.",
    "The timer log records which of these happened each time you came back, so a session's report shows how often the tap is still needed."]},
  {v:'3.68',date:'2026-11-02',title:"Two sessions, two calendar entries",items:[
    "A day with two sessions on it, say a lifting day you moved a HIC onto, now shows up in the calendar feed as two entries instead of one titled \u201cLift + HIC\u201d. Each has its own lifts or intervals in it. Booked at a set time, the second starts when the first ends.",
    "Rest alerts can now tell you when they're going to more than one device. Removing the app from your home screen and adding it back leaves the old copy signed up, so alerts quietly kept going to installs that no longer exist. Setup \u2192 Rest alerts shows how many there are and has an Only this device button to clear the rest out."]},
  {v:'3.67',date:'2026-11-02',title:"A centered launch screen",items:[
    "The logo on the launch screen sat right of center and a little low on every iPhone. The images were drawn wider than the phone and then cropped, which pushed everything right. They're redrawn now, and the logo and name sit in the middle. iPhone keeps the old launch screen until you remove the app from your home screen and add it again."]},
  {v:'3.66',date:'2026-11-02',title:"The welcome setup knows StrongLifts",items:[
    "Picking StrongLifts 5\u00d75 in the welcome setup used to show Operator's Lift 3 choice: lat pulldown, overhead press or weighted pull-up. StrongLifts has no Lift 3. It alternates two fixed workouts, A (squat, bench, barbell row) and B (squat, overhead press, deadlift), and that step now shows them instead.",
    "The Start step no longer offers a bridge week or asks for maxes, since StrongLifts has no percentages to take of them. It starts every lift on the empty bar (the deadlift at twice the bar), and you can set your own starting weights in Setup \u2192 Program.",
    "The Deloads step explains that StrongLifts handles its own back-offs (miss a lift three sessions running and it drops 10%) instead of offering a schedule that would never run."]},
  {v:'3.65',date:'2026-11-02',title:"The bridge week follows your choices",items:[
    "With no conditioning picked, the bridge week no longer schedules its baseline HIC or the easy spin after a test day: those days are rest now, and every lift is still tested. A travel week drops its HIC sessions the same way.",
    "With plyos switched off, the bridge week no longer has a jumps day and the retest week no longer opens with a jump test. Turning plyos off used to clear them from your regular weeks only."]},
  {v:'3.64',date:'2026-11-02',title:"Lifting with no conditioning",items:[
    "Setup now offers None as a conditioning protocol, for when you don't want the app to schedule any: you already run or play a sport, or you're starting out on StrongLifts and want to keep it to the barbell. Pick it in the welcome setup, or later under Setup \u2192 Program.",
    "With None the week is lifting days and rest days only. Deload and retest weeks leave out their easy cardio days too, rather than scheduling cardio you said you didn't want.",
    "You can still add a conditioning session of your own on any day, and switch to a protocol whenever you want the app to plan it again."]},
  {v:'3.63',date:'2026-11-01',title:"Freeform HIC",items:[
    "A new HIC format, Freeform, for when you want your own intervals rather than one of the book's. Pick it from the Format list on any HIC day and set the hard time, the easy time and how long the session runs \u2014 say 15 minutes on the bike at 15 seconds hard, 45 easy.",
    "There are quick picks for the common shapes (15/45, 20/40, 30/30, 10/50 and 20/10 Tabata), and the three numbers for anything else. The timer runs it like any other session, beeps, spoken cues and lock-screen alerts included.",
    "The length is the length: the last easy period is kept, so 15 minutes is 15 minutes on the clock. If your times don't divide evenly the card rounds to the nearest whole round and tells you what that comes to.",
    "The app remembers the last shape you ran and offers it next time. A freeform result only compares against sessions with the same hard and easy times, so it stays out of your records and the benchmark, where one number per format is assumed. It still counts toward your minutes and sessions."]},
  {v:'3.62',date:'2026-11-01',title:"Lock-screen alerts you can count on",items:[
    "With the phone locked, the notification is the only thing that can tell you a rest is over \u2014 iOS stops the app making any sound of its own. So the way alerts are set has been rebuilt to be certain rather than hopeful.",
    "Each timer now has its own alert on the server: the rest, an interval session and the general timer no longer share one, so starting one can't wipe out another's. That fixes a real fault on Plyo and HIC days, where starting the intervals straight out of the rest before HIC could erase every interval alert, depending on which of two requests arrived first.",
    "Alerts go only to the phone that set them, not to every device you've ever turned alerts on for.",
    "Setting an alert now survives the app being put away mid-request, and if it fails \u2014 a gym with no signal \u2014 it's tried again, and again whenever the connection or the app comes back. The rest bar says \u201cLock-screen alert set \u2713\u201d once the server has confirmed it, or \u201cAlert not set \u00b7 tap to retry\u201d if it hasn't, so you know before the phone goes in your pocket.",
    "The server now records how late each alert went out, and Setup \u2192 Rest alerts shows it in the report. For the first time we can see whether alerts actually arrive on time."]},
  {v:'3.61',date:'2026-11-01',title:"The beep survives a trip to another app",items:[
    "Every test of the beep worked and real sessions didn't. The difference was going to another app mid-rest. A test plays its beep from the tap that asks for it; a rest plays its beep from a timer minutes later, and a trip to another app can break the sound in between.",
    "Two things can happen while you're away. The app's sound can come back broken while it still reports itself working \u2014 and the app believed it, so it never repaired it and logged every silent beep as played. Or iOS restarts the app in the background, which looks identical when you return but leaves it with no sound until you tap.",
    "Coming back from another app now counts as broken whatever the sound claims. Your next tap, anywhere, throws the old sound channel away and starts a fresh one, which iOS always allows from a tap. Until you've tapped, the rest bar says \u201cSound needs a tap\u201d, so you find out before the phone goes back down rather than when the beep doesn't come.",
    "The app also checks that the sound is really running, by watching its clock move, rather than taking its word for it. If it stops mid-rest the same prompt appears while there's still time to tap.",
    "The timer log can now see all of this: a line when the app starts (so an iOS restart mid-session shows up), a line when the sound is rebuilt, and next to every beep whether it can actually have been heard."]},
  {v:'3.60',date:'2026-11-01',title:"A program for somebody who has never lifted",items:[
    "StrongLifts 5\u00d75 is now one of the strength templates. Three days a week, two sessions alternating \u2014 squat, bench and row, against squat, press and deadlift. Five sets of five on everything but the deadlift, which is one set.",
    "It is the first program here with no percentages in it, because a true beginner has no max to take a percentage of. The weight on the bar is the program: it starts at an empty bar, goes up every session you finish, and comes down 10% when you miss three sessions in a row on the same lift. Setup asks what to start at and what to add instead of asking for maxes.",
    "It runs open-ended \u2014 no cycles, no deloads, no retest week. There is nothing to test, because the bar is the test every session, and nothing to deload from, because the reset is the deload and it arrives when you have earned it rather than on week six. Weeks are numbered straight through.",
    "All of it is read back out of what you logged, which means a week you miss entirely costs you nothing: the program waits rather than moving on without you. A weight you type in yourself becomes the base for the next session, because the bar is the truth and the plan was a guess.",
    "When a lift has reset twice the card says so and points at Operator. That is usually where a beginner program has given you everything it has.",
    "It is not from the four books \u2014 they have no answer for somebody starting from nothing \u2014 so it is labeled ours and quoted nowhere. The Guide has a section on what it is and where it departs from the published program."]},
  {v:'3.59',date:'2026-10-27',title:"Accessory sets tick off, and rest themselves",items:[
    "Every accessory set now has a tick, the same one the warm-up sets have. Tapping it logs the set and starts the rest, so the rest button is there if you want it rather than something you have to remember.",
    "Ticking a set also fills in the next one with the weight and reps you just did, because that is almost always what the next set is. Both numbers stay editable until you tick it, and anything you have already typed is left alone. Adding a set copies the one before it the same way.",
    "How long that rest runs is now yours to set, per job rather than one figure for all of them — a loaded carry and a set of curls do not want the same clock. It sits with the sets, in the day's card and in session mode, and starts at the 90 seconds it has always been.",
    "A superset gets a short clock between its halves \u2014 20 seconds by default, enough to walk to the other bar \u2014 and then its own rest once both halves are ticked. Set either of them where the sets are, and Off is one of the choices if you would rather go straight into the second movement."]},
  {v:'3.58',date:'2026-10-26',title:"Send the timer log straight after a session",items:[
    "The button that sends the timer log was buried inside the beep test's result, so you had to run a test to be allowed to send the log from a real session \u2014 which is the only one worth reading. It sits on the Sound card on its own now.",
    "Use it straight after a session where the beeps went wrong. It records every sound, what the audio channel was doing when each was asked for, how late each rest's end was noticed, and whether the screen stayed awake \u2014 which is what separates \u201cthe beep failed\u201d from \u201cthe phone was asleep and the page with it\u201d."]},
  {v:'3.57',date:'2026-10-24',title:"The beep stops arriving late",items:[
    "A real rest beeped about a second late. The tone was never the slow part: your audio channel sits interrupted, so the beep had to wake it first and then play, and the wake is what cost the second. Nothing can be scheduled against a sleeping channel, so the only way to be on time is to already be awake.",
    "The rest timer now wakes the channel three seconds before the end, and the interval timer four seconds before each change. By the time the sound is due the channel is ready and the tone goes straight out.",
    "It costs nothing when the channel is already awake, which is the normal case, and it won't turn a timer ticking four times a second into four wake-up calls."]},
  {v:'3.56',date:'2026-10-24',title:"When it's the ring switch, the app says so",items:[
    "A ducking session \u2014 the mode that shares the speaker with your music \u2014 is an ambient one on iPhone, and the ring switch silences it. The app can't read that switch, but it can see the signature: the audio channel being taken away in the same second it was opened. Your logs show exactly that, on every page load.",
    "Both diagnostics now say so, and say what it means: the switch silences the beep and notification sounds alike, and nothing in an app can override it. \u201cAlways be audible\u201d gets the in-app beep through, at the cost of pausing your music. Notification sounds stay with the switch.",
    "The alerts card also now points out when only the test button has run. A clean report from a test alone proves less than it looks \u2014 it was proving the pipe, not the rest timer.",
    "Notifications are sent with silent explicitly off, so that's one less thing to wonder about."]},
  {v:'3.55',date:'2026-10-24',title:"Rest alerts are sent the moment the rest starts",items:[
    "Your test notification arriving is what pointed at this. The test and a rest alert go down the same pipe, so the difference had to be in when the request is made \u2014 and it was.",
    "A rest waited 300 milliseconds before asking the server to schedule its alert. That delay was there to spare the network when you tap \u00b130s a few times. But you start a rest by ticking the last set and putting the phone in your pocket, and iOS freezes the page the instant it is hidden \u2014 well inside 300 ms. The request was never made, and nothing recorded that anything was missing.",
    "The test button never hit it, because you are looking at the screen when you tap it. That is why it always worked.",
    "The request now goes the instant the rest starts. The same applies to the standalone timer. Scheduling replaces the whole queue on the server, so sending more often is harmless, and an identical repeat is skipped anyway."]},
  {v:'3.54',date:'2026-10-24',title:"What the alerts report showed",items:[
    "Good news from your phone: the push pipeline works. Apple accepted the test alert on all three of your registered devices, 201 each. Nothing is being rejected and nothing is being dropped.",
    "Every clock time in that report was wrong, printed as \u201cnull\u201d. There were two functions called hhmm \u2014 mine formats a time, the calendar's parses one and returns null when it isn't \u201c09:30\u201d \u2014 and because the whole app is joined into one file, the calendar's won. Renamed, and a test now fails if any two functions in the app ever share a name again.",
    "The one button you keep being asked to press is no longer hidden inside a disclosure. <b>Check alerts and send a report</b> sits on the Rest alerts card and does the whole thing in one tap.",
    "What the report could not say: no rest timer had been run on this build, so no rest alert had ever been scheduled. That is the next thing to catch."]},
  {v:'3.53',date:'2026-10-24',title:"The app was silencing its own beep",items:[
    "Your phone's log settled it. Every single time the app opened its audio channel, the channel was interrupted in the same instant \u2014 then every beep afterwards had to fight its way back.",
    "The app was doing it to itself. Tapping anything wakes the audio, and waking it also primed the speech voice with a silent phrase. On iOS, speaking takes the audio channel \u2014 so the app opened its channel and immediately parked it, on every page load. Waking the audio makes no sound of its own now.",
    "That also explains why 3.52's fix to the beep test didn't take: the damage was done by the tap itself, before the button's own code ran.",
    "The beep test now tells you what happened to the sound rather than what was in flight when it looked. \u201cResuming\u201d was a stage, not an answer.",
    "Separately: the app kept asking to hold the screen awake while the phone was in your pocket, which iOS always refuses \u2014 and the app read that refusal as Low Power Mode and warned that the screen might sleep. It only asks while you are looking at it now.",
    "Still to find: whether this is also what was happening to the rest alerts. Send the alerts report when you can."]},
  {v:'3.52',date:'2026-10-24',title:"Send a report without copying anything",items:[
    "Twice now a bug report has come down to \u201cthe copy button gave me nothing to send\u201d. The clipboard is a poor channel on a phone: it can be missing, it can refuse, and on iOS it can report success and still leave you with nothing to paste.",
    "So there's a <b>Send this to the developer</b> button on the beep test and on the alerts card. It posts the diagnostic and the timer log straight to the server, where they can be read directly. It says plainly whether it worked.",
    "The beep test had a real fault of its own: it primed the speech voice a few milliseconds before playing its tone, and on iOS speaking parks the audio channel \u2014 so the tone it was testing landed on a channel that had just been interrupted. The test no longer touches speech.",
    "Everywhere else still primes speech on the first tap, because iOS requires that first utterance to come from a tap."]},
  {v:'3.51',date:'2026-10-24',title:"Found it: a dead subscription nobody could see",items:[
    "When Apple rejects a phone's push subscription as gone \u2014 a 410 \u2014 the server deleted it and said nothing. Your phone kept its end of it in storage, the card kept saying On, and no alert ever arrived again. No error anywhere, on either side. That is the shape of what you reported.",
    "Worse, the app's self-repair handed the same dead subscription straight back whenever the server came up empty, so it could never recover on its own.",
    "The server now keeps what the push service actually said for the last alert, and which endpoints were rejected. The app checks that on startup, throws away a subscription that has been rejected, and makes a genuinely new one.",
    "Setup \u2192 Rest alerts now shows the last send and its result: accepted, rejected, or never reached. If Apple accepted it and you still saw nothing, it says so \u2014 that one is iOS, not the app.",
    "I can't prove this is what happened to you, because nothing kept a record until now. It is the only failure in the chain that produces exactly what you described, and it can't hide any more."]},
  {v:'3.50',date:'2026-10-24',title:"The copy buttons actually copy",items:[
    "\u201cI did it but I didn't get anything to send you.\u201d Every copy button in the app \u2014 the alert details, the timer log, the beep test, the crash report, the calendar address \u2014 did nothing whatsoever when the phone wouldn't hand over the clipboard. No copy, no message, no fallback.",
    "They try the clipboard, then the older way, and if both refuse they put the text on the screen in a box you can select or photograph. There is always something to send now.",
    "The alerts card no longer hides the answer behind a disclosure either. If the last alert was refused, or the server has no device registered for you, it says so on the card with the reason, and opens the detail for you.",
    "If you haven't run a rest since updating, the card says that too, rather than looking like it found nothing wrong."]},
  {v:'3.49',date:'2026-10-24',title:"Find out why an alert didn't arrive",items:[
    "Reported: rest alerts stopped working. I can't find a break \u2014 the server, the service worker and the scheduling all check out from here, and nothing I changed touches them \u2014 so this release is about making the next one answerable instead of guessing again.",
    "Every request to schedule an alert used to throw its answer away. A push that was never scheduled looked exactly like one that was. The result is recorded now, and Setup \u2192 Rest alerts \u2192 \u201cIs it actually working?\u201d shows what this phone last asked for and what it got back.",
    "\u201cAsk the server\u201d shows the other side: how many devices it has registered for you, how many alerts it's holding, and when the next one fires. Those two disagreeing is the whole of \u201cit says alerts are on and nothing arrives\u201d.",
    "The most likely silent cause, now named: the server only accepts alert times between now and two hours ahead. A phone clock a few minutes slow earns a refusal on every rest and never makes a sound.",
    "Also hardened: the timer log got bigger in 3.37, and a full phone store fails by doing nothing rather than by complaining \u2014 which would take the alert subscription down with it. The log now shrinks itself rather than crowding anything out, and the card says whether writes are working."]},
  {v:'3.48',date:'2026-10-23',title:"Rescheduling, rebuilt",items:[
    "Moving a session is one thing now and it does exactly what it says. Pick the day, the session happens on that day, and nothing else moves. Not the day you took it from, not the day it lands on, not the rest of the week.",
    "There were three ways to move something before \u2014 swap two days, shift the week around it, do both on one day \u2014 and all three existed because the week was stored as seven slots in seven days, one each. A straight move was impossible to say in that. Sessions have dates now, so there's one verb.",
    "A day can hold two sessions, or none. A day with none is a rest day, with no bookkeeping. Both sessions render in full on the day, lifting first, with one set of notes and one mobility block at the end.",
    "Move a session into next week if that's when you'll do it. Losing Friday and picking it up on Monday is the commonest thing that happens to a training week and the app refused to let you say it.",
    "The calendar has no Rearrange mode to turn on first. Drag any session to any day, or tap it and tap where it goes. Every cell is live and nothing is dimmed.",
    "Nothing is refused on programming grounds. Two lifting sessions on one day, or on consecutive days, gets a \u26a0 and a line about doing the heavier one first \u2014 it doesn't get a button you can't press.",
    "Your existing week arrangements carry over, including anything you'd set to double up."]},
  {v:'3.47',date:'2026-10-23',title:"Log a session that wasn't on the plan",items:[
    "At the bottom of every day, including rest days, there's now \u201cAnything else today\u201d. Add cardio or a lifting session that the program never asked for: a ride you felt like, a second session, a class.",
    "Cardio takes the activity, the kind, minutes, whatever that activity measures, and elevation where it applies. A lifting session takes an exercise name and as many weight-by-reps sets as you did \u2014 free-form, because there's no max behind an exercise the app didn't prescribe.",
    "It counts as training: conditioning minutes, records, the climbing total and your benchmark all see it.",
    "It is not counted as the program. Your maxes, the end-of-cycle review and whether you followed the plan are all untouched, because those are asking a different question."]},
  {v:'3.46',date:'2026-10-23',title:"Move days however you need to",items:[
    "Rescheduling no longer refuses anything on programming grounds. Two strength days back to back used to be a hard no; it's a warning now. You have a reason and the app doesn't know what it is.",
    "Two lifting sessions in one day is allowed too. It used to say that was \u201ca different program, not a rearranged week\u201d, which isn't much help when you've lost a day and want it back. It now says to do the heavier one first and cut the accessories on the second.",
    "\u201cNothing valid this week\u201d and the dead buttons are gone. The app still arranges the week the way the book would while any clean arrangement exists, and hands you the awkward one with a warning when none does.",
    "What's actually impossible is short: a day that's already gone can't trade places with one still to come, and a rest day has no session to move. For a day you missed, use Two in one day and move it onto a day still ahead.",
    "Also fixed: a week that accepted a doubled-up conditioning day reported \u201cmoves 19 other days\u201d, because the count was the scoring number rather than the number of days that moved."]},
  {v:'3.45',date:'2026-10-21',title:"Spoto press",items:[
    "Added to the bench variants at 90%, alongside the paused bench rather than instead of it. They're the same family but not the same lift: a paused bench stops on the chest, which gives you something to settle against and start from, and a Spoto stops an inch or two above it with no contact at all.",
    "That makes the Spoto harder at the same weight, which is why it sits lower, and it's the one that catches a bar quietly sinking into the chest.",
    "The paused bench's description now says what it's for \u2014 the dead start off the chest, and the carryover to a competition bench \u2014 so the two read as the pair they are."]},
  {v:'3.44',date:'2026-10-21',title:"Pull-up variants",items:[
    "Weighted chin-up, neutral grip, wide grip and chest-to-bar, alongside the plain pull-up. Same as the other cluster lifts: pick one for the cycle in Setup, or swap on a single day from the card.",
    "The percentages work differently here and it matters. The max you store for a pull-up is the weight you add, but a grip variant is a share of what you actually lift, which is you plus the belt. At 180 lb with +60 on it, that's 240 in all, and a chin-up at 105% is 252 \u2014 so +72, not +63. Getting that wrong would have turned a 5% harder lift into a belt 20% heavier.",
    "It needs a recent bodyweight to do that arithmetic, and says nothing rather than guessing if it hasn't got one.",
    "Setup only offers a variant picker for the lifts your program actually runs now, so overhead press and pull-ups stop appearing if Lift 3 is a pulldown."]},
  {v:'3.43',date:'2026-10-21',title:"Bench and overhead press variants",items:[
    "Both now have a variant list, the same as squat and deadlift. Setup \u2192 Lift variants picks which one this cycle runs on, and you can swap on a single day from the lift's card when the rack or the shoulder says otherwise.",
    "Bench: close-grip, incline, floor press, paused, neutral-grip bar, and pin or board press.",
    "Overhead: push press, seated, behind-the-neck, Z press, and pin press.",
    "The rule for what belongs here is now written down in the Guide: a variant is a barbell, straight or specialty \u2014 safety squat, trap, football, axle. Dumbbell, kettlebell and landmine work is accessory work and stays in the accessory slots.",
    "The percentages only matter for a one-day swap. Run a whole block on incline bench and the max you enter is your incline max, used as it stands. Test weeks always go back to the plain lift, so a variant can never be written back as your bench max.",
    "Fixed on the way: asking for a lift's name without a date could hand it a list position instead. Nothing showed it until a Lift 3 option had variants, and then the Setup page would not draw."]},
  {v:'3.42',date:'2026-10-21',title:"Fix the headings on the new Guide tables",items:[
    "The squat variant table was headed \u201cHigh-bar back squat\u201d, above a list of squat variants that included high-bar back squat. It used the name of whichever squat your block is running, so for anyone on a safety squat bar it would have been headed with that instead. Both tables now say \u201cSquat\u201d and \u201cDeadlift\u201d, with the columns named Variant, Of the reference max, and What it is.",
    "Same mistake in the supplement tables, where \u201cLevel 1\u201d sat as a column header over the supplement names. The level is a heading above the table now and the column says Supplement.",
    "The pull-up table's first column said \u201cFrom\u201d over a list of rep counts. It says Best set."]},
  {v:'3.41',date:'2026-10-21',title:"The Guide caught up",items:[
    "It had fallen a long way behind. Whole features had been built and never written down: squat and deadlift variants, the pull-up progression, five of the twelve conditioning activities, what elevation gain does, benchmarks, the travel week, archiving a program, every supplement in the list, and every report the app writes you.",
    "Cluster lifts and their variants is new, with both full tables. The short version: the lift your block runs on uses the max you typed, unscaled, and a one-day swap is scaled off it. Test weeks always use the reference lift, or a front-squat single would quietly become your back-squat max.",
    "Pull-ups is new: the five rungs, what each one prescribes, and what moves you up. Weighted pull-ups work off bodyweight plus the added weight.",
    "After the session is new, and it's the one worth reading. Three questions at three grains \u2014 how each heavy set moved, the session RPE, and whether anything hurt \u2014 and what each one does to your next max. Sharp pain outranks every other rule in the review.",
    "What the app works out for you is new: the end-of-cycle review, the weekly debrief, the cycle and six-month reports, the coach and Status.",
    "Supplements is new, straight out of the books, including the ones they mention and then decline to recommend.",
    "Conditioning now lists all twelve activities with how each is measured, explains elevation as flat-equivalent distance, and covers benchmarks and the rut warning.",
    "Most of it is generated from the same lists the app prescribes from, so it can't drift, and a test now fails if anything the app can prescribe goes unnamed in the Guide."]},
  {v:'3.40',date:'2026-10-21',title:"The Guide is a tab again",items:[
    "It's back on the tab row, at the right-hand end. It went into the account menu a week ago on the theory that it's reference material nobody opens between sets, which was the wrong call: it's where the programs, the lifts, the plyo and mobility libraries and every rule the app follows are written down.",
    "Nothing in it changed or needed rebuilding \u2014 all thirteen sections were still there behind the menu.",
    "Seven tabs don't fit across a phone, so the row scrolls sideways and the Guide is past the end of it. The tab you're on now scrolls itself into view, so landing on the Guide no longer leaves the row showing Today.",
    "It's still in the account menu too, since that's been the way there for a week."]},
  {v:'3.39',date:'2026-10-21',title:"The timer says what happens when you lock the phone",items:[
    "Asked whether the timer could keep running in the background. The count already does: it's an end time, not a tick, so lock the phone, switch apps or reload and it's on the right second when you come back. What can't run is the beep. iOS freezes the page when the screen goes off, and no web app can make a sound from a frozen page.",
    "What does make a sound is the alert the server holds for every rest and every interval change. That's the background timer, and it's been there all along \u2014 but with alerts off there's nothing at all once the screen is off, and the only place that said so was a card in Setup.",
    "So the timers say it themselves now. A running rest or interval with alerts off shows \u201cAlerts off \u00b7 tap for sound when locked\u201d, and the tap turns them on. If they're blocked in iOS Settings it says that instead, since no tap here will fix that one."]},
  {v:'3.38',date:'2026-10-21',title:"The screen lock takes itself back",items:[
    "This is the reason HIC beeps stop partway through a session. iOS hands back the screen lock partway through for reasons of its own, and nothing took it back \u2014 the app asked once when the session started and then not again until you next picked the phone up. So the screen slept, and a sleeping screen freezes the page: every beep due while it slept simply never happened.",
    "That is also why unlocking the phone sets off a beep in the middle of a rest or an interval. It was the timer catching up on a change it slept through.",
    "The lock is taken straight back now whenever it is let go and a session is still running, and both timers check it as they count rather than trusting it is still there.",
    "Coming back to a round that started while the screen was off no longer sounds its cue. A beep for a change that happened a minute ago is worse than no beep, so the session is picked up quietly instead.",
    "If your phone refuses the screen lock altogether \u2014 Low Power Mode does \u2014 the interval timer now says so on screen while it runs. It only ever said it on the rest bar before, which is not the screen you are looking at on the bike."]},
  {v:'3.37',date:'2026-10-21',title:"The timer log keeps up with a session",items:[
    "Reported: the beeps in a HIC session go for a couple of rounds and then stop. I can't make it happen off the phone, so this release is about catching it in the act rather than guessing at it again.",
    "The timer log was too small to hold one interval session. Every segment wrote four lines, so by the end of eight rounds the part where the beeps stopped had already scrolled off and the log read as if everything was fine. It folds the repeated 3-2-1 lines into one with a count now, and keeps enough for a whole session.",
    "A sound that goes missing because the phone never answers the request for the speaker used to write nothing at all, which looked the same in the log as a sound that was never asked for. Each one now goes in when it's asked for and gets its answer written next to it, and if there's no answer after two seconds it says so.",
    "Nothing about how the beeps work has changed. Next HIC session: when they stop, finish the session, then Setup, Sound, Timer log, Copy, and send it."]},
  {v:'3.36',date:'2026-10-20',title:'A weekly debrief from the coach',items:[
    'Every Monday morning the coach reads back over the week you just finished and writes a short review: how it went, what is going well, what to watch, and the one thing worth changing this week. If nothing needs to change it says so.',
    "It's waiting on Today when you open the app. Tap Got it and it goes, but it stays at the top of the Coach tab for the week if you want to read it again or talk it over.",
    "It counts as one of your coach questions for the month, and it's skipped in a week with nothing logged. You can switch it off in Setup under Goals. The first one arrives on the 26th."]},
  {v:'3.35',date:'2026-10-20',title:'Six months: then and now',items:[
    'TB2 says to compare yourself with yourself every six months and not before. When you reach that point, Status will show your first four weeks against your last four: your maxes where they have been retested, bodyweight, body fat, your benchmark session, conditioning, readiness and how consistent you were.',
    'It stays out of sight until then, on purpose. Yours is due at the end of March. After its four weeks on Status it moves to the top of History.']},
  {v:'3.34',date:'2026-10-20',title:'A report for every cycle',items:[
    'When a cycle ends, History gets a report for it: sessions against what was scheduled, what each max did and whether you chose it in the review or it is only projected, how your working sets moved, bodyweight and body fat across the cycle, protein and calories against your targets, readiness and conditioning.',
    'Your first one appears after cycle 1 ends on November 15. The end-of-cycle review links to it.']},
  {v:'3.33',date:'2026-10-20',title:'The new look, everywhere it fits',items:[
    'The Macros card\u2019s style now runs through the app wherever a number is being measured against something. Sessions this week, readiness out of 100, calories against your target, last week\u2019s summary and your pull-up progress all show the number big, the target beside it, a bar toward it and what it means in words.',
    'Where there is a direction but no target \u2014 your maxes, bodyweight, body fat \u2014 you get the same big number and a colored verdict, but no bar. Bodyweight and body fat are judged against the goal you set in Setup, so you will see "Gaining, as planned" or "Losing while building".',
    'The This week card no longer shows a four-week percentage. The Keeping up line at the top of Status already says that.']},
  {v:'3.32',date:'2026-10-20',title:'The Macros card, redrawn as you picked',items:[
    'What you have actually been eating is now the big number on each line, with the target beside it as "/ 240 g". Each macro has a bar that fills toward the target \u2014 green when you are on it, red when short, yellow when over \u2014 and still says it in words, so the color is never the only clue.',
    'The note saying these are averages of days already eaten, and how many days, is now always visible instead of tucked away.',
    'When the app has advice \u2014 like adding 500 calories a day \u2014 it gets its own card with one big button, below the numbers.']},
  {v:'3.31',date:'2026-10-20',title:'Less grey, clearer reading',items:[
    'Explanations \u2014 what a card is for, what to do next \u2014 are now a size up and close to full black (full white in dark mode), instead of the same small grey as every count and footnote. Small grey is kept for captions and the notes about where something came from, so you can tell at a glance which is which.',
    'The app used to have twenty-five different text sizes. It has thirteen now. Nothing got smaller \u2014 every odd size was rounded up \u2014 and the rest timer digits are a little bigger.',
    'A set you rated now shows the rating in place of its number. "Set 1 \u00b7 Fast" did not fit on the button.']},
  {v:'3.30',date:'2026-10-20',title:'Rest alerts are tested now',items:[
    'Nothing changes on screen. The part of the server that sends rest alerts to your lock screen had no tests, and it is the part that would fail without telling anyone. It is now checked against the published standard for how those alerts are encrypted, so a mistake there gets caught before it reaches your phone.']},
  {v:'3.29',date:'2026-10-20',title:'Retest days, planned for you',items:[
    'Retest week now spreads the lifts across Thursday, Friday and Saturday by itself: two a day while there is room, squat and deadlift never on the same day, squat with bench and deadlift with your Lift 3. With the usual four lifts nothing changes \u2014 Thursday and Saturday, with Friday as a rest in between.',
    'It matters once you run more than one Lift 3. Before, Friday could end up with three or more heavy tests in one session. The TB III bridge week\u2019s two optional test days are split the same way.']},
  {v:'3.28',date:'2026-10-20',title:'Rate each set: fast, solid or ground',items:[
    'Every working set can now be rated Fast, Solid or Ground. In session mode the rating is the Done button, so it costs no extra tap: tap how the set moved and it logs and moves on. Plain Done still works if you would rather not say.',
    'On the day\u2019s card the set you just ticked gets the same three buttons, and each rated set shows how it went.',
    'A set rated Ground counts as a grinder everywhere the old checkbox did, including the end-of-cycle review. And the review now looks at your heavy-week sets one by one: if most of them moved fast, it says the max has room for a bigger jump.',
    'No RPE numbers, because none of the books use them. The words are theirs.']},
  {v:'3.27',date:'2026-10-20',title:'Carries last, core just before',items:[
    'Carries always come last now, and core work comes last otherwise. On a day with both, the order is everything else, then core, then carries, so your grip is fresh for any hanging core work.',
    'Dead hangs and plate pinches count as carries here, since they tire your grip the same way. A superset with a carry in it moves to the end as a pair.']},
  {v:'3.26',date:'2026-10-20',title:'Core work last, and the ab triad',items:[
    'Core work now always comes last in a session, whatever order your accessories are listed in. If core is part of a superset, the pair moves to the end together. Setup still shows the order you set; it notes that core runs last.',
    'The ab triad is in the core list: 3 to 5 rounds of 5 hanging leg raises, 5 hanging knee raises and 5 toes-to-bar, back to back. It is not in any of the books the app has, so it is exactly as you gave it, and each round logs as a set.']},
  {v:'3.25',date:'2026-10-19',title:'The timer, fixed at the root, and much louder',items:[
    'The app had two separate ways of making a sound, and every beep fix so far went into only one of them. The rest timer used the fixed one. The interval timer and the guided warm-up holds used an older one with none of the fixes, which is why they could go quiet when the rest beep did not. The test button only ever checked the fixed one. There is one way now, used by every timer.',
    'The ten-second warning no longer speaks. On iPhone, speech can knock out the app\u2019s audio, and a spoken warning in the middle of a rest was enough to cost you the beep at the end of it. It is a tone only, which is what you asked for in the first place.',
    'Any tap anywhere now wakes the sound back up, and the app tries to wake it on its own whenever something else has taken the audio. If iOS refuses to keep the screen on, which Low Power Mode does, the rest bar now says so, because a sleeping screen means the beep cannot sound until you wake the phone.',
    'Every beep is far louder, at the same pitch. Each note used to be a short blip that was only at full volume for about a hundredth of a second. They are held now, at full volume, and the low ones carry overtones a phone speaker can actually play. By the numbers that is three to six times as loud, the warning most of all.',
    'There is a timer log in Setup, under Sound. If a beep ever goes missing again, copy it straight afterwards and it will say exactly what happened.']},
  {v:'3.24',date:'2026-10-19',title:'How to do it, while you are doing it',items:[
    'The movement descriptions were only on the day\u2019s card. In the guided warm-up and mobility walkthrough there is now a <b>How to do it</b> button under the timer that opens the same panel for whichever movement you are on.',
    'It stays open as you move through the routine, so if you are learning one you can read your way through it and then switch it off for good. It starts closed so the timer keeps the screen.',
    'A movement you typed in yourself has nothing to show, so it offers no button rather than an empty panel.']},
  {v:'3.23',date:'2026-10-19',title:'Every Agile 8 movement explains itself',items:[
    'Tap the small i next to any movement in the warm-up and you get how to set it up, how to do it, what to feel for and how it usually goes wrong. Our routine always had that. Agile 8 did not, which is probably why it looked like neither did. It does now, all eight.',
    'Where DeFranco describes a movement himself the description follows his text, including his note on the tennis-ball glute release, which is "Feel free to cry." Three of them he shows in a video instead of writing down, so those carry the standard version of the movement and say so rather than pretending the wording is his.',
    'They are in the Guide too, kept together under his name rather than mixed into the rest.']},
  {v:'3.22',date:'2026-10-19',title:'Pick your warm-up',items:[
    'You asked where the warm-up came from. It came from us \u2014 none of its movements are in any of the four books, and the card never said so. TB1 asks for ten minutes of easy work and your warm-up sets, and Ageless Athlete says to bring your own mobility routine if you have one, so the gap was always meant to be filled by you.',
    'There are three to pick from in Setup now: ours, Joe DeFranco\u2019s Agile 8 at his own doses, and one you type in yourself, a movement per line with the dose after a comma.',
    '90/90 breathing and the 90/90 hip switches are in all three whichever you pick.',
    'The card, the guided walkthrough and session mode all follow whichever one you chose.']},
  {v:'3.21',date:'2026-10-19',title:'Easy weeks are actually easy now',items:[
    'TB2 has a rule for this: every third week, cut the number of rounds in half, lower the duration, and do not strain. The app was picking the lowest round count the format offers instead of halving \u2014 and for four of the seven interval formats the lowest is also the normal one, so your easy week was identical to a normal week while the card told you it had been eased off.',
    'Rounds are halved now. On a heavy lifting week a 8-round MAP session is 4, anaerobic is 3, threshold is 2, long is 3. TB2 puts the easy week on the heavy lifting weeks on purpose, which is where the app already had it.',
    'A day when your check-in comes back under par is a separate, gentler easing, and that is ours rather than the book\u2019s. If both land on the same day you get the lighter of the two, not both stacked.',
    'If you set your own round count in Setup, that is the number that gets halved.']},
  {v:'3.20',date:'2026-10-19',title:'The deload rule, checked against the books',items:[
    'Same check as the heavy week, opposite answer. The accessories still come off on a deload, because both books that use the word mean a harder stop than we do \u2014 TB3\u2019s deload is a week off altogether and Ageless Athlete takes a complete break from lifting. Three light sessions with no accessories is the gentler version of that, so it stays.',
    'What changed is the wording. The card used to say "None this week. Deload." as if the book had said it. It now says that this is our call, and that the deload week itself is ours too, since the first book prescribes no strength deload at all.']},
  {v:'3.19',date:'2026-10-19',title:'Accessories really are back on heavy weeks',items:[
    'The last release took the heavy-week rule off the accessories card but left it in two other places, so on weeks 3 and 6 the accessories were on the day\u2019s card and still missing from session mode. They are in the walkthrough now, the same as any other week.',
    'Session mode was also dropping them for Grey Man, which is a template that prescribes its own supplementary work \u2014 so the book\u2019s own sets were vanishing on those weeks. Fixed.',
    'What the walkthrough does respect is the skip button on the day. Skip them on the card and session mode will not walk you through them.',
    'The week-ahead summary said "Accessories are off" on a heavy week. It now says they still run, and to cut them back if they start costing you the main lifts.']},
  {v:'3.18',date:'2026-10-19',title:'What the first book actually says',items:[
    'You asked whether the books say to skip accessories on the 3\u00d73 weeks. They do not. That was our rule and it was written to look like theirs, so it is gone. On a heavy week the accessories are still there, with what TB1 actually says next to them: cut them back if they are costing you the main lifts. That is a judgment about how you feel, not about which week it is, and there is now a button to skip them for the day when you make it.',
    'Finding that out turned up why it was wrong in the first place. The extracted text of the first book was saved in a way that made it unreadable to the tools that search it, so searching it for a word returned nothing and the nothing looked like an answer. That file is repaired and reloaded, and a test now refuses a book file that is not readable text.',
    'Same mistake had made the supplements list wrong. TB1 has a full supplements chapter and it is the general one, not the mass one. Creatine, protein, magnesium and caffeine are no longer marked as being for building mass only. Zinc, vitamin D, B complex and fish oil are added, with the author\u2019s own doubts about the last two kept rather than tidied away.',
    'Level 1 and Level 2 are TB3\u2019s idea, so they no longer appear on entries from the other books, and nothing is called mandatory unless you are running a mass template.',
    'Protein powder has come off the list. The books put it on theirs, but it is food, and protein already has a macro target of its own \u2014 having it in both places was counting it twice.']},
  {v:'3.17',date:'2026-10-19',title:'Supplements, with the books\u2019 doses',items:[
    'Tactical Barbell III has a whole chapter on this and TB2 has its own list for conditioning, so the list in Setup is theirs, doses and timing included. Tick what you take and it shows up where you can tick it off.',
    'Level 1 is only mandatory in the context the book wrote it for. On a mass template creatine says the book calls it mandatory. On an Operator cycle it says it is TB3 Level 1 for building mass, which is on offer rather than prescribed, and TB2\u2019s conditioning list takes its place.',
    'You can add your own. Those are marked as yours and carry no dose, because the books do not give one for them and the app should not make one up.',
    'Caffeine and citrulline sit on the session card instead of the check-in, since both have a window in front of training. Creatine gets a run of unbroken days, because the book\u2019s point about it is the doses you do not skip.',
    'The coach can see what you take and how often you actually take it, and knows which came from the books and which are yours.']},
  {v:'3.16',date:'2026-10-19',title:'Accessories remember last time',items:[
    'You have been logging accessory reps and weights and nothing ever read them back, so every session started from a blank slate. Each accessory now shows one line above its sets: what you did the last time you did that movement, and when.',
    'It matches on the movement rather than the slot. If you swapped the lat pulldown for a chin-up, it shows nothing rather than showing you the pulldown numbers to chase.',
    'A session where you added the rows and never filled them in is skipped, so an abandoned entry does not become the thing you are trying to beat.']},
  {v:'3.15',date:'2026-10-16',title:'Status answers three questions first',items:[
    'Status used to hand you the evidence and leave the reading to you. It now opens with three lines: whether you are keeping up, where you are against the book\u2019s six-month mark, and anything worth watching.',
    '<b>Keeping up</b> counts missed sessions against the book\u2019s standard, which is none. The book also warns that most people think they miss fewer than they do, so it shows the real count rather than a percentage that sounds fine.',
    '<b>Progress</b> deliberately does not tell you whether four weeks went well. The book says to compare yourself with yourself no earlier than every six months and to make no judgment before then, so this is a clock to that date plus a list of what has actually been retested. A max that was never retested is the increment doing arithmetic, and it says so.',
    '<b>Watch</b> picks up pain, readiness falling off the week before, and sets that are grinding. The most serious one leads. The old pain banner is part of this now rather than sitting on its own.']},
  {v:'3.14',date:'2026-10-16',title:'Status and History stop overlapping',items:[
    'Status had ten cards and twenty charts on one scroll, and most of those lines were already in History as tables. Status now answers how you are doing and History answers what happened. Maxes by cycle, readiness over 28 days, results per activity and the broad jump all moved to History, which is where the full tables already were.',
    'Strength is five rows instead of five little charts: the lift, your current max, and green or red for where it has gone since cycle 1. The heaviest set you completed moved to History with the maxes table it explains.',
    'Readiness used to appear twice, four cards apart. It appears once now, and all-time adherence went because the heatmap next to it already shows the same thing better.',
    'Macros, bodyweight and energy used to be right at the bottom. They are near the top now, since those are the ones you look at daily. Anything hurting is flagged above the numbers rather than below them.']},
  {v:'3.13',date:'2026-10-16',title:'Everything is big enough to tap',items:[
    'Measured every button in the app and most of them were too small for a thumb. The main button was 38 pixels tall, the small one 30, the segmented pickers 36, a checkbox 18, the days in the week strip 30. The guideline is 44, and it matters here more than in most apps because you are standing up between sets with one hand on the bar.',
    'Nineteen of them are now at least 44 pixels: buttons, pickers, checkboxes, the nav tabs, the week strip, the calendar days, the set buttons, the aims, the timer buttons. Nothing moved or changed color, so it should look the same and just stop missing.',
    'A test reads the stylesheet and fails if anything you can tap is under 40 pixels, so it cannot quietly come back.']},
  {v:'3.12',date:'2026-10-16',title:'The Macros card, redrawn',items:[
    'Three numbers at the same weight did not answer the question the card is actually asked, which is whether you are short. Each macro is now a row \u2014 target, then <b>40 short</b> or <b>On target</b> in words and in color, with the average underneath as the evidence rather than the headline.',
    'The two explanations fold behind one link instead of sitting open under every card, the week picker fills the width, and <b>Add 500 a day</b> is a proper button rather than a small one.']},
  {v:'3.11',date:'2026-10-16',title:'The screen stops being rebuilt',items:[
    'Every change used to throw the whole screen away and build it again, which is why typing in a field could lose your place in it, and why panels had to be taught to stay open. The app now changes only the parts that actually differ.',
    'You should notice it as things holding still: the caret stays where you left it, the page does not jump, and nothing closes under you while you type.',
    'No new libraries \u2014 about ninety lines, and it falls back to the old behavior anywhere it cannot be done safely.']},
  {v:'3.10',date:'2026-10-16',title:'Setup sections stay open',items:[
    'Opening two sections in Setup and then changing a field collapsed one of them. More than one can be open at once now, and which ones are remembered between visits.']},
  {v:'3.9',date:'2026-10-16',title:'Readable section headers',items:[
    'The new Setup section headers shipped as black text on a black bar. The styling referred to two colors that do not exist in this app, so it fell back to hardcoded dark values and painted them over dark text.',
    'Fixed, and the stylesheet now has no hardcoded color fallbacks at all \u2014 a fallback can only ever hide a mistake like that one. A test reads the stylesheet and fails if any color it uses is not one it defines.']},
  {v:'3.8',date:'2026-10-16',title:'Setup, in sections',items:[
    'Setup had become twenty-seven cards on one long scroll, in the order they were written \u2014 your maxes near the top, the wave and the cycle rules twenty cards below. It is six sections now: Program, Training, Alerts and sound, About you, Your data, This app. Program is open when you arrive, and it remembers which one you left open.',
    'Three different cards were called some form of \u201cProgram\u201d. They are <b>Programs and archive</b>, <b>Template and protocol</b> and <b>Start and units</b>.',
    'Your account stays at the top, outside the sections \u2014 signing out should not be two taps inside a closed drawer.',
    '<b>The Guide has moved off the tab bar</b> to the account menu, next to What\u2019s new. Seven tabs fit a phone; eight did not, and the Guide is the one you read on the sofa rather than between sets.']},
  {v:'3.7',date:'2026-10-16',title:'Macro averages, and what they average',items:[
    'The number under each target said \u201c200 g eaten\u201d, which reads as today \u2014 it never was. Grams are logged the morning after, so today\u2019s are never in it. It now says <b>avg 200 \u00b7 40 short</b>, and the card leads with the fact that averages are of days already eaten.',
    '<b>Three windows to average over:</b> this week, 14 days, or this block. The block one counts back to the first week of the cycle, so you can ask whether you are on track for the block rather than how yesterday went.',
    'Each macro says whether you are on target or how far off, with a little tolerance so being two grams out does not read as a miss. The card also says how many days in the window actually have numbers \u2014 and says so plainly when that is too few to mean much.']},
  {v:'3.6',date:'2026-10-16',title:'A warning before the rest ends',items:[
    'A short low tone ten seconds before a rest runs out, so you are back under the bar rather than finding out you are late. <b>Setup \u2192 Sound</b> has it at off, 5, 10, 15 or 30 seconds.',
    'It does not sound like the end of the rest, on purpose: one low note against the finish\u2019s three rising ones, and one short buzz against its long-short-long. You should not have to look at the phone to tell which just happened.',
    'Skipped on a rest too short for it to mean anything \u2014 a fifteen-second rest would otherwise warn you as it started.',
    '<b>The coach can see your macros now.</b> The boxes were there and the numbers were not reaching it, the same way your bodyweight was not a fortnight ago. It gets the grams per day, the two-week average and the target to judge them against.']},
  {v:'3.5',date:'2026-10-16',title:'The coach holds a conversation',items:[
    'It remembers the rest of the exchange, so you can follow up. \u201cWhy?\u201d, \u201cwhat if I ruck instead\u201d, \u201cand the week after?\u201d all work now \u2014 before, every question started from nothing.',
    'The screen reads top to bottom like a conversation, with the box at the bottom. Your question shows up the moment you send it, so a slow answer looks like thinking rather than like nothing happening, and if it fails the text comes back rather than disappearing.',
    '<b>New topic</b> starts a clean thread when you want to change subject rather than carry the last one along.']},
  {v:'3.4',date:'2026-10-16',title:'The coach answers, or says why not',items:[
    'A question came back with the sources listed and no answer above them. The sources come from the app\u2019s own search of your books, so they showed up even though the coach had said nothing \u2014 which made a failure look like a reply. Now an empty answer is an error you can see, and it is not counted against your monthly questions.',
    'Answers also had a length limit they could hit without warning. The limit is nearly twice as high, the coach is asked to keep under about 250 words, and an answer that still runs out says so instead of trailing off.',
    '<b>The web search box is gone.</b> The coach now decides for itself: it reads your books first and searches only when they do not cover the question, and it tells you when an answer came from the web rather than from a book.']},
  {v:'3.3',date:'2026-10-16',title:'Two conditioning days in a row is allowed',items:[
    'The calendar refused to put two hard conditioning days together. It should not have. Tactical Barbell II: \u201cYour HIC and E can be done on any day, not just days 2, 4, and 6. You can do two days in a row, or whatever. As long as you\u2019re hitting your weekly minimums.\u201d',
    'Same for Base Building\u2019s circuits, which were also blocked on our reasoning rather than the book\u2019s. Block I\u2019s guidelines are weekly counts and a rest day, and say nothing about which days.',
    '<b>One rule is left, and it is the book\u2019s:</b> not the same strength session two days running. Zulu\u2019s A and B are different sessions, so those still sit together as intended.',
    'The app still arranges conditioning apart when the week allows \u2014 that is a preference and it says so now, with a note rather than a refusal when you put two together.']},
  {v:'3.2',date:'2026-10-16',title:'Drag a day, and pick what the move means',items:[
    'In <b>Plan \u2192 Calendar \u2192 Rearrange days</b> you can now drag a session onto another day instead of tapping twice. Tapping still works and does the same thing.',
    'A drop asks what you meant: <b>swap the two days</b> so nothing else moves, <b>move it and shift the rest</b> so the week still works, or <b>do both on the same day</b>. Before, it always did the second one.',
    'Combining follows the rule the day view already had: anything can share a day except two lifting sessions, which is a different program rather than a rearranged week.',
    'Where an option is not possible it says why rather than going grey. In a busy week most straight swaps would put two hard days together, and the app names which two and points you at shifting instead.']},
  {v:'3.1',date:'2026-10-16',title:'Goals',items:[
    'A <b>Goals</b> card in Setup: what you are working toward, a date if there is one, where each lift stalls, and anything else worth knowing. Nothing here changes the program \u2014 the coach reads it, so its advice is about your goals rather than about training in general.',
    '<b>Where each lift stalls is the useful one.</b> Write \u201cstalls just off the chest\u201d and the coach can name an accessory for that part of the lift, and the slot to put it in, from the ones the app already offers. It is told not to invent movements that are not there.',
    'A date gets counted down in weeks, so advice can work backwards from it.']},
  {v:'3.0',date:'2026-10-15',title:'Macros',items:[
    'Three boxes in the daily check-in beside the calories \u2014 protein, carbs and fat in grams \u2014 and a <b>Macros</b> card in Status showing the target, what you have actually been averaging, and what to change when the scale stops moving.',
    '<b>If you are building, the target is the book\u2019s.</b> Tactical Barbell III gives the formula outright: bodyweight \u00d7 1.3 for protein, \u00d7 2 for carbs, half for fat. At 185 lb that is 240, 370 and 95 \u2014 the book\u2019s own example.',
    '<b>If you are losing or holding, the numbers are ours</b>, and the card says so. None of the four books cover eating to lose; Mass Protocol is a mass protocol. Protein stays high, fat has a floor, and carbohydrate takes whatever is left of your calorie target.',
    'When a fortnight of weigh-ins goes the wrong way the card offers the book\u2019s answer: another 500 calories a day, in the same ratio. One tap, and it tells you it has been applied. It will not nag you while the plan is working.',
    'Grams count toward the day you ate them, not the morning you typed them in \u2014 the same as the calories have always done.']},
  {v:'2.9',date:'2026-10-14',title:'The bout count, where you can see it',items:[
    'The number of bouts a session is was only ever a grey placeholder in the field, which is easy to miss. It is in three places now, all the same number: the big line at the top of the card, a <b>Use 10 bouts</b> button next to the one for minutes, and the placeholder.',
    'That top line used to describe the format in general \u2014 \u201can easy base, broken by bouts of work\u201d \u2014 even though the app knew exactly what today was. It now reads <b>10 bouts \u00b7 2 min of base between</b>, and follows whichever FOBBIT and length you have picked.']},
  {v:'2.8',date:'2026-10-14',title:'Two fixes on the FOBBIT card',items:[
    'The <b>bouts done</b> field was empty. The app already knows how many bouts the session is \u2014 it is what the timer runs \u2014 so it fills that in as a suggestion now instead of leaving you to count.',
    'Under the FOBBIT picker there was a stray <b>\u201cOurs.\u201d</b> on its own line. It was meant to say where the session came from, and now it does: \u201cFrom Tactical Barbell II\u201d, or for the ones we made up, that the shape is the book\u2019s and the movements are not. <b>Something else</b> has no line at all, since there is nothing to attribute.']},
  {v:'2.7',date:'2026-10-14',title:'Ageless Athlete',items:[
    'The fourth book, and the one still missing. It does not add a different program for older athletes \u2014 it asks that outright and answers no. What changes is the dosing.',
    '<b>Recovery weeks, 3-1-3-1.</b> One after every third training week, so a six-week cycle takes eight. No barbells and no HIC: that is what recharges the nervous system, joints and hormones. Not an off week either \u2014 two easy sessions, kept easy, plus anything you already do and as much mobility as you like. Turning it on suspends the scheduled deload, because these are the back-off.',
    '<b>The in-block check.</b> On the last lifting day before a recovery week, the app offers a heavy single above 95% or a rep max, instead of giving up a whole week to testing. Only if there is something you expect to learn.',
    '<b>Old Warhorse</b>, a four-block template that starts deliberately light and forces the numbers up rather than testing for them. Operator\u2019s percentages throughout; the volume falls block by block, from 5 to 10 sets down to 3 or 4, and the sets stop being flexible once the weights get heavy.',
    '<b>Back \u201cBreak\u201d</b>, for a block when your spine wants a rest. Squat only or deadlift only: one lower-body lift a week, on the last day, worked up to the best set you have that day rather than off a percentage \u2014 then optional down sets at a share of what you just lifted.',
    'There is an <b>Ageless Athlete preset</b> in Setup that turns on the three settings together. It writes them as ordinary settings you can see and undo one at a time, rather than switching the app into a mode.']},
  {v:'2.6',date:'2026-10-14',title:'Tactical Barbell III\u2019s own conditioning',items:[
    'The book does not want you using TB II\u2019s Green and Black while you are building mass \u2014 it provides its own sessions, picked so they support hypertrophy instead of working against it. Both are protocols now, in Setup next to the others.',
    '<b>Green \u00b7 TB III</b> is three easy sessions a week, and goes with Mass, Gladiator and Fighter HT. A ruck of 30 to 60 minutes, a 20 to 30 minute recovery run, and <b>Endurance Predator</b> \u2014 a long walk where every five to ten minutes you break into an all-out sprint.',
    '<b>Black \u00b7 TB III</b> is two short maximal sessions, and goes with Specificity. <b>Anabolic Sprints</b>, 30 m flat out with a walk back, then <b>RESET-20</b> and <b>Hill Sprints</b> taking turns week to week. Long rests on purpose: the point is that every effort is genuinely all out.',
    'Three a week for Green and two for Black are the book\u2019s caps, and Black sessions stay off lifting days because the book asks for that outright.',
    'One old bug turned up while fitting this together: the Move tool had been warning that the Mass template put two lifting days back to back \u2014 which is the book\u2019s own table. It no longer does.']},
  {v:'2.5',date:'2026-10-14',title:'Tactical Barbell III\u2019s Base Building, and its bridge week',items:[
    '<b>A third Base Building option</b>, and it is a different block rather than a variation. Six weeks instead of eight, and only two things in it: strength-endurance three days a week, easy endurance on the days between. No strength week, no HIC, no recovery day.',
    'The reps climb inside the week \u2014 ten, twenty, thirty \u2014 and weeks four to six add five percent to each load. Every session shows the exact percentage rather than a range to guess at. The cluster the book wants is bench, squat, Romanian deadlift and abs, and it is on the picker as <b>TB III barbell</b>.',
    'Endurance is capped at thirty minutes. That is a cap and not a minimum: asked outright whether you can do longer, the book answers no. More endurance than this works against the reason you picked the block.',
    '<b>A bridge week</b> you can drop in from the Plan tab, next to Deload and Retest. Five days of light activity \u2014 walking, an easy swim, yoga, nothing \u2014 and two optional test days. If you do not need new numbers, those are rest days too, and the app says so instead of making you train.']},
  {v:'2.4',date:'2026-10-14',title:'Specificity Alpha and Bravo',items:[
    'The last two strength templates, both from Tactical Barbell III. Three-week blocks, four days a week, meant to follow a stretch of General Mass.',
    '<b>Alpha</b> is half and half. Two maximal-strength days on bench, squat and deadlift \u2014 the deadlift at one work set per session, which is its own programming in this block \u2014 and two hypertrophy days running your own cluster at higher reps.',
    '<b>Bravo</b> drops the barbell work altogether. Four hypertrophy days, eight to sixteen exercises split in two with each half trained twice a week, four to five sets throughout. The back half of the week runs five percent heavier than the front, which is the book\u2019s table, not ours.',
    'A hypertrophy day has no lifts to show you, so the whole session is the cluster, under Supplementary. What goes in it is yours: the book gives sample clusters and leaves the choice open.',
    'Two display bugs turned up while building it. Setup and the Guide were listing Mass and Grey Man as one-day templates, and a prescription\u2019s set ceiling was being dropped from the accessory card.']},
  {v:'2.3',date:'2026-10-14',title:'Sandbag over the shoulder',items:[
    'Ground to shoulder, then keep it going and throw the bag over that shoulder behind you. Turn round, pick it up off the floor, do the other side. Ten of those between each block of base.',
    'It is one movement rather than a pair because each rep is already the whole chain, hip to shoulder to release. Check what is behind you before the first one, and let the bag land rather than trying to guide it down. Same warning as the over-the-bar version: it is explosive hip extension, so if the bag is only going up because your back is rounding, the bout is over.']},
  {v:'2.2',date:'2026-10-14',title:'Every FOBBIT in the books, and the ones the author published after',items:[
    'A FOBBIT was one session with a pairing you picked. It is actually a shape \u2014 hold an easy aerobic base, step off it every so often for a bout of work \u2014 and the sources fill that shape in very differently. So now the app does too.',
    '<b>From the books.</b> The Tactical Barbell II original (two minutes, swings, snatches) and the shorter Mass Protocol one.',
    '<b>From the author\u2019s own articles.</b> Three Mods. <b>Maximal strength</b> buys press volume while you build a base: three reps at 70\u201375% of your 1RM every three to five minutes, and if you have a press max on file the app shows the weight. <b>Strength-endurance</b> rotates push-ups, pull-ups and sit-ups, with a version on a count and a version on a sixty-second AMRAP. <b>Combat</b> runs the other way round, a two to three minute striking drill off sixty to ninety seconds of base.',
    '<b>The rule that changes things.</b> In the author\u2019s words, any FOBBIT over thirty minutes is an E, anything under is a HIC. The Guide has said that for a while and nothing enforced it. It does now, both when the week is laid out and when what you actually logged gets counted, so a forty-five minute FOBBIT stops eating one of your hard days.',
    'Length is picked in minutes rather than rounds, each FOBBIT offers the lengths its source gives, and the card tells you which side of the thirty-minute line you are on. Anything set before this keeps the length it had.',
    'Every entry says where it came from. Five of the thirteen are ours \u2014 the shape is the book\u2019s and the movements are not \u2014 and the Guide says so rather than letting them pass as doctrine.']},
  {v:'2.1',date:'2026-10-14',title:'The FOBBIT card tells you about the one you picked',items:[
    'The day used to describe a FOBBIT as twenty swings then ten snatches per arm whatever you had selected, which was wrong for every option but the kettlebell one.',
    'Now the description is about the format: easy base, step off every two minutes for a set of reps, alternating two movements. The movements themselves come from whichever FOBBIT you are on, and on the easy conditioning week the card shows the halved numbers and says that is what they are.']},
  {v:'2.0',date:'2026-10-14',title:'Sandbag over bar',items:[
    'A third sandbag FOBBIT: five over the bar, then fifteen push-ups, between the two-minute blocks of base.',
    'Two things on it worth saying. Reset the bag on the floor each rep rather than catching it coming back, and keep the bar at the same height every session \u2014 change the height and the count means nothing against the last one. It is explosive hip extension, so it is the first thing to fall apart when you are tired: if the back is rounding to get the bag up, the set is over.']},
  {v:'1.99',date:'2026-10-14',title:'A catalog of FOBBITs',items:[
    'There was only ever one \u2014 kettlebell swings and snatches \u2014 and the movements were a text box you filled in yourself. Now it is a list you pick from, and the day tells you what the two movements are instead of asking.',
    '<b>Two sandbag versions.</b> The standard one is shouldering it ten times alternating, then fifteen bear-hug squats. The heavy one is six ground-to-shoulder per side, then a thirty-meter front carry \u2014 the carry is the rest, so do not put the bag down during it.',
    'Also kettlebell (unchanged), bodyweight for a hotel room, dumbbells, and <b>Something else</b> if you want to type your own pair.',
    'Set a default in Setup and swap it on any single session from that day\u2019s card, the same way the conditioning activity already works. The Guide lists them all with the kit each needs.']},
  {v:'1.98',date:'2026-10-13',title:'Stair machine',items:[
    'Added as a conditioning activity, on hard sessions and easy ones. It logs <b>floors</b> rather than a distance, which is what the console actually counts.',
    'The note on it: hands off the rails. Leaning takes a large share of the work off your legs and makes the number meaningless next to a session where you did not. A floor is not the same on every machine either, so results only mean something against the same one \u2014 which is how the app compares conditioning anyway.']},
  {v:'1.97',date:'2026-10-13',title:'Two sessions on one day, when you need to',items:[
    'You can now move a day\u2019s session onto another day in the same week and do both. Open <b>Move\u2026</b> on the day you lost, and under <b>Two in one day</b> pick where it should go. The day it came from reads as moved rather than missed, and the day it lands on runs the lifting first with the conditioning after.',
    'Swapping days was all the app offered before, which is no help when you have lost a day to illness and want to catch it up rather than shuffle the rest of the week around it.',
    'Tactical Barbell II allows this outright \u2014 it says you can do conditioning on the same days as your strength work, and asks only that the strength work comes first. That is the order the merged day is drawn in.',
    'It will not stack two lifting days, which is a different program rather than a rearranged week, and it says so rather than hiding the option. The note on the picker is honest about the rest: worth it to rescue a session, not worth planning every week.']},
  {v:'1.96',date:'2026-10-13',title:'Plyo days actually look chosen',items:[
    'Tapping a day in the setup wizard did nothing visible. The button sent the day as text and the screen compared it against a number, so no day ever matched and none of them lit up. Fixed, and fixed in a way that cannot happen again to the next field that holds a number.',
    'The two days are one row now instead of two separate pickers, and <b>both chosen days stay lit</b>, numbered in the order the week runs them. Tapping a third replaces whichever you picked longer ago.',
    'Setup uses the identical control, and the sessions are numbered by weekday now \u2014 Plyo 1 is always the earlier one, whichever order you picked them in.']},
  {v:'1.95',date:'2026-10-13',title:'Plyos go where the rest of the settings are',items:[
    'Yesterday\u2019s separate Plyos tab is gone. It did not belong next to Today and Plan \u2014 these are settings, and settings live in Setup like every other part of the program.',
    'Welcome setup now has a <b>Plyos</b> step of its own rather than tucking the question into Conditioning: on or off, one session or two, and which day or days.',
    'Setup \u2192 Plyometrics holds the same four choices afterwards. The phases, the exercises and the pull-back rules stay in the Guide with the rest of the reference, and your broad jump stays on Status with the other trends \u2014 no second copy of any of it.']},
  {v:'1.94',date:'2026-10-13',title:'Plyos get a tab, and can run twice a week',items:[
    'Plyometrics have their own tab now. Which phase you are in and what it asks for, which days they fall on, your broad jump over time, this phase\u2019s exercises with their setup and cues, and the three rules. Logging still happens on the day\u2019s card \u2014 this is the screen for understanding it rather than filling it in.',
    '<b>Two shorter sessions a week</b> is now an option. The week\u2019s contacts are split across the two rather than doubled, so it is the same work with fresher reps in it \u2014 fatigue builds inside a session long before it builds across a week. Two a week is the usual recommendation in the wider plyometrics literature, and the default second day is three days after the first, which is the 48-to-72 hours those sources ask for.',
    'It warns if the two days end up back to back, counting the week as a loop \u2014 Monday and Sunday are next to each other.',
    'On volume the app is making its own call and says so: the published per-session and per-week numbers vary enough between sources that keeping the week\u2019s total fixed is the honest reading.']},
  {v:'1.93',date:'2026-10-13',title:'Plyos are a question now, not an assumption',items:[
    'Welcome setup asks whether you want a plyometrics day at all, and which day to put it on. Until now the app simply gave you one on Thursdays and the only way to move it was a week at a time.',
    'You can also turn them off entirely, which was not possible before. Nothing is lost by doing it \u2014 jumps you have already logged stay, and the day goes back to whatever else it had. Setup \u2192 Plyometrics has the same two choices afterwards.',
    'It tells you what is already on the day you pick: that it is a lifting day and the barbell work would come second, that it is the only day the week has nothing on it, or that your conditioning is running and that is landing work of its own.',
    'One warning it deliberately does not give: that the day before is a lifting day. In a week that alternates, every conditioning day follows one, so it would be true of almost every choice and tell you nothing.']},
  {v:'1.92',date:'2026-10-13',title:'American spelling throughout',items:[
    'The app had drifted into British spelling in about sixty places. All of it is American now, across the screens, the guide and these notes.',
    '<b>Grey Man</b> keeps its spelling: that is Tactical Barbell III\u2019s name for the template, not a color.',
    'If you had edited your mobility list before today, the knee-to-wall entry still finds its instructions under either spelling.']},
  {v:'1.91',date:'2026-10-13',title:'Choose your program when you set up',items:[
    'Welcome setup has a <b>Program</b> step. Every strength template and every conditioning protocol is listed with what it actually is \u2014 how many days, which book, who it suits \u2014 and you pick there rather than discovering later that Setup had a dropdown.',
    '<b>Base Building</b> is on offer at setup now too. Tick it and TB II\u2019s eight-week Block I runs first, with your template and protocol starting when it finishes. If you are also doing a bridge week, Base Building goes after it \u2014 its two strength days need numbers to work from.',
    'The app now tells you when the books object to a pairing, while you are choosing and again on the summary. Mass with Black, for instance: Tactical Barbell II says plainly that it does not recommend it, and why. Gladiator with Black is allowed but wants a training max. Green with a four-day template is more lifting than Green asks for.',
    'They are notes, not locks. The books are advice and you may have your reasons \u2014 the app\u2019s job is to tell you what the page says and then get out of the way.']},
  {v:'1.90',date:'2026-10-13',title:'Mass and Gladiator',items:[
    '<b>Mass</b> is Tactical Barbell III\u2019s headline template and Operator\u2019s forefather. Bench, squat and the weighted pull-up three times a week on alternate days, with the deadlift on a day of its own running its own numbers. Week three drops the third session and peaks instead \u2014 the book\u2019s table leaves that cell empty, so the app does too.',
    'If you can do twelve bodyweight pull-ups, Mass wants weighted ones. If your Lift 3 does not include them it substitutes a pulldown or row, which is what the book says to do \u2014 never the overhead press, because every substitute it names is a pull.',
    '<b>Gladiator</b> is four sessions a week over two pairs: squat and overhead press against bench and deadlift, each pair twice. Week three peaks one lift a session so all four get a turn. The book calls it a specialist and says to use it sparingly, and the Guide says so too.',
    'Seven strength templates now, across all three books.']},
  {v:'1.89',date:'2026-10-13',title:'Grey Man back inside the book\u2019s cap',items:[
    'Single-leg comes off Grey Man\u2019s A day, putting its supplementary clusters back to six exercises \u2014 the ceiling the book sets. Squat is already on that day, so single-leg was the most redundant of the four.',
    'Add it back from Setup \u2192 Accessories if you want it; going over the cap is a choice the book leaves to you, it just is not the default.']},
  {v:'1.88',date:'2026-10-12',title:'Posterior chain on Zulu and Grey Man',items:[
    'Neither had a hamstring job anywhere in the week. Both now carry one on their A day \u2014 the squat-and-bench one, which has no hinge in it \u2014 rather than on the day that already deadlifts.',
    'Zulu runs each half twice a week, so that is two sessions of it. Grey Man is now one supplementary exercise over the four-to-six the book suggests; those clusters are the part the book tells you to choose yourself, so trim whichever you like in Setup.',
    'Defaults only. If you have set your own jobs for those days, nothing moved.']},
  {v:'1.87',date:'2026-10-12',title:'Posterior chain on Operator 1',items:[
    'Operator day 1 now covers posterior chain as well, first in the list, defaulting to the Romanian deadlift. Friday keeps its own, so the hamstrings get two days a week instead of one \u2014 which is nearer right for a program that squats three times and deadlifts once.',
    'If you have already set your own jobs for that day, nothing changed: this is the default list, and yours wins. Add it from Setup \u2192 Accessories if you want it.']},
  {v:'1.86',date:'2026-10-12',title:'elitefts and Westside bands',items:[
    'Both added alongside Rogue in Setup \u2192 Bands, each as a one-tap starting point you then edit.',
    'A difference worth knowing: Rogue publish one figure per band, while elitefts and Westside publish a <i>range</i>. A range cannot be a log entry, so these seed at the midpoint and the card shows you the range they came from.',
    'They also disagree with themselves. elitefts list the Pro Mini at 25\u201354 lb on one page and 5\u201335 lb on another; Westside\u2019s articles quote higher numbers than their product pages, because a band choked round a rack is not the same band doubled over a bar. The figures here are the product-page ranges, and they are a place to start rather than a measurement of your band.',
    'Every band now carries its brand in the name, so two charts can sit in the list side by side without one Red meaning two things.']},
  {v:'1.85',date:'2026-10-12',title:'Supersets, bands, and three movements',items:[
    '<b>Supersets.</b> In Setup \u2192 Accessories, tick \u201csuperset with the next one\u201d on any job. The two then show as one block on the day and as a single step in session mode \u2014 a set of each, back to back, one rest at the end. A job can only pair with one that is free, so pairing something never quietly re-draws a pair you already had.',
    '<b>Bands.</b> Setup \u2192 Bands is a list you keep: each band gets the weight you want it logged as, and it then shows up as a picker on any band movement. There is no color chart, and deliberately so \u2014 Rogue\u2019s own range lists Red twice, at 18 lb and 115 lb, and third-party charts for the same bands disagree by 50%. You can start from Rogue\u2019s published figures in one tap and edit from there.',
    '<b>Reverse hyper</b> added to the posterior-chain list and <b>Cossack squat</b> to single-leg. Romanian deadlift was already there, under both posterior chain and single-leg.',
    'Fixed while in there: pressing Done on an accessory in session mode was writing a lift that does not exist into the day.']},
  {v:'1.84',date:'2026-10-12',title:'A beep that does not stop your music',items:[
    'Setup → Sound is now a three-way choice, and the default is <b>keep my music playing</b>. The beep goes over the top and nothing pauses.',
    'Here is the honest version of why this took three goes. iOS gives a web page one audio channel and one choice about it: share it with your music, or take it. A native app can ask for both at once — take the channel <i>and</i> mix — and that is how the apps you are comparing against do it. The web has no way to ask for that combination. So sharing means the ring switch on the side of the phone can silence you, and beating that switch means pausing your music for a second. You now get to pick which.',
    'In 1.79 I set every phone to take the speaker while chasing a different bug. That is what started the music stopping, and it is undone.',
    'Separately, a real fault: when Spotify or Apple Music starts, iOS moves the page’s audio into a state the code was not checking for, and every beep after that went nowhere. It now wakes it back up.',
    '<b>No sound at all</b> is still there as the third option, and the rest timer still shows a Silent tag with one tap to turn sound back on — which now hands back the music-sharing mode rather than the one that interrupts.']},
  {v:'1.83',date:'2026-10-12',title:'Copenhagen planks',items:[
    'Added to the core movements, so it turns up wherever a core job appears — on any template. Held against a bench, so it logs as bodyweight and asks for seconds rather than a weight.']},
  {v:'1.82',date:'2026-10-12',title:'Grey Man, and supplementary work with real numbers',items:[
    'Second template from Mass Protocol. <b>Grey Man</b> runs two main lifts a day — bench and squat against overhead press and deadlift — then supplementary work of your own choosing, and it swaps which pair opens the week every week. Four days clear for conditioning.',
    'The supplementary cluster is programd, not freeform: four sets of twelve at 55% in week one, climbing to four of eight at 65% in week three, while the main lifts run their own heavier numbers. Setup lets you choose what goes in each of the two clusters, as the book intends.',
    'Because it is programd, it is not skipped on a heavy week. That rule belongs to Operator’s accessories, which are deliberately unprogramd, and it no longer applies to a program that means it.',
    'The accessory editor now lists each cluster once rather than once per day — Zulu was showing both of its lists twice.']},
  {v:'1.81',date:'2026-10-12',title:'Fighter HT, and prescriptions that vary by day',items:[
    'First template from <b>Tactical Barbell III: Mass Protocol</b>. Fighter HT is mass building for the minimalist — squat and bench twice a week, deadlift on its own day, five sets of everything, in three-week blocks.',
    'It needed something the app did not have. Operator, Fighter and Zulu run one prescription for the whole week; TB III’s tables are per day, and sometimes per lift. Fighter HT’s deadlift day goes its own way from week two. A template can now set its own numbers for a given day and lift, and anything that does not falls back to the wave exactly as before.',
    'Week three finishes on an all-out set of whichever lift the day is built around — squat on day one, bench on day two — and the lift card says so.',
    'Blocks are as long as the template’s wave, so Fighter HT runs three weeks where Operator runs six.']},
  {v:'1.80',date:'2026-10-12',title:'The week you just finished stays finished',items:[
    'The week you are in is held loosely on purpose: it is still following your plan, so changing a max or a wave reaches it. Once it passed, the app was letting go of it without writing down what you had actually trained — so that week carried on following whatever the plan said afterwards.',
    'It now gets stamped the moment it becomes history: the sets, reps and percentage you did it at, which program it was, and which Lift 3 each session used. Change anything after that and the week stays what it was.',
    'Related: a cycle’s maxes lock when its last week is done, and “last week” now comes from that cycle’s own wave instead of always meaning week six. Fighter and Zulu both run six, but a shorter wave would never have locked.']},
  {v:'1.79',date:'2026-10-12',title:'A phone that is behind no longer wins',items:[
    'A real bug, found the hard way. When a release changes how your data is stored, the app brings your copy up to date on the way in. It was doing that to the phone’s cached copy <i>before</i> hearing from the server, and that counted as an unsent change — so a device that had not synced for a while would quietly upload its old copy over the newer one.',
    'It now brings the cached copy up to date on screen only, and writes nothing until the server has answered. Whichever copy is actually current is the one that gets saved.',
    'Edits you genuinely made on a phone and have not sent yet still win, which is the whole point of that rule. Only the “I changed nothing, I was just opened” case stops counting.']},
  {v:'1.78',date:'2026-10-12',title:'Green',items:[
    'Tactical Barbell II’s endurance protocol, in both its forms. <b>Green</b> is easy aerobic work most days, one strength-endurance circuit a week, and a hard session every other week — for rucking, selection prep and long events. The book runs it beside two lifting days, so it sits best with Fighter.',
    '<b>Green · Progressive SE</b> is the no-equipment variation: three circuits and three easy sessions a week, climbing over a three-week block. It does no barbell work at all, which the book is explicit about, so it sets your strength template aside while it is running and hands it back when you switch off.',
    'The week layout learned the difference between a hard session and an easy one. Two easy aerobic days can now sit side by side — Green’s own template does exactly that — while hard days are still kept apart. A rest day survives in every combination.',
    'The Guide has a Programs section listing every template and protocol, and how the week gets built from the two.']},
  {v:'1.77',date:'2026-10-12',title:'Zulu',items:[
    'TB1’s four-day template. The cluster splits in two and each half runs twice a week, which is why Zulu’s lifting days sit back to back — they work different lifts, so that pairing is the template rather than a mistake. The app knows the difference now and only warns when the same half would land twice running.',
    'Which lifts go in which half is yours to set, in Setup → Program. It starts on the book’s suggestion — squat and bench against deadlift and your Lift 3 — and neither half can be left empty.',
    'Four lifting days plus three conditioning sessions does not fit in seven days, so the third one rides along after the barbell work on day 1 instead of taking your rest day. That is exactly what Tactical Barbell II’s own “Black + Zulu” week does, and the day gets a full conditioning card under the lifts.']},
  {v:'1.76',date:'2026-10-12',title:'Fighter, and a program you choose',items:[
    'Setup → Program now lets you pick your strength template and your conditioning protocol separately, which is how the books put it — Tactical Barbell II’s sample weeks are headed “Black + Zulu”, “Black + Operator”, “Black + Fighter”. The week gets built from the two.',
    'First new one is <b>Fighter</b>: TB1’s two-day template, on days 1 and 4 where the book puts them, with its own wave (3–4 sets, a three-week block run twice) and its own accessory jobs, since two days have to cover what three did.',
    'Each template keeps its own wave, so you can switch across and back without losing numbers you have tuned.',
    'Weeks you have already trained keep the program they were done under. Switching now changes this week and the ones ahead, and leaves your history as what you actually did.',
    'More templates and the Green protocol are next. Nothing changes unless you go and change it — Operator and Black are still the default.']},
  {v:'1.75',date:'2026-10-09',title:'Nudge the ramp, and a beep you can test',items:[
    'Warm-up sets now have − and + beside them in session mode, stepping by that lift’s rounding increment. The bar does not come in every weight a percentage asks for, and what you set is written to that warm-up row, so the plates and the “Next” line follow it.',
    'Third go at the rest beep, and this time with the actual causes. On iPhone the ringer switch silences the kind of sound the app was making, so the beep now also plays as a media clip, which that switch does not touch, and the app asks for the audio mode that is meant to be heard.',
    'There was also a real bug underneath: after the phone had locked, the three notes were being scheduled against a clock that had stopped, so they went nowhere. They now wait for the sound channel to actually wake up.',
    'And Setup → Sound has a <b>Test the beep</b> button. It plays the real rest-end alert and tells you what it found — whether the channel opened, whether this device can vibrate at all (an iPhone cannot, ever), and what to try. If it is still silent, that panel copies as a bug report.']},
  {v:'1.74',date:'2026-10-08',title:'Plyos move, and the warm-up gets a clock',items:[
    'Plyos are no longer stuck to the Thursday conditioning session. Open any day in a training week, tap Move…, and pick a day under Plyometrics. It moves them for that week only; picking Thursday again puts them back.',
    'The week strip, the calendar feed and the CSV all name the day, so you can see where the plyos are without opening it.',
    'Whatever was already on the day you pick stays where it is. Plyos go first, and if they land on a conditioning day you still get the ten minutes in between. Put them on a rest day and they are the session.',
    'Rest between warm-up sets is 90 seconds. The 30 and 45 second options are gone — they are not long enough once the bar is heavy — and if yours was set that low it has been moved up to 90. A longer rest you chose yourself is left alone, and the running timer still takes +30s as many times as you want.',
    'Every warm-up and mobility movement with a time on it now has a ⏱ beside it inside session mode, the same as on the day’s card. You no longer have to start the guided run-through just to get a timer.']},
  {v:'1.73',date:'2026-10-08',title:'Conditioning gets its own questions',items:[
    'Conditioning days now ask what matters too, but with their own questions: hitting every round, warming up before the hard efforts, holding the pace without fading, keeping the easy periods genuinely easy, finishing able to do one more, cooling down, and logging the number.',
    'Four of those the app counts for you from what you logged. The three about pacing it asks, because only you know where the effort went.',
    'A question that cannot apply is not asked \u2014 a steady session is never asked about rounds. And if the same thing keeps slipping it tells you what that usually means for conditioning, which is going out too hard rather than being unfit.']},
  {v:'1.72',date:'2026-10-08',title:'Aims on lifting days only',items:[
    '\u201cWhat matters today\u201d now appears on Operator days only. Every question on it is a lifting question, so it had no business turning up before a bike session or a test day.',
    'The note you leave still carries forward from any session, conditioning included \u2014 that part was never lifting-specific.']},
  {v:'1.71',date:'2026-10-08',title:'One shared exercise list',items:[
    'The accessory movements everyone can choose from are now a single shared list, curated from the Admin tab rather than added privately by each person. If something you do is missing, it gets added for everyone.',
    'A movement can be retired rather than deleted. It stops being offered to anyone choosing fresh, but stays with whoever had already picked it until they change it themselves \u2014 your program does not get rewritten in the middle of a cycle because a list changed.',
    'Anything you added yourself before this still works wherever you had chosen it, and Setup says so.']},
  {v:'1.70',date:'2026-10-08',title:'Three fixes to the calendar',items:[
    'Moving days around in a Base Building week could put the two circuits on consecutive days, which is the one arrangement that block is built to avoid. It will not any more.',
    'A retest week with a big cluster was testing four lifts on the Saturday while the Friday sat empty. It now splits them across Thursday, Friday and Saturday, the same way the bridge week does \u2014 tired singles measure fatigue, not strength.',
    'Changing your deload or retest spacing mid-week could turn the week you were halfway through into a different kind of week. It now takes effect from next week. Your wave and maxes still apply from this week, as before.']},
  {v:'1.69',date:'2026-10-08',title:'Swimming stays in meters',items:[
    'Swim distances are always in meters now, whichever units the app is set to \u2014 a pool is measured in meters and that is not a matter of preference. Same for the rower and ski erg, which read meters on their own displays.',
    'Everything you measure yourself \u2014 running, trail, hill sprints, rucks, hikes \u2014 still follows your setting.']},
  {v:'1.68',date:'2026-10-08',title:'Distances in your own units',items:[
    'Interval distances for running, trail running and hill sprints were always shown in meters, even with the app set to pounds and miles. They now follow your unit setting like everything else \u2014 yards on imperial, meters on metric.',
    'The rower and ski erg still read in meters whichever setting you use, because that is what the machine in front of you says.']},
  {v:'1.67',date:'2026-10-08',title:'Hill sprints',items:[
    'Hill sprints are their own activity now, rather than something to write into the Other box. Pick them on any hard conditioning day and log the distance, with elevation counted the way it is for trail runs, rucks and hikes.',
    'The card carries the warm-up and the thing worth knowing: the incline caps your top speed, which takes most of the hamstring risk out of sprinting, but they are hard on calves and Achilles and they are a true anaerobic effort. Walk down slowly, and stop when your times start slipping.']},
  {v:'1.66',date:'2026-10-08',title:'What matters today',items:[
    'Before a session you can now pick up to three things to pay attention to \u2014 finishing every set, a proper warm-up, keeping technique tight, stopping short of failure, and so on. Three is the limit on purpose: any more and none of them is a focus.',
    'Afterwards you get an account of them. The ones the app can see \u2014 sets, warm-up, grinders, accessories, mobility \u2014 it counts for you. The ones only you can judge, like technique, ask you once with three buttons.',
    'The note you write at the end is now shown to you before your next session of the same kind. Your last squat note turns up before you squat again. It used to go into a table and stay there.',
    'If the same focus slips two sessions out of three, it says so once \u2014 and for technique it says what that usually means, which is the weight rather than the concentration.']},
  {v:'1.65',date:'2026-10-08',title:'Accessories in session mode',items:[
    'Session mode used to hand you the accessories as one list of tick boxes. Each job is its own step now, after the lifts: it says what is doing it, you can swap it for that session if the bar is taken, and you log the weight and reps as you go.',
    'Each one has its own rest timer, 90 seconds by default rather than the two to five minutes the main lifts use. The \u00b130s buttons on the timer still work if that is wrong for a given movement.',
    'They also count toward the session progress bar now, instead of being invisible to it.']},
  {v:'1.64',date:'2026-10-07',title:'A silent timer says it is silent',items:[
    'If you have Silent timers on, the rest timer now shows a <b>Silent</b> tag you can tap to turn sound back on. It was off the whole time and nothing said so, which reads exactly like a broken beep.',
    'Silent was also suppressing the vibration, which it had no business doing \u2014 vibrating does not interrupt your music. It buzzes now whatever the sound setting says. (iPhones cannot vibrate from a web app at all, so there it really is screen and notifications only, and Setup now says that instead of claiming otherwise.)']},
  {v:'1.63',date:'2026-10-07',title:'Confirmation boxes you can actually type in',items:[
    'Typing an address to confirm an admin restore or removal kicked you out of the box after every character. Fixed \u2014 the caret stays where it was.',
    'Same cause, quieter symptom: in Setup \u2192 Accessories, the \u201cAdd it\u201d button for your own exercise never came alive while you typed a name. It does now.']},
  {v:'1.62',date:'2026-10-07',title:'Restore a backup for someone',items:[
    'An administrator can now list a person\u2019s backups and put one back for them, rather than talking them through doing it themselves.',
    'It works the same way restoring your own does: whatever they have at that moment is saved as a \u201cbefore restore\u201d copy first, so it can be undone from their own Backups screen. It needs their address typed back to confirm, and it is written to the audit log along with which backup it came from.']},
  {v:'1.61',date:'2026-10-07',title:'The audit log keeps up',items:[
    'Exports were being recorded but the panel was showing a snapshot from before you did them. It loads by itself now, has its own Refresh, and the screen\u2019s Refresh reloads it too.',
    'Renamed from \u201cWhat administrators have done\u201d to Audit log, and a removal now says what it actually took \u2014 documents, backups, calendar feed, alerts \u2014 with the time in your own timezone rather than UTC.']},
  {v:'1.60',date:'2026-10-07',title:'Admin is a tab',items:[
    'Administration has moved out of Setup into its own tab, next to Guide. It only appears if your address is named as an administrator, and it stays put when you open the app offline.']},
  {v:'1.59',date:'2026-10-07',title:'Administration',items:[
    'Groundwork for other people using this. If your address is named as an administrator, Setup gains an Administration card: who is using the app, how much they have logged, when they were last active and whether their backups are verifying.',
    'It can export someone\u2019s data whole, and remove an account entirely \u2014 their plan, every session, all their backups, their calendar feed and their alerts. That needs the address typed back to confirm, cannot be aimed at your own account, and is written to a record you cannot edit from the app.',
    'It deliberately cannot read anyone\u2019s training log. Counts and dates are enough to run the thing; their sessions are theirs.',
    'If nobody is named as an administrator, none of this exists.']},
  {v:'1.58',date:'2026-10-07',title:'JM press',items:[
    'Added to the triceps list, alongside the pushdown, skullcrusher, close-grip bench, overhead extension, dip and kickback.']},
  {v:'1.57',date:'2026-10-07',title:'Carries last',items:[
    'On OP3 the carry now comes at the end of the accessories rather than in the middle, so a fried grip is not making the curls and rows that follow it worse.']},
  {v:'1.56',date:'2026-10-07',title:'A shoulder press and a raise',items:[
    'Shoulders were one job doing two things. There is now a Shoulder press on OP1 \u2014 dumbbell press, Arnold press, landmine, push press, machine, kettlebell or pike push-ups \u2014 and a Lateral raise on OP2.',
    'That keeps the overhead pushing away from whichever day your main overhead press lands on, with the raises on the other day where they cost you nothing.',
    'Anything you had already picked or logged for shoulders is treated as the lateral raise, which is what it was.']},
  {v:'1.55',date:'2026-10-07',title:'Shoulders off the press day',items:[
    'Shoulder work moves to OP1 and the row moves to OP2, so side delts are not being hammered on the same day as the overhead press and the row is there to balance it.',
    'Rear delts stay with the shoulders on OP1 rather than following the row \u2014 that slot is shoulder health, not back volume. If you would rather it moved, it is two taps in Setup.',
    'OP1 is now shoulders, rear delt, core, biceps, triceps. OP2 is horizontal pull, pull-ups, biceps, triceps. OP3 is unchanged.',
    'This changes the defaults. If you have already edited a day\u2019s jobs in Setup, that day keeps what you set.']},
  {v:'1.54',date:'2026-10-07',title:'Arms on every lifting day',items:[
    'Biceps and triceps are on all three Operator days now, rather than one each.',
    'Which turned up something: the exercise for a job used to be one choice everywhere, so arms three times a week meant the same curl three times a week. You now pick per day \u2014 barbell curl on Monday, hammer on Wednesday, incline on Friday, if that is what you want.',
    'Setup is tidier as a result. One switch at the top chooses whether you are setting up this cycle or later ones, and each day lists its jobs with the picker right there.',
    'Anything you had already chosen has been carried across to every day that uses it.']},
  {v:'1.53',date:'2026-10-07',title:'Accessories, properly',items:[
    'Accessories are no longer a list of text with a tick. Each lifting day covers a few jobs \u2014 a horizontal pull, some core, a carry \u2014 and you choose the exercise that does each one, from a catalogue of about sixty. Setup \u2192 Accessories.',
    'The choice is per cycle, like your cluster lifts, because that is what it is. And if the barbell is taken, swap it on the day: that session uses what you picked and is logged as it, your block is untouched, and the card marks it \u201ctoday only\u201d.',
    'Sets, weight and reps are logged like the main lifts now, so curls have a history. Or just tap Mark done if you would rather not count.',
    'Missing a movement? Add it under Your own, with the job it does and the kit it needs. It then appears everywhere the built-in ones do.',
    'Old ticks are brought across and pinned to the right job. They used to be stored by position, so editing a day\u2019s list quietly re-pointed every one of them \u2014 that cannot happen now.']},
  {v:'1.52',date:'2026-10-07',title:'Backups that check themselves',items:[
    'Every backup is now read straight back after it is saved and checked against what it should contain. Setup \u2192 Backups says when it was last checked, and warns you loudly if one ever fails. \u201cThere are backups\u201d and \u201cthe backups are good\u201d are different claims.',
    'If you ever use the app on two devices at once and both are offline, and both change the same day, the one that syncs last used to quietly win. It still wins, but the day is now listed in Setup under Changes that crossed, so you can check it rather than wonder.',
    'Behind the scenes: restore, the calendar feed and the data routes all have proper tests now. A day that cannot exist, like the 31st of February, is no longer accepted by either.']},
  {v:'1.51',date:'2026-10-07',title:'A second look at odd numbers',items:[
    'Type a bodyweight of 2050 or a 4000 lb squat and the app now says so underneath the box. It still keeps exactly what you typed \u2014 it is a second look, not a rule.',
    'The ranges are wide on purpose, so a heavy squat or a light bodyweight never gets questioned. They follow your units too, so kilograms and centimeters are judged on their own terms.',
    'The reason it matters: one slipped weigh-in feeds your 7-day average, your protein target, your weighted pull-up load and your burn estimate for a fortnight before it washes out.']},
  {v:'1.50',date:'2026-10-07',title:'If it breaks, it tells you',items:[
    'If the app ever hits a bug while drawing a screen, you now get a short explanation, a Reload button and a Copy details button \u2014 instead of a blank page halfway through a session, which is what used to happen.',
    'The last five problems are listed in Setup under Problems, so if something goes wrong on Tuesday you can still send me the details on Wednesday. They are kept on your phone and never sent anywhere on their own.',
    'Your training is never at risk from this. A drawing error does not touch what you have logged.']},
  {v:'1.49',date:'2026-10-07',title:'Today got quicker',items:[
    'With a year of training logged, the Today screen was taking about seven times longer to redraw than it needed to. Every tap of a set button rebuilt your entire personal-records list eight times over, scanning every session you have ever logged, to render one small card.',
    'It is worked out once now and reused until something actually changes. On a phone that is the difference between a tap feeling instant and feeling like it hesitated.',
    'Nothing looks different and nothing you have logged is affected. The Status tab is unchanged \u2014 it is slower to open than Today, but you open it on purpose rather than mid-set, so it was left as it is.']},
  {v:'1.48',date:'2026-10-07',title:'Icons update when they change',items:[
    'Housekeeping. The home-screen app keeps a copy of the icons, the app manifest and the page itself so it opens instantly offline, and that copy is thrown away and refetched whenever one of them actually changes. It used to depend on me remembering to bump a number by hand, which is the kind of thing that gets forgotten and leaves an old icon on your home screen looking like a failed update.']},
  {v:'1.47',date:'2026-10-07',title:'Backups keep the right things',items:[
    'Your automatic Sunday backups and the ones you take by hand no longer compete for the same space. The last 26 Sundays are kept, about six months, plus the newest six you took yourself and the newest six taken before a restore.',
    'Before this they all shared one pool of 26, so tapping Back up now a few times quietly deleted that many weeks of automatic history. That was the history worth keeping.',
    'Nothing is deleted purely for being old. The most recent backup of each kind stays however long it has been there, so a few months away from training never leaves you with nothing to go back to.']},
  {v:'1.46',date:'2026-10-07',title:'Backups moved',items:[
    'Your weekly backups are stored somewhere better suited to them. Nothing changes in the app: Setup \u2192 Backups looks the same, has the same list and the same Back up now button.',
    'Every backup taken before today is still there and still restorable. Nothing was moved or rewritten \u2014 the app simply looks in both places.']},
  {v:'1.45',date:'2026-10-07',title:'Training time and reminders',items:[
    'The calendar feed can book sessions at the time you actually train instead of leaving them as all-day entries. Setup \u2192 Calendar feed \u2192 In the calendar \u2192 At a set time, then give it your usual time. Weekends can have their own.',
    'Each session takes as long as it really takes: 75 minutes for a lifting day, 90 for a retest, and for conditioning whatever the interval timer says that format runs to, so a 23-minute MAP session books 23 minutes rather than a round hour.',
    'Reminders, off unless you pick one: at the start, or 15 minutes, half an hour, one hour or two hours before. If you keep all-day entries you can still have 8pm the night before, which is the one worth having for packing a bag.',
    'The time is local wherever you are. Set 6am and it stays 6am in another country instead of sliding with the time difference.']},
  {v:'1.44',date:'2026-10-07',title:'How to use the calendar feed',items:[
    'The Guide has a Calendar feed section now, with the actual steps for both phones. iPhone is two taps. Android needs a computer, because Google Calendar won\u2019t add a subscription from the phone app, and then one easy-to-miss step: turn Sync on for the new calendar in the Google Calendar app or it never shows up on the phone.',
    'It also covers what the feed does and doesn\u2019t carry, how often it updates and why Google is slow about it, and how to revoke the address if it ever gets out.',
    'Fixed quietly in the last deploy: the feed used to take a few seconds to fill after you switched it on, so subscribing immediately could fail. It\u2019s ready as soon as the address appears.']},
  {v:'1.43',date:'2026-10-07',title:'The plan in your calendar',items:[
    'Setup \u2192 Calendar feed gives you a private web address for your plan. Subscribe to it and every session turns up in your phone\u2019s calendar as an all-day entry, with the lifts, the sets and reps, and the weight to put on the bar.',
    'On iPhone there\u2019s an Add to iPhone button that opens Calendar straight away. On Android, add the address in Google Calendar on a computer and it syncs down to the phone \u2014 Google refreshes on its own schedule, which can take a day.',
    'It is read-only and it keeps itself up to date. Move a week, change a max, swap a lift, and the calendar follows next time you open the app. Eighteen weeks ahead and a fortnight behind.',
    'The address is private but it isn\u2019t a login, so treat it like a password. New address issues a fresh one and kills the old link. The feed carries your schedule only \u2014 no logs, maxes or measurements.']},
  {v:'1.42',date:'2026-10-07',title:'A version stamp on your data',items:[
    'Housekeeping you shouldn\u2019t ever notice. Your saved data now carries a version number, and the app knows how to bring older data up to date when it loads it.',
    'The useful half: if a phone or tablet is running an out-of-date copy of the app and your data has moved on since, it now stops and tells you instead of saving over something it doesn\u2019t understand. Reload and it\u2019s fine. Before this, an old device could quietly undo a setting and nothing would flag it.',
    'Some old warm-up and set logs were stored in a shape the app has to work around. They\u2019ve been tidied up as part of this.']},
  {v:'1.41',date:'2026-10-07',title:"Swap an exercise on the day",items:[
    "Tap any exercise on a strength-endurance day and you can change it for that session. The bar is taken, so row becomes swings. Pick from everything the app knows, or type your own.",
    "You can add and remove exercises the same way, so a day's circuit doesn't have to be the cluster you set up.",
    "It only touches that day. Your default cluster and every other session stay exactly as they were, and \u201cBack to Barbell\u201d puts the day back if you change your mind."]},
  {v:'1.40',date:'2026-10-07',title:"Base Building",items:[
    "You can drop Tactical Barbell's Block I in as your next cycle. Plan tab, open Change on any future week, and pick Base Building. Eight weeks, straight from the book's template, and Operator picks up afterwards at the same maxes.",
    "Weeks 1 to 5 are endurance and strength-endurance with no barbell work at all. Weeks 6 to 8 taper the long sessions and bring back two strength days and the aerobic HIC sessions.",
    "Strength-endurance circuits are a new session type. Pick a cluster, tick each exercise off per circuit, and the rest timer runs short between exercises and two minutes between circuits.",
    "The book's four clusters are built in, bodyweight, barbell, kettlebell and dumbbell, and you can write your own in Setup. Switch cluster on any single day from the session card.",
    "There is a strength-first version too, which lifts for the first five weeks and does the circuits in the last three. The book only says to reverse it and gives no rep numbers for those late weeks, so the app ramps 3×30, 3×40, 3×50, and says so.",
    "The Guide has the whole eight-week table, the circuit rules and the clusters."]},
  {v:'1.39',date:'2026-10-06',title:"Climbing counts, and a word after you lift",items:[
    "Elevation now turns into distance. A thousand feet of climbing counts as a mile, so five miles with 3,000 ft of gain shows as eight miles flat. The raw numbers stay on screen, the equivalent sits next to them.",
    "That is also what \u201clast\u201d and \u201cbest\u201d compare for trail runs, hikes and rucks, so a brutal climbing day stops looking worse than an easy flat one.",
    "Status has a climbing total: this week, the last four weeks, and whether that is up or down on the four before. The factor is in Setup if a thousand feet isn\u2019t your mile.",
    "After a lifting session there are two more questions. How did it move, easy or about right or hard. And did anything hurt: nothing, a niggle, or sharp pain, and where.",
    "A niggle is only ever reported back to you. Sharp pain on a lift holds its max at the end of the cycle instead of adding to it, twice and it comes down, and the review says which joint it was. Both show on Status if they keep turning up."]},
  {v:'1.38',date:'2026-10-06',title:"Elevation gain on rucks too",items:[
    "Rucking asks for elevation gain now, the same as trail runs and hikes. It sits next to the pack weight, which is the pairing that actually tells you what the session was."]},
  {v:'1.37',date:'2026-10-06',title:"Trail running, and elevation gain",items:[
    "Trail run is in the activity list now, next to Run / sprints. It warms up and advises differently: pace means nothing on uneven ground, so the hard efforts go by breathing, and the downhills are the part that leaves you sore two days later.",
    "Trail runs and hikes have an elevation gain box. Five miles with 100 feet of climbing isn\u2019t five miles with 3,000, and now the log says which one you did.",
    "It shows up in History next to the distance and in the sessions CSV. Nothing in the programming uses it yet, it\u2019s there to be looked at.",
    "Feet if you train in pounds, meters if you train in kilos."]},
  {v:'1.36',date:'2026-10-06',title:"The screen stays on, and the beep comes back",items:[
    "The screen now stays awake for the whole session, not just while a rest is counting. Before, it let go the moment a rest hit zero, so it would go dark while you were actually lifting.",
    "That was also why the rest between working sets often didn\u2019t beep. Once the screen had slept, iOS had muted the app\u2019s audio and the app never woke it back up. It does now, every time you come back to it.",
    "The rest between warm-up sets used to be labeled \u201cRamp rest\u201d, which reads like something off a bike test. It says \u201cWarm-up rest\u201d.",
    "The screen is held while session mode or a guided warm-up is open, and while any timer is running. A paused timer lets it sleep."]},
  {v:'1.35',date:'2026-10-05',title:"A timer for anything",items:[
    "There\u2019s a \u23f1 at the end of the tab row now. Tap it and you get a countdown or a stopwatch, on any tab, with no session started and nothing logged.",
    "Pick 30 seconds, 1, 2, 3, 5 or 10 minutes, or type the minutes you want. \u00b130s while it runs, and pause and resume whenever.",
    "It runs on its own. Start one while a rest or an interval is going and both keep counting, stacked at the bottom of the screen.",
    "It beeps and speaks when it finishes, same as the rest timer, and sends a notification if you have rest alerts on and nothing else is using them.",
    "Lock the phone or reload the app and it\u2019s still right, because it counts to a fixed time rather than ticking. One left running overnight clears itself."]},
  {v:'1.34',date:'2026-10-04',title:"Longer rests between warm-up sets",items:[
    "The rest between ramp sets was 45 seconds, which is too short once the bar gets heavy. It\u2019s 90 seconds now.",
    "You can change it, and it\u2019s per lift. Open the warm-up block on a lift card and pick 30s, 45s, 60s, 90s or 2 min. Deadlift can sit longer than the pulldown if that\u2019s what you want.",
    "The rest before your first working set hasn\u2019t changed. That\u2019s still the lift\u2019s own rest, somewhere between 2 and 5 minutes.",
    "Mid-rest, the \u00b130s buttons on the timer work the same as always, and now they nudge the warm-up rest too."]},
  {v:'1.33',date:'2026-10-02',title:"Add a set without leaving the session",items:[
    "There\u2019s a + at the end of the sets on every lift card now. Tap it and you get another one. It applies to that lift on that day and nothing else, so your program stays put and the next session is back to normal.",
    "Session mode has the same thing: \u201c+ One more set\u201d on the last working set, so you don\u2019t have to drop out of full screen just to decide you\u2019ve got another one in you.",
    "Tapped it by mistake? \u201cRemove the last set\u201d puts it back. Once you\u2019ve ticked a set it stays, so you can\u2019t lose work you actually did.",
    "It stops at ten sets a lift, which is where Ageless Athlete draws the line. Set a higher ceiling for the week in Setup if you want more."]},
  {v:'1.32',date:'2026-10-02',title:"Optional sets",items:[
    "Every week of the wave can have an \u201cUp to\u201d number in Setup now. Leave it blank and nothing changes. Put something higher than the prescribed sets and the extras show up on the lift card as dashed buttons. Take them or don\u2019t; the day counts as done either way.",
    "It\u2019s the one bit of Operator I/A that works on a fixed calendar: you pick the volume session by session. Ageless Athlete goes up to ten sets a lift and reckons a couple of extra ones are the gentlest way to put size on, especially on weighted pull-ups.",
    "Deadlifts have always worked like this, one set required and up to three. They go through the same code as everything else now instead of being a special case in six different places.",
    "The wave table in Setup fits on a phone again."]},
  {v:'1.31',date:'2026-10-02',title:"FOBBITs, from the book this time",items:[
    "The bursts are sets of reps, not timed intervals. The book alternates twenty kettlebell swings with ten snatches per arm. The 30 to 90 second burst picker was something I made up, and it\u2019s gone.",
    "The timer holds at each set now instead of counting down. Step off, do the reps, tap Done, and the base picks up again. That\u2019s how the session actually runs, since only the base is on the clock.",
    "You pick the length: 15 minutes of base for the easy version with the reps halved, 20 standard, 30 hard. The card and the timer finally agree on that number instead of quietly adding the bursts to it.",
    "Movements are named, along with the swaps the book allows. Dumbbells instead of kettlebells, a push-press instead of the snatch, and rowing, skipping, cycling or stairs instead of running."]},
  {v:'1.30',date:'2026-10-02',title:"Run it by the book",items:[
    "The default cadence is the book\u2019s now: two six-week cycles, then a retest. That\u2019s twelve weeks between tests, which it calls the best length for a strength phase. Six weeks is the minimum if you\u2019d rather test often, and waiting longer is fine too. If the loads still feel heavy, keep your numbers and test when they feel solid.",
    "No scheduled deload by default. Operator doesn\u2019t have one. It runs cycles back to back and retests, and the recovery it asks for is a full week or more off every three to six months, which you add from the Plan tab. The scheduled light week is still there if you want it, labeled as ours rather than the book\u2019s.",
    "Setup tells you whether your cadence matches, with a <b>Match the book</b> button that sets both at once and says what it moved. Nothing changes until you tap it."]},
  {v:'1.29',date:'2026-10-02',title:"Checked against the books",items:[
    "Conditioning eases off on the weeks your lifting is heaviest. Weeks 3 and 6 of every cycle are the 90% and 95% weeks, so conditioning drops to fewer rounds and a shorter steady session and the heavy lifting gets the energy. The day says so, so an easy week doesn\u2019t read like one you let slip.",
    "The strength wave checks out. Weeks 5 and 6 really are 3\u00d75 at 85% and 3\u00d72 at 95%. That was the open question sitting behind every heavy week in the app, and nothing needed changing.",
    "FOBBITs were timed wrong. The twenty minutes counts the easy base only, so the bursts sit on top and the whole thing runs about thirty. Ten bursts now, not six, and the timer alternates Burst A and Burst B because the session alternates two movements.",
    "The rest note on heavy squat and deadlift days gives the real figure: five to ten minutes is normal at that load, not five."]},
  {v:'1.28',date:'2026-10-02',title:"FOBBITs can\u2019t be benchmarks",items:[
    "A FOBBIT has no single number you can compare between sessions, since the work is whichever movement you picked. So it\u2019s off the benchmark list. Pinning one would have left Status telling you the benchmark was overdue no matter how many you\u2019d done.",
    "They still count everywhere else: the weekly minutes, the rotation nudge and the log."]},
  {v:'1.27',date:'2026-10-02',title:"FOBBITs",items:[
    "FOBBIT is a conditioning format now. You keep moving on an easy base (slow jog, skipping, easy spin) and break it every two minutes with a 30 to 90 second burst of something else: kettlebell swings, burpees, a sandbag. Twenty minutes, no ground to cover, hardly any kit.",
    "The timer runs it the right way round for once. It opens on the base, puts a base either side of every burst, and doesn\u2019t bolt a warm-up on the front, since the base already is one. Burst length is pickable at 30, 45, 60 or 90 seconds.",
    "There\u2019s no calorie or distance box, because the work is whatever movement you chose. You log the minutes, the bursts and what you did. The card also says the thing that\u2019s easy to get wrong: past 30 minutes it stops counting as a HIC and turns into an easy session."]},
  {v:'1.26',date:'2026-10-02',title:"Tidying after a full read-through",items:[
    "The suggested-minutes explanation is its own sentence now, instead of trailing off a dash after the button.",
    "The lift and the Lift 3 swap both say \u201cthis session\u201d. One of them used to say \u201ctoday\u201d for the same thing."]},
  {v:'1.25',date:'2026-10-02',title:"Fix the squashed banners",items:[
    "The blue Bridge week notice, and every other info banner, was being crushed into a 22-pixel circle with its text spilling out behind the cards. The style for the new movement info button shared a name with the banner\u2019s own. Both look right again."]},
  {v:'1.24',date:'2026-10-02',title:"Make the info button work",items:[
    "The little info marker next to each warm-up and mobility movement did nothing when you tapped it in 1.23. It\u2019s a real button now. Tapping it opens the movement underneath the row, and leaves the tick box alone, which the old one didn\u2019t."]},
  {v:'1.23',date:'2026-10-02',title:"The warm-up explains itself",items:[
    "All 28 warm-up and mobility movements get the same treatment as the plyo drills and jump tests: setup, execution, cues, and the mistakes that actually matter. Tap the name on any checklist and it opens underneath, and the whole lot is browsable in the Guide.",
    "They\u2019re written around how these go wrong rather than how they go right. The couch stretch is useless without the pelvic tuck, knee-to-wall is useless if your heel lifts, and a bent-knee calf stretch is a different muscle from the straight-leg one rather than a repeat of it."]},
  {v:'1.22',date:'2026-10-02',title:"A note that counts",items:[
    "The bridge week\u2019s 5RM+Spin Saturday said \u201ctest these first, two lifts per day keeps the numbers honest\u201d even on days it only had one lift. With two Lift 3 movements turned on, Friday takes one and Saturday takes the other, so it names that lift now instead of talking about two."]},
  {v:'1.21',date:'2026-10-02',title:"Pull-up road, benchmarks and plan previews",items:[
    "A pull-up card on Status that strings your test sets into a road: hangs and negatives, band-assisted volume, clean reps, ready to load, weighted. It tells you which rung you\u2019re on and how many reps to the next one, and Wednesday\u2019s pull-up accessory prescribes that rung instead of a generic line.",
    "Benchmark conditioning sessions. Pick one activity and format, repeat it, and compare it against itself. It\u2019s charted on Status and chased up on the day it\u2019s due. The app picks the pairing you repeat most until you pin one in Setup \u2192 Conditioning.",
    "The app notices when you stop rotating. Six hard sessions in a row on the same format or the same machine gets you a nudge, because Black rotates on purpose.",
    "Changing the deload cadence, or adding, skipping or removing a week, now tells you what moved (\u201cretest 11/30 \u2192 12/7\u201d) in the undo toast instead of silently re-planning everything after it."]},
  {v:'1.20',date:'2026-10-01',title:"Show the arithmetic",items:[
    "The suggested minutes show their working now: \u201cUse 23 min \u2014 8 min warm-up + 15 min of intervals, from 8 rounds (there is no easy period after the last one, so 8 \u00d7 hard + 7 \u00d7 easy)\u201d. Eight rounds of a minute on and a minute off is fifteen minutes of work, not sixteen, because the timer doesn\u2019t make you stand there resting once the last one is done.",
    "The warm-up checkbox says what it costs: five minutes plus three pickups is about eight, not five."]},
  {v:'1.19',date:'2026-10-01',title:"Silent timers, and minutes without them",items:[
    "Silent timers, in Setup \u2192 Sound. On iPhone, any sound a web app makes takes over the audio session and pauses your music, which is why the interval timer kept stopping it. Silent turns off the beeps and the spoken cues and leaves the countdown, the vibration and the screen to do the work, so your music keeps going. Rest alerts still arrive as notifications, which never touch audio.",
    "You can log minutes on any conditioning session now, not just LISS. There\u2019s a one-tap button with the planned length of that format, including whatever warm-up and cool-down you ticked. Change it if you did more or less.",
    "If you do use the timer, it records the minutes it actually ran when you finish, for every format rather than only LISS.",
    "The minutes-per-week card shows this week\u2019s total while it\u2019s still your only week, instead of nothing at all."]},
  {v:'1.18',date:'2026-10-01',title:"Fold the weekly check-in away",items:[
    "Once the weekly check-in has measurements in it, it collapses to one line with the date and your body fat, and you can fold it shut. Before, it only did that if you\u2019d logged on an earlier day, so filling it in this morning left the whole form sitting on Today for the rest of the day.",
    "Open it again and the numbers are still editable, so a typo is one tap away rather than a lost week."]},
  {v:'1.17',date:'2026-10-01',title:"Define your own lift variants",items:[
    "The generic Back squat has gone from the squat list. If you\u2019re back squatting it\u2019s high bar, low bar or a safety squat bar, so those are the choices. High bar is the reference the others are measured against, and the safety squat bar has joined at about 90% of it.",
    "Setup \u2192 Lift variants will take your own, for either lift: a name, and what share of the reference lift it carries. Pin squats, tempo work, a bar the list has never heard of. They turn up everywhere the built-in ones do, including the cycle picker, the one-session swap on Today and the export, and they work the same way.",
    "Not sure what percentage to give it? Use what you can actually lift on it against what you lift on the reference. The form says so."]},
  {v:'1.16',date:'2026-10-01',title:"The lift you pick is the lift",items:[
    "Pick trap bar deadlifts and you get trap bar deadlifts everywhere: the 5RM day, every lifting day, the session screen and the export. The max you enter is read as that lift\u2019s max and used as it stands. Before, it quietly treated your number as a conventional max and scaled off it, which isn\u2019t what you asked for.",
    "The choice is per cycle, because that\u2019s how Tactical Barbell works. You pick your cluster lifts for a block and run them for the block. Setup \u2192 Lift variants sets this cycle and what later cycles start on, separately.",
    "For one session, a taken rack or a sore back, the lift\u2019s card on Today still swaps it and only that session. The weight is scaled from the lift your cycle is built on and the card says so plainly, so a one-off never looks like a program change.",
    "Retest and bridge weeks always measure the lift the cycle runs on, even if you swapped a session that week."]},
  {v:'1.15',date:'2026-10-01',title:"The main squat is barbell only",items:[
    "Goblet and double kettlebell front squats have left the squat variants, for the same reason the RDL left the deadlifts: what you can hold runs out long before your legs do, so there\u2019s no one-rep max to run the program\u2019s percentages against. Both slots are barbell movements now, and every one of them has a sensible share of your main lift\u2019s max.",
    "They\u2019re still in the app where they earn their place. The travel week\u2019s squat slot reads goblet, double KB front or DB front squat.",
    "If you had one selected, your squat goes back to the back squat and your maxes are untouched."]},
  {v:'1.14',date:'2026-10-01',title:"RDL is an accessory, not a deadlift",items:[
    "The Romanian deadlift is out of the deadlift variants. No lockout and no reset on the floor, so there\u2019s no real one-rep max to run percentages against. It\u2019s a hamstring accessory, and it\u2019s named as one in Friday\u2019s posterior chain slot now.",
    "If you had it selected, your deadlift goes back to conventional and your maxes are untouched."]},
  {v:'1.13',date:'2026-10-01',title:"Squat and deadlift variants",items:[
    "Pick which squat you\u2019re running (back, high bar, low bar, front, box, paused, Zercher, goblet or double kettlebell front) and which deadlift (conventional, sumo, trap bar, deficit, snatch-grip, paused, blocks or RDL). Setup \u2192 Lift variants sets the default, and the lift\u2019s card on Today has a picker for swapping a single session.",
    "The weight follows. Each variant carries a share of your main lift\u2019s max: a front squat at 85%, a trap bar pull at 105%, a deficit at 90%. The card says where the number came from. Tested the variant for real? Enter its max in Setup and that gets used instead.",
    "Goblet squats, kettlebell front squats and RDLs have no honest percentage of a barbell max, because what you can hold runs out before your legs do. They ask for their own number rather than inventing one.",
    "Your stored maxes don\u2019t move, and retest and bridge weeks always measure the reference lift, whatever you\u2019ve been running day to day. The CSV export gets a variant column."]},
  {v:'1.12',date:'2026-10-01',title:"A weekly check-in",items:[
    "Measurements have moved out of the daily check-in into a weekly one. It sits on Today from the start of each training week until you fill it in, so a weekly number gets asked for weekly instead of being buried under Optional every morning.",
    "It shows last week\u2019s numbers as placeholders, works out the body-fat estimate as you type, and says how far it\u2019s moved since the last one. Log it on any day of the week and it collapses to a one-line summary for the rest of the week."]},
  {v:'1.11',date:'2026-10-01',title:"A burn rate that keeps up with you",items:[
    "Your burn is a running estimate now, recalculated every day from the 28 days behind it, so it follows a metabolism that adapts instead of holding a number worked out once. A Burn over time chart shows it moving. If it\u2019s fallen 200 a day over a long cut, the card says so and suggests a maintenance break rather than a bigger deficit.",
    "It doesn\u2019t go quiet while you\u2019re getting started. Before there\u2019s enough data it\u2019s the formula, then a blend, then entirely your own numbers after six weeks of logging weight and calories. The card always says which one you\u2019re looking at, and how many weeks are left before the formula drops out.",
    "Stop logging calories for a while and it falls back to the formula and tells you, instead of quietly showing a stale number."]},
  {v:'1.10',date:'2026-10-01',title:"Calories, burn rate and body fat",items:[
    "Calories go in the daily check-in, under yesterday\u2019s eating. Once you\u2019ve got a few weeks of them next to your weigh-ins, Status works out what you actually burn: your average intake against what the scale trend did about it. That number is yours, not a formula\u2019s. It already accounts for your job, your training and your metabolism.",
    "Until there\u2019s enough data it falls back to Mifflin-St Jeor from your height, sex, age and activity (new fields in Setup \u2192 About you), and it tells you which of the two you\u2019re looking at. The two usually disagree, and when they do, yours wins.",
    "Weekly neck, waist and hip measurements, also in the check-in, turn into a body-fat estimate by the US Navy tape method, charted next to your waist. Expect it to be within 3 or 4 points. It\u2019s a direction, not a number.",
    "If your goal is set to lose or build, the card suggests a daily intake off your measured burn rather than a generic one.",
    "Calories, measurements and the body-fat estimate are in the CSV export too."]},
  {v:'1.9',date:'2026-10-01',title:"Bodyweight, properly charted",items:[
    "Bodyweight has its own card on Status: every weigh-in as a faint line, the 7-day average solid on top of it, and the range switchable between 30 days, 90 days and the whole program. Above the chart you get the current average, your latest reading, the change across the range and the change per week.",
    "The change across a range compares the first few weigh-ins with the last few rather than the first reading with the last, so one heavy morning can\u2019t set the headline.",
    "It also says how many of the days in the range you actually weighed in on. The average is only as good as how often you get on the scale."]},
  {v:'1.8',date:'2026-10-01',title:"Status charts",items:[
    "Three additions to Status. Conditioning minutes per week over twelve weeks, counting what you logged or, where you didn\u2019t, the length that format\u2019s timer would have run. An adherence heatmap: twelve weeks of sessions, green for done, red for missed, dashed for rest days. And under each lift, the heaviest set you actually completed, with what it implies about your 1RM when you logged your own weight for it. A set done exactly as prescribed only restates the max it was calculated from.",
    "Fixed: the account menu\u2019s Profile and settings and What\u2019s new buttons did nothing in 1.7. Sign out was fine."]},
  {v:'1.7',date:'2026-09-30',title:"Upper body, travel weeks, a new mark and an account menu",items:[
    "Optional upper-body power on Thursdays. Each phase gives you movement slots (a total-body throw, a push, rotation, a pull) and you fill each one from whatever you\u2019ve got: slams, scoop tosses and wall throws with a med ball, plyo push-ups and explosive pull-ups with nothing, DB snatches, high pulls and speed presses with a bar, or band rows and rotational punches on the road. Every movement has a full entry in the Guide. Off by default, five minutes, and the first block to cut when you\u2019re pulling back.",
    "An account button in the top right with your initials. Tap it for the address you\u2019re signed in as, Profile and settings, What\u2019s new, and a plain Sign out, which used to be one small link near the bottom of Setup. The button carries a sync dot too: green saved, amber saving, red offline or signed out. Setup opens with an Account card saying the same thing.",
    "\u201cPlyo: Extensive\u201d no longer sits on the week header every day of a cycle week. It shows on the plyo day, where it carries the contact target as well (\u201cPlyo: Extensive \u00b7 ~60 contacts\u201d, halved when you halve the session), and the phase description says what extensive means: volume over intensity, plenty of contacts, none of them all-out.",
    "The bridge week\u2019s 5RM+Spin Saturday has the spin on it now: an activity picker, somewhere to log the minutes, and the interval timer, under the lifts. The label promised easy cardio and the card only had the lifts. The retest week\u2019s mobility-only Tuesday is labeled Mobility instead of Easy for the same reason.",
    "Jump tests warm you up first. The bridge week\u2019s jump day showed the three fields and nothing else. It now has the warm-up and the pogo/skip/submaximal-jump drills above them, like every retest week does. The vertical and the standing triple jump finally have library entries, so the \u24d8 on each field tells you how to perform it and, more to the point, how to measure it the same way every time.",
    "Travel week: add one from the Plan tab and the cycle pauses for a week of dumbbell and bodyweight work. Nothing touches your maxes and it stays out of the end-of-cycle review.",
    "Launch screens on iPhone instead of a white flash.",
    "A new logo, the OB monogram, on the icon, the login page, the launch screen and now the app header."]},
  {v:'1.6',date:'2026-09-30',title:"Records, coaching and polish",items:[
    "Personal records across every program, with a card on Today whenever you set one.",
    "A week summary at the start of each week: last week\u2019s sessions, readiness and bests, then what this week holds.",
    "Guided warm-up and mobility: one movement at a time, timers that run both sides, and optional auto-advance.",
    "Bodyweight runs off a 7-day average now, for the chart, the weekly rate, your protein target and the trend advice.",
    "Appearance: Match device, Light or Dark, plus gym mode for bigger buttons and firmer edges.",
    "A session complete card listing what was logged and what\u2019s still open.",
    "Undo for set ticks, moved days, lowered maxes and more.",
    "Twenty-eight automated tests over the calculations, run before every deploy."]},
  {v:'1.5',date:'2026-09-30',title:"Spoken cues, clarified",items:[
    "Spoken cues have their own Setup card and a Try a cue button. They were off by default and easy to miss.",
    "Deloads and retests moved to their own step in the welcome setup, away from conditioning.",
    "Siri announcements looked into and closed: iOS won\u2019t read a web app\u2019s notifications aloud."]},
  {v:'1.4',date:'2026-09-29',title:"Warm-ups, mobility and the calendar",items:[
    "The warm-up is a checklist with hold timers, in full or the seven-minute version.",
    "Every session ends with a mobility block matched to what that day loaded.",
    "A calendar view of the whole plan, and rearranging sessions straight from it.",
    "Move a session to another day and the week reshuffles itself. It won\u2019t put two strength days or two hard conditioning days together.",
    "Hiking joined the conditioning activities, and the last ramp set now gets a full rest before the first working set."]},
  {v:'1.3',date:'2026-09-29',title:"In the gym",items:[
    "Session mode: one set at a time, full screen, with rests starting themselves.",
    "Session mode on test days, ramping to a target and logging the result.",
    "A drawn barbell with your gym\u2019s plates, and a warning when a weight can\u2019t be loaded.",
    "Spoken cues for interval changes and the end of a rest.",
    "Restore from any backup or a downloaded file, with a safety backup taken first.",
    "A guided welcome setup for anyone new."]},
  {v:'1.2',date:'2026-09-29',title:"People, programs and export",items:[
    "Everyone signing in gets their own program, history, backups and alerts.",
    "Archive a program and start over, carrying your maxes or re-testing.",
    "CSV export of sessions and lifts across every program.",
    "A guided interval timer for every Black format.",
    "Choose how often deloads are scheduled, with a check-in every second cycle.",
    "The home-screen app tells you when a new version is ready."]},
  {v:'1.1',date:'2026-09-29',title:"Alerts, plyos and safety nets",items:[
    "Rest alerts that reach the phone while it\u2019s locked.",
    "The full plyometric program and exercise library.",
    "Past weeks are locked, so changing a setting never rewrites history.",
    "An end-of-cycle review that suggests each lift\u2019s next max.",
    "Weekly backups, and conditioning on more than the Echo bike."]},
  {v:'1.0',date:'2026-09-29',title:"First release",items:[
    "Operator and Black on a rolling calendar: bridge week, six-week cycles, deloads and retests, with no end date.",
    "Working weights, plate math, ramp sets and set tracking.",
    "A daily check-in that scores readiness and adjusts the day\u2019s advice.",
    "A Status dashboard for cycle position, adherence and trends.",
    "An offline home-screen app with a per-lift rest timer.",
    "Lift 3 variants, including weighted pull-up math."]},
];
