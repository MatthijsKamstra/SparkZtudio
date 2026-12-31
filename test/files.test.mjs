import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Files } from '../electron/files.js';

let root, folder, files;
const handle = (...parts) => ({ path: path.join(root, ...parts) });

before(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'spark-'));
	await mkdir(path.join(root, 'project', 'sub'), { recursive: true });
	for (const name of ['project/a.json', 'project/b.SVG', 'project/notes.txt', 'project/sub/c.json', 'secret.json']) {
		await writeFile(path.join(root, name), name);
	}
	files = new Files(path.join(root, 'state', 'chosen.json'));
	await files.init();
	folder = await files.choose(path.join(root, 'project'));
});
after(() => rm(root, { recursive: true }));

test('reads only the animations directly in the chosen folder', async () => {
	const entries = await files.readFolder(folder, ['json', 'svg']);
	assert.deepEqual(entries.map((e) => [e.name, e.text]).sort(), [['a.json', 'project/a.json'], ['b.SVG', 'project/b.SVG']]);
});

test('refuses everything the user did not choose', async () => {
	await assert.rejects(files.read(handle('secret.json')), /no access/);
	await assert.rejects(files.read(handle('project', '..', 'secret.json')), /no access/);
	await assert.rejects(files.write(handle('project', 'sub', 'c.json'), ''), /no access/);
	await assert.rejects(files.fileIn(folder, '../secret.json', true), /not a valid file name/);
	await assert.rejects(files.write(handle('project', 'b.SVG'), ''), /only saves/);
	await assert.rejects(files.read(null), /no access/);
});

test('creates and overwrites files in the chosen folder', async () => {
	assert.equal(await files.fileIn(folder, 'new.json'), null);
	assert.equal(await files.write(await files.fileIn(folder, 'new.json', true), 'x'), true);
	assert.equal(await readFile(path.join(root, 'project', 'new.json'), 'utf8'), 'x');
});

test('remembers the chosen folder after a restart', async () => {
	const again = new Files(files.stateFile);
	await again.init();
	assert.equal((await again.read(handle('project', 'a.json'))).text, 'project/a.json');
});
