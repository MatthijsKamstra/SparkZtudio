# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Spark Studio** is een lichte Flash-variant in de browser: SVG-lagen op een stage, keyframes met motion tweens, opslaan als JSON, export naar MP4/WebM. Doel: korte, simpele animaties voor het web, zo dicht mogelijk bij Flash en zo makkelijk mogelijk, met anime-trucs die met stilstaande beelden beweging suggereren. Persoonlijk leerproject: single-user, geen cloud, Chrome-first. Eén app met twee startmanieren: online in de browser en op de desktop met Electron.

Vanilla JS met ES modules, geen framework en geen buildstap. Bootstrap 5, Bootstrap Icons, Mediabunny (video-encoder) en gifenc (GIF) staan in `vendor/`; `bootstrap` is een global.

## Commando's

ES modules werken niet via `file://`, dus start een webserver in de root:

```bash
python3 -m http.server 8000   # open http://localhost:8000
```

Desktop: `npm install` en dan `npm start`; `npm run package` maakt een losse app in `dist/`.

De effecten en de bestandstoegang van Electron hebben tests; de UI niet, controleer die in de browser. Er is geen linter.

```bash
npm test
node --test --test-name-pattern="snap" test/effects.test.mjs   # één test
node examples/anime/generate.mjs                               # examples/anime opnieuw maken
```

De pure functies in `js/model/project.js` die geen DOM nodig hebben (tweening, `renderFrameSvg`, `createProject`) zijn ook los in Node aan te roepen:

```bash
node -e "import('./js/model/project.js').then(m => console.log(m.getLayerState(m.createDemoProject().layers[1], 24)))"
```

Import, sanitizing en `normalizeProject` gebruiken `DOMParser` en werken alleen in de browser.

## Architectuur

`index.html` bevat alle UI-markup en laadt `js/main.js`: `new Model().init()`, dat de UI-classes initialiseert en het autosaved project (of de demo) laadt.

- `js/model/project.js`: pure functies zonder app-state. Projectformaat v2, tweening (`getLayerState`), `renderFrameSvg`, SVG-import, v1-conversie, sanitizing.
- `js/model/effects.js`: het Effects-menu als pure functies (`applyEffect(project, name, options)`). Effecten schrijven alleen gewone keyframes; `modulate` legt ze over bestaande animatie zonder cuts of holds te breken. Ook bedoeld als ingang voor scripts en een latere MCP.
- `js/model/model.js`: state van de actieve animatie (`ProjectVars`, `currentFrame`, `selectedLayerId`), undo/redo, playback en alle mutaties.
- `js/canvas.js`, `js/timeline.js`, `js/properties.js`: de drie views die `Model.notify` bijwerkt.
- `js/export-video.js`: rendert elk frame via `renderFrameSvg` naar een canvas en encodeert met WebCodecs, dus onafhankelijk van afspeelsnelheid. GIF gaat via gifenc; `js/model/gif-frames.js` bepaalt timing en afmeting.
- `js/documents.js`: open animaties (tabs), autosave, projectmap, openen en opslaan.
- `js/platform.js`: het enige bestand dat weet hoe bestanden bereikt worden. Online de File System Access API, met upload en download als terugval; in Electron levert `electron/preload.cjs` dezelfde functies als `window.sparkDesktop`.
- `electron/`: de schil. `main.js` maakt het venster en serveert de app via `app://spark` (alleen `index.html`, `css/`, `js/` en `vendor/`), `files.js` leest en schrijft alleen in mappen en bestanden die de gebruiker koos.
- `js/assets.js`: Google Fonts en rasterafbeeldingen omzetten naar ingebedde data-URL's.

De views, `Model`, `Menu`, `CanvasMenu`, `Tools`, `Shortcuts`, `Documents`, `ProjectStore` en `ExportVideo` zijn singletons: `new Canvas()` geeft altijd dezelfde instantie. `Layout` en `Focus` zijn gewone classes.

### Datastroom

1. De UI roept een Model-methode aan (`setLayerProps`, `insertKeyframe`, `addLayer`, ...).
2. Die methode doet `snapshot()` (undo), muteert `ProjectVars` en roept `changed(type)` aan (autosave + `notify`).
3. `notify(type)` werkt de views bij:
   - `structure`: lagen, content of document gewijzigd, alles opnieuw opbouwen
   - `animation`: keyframes of laagvlaggen gewijzigd, stage renderen en timeline/properties opbouwen
   - `frame`: alleen de playhead is verplaatst
   - `selection`: andere laag geselecteerd

Muteer `ProjectVars` niet buiten Model. Enige uitzondering: `Canvas.build` vult ontbrekende pivots (`cx`/`cy`) in, omdat daar `getBBox()` voor nodig is. Lees `ProjectVars` altijd vers; laden en undo wijzen een nieuw object toe.

### Open documenten

`Documents.list` bevat alle open animaties, elk met eigen undo-stack, frame en selectie. De actieve animatie leeft in `ProjectVars` en de velden van Model; `stash` kopieert die terug, `activate` wisselt (via `Model.getState`/`setState`). Lees `doc.project` van het actieve document dus pas na `stash()`.

