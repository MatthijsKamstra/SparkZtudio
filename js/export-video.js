import { gifFrames, gifSize } from './model/gif-frames.js';
import { Model, ProjectVars } from './model/model.js';
import { renderFrameSvg } from './model/project.js';

// Loaded on demand; vendor this file when packaging the desktop app for offline use.
const MEDIABUNNY_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.60.0/+esm';
const GIFENC_URL = 'https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm';

const FORMATS = [
	{ id: 'mp4', label: 'MP4 (H.264)', codec: 'avc', ext: 'mp4', mime: 'video/mp4' },
	{ id: 'webm-vp9', label: 'WebM (VP9)', codec: 'vp9', ext: 'webm', mime: 'video/webm' },
	{ id: 'webm-vp8', label: 'WebM (VP8)', codec: 'vp8', ext: 'webm', mime: 'video/webm' },
	{ id: 'gif', label: 'Animated GIF', ext: 'gif', mime: 'image/gif' },
];

/**
 * Frame-exact video export: every frame is rendered to a canvas and encoded with WebCodecs,
 * so the result does not depend on playback speed (unlike MediaRecorder). GIF uses the same frames.
 */
export class ExportVideo {

	IS_DEBUG = false;

	rendering = false;
	cancelled = false;
	lastBlobUrl = null;
	lastFileName = null;

	constructor() {
		if (ExportVideo.instance) return ExportVideo.instance;
		ExportVideo.instance = this;
	}

	init() {
		this.modalEl = document.getElementById('exampleModal');
		this.canvas = document.getElementById('canvas');
		this.ctx = this.canvas.getContext('2d');
		this.formatSelect = document.getElementById('exportFormat');
		this.statusEl = document.getElementById('exportStatus');
		this.renderBtn = document.getElementById('renderVideo');
		this.cancelBtn = document.getElementById('cancelRender');
		this.saveBtn = document.getElementById('confirmExport');

		this.renderBtn.addEventListener('click', () => this.render());
		this.cancelBtn.addEventListener('click', () => { this.cancelled = true; });
		this.formatSelect.addEventListener('change', () => this.updateInfo());
		this.saveBtn.addEventListener('click', () => this.download());
		this.modalEl.addEventListener('hide.bs.modal', () => { this.cancelled = true; });
	}

	async open() {
		bootstrap.Modal.getOrCreateInstance(this.modalEl).show();
		this.setProgress(0);
		this.saveBtn.disabled = !this.lastBlobUrl;
		this.resizeCanvas();
		await this.drawFrame(new Model().currentFrame);
		await this.populateFormats();
		this.updateInfo();
	}

	selectedFormat() {
		return FORMATS.find((f) => f.id === this.formatSelect.value);
	}

	exportSize(format) {
		return format?.id === 'gif' ? gifSize(ProjectVars) : { width: even(ProjectVars.width), height: even(ProjectVars.height) };
	}

	resizeCanvas(format) {
		Object.assign(this.canvas, this.exportSize(format));
	}

	updateInfo() {
		const p = ProjectVars;
		const { width, height } = this.exportSize(this.selectedFormat());
		document.getElementById('exportInfo').textContent =
			`${width}×${height} px, ${p.frameRate} fps, ${p.frameLength} frames (${(p.frameLength / p.frameRate).toFixed(2)} s)`;
	}

	async populateFormats() {
		this.formatSelect.innerHTML = '';
		this.renderBtn.disabled = true;
		this.setStatus('Checking available codecs…');
		let warning = '';
		if (!('VideoEncoder' in window)) {
			warning = 'This browser cannot encode video (WebCodecs missing); only GIF is available.';
		} else {
			try {
				const { canEncodeVideo } = await import(MEDIABUNNY_URL);
				const size = this.exportSize();
				for (const format of FORMATS.filter((f) => f.codec)) {
					if (await canEncodeVideo(format.codec, size).catch(() => false)) this.formatSelect.add(new Option(format.label, format.id));
				}
				if (this.formatSelect.options.length === 0) warning = 'No supported video codec found; only GIF is available.';
			} catch (e) {
				warning = 'Could not load the video encoder library (offline?).';
			}
		}
		const gif = FORMATS.find((f) => f.id === 'gif');
		this.formatSelect.add(new Option(gif.label, gif.id));
		const saved = localStorage.getItem('sparkExportFormat');
		if (saved && [...this.formatSelect.options].some((o) => o.value === saved)) this.formatSelect.value = saved;
		this.renderBtn.disabled = false;
		this.setStatus(warning || 'Ready.', warning ? 'warning' : 'muted');
	}

