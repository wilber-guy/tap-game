# Word Tap

A daily category game: a grid of words (3 x 7 by default) sits under a category, and the player taps every word that fits before the bar runs out. Rules live in [docs/game-design.md](docs/game-design.md), which is the source of truth.

## Stack

One Next.js 16 app (App Router, TypeScript) on Vercel, Neon Postgres through Drizzle, and the Anthropic API for drafting puzzles. No separate backend.

| Path | What it is |
| --- | --- |
| `lib/game/engine.ts` | The rules engine. Pure and deterministic: fixed 16 ms ticks, so a tap log replays to the same score. Tested in `engine.test.ts`. |
| `lib/brand.ts` | The game's name and placeholder logo mark, so a rename is one edit. |
| `lib/settings-defs.ts` | Every tunable from the design doc (25 gameplay, 10 creation) with defaults, ranges and cross-checks. |
| `lib/puzzles/` | Layout (seeded starting board, deck order, lifespan spread), validation (arguable words, match counts, bot simulations in both refill modes), and the hand-written seed puzzles. |
| `lib/server/` | Database-backed modules: settings, gates, puzzles and the daily fallback, AI drafting with the cost ledger, admin queries. |
| `app/` | `/` today's puzzle, `/day/<date>`, `/puzzles` (all puzzles, numbered, no dates; `/archive` redirects here), `/admin/**`, `/api/play`, `/api/leaderboard`, `/api/jobs`. |
| `scripts/migrate.ts` | Runs before every Vercel build: applies migrations (with a production guard against destructive SQL) and seeds the test puzzles into an empty database. |

## How a game is checked

Taps are judged in the browser so they feel instant (each puzzle ships its fit scores to the client). When a game ends the browser sends its tap log; the server replays it with the same engine and stores the play as `verified` when the replay matches the reported score under the current rules. The leaderboard counts each player's first play of a puzzle.

## Puzzles and the schedule

- A puzzle stores its whole content in `puzzles.content` (grid size, rounds, words with a fit per round, starting board, deck).
- Statuses: draft (not reviewed), accepted (reviewed, in the pool), scheduled (on a date from today on; goes back to accepted once its dates pass). `schedule` maps dates to puzzles.
- When today's first player arrives and nothing is scheduled, an accepted puzzle fills it (`lib/puzzles/fallback.ts`): by default one that has never run, else the one that ran longest ago. Drafts never run on their own.
- Admin tabs: Puzzles (every puzzle, with filters and search), Schedule (calendar plus the accepted and scheduled pool), Create (AI drafts and hand-made puzzles).
- AI drafts run in the background after the admin presses Draft (Next.js `after()`), with progress in `jobs` and every paid call in `usage_ledger`.

## Environment variables

| Variable | Used for |
| --- | --- |
| `DATABASE_URL` | Pooled Postgres URL |
| `DATABASE_URL_UNPOOLED` | Direct URL for migrations (optional) |
| `ADMIN_PASSWORD` | Opens `/admin` |
| `ANTHROPIC_API_KEY` | AI puzzle drafting |
| `SEED_TEST_PUZZLES` | Set to `0` to skip seeding the test puzzles into an empty database |

The game is open to anyone with the link. A hosted deployment with no `ADMIN_PASSWORD` keeps `/admin` locked; locally with no password set, admin is open.

## Contributing

Work on a feature branch cut from `main` and open a pull request into `main`. Never push to `main` directly. See [CLAUDE.md](CLAUDE.md).

## Local development

```
npm install
export DATABASE_URL=postgres://...      # any Postgres
npm run db:migrate                      # migrate and seed
npm run dev
npm test                                # engine and validation tests
```

After editing `lib/db/schema.ts`, run `npm run db:generate` and commit the new migration. Keep migrations additive; a production build refuses one that drops, deletes, updates, renames or retypes unless it carries a `-- owner-approved: <why>` line.

## Known gaps (next steps)

- No resume of a game in progress after a reload.
- No sound, intro animation or share button yet.
- Drafting runs inside a request's lifetime (up to 300 s) rather than a durable workflow; a slow Opus draft at high effort can time out.
- Category cooldown and "new words" rules are given to the model in the prompt but not yet checked by validation.
- Accounts: players are anonymous device ids with an optional display name.
