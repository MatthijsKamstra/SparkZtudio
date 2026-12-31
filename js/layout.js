const STORAGE_KEY = 'sparkLayout';

/** Resizable panels; the sizes are remembered. */
export class Layout {

	init() {
		this.main = document.getElementById('mainWrapper');
		this.timeline = document.getElementById('timelineWrapper');
		this.sizes = {
			tools: document.getElementById('toolsWrapper').offsetWidth,
			properties: document.getElementById('propertiesWrapper').offsetWidth,
			timeline: this.timeline.offsetHeight,
		};
		try {
			Object.assign(this.sizes, JSON.parse(localStorage.getItem(STORAGE_KEY)));
		} catch (e) { /* unreadable: keep the defaults */ }

		this.bind('resizer1', (e) => { this.sizes.tools = e.clientX; });
		this.bind('resizer2', (e) => { this.sizes.properties = window.innerWidth - e.clientX; });
		this.bind('resizer3', (e) => { this.sizes.timeline = window.innerHeight - e.clientY; });
		this.apply();
	}

	bind(id, resize) {
		const bar = document.getElementById(id);
		bar.addEventListener('pointerdown', (e) => {
			e.preventDefault();
			bar.setPointerCapture(e.pointerId);
		});
		bar.addEventListener('pointermove', (e) => {
			if (!bar.hasPointerCapture(e.pointerId)) return;
			resize(e);
			this.apply();
		});
		bar.addEventListener('pointerup', () => localStorage.setItem(STORAGE_KEY, JSON.stringify(this.sizes)));
	}

	/** Always leave room for the stage, also when the window is smaller than last time. */
	apply() {
		const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || min));
		const tools = clamp(this.sizes.tools, 65, 200);
		const properties = clamp(this.sizes.properties, 180, Math.max(180, window.innerWidth / 2));
		this.main.style.gridTemplateColumns = `${tools}px 5px 1fr 5px ${properties}px`;
		this.timeline.style.height = `${clamp(this.sizes.timeline, 120, window.innerHeight * 0.4)}px`;
	}
}
