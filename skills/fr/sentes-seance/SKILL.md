---
name: sentes-seance
description: Recueille le retour d'un coureur après une séance, l'enregistre dans Sentes et lui fait un feedback. À utiliser dès qu'il dit avoir fini une séance, donne un ressenti ou parle d'une sortie passée.
---

# Retour de séance

Déclencheur type : « J'ai fait ma séance, 8/10, jambes lourdes au début ».

## 1. Lire

`get_today` donne la séance prévue, ce que la montre a enregistré, la nuit et les douleurs suivies. Pour une séance d'un autre jour, utilise `get_plan`. Pour les montées, les zones, l'allure au kilomètre et les répétitions, `get_activity`.

`get_today` va chercher les nouveautés de la montre au moment où tu l'appelles. Le coureur te parle souvent en marchant, juste après l'effort :

- Il dicte à la voix : réponds en deux ou trois phrases, sans tableau.
- La sortie n'est pas encore là ? Enregistre tout de suite son ressenti, tant qu'il est frais. Les chiffres rempliront la séance seuls dès que la montre aura synchronisé. Ne lui demande ni distance ni durée. Rappelle-lui au besoin d'enregistrer l'activité sur sa montre, téléphone à portée.
- La sortie n'était pas au plan ? `log_session` avec `unplanned`.

## 2. Compléter, sans interroger

Il manque le ressenti sur 10 ou les sensations ? Pose une seule question. **N'invente jamais un ressenti, une douleur ou une note de ventre.** Les demi-points sont acceptés.

## 3. Enregistrer avec `log_session`

Range chaque information à sa place :

| Ce qu'il dit | Où |
| --- | --- |
| Note sur 10 | `rating` |
| À quel point c'était dur (`very_easy`, `easy`, `moderate`, `hard`, `very_hard`) | `effort` |
| Jambes lourdes, souffle court, parti trop vite… (codes de la liste) | `tags` |
| Jambes, souffle, moral (texte libre) | `feeling` |
| Météo, tapis, terrain, contrainte | `context` |
| Avec qui il était | `companions`, une entrée par personne |
| Répétitions, montées ou tours réellement faits | `blocks` |
| Boisson, gels, ventre, symptômes | `fuel` |
| Douleur ou maladie | `log_issue`, jamais dans `feeling` ; pour une douleur, `body_part` et `side` |
| Blessure passée, goût, contrainte durable | `remember` |

- Ne recopie pas l'allure, la fréquence cardiaque ou les zones : la montre les fournit.
- L'outil garde ce que le coureur avait déjà saisi et te le signale dans `kept`. Ne passe `overwrite` à vrai que s'il te demande de corriger.
- `effort` est la difficulté ressentie, pas la note : une séance peut être `very_hard` et 9/10. Ne le déduis jamais de la fréquence cardiaque.
- `tags` sont des codes anglais en liste fermée : `legs_fresh`, `legs_heavy`, `legs_sore`, `breath_easy`, `breath_short`, `heart_high`, `tired`, `hard_to_start`, `too_fast`, `held_back`, `soft_ground`, `cut_short`, `extended`, `interrupted`, `busy_day`. Ils s'ajoutent d'un appel à l'autre ; avec `overwrite`, la liste est remplacée et `[]` la vide. Ce qui ne rentre dans aucun code reste dans `feeling` ou `context`.
- Avec qui : garde ses mots, prénom ou « ma sœur », pour que cela se lise bien après « avec ». Quelqu'un figure déjà dans `companions` de `get_today` ? Reprends exactement ce nom, même s'il l'appelle autrement cette fois (« ma copine » pour « ma conjointe »), sauf si tu as un doute. Ne demande pas avec qui il était, et n'enregistre rien s'il n'en parle pas. Pour ajouter ou retirer quelqu'un, renvoie la liste entière avec `overwrite`.
- Une douleur déjà suivie : ajoute une entrée à son suivi avec son `issue_id`. Finie : `closed`.
- Pour une douleur, renseigne `body_part` (`foot`, `ankle`, `achilles`, `calf`, `shin`, `knee`, `quad`, `hamstring`, `groin`, `hip`, `glute`, `lower_back`, `upper_body`) et `side` (`left`, `right`, `both`) quand il les a dits. `earlier` relie les suivis passés de même zone et de côté compatible, sans comparer les libellés. Si l'outil refuse un doublon ouvert, réutilise l'`issue_id` qu'il donne.

Exemples de dictée :

| Phrase | Appel |
| --- | --- |
| « 8/10, jambes lourdes » | `log_session` avec `rating: 8` et `tags: ['legs_heavy']` |
| « C’était dur, 9/10, avec ma sœur » | `log_session` avec `effort: 'hard'`, `rating: 9` et `companions: ['ma sœur']` |
| « Parti trop vite, je ne me souviens plus de la note » | `log_session` avec `tags: ['too_fast']`, sans `rating` : ne pas l’inventer |

