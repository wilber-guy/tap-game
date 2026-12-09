# Word Tap: Game Design Doc

> Source of truth for game rules. Copied from the Claude Doc on 2026-12-08: https://claude.ai/artifact/TfhEEykftyWEUMMruWU6jY. Update this file in the same pull request as any rule change.

2026-12-08 · @Gabriel

*Editing rule: this doc holds only what is decided or currently proposed. Keep it concise, and remove anything decided against.*

## Overview

Word Tap is a daily category game: a 3-column by 7-row grid of words sits under a category ("Pet"), and the player taps every word that fits before a 25-second bar runs out. Then a new category appears ("Mammal") and the board keeps flowing: tapped words fade and refill, and untouched words slowly decay so the board never goes stale.

Design pillars:

- **Read fast, tap fast.** Every round is a few seconds of scanning and a burst of taps.
- **Speed wins.** Faster play earns more per tap and reaches more words, so two flawless players are still separated on the leaderboard.
- **Fair boards.** Every category starts with enough matching words on the board to be worth playing.
- **Generous matching, harsh mistakes.** A debatable word counts as correct (a horse is a pet). A clearly wrong tap costs points and leaves a slow-fading red tile.
- **Two-meaning words.** Each puzzle includes words that fit more than one of the day's categories, such as "bat" for Animal and Sports gear. They count for any of them.
- **One shared puzzle.** Every player gets the same categories, the same starting board in the same positions, and the same deck order. Past days stay playable.
- **Everything tunable.** Every number in this doc is an admin-panel variable (see Tunable variables).

## Core game loop

A game is a run of timed rounds, one per category in the puzzle, played on a single board that persists across rounds.

1. **Game start.** The board shows the puzzle's fixed starting layout: the same 25 words in the same positions for every player.
2. **Round start.** The next category appears above the grid and the timer bar fills. Empty slots refill from the deck. If fewer than `min_matches_at_round_start` live tiles match (default 4), the oldest non-matching tiles expire early and the next matching words in the deck replace them.
3. **Play.** The player taps tiles. A correct tap scores and fades quickly; a wrong tap costs points and fades slowly. Each emptied slot refills after `refill_delay_ms`.
4. **Warning.** When `timer_warning_s` remain (default 5 s), the bar turns red and a clock tick starts that speeds up as time runs out.
5. **Round end.** The round ends when the bar reaches zero, or early once every slot has settled and no live tile matches the category. If the player tapped every match that appeared (none expired untapped), that is a round clear and earns a bonus.
6. **Intermission.** A short pause (`round_intermission_ms`) while the category swaps. The timer and tile decay are paused.
7. **Repeat** from step 2 until an end condition is met (see End conditions).

Throughout every round, untouched tiles age and fade on their own and are replaced when they expire, so words that fit no category cycle off the board.

## Board and tiles

Each of the 21 slots holds at most one tile, and every tile moves through the same states: it appears, lives, leaves by one of three exits, and its slot refills.

A word always stays on one line. Long words shrink to fit their tile instead of wrapping. The grid is 3 or 4 columns by 4 to 8 rows, set in admin; changing it re-lays out today's, future and draft puzzles, while past puzzles keep their grid.

A wrong tap lingers almost four times longer than a correct one, so mistakes stay visible on the board.

| State | What the player sees | Tappable | Ends when |
| --- | --- | --- | --- |
| Appearing | Word fades or pops in | No | `appear_ms` passes (default 250 ms) |
| Live | Word at full strength, slowly dimming with age | Yes | Tapped, or its lifespan runs out |
| Cleared (correct) | Green flash, points float up, quick fade | No | `correct_fade_ms` passes (default 400 ms) |
| Cleared (wrong) | Red flash, points lost, slow fade | No | `incorrect_fade_ms` passes (default 1500 ms) |
| Expired | Already-dim word fades the rest of the way, no score change | No | `expire_fade_ms` passes (default 600 ms) |
| Empty | Blank slot | No | `refill_delay_ms` passes (default 1000 ms), then a new word appears |

### Tile decay

