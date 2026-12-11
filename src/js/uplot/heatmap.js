/**
 * Categorical heatmaps drawn with uPlot, following the approach of uPlot's
 * latency-heatmap demo: a custom series `paths` function that draws cells
 * directly onto the canvas.
 *
 * Both axes are categorical. Column i is centred on x = i and row j on y = j,
 * with the scales spanning [-0.5, n - 0.5]. Row 0 is at the bottom, as in Plotly.
 */
import { toNumber } from './convert';
import { buildLUT, colorIndex, resolveColorscale } from './colorscale';

// Above this many visible cells, draw via an ImageData (one pixel per cell)
// scaled into place instead of individual rectangles.
export const IMAGE_THRESHOLD = 200000;

const AXIS_FONT_CSS =
  '12px system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';
const MAX_LABEL_CHARS = 30;
const ROTATED_LABEL_SPACING = 14;

function makeLabels(source, n) {
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const v = source?.[i];
    out[i] = v === null || v === undefined || v === '' ? String(i) : String(v);
  }
  return out;
}

export function truncateLabel(label) {
  return label.length > MAX_LABEL_CHARS ? label.slice(0, MAX_LABEL_CHARS - 1) + '…' : label;
}

/**
 * Convert a Plotly heatmap trace ({x, y, z}) into a flat numeric model.
 * z is row-major with rows matching y and columns matching x.
 */