Tijdens slepen past Canvas alleen de DOM aan. Pas bij pointer-up volgt een Model-aanroep, zodat een sleepactie één undo-stap is.

### Twee renderpaden

De stage (`Canvas.build`/`render`, live DOM) en de export (`renderFrameSvg`, SVG-string voor video en PNG) renderen apart, met gedeelde `getLayerState`, `layerTransform` en `layerEffects` (blur, contrast, mask). Een visuele wijziging moet in beide paden, anders wijkt de export af van de stage.

### Projectformaat v2

```javascript
{
  format: 2, exportName, projectName, description, creationDate, width, height,
  viewBox: [0, 0, 600, 400], background: '#ffffff',
  frameRate: 24, frameLength: 48,
  defs: '<defs>...</defs>',            // gedeelde gradients/styles uit geïmporteerde SVG
  fonts: [{ source, families, css }],  // Google Fonts als ingebedde @font-face data
  layers: [                            // index 0 = bovenste laag (voorgrond)
    { id, name, visible, locked,
      content: '<rect .../>',          // SVG-markup, statisch
      cx, cy,                          // pivot, null = midden van content
      keyframes: [{ frame, x, y, sx, sy, rot, alpha,
                    blurX, blurY, contrast, reveal, revealAngle, // filters en mask
                    tween, ease, blank }] }
  ]
}
```

- Frames tellen vanaf 1. Een laag is zichtbaar vanaf zijn eerste keyframe.
- `x`/`y` zijn een verschuiving ten opzichte van de positie in `content`, geen absolute positie.
- `tween: true` interpoleert naar de volgende keyframe; `ease` loopt van -100 (ease in) tot 100 (ease out).
- `blank: true` is een lege keyframe (F7).
- `normalizeProject` bouwt lagen en keyframes veld voor veld op. Een nieuw veld dat daar (of in `createProject`) ontbreekt, verdwijnt bij het openen van een bestand.
- v1-bestanden (`frames[]` met een complete SVG per keyframe) worden bij openen omgezet, zonder kleurwijzigingen.

## Uitbreiden

- **Vorm-tool**: `Tools.BUTTONS` plus knop in `index.html`, markup in `Canvas.shapeMarkup`, sneltoets in `shortcuts.js`.
- **Animeerbare eigenschap**: key in `DEFAULT_STATE`, beide renderpaden, en een veld in `properties.js`. `pickState` en `getLayerState` ondersteunen alleen getallen; een kleur-tween vraagt daar dus aanpassing.
- **Laag- of keyframe-actie**: Model-methode met `snapshot()` vooraf en `changed(type)` achteraf.
- **Bestandsfunctie**: in beide versies toevoegen, `js/platform.js` en `electron/` (`preload.cjs`, `main.js`), met dezelfde naam en argumenten. Verder mag geen code weten of de app online of op de desktop draait.
- **UI**: eerst HTML, dan CSS, dan JS. Het app-uiterlijk staat volledig in `css/app-theme.css` en moet uit te schakelen blijven: functionele stijlen horen in de andere CSS-bestanden.

## Aandachtspunten

- SVG uit bestanden gaat bij laden door `sanitizeSvgMarkup`/`sanitizeElement`. Houd dat zo voor nieuwe importroutes, want `content` wordt via `innerHTML` in de pagina gezet. Escape losse waarden met `escapeXml`.
- Externe bronnen in SVG (`<image href="https://...">`, externe fonts) renderen niet in de export. Bed ze in via Import to Stage en Add Google Font.
- `importSvgLayers` hernoemt id's van geïmporteerde SVG's, zodat gradients van verschillende bestanden niet botsen. CSS-classes in `<style>` kunnen nog wel botsen.
- Mask Reveal gebruikt de bounding box; een exact horizontale of verticale lijn verschijnt daardoor pas aan het eind.
- De Content-Security-Policy in `index.html` staat alleen eigen scripts toe: geen inline `<script>`, geen CDN. Gebruik `ask()` uit `js/ask.js` in plaats van `prompt()`, dat bestaat niet in Electron.
- H.264 vereist even afmetingen; de export rondt naar boven af.
- Autosave en Open Recent staan in IndexedDB (`ProjectStore`), omdat localStorage te klein is voor foto's. `ProjectStore.get` valt terug op oude localStorage-gegevens.
- Undo deelt strings via `cloneData`. Gebruik geen `JSON.stringify` of `structuredClone` voor snapshots; die kopiëren ingebedde foto's.
- De timeline bouwt een tabel van lagen × frames zonder virtualisatie en kan traag worden boven 100 frames.

Open werk staat in `TODO.md`.

## Conventies

- Commits: `type(scope): onderwerp`, met types `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`. Scope is optioneel, bijvoorbeeld `model`, `canvas`, `timeline`, `export`, `properties`, `menu`, `shortcuts`, `layout`.
- Het versienummer staat in `js/globals.js`.
