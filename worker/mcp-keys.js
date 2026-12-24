/**
 * Keys for /mcp, made and revoked from IO's Setup › MCP keys with a one-time "k1" hub ticket
 * signed with HUB_SECRET. Each key is kept only as a SHA-256 hash in the McpKeys Durable Object,
 * shows when it was last used and is revoked on its own. /mcp stays open until the first key is
 * made or MCP_TOKEN is set; the shared MCP_TOKEN keeps working while it is set.
 *
 *   GET  /api/hub/keys               the keys, never their tokens
 *   POST /api/hub/keys {name, scope} a new key; its token is answered once
 *   POST /api/hub/keys/revoke {id}   revoke one
 */
const USE_STAMP_MS = 5 * 60_000;
const TICKET_MS = 60_000;
const MAX_LIVE = 50;
function reply(status, body) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json",
			"cache-control": "no-store",
		},
	});
}
export class McpKeys {
	store;
	constructor(state) {
		this.store = state.storage;
	}
	async fetch(request) {
		const ask = await request.json();
		const now = Number(ask.now);
		const text = (name) => (typeof ask[name] === "string" ? ask[name] : "");
		switch (new URL(request.url).pathname) {
			case "/check":
				return reply(200, await this.check(text("hash"), now));
			case "/list":
				return reply(200, await this.list());
			case "/make":
				return reply(200, await this.make(text("id"), text("name"), ask.scope === "read" ? "read" : "write", text("hash"), now));
			case "/revoke":
				return reply(200, await this.revoke(text("id"), now));
			case "/nonce":
				return reply(200, await this.useNonce(text("nonce"), Number(ask.expires), now));
			default:
				return reply(404, null);
		}
	}
	async check(hash, now) {
		const closed = (await this.store.get("closed")) === true;
		const id = hash ? await this.store.get(`hash:${hash}`) : undefined;
		const row = id ? await this.store.get(`key:${id}`) : undefined;
		if (!row || row.revokedAt !== null) return { closed, caller: null };
		if (!row.lastUsedAt || now - row.lastUsedAt > USE_STAMP_MS) {
			await this.store.put(`key:${row.id}`, { ...row, lastUsedAt: now });
		}
		return {
			closed,
			caller: { id: row.id, name: row.name, write: row.scope === "write" },
		};
	}
	async list() {
		const rows = [...(await this.store.list({ prefix: "key:" })).values()];
		return rows
			.sort((a, b) => Number(a.revokedAt !== null) - Number(b.revokedAt !== null) || (b.createdAt ?? 0) - (a.createdAt ?? 0))
			.map((row) => {
				const { hash, ...view } = row;
				void hash;
				return view;
			});
	}
	async make(id, name, scope, hash, now) {
		const live = (await this.list()).filter((row) => row.revokedAt === null).length;
		if (live >= MAX_LIVE || !id || !hash) return null;
		const row = {
			id,
			kind: "key",
			name,
			scope,
			hash,
			createdAt: now,
			lastUsedAt: null,
			revokedAt: null,
		};
		await this.store.put(`key:${id}`, row);
		await this.store.put(`hash:${hash}`, id);
		await this.store.put("closed", true);
		return {
			id,
			kind: "key",
			name,
			scope,
			createdAt: now,
			lastUsedAt: null,
			revokedAt: null,
		};
	}
	async revoke(id, now) {
		const row = await this.store.get(`key:${id}`);
		if (!row || row.revokedAt !== null) return false;
		await this.store.put(`key:${id}`, { ...row, revokedAt: now });
		await this.store.delete(`hash:${row.hash}`);
		return true;
	}
	async useNonce(nonce, expires, now) {
		for (const [key, until] of await this.store.list({
			prefix: "nonce:",
		})) {
			if (until < now) await this.store.delete(key);
		}
		if (!nonce || (await this.store.get(`nonce:${nonce}`)) !== undefined) return false;
		await this.store.put(`nonce:${nonce}`, expires);
		return true;
	}
}
const encoder = new TextEncoder();
function b64url(bytes) {
	let text = "";
	for (const byte of bytes) text += String.fromCharCode(byte);
	return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(text) {
	if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
	try {
		const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
		const out = new Uint8Array(raw.length);
		for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
		return out;
	} catch {
		return null;
	}
}
async function hashToken(token) {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sameSecret(a, b) {
	const [left, right] = await Promise.all([hashToken(a), hashToken(b)]);
	let differences = 0;
	for (let i = 0; i < left.length; i++) differences |= left.charCodeAt(i) ^ right.charCodeAt(i);
	return differences === 0;
}
export async function verifyKeyTicket(secret, app, token, now = Date.now()) {
	if (!secret || secret.length < 32 || token.length > 256) return null;
	const parts = token.split(".");
	if (parts.length !== 5) return null;
	const [kind, owner, exp, nonce, sigText] = parts;
	if (kind !== "k1" || owner !== app || !/^[0-9]{13}$/.test(exp)) return null;
	const expires = Number(exp);
	if (expires <= now || expires > now + 2 * TICKET_MS) return null;
	if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce)) return null;
	const sig = fromB64url(sigText);
	if (!sig || sig.length !== 32) return null;
	const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
	const ok = await crypto.subtle.verify("HMAC", key, sig, encoder.encode(`${kind}.${owner}.${exp}.${nonce}`));
	return ok ? { nonce, expires } : null;
}
async function ask(env, path, body) {
	const book = env.MCP_KEYS.get(env.MCP_KEYS.idFromName("main"));
	const res = await book.fetch(
		new Request(`https://keys${path}`, {
			method: "POST",
			body: JSON.stringify(body),
		}),
	);
	return await res.json();
}
function bearerOf(request) {
	const header = request.headers.get("authorization") ?? "";
	return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}
