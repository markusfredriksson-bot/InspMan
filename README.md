# InspMan – broinspektion

Webbapp för broinspektion i fält, för mobilens webbläsare (iPhone och Android).

## Funktioner
- **Karta med GPS-position** (OpenStreetMap), med noggrannhetscirkel och följ-läge.
- **PDF-ritning på kartan** (valfritt, knappen ▦): kalibrera med två punkter (ritning → karta), eller justera vridning, skala och genomskinlighet med reglage.
- **Foton med position** (knappen 📷): sparas med GPS-position, eller välj plats genom att trycka på kartan. Varje observation har en anteckning och kan ha flera foton.

All data (ritning, foton, anteckningar) sparas lokalt i telefonen (IndexedDB).

## Installera på mobilen
Appen är en PWA och kan läggas på hemskärmen som en vanlig app:
- **iPhone (Safari):** Dela-knappen → *Lägg till på hemskärmen*.
- **Android (Chrome):** menyn ⋮ → *Installera app* / *Lägg till på startskärmen*.

Fungerar utan täckning: appen och biblioteken cachas vid första besöket, och kartrutor du tittat på sparas (upp till ca 3000 rutor).
Tips: zooma runt bron med täckning innan du åker ut, så finns kartan offline.

## Publicera
Statiska filer utan byggsteg. GPS och kamera kräver **https**. Enklast: Netlify (gratiskonto) – dra mappen till
https://app.netlify.com/drop, eller koppla repot. GitHub Pages fungerar också. Lokalt: `python3 -m http.server`.

Vid ändring av appfiler: höj `VERSION` i `sw.js`.

## Filer
| Fil | Innehåll |
|---|---|
| `index.html`, `style.css` | Gränssnitt |
| `app.js` | Karta och GPS |
| `drawing.js` | PDF-ritning, kalibrering och justering |
| `photos.js` | Foton, anteckningar och observationer |
| `db.js` | Lokal lagring (IndexedDB) |
| `sw.js`, `manifest.json`, `icons/` | Installation och offline-stöd |
| `lib/` | Leaflet 1.9.4 och pdf.js 4.10.38 |
