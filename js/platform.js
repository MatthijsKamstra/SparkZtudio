// The only difference between Spark online and Spark on the desktop: how files are reached.
// Electron provides the same functions as `window.sparkDesktop` (electron/preload.cjs).
// A handle is opaque to the rest of the app; only `name` is used, and it can be kept in IndexedDB.

const JSON_TYPE = [{ description: 'Spark animation', accept: { 'application/json': ['.json', '.spark'] } }];

/** Null when the user cancels a file dialog. */
async function picked(dialog) {
	try {
		return await dialog;
	} catch (e) {
		if (e.name === 'AbortError') return null;
		throw e;
	}
}

async function mayWrite(handle) {
	return await handle.requestPermission({ mode: 'readwrite' }) === 'granted';
}

async function entry(handle) {
	return { name: handle.name, handle, text: await (await handle.getFile()).text() };
}

/** Browser: File System Access API (Chrome, Edge). Elsewhere files are uploaded and downloaded. */
const web = {
	isDesktop: false,
	hasFiles: 'showDirectoryPicker' in window,

	async pickFile() {
		const handles = await picked(window.showOpenFilePicker({ types: JSON_TYPE }));
		return handles && entry(handles[0]);
	},

	pickSaveFile(suggestedName) {
		return picked(window.showSaveFilePicker({ suggestedName, types: JSON_TYPE }));
	},

	pickFolder() {
		return picked(window.showDirectoryPicker({ mode: 'readwrite' }));
	},

	/** Files directly inside the folder with one of the extensions (lower case, no dot): [{ name, handle, text }]. */
	async readFolder(folder, extensions) {
		const entries = [];
		for await (const handle of folder.values()) {
			if (handle.kind === 'file' && extensions.includes(handle.name.split('.').pop().toLowerCase())) entries.push(await entry(handle));
		}
		return entries;
	},

	/** Handle of a file in the folder; without `create` null when it does not exist. */
	async fileIn(folder, name, create = false) {
		if (create && !await mayWrite(folder)) return null;
		return folder.getFileHandle(name, { create }).catch((e) => {
			if (e.name === 'NotFoundError') return null;
			throw e;
		});
	},

	/** False without permission. */
	async write(handle, text) {
		if (!await mayWrite(handle)) return false;
		const stream = await handle.createWritable();
		await stream.write(text);
		await stream.close();
		return true;
	},

	isSame: (a, b) => a.isSameEntry(b),
};

export const platform = window.sparkDesktop ?? web;

/** Browsers save to the download folder; the desktop app asks where. */
export function download(blob, fileName) {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = fileName;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
