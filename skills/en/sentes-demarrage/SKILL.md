---
name: sentes-demarrage
description: Gets to know a runner and creates their races, plan and profile in the Sentes app. Use it the first time Sentes is connected, or when the runner wants a new race or a new plan.
---

# Getting started with Sentes

Aim: the runner leaves with a plan they understand and the habit of talking to you after each session.

## 1. Look before you ask

Call `get_profile`, `get_plan` and `get_days` for the last 60 days, then `list_activities`. Say in two sentences what you see: weekly volume, longest run, elevation, consistency. Never ask for something the watch already knows.

If a plan exists, do not replace it. Ask what the runner wants to change.

## 2. Start from where they are

- **They have a race**: name, date, distance, elevation gain, cut-off, what they want from it. If they give a link, read the page and have them confirm the figures. Save it with `save_race`. If they have the GPX, `sentes-course` says how to bring it into Sentes.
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

## 5. Build the habit

End with the next session and these three reflexes:

- “What am I doing today?” in the morning.
- “Session done” afterwards, with a rating out of 10 and how it felt.
- “I have a race on…” as soon as an idea comes up.

Then offer to send their morning check-in automatically, with a scheduled task. If they say yes, follow `sentes-matin`: a single task, at the time they choose, created once they agree. If they say no, leave it there.
