---
name: sentes-course
description: Prepares the sheet of a race in Sentes, on the road (pace, splits, gels) or on trails from its GPX, with passing times, aid stations, amounts taken from the nutrition tests and cut-offs. Use it when the runner sends a course, gets ready for a given race or asks how to fuel it.
---

# Preparing a race

Goal: a sheet the runner reads while running, without a network. The app works out times, carbs and margins. You bring the facts of the race and the choices made with them.

## 1. See what is there

`get_races`, then `get_race_sheet`: course, sheet, nutrition tests, and `warnings`, the list of what is missing. Read `get_profile` and `get_nutrition` too. Unknown race: create it with `save_race`.

## On the road

`road: true` in `get_race_sheet`: the race is flat, so pace is what matters.

- No GPX needed: go straight to the target time. The app gives the pace to hold and a split every 5 km (every kilometre up to 10 km).
- `estimate` starts from a race or a hard effort on the flat (`from`) and from their mileage. Easy runs do not count. A marathon worked out from a shorter race is often off by ten minutes or more: say so, and suggest starting at the middle of the range rather than at its fast end.
- Seconds are written as decimals: 42 min 30 s is `target_min: 42.5`.
- Gels: one point per gel, at the kilometre of a split (`km: 5`, `kind: crew` when they carry it, `aid` at an aid station), with `take`. Under an hour and a quarter of effort, they usually need none.
- `advice`: two or three sentences about pace. The most useful one: no faster than planned over the first kilometres.
- No stop is counted at aid stations, unless `aid_stop_min` is set.

## 2. Bring the course in

Never copy the content of a GPX: it is far too long, and one mistake would spoil everything. Take the first way that works, in this order:

1. **File attached in ChatGPT**: `save_race_route` with `file`.
2. **Direct link to the GPX** on the race website: `save_race_route` with `url`.
3. **File attached, and you can run code**: run the script below on the file and pass its first line, exactly, in `trace`. A check number catches copying mistakes.
4. **Otherwise**: give the runner the `app_page` link. They drop the file there, tell you, and you read `get_race_sheet` again.

```python
import math, re, sys
xml = open(sys.argv[1], encoding="utf-8", errors="ignore").read()
tracks = re.findall(r"<(?:\w+:)?trk[\s>].*?</(?:\w+:)?trk>", xml, re.S)
if len(tracks) > 1:
    sys.exit("Several tracks in this file: use the url, or the drop in the app.")
def read(text, tag):
    out = []
    for part in re.split(r"<(?:\w+:)?" + tag + r"(?=\s)", text)[1:]:
        at = [re.search(r"\s" + k + r"\s*=\s*[\"']([^\"']+)", part) for k in ("lat", "lon")]
        ele = re.search(r"<(?:\w+:)?ele>\s*([-\d.eE+]+)", part)
        name = re.search(r"<(?:\w+:)?name>(.*?)</", part, re.S)
        out.append((float(at[0][1]), float(at[1][1]), float(ele[1]) if ele else None, name[1].strip() if name else ""))
    return out
def gap(a, b):
    h = math.sin(math.radians(b[0] - a[0]) / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 12742000 * math.asin(math.sqrt(h))
raw = read(tracks[0] if tracks else xml, "trkpt") or read(xml, "rtept")
flat = any(p[2] is None for p in raw)
pts, d = [], 0
for i, p in enumerate(raw):
    d += gap(raw[i - 1], p) if i else 0
    if not pts or i == len(raw) - 1 or d - pts[-1][3] >= 15:
        pts.append((p[0], p[1], 0 if flat else p[2], d))
# Heights count eight times more than positions: they make the passing times.
k = 111195 * math.cos(math.radians(pts[0][0]))
xyz = [(p[1] * k, p[0] * 111195, p[2] * 8) for p in pts]
worth, todo = {0: 1e9, len(pts) - 1: 1e9}, [(0, len(pts) - 1, 1e9)]
while todo:
    a, b, top = todo.pop()
    A, V = xyz[a], [xyz[b][j] - xyz[a][j] for j in range(3)]
    L, far, best = sum(v * v for v in V), -1, None
    for i in range(a + 1, b):
        P = [xyz[i][j] - A[j] for j in range(3)]
        t = max(0, min(1, sum(P[j] * V[j] for j in range(3)) / L)) if L else 0
        g = math.dist(P, [t * v for v in V])
        if g > far: far, best = g, i
    if best and far > 5:
        worth[best] = min(far, top)
        todo += [(a, best, worth[best]), (best, b, worth[best])]
keep = sorted(sorted(worth, key=worth.get, reverse=True)[:300])
rows = [[round(pts[i][0] * 1e5), round(pts[i][1] * 1e5)] + ([] if flat else [round(pts[i][2])]) + [round(pts[i][3])] for i in keep]
rows = rows[:1] + [[x - y for x, y in zip(b, a)] for a, b in zip(rows, rows[1:])]
check = sum((i + 1) * abs(n) for i, n in enumerate(n for r in rows for n in r)) % 99991
print(";".join(" ".join(map(str, r)) for r in rows) + "#" + str(check))
for w in read(xml, "wpt")[:40]:
    near = min(pts, key=lambda p: gap(p, w))
    if w[3] and gap(near, w) < 150: print("place:", w[3], "km", round(near[3] / 1000, 1), file=sys.stderr)
```

