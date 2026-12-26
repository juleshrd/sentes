# Architecture

One SvelteKit app, one SQLite file, one container. The MCP server and its OAuth 2.1 authorization server are part of the app.

| Folder | Role |
| --- | --- |
| `src/lib/server/watch` | Sync, the same for every brand: schedule, saving, routes. FIT file reading |
| `src/lib/server/garmin` | Client for Garmin's personal API |
| `src/lib/server/coros` | Client for COROS's MCP server: sign-in, and reading of its texts |
| `src/lib/server/mcp.ts`, `oauth.ts` | Tools for assistants, and their access |
| `src/lib/server/plan.ts`, `sessions.ts` | Plan, proposals, session feedback |
| `src/lib/server/companions.ts` | Who the runner trains with. Never in shared images or notifications |
| `src/lib/server/nutrition.ts`, `recovery.ts` | Carb steps, recovery score |
| `src/lib/server/race-sheet.ts`, `race-route.ts`, `gpx.ts` | Race sheet: passing times, fuelling and cut-offs, from the course and the nutrition tests |
| `src/lib/server/race-estimate.ts`, `race-times.ts` | The time a race would take today, as a range, from past outings; nothing stored, any past day can be worked out again |
| `src/lib/server/download.ts` | Fetches a GPX file from a public address, never from the private network |
| `src/lib/server/history.ts` | Steps, distance and sleep by week, month, 6 months and year |
| `src/lib/server/week-review.ts` | A week next to the four before, and what the assistant makes of it |
| `src/lib/server/zones.ts`, `wake.ts` | Heart-rate zones from the watch, wake-up target |
| `src/lib/server/circuits.ts`, `src/lib/exercises.ts` | Strength circuits, illustrated exercises |
| `src/lib/server/routes.ts`, `src/lib/map` | GPS tracks, GPX export, map style |
| `src/lib/server/explored.ts`, `habits.ts`, `places.ts` | The map that uncovers itself: new paths of each outing, paths taken most, names of the places and streets |
| `src/lib/server/rewards` | Levels, streak and session facts ([rules](recompenses.md), in French) |
| `src/lib/share` | Images to share, hiding the start and finish |
| `src/lib/server/push.ts`, `notices.ts` | Web Push, and when to announce an activity |
| `src/lib/server/version.ts` | Version, what's new, daily check for updates ([how updates work](updates.md)) |
| `src/lib/moment.ts` | What Today puts first: the night, the session, what was just done, or bedtime |
| `src/lib/terrain.ts` | Flat or hilly: decides whether an outing or a race leads with its pace or with its climbs. There is no road or trail mode |
| `src/lib/server/road.ts`, `recording.ts`, `reps.ts` | On the flat: times from 5 km to the marathon, fastest stretches of each run, repetitions found in the laps |
| `src/lib/server/runner-day.ts` | The day the runner is living: past midnight, it goes on until they sleep |
| `src/routes` | Screens |
| `changelog` | What each version brings, by language |
| `skills` | Methods given to the assistant, served over MCP and downloadable in the app |

## Formulas

- **Recovery**: overnight HRV (40%), sleep score (35%) and resting heart rate (25%), compared with the runner's previous 30 days. An average night gives about 65.
- **Carb step**: 10 g/h more after a successful test, same step while the stomach score is under 6 out of 10.
- **Easy endurance**: average heart rate of the run against one cap (`easyCap` in `effort.ts`): the one agreed with the assistant (`save_profile`, `easy_hr_cap`), else the top of zone 2 in the watch. The app only says to slow down once a cap was agreed.

- **Flat or hilly**: from 8 m of climb per kilometre, an outing or a race counts as hilly. A race with an unknown climb is a road race when its distance is a classic one, or when the runner said they run on the road.
- **Road times**: from the best performance of the last six months on the flat, a race or a stretch of 5 km or more held in zone 4. From one distance to another, [Ricelo-Pace](https://github.com/rictau/ricelo-pace) (MIT), which adds weekly mileage to Riegel's formula, fitted on the runners of Vickers and Vertosick (2016). The range widens with the gap in distance, with age, and for the marathon.
- **Passing times**: the target time, minus the stops, spread over the course by effort. Uphill, a metre costs what Minetti measured (2002); downhill, it helps by 12% at most. The assistant can plan a slower end.

## Sync

The app asks the watch account for news when it is opened, when the assistant asks about the day or a session, and every 30 minutes in the background. Feedback given before the recording arrives is saved at once, and the figures fill in later.

The first sync reads four months. Older days and activities come next, back to the first one in the watch account, jumping over years without a watch, and their routes last. This past comes in small steps, every 30 seconds, on a timer: opening the app only asks for fresh data. When the brand says it has had enough requests, the past waits six hours.

An activity deleted from the Garmin account within the last week leaves Sentes at the next sync. An empty answer or an error never counts as a deletion: two lists have to miss the activity, the longer one still holding an older activity known here, and its original file has to be gone. A session that only this recording had ticked is to do again. One the runner told stays done, with what they said.

No brand calls personal apps when an activity arrives. While at least one device has notifications on, the app sends one small request every 5 minutes from 6:00 to 22:00 (server time zone) to look for a new activity, and runs the full background sync every hour instead of every 30 minutes. In all, the brand gets about as many requests either way.

A brand is a `WatchSource` (`watch/source.ts`): days, activities and original files. To add one, write that object and list it in `watch/sync.ts`.

COROS has no API for individuals, only an MCP server meant for assistants. Its answers are English sentences, which `coros/read.ts` reads line by line: a line it does not know is left out, never guessed. When nothing in an answer can be read, the settings say so and the server log lists the names of the fields, without their values. Climb, maximum heart rate, cadence and training effect come from the recording, limited to 50 a day by COROS.

## Notifications

A new activity is announced once, except when it belongs to the first import, is older than yesterday, has already been told to the assistant or celebrated, or when the app was opened since it arrived. While the assistant is in use, the message waits up to 15 minutes. The text never holds figures, names or places, since it shows on a locked screen.

When the watch account refuses its key, the sync asks again half an hour later. A second refusal is announced once, between 8:00 and 22:00, and nothing more is said until the watch answers again. A brand that is down or slow is never announced.

The key that identifies the instance to push services is made on first use and stored encrypted in the database.

## Outside services

The browser only talks to the app and the map providers. Any new one must be added to the content security policy in `vite.config.ts`.

The server asks OpenFreeMap for the map squares around new and favourite paths (`places.ts`), to know the names of the places and streets there. It sends square numbers, never a track, and keeps the names.

When an assistant gives the address of a GPX file, the server downloads it: https only, 8 MB at most, public addresses only, checked again at each redirect and at the moment of connecting.

## Bringing in a race course

A GPX file is too long for an assistant to copy, and custom connectors do not all pass files. So there are four ways in: a file attached in ChatGPT (`openai/fileParams`), the address of the file, a short text printed by a script of the `sentes-course` skill (at most 300 points and a check number), and the page of the race in the app. The last one works with any assistant.

## Demo data

`DEMO=1` fills an empty database with made-up data, in the language set by `LOCALE` (`en` or `fr`). Take screenshots from it, never from a real instance.
