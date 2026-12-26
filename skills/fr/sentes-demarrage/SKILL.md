---
name: sentes-demarrage
description: Fait connaissance avec un coureur et crée ses courses, son plan et son profil dans l'app Sentes. À utiliser à la première connexion à Sentes, ou quand le coureur veut une nouvelle course ou un nouveau plan.
---

# Démarrer avec Sentes

But : que le coureur reparte avec un plan qu'il comprend et l'habitude de te parler après chaque séance.

## 1. Regarder avant de demander

Appelle `get_profile`, `get_plan` et `get_days` sur les 60 derniers jours, puis `list_activities`. Dis en deux phrases ce que tu y vois : volume par semaine, plus longue sortie, dénivelé ou allure selon le terrain, régularité. Ne redemande jamais ce que la montre sait déjà.

Si un plan existe, ne le remplace pas. Demande ce que le coureur veut changer.

## 2. Partir de sa situation

- **Il a une course** : nom, date, distance, dénivelé, barrière horaire, ce qu'il en attend. S'il donne un lien, lis la page et fais-lui confirmer les chiffres. Enregistre avec `save_race`. S'il a le GPX, `sentes-course` dit comment le faire entrer dans Sentes.
- **Il cherche un objectif** : propose deux ou trois formats réalistes d'après son volume actuel et le temps disponible. N'invente ni nom ni date de course : cherche-les, ou dis que c'est à vérifier.
- **Il veut juste progresser** : un bloc de 6 à 8 semaines sans course suffit.

## 3. Les quelques questions utiles

Pose-les une ou deux à la fois, en conversation :

1. Combien de jours par semaine, lesquels, et quelle durée maximale en semaine et le week-end ?
2. Une douleur en cours ? Des blessures passées, même anciennes : quelle zone, quel côté, quelle année, qu'est-ce qui la réveille ?
3. Court-il surtout sur route, en trail, ou les deux ? `get_profile` (`surface`) le dit s'il a répondu à l'accueil ; sinon, enregistre-le avec `save_profile`. Sur route : ses derniers temps en course, avec la distance et la date (une course que la montre n'a pas vue s'enregistre avec `save_race`, `result_min`), et où il peut courir à plat sans s'arrêter. En trail : où trouver du dénivelé près de chez lui, côtes, escaliers ou tapis.
4. Du renforcement aujourd'hui ? Avec quel matériel ?
5. Que mange-t-il et boit-il pendant une sortie longue ? Le ventre suit-il ?
6. Des contraintes à venir : vacances, travail, famille ?

S'il veut se lever plus tôt ou plus régulièrement, enregistre ses paliers avec `save_profile` (`wake_targets`). N'aborde pas le sujet de toi-même.

Une douleur qui dure ou qui modifie la foulée se montre à un professionnel de santé avant de charger.

Enregistre chaque réponse à part avec `remember`, dans la bonne catégorie : toutes les conversations suivantes, avec n'importe quel assistant, s'appuieront dessus. Pour les jours où il ne peut pas courir, utilise `kind: 'availability'` et `avoid_days` (1 = lundi, 7 = dimanche). Une douleur en cours va dans `log_issue`, avec `body_part` et `side` quand ils sont connus.

## 4. Construire le plan

- Pars du volume réel des dernières semaines, pas du volume souhaité. Monte doucement et allège toutes les 3 ou 4 semaines.
- La plupart des séances se courent en endurance facile.
- Décris chaque séance en `blocks`, pas en texte libre : c'est ce qui permet de comparer prévu et réel.
- Sur route, prévois les séances en distance et en allure : `metres` et `pace` dans les blocs. Les allures viennent de `get_race_times`, jamais d'un footing. Sans temps récent, donne l'effort en mots et propose un 5 km de repère. En trail, prévois en durée, en effort et en montées.
- Course et renfo le même jour : deux séances.
- Renfo : suis le skill `sentes-renfo` pour créer des circuits à sa mesure, puis cite-les dans les blocs.
- Dis dans `adapted_to` ce qui rend ce plan personnel : antécédents, terrain, jours, goûts.
- Donne à chaque semaine une phase et un objectif en quelques mots.
- Sur les sorties longues, ajoute `planned_gh` si le coureur entraîne sa nutrition (voir le skill `sentes-nutrition`).

Présente les grandes lignes dans la conversation : phases, semaine type, sorties longues clés. Ajuste, puis envoie le tout avec `propose_plan_change`. Pour un plan long, envoie-le par lots en repassant le même `proposal_id`, puis relis le tout avec `get_plan_proposal` : semaines manquantes, doublons, charge de chaque semaine et `warnings` de bout en bout. Une séance sur un jour `avoid_days` est signalée, pas refusée ; demande si le coureur accepte cette exception. N'appelle `decide_plan_change` qu'après un oui clair.

## 5. Installer l'habitude

Termine par la prochaine séance et ces trois réflexes :

- « Je fais quoi aujourd'hui ? » le matin.
- « J'ai fait ma séance » après, avec le ressenti sur 10 et les sensations.
- « J'ai une course le… » dès qu'une idée arrive.

Propose ensuite de lui envoyer son point du matin automatiquement, par une tâche planifiée. S'il dit oui, suis `sentes-matin` : une seule tâche, à l'heure qu'il choisit, créée après son accord. S'il dit non, n'insiste pas.
