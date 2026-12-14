// Serves the static app (build/) and a remote MCP server at /mcp so Claude can
// make and read mind maps. /mcp is open unless the MCP_TOKEN secret is set; then
// it needs "Authorization: Bearer <MCP_TOKEN>".
import { bearer, serveMcp } from "./mcp-rpc.js";
import { INSTRUCTIONS, mindmapTools } from "./mindmap.js";

async function sameSecret(a, b) {
	const digest = async (value) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
	const [left, right] = await Promise.all([digest(a), digest(b)]);
	let differences = 0;
	for (let i = 0; i < left.length; i++) differences |= left[i] ^ right[i];
	return differences === 0;
}

export async function handleMcp(request, env) {
	const token = (env.MCP_TOKEN ?? "").trim();
	if (token && !(await sameSecret(token, bearer(request)))) {
		return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": "Bearer" } });
	}
	const tools = mindmapTools(new URL(request.url).origin);
	return serveMcp(request, { name: "think", version: "1.0.0", instructions: INSTRUCTIONS, tools });
}

export default {
	async fetch(request, env) {
		if (new URL(request.url).pathname === "/mcp") return handleMcp(request, env);
		return env.ASSETS.fetch(request);
	},
};
