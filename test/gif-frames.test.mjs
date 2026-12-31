import assert from 'node:assert/strict';
import test from 'node:test';
import { gifFrames, gifSize } from '../js/model/gif-frames.js';
import { createKeyframe, createLayer, createProject } from '../js/model/project.js';

function moving(options) {
	const layer = createLayer({ content: '<rect width="10" height="10"/>' });
	layer.keyframes = [createKeyframe(1, {}, { tween: true }), createKeyframe(options.frameLength, { x: 500 })];
	return createProject({ ...options, layers: [layer] });
}
const total = (frames) => frames.reduce((sum, f) => sum + f.delay, 0);

test('24 fps keeps its exact duration', () => {
	const frames = gifFrames(moving({ frameRate: 24, frameLength: 48 }));
	assert.equal(frames.length, 48);
	assert.equal(total(frames), 2000);
	assert.ok(frames.every((f) => f.delay === 40 || f.delay === 50));
});

test('high frame rates drop frames but keep the duration', () => {
	for (const frameRate of [60, 120]) {
		const frames = gifFrames(moving({ frameRate, frameLength: frameRate }));
		assert.equal(total(frames), 1000);
		assert.ok(frames.every((f) => f.delay >= 20));
	}
});

test('a hold is one long frame', () => {
	assert.deepEqual(gifFrames(createProject({ frameLength: 48 })), [{ frame: 1, delay: 2000 }]);
	assert.deepEqual(gifFrames(createProject({ frameLength: 1 })), [{ frame: 1, delay: 40 }]);
});

test('wide projects are scaled to 800 px, small ones are not', () => {
	assert.deepEqual(gifSize({ width: 1920, height: 1080 }), { width: 800, height: 450 });
	assert.deepEqual(gifSize({ width: 601, height: 301 }), { width: 601, height: 301 });
});
