# ⚡️ Spark Studio

Make short, simple animations for the web, the way Flash did. Tricks from limited anime animation suggest movement with still images, so little drawing is needed. Export to MP4, WebM or GIF.

## 🚀 Getting Started

### 1. Run it

Spark is one app with two ways to start it. The editor is the same; the desktop app reads and writes your files directly and opens the last project folder again.

**Desktop (Electron, needs [Node.js](https://nodejs.org))**

```bash
npm install
npm start           # run it
npm run package     # or make a double-clickable app in dist/
```

**Browser**

ES modules need a web server (opening `index.html` via `file://` does not work):

```bash
cd spark-studio
python3 -m http.server 8000
# open http://localhost:8000 in Chrome, Edge, Firefox or Safari
```

No build step and no internet connection needed: all libraries are in `vendor/`. Only Add Google Font goes online.

### 2. Animate an SVG

1. **File > Import SVG** opens an `.svg` as a new animation; **Import to Stage** adds an SVG or photo to the open one. Every top-level element (or Inkscape layer) becomes a timeline layer.
2. Everything on one layer? Select it and use **Layer > Distribute to Layers**.
3. Click a frame in the timeline (e.g. frame 24) and drag the object on the stage. A keyframe is created and the span before it becomes a motion tween.
4. Fine-tune X/Y/scale/rotation/alpha and easing in the **Properties** panel.
5. **Enter** plays, **,** and **.** step frames.
6. **File > Save** writes a `.json` project; **File > Export Movie** renders MP4, WebM or an animated GIF (looping, at most 800 px wide).

The app starts with a demo project (a box tweening from x=0 to x=400). Old v1 project files (`frames[]` with SVG snapshots) are converted on open.

### Anime effects

Select a layer, put the playhead where the effect should start and choose one from the **Effects** menu. The result is ordinary keyframes: drag them in the timeline to change the timing, or edit blur, contrast and mask in **Properties**.

| Effect | What it does |
| --- | --- |
| Micro Zoom | 100 to 103% in 3 seconds |
| Parallax | All visible layers zoom at different speeds, front fastest |
| Snap to Pose | Holds the first pose, then reaches the next one in 5 frames |
| Slide In | Shoots in from a side in 6 frames, with motion blur |
| Mask Reveal | Wipes the layer in over 8 frames |
| Blur Burst | Short motion blur, for example across a cut |
| Impact Frame | One white or black frame |
| Speed Lines | Lines above the selected layer for 12 frames |
| Contrast Pulse | A short hit of contrast |
| Focus Shift | From out of focus to sharp in 1 second |

Slide In, Mask Reveal and Focus Shift are entrances: they also set the layer before the playhead, back to its last blank keyframe.

Short examples are in `examples/anime`.

### Look

The application look is one stylesheet on top of Bootstrap: `css/app-theme.css`. Switch it with **View > App Look On/Off**, or remove its `<link>` from `index.html`.

### Project folder

**File > Open Folder** opens every `.json`, `.spark` and `.svg` in a folder as a tab. Open it again to pick up files that changed on disk; tabs with unsaved changes are left alone. **Save** writes back to the file (Chrome and Edge; other browsers download it). SVG and old v1 files are saved as a new `.json`, the original stays as it is.

### Shortcuts

| Key                   | Action                                     |
| --------------------- | ------------------------------------------ |
| V / R / O / N / T / Z | Select, rectangle, oval, line, text, zoom  |
| F5 / Shift+F5         | Insert / remove frame (all layers when none is selected) |
| F6 / F7 / Shift+F6    | Keyframe / blank keyframe / clear keyframe |
| Enter                 | Play / stop                                |
| , / . / Home / End    | Previous / next / first / last frame       |
| Arrows (+Shift)       | Nudge selected layer 1 (10) px             |
| Backspace             | Delete layer                               |
| ⌘Z / ⇧⌘Z              | Undo / redo                                |
| ⌘S / ⇧⌘S              | Save / save as                             |
| ⌘O / ⌘I               | Open / import SVG                          |
| ⌘E / ⇧⌘E              | Export movie / export PNG frame            |

## 🧪 Tests

```bash
npm test
```

## 🐛 Known limits

- Colour and path shape do not animate; position, scale, rotation, alpha, blur, contrast and mask do.
- External fonts and images in an SVG (`https://...`) do not show up in exports. Use **Add Google Font** and **Import to Stage**, which embed them.
- A GIF has 256 colours per frame, so photos lose quality.

Architecture is described in [CLAUDE.md](CLAUDE.md), next steps in [TODO.md](TODO.md).