- Each tile gets a lifespan when it appears: `tile_lifespan_s` (default 30 s) plus or minus a random `tile_lifespan_jitter_pct` (default 25%), so tiles don't all expire together. The spread is fixed in the puzzle, so it is identical for every player.
- For the first `decay_visual_start_pct` of its life (default 50%) a tile is at full opacity. After that it dims smoothly to `decay_min_opacity` (default 0.4) at the moment it expires, so players can see which words are about to leave.
- Lifespans only tick while a round is running. They pause during the intermission.
- An expired tile costs nothing, even if it matched the current category.
- Setting `tile_lifespan_s` to 0 turns decay off.

### Refill

- Each puzzle has one ordered deck, the same for every player. Each deck word belongs to a round.
- `refill_mode` sets how the deck is drawn. In `continuous` mode (default) a refill takes the next word in the deck regardless of round, so a faster player gets further through it and sees more words. In `per_round` mode refills come only from the current round's words, so every player meets the same words each round.
- A word is skipped if it is on the board right now, or if the player already tapped it correctly this game.
- A correctly tapped word is retired for the rest of the game. A word that expired or was tapped wrongly can return later, typically when it fits a later category.
- When no word is available, emptied slots stay blank.

## Categories and timer

Each puzzle has an ordered list of categories, one per round, and each round runs for `round_duration_s` (default 25 s) unless the player clears it early.

### Daily puzzle

