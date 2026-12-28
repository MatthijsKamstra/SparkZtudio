# Sprints

## Sprint 1: Animation POC ✅ afgerond

**Doel**: een rechthoek beweegt van x=0 naar x=400 en is te exporteren als MP4.

| Taak | Uitkomst |
| --- | --- |
| Interpolatie | ✅ `getLayerState` in `js/model/project.js` vervangt de oude `Inter`-class |
| Voorbeeldproject | ✅ De demo bij het starten is precies deze animatie; `simple-move.json` is niet meer nodig |
| Animatie op de stage | ✅ Elk frame klopt; de afspeelsnelheid is niet gemeten (zie sprint 2) |
| Video-export | ✅ MP4 (H.264) en WebM, frame-exact |

## Sprint 2: Anime-effecten voor korte webanimaties ✅ afgerond (28 december 2026)

**Doel**: met stilstaande beelden en een paar klikken een korte animatie maken die beweging suggereert. Ontwerp: [2026-12-28-anime-effects-design.md](docs/superpowers/specs/2026-12-28-anime-effects-design.md).

| Taak | Uitkomst |
| --- | --- |
| Effects-menu | ✅ Micro Zoom, Parallax, Snap, Slide In, Mask Reveal, Blur Burst, Impact Frame, Speed Lines, Contrast Pulse, Focus Shift |
| Losse bestanden | ✅ Elke animatie is een eigen bestand met een eigen tab |
| Projectmap | ✅ Open Folder laadt alle animaties; Save schrijft terug in de map |
| Keyframes verslepen | ✅ Om de duur van een effect aan te passen |
| Foto's | ✅ Autosave in IndexedDB, getest met een afbeelding van 12 MB |
| Voorbeelden | ✅ Vijf korte animaties in `examples/anime` |

### Getest

- 16 tests met `node --test test/*.test.mjs`
- Stage en export zijn pixelgelijk op alle frames van de vijf voorbeelden
- MP4-export van `02-impact`: 960×540, 2,5 seconden
- In de browser: effect via het menu, keyframe slepen, undo/redo, tabs na herladen, map openen en opslaan

### Niet getest

- Vloeiend afspelen in de editor op volle snelheid: het testvenster was verborgen en tekent dan maar een paar beelden per seconde, ook bij een lege pagina. De export heeft hier geen last van.
- Firefox en Safari
- Afspelen van de export in VLC
- Het mapvenster van het besturingssysteem zelf; het lezen en schrijven is getest met een testmap in de browser

## Sprint 3: GIF-export ✅ afgerond (28 december 2026)

Export Movie heeft ook **Animated GIF**: eindeloze lus, maximaal 800 px breed, en stilstaande stukken kosten geen extra frames.

- Tests voor timing en afmeting in `test/gif-frames.test.mjs`
- In de browser gemaakt en gedecodeerd: `02-impact` 2,5 s en 0,42 MB, `04-title` 3 s en 0,17 MB
- Niet getest met foto's; die geven grotere bestanden en zichtbaar minder kleuren (256 per frame)

## Volgende sprint

Kies uit "Eerst" in [TODO.md](TODO.md).
