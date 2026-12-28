# Bevindingen

**Bijgewerkt**: 28 december 2026. De oorspronkelijke analyse van maart 2026 ging over v1 en staat in de git-geschiedenis.

## Doel

Een lichte Flash-variant in de browser voor korte, simpele animaties voor het web. Anime is de inspiratie: weinig tekenwerk, wel de suggestie van beweging, door timing, richting en contrast.

## Beslissingen

| Onderwerp | Beslissing |
| --- | --- |
| Type project | Persoonlijk leerproject, één gebruiker, geen cloud |
| Bestanden | Eén bestand per animatie, een map is een project |
| Bediening | Zo dicht mogelijk bij Flash, zo simpel mogelijk |
| Effecten | Schrijven gewone keyframes, dus altijd aan te passen |
| Bronmateriaal | Stilstaande beelden en vectorvormen, geen video |
| Techniek | Vanilla JS, geen buildstap, TypeScript later als het nodig is |
| Browser | Chrome eerst, later een desktop-app |
| Uitbreiding | Later een MCP op dezelfde effecten |

## Problemen uit de analyse van maart

| Bevinding | Stand |
| --- | --- |
| Keyframes en interpolatie onvolledig | ✅ Opgelost in formaat v2 |
| Properties-paneel was een lege huls | ✅ Gekoppeld aan laag en document |
| Geen laagbeheer | ✅ Toevoegen, verwijderen, volgorde, hernoemen, verbergen, vergrendelen |
| Tijdlijn en canvas liepen niet gelijk | ✅ Beide volgen `Model.notify` |
| Geen undo/redo | ✅ 100 stappen, afbeeldingen worden niet gekopieerd |
| Geen easing | ✅ Ease in/uit per keyframe |
| Codec verschilt per browser, metadata ontbrak | ✅ Vervangen door WebCodecs en Mediabunny; de duur staat in het bestand |
| Geen tests | ✅ Tests voor de effecten; de UI heeft geen geautomatiseerde tests |
| Kleur- en vormanimatie | Open, zie [TODO.md](TODO.md) |
| Traag bij veel frames | Open; niet nodig voor korte animaties |

## Antwoorden op open vragen

- **Browsers**: alleen moderne. Opslaan in een map kan alleen in Chrome en Edge; elders wordt een bestand gedownload.
- **Exportformaten**: MP4 en WebM. GIF of APNG staat op de TODO.
- **Vormen**: rechthoek, ovaal, lijn, tekst, en alles uit een geïmporteerde SVG of afbeelding.
- **Samenwerken**: nee.
