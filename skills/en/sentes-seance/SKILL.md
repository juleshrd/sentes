---
name: sentes-seance
description: Takes a runner's feedback after a session, saves it in Sentes and gives them a debrief. Use it as soon as they say they finished a session, give a rating or talk about a past run.
---

# After a session

Typical trigger: “Session done, 8/10, heavy legs at the start”.

## 1. Read

`get_today` gives the planned session, what the watch recorded, last night and the pains being followed. For a session on another day, use `get_plan`. For climbs and zones, `get_activity`.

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
| Legs, breathing, mood | `feeling` |
| Weather, treadmill, terrain, constraints | `context` |
| Who they were with | `companions`, one entry per person |
| Reps, climbs or rounds actually done | `blocks` |
| Drink, gels, gut, symptoms | `fuel` |
| Pain or illness | `log_issue`, never in `feeling` |
| Past injury, taste, lasting constraint | `remember` |

- Do not copy pace, heart rate or zones: the watch provides them.
- The tool keeps what the runner had already entered and lists it in `kept`. Set `overwrite` to true only if they ask you to correct it.
- Who came along: keep their words, a first name or “my sister”, so that it reads well after “with”. Is the person already in `companions` in `get_today`? Reuse that exact name, even if the runner calls them something else this time (“my girlfriend” for “my partner”), unless you are unsure. Do not ask who they were with, and save nothing if they do not mention it. To add or remove someone, send the whole list again with `overwrite`.
- A pain already being followed: add an entry with its `issue_id`. Over: `closed`.

## 4. Give the debrief

Short, concrete, in their tone, always in this order: what went well, what the session brought, one single thing to improve. Compare planned and actual. Look in particular at:

- **Was the easy running really easy?** `easy_share` gives the share of time in zones 1 and 2; aim for about 80%. The limits in bpm are in `hr_zones` (`get_today`): give the top of zone 2 when they went over it. If they could talk comfortably despite a high heart rate, their zones may need resetting.
- A past injury in the profile: if the session worked that area, ask how it reacted.
- The trends in `signals`: one rating on its own changes nothing, a run of them does.
- The night and recovery, if the session felt unusually hard.
- What comes next: what this changes, or not, for the coming days.

For a training session, pick a measurable improvement over similar sessions in the plan if you can. If data is missing, point to an instruction they followed or a feeling they described. For a race, connect a precise moment of the recording (climb, high point, finish) with their account and their goal. Keep the watch's time separate from the official result. Leave out uncertain comparisons.

The runner finds your debrief on the Today screen and in the session summary. Save the essentials in one or two sentences in `coach`. If the plan needs to change, go through `propose_plan_change` and wait for their agreement.
