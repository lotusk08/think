// Serves the static app (build/) and a remote MCP server at /mcp so Claude can
// make and read mind maps. /mcp is open until the MCP_TOKEN secret is set or a key
// is made from IO (mcp-keys.js); then it needs "Authorization: Bearer <key>".
import { hubKeys, mcpCaller } from "./mcp-keys.js";
import { serveMcp } from "./mcp-rpc.js";
import { INSTRUCTIONS, mindmapTools } from "./mindmap.js";

export { McpKeys } from "./mcp-keys.js";

export async function handleMcp(request, env) {
	if (!(await mcpCaller(request, env))) {
		return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": "Bearer" } });
	}
	const tools = mindmapTools(new URL(request.url).origin);
	return serveMcp(request, { name: "think", version: "1.0.0", instructions: INSTRUCTIONS, tools });
}

export default {
	async fetch(request, env) {
		if (new URL(request.url).pathname === "/mcp") return handleMcp(request, env);
		const keys = await hubKeys(request, env, "think", ["write"]);
		if (keys) return keys;
		return env.ASSETS.fetch(request);
	},
};
