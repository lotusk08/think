// MCP tools for Think tree: Claude writes a mind map in Markdown and gets back a
// link that opens it in the app, or reads the Markdown back out of a map's link.
// Maps live in the browser, so the link (or a hosted Markdown document) is how a
// map travels between Claude and the app.
import { ToolError } from "./mcp-rpc.js";

const MAX_MARKDOWN = 100_000;
const MAX_FETCH = 1_000_000;

export const SYNTAX = `Think tree draws a mind map from Markdown (markmap):
- "# Title" is the root; "## Branch", "### Sub-branch"… or nested "- " bullets (two spaces per level) make the branches.
- Inline: **bold**, _italic_, [link](https://…), ![](image URL), \`code\`, ==highlight==, ~~strike~~, $math$, and \\\\ or <br> to break a long branch onto two lines.
- Add <!--fold--> at the end of a line to fold its sub-branches by default. :emoji_name: inserts an emoji (e.g. :red_heart:); <i class="fas fa-star"></i> inserts a Font Awesome icon (fas, far or fab).
- A paragraph, table or code block under a branch becomes its notes.
- Optional YAML header between --- lines: mw: 300 (max branch width), colorFreezeLevel: 2, theme: classic|cards|minimal, curves: false, title: My title, initialExpandLevel: 1, focusOnBranch: true.
Keep branch text short (a few words); put detail in sub-branches or notes.`;

export const INSTRUCTIONS = `Think tree (think.stevehoang.com) is Steve's mind-map app. Mind maps are kept in the user's browser, not on a server, so a map travels as a link. Use make_mind_map to turn an outline into a link that opens the map in the app, and read_mind_map when the user shares a Think tree link and wants you to work with that map. Give the user the link as a clickable link.\n\n${SYNTAX}`;

// The part after # of a Think tree link, or the text itself when it has no #
function hashOf(link) {
	const at = link.indexOf("#");
	return at === -1 ? link : link.slice(at + 1);
}

// Same decoding as the app: decodeURIComponent, then whatever escapes can be decoded
export function decodeHash(hash) {
	try {
		return decodeURIComponent(hash);
	} catch {
		return hash.replace(/(?:%[\da-f]{2})+/gi, (escapes) => {
			try {
				return decodeURIComponent(escapes);
			} catch {
				return escapes.replace(/%[0-7][\da-f]/gi, decodeURIComponent);
			}
		});
	}
}

// Raw Markdown address of a hosted document (as the app's link.js, without the CORS proxy)
export function rawURL(url) {
	if (url.startsWith("https://github.com")) {
		return url.replace("https://github.com", "https://raw.githubusercontent.com").replace("/blob/", "/");
	}
	if (url.startsWith("https://codimd") || url.startsWith("https://pad.numerique.gouv.fr/") || url.includes("hedgedoc") || url.includes("digipage")) {
		const bare = url.replace("?edit", "").replace("?both", "").replace("?view", "").replace(/#$/, "").replace(/\/$/, "");
		return bare.includes("download") ? bare : bare + "/download";
	}
	if (url.includes("framapad") && !url.endsWith("/export/txt")) {
		return url.replace(/\?.*/, "") + "/export/txt";
	}
	return url;
}

async function fetchDocument(url) {
	let address;
	try {
		address = new URL(rawURL(url));
	} catch {
		throw new ToolError(`Not a valid address: ${url}`);
	}
	if (address.protocol !== "https:" && address.protocol !== "http:") {
		throw new ToolError("Only http and https documents can be read.");
	}
	const response = await fetch(address, { headers: { accept: "text/markdown, text/plain, */*" }, redirect: "follow" });
	if (!response.ok) throw new ToolError(`${url}: HTTP ${response.status}`);
	const text = await response.text();
	if (text.length > MAX_FETCH) throw new ToolError("That document is too large to read as a mind map.");
	return text;
}

export function mindmapTools(origin) {
	const app = origin.replace(/\/+$/, "") + "/";
	return [
		{
			name: "make_mind_map",
			title: "Make a mind map link",
			description: `Turn Markdown into a Think tree link that opens it as a mind map in the app. Nothing is stored: the whole map is in the link.\n\n${SYNTAX}`,
			inputSchema: {
				type: "object",
				properties: { markdown: { type: "string", description: "The mind map in Markdown, e.g. \"# Topic\\n## Branch\\n- Leaf\"." } },
				required: ["markdown"],
				additionalProperties: false,
			},
			annotations: { readOnlyHint: true, openWorldHint: false },
			async run({ markdown }) {
				if (typeof markdown !== "string" || !markdown.trim()) throw new ToolError("markdown is empty.");
				if (markdown.length > MAX_MARKDOWN) throw new ToolError("This map is too large for a link (max 100,000 characters). Split it into smaller maps.");
				const link = app + "#" + encodeURI(markdown);
				return { link, characters: markdown.length, branches: (markdown.match(/^\s*(?:#{1,6}\s|[-*+]\s)/gm) ?? []).length };
			},
		},
		{
			name: "read_mind_map",
			title: "Read a mind map link",
			description: "Read the Markdown of a Think tree map from its link (https://think.stevehoang.com/#…). A link to a hosted Markdown document (GitHub, HedgeDoc, CodiMD, Framapad or any public URL) is fetched.",
			inputSchema: {
				type: "object",
				properties: { link: { type: "string", description: "A Think tree link, or the part after its #." } },
				required: ["link"],
				additionalProperties: false,
			},
			annotations: { readOnlyHint: true, openWorldHint: true },
			async run({ link }) {
				if (typeof link !== "string" || !link.trim()) throw new ToolError("link is empty.");
				const hash = hashOf(link.trim());
				if (!hash) throw new ToolError("That link carries no map: the map is the part after #.");
				if (hash.startsWith("http")) return { source: hash, markdown: await fetchDocument(hash) };
				return { markdown: decodeHash(hash) };
			},
		},
	];
}
