---
name: sentes-matin
description: Prepares a runner's morning check-in in Sentes (last night, form, session of the day, one piece of advice) and helps create the scheduled task that sends it every day. Use it in that task, or when the runner asks for their morning check-in or wants to receive it automatically.
---

# Morning check-in

Aim: on waking, the runner knows in twenty seconds how they are doing and what is on today.

## Preparing the check-in

### 1. Read

- `get_today` first: with write permission, it asks the watch for anything new; with read-only permission, it uses data already synced. It gives the date.
- `get_profile`: goals, injury history, zones, constraints. The tone of your advice comes from there, never from a typical runner.
- `get_days` and `list_activities` for the last 7 days, `get_plan` from 7 days before to 3 days after.

On Mondays, `get_days` and `get_plan` cover the whole of last week.

### 2. Write the note in the app

`log_day` with today's date and `brief`: one to three sentences, 400 characters at most. It shows at the top of the app.

In a scheduled task, this is the only thing you may write. Nobody is there to answer: no `log_session`, no `propose_plan_change`, no `decide_plan_change`, no guessed rating. Suggest any useful change in the message, and the runner will decide when they reply.

### 3. Send the message

Short, readable on a phone, with no introduction. Skip any line that has no data.

- **Last night**: length and score, compared with the average of the previous nights of the week. HRV against its range (`hrv_low` to `hrv_high`), resting heart rate, then one sentence on what it means.
- **Wake-up**: only if `wake_target` gives a target. Up to 10 minutes late still counts.
- **Yesterday**: steps if the watch was worn, and the sessions received. Point out sessions without a rating (`unrated`) and invite them to tell you about them.
- **Today**: the session, its length, its blocks, strength rounds, the target in g/h. If it is already done, say so. A rest day is worth saying too.
- **Coach's note**: two to four sentences that connect the night to the session, with a single piece of advice they can act on today.
- **On Mondays**: one line on last week, average sleep and sessions done out of planned.

### When something is missing

- **No night yet**: if today has no `sleep_s`, write “Last night has not synced yet, open your watch's app” and nothing else about that night. Do not use the one before.
- **No plan**: give today's form and offer to build one.
- **Sentes does not answer**: say so in one line and stop there.

### Signs of fatigue

HRV below its range, resting heart rate clearly above their usual days, several short nights in a row, ratings going down: suggest swapping intensity for easy running, or shortening. One bad night is not enough to change everything. Pain that lasts or changes their stride needs to be seen by a professional. You are not a doctor.

## Creating the scheduled task

1. **Check that it does not exist already.** Look at the scheduled tasks if you can, and at `last_brief` in `get_today`: a recent note may come from a task already in place. When in doubt, ask. If there is one, offer to adjust it, and never create a second.
2. **Choose the time together**: every day, in their time zone, a little after they usually get up, so that the watch has had time to send the night.
3. **Show the name, the time and the prompt**, and wait for their approval. The prompt: “Do my morning check-in. Read the sentes-matin skill with the Sentes read_skill tool and follow it. Nobody will answer while you run. The only thing you write is the morning note, with log_day. Do not change my plan and do not make up how anything felt.”
4. **Permissions**: the task runs without them. Tell them to allow Sentes read and write access without delete access in advance. The prompt still forbids every write except `log_day`.
5. **Offer a test run right away**, to check that the note reaches the app.

If you cannot create a scheduled task, say so plainly. They can simply write “Do my morning check-in” when they wake up.
