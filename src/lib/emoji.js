import { emojis, legacyNames } from "virtual:emoji-table";

// An :emoji_name: shortcode (emojilib names, e.g. :red_heart:)
export const EMOJI_CODE = /:([\w+-]+):/g;

// Names from before emojilib 4 (e.g. heart) map to the current ones
const currentName = (name) => (emojis.has(name) ? name : legacyNames.get(name));

// Rewrites old shortcodes in the current format: :heart: → :red_heart:
export function upgradeEmojiCodes(text) {
	return text.replace(EMOJI_CODE, (code, name) => {
		const current = currentName(name);
		return current ? `:${current}:` : code;
	});
}

// Replaces shortcodes, old or current, with their emoji
export function emojify(text) {
	return text.replace(EMOJI_CODE, (code, name) => emojis.get(currentName(name)) ?? code);
}
