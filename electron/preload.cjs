const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => async (...args) => {
	const { result, error } = await ipcRenderer.invoke('spark:files', name, ...args);
	if (error) throw new Error(error);
	return result;
};

// The same functions as the browser version in js/platform.js.
contextBridge.exposeInMainWorld('sparkDesktop', {
	isDesktop: true,
	hasFiles: true,
	pickFile: call('pickFile'),
	pickSaveFile: call('pickSaveFile'),
	pickFolder: call('pickFolder'),
	readFolder: call('readFolder'),
	fileIn: call('fileIn'),
	write: call('write'),
	isSame: (a, b) => a.path === b.path,
});
