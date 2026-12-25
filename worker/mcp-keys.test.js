// node --test worker/
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./index.js";
import { McpKeys, verifyKeyTicket } from "./mcp-keys.js";

const SECRET = "a-test-secret-that-is-long-enough-for-hub";
let n = 0;

function world(extra = {}) {
	const map = new Map();
	const storage = {
		get: async (key) => map.get(key),
		put: async (key, value) => void map.set(key, structuredClone(value)),
		delete: async (key) => map.delete(key),
		list: async ({ prefix }) => new Map([...map].filter(([key]) => key.startsWith(prefix))),
	};
	const book = new McpKeys({ storage });
	return {
		ASSETS: { fetch: async () => new Response("app") },
		HUB_SECRET: SECRET,
		MCP_KEYS: { idFromName: () => "main", get: () => book },
		...extra,
	};
}

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function ticket(kind = "k1", app = "think", secret = SECRET) {
	const body = `${kind}.${app}.${Date.now() + 60_000}.nonce-${String(++n).padStart(12, "0")}`;
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
	return `${body}.${b64url(new Uint8Array(sig))}`;
}

async function hub(env, path, { method = "GET", body, kind } = {}) {
	const res = await worker.fetch(
		new Request(`https://think.test${path}`, {
			method,
			headers: { authorization: `Hub ${await ticket(kind)}`, "content-type": "application/json" },
			body: body ? JSON.stringify(body) : undefined,
		}),
		env,
	);
	return { status: res.status, body: await res.json() };
}

async function mcp(env, token) {
	const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
	if (token) headers.authorization = `Bearer ${token}`;
	const res = await worker.fetch(
		new Request("https://think.test/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) }),
		env,
	);
	return res.status;
}

test("stays open until the first key, then takes only live keys", async () => {
	const env = world();
	assert.equal(await mcp(env), 200);
	const made = await hub(env, "/api/hub/keys", { method: "POST", body: { name: "Claude" } });
	assert.equal(made.status, 201);
	assert.match(made.body.token, /^think_key_/);
	assert.equal(made.body.key.name, "Claude");
	assert.equal(await mcp(env), 401);
	assert.equal(await mcp(env, "think_key_nope"), 401);
	assert.equal(await mcp(env, made.body.token), 200);
	const listed = await hub(env, "/api/hub/keys");
	assert.deepEqual(listed.body.scopes, ["write"]);
	assert.ok(!JSON.stringify(listed.body).includes(made.body.token));
	assert.ok(listed.body.keys[0].lastUsedAt > 0);
	assert.equal((await hub(env, "/api/hub/keys/revoke", { method: "POST", body: { id: made.body.key.id } })).status, 200);
	assert.equal(await mcp(env, made.body.token), 401);
});

test("keeps the shared token working and listed", async () => {
	const env = world({ MCP_TOKEN: "shared-token-123456" });
	assert.equal(await mcp(env), 401);
	assert.equal(await mcp(env, "shared-token-123456"), 200);
	assert.equal((await hub(env, "/api/hub/keys")).body.keys[0].id, "shared");
});

test("takes only a fresh key ticket for this app", async () => {
	const env = world();
	assert.equal((await hub(env, "/api/hub/keys", { kind: "s1" })).status, 401);
	assert.equal(await verifyKeyTicket(SECRET, "think", await ticket("k1", "plan")), null);
	assert.equal(await verifyKeyTicket(SECRET, "think", await ticket("k1", "think", SECRET + "x")), null);
	const once = await ticket();
	const call = () => worker.fetch(new Request("https://think.test/api/hub/keys", { headers: { authorization: `Hub ${once}` } }), env);
	assert.equal((await call()).status, 200);
	assert.equal((await call()).status, 401);
});
