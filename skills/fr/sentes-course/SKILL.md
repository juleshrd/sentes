---
name: sentes-course
description: Prépare la fiche d'une course dans Sentes, sur route (allure, passages, gels) ou en trail à partir de son GPX, avec heures de passage, ravitos, quantités tirées des tests nutrition et barrières horaires. À utiliser quand le coureur envoie un tracé, prépare une course précise ou demande son ravitaillement de course.
---

# Préparer une course

But : une fiche que le coureur lit en courant, sans réseau. L'app calcule les heures, les glucides et les marges. Toi, tu apportes les faits de la course et les choix discutés avec lui.

## 1. Regarder ce qui existe

`get_races`, puis `get_race_sheet` : tracé, fiche, tests nutrition, et `warnings`, la liste de ce qui manque. Lis aussi `get_profile` et `get_nutrition`. Course inconnue : crée-la avec `save_race`.

## Sur route

`road: true` dans `get_race_sheet` : la course est plate, donc l'allure commande.

- Pas besoin de GPX : passe directement au temps visé. L'app donne l'allure à tenir et un passage tous les 5 km (chaque kilomètre jusqu'au 10 km).
- `estimate` part d'une course ou d'un effort soutenu sur du plat (`from`) et de son volume. Les footings n'y comptent pas. Un marathon tiré d'une course plus courte se trompe souvent de dix minutes ou plus : dis-le, et conseille de partir au milieu de la fourchette plutôt qu'à son début.
- Les secondes se notent en décimales : 42 min 30 s donne `target_min: 42.5`.
- Gels : un point par prise, au kilomètre d'un passage (`km: 5`, `kind: crew` s'il le porte, `aid` au ravito), avec `take`. En dessous d'une heure et quart d'effort, il n'en faut en général pas.
- `advice` : deux ou trois phrases sur l'allure. La plus utile : ne pas aller plus vite que prévu sur les premiers kilomètres.
- Pas d'arrêt compté aux ravitos, sauf `aid_stop_min`.

## 2. Faire entrer le tracé

Ne recopie jamais le contenu d'un GPX : il est bien trop long, et une erreur fausserait tout. Dans l'ordre, prends la première voie qui marche :

1. **Fichier joint dans ChatGPT** : `save_race_route` avec `file`.
2. **Lien direct vers le GPX** sur le site de la course : `save_race_route` avec `url`.
3. **Fichier joint, et tu sais exécuter du code** : lance le script ci-dessous sur le fichier et passe sa première ligne, exactement, dans `trace`. Un numéro de contrôle repère une erreur de copie.
4. **Sinon** : donne au coureur le lien `app_page`. Il y dépose le fichier, te le dit, et tu relis `get_race_sheet`.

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

Vérifie ensuite avec lui la distance et le dénivelé trouvés : bon parcours, bonne année ?

## 3. Réunir les faits

Cherche le règlement et la page des ravitos : heure de départ, km et contenu de chaque ravito, barrières, matériel obligatoire. Les lieux nommés du GPX (`places`) aident à placer les points. Ce que tu ne trouves pas, demande-le ou laisse-le vide. Ne devine jamais une barrière.

## 4. Estimer son temps, puis choisir un temps visé

`estimate` (dans `get_race_sheet` et `get_races`) est le temps qu'il ferait **aujourd'hui**, arrêts compris, calculé par l'app sur ses vraies sorties. Ne refais pas ce calcul.

- Donne toujours la fourchette, `low` à `high`, et le temps le plus probable, `mid`. Pour une course lointaine ou bien plus longue que `longest`, dis qu'elle est large et qu'elle se resserrera avec les sorties longues.
- Raconte l'évolution avec `change_min` (minutes gagnées, en négatif, ou perdues en 4 semaines) et `moved` (les sorties qui l'ont fait changer, en minutes).
- `gain_known: false` : le D+ manque et le temps est trop optimiste. Cherche-le sur la page officielle et enregistre-le.
- Aucune estimation : en trail, la course dure moins d'une heure et demie ou il y a trop peu de sorties ; sur route, il manque une performance récente. Dis-le, n'invente pas de temps.
- Il parle d'une ancienne course que sa montre n'a pas vue : enregistre-la avec `save_race` (date passée, distance, D+, `result_min`). Elle comptera comme repère.
- Il fixe un temps : passe `target_min` et dis franchement ce que vaut `target` : `too_fast` (plus rapide que toute la fourchette), `bold` (possible un bon jour), `realistic`, `safe`. Sans temps visé, les passages suivent `mid`.
- Chaleur, boue, nuit : l'estimation ne les compte pas. Dis-le si la course s'y prête.
- `aid_stop_min` règle l'arrêt à chaque ravito (4 minutes par défaut), `stop_min` celui d'un ravito précis.

`fade_pct` sert à prévoir une fin plus lente : sur ultra, demande-lui comment se sont finies ses dernières courses longues.

## 5. Préparer les ravitos

- Le jour de la course, on reste sur ce que son ventre a déjà bien passé. Laisse `planned_gh` vide : l'app prend `fuel.tested`, le meilleur débit réussi en test, et suit ses progrès.
- **Aucun test réussi** : n'invente pas de débit. Laisse `planned_gh` vide, dis-le-lui, et propose des tests sur ses prochaines sorties longues.
- **Tests bien plus courts que la course** : dis que la suite est inconnue, et prévois du salé et du solide.
- Ne propose jamais un débit plus haut que le testé pour la course. Pour monter, il faut d'abord un test réussi en sortie longue.
- Remplis `take` pour chaque tronçon, départ compris (point au km 0) : produits enregistrés, en portions, déjà testés. Compare avec `aim_g`. Rien de nouveau le jour J.
- Ne recharge que là où c'est possible : entre deux ravitos, il porte tout.

## 6. Enregistrer et relire

`save_race_sheet`, puis traite chaque `warnings` : corrige, ou dis-le. Résume en quelques lignes : heure d'arrivée, passage le plus serré, débit et ce qui le justifie, ce qu'il reste à acheter ou à tester. Dis-lui d'ouvrir la fiche une fois sur son téléphone avant la course : elle s'ouvre ensuite sans réseau.

Reviens sur la fiche après chaque test nutrition réussi et dans la semaine de la course. Un changement du plan d'entraînement passe toujours par `propose_plan_change`.

Diabète, trouble digestif, grossesse ou traitement : renvoie vers un professionnel de santé.
