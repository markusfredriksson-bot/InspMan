# InspMan – broinspektion

Webbapp för broinspektion i fält, för mobilens webbläsare (iPhone och Android).

## Funktioner
- **Karta med GPS-position** (OpenStreetMap), med noggrannhetscirkel och följ-läge.
- **PDF-ritning på kartan** (valfritt, knappen ▦): kalibrera med två punkter (ritning → karta), eller justera vridning, skala och genomskinlighet med reglage.
- **Foton med position** (knappen 📷): sparas med GPS-position, eller välj plats genom att trycka på kartan. Varje observation har en anteckning och kan ha flera foton.

All data (ritning, foton, anteckningar) sparas lokalt i telefonens webbläsare (IndexedDB).

## Köra
Appen är statiska filer utan byggsteg. GPS och kamera kräver **https**, så den måste ligga på en https-adress, t.ex. GitHub Pages
(Settings → Pages → Deploy from branch → `main` / root). Lokalt fungerar `python3 -m http.server` på `localhost`.

## Filer
| Fil | Innehåll |
|---|---|
| `index.html`, `style.css` | Gränssnitt |
| `app.js` | Karta och GPS |
| `drawing.js` | PDF-ritning, kalibrering och justering |
| `photos.js` | Foton, anteckningar och observationer |
| `db.js` | Lokal lagring (IndexedDB) |
