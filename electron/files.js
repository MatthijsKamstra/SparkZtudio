import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const KEEP = 200; // chosen files and folders to remember

/**
 * File access for the editor: only files and folders the user chose in a dialog, remembered in `stateFile`.
 * Handles are { name, path }, so they can cross to the window and be stored there.
 */
export class Files {

	chosen = [];

	constructor(stateFile) {
		this.stateFile = stateFile;
	}

	async init() {
		const list = await readFile(this.stateFile, 'utf8').then(JSON.parse).catch(() => []);
		if (Array.isArray(list)) this.chosen = list.filter((p) => typeof p === 'string');
	}

	/** Remember a path from a dialog and return its handle. */
	async choose(filePath) {
		this.chosen = [...this.chosen.filter((p) => p !== filePath), filePath].slice(-KEEP);
		await mkdir(path.dirname(this.stateFile), { recursive: true });
		await writeFile(this.stateFile, JSON.stringify(this.chosen));
		return toHandle(filePath);
	}

	/** The path of a handle; throws unless the user chose it, or the folder directly around it. */
	check(handle) {
		const filePath = path.resolve(String(handle?.path));
		if (!this.chosen.includes(filePath) && !this.chosen.includes(path.dirname(filePath))) {
			throw new Error('Spark has no access to this file. Open it or its folder again.');
		}
		return filePath;
	}

	async read(handle) {
		const filePath = this.check(handle);
		return { name: path.basename(filePath), handle: toHandle(filePath), text: await readFile(filePath, 'utf8') };
	}

	async readFolder(folder, extensions) {
		const dir = this.check(folder);
		const names = (await readdir(dir, { withFileTypes: true }))
			.filter((e) => e.isFile() && extensions.includes(e.name.split('.').pop().toLowerCase()))
			.map((e) => e.name);
		return Promise.all(names.map((name) => this.read(toHandle(path.join(dir, name)))));
	}

	/** Handle of a file in the folder; without `create` null when it does not exist. */
	async fileIn(folder, name, create = false) {
		const dir = this.check(folder);
		const filePath = path.join(dir, name);
		if (path.dirname(filePath) !== dir) throw new Error(`"${name}" is not a valid file name.`);
		const exists = await stat(filePath).then(() => true, () => false);
		return exists || create ? toHandle(filePath) : null;
	}

	async write(handle, text) {
		const filePath = this.check(handle);
		if (!/\.(json|spark)$/i.test(filePath)) throw new Error('Spark only saves .json and .spark files.');
		await writeFile(filePath, text);
		return true;
	}
}

function toHandle(filePath) {
	return { name: path.basename(filePath), path: filePath };
}
