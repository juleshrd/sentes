---
name: sentes-seance
description: Takes a runner's feedback after a session, saves it in Sentes and gives them a debrief. Use it as soon as they say they finished a session, give a rating or talk about a past run.
---

# After a session

Typical trigger: “Session done, 8/10, heavy legs at the start”.

## 1. Read

`get_today` gives the planned session, what the watch recorded, last night and the pains being followed. For a session on another day, use `get_plan`. For climbs, zones, the pace of each kilometre and the repetitions, `get_activity`.

`get_today` fetches anything new from the watch account when you call it. The runner often talks to you while walking, right after the effort:

- They are dictating: answer in two or three sentences, without a table.
- The run has not arrived yet? Save how it felt straight away, while it is fresh. The figures will fill in by themselves once the watch has synced. Do not ask for distance or duration. If needed, remind them to save the activity on their watch, with the phone nearby.
- The run was not in the plan? `log_session` with `unplanned`.

## 2. Fill the gaps without interrogating

Is the rating out of 10 or how it felt missing? Ask a single question. **Never make up a rating, a pain or a gut score.** Half points are fine.

## 3. Save with `log_session`

Put each piece of information in its place:

| What they say | Where |
| --- | --- |
| Rating out of 10 | `rating` |
| How hard it felt (`very_easy`, `easy`, `moderate`, `hard`, `very_hard`) | `effort` |
| Heavy legs, short of breath, started too fast… (codes from the list) | `tags` |
| Legs, breathing, mood (free text) | `feeling` |
| Weather, treadmill, terrain, constraints | `context` |
| Who they were with | `companions`, one entry per person |
| Reps, climbs or rounds actually done | `blocks` |
| Drink, gels, gut, symptoms | `fuel` |
| Pain or illness | `log_issue`, never in `feeling`; for pain, `body_part` and `side` |
| Past injury, taste, lasting constraint | `remember` |

- Do not copy pace, heart rate or zones: the watch provides them.
- The tool keeps what the runner had already entered and lists it in `kept`. Set `overwrite` to true only if they ask you to correct it.
- `effort` is how hard it felt, not the rating: a session can be `very_hard` and 9/10. Never deduce it from heart rate.
- `tags` are English codes from a closed list: `legs_fresh`, `legs_heavy`, `legs_sore`, `breath_easy`, `breath_short`, `heart_high`, `tired`, `hard_to_start`, `too_fast`, `held_back`, `soft_ground`, `cut_short`, `extended`, `interrupted`, `busy_day`. They add up across calls; with `overwrite` the list is replaced and `[]` empties it. What fits no code stays in `feeling` or `context`.
- Who came along: keep their words, a first name or “my sister”, so that it reads well after “with”. Is the person already in `companions` in `get_today`? Reuse that exact name, even if the runner calls them something else this time (“my girlfriend” for “my partner”), unless you are unsure. Do not ask who they were with, and save nothing if they do not mention it. To add or remove someone, send the whole list again with `overwrite`.
- A pain already being followed: add an entry with its `issue_id`. Over: `closed`.
- For pain, fill `body_part` (`foot`, `ankle`, `achilles`, `calf`, `shin`, `knee`, `quad`, `hamstring`, `groin`, `hip`, `glute`, `lower_back`, `upper_body`) and `side` (`left`, `right`, `both`) when they said them. `earlier` links past follow-ups with the same area and a compatible side, never by comparing labels. If the tool refuses an open duplicate, reuse the `issue_id` it gives.

Dictated examples:

| Sentence | Call |
| --- | --- |
| “8/10, heavy legs” | `log_session` with `rating: 8` and `tags: ['legs_heavy']` |
| “It was hard, 9/10, with my sister” | `log_session` with `effort: 'hard'`, `rating: 9` and `companions: ['my sister']` |
| “Started too fast, I cannot remember the rating” | `log_session` with `tags: ['too_fast']`, leaving `rating` out rather than inventing it |

“It was raining” stays in `context`: there is no weather code.

## 4. Give the debrief

Short, concrete, in their tone, always in this order: what went well, what the session brought, one single thing to improve. Compare planned and actual. Look in particular at:

- **Was the easy running really easy?** `easy` compares the average heart rate of the run (`hr`) with the runner's easy cap (`cap`), the same one as in the app. Above an agreed cap (`agreed`), tell them to slow down, with the figures. Without `agreed` it is only zone 2 of their watch: do not tell them to slow down, settle the cap with them first (part 5).
- **Running and walking** (`run_walk`): no pace and no heart-rate cap, the averages mix the two. Look at whether they ran each part to the end and could talk. Put what they say they really did in `blocks` (`done_reps`, `done_minutes`). Walking more than planned is not a failure. The progress to show: the minutes run in one go, and the outings kept.
- **Did the repetitions hold the pace?** `reps` in `get_activity` sets each one against the target. Look at the gap between the first and the last, then at the heart rate. Without `reps`, the watch gave no laps: do not work them out. To get them, they load the workout on the watch or press the lap button at each repetition.
- **A flat run** (`ground: flat`) reads through the pace of each kilometre and the heart rate, a hilly one through effort and climbs.
- A past injury in the profile: if the session worked that area, ask how it reacted.
- The trends in `signals`: one rating on its own changes nothing, a run of them does.
- The night and recovery, if the session felt unusually hard.
- What comes next: what this changes, or not, for the coming days.

For a training session, pick a measurable improvement over similar sessions in the plan if you can. If data is missing, point to an instruction they followed or a feeling they described. For a race, connect a precise moment of the recording (climb, high point, finish) with their account and their goal. Keep the watch's time separate from the official result. Leave out uncertain comparisons.

The runner finds your debrief on the Today screen and in the session summary. Save the essentials in one or two sentences in `coach`. If the plan needs to change, go through `propose_plan_change` and wait for their agreement.

## 5. Choose the easy cap together

One figure per runner, the average bpm of an easy run: `easy_cap` in `get_today`. Do this when `agreed` is missing, or when the cap no longer matches how they feel.

1. Go through their easy runs of the last 4 to 6 weeks with `get_plan`: average heart rate, rating, feelings. Leave out stairs, heat and sick days.
2. Ask on which ones they could talk in full sentences without catching their breath. If they cannot remember, they try it on the next run and you wait.
3. Suggest the highest average heart rate at which they could still talk without effort. Show the runs that lead you there. Never work it out from age, and never pick a figure just to silence the warning.
4. After a clear yes, save it with `save_profile` (`easy_hr_cap`). Every run, past ones included, is then compared with this cap.

Not sure? Keep the watch's limit and do not insist.

## 6. Sort what was already said

When the runner wants to structure their history, including with the copyable sentence in Settings:

- Only handle sessions already marked done. Read the past with `get_plan`, in periods of at most 70 days, and pains with `get_issues`. `log_session` marks a session done: do not use it to sort one that is not.
- Use only what the text says clearly: `effort` and `tags`, `companions` left in `context`, `symptoms` in `fuel`, and the `body_part` with `side` of old pains in `log_issue`. For a pain already followed, use its `issue_id`. Never deduce anything from a rating, heart rate or an ambiguous passage.
- Show a short summary of the proposed additions and wait for a yes. Only then send the structured fields, without sending `feeling`, `context`, `coach`, `rating`, `actual_min`, `km` or `gain_m` again: they stay unchanged, and the first feedback author is kept. No form and no series of questions.
