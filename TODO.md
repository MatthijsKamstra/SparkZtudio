# TODO

De enige lijst met open werk. Afgeronde punten uit de oude TODO, FINDINGS en SPRINT staan in [FINDINGS.md](FINDINGS.md).

## Eerst

- [ ] Animated GIF of APNG exporteren, voor plekken waar video niet kan
- [ ] Geluid: audiobestand op de tijdlijn en in de video-export
- [ ] MCP-server die dezelfde effecten aanroept (`applyEffect` in `js/model/effects.js` is daarvoor klaar)

## Flash-functies

- [ ] Import to Stage: SVG toevoegen aan een open animatie
- [ ] Frames invoegen en verwijderen (F5)
- [ ] Kleur-tween (fill en stroke)
- [ ] Shape tween
- [ ] Onion skin
- [ ] Library en symbols
- [ ] Save As

## Gemak

- [ ] Afmetingen van panelen onthouden
- [ ] Mask Reveal op een exact horizontale of verticale lijn (heeft geen vlak, dus de lijn verschijnt pas aan het eind)
- [ ] Tijdlijn alleen zichtbare frames laten tekenen, als animaties langer worden

## Opruimen

- [ ] Ongebruikte v1-code verwijderen: `inter.js`, `inter.min.js`, `inter-dummy-data.js`, `defaults.js`, `timeline-menu.js`, `utils/color-converter.js` en `node/minify.js`
- [ ] `node/export.js` laten schrijven in formaat v2, of verwijderen
- [ ] `.github/copilot-instructions.md` bijwerken; beschrijft nog v1
- [ ] Desktop-wrapper (Electron of Tauri), met Bootstrap en Mediabunny lokaal
