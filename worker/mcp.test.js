// node --test worker/
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { PlanMcp } from "./index.js";

const env = { ASSETS: { fetch: async () => new Response("app") } };
let id = 0;

async function rpc(method, params, { token, target = env, origin } = {}) {
	const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
	if (token) headers.authorization = `Bearer ${token}`;
	if (origin) headers.origin = origin;
	const response = await worker.fetch(
		new Request("https://think.stevehoang.com/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) }),
		target,
	);
	return { status: response.status, body: response.status === 200 ? await response.json() : null };
}

async function tool(name, args) {
	const { body } = await rpc("tools/call", { name, arguments: args });
	return { error: Boolean(body.result.isError), text: body.result.content[0].text };
}

test("serves the app outside /mcp", async () => {
	const response = await worker.fetch(new Request("https://think.stevehoang.com/"), env);
	assert.equal(await response.text(), "app");
});

test("initializes and lists the tools", async () => {
	const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
	assert.equal(init.body.result.protocolVersion, "2025-06-18");
	assert.equal(init.body.result.serverInfo.name, "think");
	const list = await rpc("tools/list");
	assert.deepEqual(list.body.result.tools.map((t) => t.name), ["make_mind_map", "read_mind_map"]);
});

test("a map survives the round trip through its link", async () => {
	const markdown = "---\nmw: 300\n---\n# Kế hoạch 2027\n## Mục tiêu #1 & 50%\n- Tăng **doanh số** \\\\ quý 1";
	const made = JSON.parse((await tool("make_mind_map", { markdown })).text);
	assert.ok(made.link.startsWith("https://think.stevehoang.com/#"));
	assert.equal(made.branches, 3);
	const read = JSON.parse((await tool("read_mind_map", { link: made.link })).text);
	assert.equal(read.markdown, markdown);
});

test("refuses an empty map and a link with no map", async () => {
	assert.equal((await tool("make_mind_map", { markdown: "  " })).error, true);
	assert.equal((await tool("read_mind_map", { link: "https://think.stevehoang.com/#" })).error, true);
	assert.equal((await tool("make_mind_map", {})).error, true);
});

test("needs the token once MCP_TOKEN is set, and refuses other sites", async () => {
	const locked = { ...env, MCP_TOKEN: "s3cret" };
	assert.equal((await rpc("ping", undefined, { target: locked })).status, 401);
	assert.equal((await rpc("ping", undefined, { target: locked, token: "s3cret" })).status, 200);
	assert.equal((await rpc("ping", undefined, { origin: "https://evil.example" })).status, 403);
});

test("answers notifications with 202 and unknown methods with an error", async () => {
	const response = await worker.fetch(
		new Request("https://think.stevehoang.com/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }),
		env,
	);
	assert.equal(response.status, 202);
	assert.equal((await rpc("nope")).body.error.code, -32601);
});

test("plan's binding reaches the tools without a key, even after keys are made", async () => {
	const locked = { ...env, MCP_TOKEN: "s3cret" };
	const call = (body, scope) =>
		PlanMcp.fetch(
			new Request("https://think.stevehoang.com/mcp", {
				method: "POST",
				headers: { "content-type": "application/json", ...(scope ? { "x-plan-scope": scope } : {}) },
				body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
			}),
			locked,
		).then((r) => r.json());
	for (const scope of ["read", "write", undefined]) {
		const list = await call({ method: "tools/list" }, scope);
		assert.deepEqual(list.result.tools.map((t) => t.name), ["make_mind_map", "read_mind_map"]);
	}
	const made = await call({ method: "tools/call", params: { name: "make_mind_map", arguments: { markdown: "# A\n## B" } } }, "read");
	assert.ok(JSON.parse(made.result.content[0].text).link.startsWith("https://think.stevehoang.com/#"));
});
