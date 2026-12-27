// A map travels after the # of the page URL: its Markdown, or a link to a hosted
// Markdown document
const CORS_PROXY = "https://corsproxy.io/?url=";

export const isDocumentLink = (hash) => hash.startsWith("http");

// Whether a hash holds a map or a document link, rather than an anchor (#section)
// followed inside a map: Markdown that makes a map has a heading, a list or a header
export const isMapHash = (hash) => isDocumentLink(hash) || /^\s*(?:#|[-*+] |---)|\n/.test(decodeHash(hash));

// Link that opens this map
export function shareLink(markdown) {
	return location.origin + location.pathname + "#" + encodeURI(markdown);
}

// The Markdown of the map a hash carries; rejects when its document can't be fetched
export async function readLinkedMap(hash) {
	if (!isDocumentLink(hash)) return decodeHash(hash);
	const response = await fetch(toFetchableURL(hash));
	if (!response.ok) throw new Error(`${hash}: HTTP ${response.status}`);
	return response.text();
}

// Every escape is decoded, %23 too: phones and chat apps write a link's second # that
// way. Hand-edited links can hold a stray %: then decode what can be
export function decodeHash(hash) {
	try {
		return decodeURIComponent(hash);
	} catch {
		return hash.replace(/(?:%[\da-f]{2})+/gi, (escapes) => {
			try {
				return decodeURIComponent(escapes);
			} catch {
				// A cut-off character: still decode the ASCII ones around it
				return escapes.replace(/%[0-7][\da-f]/gi, decodeURIComponent);
			}
		});
	}
}

// Turns a link to a hosted document into a URL its raw Markdown can be fetched from:
// known hosts expose a raw/export endpoint, anything else goes through a CORS proxy.
function toFetchableURL(url) {
	// GitHub
	if (url.startsWith("https://github.com")) {
		return url.replace("https://github.com", "https://raw.githubusercontent.com").replace("/blob/", "/");
	}
	// CodiMD / HedgeDoc / Digipage
	if (url.startsWith("https://codimd") || url.startsWith("https://pad.numerique.gouv.fr/") || url.includes("hedgedoc") || url.includes("digipage")) {
		url = url.replace("?edit", "").replace("?both", "").replace("?view", "").replace(/#$/, "").replace(/\/$/, "");
		return url.includes("download") ? url : url + "/download";
	}
	// Framapad
	if (url.includes("framapad") && !url.endsWith("/export/txt")) {
		return url.replace(/\?.*/, "") + "/export/txt";
	}
	return CORS_PROXY + url;
}
