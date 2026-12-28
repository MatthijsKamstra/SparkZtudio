import { renderFrameSvg } from './project.js';

const MAX_GIF_WIDTH = 800;

/** GIFs get large quickly, so wide projects are scaled down. */
export function gifSize(project) {
	const scale = Math.min(1, MAX_GIF_WIDTH / project.width);
	return { width: Math.max(1, Math.round(project.width * scale)), height: Math.max(1, Math.round(project.height * scale)) };
}

/**
 * Frames to write, as { frame, delay } with the delay in milliseconds. GIF counts in 1/100 s and browsers
 * slow down anything under 2/100 s, so frames are timed from the start (no drift) and dropped above 50 fps.
 * A frame that looks the same as the previous one only makes that one last longer.
 */
export function gifFrames(project) {
	const time = (frame) => Math.round(((frame - 1) * 100) / project.frameRate);
	const end = Math.max(2, time(project.frameLength + 1));
	const starts = [];
	let previous = null;
	for (let frame = 1; frame <= project.frameLength; frame++) {
		if (starts.length && time(frame) - starts.at(-1).time < 2) continue;
		if (starts.length && end - time(frame) < 2) break;
		const svg = renderFrameSvg(project, frame);
		if (svg === previous) continue;
		previous = svg;
		starts.push({ frame, time: time(frame) });
	}
	return starts.map((s, i) => ({ frame: s.frame, delay: ((starts[i + 1]?.time ?? end) - s.time) * 10 }));
}
