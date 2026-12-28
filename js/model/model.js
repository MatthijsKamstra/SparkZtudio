import { fetchGoogleFont, injectProjectFonts } from '../assets.js';
import { CanvasMenu } from '../canvas-menu.js';
import { Canvas } from '../canvas.js';
import { Documents } from '../documents.js';
import { ExportVideo } from '../export-video.js';
import { Export } from '../export.js';
import { Focus } from '../focus.js';
import { Globals } from '../globals.js';
import { Layout } from '../layout.js';
import { Menu } from '../menu.js';
import { ProjectStore } from '../project-store.js';
import { Properties } from '../properties.js';
import { Shortcuts } from '../shortcuts.js';
import { Timeline } from '../timeline.js';
import { Tools } from '../tools.js';
import { applyEffect, splitKeyframe } from './effects.js';
import {
	applyLayerStyle, cloneData, createDemoProject, createKeyframe, createLayer, createProject, DEFAULT_STATE, escapeXml, getLayerState,
	governingKeyframe, importSvgLayers, importSvgProject, insertFrame, keyframeAt, normalizeProject, pickState, setLayerTextContent,
	newId, removeFrame, sortKeyframes, splitLayerContent,
} from './project.js';

// The open project (format v2, see project.js). Reassigned on load/undo, so always read it fresh.
export let ProjectVars = createProject();

const UNDO_LIMIT = 100;

export class Model {

	IS_DEBUG = false;

	currentFrame = 1;
	selectedLayerId = null;
	documents = []; // open animations: { id, project, undoStack, redoStack, currentFrame, selectedLayerId, handle, source, dirty }.
	// handle: file that Save writes to; source: file it was opened from (SVG and v1 files are not overwritten)
	activeDocumentId = null;
	isPlaying = false;
	isLooping = false;
	undoStack = [];
	redoStack = [];

	constructor() {
		if (Model.instance) return Model.instance;
		Model.instance = this;
	}

	init() {
		if (this.IS_DEBUG) console.info(`Model.init() version ${Globals.version}`);

		new Layout().init();
		new Canvas().init();
		new CanvasMenu().init();
		new Menu().init();
		new Documents().init();
		new Timeline().init();
		new Properties().init();
		new Tools().init();
		new Shortcuts().init();
		new ExportVideo().init();
		new Focus();

		this.isLooping = localStorage.getItem('sparkLoop') === 'true';

		return this.restoreAutosave();
	}

	async restoreAutosave() {
		const store = new ProjectStore();
		const workspace = await store.get('workspace');
		// Before tabs existed there was one autosaved project.
		const saved = workspace
			? await Promise.all(workspace.ids.map((id) => store.get(`document:${id}`)))
			: [{ project: await store.get('currentProject'), dirty: true }];
		new Documents().folder = workspace?.folder || null;
		for (const [index, doc] of saved.entries()) {
			if (!doc?.project) continue;
			try {
				this.addDocument(normalizeProject(doc.project), { ...doc, id: workspace?.ids[index] });
			} catch (e) {
				console.warn('Model.restoreAutosave(): could not restore an autosaved project', e);
			}
		}
		if (this.documents.length === 0) this.addDocument(createDemoProject(), { untouched: true });
		const active = this.documents.find((d) => d.id === workspace?.active) || this.documents[0];
		this.activateDocument(active.id);
	}

	// ____________________________________ project lifecycle ____________________________________

	/** Open a project in a new tab; an untouched start document makes room for it. */
	load(project, { remember = true, dirty = false } = {}) {
		const start = this.documents.find((d) => d.untouched);
		const doc = this.addDocument(project, { dirty });
		this.activateDocument(doc.id);
		if (start) this.closeDocument(start.id);
		if (remember) this.storeProjectFile();
	}

	addDocument(project, { id = newId('doc'), handle = null, source = null, dirty = false, untouched = false } = {}) {
		const doc = { id, project, handle, source, dirty, untouched, undoStack: [], redoStack: [], currentFrame: 1, selectedLayerId: null };
		this.documents.push(doc);
		return doc;
	}

	activeDocument() {
		return this.documents.find((d) => d.id === this.activeDocumentId) || null;
	}

	documentName(doc) {
		const project = doc.id === this.activeDocumentId ? ProjectVars : doc.project;
		return doc.handle?.name || `${project.exportName || 'project'}.json`;
	}

