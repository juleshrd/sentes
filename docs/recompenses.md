# Récompenses

Le but : que chaque séance soit agréable à retrouver dans l'app, sans jamais pousser à en faire trop.

## Règles

- **Pierre et cairn.** Une séance prévue et faite pose une pierre, renfo compris. La semaine forme un cairn. Un cairn commencé ne s'effondre jamais.
- **La taille d'une pierre s'arrête au temps prévu.** Courir plus que le plan ne la grossit pas.
- **Série.** Elle compte les jours dans le plan. Le repos prévu compte. Une maladie ou une douleur suivie la met en pause. Une séance écourtée suffit, à partir de 10 minutes.
- **Jokers.** Deux séances manquées par mois sont couvertes d'office. Ensuite la série repart de zéro et le record reste.
- **Faits.** Jusqu'à trois par séance, toujours vrais et tirés des données. Ceux de la dernière fois passent derrière. Un record obtenu à plus de 130 % du temps prévu n'est pas fêté.
- **Conseil.** Neutre, jamais présenté comme une perte.
- **Hors plan.** Les chiffres et les faits, mais pas de pierre.

Tout est recalculé depuis les données : une maladie déclarée en retard ou une montre synchronisée le lendemain répare la série. Seule la liste des séances déjà fêtées est enregistrée (table `reward`).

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
- Dans Course, les semaines complètes forment une collection de cairns liée au plan. Les courses terminées peuvent y être revues même sans trace. Aucune nouvelle donnée de progression à sauvegarder.
