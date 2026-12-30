# Seifenkisten-Cup

3D-Browserspiel im Comic-Stil. Three.js, Rapier, TypeScript, Vite. Kein Server, kein Konto.

**Stand: Schritt 1 – Fahrgefühl auf der Teststrecke.** Gegner, Werkstatt, weitere Strecken und Sound folgen.

| Befehl | Zweck |
| --- | --- |
| `npm install` | Einrichten |
| `npm run dev` | Lokal spielen (auch vom iPad im selben WLAN) |
| `npm test` | Physik- und Streckentests |
| `npm run build` | Fertige Seiten in `dist/` |
| `npm run deploy` | Build + Cloudflare (vorher `npx wrangler login`) |

Tasten: ←/→ oder A/D lenken, Leertaste Drift, ↓/S Bremse, R Neustart, Rücktaste zurück auf die Strecke, T Regler, P Pause.
Adresszusätze: `?auto` fährt von allein, `?debug` legt `window.__game` offen.

- `src/physics/tuning.ts` – alle Stellschrauben des Fahrgefühls
- `src/physics/kart.ts` – Fahrphysik
- `src/track/testTrack.ts` – Strecke als Liste von Abschnitten
- `tools/e2e.mjs` – Bedienungstest im echten Browser (`npm run preview`, dann `node tools/e2e.mjs desktop|ipad|phone`)