	/** Copy the live state back into the active document. */
	stashDocument() {
		const doc = this.activeDocument();
		if (!doc) return;
		const { undoStack, redoStack, currentFrame, selectedLayerId } = this;
		Object.assign(doc, { project: ProjectVars, undoStack, redoStack, currentFrame, selectedLayerId });
	}

	activateDocument(id) {
		const doc = this.documents.find((d) => d.id === id);
		if (!doc) return;
		this.stop();
		this.stashDocument();
		this.storeDocuments();
		this.activeDocumentId = id;
		ProjectVars = doc.project;
		this.undoStack = doc.undoStack;
		this.redoStack = doc.redoStack;
		this.currentFrame = doc.currentFrame;
		this.selectedLayerId = doc.selectedLayerId;
		injectProjectFonts(ProjectVars.fonts);
		this.storeDocuments();
		this.updateTitle();
		this.notify('structure');
	}

	closeDocument(id) {
		const index = this.documents.findIndex((d) => d.id === id);
		if (index < 0) return;
		if (this.documents.length === 1) this.addDocument(createProject(), { untouched: true });
		const next = this.documents[index + 1] || this.documents[index - 1];
		if (id === this.activeDocumentId) this.activateDocument(next.id);
		this.documents.splice(index, 1);
		new ProjectStore().remove(`document:${id}`);
		this.storeDocuments();
		new Documents().render();
	}

	markSaved(doc) {
		doc.dirty = false;
		this.storeDocuments();
		this.updateTitle();
	}

	openProjectText(text) {
		try {
			this.load(normalizeProject(text));
		} catch (e) {
			alert(`Could not open project: ${e.message}`);
		}
	}

	importSvgText(text, fileName) {
		try {
			this.load(importSvgProject(text, fileName));
		} catch (e) {
			alert(`Could not import SVG: ${e.message}`);
		}
	}

	newProject({ width, height }) {
		this.load(createProject({ width, height }), { remember: false, dirty: true });
	}

	/** Keep the last 5 opened projects for File > Open Recent. */
	async storeProjectFile() {
		const store = new ProjectStore();
		const project = cloneData(ProjectVars);
		const list = await store.get('projectFiles') || [];
		await store.set('projectFiles', [...list, project].slice(-5));
		new Menu().refreshRecentFiles();
	}

	autosave() {
		clearTimeout(this._autosaveTimer);
		this._autosaveTimer = setTimeout(() => this.storeDocuments(), 300);
	}

	/** Autosave the open tabs. Only documents that were not stored in this state yet are written. */
	storeDocuments() {
		clearTimeout(this._autosaveTimer);
		this.stashDocument();
		const store = new ProjectStore();
		for (const doc of this.documents) {
			if (doc.id !== this.activeDocumentId && doc.stored) continue;
			doc.stored = true;
			const { project, handle, source, dirty, untouched } = doc;
			store.set(`document:${doc.id}`, { project, handle, source, dirty, untouched });
		}
		store.set('workspace', { ids: this.documents.map((d) => d.id), active: this.activeDocumentId, folder: new Documents().folder });
	}

	updateTitle() {
		const doc = this.activeDocument();
		const fileLabel = this.documentName(doc);
		new Documents().render();
		const nameEl = document.getElementById('currentFileName');
		if (nameEl) nameEl.textContent = fileLabel;
		document.title = `⚡ ${fileLabel} — Spark Studio`;
		localStorage.setItem('sparkLastFile', JSON.stringify({ name: fileLabel, opened: Date.now() }));
	}

	/**
	 * structure: layers/content/document changed -> rebuild everything
	 * animation: keyframes changed -> re-render stage, rebuild timeline
	 * frame: playhead moved
	 * selection: selected layer changed
	 */
	notify(type) {
		const canvas = new Canvas();
		const timeline = new Timeline();
		const properties = new Properties();
		switch (type) {
			case 'structure': canvas.build(); timeline.build(); properties.build(); break;
			case 'animation': canvas.render(); timeline.build(); properties.build(); break;
			case 'frame': canvas.render(); timeline.updatePlayhead(); properties.refresh(); break;
			case 'selection': canvas.updateSelection(); timeline.updateSelection(); properties.build(); break;
		}
		new CanvasMenu().update();
	}

	// ____________________________________ undo ____________________________________

	/** Call before every mutation of ProjectVars. */
	snapshot() {
		this.undoStack.push(cloneData(ProjectVars));
		if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift();
		this.redoStack = [];
	}

