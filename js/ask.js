/** Ask for one line of text; null when cancelled. Electron has no window.prompt(). */
export function ask(question, value = '') {
	const dialog = document.getElementById('askDialog');
	const input = dialog.querySelector('input');
	dialog.querySelector('label').textContent = question;
	input.value = value;
	dialog.returnValue = '';
	dialog.querySelector('#askCancel').onclick = () => dialog.close();
	dialog.showModal();
	input.select();
	return new Promise((resolve) => {
		dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok' ? input.value.trim() || null : null), { once: true });
	});
}
