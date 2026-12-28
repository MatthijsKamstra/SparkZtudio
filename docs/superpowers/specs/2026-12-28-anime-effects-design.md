# Ontwerp: anime-effecten voor statische beelden

## Doel

Anime-achtige animatie maken in Spark met alleen stilstaande beelden: energie door timing, richting en contrast. Bedoeld voor korte animaties op het web: interessant om naar te kijken, simpel om te maken. Zo dicht mogelijk bij Flash.

## Benaderingen

1. **Zelf, per laag (gekozen)**: laag kiezen, afspeelkop zetten, effect aanklikken. Direct resultaat en volledige controle.
2. **Vanuit een shotlijst**: een tekstbestand beschrijft de shots en Spark bouwt de tijdlijn. Sneller voor hele trailers, maar heeft dezelfde effecten nodig. Kan later op 1 voortbouwen.

## Gedrag

- Menu **Effects**. Een effect start bij de afspeelkop en werkt op de geselecteerde laag. Het resultaat bestaat uit gewone keyframes en is één undo-stap.
- Beweging: Micro Zoom (100→103%, 3 s, blijft daarna staan), Snap (houdt pose A vast en gaat in 5 frames naar pose B), Slide In (links, rechts, boven, onder; 6 frames).
- Overgang: Mask Reveal (8 frames), Impact Frame (wit of zwart, 1 frame, eigen laag), Blur Burst (6 frames, horizontaal).
- Sfeer: Speed Lines (eigen laag, 12 frames, wisselt elke 2 frames), Contrast Pulse (6 frames), Focus Shift (1 s, van onscherp naar scherp).
- Parallax: alle zichtbare, niet vergrendelde lagen, rond het midden van de stage. Achter 101%, midden 102%, voor 104%, 3 s.
- Effecten stoppen uiterlijk op het laatste frame van het project.
- Bestaande keyframes blijven staan; het effect wordt erbovenop gerekend.
- Een geplaatste afbeelding begint bij de afspeelkop. "Start Layer Here" doet dat voor een bestaande laag.
- Een keyframe is in de tijdlijn te verslepen, zodat de duur van een effect aanpasbaar is.

- Elke animatie is een eigen bestand. Een map openen laadt alle animaties als tabs; opslaan schrijft terug in de map.
- Slide In, Mask Reveal en Focus Shift gelden ook vóór de afspeelkop, terug tot de laatste lege keyframe. Zo is een object weg totdat het binnenkomt.

## Techniek

- Nieuwe numerieke keyframe-eigenschappen: `blurX`, `blurY`, `contrast`, `reveal`, `revealAngle`. Stage en export gebruiken dezelfde functie voor de filter- en clip-markup.
- `js/model/effects.js`: pure functies, getest met `node --test`.
- Projecten in IndexedDB in plaats van localStorage; bestaande opslag wordt overgenomen. Undo deelt strings in plaats van JSON-kopieën te maken.

## Buiten scope

Geluid, shotlijst/XML, MCP, virtuele tijdlijn (niet nodig bij korte animaties), camera als aparte laag, kleur-tween, shape tween.
