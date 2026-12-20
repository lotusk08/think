// Svelte action: calls `handler` when the user clicks outside the element and
// outside anything matching the `ignore` selector. A click must start outside too,
// and drags (panning the map, selecting text past the element's edge) don't count.
export function clickOutside(node, options) {
	let { handler, ignore } = options;
	let start;

	const isOutside = (target) => !node.contains(target) && !(ignore && target.closest?.(ignore));

	function onPointerDown(event) {
		start = isOutside(event.target) ? { x: event.clientX, y: event.clientY } : undefined;
	}

	function onClick(event) {
		const from = start;
		start = undefined;
		// Keyboard "clicks" have no pointerdown: they never count
		if (!from || !isOutside(event.target)) return;
		if (Math.hypot(event.clientX - from.x, event.clientY - from.y) < 5) handler(event);
	}

	// Capture phase: still seen when the map stops a click from bubbling
	window.addEventListener("pointerdown", onPointerDown, true);
	window.addEventListener("click", onClick, true);
	return {
		update(next) {
			({ handler, ignore } = next);
		},
		destroy() {
			window.removeEventListener("pointerdown", onPointerDown, true);
			window.removeEventListener("click", onClick, true);
		}
	};
}
