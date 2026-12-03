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

// Reads the YAML front matter the same way markmap does: only at the very start.
// Returns null when it is malformed (e.g. while being typed), so callers can keep
// the previous options instead of flickering through the defaults.
function readFrontMatter(markdown) {
	if (!/^---\r?\n/.test(markdown)) return undefined;
	// An opened header that is not closed yet is still being typed
	const end = /\n---(?:\r?\n|$)/.exec(markdown);
	if (!end) return null;
	try {
		const data = parse(markdown.slice(4, end.index));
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
