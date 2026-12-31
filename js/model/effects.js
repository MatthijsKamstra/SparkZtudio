// Anime-style effects for still images (Effects menu). Pure functions on project data: every effect
// writes ordinary keyframes, so the result can be edited, undone and saved like hand-made animation.

import {
	applyEase, createKeyframe, createLayer, getLayerState, governingKeyframe, keyframeAt, nextKeyframe,
	pickState, sortKeyframes, STATE_KEYS,
} from './project.js';

const round = (n) => Math.round(n * 1000) / 1000;

/** Keyframe at `frame`, created from the interpolated state when needed; null on empty frames. */
export function splitKeyframe(layer, frame) {
	const existing = keyframeAt(layer, frame);
	if (existing) return existing.blank ? null : existing;
	const state = getLayerState(layer, frame);
	if (!state) return null;
	const prev = governingKeyframe(layer, frame);
	const kf = createKeyframe(frame, state, { tween: prev.tween, ease: prev.ease });
	layer.keyframes.push(kf);
	sortKeyframes(layer);
	return kf;
}

const sameState = (a, b) => STATE_KEYS.every((key) => a[key] === b[key]);

/** Strength of an effect at `frame`: eased between its points, constant outside them. */
function strengthAt(points, frame) {
	if (frame <= points[0].frame) return points[0].k;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		if (frame <= b.frame) return a.k + (b.k - a.k) * applyEase((frame - a.frame) / (b.frame - a.frame), a.ease);
	}
	return points[points.length - 1].k;
}

/**
 * Lay an effect over the existing animation. `points` are { frame, k, ease }, `apply(kf, k)` changes
 * one keyframe by strength k. Existing cuts and holds stay cuts and holds.
 */
function modulate(layer, points, apply) {
	const start = points[0].frame;
	const end = points[points.length - 1].frame;
	if (!splitKeyframe(layer, start)) throw new Error('The selected layer is empty at this frame.');
	// An entrance (strength at the start) also holds before it: hidden until the reveal, off stage until
	// the slide. It reaches back to the last blank keyframe, so earlier shots on this layer stay as they are.
	const lastBlank = layer.keyframes.findLast((k) => k.blank && k.frame < start)?.frame || 0;
	const from = points[0].k ? lastBlank + 1 : start;
	for (const p of points) splitKeyframe(layer, p.frame);

	for (const a of layer.keyframes.filter((k) => k.frame >= start && k.frame < end)) {
		const b = nextKeyframe(layer, a);
		if (a.blank || !b || (a.tween && !b.blank)) continue;
		if (b.blank || !sameState(a, b)) {
			if (b.frame - 1 === a.frame) continue;
			layer.keyframes.push(createKeyframe(b.frame - 1, pickState(a)));
			sortKeyframes(layer);
		}
		a.tween = true;
		const i = points.findIndex((p) => p.frame === a.frame);
		a.ease = i >= 0 && nextKeyframe(layer, a).frame === points[i + 1]?.frame ? points[i].ease || 0 : 0;
	}

	for (const kf of layer.keyframes) {
		if (kf.blank) continue;
		const k = kf.frame < from ? 0 : strengthAt(points, kf.frame);
		if (k) apply(kf, k);
	}
	return { from, to: end };
}

function selectedLayer(project, layerId) {
	const layer = project.layers.find((l) => l.id === layerId);
	if (!layer) throw new Error('Select a layer first.');
	if (layer.locked) throw new Error('This layer is locked.');
	return layer;
}

/** Last frame of an effect of `length` frames, cut off at the end of the project. */
function endFrame(project, frame, length, minimum = 1) {
	const end = Math.min(frame + length, project.frameLength);
	if (end - frame < minimum) throw new Error('There is no room for this effect. Move the playhead back or add frames.');
	return end;
}

function zoomAround(kf, layer, factor, cx, cy) {
	const px = layer.cx || 0;
	const py = layer.cy || 0;
	kf.x = round(cx + factor * (kf.x + px - cx) - px);
	kf.y = round(cy + factor * (kf.y + py - cy) - py);
	kf.sx = round(kf.sx * factor);
	kf.sy = round(kf.sy * factor);
}