export function buildHeatmapModel(trace) {
  const rows = Array.isArray(trace?.z) ? trace.z : [];
  const ny = rows.length;
  let nx = 0;
  for (const row of rows) nx = Math.max(nx, row?.length ?? 0);

  const values = new Float64Array(nx * ny).fill(NaN);
  let min = Infinity;
  let max = -Infinity;
  for (let j = 0; j < ny; j++) {
    const row = rows[j] ?? [];
    for (let i = 0; i < nx; i++) {
      const v = toNumber(row[i]);
      if (v !== null) {
        values[j * nx + i] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
  }
  if (min === Infinity) {
    min = 0;
    max = 0;
  }
  const zmin = toNumber(trace?.zmin);
  const zmax = toNumber(trace?.zmax);

  return {
    nx,
    ny,
    values,
    min: zmin ?? min,
    max: zmax ?? max,
    xLabels: makeLabels(trace?.x, nx),
    yLabels: makeLabels(trace?.y, ny),
    stops: resolveColorscale(trace),
  };
}

export function valueAt(model, i, j) {
  if (i < 0 || j < 0 || i >= model.nx || j >= model.ny) return NaN;
  return model.values[j * model.nx + i];
}

/** Visible index range [lo, hi] of categories for a scale [min, max]. */
export function visibleRange(min, max, n) {
  const lo = Math.max(0, Math.floor(min + 0.5));
  const hi = Math.min(n - 1, Math.ceil(max - 0.5));
  return [lo, hi];
}

let measureCtx = null;
function measureLabels(labels) {
  if (typeof document === 'undefined') return labels.reduce((w, l) => Math.max(w, l.length * 7), 0);
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return labels.reduce((w, l) => Math.max(w, l.length * 7), 0);
  measureCtx.font = AXIS_FONT_CSS;
  let w = 0;
  for (const l of labels) w = Math.max(w, measureCtx.measureText(l).width);
  return w;
}

function cssPlotSize(u, horizontal) {
  const ratio = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  return (horizontal ? u.bbox.width : u.bbox.height) / ratio;
}

function makeAxes(model, xTitle, yTitle) {
  const xDisplay = model.xLabels.map(truncateLabel);
  const yDisplay = model.yLabels.map(truncateLabel);
  let xMaxWidth = null;
  let yMaxWidth = null;
  const xWidth = () => (xMaxWidth ??= measureLabels(xDisplay));
  const yWidth = () => (yMaxWidth ??= measureLabels(yDisplay));

  // Rotate x labels when they don't fit side by side.
  const xRotated = (u) => {
    const [lo, hi] = visibleRange(u.scales.x.min, u.scales.x.max, model.nx);
    const count = Math.max(1, hi - lo + 1);
    return cssPlotSize(u, true) / count < xWidth() + 8;
  };

  const splits = (n, horizontal, spacing) => (u, axisIdx, min, max) => {
    const [lo, hi] = visibleRange(min, max, n);
    if (hi < lo) return [];
    const count = hi - lo + 1;
    const step = Math.max(
      1,
      Math.ceil((count * spacing(u)) / Math.max(1, cssPlotSize(u, horizontal))),
    );
    const out = [];
    for (let i = lo; i <= hi; i += step) out.push(i);
    return out;
  };

  return [
    {
      scale: 'x',
      label: xTitle || undefined,
      grid: { show: false },
      splits: splits(model.nx, true, (u) => (xRotated(u) ? ROTATED_LABEL_SPACING : xWidth() + 8)),
      values: (u, vals) => vals.map((i) => xDisplay[i] ?? ''),
      rotate: (u) => (xRotated(u) ? -90 : 0),
      size: (u, vals) => {
        if (!vals || !xRotated(u)) return 40;
        return 20 + measureLabels(vals);
      },
    },
    {
      scale: 'y',
      label: yTitle || undefined,
      grid: { show: false },
      splits: splits(model.ny, false, () => ROTATED_LABEL_SPACING),
      values: (u, vals) => vals.map((j) => yDisplay[j] ?? ''),
      size: (u, vals) => (vals ? 22 + measureLabels(vals) : 22 + yWidth()),
    },
  ];
}

function drawCells(u, model, lut) {
  const { nx, ny, values, min, max } = model;
  const xs = u.scales.x;
  const ys = u.scales.y;
  if (xs.min == null || ys.min == null || nx === 0 || ny === 0) return;
  const [i0, i1] = visibleRange(xs.min, xs.max, nx);
  const [j0, j1] = visibleRange(ys.min, ys.max, ny);
  if (i1 < i0 || j1 < j0) return;

  const w = i1 - i0 + 1;
  const h = j1 - j0 + 1;
  // Cell edges in canvas pixels. y edges decrease as j increases (row 0 at bottom).
  const xe = new Float64Array(w + 1);
  for (let k = 0; k <= w; k++) xe[k] = Math.round(u.valToPos(i0 + k - 0.5, 'x', true));
  const ye = new Float64Array(h + 1);
  for (let k = 0; k <= h; k++) ye[k] = Math.round(u.valToPos(j0 + k - 0.5, 'y', true));

  const ctx = u.ctx;
  const { left, top, width, height } = u.bbox;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();

  if (w * h > IMAGE_THRESHOLD && typeof document !== 'undefined') {
    const image = new ImageData(w, h);
    const px = image.data;
    for (let jj = 0; jj < h; jj++) {
      const j = j1 - jj; // top row of the image is the highest visible row
      for (let ii = 0; ii < w; ii++) {
        const ci = colorIndex(values[j * nx + i0 + ii], min, max, lut.size);
        const p = (jj * w + ii) * 4;
        if (ci >= 0) {
          px[p] = lut.rgb[ci * 3];
          px[p + 1] = lut.rgb[ci * 3 + 1];
          px[p + 2] = lut.rgb[ci * 3 + 2];
          px[p + 3] = 255;
        }
      }
    }
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    off.getContext('2d').putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, xe[0], ye[h], xe[w] - xe[0], ye[0] - ye[h]);
  } else {
    // Bucket cells by colour so fillStyle is set once per colour.
    const buckets = new Array(lut.size);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const ci = colorIndex(values[j * nx + i], min, max, lut.size);
        if (ci < 0) continue;
        (buckets[ci] ??= []).push(i - i0, j - j0);
      }
    }
    for (let ci = 0; ci < lut.size; ci++) {
      const cells = buckets[ci];
      if (!cells) continue;
      ctx.fillStyle = lut.css[ci];
      for (let k = 0; k < cells.length; k += 2) {
        const a = cells[k];
        const b = cells[k + 1];
        ctx.fillRect(xe[a], ye[b + 1], xe[a + 1] - xe[a], ye[b] - ye[b + 1]);
      }
    }
  }
  ctx.restore();
}

/**
 * uPlot options and data for a heatmap model.
 */
export function heatmapConfig(model, { xTitle, yTitle } = {}) {
  const lut = buildLUT(model.stops);
  // x data carries the outer cell edges so uPlot's x auto-scaling (which uses
  // the first and last x values) spans whole cells. In mode 1 the x scale's
  // range function is applied to explicit zooms too, so it must be identity.
  const xs = [-0.5, ...Array.from({ length: model.nx }, (_, i) => i), model.nx - 0.5];
  const dummy = new Array(xs.length).fill(0);

  const opts = {
    mode: 1,
    scales: {
      x: { time: false, range: (u, min, max) => [min, max] },
      // The y scale isn't tied to data: fixed when auto-ranging, while explicit
      // zooms (setScale with min/max) bypass the range function.
      y: { auto: false, range: () => [-0.5, model.ny - 0.5] },
    },
    axes: makeAxes(model, xTitle, yTitle),
    series: [
      { label: xTitle || 'x' },
      {
        label: 'z',
        stroke: 'transparent',
        points: { show: false },
        paths: (u) => {
          drawCells(u, model, lut);
          return null;
        },
      },
    ],
    legend: { show: false },
    cursor: { points: { show: false } },
  };

  return { opts, data: [xs, dummy], lut };
}
