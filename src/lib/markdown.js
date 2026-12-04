import { splitFrontMatter } from "./options.js";

// Rewrites the app's Markdown dialect into what markmap renders. markmap drops raw
// HTML (except sized <img> tags and magic comments), so line breaks are written as
// <br> and turned into real breaks by remarkInlineHtml below.
export function replaceMarkdown(md) {
	// The YAML header holds the app's options, read by options.js. Left in, markmap
	// would also make its `title:` the root, above the map's own # heading.
	md = splitFrontMatter(md).body;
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

const BREAK = /^<br\s*\/?>$/i;
const ICON = /^<i\b[^>]*\bclass=(["'])([^"']*\bfa-[^"']*)\1[^>]*>$/i;

// The inline HTML the app keeps, as nodes markmap can draw (it drops the rest):
// - <br> → a line break, also in headings, where Markdown has none of its own
// - <i class="fas fa-pen"></i> → a Font Awesome icon, drawn by icons.js
function fromHtml(node) {
	if (node.type !== "html") return node;
	if (BREAK.test(node.value)) return { type: "break" };
	const icon = ICON.exec(node.value);
	return icon ? { type: "icon", className: icon[2] } : node;
}

// remark plugin applying fromHtml through the whole document
export function remarkInlineHtml() {
	const visit = (node) => {
		if (!node.children) return;
		node.children = node.children.map(fromHtml);
		node.children.forEach(visit);
	};
	return visit;
}
