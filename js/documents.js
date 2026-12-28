import { Model } from './model/model.js';
import { importSvgProject, normalizeProject } from './model/project.js';

const PROJECT_FILE = /\.(json|spark)$/i;
const SVG_FILE = /\.svg$/i;

/** Open animations as tabs above the stage, and the project folder they are read from and saved to. */
export class Documents {

	IS_DEBUG = false;

	folder = null; // FileSystemDirectoryHandle, only in browsers that can write files (Chrome, Edge)

	constructor() {
		if (Documents.instance) return Documents.instance;
		Documents.instance = this;
	}

	init() {
		this.bar = document.getElementById('documentTabs');
		this.bar.addEventListener('click', (e) => {
			const tab = e.target.closest('[data-doc-id]');
			if (!tab) return;
			if (e.target.closest('[data-action="close"]')) this.close(tab.dataset.docId);
			else new Model().activateDocument(tab.dataset.docId);
		});
		const input = document.getElementById('openFolderInput');
		input.addEventListener('change', async () => {
			// Fallback without write access: only the files directly inside the folder.
			const files = [...input.files].filter((f) => f.webkitRelativePath.split('/').length === 2);
			input.value = '';
			await this.openFiles(files.map((file) => ({ file, handle: null })));
		});
	}

	render() {
		const model = new Model();
		this.bar.replaceChildren(...model.documents.map((doc) => {
			const tab = document.createElement('div');
			tab.className = `document-tab${doc.id === model.activeDocumentId ? ' document-tab--active' : ''}`;
			tab.dataset.docId = doc.id;
			const name = document.createElement('button');
			name.type = 'button';
			name.textContent = `${doc.dirty ? '• ' : ''}${model.documentName(doc)}`;
			name.title = doc.dirty ? 'Unsaved changes' : '';
			const close = document.createElement('button');
			close.type = 'button';
			close.dataset.action = 'close';
			close.title = 'Close';
			close.textContent = '×';
			tab.append(name, close);
			return tab;
		}));
	}

	close(id) {
		const model = new Model();
		const doc = model.documents.find((d) => d.id === id);
		if (doc?.dirty && !confirm(`Close ${model.documentName(doc)} without saving?`)) return;
		model.closeDocument(id);
	}

	async openFolder() {
		if (!window.showDirectoryPicker) {
			document.getElementById('openFolderInput').click();
			return;
		}
		let folder;
		try {
			folder = await window.showDirectoryPicker({ mode: 'readwrite' });
		} catch (e) {
			if (e.name !== 'AbortError') alert(`Could not open the folder: ${e.message}`);
			return;
		}
		this.folder = folder;
		const entries = [];
		for await (const handle of folder.values()) {
			if (handle.kind === 'file') entries.push({ file: await handle.getFile(), handle });
		}
		await this.openFiles(entries);
	}

	/** Every animation in the folder becomes a tab; files that are already open are left alone. */
	async openFiles(entries) {
		const model = new Model();
		const failed = [];
		let first = null;
		entries = entries.filter(({ file }) => PROJECT_FILE.test(file.name) || SVG_FILE.test(file.name))
			.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
		if (entries.length === 0) alert('This folder has no .json, .spark or .svg animations.');
		for (const { file, handle } of entries) {
			const open = handle && await this.findOpen(handle);
			if (open) {
				first ??= open.id;
				continue;
			}
			try {
				const text = await file.text();
				const isSvg = SVG_FILE.test(file.name);
				const json = isSvg ? null : JSON.parse(text);
				const project = isSvg ? importSvgProject(text, file.name) : normalizeProject(json);
				// SVG and v1 files are converted, so saving must not overwrite the original.
				const doc = model.addDocument(project, { handle: json?.layers ? handle : null, source: handle });
				first ??= doc.id;
			} catch (e) {
				failed.push(file.name);
			}
		}
		if (first) model.activateDocument(first);
		if (failed.length) alert(`Not a Spark animation, skipped: ${failed.join(', ')}`);
	}

	async findOpen(handle) {
		for (const doc of new Model().documents) {
			for (const known of [doc.handle, doc.source]) {
				if (known && await known.isSameEntry(handle)) return doc;
			}
		}
		return null;
	}

	/** Write to the file it came from, or to a new file in the project folder. False: no file access. */
	async save(doc, text) {
		let handle = doc.handle;
		if (!handle && this.folder) {
			if (!await this.allowed(this.folder)) return false;
			const name = `${doc.project.exportName || 'spark-project'}.json`;
			const exists = await this.folder.getFileHandle(name).then(() => true, () => false);
			if (exists && !confirm(`${name} already exists in this folder. Replace it?`)) return true;
			handle = await this.folder.getFileHandle(name, { create: true });
		}
		if (!handle || !await this.allowed(handle)) return false;
		const stream = await handle.createWritable();
		await stream.write(text);
		await stream.close();
		doc.handle = handle;
		new Model().markSaved(doc);
		return true;
	}

	async allowed(handle) {
		return await handle.requestPermission({ mode: 'readwrite' }) === 'granted';
	}
}
