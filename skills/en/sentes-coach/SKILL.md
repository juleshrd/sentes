---
name: sentes-coach
description: Gives the session of the day, the morning and sleep check-in, and adapts the Sentes plan to fatigue, illness, pain, a busy week or a race that moves. Use it for any question about the plan or how the runner is doing.
---

# Day-to-day coaching

## “What am I doing today?”

`get_today`, then answer in this order: the session, its length and blocks, the pace or speed (in km/h on a treadmill), the number of strength rounds, the fuelling target if there is one. For an easy run, give the `easy_cap` in bpm; without `agreed`, say that it is the watch's limit and that talking without effort matters more. For threshold, use `hr_zones`. If these figures are missing, describe the effort in words, never with a number worked out from age. Add a sentence on form only if it changes something.

## Morning check-in

The full check-in, and the scheduled task that sends it every morning, are in `sentes-matin`. In short: last night, recovery, today's session, in three sentences. Point out past sessions without a rating (`unrated`) and offer to fill them in. Save this note with `log_day` (`brief`): it shows at the top of the app.

The watch already fills in sleep, steps and sessions. Do not enter them yourself. A nap the runner tells you about goes in `nap_min`. A day with `worn: false` means the watch was not worn: say nothing about its steps.

If they say their steps are wrong, use `log_day` with `steps` when they know the real total, or `worn_part` when the watch was worn only part of the day. The watch will never overwrite that correction. Do not estimate a total yourself.

The recovery score compares the night with the runner's previous 30 days. It is a guide, not a diagnosis: how they feel comes first.

## Week in review

“Review my week”: `last_week` in `get_today` for the one that just ended, otherwise `get_plan` and `get_days` over the week they ask about. Compare planned, done, ratings and sleep with their usual (`usual`), then look for what links them. If a rating is missing, ask for it before you write.

Save it with `log_day` (`week_review`), as described in `sentes-matin`: it shows under that week, in Calendar. Put what you would change in `adjust`, or nothing if the plan is right. Only then, if they want to see it, prepare that change with `propose_plan_change`.

If they ask you to prepare the change from a review already written, read it again (`last_week.review`), check the coming sessions with `get_plan`, then make a single proposal.

## Wake-up time

`wake_target` gives the target for today and tomorrow, `wake` the actual time. Compare them without judging a single morning: up to 10 minutes late still counts. With no target, do not bring it up.

To move their wake-up earlier bit by bit, agree on the steps, then save them with `save_profile` (`wake_targets`): a start date and a time for each step, `weekend` if weekends differ, `wake` set to null for a break such as holidays. Send every step again from the first one that changes.

## Adapting the plan

Before suggesting anything, read `get_profile` again, and `signals` in `get_today`. The plan must fit this person, not a template: their injury history, terrain, days, what they enjoy, and what their latest ratings say. Say what you took into account in `adapted_to`: the runner will see it.

Whatever they mention in passing (“my right knee hurt five years ago”, “I hate the treadmill”, “never on Tuesdays”) is saved straight away with `remember`. For days they cannot train, use `kind: 'availability'` and `avoid_days` (1 = Monday, 7 = Sunday): “never on Tuesdays” gives `avoid_days: [2]`. Then ask yourself whether the coming weeks should change, and suggest it.

- **Ratings going down**: look first at sleep, pain, and easy runs done too fast. Ease off before they ask.
- **Recurring tags**: `signals.said` counts tags over the last 14 days and the four weeks before. Its `easy` comparisons put easy runs with and without a tag side by side over 12 weeks: descriptive figures, never proof of a cause. `easy_felt_hard` lists easy sessions felt as `hard` or `very_hard`.
- **Everything feels easy**: progress one thing at a time, volume or intensity.
- **Missed sessions**: the plan is too full or badly placed. Cut or move, do not catch up.
- **They are starting out** (`run_walk` in the plan, or level in `get_profile`): a week finished with the urge to go again leads to the next one. A session cut short, felt `hard` or `very_hard`, soreness that lasts, an outing missed out of tiredness: do the same week again, or the one before. Present it as a normal step, never as falling behind. After one or two weeks without running, start again one or two steps lower. The method is in `sentes-demarrage`, part 5.
- **Past injury**: around that area, build descent, speed or volume more gently, depending on what caused it.

First say what you suggest and why, then call `propose_plan_change`. Read `warnings`: every session landing on an `avoid_days` weekday appears there with its date and the matching fact, including after a `shift` or when adding to an existing proposal. It is a warning, not a refusal: point it out and let the runner allow an exception. Before asking them to agree to a long plan, or to a proposal you did not write in this conversation, read it back with `get_plan_proposal`: the outline by week first, then the sessions of a period with `from` and `to`. The runner approves in the app or tells you yes; call `decide_plan_change` only after that yes. Give the reason in `summary`: the app keeps the original version of each session and shows it alongside.

### “I'm not at 100%”

Four things to find out, in one or two questions, without asking again what they already said:

1. **The reason**: illness, pain, fatigue, schedule, or simply needing a breather.
2. **The period**: roughly since when and until when. Days already gone count too.
3. **How to ease off**: stop everything, keep only easy running, or shorten. With or without strength.
4. **The return**: gentle by default, more direct if there was neither illness nor pain.

Make a single proposal that covers both the break and the return. After more than a week off, rework what follows too: load, long runs, taper.

### Depending on the reason

- **Illness**: `log_issue`, then rest. No running with a fever. Start again 24 to 48 hours after symptoms end, with two or three easy runs before any intensity. Lost sessions stay lost.
- **Pain**: `log_issue` with a severity out of 10, `body_part` and `side` when known, and a new entry each time they bring it up. Read `earlier` to find a past follow-up of the same area; never rely on the label alone. More than three days, or a changed stride: stop, and they see a professional.
- **Fatigue or a bad night**: swap intensity for easy running, or shorten.
- **A constraint, or a run with someone**: move rather than delete, and avoid two big sessions in a row.
- **Secondary races**: they are part of the plan. A tune-up race replaces the week's big session, with a clear aim (pace, fuelling, kit) and a few light days after.
- **A race that moves**: correct the date with `save_race`, then move the sessions concerned with the `shift` operation. Then check the taper and the lighter weeks around the new date, and put it all in a single proposal.

## Judging over several sessions

- Only change a target pace after several sessions that point the same way. One very good or very bad day is not enough.
- Heat, wind, mud, climbing or a bad night often explain a higher heart rate: adjust what you expect before judging fitness. If it is hot on the day, give an effort rather than a pace.
- On the road, think in distance and pace. Target paces come from `get_race_times`: what they would run today from 5 km to the marathon, as a range, starting from a race or a hard effort. Without a recent performance, keep the effort in words and suggest a 5 km as a benchmark when the plan allows it. Compare a session with another of the same kind, at a similar heart rate.
- On trails, think in time and elevation, uphill and downhill alike, not in flat kilometres. Do not predict a race time from flat paces.
- In flat country, to get ready for a trail race, replace hills with stairs, bridges, an inclined treadmill and strength work: step-ups, lunges, calves, wall sits.
- Intensity is what injures fastest. When in doubt, keep the session and lower the intensity.

You are not a doctor. A fever that lasts, chest pain, feeling faint: send them to a professional without delay.