/** Who may use /mcp: the shared MCP_TOKEN, a live key, or anyone ("open") before the first key. */
export async function mcpCaller(request, env, now = Date.now()) {
	const token = bearerOf(request);
	const shared = (env.MCP_TOKEN ?? "").trim();
	if (shared && token && (await sameSecret(shared, token))) return { id: "shared", name: "", write: true };
	if (!env.MCP_KEYS) return shared ? null : "open";
	const { closed, caller } = await ask(env, "/check", {
		hash: token ? await hashToken(token) : "",
		now,
	});
	if (caller) return caller;
	return shared || closed ? null : "open";
}
const cleanName = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 60) : "");
/** The /api/hub/keys routes, or null for any other path. */
export async function hubKeys(request, env, app, scopes) {
	const path = new URL(request.url).pathname;
	if (path !== "/api/hub/keys" && path !== "/api/hub/keys/revoke") return null;
	const header = request.headers.get("authorization") ?? "";
	const now = Date.now();
	const ticket = header.startsWith("Hub ") ? await verifyKeyTicket(env.HUB_SECRET, app, header.slice(4), now) : null;
	if (!ticket || !env.MCP_KEYS || !(await ask(env, "/nonce", { ...ticket, now }))) {
		return reply(401, { error: "Not allowed." });
	}
	if (request.method === "GET" && path === "/api/hub/keys") {
		const rows = await ask(env, "/list", { now });
		const shared = (env.MCP_TOKEN ?? "").trim()
			? [
					{
						id: "shared",
						kind: "shared",
						name: "Shared token (MCP_TOKEN)",
						scope: "write",
						createdAt: null,
						lastUsedAt: null,
						revokedAt: null,
					},
				]
			: [];
		return reply(200, { v: 1, app, scopes, keys: [...shared, ...rows] });
	}
	if (request.method !== "POST") return reply(405, { error: "Use GET or POST." });
	const body = await request.json().catch(() => ({}));
	if (path === "/api/hub/keys/revoke") {
		if (body.id === "shared") {
			return reply(400, {
				error: "The shared token is a Worker secret: remove MCP_TOKEN with wrangler to turn it off.",
			});
		}
		const done = await ask(env, "/revoke", {
			id: typeof body.id === "string" ? body.id : "",
			now,
		});
		return done ? reply(200, { ok: true }) : reply(404, { error: "No live key with that id." });
	}
	const name = cleanName(body.name);
	if (!name)
		return reply(400, {
			error: "Name the AI app this key is for, like ChatGPT or Cursor.",
		});
	const scope = body.scope === "read" && scopes.includes("read") ? "read" : (scopes.at(-1) ?? "write");
	const token = `${app}_key_${b64url(crypto.getRandomValues(new Uint8Array(32)))}`;
	const id = `k_${b64url(crypto.getRandomValues(new Uint8Array(12)))}`;
	const key = await ask(env, "/make", {
		id,
		name,
		scope,
		hash: await hashToken(token),
		now,
	});
	if (!key)
		return reply(400, {
			error: "There are 50 keys already. Revoke one you no longer use.",
		});
	return reply(201, { key, token });
}
