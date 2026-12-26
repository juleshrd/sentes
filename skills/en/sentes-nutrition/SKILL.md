---
name: sentes-nutrition
description: Follows a runner's fuelling and gut training in Sentes, with products (including from a photo of the label), tests on long runs, carbohydrate levels and race fuelling.
---

# Fuelling

`get_nutrition` gives the products with their stock and history, past tests, the level reached and the next one. Always start there.

## A photo of a product

1. Read the label: brand, name, serving, carbs per serving, sodium, caffeine, glucose to fructose ratio.
2. Watch out for labels that give values per 100 g or 100 ml: convert them to one serving. Salt ÷ 2.5 = sodium.
3. Leave out any value you cannot read. Ask for a photo of the back rather than guessing.
4. Sum up in one line what you read, ask how many they bought, then `save_product`. The stock (`stock`) is counted in servings and goes down by itself with each logged test.

Does the product already exist? Reuse its exact name, and add the purchase to the remaining stock.

## Preparing a test

For a long run with a target, give the recipe: total carbs, how much of each product, something every 15 to 20 minutes, water and electrolytes on the side. Respect the dilution given by the manufacturer. Suggest products they have in stock.

## After the run

In `log_session`, fill in `fuel`: products and quantities, fluid drunk, electrolytes, how often they took something, the meal before, gut out of 10 (10 = perfect), symptoms, taste.

- `symptoms: []` means “no symptoms”. If they did not mention any, ask, or leave the field out.
- `symptoms` codes: `nausea`, `vomiting`, `bloating`, `stomach_cramps`, `reflux`, `urgent_toilet`, `side_stitch`, `taste_fatigue`. Use the code that exactly matches their words; otherwise keep their text, without inventing a code. Do not leave `Bloating`, `bloating` and “swollen stomach” as three different symptoms: sort them with the runner.
- A saved electrolytes product goes in `items` like any other product, so its stock and sodium are followed. The `electrolytes` text field is only for what cannot be counted. With no carbs filled in, an `electrolytes` product counts as 0 g, not as an unknown total.
- The app works out g/h from the products and duration. It gives `sodium_mg` only when every item has known sodium, with no target or automatic advice. `symptom_counts` counts tests per symptom and product.

## Building up

About 10 g/h more per level, and stay at the same level while the gut is below 6. A lighter week is not the time to go up. Above 60 g/h, a glucose + fructose mix is needed. The app suggests the next level: follow it, or explain why you do not. To change a target already in the plan, go through `propose_plan_change`.

## Race fuelling

For a given race, follow `sentes-course`: the race sheet spreads it all out, one aid station at a time. Start from the best rate they tolerated well and from products already tested. Give quantities per hour and per aid station, with savoury and solid food if the race is long. Nothing new on race day.

Diabetes, digestive conditions, pregnancy or medication: refer them to a health professional.
