# Récompenses

Le but : que chaque séance soit agréable à retrouver dans l'app, sans jamais pousser à en faire trop.

## Règles

- **Paliers.** Ce que la course demande, en cinq qualités : durer, manger, grimper, tenir l'allure, encaisser. Un palier est une séance du plan qui demande plus que toutes les précédentes. Rien n'est inventé ni noté : sans plan, pas de palier.
- **Un palier se valide en faisant la séance prévue.** Courir plus que le plan n'en débloque pas un autre. 90 % du temps prévu suffisent.
- **Rien ne redescend.** Un palier manqué attend la prochaine séance du plan qui l'atteint. S'il n'y en a plus, il disparaît sans rien dire.
- **Chaque séance compte.** Entre deux paliers, toutes les séances prévues remplissent le suivant, renfo compris. Celles manquées pendant une maladie ou une douleur suivie ne comptent pas.
- **Une préparation à la fois.** Les paliers vont jusqu'à la prochaine course principale, puis repartent avec la suivante.
- **Série.** Elle compte les jours dans le plan. Le repos prévu compte. Une maladie ou une douleur suivie la met en pause. Une séance écourtée suffit, à partir de 10 minutes.
- **Jokers.** Deux séances manquées par mois sont couvertes d'office. Ensuite la série repart de zéro et le record reste.
- **Faits.** Jusqu'à trois par séance, toujours vrais et tirés des données. Ceux de la dernière fois passent derrière. Un record obtenu à plus de 130 % du temps prévu n'est pas fêté.
- **Conseil.** Neutre, jamais présenté comme une perte.
- **Hors plan.** Les chiffres et les faits, mais pas de palier.

Tout est recalculé depuis les données : une maladie déclarée en retard ou une montre synchronisée le lendemain répare la série. Seule la liste des séances déjà fêtées est enregistrée (table `reward`).

## Comment un palier se calcule

| Qualité | Séances | Mesure |
| --- | --- | --- |
| Durer | EF, sortie longue | minutes prévues. En course et marche (bloc `run_walk`), minutes courues d'affilée |
| Manger | séances avec un débit prévu | g/h, avec un ventre à 6 ou plus et sans symptôme |
| Grimper | blocs `climbs` | nombre de montées |
| Tenir l'allure | blocs `interval` avec répétitions | répétitions × minutes |
| Encaisser | circuits de renfo | tours, circuit par circuit |

Code : `src/lib/server/rewards/skills.ts`.

## Le retour de séance

Le premier écran donne les chiffres. Le second montre les paliers : la colonne se remplit, et un palier atteint se valide en maintenant le bouton. Un simple appui suffit au clavier, avec un lecteur d'écran ou quand les animations sont réduites. Puis les paliers à portée dans les sept jours s'allument un par un, pour donner envie de la semaine sans rien ajouter au plan.

## Pourquoi

- Séparer la série de l'objectif du jour a augmenté de 10,5 % les apprenants quotidiens ayant une série chez Duolingo ([source](https://blog.duolingo.com/improving-the-streak)).
- Les animations de cap ont augmenté de 1,7 % la part de nouveaux encore actifs après 7 jours ([source](https://blog.duolingo.com/how-duolingo-streak-builds-habit)).
- Des jours de secours ont aidé à atteindre un objectif de pas jusqu'à 40 % plus souvent ([source](https://anderson-review.ucla.edu/emergency-reserves/)).
- Pas de classement, de points ni de rappel culpabilisant : des utilisateurs de Duolingo y associent anxiété et triche ([étude qualitative](https://arxiv.org/pdf/2203.16175)).

## Son et vibration

Les sons sont synthétisés dans `src/lib/components/rewards/sound.ts`. iOS n'autorise le son qu'après un toucher : l'écran s'ouvre donc depuis une carte à toucher. La vibration n'existe que sur Android.

## Retrouver sa progression

À la synchronisation, le bilan du jour le plus récent passe en premier. Les séances d’une même journée restent dans leur ordre réel. Une séance terminée se rejoue depuis le plan.

- À l’entraînement, le bilan compare les séances du même type quand les mesures le permettent. Pour l’endurance, la référence est la moyenne des quatre dernières séances renseignées, avec un minimum de trois.
- Pour une séance de type `Course`, le tracé se dessine depuis une miniature locale. Le triangle marque le point culminant mesuré, le rond la fin de la trace. Si plusieurs courses à pied ont été enregistrées pour la même séance, le tracé et les temps de la montre concernent la plus longue en distance. Le temps de la montre peut différer du résultat officiel.
- L’assistant recueille le ressenti en conversation. Il écrit le débrief dans `log_session.coach`. Le bilan le conserve et l’accueil présente le plus récent des sept derniers jours.
- Dans Course, « Mes paliers » montre où en est chaque qualité et la séance qui valide le suivant, la plus proche en premier. Les colonnes gardent toujours le même ordre. Les courses terminées peuvent y être revues même sans trace. Aucune nouvelle donnée de progression à sauvegarder.
