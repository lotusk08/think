<script>
	import { onDestroy } from 'svelte';
	import { findPath, walkTree } from '@markmap/core';
	import { parse } from '@markmap/parse';
	import { mathContent, remarkMath } from '@markmap/plugin-math';
	import { builtinThemes, classicTheme, defaultContentPlugins, escapeXml, toSVGString, tokensToCSS } from '@markmap/render';
	import { Markmap } from '@markmap/view';
	import { saveAs } from './saveAs.js';
	import { createIconContent, iconStylesheet } from './icons.js';
	import { remarkInlineHtml } from './markdown.js';
	import { motionMs } from './motion.js';
	import { exportRequest, markdownSource, show } from './stores.js';

	export let source;
	export let title;
	export let theme;
	export let maxWidth;
	export let colorFreezeLevel;
	export let initialExpandLevel;
	export let curves;
	export let focusOnBranch;
	export let automaticResize;

	$: mapTitle = String(title || 'Mindmap');
	// Names the exported files and the PDF
	$: fileName = toFileName(mapTitle);

	// Characters filesystems reject become spaces; capped at 100 characters
	function toFileName(text) {
		const name = text
			.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
			.replace(/\s+/g, ' ')
			.replace(/^[\s.]+|[\s.]+$/g, '');
		return [...name].slice(0, 100).join('').trim() || 'Mindmap';
	}
	const isMobile = typeof navigator !== 'undefined' &&
		/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
	const isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().includes('MAC');
	// The `r` key and the mobile double tap override the header's automaticResize
	// (kept apart from the prop, which the page re-sends on every edit); on
	// mobile it starts off
	let resizeOverride = isMobile ? false : undefined;
	const autoResize = () => resizeOverride ?? automaticResize;

	let mindmap; // the <svg>
	let mm; // the Markmap instance
	let mapRoot; // the tree on show, for the HTML export
	let optionsKey;
	let updating = false;
	let lastTapTime = 0;
	let fitTimer;

	const PARSE_PLUGINS = [remarkMath, remarkInlineHtml];
	const CONTENT_PLUGINS = [...defaultContentPlugins, mathContent, createIconContent()];
	const DURATION = 300;

	// Branch colors are the app's CSS variables, so the map follows the light/dark
	// theme, and prints in the light one, without being drawn again
	const BRANCH_COLORS = Array.from({ length: 8 }, (_, i) => `var(--mindmap-branch-${i})`);

	// Theme tokens taken from the app; the theme's dark tokens (links, code, marks)
	// apply in dark mode, on screen only like the app's own dark palette
	const APP_TOKENS = {
		'mm-text': 'var(--text-color)',
		'mm-bg': 'var(--bg-color)',
		'mm-toggle-bg': 'var(--bg-color)',
		'mm-code-bg': 'var(--mindmap-code-bg)',
		'mm-code-text': 'var(--mindmap-code-color)'
	};

	const isLevel = (value) => Number.isInteger(value) && value >= 0;

	// Self-contained: the HTML export embeds its source
	function createMapTheme(themes, fallback, { name, color, colorDepth, straight }) {
		const base = Object.hasOwn(themes, name) ? themes[name] : fallback;
		const mapTheme = base.configure ? base.configure({ color, colorDepth }) : base;
		if (!straight) return mapTheme;
		// Elbow lines through the middle of each gap instead of curves
		const elbow = (from, to) => from.side === 'left' || from.side === 'right'
			? `M${from.x},${from.y}H${(from.x + to.x) / 2}V${to.y}H${to.x}`
			: `M${from.x},${from.y}V${(from.y + to.y) / 2}H${to.x}V${to.y}`;
		return {
			...mapTheme,
			edge: {
				render: (from, to, ctx) => mapTheme.edge.render(from, to, ctx)
					.map((p) => (p.kind === 'path' ? { ...p, d: elbow(from, to) } : p))
			}
		};
	}

	function themeSettings(color) {
		return {
			name: theme,
			color,
			colorDepth: isLevel(colorFreezeLevel) ? colorFreezeLevel : 0,
			straight: curves === false
		};
	}

	$: darkTokens = (Object.hasOwn(builtinThemes, theme) ? builtinThemes[theme] : classicTheme).darkTokens ?? {};
	$: tokenCSS = `#markmap{${tokensToCSS(APP_TOKENS)}}
		@media screen{[data-theme="dark"] #markmap{${tokensToCSS(
			Object.fromEntries(Object.entries(darkTokens).filter(([key]) => !(key in APP_TOKENS)))
		)}}}`;

	function viewOptions() {
		return {
			theme: createMapTheme(builtinThemes, classicTheme, themeSettings(BRANCH_COLORS)),
			plugins: CONTENT_PLUGINS,
			wrapWidth: Number(maxWidth) > 0 ? Number(maxWidth) : 0,
			// initialExpandLevel counted the root as level 1, foldLevel counts it as 0
			foldLevel: isLevel(initialExpandLevel) ? Math.max(initialExpandLevel - 1, 0) : undefined,
			duration: motionMs(DURATION)
		};
	}

	function render() {
		if (!mindmap) return;
		const { root } = parse(source, { plugins: PARSE_PLUGINS });
		mapRoot = root;
		// Replacing options restyles the whole map: only when they changed
		const key = JSON.stringify([theme, maxWidth, colorFreezeLevel, initialExpandLevel, curves]);
		const options = key === optionsKey ? undefined : viewOptions();
		optionsKey = key;

		// Edits show up at once so the map never lags behind the editor; folding
		// and refitting animate
		updating = true;
		try {
			if (!mm) {
				mm = Markmap.create(mindmap, root, { ...options, duration: 0 });
				// Images and formulas lay the map out again once loaded; so do folds
				mm.on('render', () => {
					if (!updating) fitSoon();
				});
			} else {
				if (options) {
					mm.setTree(root, { ...options, duration: 0 });
				} else {
					mm.options.duration = 0;
					mm.setTree(root);
				}
				if (autoResize()) mm.fit();
			}
		} finally {
			if (mm) mm.options.duration = motionMs(DURATION);
			updating = false;
		}
	}

	$: if (mindmap) render(source, theme, maxWidth, colorFreezeLevel, initialExpandLevel, curves);

	onDestroy(() => {
		clearTimeout(fitTimer);
		mm?.destroy();
	});

	// Refits after folds, the `r` toggle and window resizes (debounced)
	function fitSoon() {
		if (!autoResize() || !mm) return;
		clearTimeout(fitTimer);
		fitTimer = setTimeout(() => mm.fit(), 50);
	}

	function toggleAutomaticResize() {
		resizeOverride = !autoResize();
		fitSoon();
	}

	function handleDoubleTap(event) {
		if (!isMobile) return false;
		const now = Date.now();
		const tapLength = now - lastTapTime;
		lastTapTime = now;
		if (tapLength > 0 && tapLength < 500) {
			event.preventDefault();
			toggleAutomaticResize();
			return true;
		}
		return false;
	}

	// Opens a folded branch and folds everything else under its parent; an open
	// branch just folds
	function focusBranch(id) {
		const parent = findPath(mm.tree, id)?.at(-2);
		if (!parent || !mm.foldedIds.has(id)) {
			mm.toggle(id);
			return;
		}
		const folded = new Set(mm.foldedIds);
		walkTree(parent, (node) => {
			if (node !== parent && node.children.length) folded.add(node.id);
		});
		folded.delete(id);
		mm.setFoldedIds(folded);
	}

	// Runs before markmap's own click handling, which skips handled clicks
	function handleClick(event) {
		if (handleDoubleTap(event) || !mm) return;
		// Command key on Mac, Alt key on Windows/Linux
		const modifierKeyPressed = isMac ? event.metaKey : event.altKey;
		if (!modifierKeyPressed && !focusOnBranch) return;
		const target = mm.hitAt(...mm.layoutPoint(event.clientX, event.clientY));
		if (target?.kind !== 'toggle') return;
		event.preventDefault();
		focusBranch(target.nodeId);
	}

	function handleKeydown(event) {
		if (!$show && event.key === 'r' && !event.metaKey && !event.ctrlKey && !event.altKey) {
			toggleAutomaticResize();
		}
	}

	// Resolves the app's CSS variables in exported markup with the light palette
	// (exports, like paper, are light)
	function withLightColors(markup) {
		const root = document.documentElement;
		const current = root.getAttribute('data-theme');
		root.setAttribute('data-theme', 'light');
		const style = getComputedStyle(root);
		const resolved = markup.replace(/var\((--[\w-]+)\)/g, (match, name) => style.getPropertyValue(name).trim() || match);
		if (current) root.setAttribute('data-theme', current);
		return resolved;
	}

	// The Font Awesome stylesheet, when the map shows icons
	const iconsStylesheet = (root) => (contains(root, ['icon']) ? iconStylesheet() : undefined);

	function createSVG() {
		const svg = toSVGString(mm.result, { padding: 20 });
		const icons = iconsStylesheet(mapRoot);
		const meta = `<title>${escapeXml(mapTitle)}</title><desc>${escapeXml($markdownSource)}</desc>` +
			(icons ? `<style>@import url("${escapeXml(icons)}");</style>` : '');
		return withLightColors(svg.replace(/<svg\b[^>]*>/, (tag) => tag + meta));
	}

	// Data inside a <script> must not be able to close it; source positions are
	// only useful to an editor
	function toScriptJSON(value) {
		return JSON.stringify(value, (key, item) => (key === 'position' ? undefined : item)).replace(/</g, '\\u003c');
	}

	// Whether the map's labels or notes hold nodes of these types
	function contains(root, types) {
		let found = false;
		const visit = (node) => {
			if (types.includes(node.type)) found = true;
			node.children?.forEach(visit);
		};
		walkTree(root, (node) => {
			node.content.forEach(visit);
			node.notes.forEach((note) => visit(note.block));
		});
		return found;
	}

	// An interactive page that loads markmap from a CDN and shows the map as drawn here
	function createHTML() {
		const settings = themeSettings(JSON.parse(withLightColors(JSON.stringify(BRANCH_COLORS))));
		const { wrapWidth, foldLevel } = viewOptions();
		const icons = iconsStylesheet(mapRoot);
		const cdn = (name) => `https://cdn.jsdelivr.net/npm/@markmap/${name}@1/+esm`;
		return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>${escapeXml(mapTitle)}</title>${icons ? `
	<link rel="stylesheet" href="${escapeXml(icons)}">` : ''}
	<style>
		html, body { height: 100%; margin: 0; }
		body { background: #fff; }
		@media (prefers-color-scheme: dark) { body { background: #1e1e1e; } }
		#markmap { display: block; width: 100%; height: 100%; }
	</style>
</head>
<body>
	<svg id="markmap"><desc>${escapeXml($markdownSource)}</desc></svg>
	<script type="module">
		import { Markmap } from ${JSON.stringify(cdn('view'))};
		import { builtinThemes, classicTheme, defaultContentPlugins } from ${JSON.stringify(cdn('render'))};
		const createMapTheme = ${createMapTheme.toString()};
		const root = ${toScriptJSON(mapRoot)};
		const plugins = [...defaultContentPlugins];
		if (${contains(mapRoot, ['inlineMath', 'math'])}) plugins.push((await import(${JSON.stringify(cdn('plugin-math'))})).mathContent);
${icons ? `		plugins.push((${createIconContent.toString()})());
` : ''}		Markmap.create(document.getElementById("markmap"), root, {
			theme: createMapTheme(builtinThemes, classicTheme, ${toScriptJSON(settings)}),
			plugins,
			wrapWidth: ${toScriptJSON(wrapWidth)},
			foldLevel: ${toScriptJSON(foldLevel ?? null)} ?? undefined,
			colorScheme: "auto",
			duration: ${DURATION}
		});
	<\/script>
</body>
</html>`;
	}

	const fileExports = {
		svg: () => saveAs(new Blob([createSVG()], { type: 'image/svg+xml' }), `${fileName}.svg`),
		html: () => saveAs(new Blob([createHTML()], { type: 'text/html;charset=utf-8' }), `${fileName}.html`)
	};

	$: if ($exportRequest) {
		const kind = $exportRequest;
		exportRequest.set(null);
		if (mm?.result) fileExports[kind]();
	}

	// Print / Save as PDF (from the menu or Cmd/Ctrl+P): fit the whole map on one
	// page, oriented to suit its shape, then put the view back as it was
	let printState;

	function handleBeforePrint() {
		// Already laid out for print (beforeprint can fire again before afterprint)
		if (!mm?.result || printState) return;
		const group = mm.backend.root;
		const { x, y, width, height } = mm.result.bounds;
		const margin = 20;
		const pageStyle = document.createElement('style');
		pageStyle.textContent = `@page { size: ${width >= height ? 'landscape' : 'portrait'}; margin: 10mm; }`;
		document.head.append(pageStyle);
		printState = { transform: group.getAttribute('transform'), documentTitle: document.title, pageStyle };

		group.removeAttribute('transform');
		mindmap.setAttribute('viewBox', `${x - margin} ${y - margin} ${width + 2 * margin} ${height + 2 * margin}`);
		// Browsers name the PDF after the page title
		document.title = fileName;
	}

	function handleAfterPrint() {
		if (!printState) return;
		const { transform, documentTitle, pageStyle } = printState;
		if (transform) mm.backend.root.setAttribute('transform', transform);
		mindmap.removeAttribute('viewBox');
		document.title = documentTitle;
		pageStyle.remove();
		printState = undefined;
	}
</script>

<svelte:window on:keydown={handleKeydown} on:resize={fitSoon} on:beforeprint={handleBeforePrint} on:afterprint={handleAfterPrint} />

<svelte:head>
	{@html `<style>${tokenCSS}</style>`}
</svelte:head>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<svg id="markmap" bind:this={mindmap} xmlns="http://www.w3.org/2000/svg"
	role="presentation"
	style="width:100%; height:100%; overflow: visible;" on:click={handleClick}>
	<title>{mapTitle}</title>
</svg>
<style>
	svg {
		z-index: 0;
		position: absolute;
		top: 0;
		left: 0;
		overflow: visible;
	}
</style>
