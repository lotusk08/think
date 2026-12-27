// node --test worker/ (what the page and the MCP tools share about links, and Save to IO)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as app from "../src/lib/link.js";
import { saveToIo } from "../src/lib/io.js";
import * as mcp from "./mindmap.js";

const map = "---\nmw: 300\n---\n# Kế hoạch\n## Mục tiêu #1 & 50%\n- [a](https://b.c/?d=1&e=%2F)";

for (const [name, { decodeHash }] of Object.entries({ app, mcp })) {
	test(`${name}: a link reads back the same, its # escaped by a phone or not`, () => {
		const hash = encodeURI(map);
		assert.equal(decodeHash(hash), map);
		assert.equal(decodeHash(hash.replaceAll("#", "%23")), map);
		assert.equal(decodeHash(encodeURIComponent(map)), map);
	});

	test(`${name}: a stray % still decodes what it can`, () => {
		assert.equal(decodeHash("%23 50% done%20now"), "# 50% done now");
	});
}

test("tells a map's hash from an anchor", () => {
	for (const hash of [encodeURI(map), "%23%20Title", "- a", "https://example.com/map.md"]) assert.equal(app.isMapHash(hash), true, hash);
	for (const hash of ["", "section", "part-2"]) assert.equal(app.isMapHash(hash), false, hash);
});

test("Save to IO sends only the newest file when pressed again before saving", () => {
	const sent = [];
	const win = { postMessage: (message) => sent.push(message.text) };
	globalThis.window = Object.assign(new EventTarget(), { open: () => win });
	const ready = () => Object.assign(new Event("message"), { origin: "https://io.stevehoang.com", source: win, data: { type: "io-ready" } });
	saveToIo("think", { text: "old" });
	window.dispatchEvent(ready());
	saveToIo("think", { text: "new" });
	window.dispatchEvent(ready());
	delete globalThis.window;
	assert.deepEqual(sent, ["old", "new"]);
});
