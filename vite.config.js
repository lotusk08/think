import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';

const require = createRequire(import.meta.url);
const shim = (file) => fileURLToPath(new URL(`./src/lib/${file}`, import.meta.url));

// The :shortcode: tables, built from emojilib so its keywords stay out of the bundle:
// - emojis: name → emoji. emojilib 4 lists keywords per emoji, the first being its
//   name (`red_heart`)
// - legacyNames: emojilib 2 name → current name (`heart` → `red_heart`), so maps
//   written before the upgrade keep working. A name both versions use keeps its
//   current meaning.
function emojiTables() {
	const id = 'virtual:emoji-table';
	// Versions differ on the variation selector (❤ vs ❤️)
	const bare = (char) => char.replace(/️/g, '');
	return {
		name: 'emoji-table',
		resolveId: (source) => (source === id ? '\0' + id : undefined),
		load(moduleId) {
			if (moduleId !== '\0' + id) return;
			const emojis = new Map();
			const nameOf = new Map();
			for (const [char, [name]] of Object.entries(require('emojilib'))) {
				// A few newer names have spaces ("disguised face")
				const code = name.replaceAll(' ', '_');
				if (!emojis.has(code)) emojis.set(code, char);
				if (!nameOf.has(bare(char))) nameOf.set(bare(char), code);
			}
			const legacyNames = new Map();
			for (const [name, { char }] of Object.entries(require('emojilib-v2').lib)) {
				const current = char && nameOf.get(bare(char));
				if (current && !emojis.has(name)) legacyNames.set(name, current);
			}
			return `export const emojis = new Map(${JSON.stringify([...emojis])});
export const legacyNames = new Map(${JSON.stringify([...legacyNames])});`;
		}
	};
}

export default {
	plugins: [sveltekit({ adapter: adapter() }), emojiTables()],
	resolve: {
		alias: {
			// @markmap/parse reads front matter with `yaml`; reuse the app's smaller js-yaml
			yaml: shim('yaml-shim.js')
		}
	}
};
