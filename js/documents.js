import { ask } from './ask.js';
import { Menu } from './menu.js';
import { Model, ProjectVars } from './model/model.js';
import { cloneData, createDemoProject, createProject, importSvgProject, newId, normalizeProject } from './model/project.js';
import { download, platform } from './platform.js';
import { ProjectStore } from './project-store.js';

const SVG_FILE = /\.svg$/i;
const EXTENSIONS = ['json', 'spark', 'svg'];

/**
 * The open animations: tabs, autosave, and the files and project folder behind them.
 * The active animation lives in Model; `stash` copies it back into its document.
 */
export class Documents {

	// { id, project, handle, source, dirty, untouched, undoStack, redoStack, currentFrame, selectedLayerId }
	// handle: file that Save writes to; source: file it was opened from (SVG and v1 files are not overwritten)
	list = [];
	activeId = null;
	folder = null;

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
			else this.activate(tab.dataset.docId);
		});
		// Browsers without file access: a plain upload, nothing to write back to.
		for (const id of ['openFileInput', 'openFolderInput']) {
			const input = document.getElementById(id);
			input.addEventListener('change', async () => {
				const files = [...input.files].filter((f) => EXTENSIONS.includes(f.name.split('.').pop().toLowerCase()) && f.webkitRelativePath.split('/').length <= 2);
				input.value = '';
				this.openEntries(await Promise.all(files.map(async (f) => ({ name: f.name, handle: null, text: await f.text() }))));
			});
		}
	}

	render() {
		this.bar.replaceChildren(...this.list.map((doc) => {
			const tab = document.createElement('div');
			tab.className = `document-tab${doc.id === this.activeId ? ' document-tab--active' : ''}`;
			tab.dataset.docId = doc.id;
			const name = document.createElement('button');
			name.type = 'button';
			name.textContent = `${doc.dirty ? '• ' : ''}${this.name(doc)}`;
			name.title = doc.dirty ? 'Unsaved changes' : '';
			const close = document.createElement('button');
			close.type = 'button';
			close.dataset.action = 'close';
			close.title = 'Close';
			close.textContent = '×';
			tab.append(name, close);
			return tab;
		}));
		const active = this.active();
		if (!active) return;
		document.getElementById('currentFileName').textContent = this.name(active);
		document.title = `⚡ ${this.name(active)} — Spark Studio`;
	}

	// ____________________________________ tabs ____________________________________

	active() {
		return this.list.find((d) => d.id === this.activeId) || null;
	}

	name(doc) {
		const project = doc.id === this.activeId ? ProjectVars : doc.project;
		return doc.handle?.name || `${project.exportName || 'project'}.json`;
	}

	add(project, { id = newId('doc'), handle = null, source = null, dirty = false, untouched = false } = {}) {
		const doc = { id, project, handle, source, dirty, untouched, undoStack: [], redoStack: [], currentFrame: 1, selectedLayerId: null };
		this.list.push(doc);
		return doc;
	}

	/** Open a project in a new tab; an untouched start document makes room for it. */
	load(project, { remember = true, dirty = false } = {}) {
		const start = this.list.find((d) => d.untouched);
		this.activate(this.add(project, { dirty }).id);
		if (start) this.remove(start.id);
		if (remember) this.storeRecent();
	}

	stash() {
		const doc = this.active();
		if (doc) Object.assign(doc, new Model().getState());
	}

	activate(id) {
		const doc = this.list.find((d) => d.id === id);
		if (!doc) return;
		this.store();
		this.activeId = id;
		new Model().setState(doc);
		this.store();
		this.render();
	}

	close(id = this.activeId) {
		const doc = this.list.find((d) => d.id === id);
		if (doc?.dirty && !confirm(`Close ${this.name(doc)} without saving?`)) return;
		this.remove(id);
	}

	remove(id) {
		const index = this.list.findIndex((d) => d.id === id);
		if (index < 0) return;
		if (this.list.length === 1) this.add(createProject(), { untouched: true });
		const next = this.list[index + 1] || this.list[index - 1];
		if (id === this.activeId) this.activate(next.id);
		this.list.splice(index, 1);
		new ProjectStore().remove(`document:${id}`);
		this.store();
		this.render();
	}

	/** The active animation was edited. */
	edited() {
		const doc = this.active();
		if (!doc.dirty || doc.untouched) {
			doc.dirty = true;
			doc.untouched = false;
			this.render();
		}
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.store(), 300);
	}

	// ____________________________________ autosave ____________________________________

	/** Autosave the open tabs. Only documents that were not stored in this state yet are written. */
	store() {
		clearTimeout(this.timer);
		this.stash();
		const store = new ProjectStore();
		for (const doc of this.list) {
			if (doc.id !== this.activeId && doc.stored) continue;
			doc.stored = true;
			const { project, handle, source, dirty, untouched } = doc;
			store.set(`document:${doc.id}`, { project, handle, source, dirty, untouched });
		}
		store.set('workspace', { ids: this.list.map((d) => d.id), active: this.activeId, folder: this.folder });
	}

	async restore() {
		const store = new ProjectStore();
		const workspace = await store.get('workspace');
		// Before tabs existed there was one autosaved project.
		const saved = workspace
			? await Promise.all(workspace.ids.map((id) => store.get(`document:${id}`)))
			: [{ project: await store.get('currentProject'), dirty: true }];
		this.folder = workspace?.folder || null;
		for (const [index, doc] of saved.entries()) {
			if (!doc?.project) continue;
			try {
				this.add(normalizeProject(doc.project), { ...doc, id: workspace?.ids[index] });
			} catch (e) {
				console.warn('Documents.restore(): could not restore an autosaved project', e);
			}
		}
		if (this.list.length === 0) this.add(createDemoProject(), { untouched: true });
		this.activate((this.list.find((d) => d.id === workspace?.active) || this.list[0]).id);
		if (platform.isDesktop && this.folder) await this.reopenFolder();
	}

	/** Keep the last 5 opened projects for File > Open Recent. */
	async storeRecent() {
		const store = new ProjectStore();
		const project = cloneData(ProjectVars);
		const list = await store.get('projectFiles') || [];
		await store.set('projectFiles', [...list, project].slice(-5));
		new Menu().refreshRecentFiles();
	}

	// ____________________________________ open ____________________________________

	openProject(data) {
		try {
			this.load(normalizeProject(data));
		} catch (e) {
			alert(`Could not open project: ${e.message}`);
		}
	}

	openSvg(text, fileName) {
		try {
			this.load(importSvgProject(text, fileName));
		} catch (e) {
			alert(`Could not import SVG: ${e.message}`);
		}
	}

	async openFile() {
		if (!platform.hasFiles) {
			document.getElementById('openFileInput').click();
			return;
		}
		try {
			const entry = await platform.pickFile();
			if (entry) await this.openEntries([entry]);
		} catch (e) {
			alert(`Could not open the file: ${e.message}`);
		}
	}

	async openFolder() {
		if (!platform.hasFiles) {
			document.getElementById('openFolderInput').click();
			return;
		}
		try {
			const folder = await platform.pickFolder();
			if (!folder) return;
			this.folder = folder;
			const entries = await platform.readFolder(folder, EXTENSIONS);
			if (entries.length === 0) alert('This folder has no .json, .spark or .svg animations yet. Save puts new animations here.');
			await this.openEntries(entries);
			this.store();
		} catch (e) {
			alert(`Could not open the folder: ${e.message}`);
		}
	}

	/** Desktop: the last project folder opens again, with the files as they are on disk now. */
	async reopenFolder() {
		try {
			await this.openEntries(await platform.readFolder(this.folder, EXTENSIONS), { activate: false });
		} catch (e) {
			console.warn('Documents.reopenFolder(): the folder is gone', e);
			this.folder = null;
			this.store();
		}
	}

	/** Every animation becomes a tab. Open files are refreshed from disk, unless they have unsaved changes. */
	async openEntries(entries, { activate = true } = {}) {
		const failed = [];
		const start = this.list.find((d) => d.untouched);
		let first = null;
		entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
		for (const { name, handle, text } of entries) {
			const isSvg = SVG_FILE.test(name);
			try {
				const json = isSvg ? null : JSON.parse(text);
				const open = handle && await this.findOpen(handle);
				if (open) {
					if (json?.layers && open.handle && !open.dirty) this.refresh(open, normalizeProject(json));
					first ??= open.id;
					continue;
				}
				// SVG and v1 files are converted, so saving must not overwrite the original.
				const project = isSvg ? importSvgProject(text, name) : normalizeProject(json);
				const doc = this.add(project, { handle: json?.layers ? handle : null, source: handle });
				first ??= doc.id;
			} catch (e) {
				failed.push(name);
			}
		}
		if (first && (activate || start)) this.activate(first);
		if (first && start) this.remove(start.id);
		this.store();
		this.render();
		if (first && entries.length === 1 && activate) this.storeRecent();
		if (failed.length && activate) alert(`Not a Spark animation, skipped: ${failed.join(', ')}`);
	}

	refresh(doc, project) {
		if (doc.id === this.activeId) this.stash();
		if (JSON.stringify(project) === JSON.stringify(doc.project)) return;
		Object.assign(doc, { project, undoStack: [], redoStack: [], currentFrame: 1, selectedLayerId: null, stored: false });
		if (doc.id === this.activeId) new Model().setState(doc);
	}

	async findOpen(handle) {
		for (const doc of this.list) {
			for (const known of [doc.handle, doc.source]) {
				if (known && await platform.isSame(known, handle)) return doc;
			}
		}
		return null;
	}

	// ____________________________________ save ____________________________________

	/** Save to the opened file, else to the project folder, else as a new file. */
	async save() {
		this.stash();
		const doc = this.active();
		const name = `${doc.project.exportName || 'spark-project'}.json`;
		try {
			let handle = doc.handle;
			if (!handle && this.folder) {
				if (await platform.fileIn(this.folder, name) && !confirm(`${name} already exists in this folder. Replace it?`)) return;
				handle = await platform.fileIn(this.folder, name, true);
			}
			if (!handle && platform.isDesktop) return await this.saveAs();
			await this.write(doc, handle, name);
		} catch (e) {
			alert(`Could not save the file: ${e.message}`);
		}
	}

	/** Save under a new name; the tab continues with the new file. */
	async saveAs() {
		this.stash();
		const doc = this.active();
		const suggestedName = this.name(doc).replace(/\.[^.]+$/, '.json');
		try {
			if (platform.hasFiles) {
				const handle = await platform.pickSaveFile(suggestedName);
				if (handle) await this.write(doc, handle, suggestedName);
				return;
			}
			const name = await ask('Save as', suggestedName);
			if (!name) return;
			doc.project.exportName = name.replace(/\.json$/i, '').replace(/[\\/:*?"<>|]/g, '-');
			await this.write(doc, null, `${doc.project.exportName}.json`);
			new Model().notify('structure');
		} catch (e) {
			alert(`Could not save the file: ${e.message}`);
		}
	}

	/** Write to the file, or download it when there is no file to write to. */
	async write(doc, handle, name) {
		const text = JSON.stringify(doc.project, null, 2);
		if (handle && await platform.write(handle, text)) doc.handle = handle;
		else download(new Blob([text], { type: 'application/json' }), name);
		doc.dirty = false;
		doc.stored = false;
		this.store();
		this.render();
	}
}