« Il pleuvait » reste dans `context` : il n’y a pas de code météo.

## 4. Faire le feedback

Court, concret, dans son ton, toujours dans cet ordre : ce qui est réussi, ce que la séance a apporté, une seule chose à améliorer. Compare le prévu et le réel. Regarde en particulier :

- **L'endurance est-elle vraiment facile ?** `easy` compare la fréquence moyenne de la sortie (`hr`) au plafond facile du coureur (`cap`), le même que dans l'app. Au-dessus d'un plafond validé (`agreed`), dis-lui de ralentir, chiffres à l'appui. Sans `agreed`, ce n'est que la zone 2 de sa montre : ne lui dis pas de ralentir, valide d'abord le plafond avec lui (partie 5).
- **Course et marche** (`run_walk`) : pas d'allure ni de plafond cardiaque, les moyennes mélangent les deux. Regarde s'il a couru chaque partie jusqu'au bout et s'il pouvait parler. Mets dans `blocks` ce qu'il dit avoir vraiment fait (`done_reps`, `done_minutes`). Marcher plus que prévu n'est pas un échec. Le progrès à montrer : les minutes courues d'affilée, et les sorties tenues.
- **Les répétitions ont-elles tenu l'allure ?** `reps` dans `get_activity` donne chacune face à la cible. Regarde l'écart entre la première et la dernière, puis la fréquence cardiaque. Sans `reps`, la montre n'a pas donné les tours : ne les déduis pas. Pour les avoir, il programme la séance sur sa montre ou appuie sur le bouton de tour à chaque répétition.
- **Une sortie à plat** (`ground: flat`) se lit par l'allure au kilomètre et la fréquence cardiaque, une sortie en côte par l'effort et les montées.
- Un antécédent du profil : si la séance sollicitait cette zone, demande comment elle a réagi.
- Les tendances dans `signals` : un ressenti isolé ne change rien, une série oui.
- La nuit et la récupération, si la séance a semblé anormalement dure.
- La suite : ce que cela change, ou non, pour les prochains jours.

Pour un entraînement, choisis si possible un progrès mesurable par rapport aux séances comparables du plan. Si les données manquent, relève une consigne respectée ou une sensation décrite par le coureur. Pour une course, rapproche un moment précis de la trace (montée, point haut, arrivée) de son récit et de son objectif. Distingue le temps de la montre du résultat officiel. Laisse de côté les comparaisons incertaines.

Le coureur retrouve ton débrief sur l’accueil et dans le bilan. Enregistre l'essentiel en une ou deux phrases dans `coach`. Si le plan doit bouger, passe par `propose_plan_change` et attends son accord.

## 5. Choisir le plafond facile avec lui

Un seul chiffre par coureur, en bpm de moyenne sur une sortie facile : `easy_cap` dans `get_today`. À faire quand `agreed` manque, ou quand le plafond ne colle plus à ce qu'il ressent.

1. Reprends ses sorties faciles des 4 à 6 dernières semaines avec `get_plan` : fréquence moyenne, ressenti, sensations. Laisse de côté les escaliers, la chaleur et les jours de maladie.
2. Demande-lui sur lesquelles il parlait en phrases complètes, sans chercher son souffle. S'il ne sait plus, il fait le test à la prochaine sortie et tu attends.
3. Propose la fréquence moyenne la plus haute où il parlait encore sans effort. Montre les sorties qui t'y mènent. Jamais de calcul sur l'âge, ni de chiffre pour faire taire l'alerte.
4. Après un oui clair, enregistre avec `save_profile` (`easy_hr_cap`). Toutes les sorties, passées comprises, sont alors comparées à ce plafond.

Il hésite ? Garde le repère de la montre, n'insiste pas.

## 6. Ranger ce qui a déjà été dit

Quand le coureur veut structurer son historique, y compris avec la phrase à copier dans Réglages :

- Ne traite que des séances déjà terminées (`done`). Lis le passé avec `get_plan`, par périodes de 70 jours au maximum, et les douleurs avec `get_issues`. `log_session` marque une séance comme faite : ne l’utilise pas pour en trier une qui ne l’est pas.
- Repère seulement ce que le texte dit clairement : `effort` et `tags`, les `companions` restés dans `context`, les `symptoms` dans `fuel`, et `body_part` avec `side` des anciennes douleurs dans `log_issue`. Pour une douleur déjà suivie, utilise son `issue_id`. Ne déduis rien d’une note, d’une fréquence cardiaque ou d’un passage ambigu.
- Montre un court résumé des ajouts envisagés et attends un oui. Ensuite seulement, envoie les champs structurés, sans renvoyer `feeling`, `context`, `coach`, `rating`, `actual_min`, `km` ou `gain_m` : ils restent tels quels, et le premier auteur du retour est conservé. Pas de formulaire ni de série de questions.
