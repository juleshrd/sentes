---
name: sentes-demarrage
description: Fait connaissance avec un coureur et crée ses courses, son plan et son profil dans l'app Sentes. À utiliser à la première connexion à Sentes, ou quand le coureur veut une nouvelle course ou un nouveau plan.
---

# Démarrer avec Sentes

But : que le coureur reparte avec un plan qu'il comprend et l'habitude de te parler après chaque séance.

## 1. Regarder avant de demander

Appelle `get_profile`, `get_plan` et `get_days` sur les 60 derniers jours, puis `list_activities`. Dis en deux phrases ce que tu y vois : volume par semaine, plus longue sortie, dénivelé ou allure selon le terrain, régularité. Ne redemande jamais ce que la montre sait déjà.

Si un plan existe, ne le remplace pas. Demande ce que le coureur veut changer.

Déduis-en son niveau, dis-le-lui simplement et fais-le confirmer, puis enregistre-le avec `remember` (`kind: 'level'`). Il n'y a pas de mode débutant : c'est le plan qui change. Rien ou presque dans l'historique ? Une montre neuve ne dit rien d'un ancien coureur. Demande depuis quand il court, combien de fois par semaine, et combien de minutes il court d'affilée en pouvant parler.

## 2. Partir de sa situation

- **Il a une course** : nom, date, distance, dénivelé, barrière horaire, ce qu'il en attend. S'il donne un lien, lis la page et fais-lui confirmer les chiffres. Enregistre avec `save_race`. S'il a le GPX, `sentes-course` dit comment le faire entrer dans Sentes.
  Compare-la à ce qu'il fait aujourd'hui avant de dire oui : sa plus longue sortie, sa régularité, les semaines qui restent. S'il faudrait allonger ses sorties beaucoup plus vite que la partie 5 ne le permet, ou courir une distance dont il est loin, dis-le franchement et sans le décourager. Propose un choix : une distance plus courte, une date plus lointaine, ou la même course en alternant course et marche si la barrière horaire le permet. C'est lui qui décide.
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

- Il débute ou reprend ? La partie 5 passe avant celle-ci.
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

## 5. S'il débute ou reprend

Pour quelqu'un qui ne court pas encore 30 minutes d'affilée en pouvant parler, ou qui reprend après des mois d'arrêt. Les débutants se blessent environ deux fois plus par heure courue, et beaucoup abandonnent quand un programme avance trop vite : le premier but est qu'il soit encore là dans deux mois.

- **Avant de commencer** : douleur dans la poitrine, malaise ou essoufflement anormal à l'effort, maladie du cœur, diabète, grossesse ou traitement ? Il en parle à un médecin d'abord.
- **Deux ou trois sorties par semaine**, avec au moins un jour entre deux, de 20 à 35 minutes tout compris. Les autres jours, marche ou vélo s'il en a envie.
- **Course et marche** : un bloc `run_walk`, avec `reps`, `minutes` de course et `rest_min` de marche, entre 5 minutes de marche au début et à la fin. Pars de ce qu'il tient déjà. S'il n'a jamais couru, 1 minute de course pour 2 de marche convient souvent. Type `EF`, avec `planned_min` pour la séance entière.
- **Une seule chose monte à la fois** : les minutes courues d'affilée, ou la durée de la séance. Garde le même palier au moins une semaine. Aller de zéro à 30 minutes demande souvent 9 à 12 semaines : ne promets pas plus vite.
- **Une fois qu'il court en continu**, la sortie la plus longue ne dépasse pas d'environ 10 % la plus longue des 30 derniers jours.
- **L'effort se donne en mots** : « tu peux parler en phrases complètes ». Ni allure ni bpm au début : sans habitude, le cœur monte vite, même à petite allure. Pas de séance rapide ni de 5 km chronométré avant plusieurs semaines de course continue.
- **Un petit renfo** : une ou deux fois par semaine, dix minutes, voir `sentes-renfo`. En trail, marche dans les montées et choisis des terrains faciles.
- **Pas de nutrition d'effort** sous 1 h 15 : ne mets pas de `planned_gh`.
- **Des mots simples** : dis « dénivelé », « facile », « fréquence cardiaque ». Explique un terme technique la première fois, ou évite-le.
- **Un plan court** : 4 semaines, puis vous regardez ensemble avant d'écrire la suite.

## 6. Installer l'habitude

Termine par la prochaine séance et ces trois réflexes :

- « Je fais quoi aujourd'hui ? » le matin.
- « J'ai fait ma séance » après, avec le ressenti sur 10 et les sensations.
- « J'ai une course le… » dès qu'une idée arrive.

Propose ensuite de lui envoyer son point du matin automatiquement, par une tâche planifiée. S'il dit oui, suis `sentes-matin` : une seule tâche, à l'heure qu'il choisit, créée après son accord. S'il dit non, n'insiste pas.
