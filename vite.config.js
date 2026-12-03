import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';

const require = createRequire(import.meta.url);
const shim = (file) => fileURLToPath(new URL(`./src/lib/${file}`, import.meta.url));

// emojilib maps each emoji to search keywords, the first being its name
// (`red_heart`): build just the name → emoji table that :shortcodes: use
function emojiTable() {
	const id = 'virtual:emoji-table';
	return {
		name: 'emoji-table',
		resolveId: (source) => (source === id ? '\0' + id : undefined),
		load(moduleId) {
			if (moduleId !== '\0' + id) return;
			const table = new Map();
			for (const [char, [name]] of Object.entries(require('emojilib'))) {
				// A few newer names have spaces ("disguised face")
				const code = name.replaceAll(' ', '_');
				if (!table.has(code)) table.set(code, char);
			}
			return `export default new Map(${JSON.stringify([...table])});`;
		}
	};
}

export default {
	plugins: [sveltekit({ adapter: adapter() }), emojiTable()],
	resolve: {
		alias: {
			// @markmap/parse reads front matter with `yaml`; reuse the app's smaller js-yaml
			yaml: shim('yaml-shim.js')
		}
	}
};
