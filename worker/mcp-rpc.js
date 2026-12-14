// Minimal stateless MCP server (Streamable HTTP, JSON responses): initialize, ping, tools/list, tools/call.
class ToolError extends Error {
}
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_BODY = 4 * 1024 * 1024;
const reply = (id, result) => ({ jsonrpc: "2.0", id, result });
const error = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
function respond(body, status = 200, headers = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      ...body === null ? {} : { "content-type": "application/json" },
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      ...headers
    }
  });
}
function textOf(value) {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}
function missingArgument(tool, args) {
  const absent = (tool.inputSchema.required ?? []).filter((key) => args[key] === void 0 || args[key] === null);
  return absent.length ? `Missing ${absent.join(", ")}.` : null;
}
async function call(server, params) {
  const { name, arguments: raw } = params ?? {};
  const tool = server.tools.find((candidate) => candidate.name === name);
  if (!tool) {
    return null;
  }
  const args = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const missing = missingArgument(tool, args);
  if (missing) {
    return { isError: true, content: [{ type: "text", text: missing }] };
  }
  try {
    return { content: [{ type: "text", text: textOf(await tool.run(args)) }] };
  } catch (cause) {
    const message = cause instanceof ToolError || cause instanceof Error ? cause.message : String(cause);
    return { isError: true, content: [{ type: "text", text: message }] };
  }
}
async function answer(server, message) {
  if (!message || typeof message !== "object" || Array.isArray(message) || typeof message.method !== "string") {
    return error(null, -32600, "Invalid request.");
  }
  const notification = !("id" in message);
  const id = typeof message.id === "string" || typeof message.id === "number" ? message.id : null;
  if (notification) {
    return null;
  }
  switch (message.method) {
    case "initialize": {
      const asked = message.params?.protocolVersion;
      return reply(id, {
        protocolVersion: typeof asked === "string" && VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: server.name, version: server.version },
        instructions: server.instructions
      });
    }
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, {
        tools: server.tools.map(({ name, title, description, inputSchema, annotations }) => ({
          name,
          title,
          description,
          inputSchema,
          ...annotations ? { annotations: { title, ...annotations } } : {}
        }))
      });
    case "tools/call": {
      const result = await call(server, message.params);
      return result ? reply(id, result) : error(id, -32602, "Unknown tool.");
    }
    case "resources/list":
      return reply(id, { resources: [] });
    case "prompts/list":
      return reply(id, { prompts: [] });
    default:
      return error(id, -32601, `Method not found: ${message.method}`);
  }
}
function hostOf(origin) {
  try {
    return new URL(origin).hostname;
  } catch {
    return "";
  }
}
async function serveMcp(request, server) {
  const origin = request.headers.get("origin");
  if (origin) {
    if (hostOf(origin) !== new URL(request.url).hostname) {
      return respond(error(null, -32e3, "Cross-origin request refused."), 403);
    }
  }
  if (request.method !== "POST") {
    return respond(error(null, -32e3, "Use POST."), 405, { allow: "POST" });
  }
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY) {
    return respond(error(null, -32600, "Request too large."), 413);
  }
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) {
      return respond(error(null, -32600, "Request too large."), 413);
    }
    body = JSON.parse(text);
  } catch {
    return respond(error(null, -32700, "Parse error."), 400);
  }
  if (Array.isArray(body)) {
    const answers = (await Promise.all(body.map((message) => answer(server, message)))).filter((item) => item !== null);
    return answers.length ? respond(answers) : respond(null, 202);
  }
  const single = await answer(server, body);
  return single === null ? respond(null, 202) : respond(single);
}
function bearer(request) {
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}
export {
  ToolError,
  bearer,
  serveMcp
};
