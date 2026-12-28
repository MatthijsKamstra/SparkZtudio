// Writes the short example animations in examples/anime. Run: node node/anime-examples.mjs
// It uses the same effects as the Effects menu, so it also shows how to script Spark.
import { mkdirSync, writeFileSync } from 'node:fs';
import { applyEffect } from '../js/model/effects.js';
import { createKeyframe, createLayer, createProject } from '../js/model/project.js';

const OUT = new URL('../examples/anime/', import.meta.url);
const W = 960;
const H = 540;

const wall = () => createLayer({
	name: 'Wall', cx: 480, cy: 270,
	content: '<g><rect x="-60" y="-60" width="1080" height="660" fill="#f6b13d"/><rect x="600" y="50" width="250" height="220" rx="6" fill="#ffe3a3"/><path d="M725 50v220M600 160h250" stroke="#d98a1f" stroke-width="10"/><circle cx="670" cy="110" r="26" fill="#ff7a3c"/></g>',
});
const desk = () => createLayer({
	name: 'Desk', cx: 480, cy: 470,
	content: '<g><rect x="-60" y="390" width="1080" height="210" fill="#7a4526"/><rect x="-60" y="390" width="1080" height="14" fill="#a5643a"/><path d="M0 440h420M520 470h440M120 510h500" stroke="#653719" stroke-width="4"/></g>',
});
const book = () => createLayer({
	name: 'Book', cx: 445, cy: 270,
	content: '<g><path d="M340 130l-26 14v262l26 14z" fill="#8f2f16"/><rect x="340" y="130" width="236" height="290" rx="4" fill="#e2552b"/><rect x="362" y="156" width="192" height="8" fill="#ffd9a0"/><text x="458" y="250" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="44" fill="#fff3dc">SPARK</text><circle cx="458" cy="325" r="34" fill="none" stroke="#ffd9a0" stroke-width="8"/></g>',
});
const cup = () => createLayer({
	name: 'Cup', cx: 770, cy: 430,
	content: '<g><path d="M850 380h34a44 44 0 0 1 0 88h-40" fill="none" stroke="#e8eef2" stroke-width="20"/><path d="M680 340h176l-16 150a30 30 0 0 1-30 26h-84a30 30 0 0 1-30-26z" fill="#f8fbfd"/><ellipse cx="768" cy="340" rx="88" ry="20" fill="#d5dfe6"/><ellipse cx="768" cy="342" rx="74" ry="14" fill="#4b2814"/></g>',
});
const title = (text) => createLayer({
	name: 'Title', cx: 480, cy: 270,
	content: `<text x="480" y="305" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="104" fill="#ffffff">${text}</text>`,
});

/** layers: front to back, as in the timeline. effects: [layer, name, frame, options]. */
function save(fileName, { layers, frames, background = '#f6b13d', effects }) {
	const project = createProject({
		exportName: fileName, projectName: fileName, creationDate: '2026-12-28T00:00:00.000Z',
		width: W, height: H, frameLength: frames, background, layers,
	});
	for (const [layer, name, frame, options] of effects) applyEffect(project, name, { layerId: layer?.id, frame, ...options });
	// Stable ids keep the files the same between runs.
	project.layers.forEach((l, i) => { l.id = `layer-${i + 1}`; });
	writeFileSync(new URL(`${fileName}.json`, OUT), `${JSON.stringify(project, null, 2)}\n`);
}

mkdirSync(OUT, { recursive: true });

{
	const layers = [cup(), book(), desk(), wall()];
	save('01-parallax', { layers, frames: 73, effects: [[null, 'parallax', 1]] });
}
{
	const b = book();
	save('02-impact', {
		layers: [b, desk(), wall()], frames: 60,
		effects: [[b, 'slideIn', 12, { direction: 'right' }], [b, 'speedLines', 12], [b, 'impactFrame', 18], [b, 'contrastPulse', 19], [b, 'microZoom', 30]],
	});
}
{
	const c = cup();
	c.keyframes[0].x = -290;
	c.keyframes.push(createKeyframe(20, { x: -290, y: -120, rot: -18 }), createKeyframe(38, { x: -290 }));
	c.keyframes[0].tween = c.keyframes[1].tween = true;
	save('03-snap', { layers: [c, desk(), wall()], frames: 54, effects: [[c, 'snap', 20], [c, 'snap', 38], [c, 'impactFrame', 38]] });
}
{
	const a = title('BEWEGING');
	const b = title('STILTE');
	a.keyframes.push(createKeyframe(37, {}, { blank: true }));
	b.keyframes[0].frame = 37;
	save('04-title', {
		layers: [a, b], frames: 72, background: '#d9421e',
		effects: [[a, 'maskReveal', 8], [a, 'blurBurst', 30], [a, 'impactFrame', 36, { color: '#000000' }], [b, 'microZoom', 37]],
	});
}
{
	const b = book();
	const w = wall();
	save('05-focus', { layers: [b, desk(), w], frames: 60, effects: [[b, 'focusShift', 8], [b, 'microZoom', 1]] });
}
