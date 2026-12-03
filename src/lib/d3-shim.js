// Stand-in for the `d3` package (aliased in vite.config.js), re-exporting just
// what markmap-view imports. Since d3 7.9.2 its modules ship as single pre-bundled
// files that tree-shake poorly: importing d3-scale-chromatic for one palette
// would pull in all of its ~16 kB of color schemes.
export { max, min, minIndex } from "d3-array";
export { scaleOrdinal } from "d3-scale";
export { select } from "d3-selection";
export { linkHorizontal } from "d3-shape";
export { zoom, zoomIdentity, zoomTransform } from "d3-zoom";
// Adds selection.transition(), which markmap animates with
import "d3-transition";

// d3-scale-chromatic's schemeCategory10
export const schemeCategory10 = "1f77b4ff7f0e2ca02cd627289467bd8c564be377c27f7f7fbcbd2217becf"
	.match(/.{6}/g)
	.map((hex) => "#" + hex);
