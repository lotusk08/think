// Serves the static app (build/) and a remote MCP server at /mcp so Claude can
// make and read mind maps. /mcp is open until the MCP_TOKEN secret is set or a key
// is made from IO (mcp-keys.js); then it needs "Authorization: Bearer <key>".
import { hubKeys, mcpCaller } from "./mcp-keys.js";
import { serveMcp } from "./mcp-rpc.js";
import { INSTRUCTIONS, mindmapTools } from "./mindmap.js";

export { McpKeys } from "./mcp-keys.js";

// Plan's MCP reaches these tools over a service binding to this entrypoint, which
// nothing outside the account can call; x-plan-scope says whether plan's caller may change things.
export const PlanMcp = {
	fetch(request) {
		const write = request.headers.get("x-plan-scope") === "write";
		const tools = mindmapTools(new URL(request.url).origin).filter((tool) => write || tool.annotations?.readOnlyHint);
		return serveMcp(request, { name: "think", version: "1.0.0", instructions: INSTRUCTIONS, tools });
	},
};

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
