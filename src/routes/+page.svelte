<script>
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { browser } from '$app/env';
	import { goto } from '$app/navigation';
	import { emojify, upgradeEmojiCodes } from '../lib/emoji.js';
	import Menu from '../lib/Menu.svelte';
	import Editor from '../lib/Editor.svelte';
	import Mindmap from '../lib/Mindmap.svelte';
	import { initialDemoContent, defaultTemplate } from '../lib/content.js';
	import { markdownSource, notify } from '../lib/stores.js';
	import { parseOptions } from '../lib/options.js';
	import { replaceMarkdown } from '../lib/markdown.js';
	import { isDocumentLink, isMapHash, readLinkedMap } from '../lib/link.js';
	import { installHub } from '../lib/hub-apps.js';

	// Counts the maps opened from the URL
	let mapsFromURL = 0;
	// The last of them as it came, to tell whether it has been edited since
	let openedMap;

	// Don't flash the demo map while a map given in the URL loads
	const hash = browser ? location.hash.slice(1) : '';
	if (hash) {
		markdownSource.set('');
	}

	onMount(async () => {
		installHub('think');
		if (hash && !(await openLinkedMap(hash))) {
			markdownSource.set(initialDemoContent);
		}
	});

	async function openLinkedMap(hash) {
		try {
			// Maps from before the emojilib upgrade get today's shortcodes
			openedMap = upgradeEmojiCodes(await readLinkedMap(hash));
		} catch (error) {
			console.error('Could not load the map:', error);
			notify("Couldn't load the map");
			return false;
		}
		markdownSource.set(openedMap);
		// A map written in the URL now lives in the editor: drop it from the address
		// bar (left as is if the router doesn't know the path, e.g. /index.html)
		if (!isDocumentLink(hash)) setURL(location.pathname + location.search);
		mapsFromURL += 1;
		return true;
	}

	const setURL = (url) => goto(url, { shallow: true, replace: true }).catch(() => {});

	// A link opened while the app is already on screen only changes the hash: nothing reloads
	function handleHashChange(event) {
		const next = location.hash.slice(1);
		if (!isMapHash(next)) return;
		const isUntouched = [openedMap, initialDemoContent, defaultTemplate].includes(get(markdownSource));
		if (isUntouched || confirm('Open the map in this link? It replaces the one on screen.')) {
			openLinkedMap(next);
		} else {
			setURL(event.oldURL);
		}
	}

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

<svelte:window on:hashchange={handleHashChange} />

<Menu {showMenu} {disableWarningMessage} />

<main>
	<Editor />
	<!-- Recreated once a map from the URL is in, so it is laid out and fitted afresh -->
	{#key mapsFromURL}
		<Mindmap source={mindmapSource} {...mindmapOptions} />
	{/key}
</main>

<style>
	:global(body) {
		overflow:hidden;
	}
</style>
