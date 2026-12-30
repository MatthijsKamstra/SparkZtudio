import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session } from 'electron';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Files } from './files.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ORIGIN = 'app://spark';
const PUBLIC = /^\/(index\.html|(css|js|vendor)\/.+)$/; // what the window may load from this folder
const ANIMATIONS = [{ name: 'Spark animation', extensions: ['json', 'spark'] }];

// ES modules, IndexedDB and WebCodecs need a real, secure origin; file:// is not one.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const files = new Files(path.join(app.getPath('userData'), 'chosen-files.json'));
let win = null;

function serveApp() {
	protocol.handle('app', (request) => {
		const { host, pathname } = new URL(request.url);
		const name = path.posix.normalize(pathname === '/' ? '/index.html' : decodeURIComponent(pathname));
		if (host !== 'spark' || !PUBLIC.test(name)) return new Response('Not found', { status: 404 });
		return net.fetch(pathToFileURL(path.join(ROOT, name)).href);
	});
}

/** File dialogs, plus the functions of Files that the window may call. */
const api = {
	async pickFile() {
		const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: ANIMATIONS });
		return filePaths[0] ? files.read(await files.choose(filePaths[0])) : null;
	},
	async pickFolder() {
		const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
		return filePaths[0] ? files.choose(filePaths[0]) : null;
	},
	async pickSaveFile(suggestedName) {
		const { filePath } = await dialog.showSaveDialog(win, { defaultPath: suggestedName, filters: ANIMATIONS });
		return filePath ? files.choose(filePath) : null;
	},
	readFolder: (...args) => files.readFolder(...args),
	fileIn: (...args) => files.fileIn(...args),
	write: (...args) => files.write(...args),
};

ipcMain.handle('spark:files', async (event, name, ...args) => {
	if (!event.senderFrame?.url.startsWith(`${ORIGIN}/`) || !Object.hasOwn(api, name)) return { error: 'Not allowed.' };
	try {
		return { result: await api[name](...args) };
	} catch (e) {
		return { error: e.message };
	}
});

/** File, Edit and so on are in the window itself; this adds only what the system expects. */
function buildMenu() {
	Menu.setApplicationMenu(Menu.buildFromTemplate([
		...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
		{ label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
		{ label: 'Window', submenu: [{ role: 'minimize' }, { role: 'togglefullscreen' }, { role: 'reload' }, { role: 'toggleDevTools' }] },
	]));
}

function createWindow() {
	win = new BrowserWindow({
		width: 1440,
		height: 900,
		minWidth: 900,
		minHeight: 600,
		autoHideMenuBar: true,
		webPreferences: { preload: path.join(ROOT, 'electron', 'preload.cjs') },
	});
	win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
	win.webContents.on('will-navigate', (e) => { if (!e.url.startsWith(`${ORIGIN}/`)) e.preventDefault(); });
	win.on('closed', () => { win = null; });
	return win.loadURL(`${ORIGIN}/`);
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
	if (win?.isMinimized()) win.restore();
	win?.focus();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!win && app.isReady()) createWindow(); });

app.whenReady().then(async () => {
	await files.init();
	serveApp();
	session.defaultSession.setPermissionRequestHandler((contents, permission, allow) => allow(false));
	buildMenu();
	await createWindow();
});
