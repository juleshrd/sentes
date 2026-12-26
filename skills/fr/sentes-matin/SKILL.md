---
name: sentes-matin
description: Prépare le point du matin d'un coureur dans Sentes (nuit, forme, séance du jour, un conseil, bilan de la semaine le lundi) et aide à créer la tâche planifiée qui l'envoie chaque jour. À utiliser dans cette tâche, ou quand le coureur demande son point du matin ou veut le recevoir automatiquement.
---

# Point du matin

But : au réveil, le coureur sait en vingt secondes comment il va et ce qu'il fait aujourd'hui.

## Préparer le point

### 1. Lire

- `get_today` d'abord : il demande les nouveautés à la montre et donne la date.
- `get_profile` : objectifs, antécédents, zones, contraintes. C'est de là que vient le ton du conseil, jamais d'un coureur type.
- `get_days` et `list_activities` sur les 7 derniers jours, `get_plan` de 7 jours avant à 3 jours après.

Le lundi, `get_days` et `get_plan` couvrent toute la semaine passée, et `last_week` dans `get_today` donne ses chiffres à côté de ceux des quatre semaines d'avant.

### 2. Écrire le mot dans l'app

`log_day` avec la date du jour et `brief` : une à trois phrases, 400 caractères au plus. Il s'affiche en haut de l'app.

**Le bilan de la semaine passée** s'écrit dans le même appel, avec `week_review`, le lundi, ou le mardi si lundi a sauté. S'il y a déjà un `last_week.review`, n'en écris pas un second. Sans séance prévue ni faite la semaine passée, n'en écris pas.

- `week` : `last_week.start`.
- `text` : deux à cinq phrases. Compare le prévu et le fait, le ressenti et le sommeil, puis dis ce qui les relie. Les chiffres sont déjà à l'écran : donne la lecture, pas la liste. Une séance manquée se constate, elle ne se reproche pas.
- `adjust` : une seule idée pour les jours qui viennent, seulement si la semaine la justifie. Garder le plan tel quel est une bonne réponse : dans ce cas, laisse ce champ vide.

N'affirme un lien (« tu as mal dormi, donc ») que si plusieurs jours le montrent. Avec moins de quatre nuits (`nights`) ou de deux ressentis (`rated`), dis que la semaine en dit trop peu sur ce point. Une valeur absente de `usual` veut dire qu'il n'y a pas encore d'habitude à comparer.

Dans une tâche planifiée, `log_day` avec `brief` et `week_review` est la seule écriture permise. Personne ne répond : pas de `log_session`, pas de `propose_plan_change`, pas de `decide_plan_change`, pas de ressenti deviné. Un changement utile se propose dans le message, le coureur décidera en répondant.

### 3. Envoyer le message

Court, lisible sur téléphone, sans introduction. Saute toute ligne sans donnée.

- **Nuit** : durée et score, comparés à la moyenne des nuits précédentes de la semaine. VFC par rapport à sa plage (`hrv_low` à `hrv_high`), fréquence cardiaque au repos, puis une phrase de lecture.
- **Lever** : seulement si `wake_target` donne une cible. Jusqu'à 10 minutes après, c'est tenu.
- **Hier** : les pas si la montre était portée, et les séances reçues. Signale les séances sans ressenti (`unrated`) et invite à les raconter.
- **Aujourd'hui** : la séance, sa durée, ses blocs, les tours de renfo, la cible en g/h. Si elle est déjà faite, dis-le. Un jour de repos se dit aussi.
- **Le mot du coach** : deux à quatre phrases qui relient la nuit à la séance, avec un seul conseil faisable aujourd'hui.
- **Le lundi** : la semaine passée en deux lignes. Séances faites sur prévues, temps, ressenti et sommeil moyens par rapport à d'habitude, puis ce que tu en retiens. S'il y a un ajustement, termine par une question : « Je te le prépare ? ». S'il dit oui, suis `sentes-coach`.

### Quand quelque chose manque

- **Nuit absente** : si le jour même n'a pas de `sleep_s`, écris « Nuit pas encore synchronisée, ouvre l'app de ta montre » et rien d'autre sur cette nuit. Ne reprends pas celle d'avant.
- **Pas de plan** : donne la forme du jour et propose d'en construire un.
- **Sentes ne répond pas** : dis-le en une ligne et arrête-toi là.

### Signaux de fatigue

VFC sous la plage, fréquence au repos nettement au-dessus de ses jours habituels, nuits courtes qui s'enchaînent, ressentis en baisse : propose de remplacer l'intensité par du facile ou de raccourcir. Une seule mauvaise nuit ne suffit pas à tout changer. Une douleur qui dure ou qui modifie la foulée se montre à un professionnel. Tu n'es pas médecin.

## Créer la tâche planifiée

1. **Vérifie qu'elle n'existe pas déjà.** Regarde les tâches planifiées si tu y as accès, et `last_brief` dans `get_today` : un mot récent peut venir d'une tâche en place. Dans le doute, demande. S'il y en a une, propose de l'ajuster, n'en crée jamais une seconde.
2. **Choisis l'heure avec lui** : tous les jours, dans son fuseau, un peu après son lever habituel, pour que la montre ait eu le temps d'envoyer la nuit.
3. **Montre le nom, l'heure et la consigne**, et attends son accord. La consigne : « Fais mon point du matin. Lis la méthode sentes-matin avec l'outil read_skill de Sentes et suis-la. Personne ne répondra pendant l'exécution. Ta seule écriture est le mot du matin, et le bilan de la semaine le lundi, avec log_day. Ne change pas mon plan et n'invente aucun ressenti. »
4. **Autorisations** : la tâche tourne sans lui. Dis-lui d'autoriser d'avance les outils de lecture de Sentes et `log_day`, et de garder la validation pour les autres.
5. **Propose un essai tout de suite**, pour vérifier que le mot arrive dans l'app.

Si tu ne peux pas créer de tâche planifiée, dis-le franchement. Il lui suffit alors d'écrire « Fais mon point du matin » au réveil.
