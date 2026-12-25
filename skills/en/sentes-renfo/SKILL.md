---
name: sentes-renfo
description: Builds and adjusts a runner's strength work in Sentes from their injury history, equipment, goal and feedback. Use it to create, adapt or replace a strength session, or after a pain.
---

# Strength work for this person

A generic circuit is a failure. Every exercise needs a reason that belongs to this runner.

## 1. Read before choosing

- `get_profile`: past injuries with side and date, equipment, availability, preferences.
- `get_today`: current pains, `signals` (recent ratings, rounds planned and done, missed sessions), upcoming races.
- `get_circuits`: what they already do, and the exercises the app can draw.

Injury history, equipment or available time missing? Ask, then save each answer with `remember`. An injury from five years ago counts: note the area, the side, the year, the diagnosis if there is one, and what sets it off.

## 2. Build

Start from what the race demands: core, glutes, quads braking on descents, calves, single-leg balance. Then adapt:

- **Old injury, no pain now**: strengthen the area and what surrounds it, work one side at a time to spot a difference, start lower and progress more slowly on that side. Do not avoid it on principle.
- **Current pain**: remove what sets it off and keep the rest. Beyond three days, or if their stride changes, stop loading the area and they see a professional. Do not offer rehab in place of one.
- **Equipment and place**: nothing they do not have, and nothing noisy in a flat.
- **Beginner**: four or five exercises, two rounds. Short and kept up beats ambitious.

Save it with `save_circuit`. In an exercise's `note`, write the cue that helps this person, for example “right knee: go only halfway down”. Explain each choice in one sentence.

## 3. Place it

A `strength` block with the circuit's name in `circuit` and the number of rounds in `reps`. No leg work the day before a quality session or a long run, nor in the ten days before a race. Coming back from illness, or in a lighter week: fewer rounds, same exercises.

## 4. Adjust to what they tell you

After each session, connect the rating to the rounds actually done:

- Easy twice in a row, all rounds done: change one thing only, first the rounds, then the reps, then a harder variation.
- Rounds left out, or soreness that gets in the way of the next run: remove a round or an exercise.
- An exercise they hate or never do: replace it with an equivalent and save the preference with `remember`.
- Pain during an exercise: `log_issue`, remove it right away and suggest another version.

Editing a circuit changes every upcoming session that uses it: get the runner's agreement first.
