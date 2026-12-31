import { fetchGoogleFont, injectProjectFonts } from '../assets.js';
import { CanvasMenu } from '../canvas-menu.js';
import { Canvas } from '../canvas.js';
import { Documents } from '../documents.js';
import { ExportVideo } from '../export-video.js';
import { Focus } from '../focus.js';
import { Layout } from '../layout.js';
import { initLook } from '../look.js';
import { Menu } from '../menu.js';
import { Properties } from '../properties.js';
import { Shortcuts } from '../shortcuts.js';
import { Timeline } from '../timeline.js';
import { Tools } from '../tools.js';
import { applyEffect, splitKeyframe } from './effects.js';
import {
	applyLayerStyle, cloneData, createKeyframe, createLayer, createProject, DEFAULT_STATE, escapeXml, getLayerState,
	governingKeyframe, importSvgLayers, insertFrame, keyframeAt, pickState, removeFrame, setLayerTextContent,
	sortKeyframes, splitLayerContent,
} from './project.js';

// The open project (format v2, see project.js). Reassigned on load/undo, so always read it fresh.
export let ProjectVars = createProject();

const UNDO_LIMIT = 100;

export class Model {

	currentFrame = 1;
	selectedLayerId = null;
	isPlaying = false;
	isLooping = false;
	undoStack = [];
	redoStack = [];

	constructor() {
		if (Model.instance) return Model.instance;
		Model.instance = this;
	}

	init() {
		initLook();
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

		return new Documents().restore();
	}

	// ____________________________________ open document ____________________________________

	/** The open animation, as Documents keeps it per tab. */
	getState() {
		const { undoStack, redoStack, currentFrame, selectedLayerId } = this;
		return { project: ProjectVars, undoStack, redoStack, currentFrame, selectedLayerId };
	}

	setState({ project, undoStack, redoStack, currentFrame, selectedLayerId }) {
		this.stop();
		ProjectVars = project;
		Object.assign(this, { undoStack, redoStack, currentFrame, selectedLayerId });
		injectProjectFonts(ProjectVars.fonts);
		this.notify('structure');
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
		new Documents().edited();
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
		new Documents().render();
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
}
