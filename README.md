# Seifenkisten-Cup

3D-Browserspiel im Comic-Stil. Three.js, Rapier, TypeScript, Vite. Kein Server, kein Konto.

**Stand: Schritt 2 – erste komplette Strecke „Hühnerhof-Hang“ mit fünf Gegnern.** Werkstatt, Preisgeld, weitere Strecken, Cup, Geist und Sound folgen in Schritt 3.

| Befehl | Zweck |
| --- | --- |
| `npm install` | Einrichten |
| `npm run dev` | Lokal spielen (auch vom iPad im selben WLAN) |
| `npm test` | Physik, Strecken und sechs komplette KI-Rennen |
| `npm run build` | Fertige Seiten in `dist/` |
| `npm run deploy` | Build + Cloudflare (vorher `npx wrangler login`) |

Tasten: ←/→ oder A/D lenken, Leertaste Drift, ↓/S Bremse, R Neustart, Rücktaste zurück auf die Strecke, T Regler, P Pause.
Adresszusätze: `?auto` fährt von allein (`&test` auf der Teststrecke), `?debug` legt `window.__game` offen.

- `src/physics/tuning.ts` – alle Stellschrauben des Fahrgefühls
- `src/physics/kart.ts` – Fahrphysik
- `src/track/henTrack.ts`, `testTrack.ts` – Strecken als Liste von Abschnitten, Abkürzungen, Hühnern, Hindernissen
- `src/race/personas.ts` – die fünf Gegner: Fahrweise, Aussehen, Sprüche
- `src/race/race.ts` – Rennlogik ohne Grafik (läuft so auch in den Tests)
- `src/session.ts` – verbindet Rennen, Grafik und Effekte
- `tools/e2e.mjs` – Bedienungstest im echten Browser (`npm run preview`, dann `node tools/e2e.mjs desktop|ipad|phone`)