Then check the distance and climb found with them: right course, right year?

## 3. Gather the facts

Look for the rules and the aid station page: start time, km and content of each aid station, cut-offs, mandatory kit. The named places of the GPX (`places`) help to place the points. What you cannot find, ask for or leave out. Never guess a cut-off.

## 4. Estimate their time, then choose a target

`estimate` (in `get_race_sheet` and `get_races`) is the time they would take **today**, stops included, worked out by the app from their real outings. Do not redo this maths.

- Always give the range, `low` to `high`, and the most likely time, `mid`. For a race far ahead or much longer than `longest`, say that it is wide and will narrow with the long runs.
- Tell how it changed with `change_min` (minutes gained, below zero, or lost in 4 weeks) and `moved` (the outings that changed it, in minutes).
- `gain_known: false`: the climb is missing and the time is too optimistic. Look it up on the official page and save it.
- No estimate: on trails, the race takes under an hour and a half or there are too few outings; on the road, a recent performance is missing. Say so, do not make a time up.
- They mention an old race their watch never saw: save it with `save_race` (past date, distance, climb, `result_min`). It will count as a reference.
- They set a time: pass `target_min` and say frankly what `target` means: `too_fast` (faster than the whole range), `bold` (possible on a good day), `realistic`, `safe`. Without a target, passing times follow `mid`.
- Heat, mud, night: the estimate does not count them. Say so when the race calls for it.
- `aid_stop_min` sets the stop at each aid station (4 minutes by default), `stop_min` that of a single one.

`fade_pct` plans for a slower end: for an ultra, ask how their last long races finished.

## 5. Plan the fuelling

- On race day, stay at what their gut already took well. Leave `planned_gh` out: the app uses `fuel.tested`, the best rate that went well in a test, and follows their progress.
- **No successful test**: do not make a rate up. Leave `planned_gh` out, tell them, and suggest tests on their next long runs.
- **Tests much shorter than the race**: say that what comes later is unknown, and plan savoury and solid food.
- Never suggest a rate above the tested one for the race. Going higher first takes a test that goes well on a long run.
- Fill in `take` for every stretch, the start included (point at km 0): saved products, in servings, already tested. Compare with `aim_g`. Nothing new on race day.
- They only restock where they can: between two aid stations, they carry everything.

## 6. Save and read again

`save_race_sheet`, then deal with each of the `warnings`: fix it, or tell them. Sum up in a few lines: finish time, tightest cut-off, rate and what backs it, what is left to buy or test. Tell them to open the sheet once on their phone before the race: after that it opens without a network.

Come back to the sheet after each successful nutrition test and in race week. A change to the training plan always goes through `propose_plan_change`.

Diabetes, digestive conditions, pregnancy or medication: refer them to a health professional.
