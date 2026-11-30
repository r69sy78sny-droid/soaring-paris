# Soaring autour de Paris

Sites de vol de pente (dynamique) à moins de 1h40 de route de Paris, avec une prévision sur 7 jours pour
savoir où l'on peut rester en l'air. En ligne : https://r69sy78sny-droid.github.io/soaring-paris/

- `data/sites.json` : 14 sites tirés du wiki Barbules (orientation, dénivelé, consignes, temps de trajet OSRM depuis Notre-Dame).
- `src/soaring.js` : module sans dépendance (navigateur + Node) qui classe chaque heure `go` / `maybe` / `no`.
- `scripts/refresh.mjs` : télécharge la prévision Open-Meteo (`data/forecast.json`) et affiche les meilleurs créneaux.
- `scripts/build_page.py` : assemble `site/index.html` (modèle + sites + prévision + module).
- `.github/workflows/pages.yml` : fait tout cela quatre fois par jour (04:20, 10:20, 16:20, 21:20 UTC) et publie.

```bash
npm test                      # tests du module
node scripts/refresh.mjs      # rapport en console ; options --min 12 --max 30 --level 80
python3 scripts/build_page.py # reconstruit site/index.html
```

Seuils par défaut : aile EN-A, ~80 kg (vent 14–28 km/h, direction à ±40° de la pente, rafales ≤ 36 km/h).
La prévision a une maille de plusieurs kilomètres : elle ignore la forme exacte du coteau. Ne remplace pas
une météo parapente ni l'observation sur place.
