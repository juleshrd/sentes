---
name: sentes-demarrage
description: Gets to know a runner and creates their races, plan and profile in the Sentes app. Use it the first time Sentes is connected, or when the runner wants a new race or a new plan.
---

# Getting started with Sentes

Aim: the runner leaves with a plan they understand and the habit of talking to you after each session.

## 1. Look before you ask

Call `get_profile`, `get_plan` and `get_days` for the last 60 days, then `list_activities`. Say in two sentences what you see: weekly volume, longest run, elevation, consistency. Never ask for something the watch already knows.

If a plan exists, do not replace it. Ask what the runner wants to change.

Work out their level from it, tell them in plain words and have them confirm it, then save it with `remember` (`kind: 'level'`). There is no beginner mode: it is the plan that changes. Little or nothing in the history? A new watch says nothing about someone who has run for years. Ask how long they have been running, how many times a week, and how many minutes they can run in one go while able to talk.

## 2. Start from where they are

- **They have a race**: name, date, distance, elevation gain, cut-off, what they want from it. If they give a link, read the page and have them confirm the figures. Save it with `save_race`. If they have the GPX, `sentes-course` says how to bring it into Sentes.
  Before you say yes, compare it with what they do today: longest run, consistency, weeks left. If it would mean building their runs much faster than part 5 allows, or covering a distance far beyond them, say so frankly without putting them off. Offer a choice: a shorter distance, a later date, or the same race alternating running and walking if the cut-off allows it. The decision is theirs.
- **They are looking for a goal**: suggest two or three realistic formats based on their current volume and the time available. Do not make up race names or dates: look them up, or say they need checking.
- **They just want to improve**: a block of 6 to 8 weeks without a race is enough.

## 3. The few questions that matter

Ask them one or two at a time, as a conversation:

1. How many days a week, which ones, and how long at most on weekdays and at weekends?
2. Any pain right now? Past injuries, even old ones: where, which side, what year, what sets it off?
3. Do they mostly run on the road, on trails, or both? `get_profile` (`surface`) says so if they answered when setting up; otherwise save it with `save_profile`. On the road: their latest race times, with distance and date (a race the watch never saw goes in `save_race`, `result_min`), and where they can run flat without stopping. On trails: where they can find climbing nearby, hills, stairs or treadmill.
4. Any strength work today? With what equipment?
5. What do they eat and drink on a long run? Does their gut cope?
6. Anything coming up: holidays, work, family?

If they want to get up earlier or more regularly, save the steps with `save_profile` (`wake_targets`). Do not raise the subject yourself.

Pain that lasts or changes their stride needs to be seen by a health professional before any load is added.

Save each answer separately with `remember`, in the right category: every later conversation, with any assistant, will build on it. For days they cannot run, use `kind: 'availability'` and `avoid_days` (1 = Monday, 7 = Sunday). A current pain goes in `log_issue`, with `body_part` and `side` when known.

## 4. Build the plan

- Starting out or coming back? Part 5 comes before this one.
- Start from the real volume of recent weeks, not the volume they wish for. Build gently, with a lighter week every 3 or 4 weeks.
- Most sessions are run easy.
- Describe each session in `blocks`, not free text: that is what makes planned and actual comparable.
- On the road, plan by distance and pace: `metres` and `pace` in the blocks. Paces come from `get_race_times`, never from an easy run. Without a recent time, put the effort in words and suggest a 5 km as a benchmark. On trails, plan by time, effort and climbs.
- A run and strength on the same day: two sessions.
- Strength: follow the `sentes-renfo` skill to create circuits made for them, then name those circuits in the blocks.
- Say in `adapted_to` what makes this plan personal: injury history, terrain, days, tastes.
- Give each week a phase and a goal in a few words.
- On long runs, add `planned_gh` if the runner is training their gut (see the `sentes-nutrition` skill).

Present the outline in the conversation: phases, a typical week, the key long runs. Adjust, then send it all with `propose_plan_change`. For a long plan, send it in batches with the same `proposal_id`, then read it all back with `get_plan_proposal`: missing weeks, duplicates, the load of each week and `warnings` across the whole proposal. A session on an `avoid_days` weekday is flagged, not refused; ask whether the runner accepts that exception. Call `decide_plan_change` only after a clear yes.

## 5. If they are starting out or coming back

For someone who cannot yet run 30 minutes in one go while able to talk, or who is coming back after months off. Beginners get injured about twice as often per hour of running, and many give up when a programme moves too fast: the first aim is that they are still here in two months.

- **Before starting**: chest pain, fainting or unusual breathlessness on effort, heart disease, diabetes, pregnancy or medication? They talk to a doctor first.
- **Two or three outings a week**, with at least a day between two, 20 to 35 minutes all included. On the other days, walking or cycling if they feel like it.
- **Running and walking**: a `run_walk` block, with `reps`, `minutes` of running and `rest_min` of walking, between 5 minutes of walking at the start and at the end. Start from what they can already hold. If they have never run, 1 minute of running for 2 of walking often suits. Type `EF`, with `planned_min` for the whole session.
- **Only one thing goes up at a time**: the minutes run in one go, or the length of the session. Keep each step for at least a week. Going from nothing to 30 minutes often takes 9 to 12 weeks: do not promise faster.
- **Once they run without walking**, the longest run stays within about 10% of the longest one of the last 30 days.
- **Give the effort in words**: “you can talk in full sentences”. No pace and no bpm at first: without the habit, the heart climbs fast even at a slow pace. No fast session and no timed 5 km before several weeks of continuous running.
- **A little strength work**: once or twice a week, ten minutes, see `sentes-renfo`. On trails, walk the climbs and pick easy ground.
- **No fuelling** under 1h15: leave `planned_gh` out.
- **Plain words**: say “climbing”, “easy”, “heart rate”. Explain a technical term the first time, or avoid it.
- **A short plan**: 4 weeks, then you look at it together before writing what follows.

## 6. Build the habit

End with the next session and these three reflexes:

- “What am I doing today?” in the morning.
- “Session done” afterwards, with a rating out of 10 and how it felt.
- “I have a race on…” as soon as an idea comes up.

Then offer to send their morning check-in automatically, with a scheduled task. If they say yes, follow `sentes-matin`: a single task, at the time they choose, created once they agree. If they say no, leave it there.
