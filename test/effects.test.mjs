import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEffect } from '../js/model/effects.js';
import { cloneData, createKeyframe, createLayer, createProject, getLayerState, insertFrame, removeFrame, renderFrameSvg } from '../js/model/project.js';

function setup(keyframes, count = 1) {
	const layers = Array.from({ length: count }, (_, i) => createLayer({ name: `L${i}`, content: '<rect width="10" height="10"/>', cx: 5, cy: 5 }));
	if (keyframes) layers[0].keyframes = keyframes;
	const project = createProject({ frameLength: 240, layers });
	const run = (name, frame, options = {}) => applyEffect(project, name, { layerId: layers[0].id, frame, ...options });
	return { project, layer: layers[0], run, at: (f) => getLayerState(layers[0], f) };
}

test('micro zoom goes to 103% in three seconds and stays there', () => {
	const { run, at } = setup();
	run('microZoom', 10);
	assert.equal(at(10).sx, 1);
	assert.equal(at(82).sx, 1.03);
	assert.equal(at(200).sx, 1.03);
	assert.ok(at(46).sx > 1.01 && at(46).sx < 1.02);
});

test('an effect keeps a later cut a cut', () => {
	const { run, at } = setup([createKeyframe(1), createKeyframe(20, { x: 100 })]);
	run('microZoom', 1);
	assert.equal(at(19).x, 0);
	assert.equal(at(20).x, 100);
});

test('an effect keeps existing motion', () => {
	const { run, at } = setup([createKeyframe(1, {}, { tween: true }), createKeyframe(101, { x: 100 })]);
	run('blurBurst', 41);
	for (const f of [21, 41, 44, 47, 71]) assert.ok(Math.abs(at(f).x - (f - 1)) < 0.01, `frame ${f}: ${at(f).x}`);
	assert.equal(at(44).blurX, 30);
	assert.equal(at(47).blurX, 0);
	assert.equal(at(40).blurX, 0);
});

test('an effect stops before a blank keyframe', () => {
	const { run, at } = setup([createKeyframe(1), createKeyframe(10, {}, { blank: true })]);
	run('microZoom', 1);
	assert.ok(at(9).sx > 1);
	assert.equal(at(10), null);
});

test('mask reveal hides a still layer until it starts', () => {
	const { run, at } = setup();
	run('maskReveal', 20);
	assert.equal(at(5).reveal, 0);
	assert.equal(at(20).reveal, 0);
	assert.equal(at(28).reveal, 1);
});

test('slide in ends exactly on the original position', () => {
	const { run, at } = setup([createKeyframe(1, { x: 30 })]);
	run('slideIn', 10, { direction: 'right' });
	assert.equal(at(10).x, 750);
	assert.equal(at(16).x, 30);
	assert.equal(at(16).blurX, 0);
});

test('an entrance keeps a moving layer away until it starts', () => {
	const { run, at } = setup([createKeyframe(1, {}, { tween: true }), createKeyframe(101, { x: 100 })]);
	run('slideIn', 11);
	assert.equal(at(1).x, -720);
	assert.equal(at(11).x, -710);
	assert.equal(at(17).x, 16);
});

test('an entrance leaves an earlier shot on the same layer alone', () => {
	const { run, at } = setup([createKeyframe(1), createKeyframe(10, {}, { blank: true }), createKeyframe(20)]);
	run('maskReveal', 30);
	assert.equal(at(5).reveal, 1);
	assert.equal(at(20).reveal, 0);
	assert.equal(at(38).reveal, 1);
});

test('snap holds the first pose and moves in five frames', () => {
	const { run, at } = setup([createKeyframe(1, {}, { tween: true }), createKeyframe(24, { x: 200 })]);
	run('snap', 24);
	assert.equal(at(19).x, 0);
	assert.ok(at(21).x > 0);
	assert.equal(at(24).x, 200);
	assert.throws(() => setup().run('snap', 10), /two poses/);
});

test('impact frame lasts one frame, also on the last frame', () => {
	const { project, run } = setup();
	run('impactFrame', 30, { color: '#000000' });
	const top = project.layers[0];
	assert.deepEqual([29, 30, 31].map((f) => !!getLayerState(top, f)), [false, true, false]);
	run('impactFrame', 240);
	assert.equal(project.layers[0].keyframes.length, 1);
	assert.throws(() => run('impactFrame', 1, { color: '"/><script>' }), /colour/);
});

test('speed lines last twelve frames and change every two', () => {
	const { project, run } = setup();
	run('speedLines', 5);
	const s = (f) => getLayerState(project.layers[0], f);
	assert.equal(s(4), null);
	assert.equal(s(5).sy, 1);
	assert.equal(s(7).sy, -1);
	assert.ok(s(16));
	assert.equal(s(17), null);
});

test('parallax moves the front layer most, around the stage centre', () => {
	const { project, run } = setup(null, 3);
	run('parallax', 1);
	const end = project.layers.map((l) => getLayerState(l, 73));
	assert.deepEqual(end.map((s) => s.sx), [1.04, 1.02, 1.01]);
	assert.equal(end[0].x, -11.8); // 300 + 1.04 * (5 - 300) - 5
});

test('refusals: no layer, locked, empty frame, no room', () => {
	const { project, layer, run } = setup([createKeyframe(10)]);
	assert.throws(() => applyEffect(project, 'microZoom', { layerId: null, frame: 1 }), /Select a layer/);
	assert.throws(() => run('microZoom', 5), /empty/);
	assert.throws(() => run('focusShift', 240), /no room/);
	assert.throws(() => run('constructor', 1), /Unknown/);
	layer.locked = true;
	assert.throws(() => run('microZoom', 10), /locked/);
});

test('contrast pulse and focus shift return to normal', () => {
	const { run, at } = setup();
	run('contrastPulse', 10);
	run('focusShift', 50);
	assert.equal(at(11).contrast, 2);
	assert.equal(at(16).contrast, 1);
	assert.equal(at(50).blurX, 12);
	assert.equal(at(74).blurX, 0);
});

test('export contains filter and mask only while they are active', () => {
	const { project, run } = setup();
	run('maskReveal', 10);
	run('blurBurst', 30);
	assert.match(renderFrameSvg(project, 14), /clip-path="url\(#spark-fx-0-clip\)"/);
	assert.match(renderFrameSvg(project, 33), /stdDeviation="30 0"/);
	assert.doesNotMatch(renderFrameSvg(project, 60), /clipPath|<filter/);
});

test('cloneData is independent', () => {
	const { project } = setup();
	const copy = cloneData(project);
	assert.deepEqual(copy, project);
	copy.layers[0].keyframes[0].x = 9;
	assert.equal(project.layers[0].keyframes[0].x, 0);
});

test('insert and remove frame move later keyframes', () => {
	const layer = createLayer();
	const frames = () => layer.keyframes.map((k) => k.frame);
	layer.keyframes = [1, 10, 11].map((f) => createKeyframe(f, { x: f }));
	insertFrame(layer, 5);
	assert.deepEqual(frames(), [1, 11, 12]);
	removeFrame(layer, 5);
	assert.deepEqual(frames(), [1, 10, 11]);
	removeFrame(layer, 10); // the next keyframe takes its place
	assert.deepEqual(layer.keyframes.map((k) => [k.frame, k.x]), [[1, 1], [10, 11]]);
	removeFrame(layer, 1);
	assert.deepEqual(frames(), [1, 9]);
});
