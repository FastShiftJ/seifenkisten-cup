# Seifenkisten-Cup

3D-Browserspiel im Comic-Stil. Three.js, Rapier, TypeScript, Vite. Kein Server, kein Konto.

Drei Strecken, fünf Gegner, Cup-Wertung, Werkstatt mit Preisgeld, Zeitfahren mit Geist. Modelle, Musik und Geräusche entstehen komplett im Code. Der Spielstand liegt in `localStorage`, also je Browser getrennt.

| Befehl | Zweck |
| --- | --- |
| `npm install` | Einrichten |
| `npm run dev` | Lokal spielen (auch vom iPad im selben WLAN) |
| `npm test` | Physik, Strecken, Teile, Spielstand und neun komplette KI-Rennen |
| `npm run build` | Fertige Seiten in `dist/` |
| `npm run deploy` | Build + Cloudflare (vorher `npx wrangler login`) |

Tasten: ←/→ oder A/D lenken, Leertaste Drift, ↓/S Bremse, ↑/W/E Extra (Segel, Feuerlöscher), R Neustart, Rücktaste zurück auf die Strecke, T Regler, P Pause.
Adresszusätze: `?auto` fährt von allein (`&test` auf der Teststrecke, `&track=canyon` oder `snow`), `?debug` legt `window.__game` offen.

- `src/physics/tuning.ts` – alle Stellschrauben des Fahrgefühls
- `src/physics/kart.ts` – Fahrphysik
- `src/game/parts.ts` – alle Teile mit Preis, Gewicht, Tempo, Grip
- `src/game/save.ts` – Spielstand, Preisgeld, Cup-Punkte
- `src/audio/` – Musik und Geräusche per Web Audio
- `src/track/henTrack.ts`, `canyonTrack.ts`, `snowTrack.ts`, `testTrack.ts` – Strecken als Liste von Abschnitten, Abkürzungen, Hühnern, Hindernissen
- `src/race/personas.ts` – die fünf Gegner: Fahrweise, Aussehen, Sprüche
- `src/race/race.ts` – Rennlogik ohne Grafik (läuft so auch in den Tests)
- `src/render/themes.ts` – Farben und Kulisse je Strecke
- `src/session.ts` – verbindet Rennen, Grafik und Effekte
- `tools/check.sh "desktop rennen" "ipad cup" …` – Bedienungstest im echten Browser (nach `npm run build`; Geräte: desktop, ipad, phone; Teile: rennen, cup, fahren, geist, ton)
