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
