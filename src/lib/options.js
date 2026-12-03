import { parse } from "./yaml-shim.js";

const DEFAULTS = {
	title: "", // unset: callers pick their own fallback
	theme: "classic", // markmap's: classic, cards or minimal
	maxWidth: 500,
	colorFreezeLevel: 0,
	initialExpandLevel: -1,
	curves: true,
	focusOnBranch: false,
	automaticResize: true,
	showMenu: true,
	disableWarningMessage: false
};

// Every key the YAML header understands (also highlighted by the editor)
export const OPTION_KEYS = [...Object.keys(DEFAULTS), "mw"];

// The YAML front matter, as markmap reads it: only at the very start, between
// two --- lines
const FRONT_MATTER = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/;

// Splits the front matter off the map. `header` is its YAML text, undefined when
// there is none, null when an opened one isn't closed yet (still being typed).
export function splitFrontMatter(markdown) {
	const match = FRONT_MATTER.exec(markdown);
	if (match) return { header: match[1] ?? "", body: markdown.slice(match[0].length) };
	return { header: /^---\r?\n/.test(markdown) ? null : undefined, body: markdown };
}

// Returns null when the header is malformed (e.g. while being typed), so callers
// can keep the previous options instead of flickering through the defaults.
function readFrontMatter(markdown) {
	const { header } = splitFrontMatter(markdown);
	if (header == null) return header;
	try {
		const data = parse(header);
		return data && typeof data === "object" && !Array.isArray(data) ? data : {};
	} catch (e) {
		console.error("Error parsing YAML:", e);
		return null;
	}
}

export function parseOptions(markdown) {
	const yaml = readFrontMatter(markdown);
	if (yaml === null) return null;

	const options = {};
	for (const key in DEFAULTS) options[key] = yaml?.[key] ?? DEFAULTS[key];
	options.maxWidth = yaml?.maxWidth ?? yaml?.mw ?? DEFAULTS.maxWidth;
	return options;
}