	/** Call after every mutation of ProjectVars. */
	changed(type) {
		const doc = this.activeDocument();
		if (!doc.dirty || doc.untouched) {
			doc.dirty = true;
			doc.untouched = false;
			new Documents().render();
		}
		this.autosave();
		this.notify(type);
	}

	undo() { this.restoreFrom(this.undoStack, this.redoStack); }

	redo() { this.restoreFrom(this.redoStack, this.undoStack); }

	restoreFrom(from, to) {
		if (from.length === 0) return;
		this.stop();
		to.push(ProjectVars);
		ProjectVars = from.pop();
		if (!this.getLayer()) this.selectedLayerId = null;
		this.currentFrame = Math.min(this.currentFrame, ProjectVars.frameLength);
		this.changed('structure');
	}

	// ____________________________________ frame & selection ____________________________________

	getLayer(id = this.selectedLayerId) {
		return ProjectVars.layers.find((l) => l.id === id) || null;
	}

	setFrame(frame) {
		const f = Math.max(1, Math.min(ProjectVars.frameLength, Math.round(frame)));
		if (f === this.currentFrame) return;
		this.currentFrame = f;
		this.notify('frame');
	}

	select(layerId) {
		if (layerId === this.selectedLayerId) return;
		this.selectedLayerId = layerId;
		this.notify('selection');
	}

	nextFrame() { this.stop(); this.setFrame(this.currentFrame + 1); }

	prevFrame() { this.stop(); this.setFrame(this.currentFrame - 1); }

	/** Keyframe frames of the selected layer, or of all layers when nothing is selected. */
	keyframeFrames() {
		const layers = this.getLayer() ? [this.getLayer()] : ProjectVars.layers;
		return [...new Set(layers.flatMap((l) => l.keyframes.map((k) => k.frame)))].sort((a, b) => a - b);
	}

	nextKeyframe() {
		this.stop();
		const next = this.keyframeFrames().find((f) => f > this.currentFrame);
		this.setFrame(next ?? ProjectVars.frameLength);
	}

	previousKeyframe() {
		this.stop();
		const prev = this.keyframeFrames().reverse().find((f) => f < this.currentFrame);
		this.setFrame(prev ?? 1);
	}

	// ____________________________________ playback ____________________________________

	play() {
		if (this.isPlaying) return;
		this.isPlaying = true;
		if (this.currentFrame >= ProjectVars.frameLength) this.setFrame(1);
		const interval = 1000 / ProjectVars.frameRate;
		let last = performance.now();
		const tick = (now) => {
			if (!this.isPlaying) return;
			if (now - last >= interval) {
				last += interval * Math.floor((now - last) / interval);
				let next = this.currentFrame + 1;
				if (next > ProjectVars.frameLength) {
					if (!this.isLooping) { this.stop(); return; }
					next = 1;
				}
				this.setFrame(next);
			}
			this._raf = requestAnimationFrame(tick);
		};
		this._raf = requestAnimationFrame(tick);
		new CanvasMenu().update();
	}

	stop() {
		if (!this.isPlaying) return;
		this.isPlaying = false;
		cancelAnimationFrame(this._raf);
		new CanvasMenu().update();
	}

	togglePlay() {
		if (this.isPlaying) this.stop();
		else this.play();
	}

	loop(isLoop) {
		this.isLooping = isLoop;
		localStorage.setItem('sparkLoop', isLoop);
		new CanvasMenu().update();
	}

	// ____________________________________ layers ____________________________________

	nextLayerName(base = 'Layer') {
		let n = 1;
		while (ProjectVars.layers.some((l) => l.name === `${base} ${n}`)) n++;
		return `${base} ${n}`;
	}

	/** New layer above the selected one (Flash behaviour), with its first keyframe on `frame`. */
	addLayer({ name, content = '', frame = 1 } = {}) {
		this.snapshot();
		const layer = createLayer({ name: name || this.nextLayerName(), content, frame });
		const index = Math.max(0, ProjectVars.layers.findIndex((l) => l.id === this.selectedLayerId));
		ProjectVars.layers.splice(index, 0, layer);
		this.selectedLayerId = layer.id;
		this.changed('structure');
		return layer;
	}

	/** Drawing tools: draw into the selected layer when it is still empty, otherwise make a new layer. */
	addShape(name, markup) {
		const layer = this.getLayer();
		if (layer && !layer.content.trim() && !layer.locked) {
			this.snapshot();
			layer.content = markup;
			layer.cx = layer.cy = null;
			this.changed('structure');
			return;
		}
		this.addLayer({ name: this.nextLayerName(name), content: markup });
	}

