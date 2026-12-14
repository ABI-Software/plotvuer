/**
 * Helpers for reading the subset of a Plotly layout that the heatmap and the
 * @opencor/plot conversion understand.
 */

// Plotly's default colourway, so traces keep their familiar colours.
export const DEFAULT_COLORWAY = [
  '#1f77b4',
  '#ff7f0e',
  '#2ca02c',
  '#d62728',
  '#9467bd',
  '#8c564b',
  '#e377c2',
  '#7f7f7f',
  '#bcbd22',
  '#17becf',
];

export function titleText(title) {
  if (typeof title === 'string') return title;
  if (title && typeof title.text === 'string') return title.text;
  return '';
}

/**
 * An explicit [min, max] range from a Plotly axis, or null when the axis is
 * auto-ranged.
 */
export function axisRange(axis) {
  if (!axis || axis.autorange === true || !Array.isArray(axis.range)) return null;
  const a = Number(axis.range[0]);
  const b = Number(axis.range[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  return [Math.min(a, b), Math.max(a, b)];
}

export function layoutRanges(layout) {
  return {
    x: axisRange(layout?.xaxis),
    y: axisRange(layout?.yaxis),
  };
}

/**
 * A key describing the parts of the layout that need the chart to be rebuilt.
 * Axis ranges are excluded since they can be applied to an existing chart.
 */
export function structuralKey(layout) {
  if (!layout) return '';
  const strip = (axis) => {
    if (!axis || typeof axis !== 'object') return axis;
    // eslint-disable-next-line no-unused-vars
    const { range, autorange, ...rest } = axis;
    return Object.keys(rest).length ? rest : undefined;
  };
  return JSON.stringify({ ...layout, xaxis: strip(layout.xaxis), yaxis: strip(layout.yaxis) });
}
