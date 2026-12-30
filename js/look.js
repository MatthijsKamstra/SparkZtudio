/** Light or dark, and the optional app look (css/app-theme.css). */
export function initLook() {
	const root = document.documentElement;
	const icon = document.getElementById('darkModeIcon');
	const setTheme = (theme) => {
		root.setAttribute('data-bs-theme', theme);
		icon.className = `bi bi-${theme === 'dark' ? 'sun' : 'moon'}-fill`;
	};
	setTheme(localStorage.getItem('sparkTheme') || 'light');
	document.getElementById('darkModeToggle').addEventListener('click', () => {
		setTheme(root.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark');
		localStorage.setItem('sparkTheme', root.getAttribute('data-bs-theme'));
	});

	// Without the <link> in index.html the app runs in plain Bootstrap.
	const appLook = document.getElementById('appTheme');
	if (!appLook) return;
	appLook.disabled = localStorage.getItem('sparkAppTheme') === 'off';
	document.getElementById('toggleAppTheme').addEventListener('click', (e) => {
		e.preventDefault();
		appLook.disabled = !appLook.disabled;
		localStorage.setItem('sparkAppTheme', appLook.disabled ? 'off' : 'on');
	});
}