	/** Centre an image on the stage; it appears from the playhead on. */
	placeImage({ name, dataUrl, width, height }) {
		const [vx, vy, stageWidth, stageHeight] = ProjectVars.viewBox;
		const scale = Math.min(1, stageWidth * 0.8 / width, stageHeight * 0.8 / height);
		const displayWidth = Math.round(width * scale * 100) / 100;
		const displayHeight = Math.round(height * scale * 100) / 100;
		const x = Math.round((vx + (stageWidth - displayWidth) / 2) * 100) / 100;
		const y = Math.round((vy + (stageHeight - displayHeight) / 2) * 100) / 100;
		const layerName = String(name || 'Image').replace(/\.[^.]+$/, '');
		this.addLayer({
			name: this.nextLayerName(layerName),
			content: `<image href="${escapeXml(dataUrl)}" x="${x}" y="${y}" width="${displayWidth}" height="${displayHeight}"/>`,
			frame: this.currentFrame,
		});
	}

	/** Add the layers of an SVG on top of the open animation, from the playhead on. */
	importSvgToStage(text, fileName) {
		let added;
		try {
			added = importSvgLayers(ProjectVars, text, fileName, this.currentFrame);
			if (added.layers.length === 0) throw new Error('The file has no drawing.');
		} catch (e) {
			alert(`Could not import SVG: ${e.message}`);
			return;
		}
		this.snapshot();
		ProjectVars.defs += added.defs;
		ProjectVars.layers.unshift(...added.layers);
		this.selectedLayerId = added.layers[0].id;
		this.changed('structure');
	}

	deleteLayer(id = this.selectedLayerId) {
		const index = ProjectVars.layers.findIndex((l) => l.id === id);
		if (index < 0 || ProjectVars.layers.length <= 1) return;
		this.snapshot();
		ProjectVars.layers.splice(index, 1);
		const neighbour = ProjectVars.layers[Math.min(index, ProjectVars.layers.length - 1)];
		this.selectedLayerId = neighbour ? neighbour.id : null;
		this.changed('structure');
	}

	/** direction -1 = up (towards the front), +1 = down. */
	moveLayer(direction, id = this.selectedLayerId) {
		const layers = ProjectVars.layers;
		const index = layers.findIndex((l) => l.id === id);
		const target = index + direction;
		if (index < 0 || target < 0 || target >= layers.length) return;
		this.snapshot();
		[layers[index], layers[target]] = [layers[target], layers[index]];
		this.changed('structure');
	}

	duplicateLayer(id = this.selectedLayerId) {
		const layer = this.getLayer(id);
		if (!layer) return;
		this.snapshot();
		const copy = cloneData(layer);
		copy.id = createLayer().id;
		copy.name = `${layer.name} copy`;
		ProjectVars.layers.splice(ProjectVars.layers.indexOf(layer), 0, copy);
		this.selectedLayerId = copy.id;
		this.changed('structure');
	}

	renameLayer(id, name) {
		const layer = this.getLayer(id);
		if (!layer || !name || layer.name === name) return;
		this.snapshot();
		layer.name = name;
		this.changed('animation');
	}

	toggleLayerFlag(id, flag) {
		const layer = this.getLayer(id);
		if (!layer) return;
		layer[flag] = !layer[flag];
		this.changed('animation');
	}

	distributeToLayers(id = this.selectedLayerId) {
		const layer = this.getLayer(id);
		if (!layer) return;
		const parts = splitLayerContent(layer);
		if (parts.length < 2) {
			alert('This layer has only one object; nothing to distribute.');
			return;
		}
		this.snapshot();
		const newLayers = parts.map((p) => {
			const l = createLayer({ name: p.name, content: p.content });
			l.keyframes = JSON.parse(JSON.stringify(layer.keyframes));
			return l;
		}).reverse();
		ProjectVars.layers.splice(ProjectVars.layers.indexOf(layer), 1, ...newLayers);
		this.selectedLayerId = newLayers[0].id;
		this.changed('structure');
	}

	/** Fill/stroke/stroke-width/font-size of the layer artwork (not animated). */
	setLayerStyle(id, props) {
		const layer = this.getLayer(id);
		if (!layer || layer.locked) return;
		const content = applyLayerStyle(layer.content, props);
		if (content === layer.content) return;
		this.snapshot();
		layer.content = content;
		this.changed('structure');
	}

