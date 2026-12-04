// Font Awesome icons in labels, written as in HTML: <i class="fas fa-pen"></i>.
// markmap draws labels as SVG text, so an icon is drawn as its glyph in the Font
// Awesome font, which app.html loads for the menu.

// The Font Awesome stylesheet the page uses, for exports to load it too
export function iconStylesheet() {
	return document.querySelector('link[rel="stylesheet"][href*="font-awesome"]')?.href;
}

// markmap content plugin drawing `icon` nodes (see remarkInlineHtml). Self-contained:
// the HTML export embeds its source.
export function createIconContent() {
	const glyphs = new Map();
	// The icon's character and font, as the page's Font Awesome stylesheet defines them
	const glyphOf = (className) => {
		if (!glyphs.has(className)) {
			const probe = document.createElement('i');
			probe.className = className;
			probe.style.cssText = 'position:absolute;visibility:hidden';
			document.body.append(probe);
			const content = getComputedStyle(probe, '::before').content;
			const { fontFamily, fontWeight } = getComputedStyle(probe);
			probe.remove();
			glyphs.set(className, {
				// "\f304" → its character; "none" when the stylesheet isn't there
				value: /^(["'])(.*)\1$/s.exec(content)?.[2] ?? '',
				family: fontFamily,
				weight: Number(fontWeight) || 400
			});
		}
		return glyphs.get(className);
	};
	const resolve = (inline) => {
		if (inline.type === 'icon') return { ...inline, ...glyphOf(inline.className) };
		return inline.children ? { ...inline, children: inline.children.map(resolve) } : inline;
	};
	return {
		name: 'icon',
		transform: (content) => content.map(resolve),
		styles: {
			icon(inline, style, ctx) {
				const font = { family: inline.family, weight: inline.weight, style: 'normal' };
				const spec = `${font.weight} ${style.font.size}px ${font.family}`;
				if (!inline.value || document.fonts.check(spec, inline.value)) return { font };
				// Widths are cached per font: keep the icon out of sight in the label's
				// font until its own loads, then markmap measures and draws it again
				ctx.defer?.(document.fonts.load(spec, inline.value));
				return { fill: 'transparent' };
			}
		}
	};
}
