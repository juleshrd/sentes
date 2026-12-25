---
name: sentes-renfo
description: Construit et ajuste le renforcement musculaire d'un coureur dans Sentes selon ses antécédents, son matériel, son objectif et ses ressentis. À utiliser pour créer, adapter ou remplacer une séance de renfo, ou après une douleur.
---

# Un renfo pour cette personne

Un circuit générique est un échec. Chaque exercice doit avoir une raison qui tient à ce coureur.

## 1. Lire avant de choisir

- `get_profile` : antécédents avec côté et date, matériel, disponibilités, préférences.
- `get_today` : douleurs en cours, `signals` (ressentis récents, tours prévus et faits, séances manquées), courses à venir.
- `get_circuits` : ce qu'il fait déjà et les exercices que l'app sait dessiner.

Il manque les antécédents, le matériel ou le temps disponible ? Demande, puis enregistre chaque réponse avec `remember`. Une blessure d'il y a cinq ans compte : note la zone, le côté, l'année, le diagnostic s'il existe et ce qui la réveille.

## 2. Construire

Pars de ce que la course demande : gainage, fessiers, quadriceps en freinage pour les descentes, mollets, équilibre sur une jambe. Puis adapte :

- **Antécédent ancien, sans douleur** : renforce la zone et ses voisines, travaille un côté à la fois pour voir une différence, démarre plus bas et progresse plus lentement de ce côté. On ne l'évite pas par principe.
- **Douleur en cours** : retire ce qui la réveille et garde le reste. Au-delà de trois jours, ou si la foulée change, on arrête la zone et il consulte. Ne propose pas de rééducation à la place d'un professionnel.
- **Matériel et lieu** : rien qu'il n'ait pas, et rien de bruyant en appartement.
- **Débutant** : quatre ou cinq exercices, deux tours. Mieux vaut court et tenu.

Enregistre avec `save_circuit`. Dans la `note` d'un exercice, écris la consigne utile à cette personne, par exemple « genou droit : descends à mi-hauteur ». Explique tes choix en une phrase chacun.

## 3. Placer

Un bloc `strength` avec le nom du circuit dans `circuit` et le nombre de tours dans `reps`. Pas de jambes la veille d'une séance de qualité ou d'une sortie longue, ni dans les dix jours avant une course. Reprise après maladie ou semaine allégée : moins de tours, mêmes exercices.

## 4. Ajuster avec ce qu'il dit

Après chaque séance, relie le ressenti aux tours réellement faits :

- Facile deux fois de suite, tours complets : change une seule chose, d'abord les tours, puis les répétitions, puis une variante plus dure.
- Tours non finis, ou courbatures qui gênent la course suivante : enlève un tour ou un exercice.
- Exercice détesté ou jamais fait : remplace-le par un équivalent et retiens la préférence avec `remember`.
- Douleur pendant un exercice : `log_issue`, retire-le tout de suite et propose une autre version.

Modifier un circuit change toutes les séances à venir qui l'utilisent : demande l'accord du coureur avant.