function addOverlay(project, index, name, content, frame) {
	const [vx, vy, vw, vh] = project.viewBox;
	const layer = createLayer({ name, content, frame, cx: vx + vw / 2, cy: vy + vh / 2 });
	project.layers.splice(index, 0, layer);
	return layer;
}

function endOverlay(project, layer, frame) {
	if (frame <= project.frameLength) layer.keyframes.push(createKeyframe(frame, {}, { blank: true }));
}

const DIRECTIONS = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

/** Each effect gets (project, { layerId, frame, ...options }) and returns the layer id to select. */
export const EFFECTS = {

	/** 100 to 103% in three seconds; the layer keeps its new size afterwards. */
	microZoom(project, { layerId, frame, amount = 0.03 }) {
		const layer = selectedLayer(project, layerId);
		const end = endFrame(project, frame, project.frameRate * 3);
		modulate(layer, [{ frame, k: 0 }, { frame: end, k: 1 }], (kf, k) => {
			kf.sx = round(kf.sx * (1 + amount * k));
			kf.sy = round(kf.sy * (1 + amount * k));
		});
		return layerId;
	},

	/** Slow camera push: back layers grow 1%, middle 2%, front 4%, around the stage centre. */
	parallax(project, { frame, layerId }) {
		const [vx, vy, vw, vh] = project.viewBox;
		const end = endFrame(project, frame, project.frameRate * 3);
		const layers = project.layers.filter((l) => l.visible && !l.locked && l.content.trim() && getLayerState(l, frame));
		if (layers.length < 2) throw new Error('Parallax needs at least two visible, unlocked layers at this frame.');
		layers.reverse().forEach((layer, i) => {
			const amount = 0.01 * 4 ** (i / (layers.length - 1));
			modulate(layer, [{ frame, k: 0 }, { frame: end, k: 1 }], (kf, k) => zoomAround(kf, layer, 1 + amount * k, vx + vw / 2, vy + vh / 2));
		});
		return layerId;
	},

	/** Pose to pose: hold the first pose, then reach the next one in five frames. */
	snap(project, { layerId, frame, length = 5 }) {
		const layer = selectedLayer(project, layerId);
		const kfs = layer.keyframes;
		const i = kfs.findIndex((k, n) => n > 0 && k.frame >= frame);
		const a = kfs[i - 1];
		const b = kfs[i];
		if (!b || a.blank || b.blank || sameState(a, b)) {
			throw new Error('Snap needs two poses: go to a later frame, move the object, then choose Snap.');
		}
		const start = Math.max(a.frame, b.frame - length);
		if (start > a.frame) {
			a.tween = false;
			layer.keyframes.push(createKeyframe(start, pickState(a), { tween: true }));
			sortKeyframes(layer);
		} else {
			a.tween = true;
		}
		return layerId;
	},

	/** Shoot in from outside the stage in six frames, with motion blur along the way. */
	slideIn(project, { layerId, frame, direction = 'left' }) {
		const layer = selectedLayer(project, layerId);
		const [, , vw, vh] = project.viewBox;
		const [dx, dy] = DIRECTIONS[direction] || DIRECTIONS.left;
		modulate(layer, [{ frame, k: 1, ease: 100 }, { frame: endFrame(project, frame, 6), k: 0 }], (kf, k) => {
			kf.x = round(kf.x + dx * vw * 1.2 * k);
			kf.y = round(kf.y + dy * vh * 1.2 * k);
			kf.blurX = round(kf.blurX + Math.abs(dx) * vw * 0.03 * k);
			kf.blurY = round(kf.blurY + Math.abs(dy) * vh * 0.03 * k);
		});
		return layerId;
	},

	/** Wipe the layer in over eight frames; the direction is the M° field in Properties. */
	maskReveal(project, { layerId, frame, angle = 0 }) {
		const layer = selectedLayer(project, layerId);
		const range = modulate(layer, [{ frame, k: 1 }, { frame: endFrame(project, frame, 8), k: 0 }], (kf, k) => {
			kf.reveal = round(kf.reveal * (1 - k));
		});
		for (const kf of layer.keyframes) if (kf.frame >= range.from && kf.frame <= range.to) kf.revealAngle = Number(angle);
		return layerId;
	},

	/** Short horizontal motion blur, for example across a cut. */
	blurBurst(project, { layerId, frame }) {
		const layer = selectedLayer(project, layerId);
		const end = endFrame(project, frame, 6, 2);
		const mid = frame + Math.floor((end - frame) / 2);
		modulate(layer, [{ frame, k: 0 }, { frame: mid, k: 1 }, { frame: end, k: 0 }], (kf, k) => {
			kf.blurX = round(kf.blurX + project.viewBox[2] * 0.05 * k);
		});
		return layerId;
	},

	/** One full-stage frame of white or black, on its own layer on top. */
	impactFrame(project, { frame, color = '#ffffff' }) {
		if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Impact Frame needs a colour like #ffffff.');
		const [vx, vy, vw, vh] = project.viewBox;
		const layer = addOverlay(project, 0, 'Impact', `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${color}"/>`, frame);
		endOverlay(project, layer, frame + 1);
		return layer.id;
	},

	/** Horizontal lines above the selected layer for twelve frames, redrawn every two frames. */
	speedLines(project, { layerId, frame, length = 12 }) {
		const [vx, vy, vw, vh] = project.viewBox;
		let seed = 7;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		let lines = '';
		for (let i = 0; i < 28; i++) {
			// Dense near the top and bottom, open in the middle where the subject is.
			const edge = random() ** 1.6 * 0.42;
			const y = vy + vh * (i % 2 ? edge : 1 - edge);
			const x = vx + vw * (random() * 1.2 - 0.4);
			const w = vw * (0.4 + random() * 0.8);
			const h = vh * (0.002 + random() * 0.007);
			lines += `<polygon points="${round(x)},${round(y)} ${round(x + w * 0.7)},${round(y - h)} ${round(x + w)},${round(y)} ${round(x + w * 0.7)},${round(y + h)}"/>`;
		}
		const index = Math.max(0, project.layers.findIndex((l) => l.id === layerId));
		const layer = addOverlay(project, index, 'Speed Lines', `<g fill="#000000">${lines}</g>`, frame);
		const last = Math.min(frame + length - 1, project.frameLength);
		layer.keyframes = [];
		for (let f = frame, i = 0; f <= last; f += 2, i++) {
			layer.keyframes.push(createKeyframe(f, { x: round(vw * [0, 0.12, -0.1, 0.06][i % 4]), sy: i % 2 ? -1 : 1 }));
		}
		endOverlay(project, layer, frame + length);
		return layer.id;
	},

	/** A hit of contrast that fades out in five frames. */
	contrastPulse(project, { layerId, frame }) {
		const layer = selectedLayer(project, layerId);
		const end = endFrame(project, frame, 6, 2);
		modulate(layer, [{ frame, k: 0 }, { frame: frame + 1, k: 1 }, { frame: end, k: 0 }], (kf, k) => {
			kf.contrast = round(kf.contrast + k);
		});
		return layerId;
	},

	/** From out of focus to sharp in one second. */
	focusShift(project, { layerId, frame }) {
		const layer = selectedLayer(project, layerId);
		const blur = project.viewBox[2] * 0.02;
		modulate(layer, [{ frame, k: 1, ease: 50 }, { frame: endFrame(project, frame, project.frameRate), k: 0 }], (kf, k) => {
			kf.blurX = round(kf.blurX + blur * k);
			kf.blurY = round(kf.blurY + blur * k);
		});
		return layerId;
	},
};

/** Entry point for the UI and scripts. Changes `project`; throws an Error with a readable message. */
export function applyEffect(project, name, options) {
	if (!Object.hasOwn(EFFECTS, name)) throw new Error(`Unknown effect: ${name}`);
	return EFFECTS[name](project, options);
}
