# Working in this repo

## Branches and pull requests

- `main` is the shared branch. Never commit or push to it directly.
- Do all new work on a feature branch cut from the latest `main` (for example `feature/round-timer` or `fix/last-round-clear`), then open a pull request into `main`.
- Keep each branch to one change. Start a new branch for unrelated work.
- After a pull request merges, start the next piece of work from the updated `main`.

## Before opening a pull request

- `npx tsc --noEmit` is clean.
- `npm test` passes.
- If you changed the rules or a default setting, update `docs/game-design.md` to match.
- If you changed `lib/db/schema.ts`, run `npm run db:generate` and commit the migration. Keep migrations additive (see README).

## Where things are

- Game rules: `docs/game-design.md` is the source of truth. The engine in `lib/game/engine.ts` must stay deterministic so the server can replay tap logs.
- Every tunable number lives in `lib/settings-defs.ts` and is editable in the admin panel.
- See `README.md` for the stack, environment variables and local setup.
