/**
 * Zoom a range `[min, max]` about its centre by `factor`: in with a factor below 1 (e.g. 0.5
 * halves it), or out with one above 1. Along a logarithmic axis (`log`), the range is in actual
 * units, but is zoomed in log units. With `full`, the range of the whole plot, the zoomed range
 * is kept within it, and `null` is returned rather than a range that would be at least as big,
 * i.e. when the zoom should rather be reset.
 */
export function zoomRange(range, factor, full = null, log = false) {
  const to = log ? Math.log10 : (v) => v;
  const from = log ? (v) => 10 ** v : (v) => v;
  const [min, max] = range.map(to);
  const half = ((max - min) * factor) / 2;
  let centre = (min + max) / 2;
  if (full) {
    const [fullMin, fullMax] = full.map(to);
    if (2 * half >= fullMax - fullMin) return null;
    centre = Math.min(Math.max(centre, fullMin + half), fullMax - half);
  }
  return [from(centre - half), from(centre + half)];
}
