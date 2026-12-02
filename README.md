# ScoutingLocaties — OpenStreetMap Scouting Navigator

Een snelle, privacyvriendelijke, volledig statische web-app (desktop én mobiel) waarmee je Nederlandse scoutinggroepen, blokhutten en label-/kampterreinen kunt opzoeken, uitsluitend op basis van openbare **OpenStreetMap (OSM)**-data.

Live: **https://scoutinglocaties.jasperneeleman.nl** (en `https://jaspersss.github.io/scoutinglocaties/`)

## Functies
- **Direct zoeken:** Zoek op groepsnaam, kampterrein of plaatsnaam.
- **Interactieve kaart:** Terreincontour en gebouwmarkering via Leaflet en OpenStreetMap.
- **Google Maps:** Open de GPS-locatie van de geselecteerde scoutinglocatie direct in Google Maps.
- **Geheime TomTom GO-knop:** Open eenmalig de site met `?tomtom=1` achter de URL (of tik 5× snel op het logo linksboven op desktop). De voorkeur wordt lokaal opgeslagen, waarna de knop **Open in TomTom** (`tomtomgo://x-callback-url/navigate?destination=...`) permanent zichtbaar blijft op dat apparaat.
- **A4-PDF:** Genereer lokaal in je browser een A4-PDF met de echte OpenStreetMap-kaart van de locatie.
- **Meertalig:** Automatische taaldetectie op basis van de browsertaal (Nederlands, Duits, Engels).
- **100% Privacyvriendelijk:** Geen backend, geen database, geen trackers, geen analytics, geen cookies.

## Data-pipeline & Updates
`scripts/fetch_osm.py` haalt via de Overpass API alle Nederlandse scoutinglocaties (`club=scout`, scouting-kampeerterreinen en Scouting Nederland-locaties) op en slaat deze compact op in `data/index.json` en `data/locaties/`. Via `.github/workflows/update-osm.yml` wordt de data elke zondag automatisch bijgewerkt.

## Licentie
[MIT License](LICENSE)
