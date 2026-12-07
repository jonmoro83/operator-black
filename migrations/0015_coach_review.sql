-- The weekly review of a coach-built plan (asked 2026-12-07) is stored as that week's
-- debrief. When the coach changed the plan, what it changed is kept here as JSON:
-- {name, at: [plan week numbers], weeks: [the new weeks], what: [one line a change]}.
-- Empty for a debrief that changed nothing, and for every cron debrief.
ALTER TABLE coach_debrief ADD COLUMN adjust TEXT NOT NULL DEFAULT '';