	async drawFrame(frame) {
		const url = URL.createObjectURL(new Blob([renderFrameSvg(ProjectVars, frame)], { type: 'image/svg+xml' }));
		try {
			const img = new Image();
			img.src = url;
			await img.decode();
			this.ctx.fillStyle = ProjectVars.background || '#ffffff';
			this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
			this.ctx.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	async render() {
		if (this.rendering) return;
		const format = this.selectedFormat();
		if (!format) return;
		localStorage.setItem('sparkExportFormat', format.id);

		this.rendering = true;
		this.cancelled = false;
		this.renderBtn.disabled = this.saveBtn.disabled = this.formatSelect.disabled = true;
		this.cancelBtn.disabled = false;

		const p = ProjectVars;
		this.resizeCanvas(format);

		try {
			const data = format.id === 'gif' ? await this.encodeGif(p) : await this.encodeVideo(p, format);
			const blob = new Blob([data], { type: format.mime });
			if (this.lastBlobUrl) URL.revokeObjectURL(this.lastBlobUrl);
			this.lastBlobUrl = URL.createObjectURL(blob);
			this.lastFileName = `${p.exportName || 'spark-export'}.${format.ext}`;
			this.setStatus(`Done: ${this.lastFileName}, ${(blob.size / 1024 / 1024).toFixed(2)} MB.`, 'success');
			this.download();
		} catch (e) {
			if (this.cancelled) this.setStatus('Export cancelled.', 'warning');
			else {
				console.error('Export failed', e);
				this.setStatus(`Export failed: ${e.message}`, 'danger');
			}
		} finally {
			this.rendering = false;
			this.renderBtn.disabled = this.formatSelect.disabled = false;
			this.cancelBtn.disabled = true;
			this.saveBtn.disabled = !this.lastBlobUrl;
		}
	}

	/** Draw one frame and report progress; throws when the user cancelled. */
	async nextFrame(frame, p) {
		if (this.cancelled) throw new Error('cancelled');
		await this.drawFrame(frame);
		this.setProgress(frame / p.frameLength);
		this.setStatus(`Rendering frame ${frame} of ${p.frameLength}…`);
	}

	async encodeVideo(p, format) {
		const { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, Quality } = await import(MEDIABUNNY_URL);
		const output = new Output({
			format: format.ext === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
			target: new BufferTarget(),
		});
		const source = new CanvasSource(this.canvas, { codec: format.codec, quality: new Quality('high') });
		output.addVideoTrack(source, { frameRate: p.frameRate });
		try {
			await output.start();
			const duration = 1 / p.frameRate;
			for (let frame = 1; frame <= p.frameLength; frame++) {
				await this.nextFrame(frame, p);
				await source.add((frame - 1) * duration, duration);
			}
			source.close();
			await output.finalize();
			return output.target.buffer;
		} catch (e) {
			if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => { });
			throw e;
		}
	}

	/** Endlessly looping GIF, with the best 256 colours per frame. */
	async encodeGif(p) {
		const { GIFEncoder, quantize, applyPalette } = await import(GIFENC_URL);
		const { width, height } = this.canvas;
		const gif = GIFEncoder();
		for (const { frame, delay } of gifFrames(p)) {
			await this.nextFrame(frame, p);
			const { data } = this.ctx.getImageData(0, 0, width, height);
			const palette = quantize(data, 256);
			gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay, repeat: 0 });
		}
		gif.finish();
		this.setProgress(1);
		return gif.bytes();
	}

	download() {
		if (!this.lastBlobUrl) return;
		const a = document.createElement('a');
		a.href = this.lastBlobUrl;
		a.download = this.lastFileName;
		document.body.appendChild(a);
		a.click();
		a.remove();
	}

	setProgress(fraction) {
		const pct = Math.round(fraction * 100);
		const bar = document.getElementById('progressBar');
		bar.style.width = `${pct}%`;
		bar.textContent = `${pct}%`;
	}

	setStatus(text, tone = 'muted') {
		this.statusEl.className = `small text-${tone}`;
		this.statusEl.textContent = text;
	}
}

// H.264 needs even dimensions.
function even(n) {
	return Math.max(2, Math.ceil(n / 2) * 2);
}
