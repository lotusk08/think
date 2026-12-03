import emojis from "virtual:emoji-table";

// Replaces :shortcodes: (emojilib names, e.g. :red_heart:) with their emoji
export function emojify(text) {
	return text.replace(/:[\w\-+]+:/g, (code) => emojis.get(code.slice(1, -1)) ?? code);
}