- There is one puzzle per calendar date. Today's puzzle is what a player sees when they open the game.
- Every puzzle that has come out stays playable from the All puzzles list. The list shows no dates: puzzles are numbered in the order they first ran (Puzzle 1, 2, 3...), a puzzle that ran on more than one date appears once, and future puzzles stay hidden (beta testers with `open_puzzles` on see them marked Coming). Each row shows whether this device has played it and the score.
- Every player screen except the board carries a header with the logo (home to today's puzzle), Today and All puzzles. The name and placeholder logo live in `lib/brand.ts`.
- A puzzle has `rounds_per_puzzle` rounds (default 4), set when it is created. A round may carry its own duration, so a hard category can get more time.
- Every date always has a puzzle. See Puzzle pipeline for how puzzles are made and what happens when none was approved.

### Timer bar

- Sits directly under the category and spans the grid width.
- Shrinks smoothly from full to empty over the round, animated every frame rather than ticking per second.
- Normal color until `timer_warning_s` remain (default 5 s), then red. An optional pulse (`timer_warning_pulse`, default on) adds urgency.
- Pauses during the intermission and when the app is backgrounded.

## Sound and feedback

Every tap and milestone gets a small reward. Rule: nothing ever pops up over the cards while a round is being played. Celebrations live in the top bar and as a glow around the edge of the screen.

Sounds are synthesized in the browser (no audio files) and start on the player's first tap. On iPhone they play even with the ringer switch on silent, like a game app; the in-game mute button silences them.

- **Correct tap.** A soft pop whose pitch climbs a pentatonic scale with the streak (two octaves, then it holds). The points float up from the tapped tile, and the score counts up over `score_countup_ms`.
- **Wrong tap.** A dull thud, a 30 ms vibration (Android only), and the score counts down in red.
- **Streak call-outs.** The multiplier bumps on every rise. Every `streak_callout_every` correct taps in a row (default 5), and when the multiplier reaches `streak_max`, a "5 in a row!" call-out briefly replaces the round line in the top bar, the screen edge glows gold, and a sparkle sound plays.
- **Streak break.** Losing a streak of at least `streak_break_min` taps (default 3) cracks the multiplier in two with a falling sound.
- **Round clear.** A chime, a green glow around the screen edge, and a confetti burst (`confetti_pieces`) in the top bar.
- **Last seconds.** While the bar is red, a tick that quickens from once a second to about four times a second (`warning_ticks`).
- **Mute.** A speaker button on the play screen and the start card. The choice is remembered on the device. `sound_volume` sets the overall level.

Players who ask their device for reduced motion get no confetti or cracking multiplier.

## Scoring

Every tap is either correct or wrong: correct when the word's fit score for the current category is at or above `accept_threshold`, wrong otherwise. A correct tap is worth 100 points plus speed and streak bonuses; a wrong tap costs 50 and breaks the streak.

| Event | Points (default) | Notes |
| --- | --- | --- |
| Correct tap | +100 (`points_correct`) | Base value before multipliers |
| Speed bonus | +0 to +50 (`speed_bonus_max`) | Scales with time left in the round: full bonus at the start, 0 at the buzzer |
| Streak multiplier | x1.0 rising by 0.1 per correct tap, up to x2.0 (`streak_step`, `streak_max`) | Applies to base + speed bonus. Resets on a wrong tap. Carries across rounds |
| Wrong tap | -50 (`points_incorrect`) | Not multiplied. Resets the streak |
| Round clear | +200 (`round_clear_bonus`) | Every match that appeared in the round was tapped; ends the round early |

The score never drops below 0. Matching words left untapped at the buzzer cost nothing. A word that fits several of the puzzle's categories is correct in any of their rounds, but can be scored only once.

Worked example: a player on a x1.3 streak taps "cat" with 20 of 25 seconds left. Speed bonus = 50 x 20/25 = 40. Points = (100 + 40) x 1.3 = 182, and the streak rises to x1.4.

## End conditions

The game ends when the puzzle's last category finishes, or earlier if the board runs too thin to play.

1. **Puzzle complete.** The final round's timer reaches zero, or the round is cleared. This is the normal ending.
2. **Board too thin.** At a round start, after refills and top-up, the deck is spent and fewer than `min_live_tiles` tiles are live (default 6). Puzzle validation should make this rare.
3. **Quit.** The player leaves. The score so far is saved, and the puzzle counts as played.

The end screen shows the final score, rounds played out of the puzzle's total, correct and wrong taps, best streak, and each category with the words the player found and missed.

### Plays and leaderboard

- Each puzzle has its own leaderboard. A player's first play of a puzzle is the one that counts, whether played on its date or later from the All puzzles list.
- Later plays of the same puzzle are practice and are not ranked.
- Older puzzles keep their grid, rounds and words, and use the current gameplay settings for timing, points and the accept threshold.

## Data model

Each puzzle is self-contained: it stores its own words, categories and fit scores, so there is no global word-to-category map to build or maintain. "Dog" can be a Mammal today, a Pet next week and Four-legged next month, scored fresh each time.

| Entity | Key fields | Purpose |
| --- | --- | --- |
| Word | text, last used date, times used | Shared vocabulary that grows as puzzles are made. Tracks reuse |
| Category | label, last used date, words used last time | A category and when it last ran, to enforce its cooldown |
| Puzzle | made-for date, status (draft, accepted, scheduled), structure snapshot | One day's game. The snapshot holds grid size and round count |
| Puzzle round | puzzle, order, category, duration override | One round and its category |
| Puzzle word | puzzle, word, starting slot or deck position, round, lifespan offset | Every word the puzzle uses: where it starts, or where it sits in the deck |
| Puzzle fit | puzzle, word, category, fit (0 to 1) | How well each word fits each category in this puzzle |
| Play | player, puzzle, score, tap log, first play or practice | One player's result |

### Fit scores

- Every word in a puzzle gets a fit score from 0 to 1 against every category in that puzzle. A 100-word, 10-round puzzle has about 1,000 scores.
- A tap is correct when fit is at or above `accept_threshold` (default 0.4). The default sits low on purpose so debatable words pass: Dog as a Pet is 1.0, Horse as a Pet about 0.6, Cheetah as a Pet about 0.1.
- The threshold is read at play time, so sliding it in the admin panel changes every puzzle immediately, including past ones.
- **No arguable wrong answers.** A word whose fit for any category in the puzzle falls between `reject_ceiling` (default 0.15) and `accept_threshold` is kept out of that puzzle. Setting the two to the same number removes the gap.
- **Two-meaning words.** A word can pass the threshold for several categories in one puzzle. "Bat" is correct under Animal and under Sports gear, whichever round it is tapped in.

### Reuse

- **Words** can repeat freely, even on consecutive days (`word_cooldown_days`, default 0).
- **Categories** repeat only after `category_cooldown_days` (default 14). When one returns, at least `category_new_words_pct` (default 30%) of its matching words must be different from its last run.

## Puzzle pipeline

An AI puzzle creator drafts each day's puzzle from the current admin settings, and an admin reviews and approves it. The Word and Category lists fill up as a by-product of the puzzles.

1. **Trigger.** The creator keeps the next `puzzle_buffer_days` dates (default 14) filled with drafts. An admin can also request a draft for any date.
2. **Read settings.** Grid size, rounds, deck length, matches per round, two-meaning word count and cooldowns come from the admin panel at that moment.
3. **Pick categories.** One per round. Each draft gets a random set of category families (food, places, actions, describing words…) to start from, so drafts made at the same time spread out. A category is on cooldown if it, or a close variant (plural, different case), is in any puzzle that ran, is scheduled, or is waiting as a draft or accepted puzzle within `category_cooldown_days`. The puzzle page warns when a category clashes with one of those.
4. **Pick words.** For each category, at least `matches_per_round` everyday words that fit (default 8), plus decoys that fit nothing. Existing words are reused freely alongside new ones.
5. **Include two-meaning words.** At least `tricky_words_per_puzzle` words (default 3) whose different meanings fit two or more unrelated categories in the puzzle, such as "bat" for Animal and Sports gear, or "mouse" for Animal and Computer part. Each counts as correct for every category it fits.
6. **Score.** Every word is scored 0 to 1 against every category. Words in the arguable zone are swapped out.
7. **Lay out.** The creator fixes the starting board (word and slot) and the deck order, adding `round_deck_size` words per round (default 12).
8. **Validate.** Automatic checks: every round can reach `min_matches_at_round_start`, the board stays above `min_live_tiles` in both refill modes, cooldowns hold, no arguable words remain.
9. **Review.** The draft appears in the admin panel, where an admin can swap categories or words, adjust scores, reorder, and accept it.
10. **Schedule.** An accepted puzzle goes on a date from the Schedule tab or the puzzle's page.

**Statuses.** Draft: not reviewed, never runs on its own. Accepted: reviewed, passes every check, and is in the pool. Scheduled: accepted and on the schedule for today or a later date; once its last date has passed it is accepted again.

**Fallback.** If today has nothing scheduled, an accepted puzzle fills it when the first player arrives. Past dates that nobody opened stay empty. With `fallback_order` at its default (`unrun_first`): an accepted puzzle that has never run (one made for that date first, then the oldest), else the accepted puzzle that ran longest ago. `rerun_first` reverses the two. Drafts never run on their own, so keep some accepted puzzles in the pool; the Schedule tab warns when there are none.

## Tunable variables (admin panel)

The admin panel holds 42 settings in two sets: 31 gameplay settings read at play time, and 11 puzzle-creation and pipeline settings.

### Gameplay settings

A change here applies to every puzzle the next time it is played, including archive puzzles.

| Group | Variable | Default | Range | Controls |
| --- | --- | --- | --- | --- |
| Round | `round_duration_s` | 25 | 5 to 60 | Length of each round, unless the round carries its own |
| Round | `timer_warning_s` | 5 | 0 to round length | Seconds left when the bar turns red |
| Round | `timer_warning_pulse` | on | on / off | Bar pulses while red |
| Round | `round_intermission_ms` | 1500 | 0 to 5000 | Pause between rounds while the category swaps |
| Board | `refill_mode` | continuous | continuous / per_round | Whether refills run straight through the deck (fast players see more words) or stay within the current round's words |
| Board | `min_matches_at_round_start` | 4 | 1 to 10 | Matching tiles guaranteed when a round begins (top-up floor) |
| Board | `min_live_tiles` | 6 | 0 to grid size | Live-tile floor at round start; below it, with the deck spent, the game ends |
| Tiles | `appear_ms` | 250 | 0 to 1000 | New-tile fade-in time |
| Tiles | `correct_fade_ms` | 400 | 100 to 2000 | Fade-out after a correct tap |
| Tiles | `incorrect_fade_ms` | 1500 | 200 to 5000 | Fade-out after a wrong tap |
| Tiles | `expire_fade_ms` | 600 | 100 to 2000 | Final fade when a tile's lifespan ends |
| Tiles | `refill_delay_ms` | 1000 | 0 to 5000 | Empty-slot time before a new word appears |
| Decay | `tile_lifespan_s` | 30 | 0 (off) to 180 | How long an untouched tile stays |
| Decay | `tile_lifespan_jitter_pct` | 25 | 0 to 50 | Spread on each tile's lifespan, fixed per puzzle |
| Decay | `decay_visual_start_pct` | 50 | 0 to 100 | Share of lifespan spent at full opacity before dimming |
| Decay | `decay_min_opacity` | 0.4 | 0.1 to 1 | Opacity just before a tile expires |
| Decay | `pause_decay_between_rounds` | on | on / off | Freeze lifespans during intermission |
| Scoring | `points_correct` | 100 | 0 to 1000 | Base points per correct tap |
| Scoring | `points_incorrect` | -50 | -1000 to 0 | Points per wrong tap |
| Scoring | `speed_bonus_max` | 50 | 0 to 500 | Max bonus for tapping early in a round |
| Scoring | `streak_step` | 0.1 | 0 to 1 | Multiplier gained per consecutive correct tap |
| Scoring | `streak_max` | 2.0 | 1 to 5 | Multiplier cap |
| Scoring | `round_clear_bonus` | 200 | 0 to 2000 | Bonus for a round clear |
| Matching | `accept_threshold` | 0.4 | 0 to 1 | Fit score at or above which a tap is correct. Lower is more generous |
| Matching | `reject_ceiling` | 0.15 | 0 to `accept_threshold` | Fit score at or below which a word is clearly wrong. Words in between are kept out of puzzles; equal values mean no gap |
| Feedback | `sound_volume` | 60 | 0 to 100 | Game sound volume. Players can still mute on their own device |
| Feedback | `warning_ticks` | on | on / off | A clock tick that speeds up while the timer bar is red |
| Feedback | `streak_callout_every` | 5 | 0 (off) to 50 | Celebrate every this many correct taps in a row, and at the multiplier cap |
| Feedback | `streak_break_min` | 3 | 1 to 50 | Shortest streak that shows a breaking multiplier when lost |
| Feedback | `confetti_pieces` | 40 | 0 (off) to 150 | Confetti burst on a round clear |
| Feedback | `score_countup_ms` | 500 | 0 to 2000 | Time for the score to count up to its new value |

### Puzzle-creation settings

A change here affects puzzles created afterwards. Grid size and round count are stored with each puzzle.

| Group | Variable | Default | Range | Controls |
| --- | --- | --- | --- | --- |
| Structure | `grid_rows` | 7 | 4 to 8 | Rows in the grid |
| Structure | `grid_cols` | 3 | 3 to 4 | Columns in the grid |
| Structure | `rounds_per_puzzle` | 4 | 1 to 30 | Categories in a puzzle |
| Structure | `round_``deck``_size` | 12 | 0 to 40 | Deck words added per round |
| Content | `matches_per_round` | 8 | 3 to 25 | Minimum words that fit each category |
| Content | `tricky_words_per_puzzle` | 3 | 0 to 10 | Minimum two-meaning words that are correct for more than one category |
| Reuse | `category_cooldown_days` | 14 | 0 to 90 | Days before a category can repeat |
| Reuse | `category_new_words_pct` | 30 | 0 to 100 | Share of a returning category's words that must be new to it |
| Reuse | `word_cooldown_days` | 0 | 0 to 30 | Days before a word can repeat |
| Pipeline | `puzzle_buffer_days` | 14 | 1 to 60 | Future dates the creator keeps drafted |
| Pipeline | `fallback_order` | unrun_first | unrun_first / rerun_first | Which accepted puzzle fills a date with nothing scheduled |

Validation the admin panel should enforce: `timer_warning_s` below `round_duration_s`; `incorrect_fade_ms` above `correct_fade_ms`; `reject_ceiling` at or below `accept_threshold`; `matches_per_round` at least `min_matches_at_round_start`.