	setLayerText(id, text) {
		const layer = this.getLayer(id);
		if (!layer || layer.locked) return;
		const content = setLayerTextContent(layer.content, text);
		if (content === layer.content) return;
		this.snapshot();
		layer.content = content;
		this.changed('structure');
	}

	// ____________________________________ keyframes ____________________________________

	/** F6 (keyframe) / F7 (blank keyframe) on the selected layer at the current frame. */
	insertKeyframe({ blank = false } = {}) {
		const layer = this.getLayer();
		if (!layer) return;
		const frame = this.currentFrame;
		const existing = keyframeAt(layer, frame);
		if (existing && existing.blank === blank) return;
		this.snapshot();
		if (existing) {
			existing.blank = blank;
		} else {
			const prev = governingKeyframe(layer, frame);
			const state = getLayerState(layer, frame) || (prev ? pickState(prev) : DEFAULT_STATE);
			layer.keyframes.push(createKeyframe(frame, state, { blank, tween: !blank && !!prev?.tween, ease: prev?.ease || 0 }));
			sortKeyframes(layer);
		}
		this.changed('animation');
	}

	/** F5 on the selected layer, or on all layers (the whole animation gets longer) without a selection. */
	insertFrame() {
		const layer = this.getLayer();
		if (layer?.locked) return;
		this.snapshot();
		for (const l of layer ? [layer] : ProjectVars.layers) insertFrame(l, this.currentFrame);
		const moved = layer?.keyframes.some((k) => k.frame > this.currentFrame);
		const last = layer ? layer.keyframes.at(-1).frame : 0;
		// Without later keyframes to move, an extra frame can only mean a longer animation.
		if (!moved || last > ProjectVars.frameLength) ProjectVars.frameLength++;
		this.changed('animation');
	}

	/** Shift+F5: the reverse of F5. A single layer never shortens the animation. */
	removeFrame() {
		const layer = this.getLayer();
		if (layer?.locked || (!layer && ProjectVars.frameLength <= 1)) return;
		this.snapshot();
		const last = ProjectVars.frameLength;
		for (const l of layer ? [layer] : ProjectVars.layers) {
			removeFrame(l, this.currentFrame);
			if (layer) continue;
			const kf = keyframeAt(l, last);
			if (!kf) continue;
			if (l.keyframes.length > 1) l.keyframes.pop();
			else kf.frame = last - 1;
		}
		if (!layer) ProjectVars.frameLength--;
		this.currentFrame = Math.min(this.currentFrame, ProjectVars.frameLength);
		this.changed('animation');
	}

	/** Shift+F6: remove the keyframe at the current frame (a layer always keeps one). */
	clearKeyframe() {
		const layer = this.getLayer();
		const kf = layer && keyframeAt(layer, this.currentFrame);
		if (!kf || layer.keyframes.length <= 1) return;
		this.snapshot();
		layer.keyframes.splice(layer.keyframes.indexOf(kf), 1);
		this.changed('animation');
	}

	/** Drag a keyframe in the timeline; it stays between its neighbours. */
	moveKeyframe(id, from, to) {
		const layer = this.getLayer(id);
		const kf = layer && keyframeAt(layer, from);
		if (!kf || layer.locked) return;
		const index = layer.keyframes.indexOf(kf);
		const min = index > 0 ? layer.keyframes[index - 1].frame + 1 : 1;
		const max = layer.keyframes[index + 1] ? layer.keyframes[index + 1].frame - 1 : ProjectVars.frameLength;
		const frame = Math.max(min, Math.min(max, to));
		if (frame === from) return;
		this.snapshot();
		kf.frame = frame;
		this.currentFrame = frame;
		this.changed('animation');
	}

	/** Let the selected layer appear at the playhead: everything before it is dropped. */
	startLayerHere() {
		const layer = this.getLayer();
		const frame = this.currentFrame;
		if (!layer || layer.locked || !getLayerState(layer, frame) || layer.keyframes[0].frame >= frame) return;
		this.snapshot();
		splitKeyframe(layer, frame);
		layer.keyframes = layer.keyframes.filter((k) => k.frame >= frame);
		this.changed('animation');
	}

	/** Effects menu: see effects.js. Works on a copy, so a refused effect leaves the project untouched. */
	applyEffect(name, options = {}) {
		this.stop();
		const project = cloneData(ProjectVars);
		let layerId;
		try {
			layerId = applyEffect(project, name, { ...options, layerId: this.selectedLayerId, frame: this.currentFrame });
		} catch (e) {
			alert(e.message);
			return;
		}
		this.snapshot();
		ProjectVars = project;
		if (layerId) this.selectedLayerId = layerId;
		this.changed('structure');
	}

