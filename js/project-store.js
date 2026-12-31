const DB_NAME = 'SparkZtudio';
const STORE = 'projects';
const OLD_PREFIX = 'SparkZtudio-'; // localStorage keys of older versions

/** Project storage in IndexedDB: localStorage (about 5 MB) is too small for embedded photos. */
export class ProjectStore {

	constructor() {
		if (ProjectStore.instance) return ProjectStore.instance;
		ProjectStore.instance = this;
		this.warned = false;
	}

	open() {
		this.db ??= new Promise((resolve, reject) => {
			const request = indexedDB.open(DB_NAME, 1);
			request.onupgradeneeded = () => request.result.createObjectStore(STORE);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		return this.db;
	}

	async get(key) {
		try {
			const db = await this.open();
			const value = await new Promise((resolve, reject) => {
				const request = db.transaction(STORE).objectStore(STORE).get(key);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			if (value !== undefined) return value;
		} catch (e) {
			console.error('ProjectStore.get(): IndexedDB failed', e);
		}
		try {
			return JSON.parse(localStorage.getItem(OLD_PREFIX + key));
		} catch (e) {
			return null;
		}
	}

	async write(action) {
		const db = await this.open();
		await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE, 'readwrite');
			action(tx.objectStore(STORE));
			tx.oncomplete = resolve;
			tx.onerror = tx.onabort = () => reject(tx.error);
		});
	}

	async remove(key) {
		await this.write((store) => store.delete(key)).catch((e) => console.error('ProjectStore.remove() failed', e));
	}

	async set(key, value) {
		try {
			await this.write((store) => store.put(value, key));
			localStorage.removeItem(OLD_PREFIX + key);
		} catch (e) {
			console.error('ProjectStore.set(): IndexedDB failed', e);
			if (!this.warned) alert('Spark could not autosave this project. Use File > Save to keep your work.');
			this.warned = true;
		}
	}
}
