// Rewrites the app's Markdown dialect into what markmap renders. markmap drops raw
// HTML (except sized <img> tags and magic comments), so line breaks are written as
// <br> and turned into real breaks by remarkBreaks below.
export function replaceMarkdown(md) {
	// The YAML header holds the app's options, read by options.js. Left in, markmap
	// would also make its `title:` the root, above the map's own # heading.
	md = md.replace(/^---\r?\n[\s\S]*?\n---(?:\r?\n|$)/, "");
	// \\ is a shortcut for <br>, except inside `\\`
	md = md.replace(/`\\\\`/g, "`@anti_slash@anti_slash`");
	md = md.replace(/\\\\/g, "<br>");
	md = md.replace(/@anti_slash/g, "\\");
	// Images: the height can be given in the alt text, e.g. ![h-50](url)
	md = md.replace(/!\[h-(\d+)\]\((.*?)\)/g, '<img src="$2" height="$1">');
	// <!--fold--> magic comment
	md = md.replace(/([^`])<!--fold-->/g, "$1<!-- markmap: fold -->");
	return md;
}

const isBreak = (node) => node.type === "html" && /^<br\s*\/?>$/i.test(node.value);

// remark plugin: <br> tags become line breaks inside labels (headings included,
// where Markdown has no line break syntax of its own)
export function remarkBreaks() {
	const visit = (node) => {
		if (!node.children) return;
		node.children = node.children.map((child) => (isBreak(child) ? { type: "break" } : child));
		node.children.forEach(visit);
	};
	return visit;
}

export function escapeHtml(text) {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
