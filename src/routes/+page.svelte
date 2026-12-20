<script>
	import { onMount } from 'svelte';
	import { browser } from '$app/env';
	import { goto } from '$app/navigation';
	import { emojify, upgradeEmojiCodes } from '../lib/emoji.js';
	import Menu from '../lib/Menu.svelte';
	import Editor from '../lib/Editor.svelte';
	import Mindmap from '../lib/Mindmap.svelte';
	import { initialDemoContent } from '../lib/content.js';
	import { markdownSource, notify } from '../lib/stores.js';
	import { parseOptions } from '../lib/options.js';
	import { replaceMarkdown } from '../lib/markdown.js';
	import { isDocumentLink, readLinkedMap } from '../lib/link.js';
	import { installHub } from '../lib/hub-apps.js';

	let mindmapFromURL = false;

	// Don't flash the demo map while a map given in the URL loads
	const hash = browser ? location.hash.slice(1) : '';
	if (hash) {
		markdownSource.set('');
	}

	onMount(async () => {
		installHub('think');
		if (!hash) return;
		try {
			// Maps from before the emojilib upgrade get today's shortcodes
			markdownSource.set(upgradeEmojiCodes(await readLinkedMap(hash)));
		} catch (error) {
			console.error('Could not load the map:', error);
			markdownSource.set(initialDemoContent);
			notify("Couldn't load the map");
			return;
		}
		// A map written in the URL now lives in the editor: drop it from the address
		// bar (left as is if the router doesn't know the path, e.g. /index.html)
		if (!isDocumentLink(hash)) {
			goto(location.pathname + location.search, { shallow: true, replace: true }).catch(() => {});
		}
		mindmapFromURL = true;
	});

	// A malformed header (e.g. while it is being typed) keeps the previous options
	let options = parseOptions('');
	$: options = parseOptions($markdownSource) ?? options;
	$: ({ showMenu, disableWarningMessage, ...mindmapOptions } = options);
	$: mindmapSource = replaceMarkdown(emojify($markdownSource));
</script>

<svelte:head>
	<!-- The tab follows the front matter `title:` -->
	<title>{options.title || 'Think tree'}</title>
</svelte:head>

<Menu {showMenu} {disableWarningMessage} />

<main>
	<Editor />
	<!-- Recreated once a map from the URL is in, so it is laid out and fitted afresh -->
	{#key mindmapFromURL}
		<Mindmap source={mindmapSource} {...mindmapOptions} />
	{/key}
</main>

<style>
	:global(body) {
		overflow:hidden;
	}
</style>
