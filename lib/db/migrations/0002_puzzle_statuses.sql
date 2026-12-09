-- owner-approved: Gabriel asked for draft / accepted / scheduled statuses (2026-12-09). This renames the old values in place; no rows are removed.
-- Old statuses: approved (reviewed, waiting for its date) and published (has run).
-- New: accepted (reviewed, in the pool) and scheduled (on the schedule for today or later).
-- A published puzzle that only ever ran as an unreviewed fallback (never put on a date by an admin) goes back to draft, so it is reviewed before it can run again.
UPDATE "puzzles" SET "status" = CASE
  WHEN "status" = 'published' AND NOT EXISTS (
    SELECT 1 FROM "schedule" s WHERE s."puzzle_id" = "puzzles"."id" AND s."filled_by" = 'admin'
  ) THEN 'draft'
  WHEN EXISTS (
    SELECT 1 FROM "schedule" s
    WHERE s."puzzle_id" = "puzzles"."id" AND s."day" >= (now() AT TIME ZONE 'America/New_York')::date
  ) THEN 'scheduled'
  ELSE 'accepted'
END
WHERE "status" IN ('approved', 'published');