	/** Change the tween settings of the keyframe span the playhead is in. */
	setTween({ tween, ease }) {
		const layer = this.getLayer();
		const kf = layer && governingKeyframe(layer, this.currentFrame);
		if (!kf) return;
		this.snapshot();
		if (tween !== undefined) kf.tween = tween;
		if (ease !== undefined) kf.ease = Math.max(-100, Math.min(100, ease));
		this.changed('animation');
	}

	toggleTween() {
		const layer = this.getLayer();
		const kf = layer && governingKeyframe(layer, this.currentFrame);
		if (kf) this.setTween({ tween: !kf.tween });
	}

	/**
	 * Set animatable properties (see DEFAULT_STATE) of a layer at the current frame.
	 * Without a keyframe here one is created and the span before it becomes a motion tween.
	 */
	setLayerProps(id, props) {
		const layer = this.getLayer(id);
		if (!layer) return;
		const frame = this.currentFrame;
		const state = getLayerState(layer, frame);
		if (!state) return;
		this.snapshot();
		let kf = keyframeAt(layer, frame);
		if (!kf) {
			const prev = governingKeyframe(layer, frame);
			kf = createKeyframe(frame, state, { tween: prev.tween, ease: prev.ease });
			prev.tween = true;
			layer.keyframes.push(kf);
			sortKeyframes(layer);
		}
		Object.assign(kf, pickState(props));
		this.changed('animation');
	}

	// ____________________________________ document ____________________________________

	setDocument(props) {
		this.snapshot();
		const p = ProjectVars;
		const [vx, vy, vw, vh] = p.viewBox;
		const followsSize = vx === 0 && vy === 0 && vw === p.width && vh === p.height;
		for (const key of ['projectName', 'exportName', 'background']) {
			if (props[key] !== undefined) p[key] = String(props[key]);
		}
		for (const key of ['width', 'height', 'frameRate', 'frameLength']) {
			const v = Math.round(Number(props[key]));
			if (props[key] !== undefined && Number.isFinite(v) && v >= 1) p[key] = v;
		}
		if (followsSize) p.viewBox = [0, 0, p.width, p.height];
		this.currentFrame = Math.min(this.currentFrame, p.frameLength);
		this.updateTitle();
		this.changed('structure');
	}

	async addGoogleFont(url) {
		const font = await fetchGoogleFont(url);
		this.snapshot();
		ProjectVars.fonts = (ProjectVars.fonts || []).filter((item) => item.source !== font.source);
		ProjectVars.fonts.push(font);
		await injectProjectFonts(ProjectVars.fonts);
		this.changed('structure');
		return font.families;
	}

	// ____________________________________ file menu ____________________________________

	newFile() {
		const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('svgPropertiesModal'));
		modal.show();
	}

	openFile() {
		document.getElementById('openFileInput3').click();
	}

	importFile() {
		document.getElementById('importFile3').click();
	}

	/** Save to the opened file or project folder; otherwise download a .json file. */
	async saveFile() {
		this.stashDocument();
		const doc = this.activeDocument();
		try {
			if (await new Documents().save(doc, JSON.stringify(doc.project, null, 2))) return;
		} catch (e) {
			alert(`Could not save the file: ${e.message}`);
			return;
		}
		new Export().file();
		this.markSaved(doc);
	}

	openFolder() {
		new Documents().openFolder();
	}

	/** Save under a new name; the tab continues with the new file. */
	async saveAsFile() {
		this.stashDocument();
		const doc = this.activeDocument();
		const suggestedName = this.documentName(doc).replace(/\.[^.]+$/, '.json');
		if (window.showSaveFilePicker) {
			try {
				doc.handle = await window.showSaveFilePicker({ suggestedName, types: [{ accept: { 'application/json': ['.json'] } }] });
			} catch (e) {
				if (e.name !== 'AbortError') alert(`Could not save the file: ${e.message}`);
				return;
			}
		} else {
			const name = prompt('Save as', suggestedName);
			if (!name) return;
			ProjectVars.exportName = name.replace(/\.json$/i, '').replace(/[\\/:*?"<>|]/g, '-');
			this.notify('structure');
		}
		await this.saveFile();
	}

	closeFile() {
		new Documents().close(this.activeDocumentId);
	}

	exportFile() {
		new Export().image();
	}

	exportMovie() {
		this.stop();
		new ExportVideo().open();
	}
}
