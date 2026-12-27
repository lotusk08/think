<div id="abc">
  <ul align="center" style="list-style: none;">
	<summary>
	  <h1>Think tree</h1>
	</summary>
  </ul>
</div>

[![Think tree](think-tree-v1.0.0.webp)](https://think.stevehoang.com)

## Developing

Install

```bash
npm install

```

Start a development server:

```bash
npm run dev
```

Deploy

Pushes to the production branch deploy to Cloudflare Workers (configured in `wrangler.jsonc`). To deploy by hand:

```bash
npm run deploy:cloudflare
```

## Use with Claude (MCP)

The Worker serves a remote MCP server at `/mcp`, next to the app. Mind maps live in your browser, so the server never sees a saved map: it builds and reads share links instead.

1. In claude.ai or the Claude apps, go to **Customize › Connectors › Add custom connector**.
2. URL: `https://think.stevehoang.com/mcp`. No authentication is needed.

| Tool | What it does |
| - | - |
| `make_mind_map` | Turns Markdown headings and lists into a link that opens the map in Think tree |
| `read_mind_map` | Reads a Think tree link, or a raw Markdown URL (GitHub, CodiMD, HedgeDoc), and returns its Markdown |

To make the endpoint private, set a token: `npx wrangler secret put MCP_TOKEN`, then add it in the connector as **Authorization: Bearer** `<MCP_TOKEN>`. `npm test` runs the endpoint's tests.

plan's MCP (plan.stevehoang.com/mcp) offers these tools too, so an AI connected to plan can make and read maps without its own think connection. plan reaches them through a service binding to the `PlanMcp` entrypoint in `worker/index.js`, which nothing outside the Cloudflare account can call, so it needs no key here.
