/**
 * Colour scales for heatmaps.
 */

// Plotly's default heatmap colorscale (a modified RdBu), kept so plots look the
// same after moving away from Plotly.
export const RDBU = [
  [0, 'rgb(5,10,172)'],
  [0.35, 'rgb(106,137,247)'],
  [0.5, 'rgb(190,190,190)'],
  [0.6, 'rgb(220,170,132)'],
  [0.7, 'rgb(230,145,90)'],
  [1, 'rgb(178,10,28)'],
];

export const VIRIDIS = [
  [0, '#440154'],
  [0.06274509803921569, '#48186a'],
  [0.12549019607843137, '#472d7b'],
  [0.18823529411764706, '#424086'],
  [0.25098039215686274, '#3b528b'],
  [0.3137254901960784, '#33638d'],
  [0.3764705882352941, '#2c728e'],
  [0.4392156862745098, '#26828e'],
  [0.5019607843137255, '#21918c'],
  [0.5647058823529412, '#1fa088'],
  [0.6274509803921569, '#28ae80'],
  [0.6901960784313725, '#3fbc73'],
  [0.7529411764705882, '#5ec962'],
  [0.8156862745098039, '#84d44b'],
  [0.8784313725490196, '#addc30'],
  [0.9411764705882353, '#d8e219'],
  [1, '#fde725'],
];

const NAMED_SCALES = {
  RdBu: RDBU,
  Viridis: VIRIDIS,
};

export function parseColor(color) {
  if (typeof color !== 'string') return [0, 0, 0];
  const c = color.trim();
  const rgb = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  let hex = c.replace('#', '');
  if (hex.length === 3)
    hex = hex
      .split('')
      .map((h) => h + h)
      .join('');
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return [0, 0, 0];
}

/**
 * Resolve a trace's colorscale (named string or array of [stop, colour]) into
 * an array of stops, defaulting to Plotly's RdBu.
 */
export function resolveColorscale(trace) {
  let stops = RDBU;
  const cs = trace?.colorscale;
  if (Array.isArray(cs) && cs.length >= 2) {
    stops = cs;
  } else if (typeof cs === 'string' && NAMED_SCALES[cs]) {
    stops = NAMED_SCALES[cs];
  }
  if (trace?.reversescale) {
    stops = stops.map(([s, c]) => [1 - s, c]).reverse();
  }
  return stops;
}

/**
 * Build a lookup table of `size` colours by linear interpolation between stops.
 * Returns {rgb: Uint8ClampedArray(size * 3), css: string[]}.
 */
export function buildLUT(stops = RDBU, size = 256) {
  const parsed = stops.map(([s, c]) => [Number(s), parseColor(c)]);
  const rgb = new Uint8ClampedArray(size * 3);
  const css = new Array(size);
  for (let i = 0; i < size; i++) {
    const t = size === 1 ? 0 : i / (size - 1);
    let k = 0;
    while (k < parsed.length - 2 && t > parsed[k + 1][0]) k++;
    const [s0, c0] = parsed[k];
    const [s1, c1] = parsed[Math.min(k + 1, parsed.length - 1)];
    const f = s1 === s0 ? 0 : Math.min(1, Math.max(0, (t - s0) / (s1 - s0)));
    for (let ch = 0; ch < 3; ch++) {
      rgb[i * 3 + ch] = Math.round(c0[ch] + (c1[ch] - c0[ch]) * f);
    }
    css[i] = `rgb(${rgb[i * 3]},${rgb[i * 3 + 1]},${rgb[i * 3 + 2]})`;
  }
  return { rgb, css, size };
}

/**
 * Map a value to a LUT index. Returns -1 for values that should not be drawn.
 */
export function colorIndex(value, min, max, size) {
  if (!Number.isFinite(value)) return -1;
  if (!(max > min)) return Math.floor((size - 1) / 2);
  const t = (value - min) / (max - min);
  const idx = Math.floor(t * (size - 1) + 0.5);
  return idx < 0 ? 0 : idx >= size ? size - 1 : idx;
}
