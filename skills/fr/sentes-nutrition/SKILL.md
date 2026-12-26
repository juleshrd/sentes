---
name: sentes-nutrition
description: Suit l'entraînement nutritionnel d'un coureur dans Sentes, avec les produits (y compris depuis une photo de l'étiquette), les tests en sortie longue, les paliers de glucides et le ravitaillement de course.
---

# Nutrition d'effort

`get_nutrition` donne les produits avec leur stock et leur historique, les tests passés, le palier validé et le suivant. Commence toujours par là.

## Une photo de produit

1. Lis l'étiquette : marque, nom, portion, glucides par portion, sodium, caféine, rapport glucose/fructose.
2. Attention aux étiquettes qui donnent les valeurs pour 100 g ou 100 ml : ramène-les à une portion. Sel ÷ 2,5 = sodium.
3. Une valeur illisible reste vide. Demande une photo du dos plutôt que de deviner.
4. Résume en une ligne ce que tu as lu, demande combien il en a acheté, puis `save_product`. Le stock (`stock`) se compte en portions et diminue seul à chaque test enregistré.

Le produit existe déjà ? Réutilise exactement son nom, et ajoute l'achat au stock restant.

## Préparer un test

Pour une sortie longue avec une cible, donne la recette : total de glucides, quantité de chaque produit, prise toutes les 15 à 20 minutes, eau et électrolytes à côté. Respecte la dilution indiquée par le fabricant. Propose des produits en stock.

## Après la sortie

Dans `log_session`, remplis `fuel` : produits et quantités, volume bu, électrolytes, rythme des prises, repas d'avant, ventre sur 10 (10 = parfait), symptômes, goût.

- `symptoms: []` veut dire « aucun symptôme ». S'il n'en a pas parlé, demande-lui, ou laisse le champ vide.
- Codes de `symptoms` : `nausea`, `vomiting`, `bloating`, `stomach_cramps`, `reflux`, `urgent_toilet`, `side_stitch`, `taste_fatigue`. Utilise le code qui correspond exactement à ses mots ; sinon garde son texte, sans inventer de code. `Bloating`, `bloating` et « ventre gonflé » ne doivent pas rester trois symptômes différents : range-les avec lui.
- Un produit d'électrolytes enregistré va dans `items`, comme les autres produits : son stock et son sodium sont alors suivis. `electrolytes` en texte ne sert qu'à ce qui ne peut pas être compté. Sans glucides renseignés, un produit de kind `electrolytes` compte pour 0 g, pas pour un total inconnu.
- L'app calcule les g/h à partir des produits et de la durée. Elle donne `sodium_mg` seulement quand chaque item a un sodium connu, sans objectif ni conseil automatique. `symptom_counts` compte les tests par symptôme et par produit.

## Monter en charge

Environ 10 g/h de plus par palier, et on reste au même palier tant que le ventre est sous 6. Une semaine allégée ne sert pas à monter. Au-delà de 60 g/h, il faut un mélange glucose + fructose. L'app propose le palier suivant : suis-le, ou explique pourquoi tu t'en écartes. Pour changer une cible déjà au plan, passe par `propose_plan_change`.

## Ravitaillement de course

Pour une course précise, suis `sentes-course` : la fiche de course répartit tout ça ravito par ravito. Pars du meilleur débit bien toléré et des produits déjà testés. Donne les quantités par heure et par ravitaillement, avec du salé et du solide si l'épreuve est longue. Rien de nouveau le jour J.

Diabète, trouble digestif, grossesse ou traitement : renvoie vers un professionnel de santé.
