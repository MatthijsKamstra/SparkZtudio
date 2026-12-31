import { Model, ProjectVars } from './model/model.js';
import { renderFrameSvg } from './model/project.js';
import { download } from './platform.js';

/** Draw one frame of the animation, scaled to the whole canvas. */
export async function drawFrame(canvas, project, frame, background) {
	const url = URL.createObjectURL(new Blob([renderFrameSvg(project, frame)], { type: 'image/svg+xml' }));
	try {
		const img = new Image();
		img.src = url;
		await img.decode();
		const ctx = canvas.getContext('2d');
		if (background) {
			ctx.fillStyle = background;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
		}
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** File > Export: the current frame as PNG. */
export async function exportImage() {
	const frame = new Model().currentFrame;
	const canvas = document.createElement('canvas');
	Object.assign(canvas, { width: ProjectVars.width, height: ProjectVars.height });
	try {
		await drawFrame(canvas, ProjectVars, frame);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
		download(blob, `${ProjectVars.exportName || 'spark-project'}-frame${frame}.png`);
	} catch (e) {
		alert(`PNG export failed: ${e.message}`);
	}
}
