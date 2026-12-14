/**
 * A uPlot-backed heatmap that accepts Plotly-shaped input (traces + layout),
 * so components that used Plotly.react() can switch with minimal changes.
 * Line charts are drawn with @opencor/plot instead (see toOpenCORPlotData).
 *
 * Supported input:
 *  - the first heatmap trace: x (column labels), y (row labels), z (rows of
 *    values), colorscale ('RdBu', 'Viridis' or [[stop, colour], ...]),
 *    reversescale, zmin, zmax. Other traces are ignored.
 *  - layout: title, xaxis/yaxis .title, .range, .autorange.
 *  - config: scrollZoom (default true).
 * Anything else is ignored.
 *
 * Pass raw (non-reactive) data. With Vue, use toRaw()/markRaw() to avoid
 * proxy overhead on large arrays.
 */
import uPlot from 'uplot';
import uplotCss from 'uplot/dist/uPlot.min.css?inline';

import { buildHeatmapModel, heatmapConfig, valueAt } from './heatmap';
import { layoutRanges, structuralKey, titleText } from './layout';
import { wheelZoomPlugin } from './plugins';
import { zoomRange } from '../zoom';

const STYLE_ID = 'pdh-uplot-styles';
const CHART_CSS = `
.pdh-chart{display:flex;flex-direction:column;width:100%;height:100%;box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:#444}
.pdh-chart-title{flex:none;text-align:center;font-size:16px;padding:4px 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pdh-chart-body{display:flex;flex:1 1 auto;min-height:0}
.pdh-chart-plot{position:relative;flex:1 1 auto;min-width:0;min-height:0;overflow:hidden}
.pdh-chart-plot>.uplot{display:block}
.pdh-chart-colorbar{position:relative;flex:none;width:72px}
.pdh-colorbar-gradient{position:absolute;left:8px;width:14px;border:1px solid #ccc;box-sizing:border-box}
.pdh-colorbar-label{position:absolute;left:28px;font-size:11px;transform:translateY(-50%);white-space:nowrap}
.pdh-chart-tooltip{position:absolute;display:none;pointer-events:none;z-index:10;background:rgba(255,255,255,.95);border:1px solid #bbb;border-radius:3px;padding:4px 6px;font-size:12px;white-space:pre;line-height:1.4}
`;
const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 450;

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = uplotCss + CHART_CSS;
  document.head.appendChild(style);
}

function div(className, parent) {
  const el = document.createElement('div');
  el.className = className;
  if (parent) parent.appendChild(el);
  return el;
}

function near(a, b) {
  if (!a || !b) return a === b;
  const span = Math.max(Math.abs(a[1] - a[0]), 1e-12);
  return Math.abs(a[0] - b[0]) <= span * 1e-6 && Math.abs(a[1] - b[1]) <= span * 1e-6;
}

export function formatValue(v) {
  if (!Number.isFinite(v)) return '';
  if (Number.isInteger(v) && Math.abs(v) < 1e6) return String(v);
  const abs = Math.abs(v);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-3)) return v.toExponential(3);
  return String(Number(v.toPrecision(4)));
}

class UplotChart {
  constructor(el, onRangeChange) {
    this.el = el;
    this.onRangeChange = onRangeChange;
    this.u = null;
    this.key = null;
    this.refs = [];
    this.model = null;
    this.lut = null;
    this.lastLayoutRanges = { x: null, y: null };
    this.expected = null;
    this.autoPending = false;
    this.emitQueued = false;

    this.root = div('pdh-chart', el);
    this.titleEl = div('pdh-chart-title', this.root);
    const body = div('pdh-chart-body', this.root);
    this.plotEl = div('pdh-chart-plot', body);
    this.colorbarEl = div('pdh-chart-colorbar', body);
    this.tooltipEl = div('pdh-chart-tooltip', this.plotEl);
  }

  /** Update the chart with new Plotly-shaped data and layout. */
  react(data, layout = {}, config = {}) {
    layout = layout || {};
    config = config || {};
    const heat = Array.isArray(data) ? data.find((t) => t?.type === 'heatmap') : undefined;
    if (!heat) {
      this._clear();
      return this;
    }
    const signature = [
      heat.colorscale ?? null,
      heat.reversescale ?? null,
      heat.zmin ?? null,
      heat.zmax ?? null,
    ];
    const key = JSON.stringify([signature, structuralKey(layout), config.scrollZoom ?? null]);
    const refs = [heat.x, heat.y, heat.z];
    const ranges = layoutRanges(layout);

    if (!this.u || key !== this.key || refs.some((r, i) => r !== this.refs[i])) {
      this._build(heat, layout, config, key, refs, ranges);
    } else {
      this._applyLayoutRanges(ranges, false);
    }
    return this;
  }

  /** The current axis ranges, {x: [min, max], y: [min, max]}. */
  getRange() {
    if (!this.u) return { x: null, y: null };
    const { x, y } = this.u.scales;
    return {
      x: x.min == null ? null : [x.min, x.max],
      y: y?.min == null ? null : [y.min, y.max],
    };
  }

  /** Set explicit axis ranges. Does not trigger onRangeChange. */
  setRange({ x, y } = {}) {
    const u = this.u;
    if (!u) return;
    const cur = this.getRange();
    const needX = x && !near(cur.x, x);
    const needY = y && !near(cur.y, y);
    if (!needX && !needY) return;
    this.expected = { x: needX ? x : cur.x, y: needY ? y : cur.y };
    u.batch(() => {
      if (needX) u.setScale('x', { min: x[0], max: x[1] });
      if (needY) u.setScale('y', { min: y[0], max: y[1] });
    });
  }

  /** Return to the full view, showing every cell. */
  resetRange() {
    const u = this.u;
    if (!u) return;
    this.autoPending = true;
    this.expected = null;
    u.batch(() => {
      u.setScale('x', { min: -0.5, max: this.model.nx - 0.5 });
      u.setScale('y', { min: -0.5, max: this.model.ny - 0.5 });
    });
  }

  /**
   * Zoom about the centre of the view: in with a factor below 1 (e.g. 0.5 halves the ranges),
   * or out with one above 1, keeping the view within the cells, and returning to the full view
   * (see resetRange()) rather than showing more than all of them.
   */
  zoom(factor) {
    if (!this.u || !this.model) return;
    const current = this.getRange();
    if (!current.x || !current.y) return;
    const fullX = [-0.5, this.model.nx - 0.5];
    const fullY = [-0.5, this.model.ny - 0.5];
    const x = zoomRange(current.x, factor, fullX);
    const y = zoomRange(current.y, factor, fullY);
    if (!x && !y) {
      this.resetRange();
      return;
    }
    this.setRange({ x: x ?? fullX, y: y ?? fullY });
  }

  /** Fit the chart to its container. Call when the container resizes. */
  resize() {
    if (!this.u) return;
    const { width, height } = this._size();
    // Ignore tiny changes: when the container's height follows its content,
    // reacting to them could feed back into ever-growing sizes.
    if (Math.abs(width - this.u.width) > 2 || Math.abs(height - this.u.height) > 2) {
      this.u.setSize({ width, height });
    }
    this._positionColorbar();
  }

  /** A PNG data URL of the chart, including its title and colour bar. */
  toPNG({ background = '#ffffff' } = {}) {
    const u = this.u;
    if (!u) return null;
    const src = u.ctx.canvas;
    const ratio = src.width / u.width;
    const title = this.titleEl.style.display === 'none' ? '' : this.titleEl.textContent;
    const titleH = title ? Math.round(32 * ratio) : 0;
    const cbW = Math.round(80 * ratio);
    const canvas = document.createElement('canvas');
    canvas.width = src.width + cbW;
    canvas.height = src.height + titleH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#444';
    if (title) {
      ctx.font = `${Math.round(16 * ratio)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, canvas.width / 2, titleH / 2);
    }
    ctx.drawImage(src, 0, titleH);

    // Colour bar.
    const top = titleH + u.bbox.top;
    const h = u.bbox.height;
    const x = src.width + Math.round(8 * ratio);
    const w = Math.round(14 * ratio);
    for (let p = 0; p < h; p++) {
      const ci = Math.round((1 - p / Math.max(1, h - 1)) * (this.lut.size - 1));
      ctx.fillStyle = this.lut.css[ci];
      ctx.fillRect(x, top + p, w, 1);
    }
    ctx.fillStyle = '#444';
    ctx.font = `${Math.round(11 * ratio)}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatValue(this.model.max), x + w + 4 * ratio, top);
    ctx.fillText(formatValue(this.model.min), x + w + 4 * ratio, top + h);
    return canvas.toDataURL('image/png');
  }

  /** Trigger a browser download of the chart as a PNG. */
  downloadPNG(filename = 'plot.png') {
    const url = this.toPNG();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  }

  destroy() {
    this._destroyPlot();
    this.root.remove();
  }

  _destroyPlot() {
    if (this.u) {
      this.u.destroy();
      this.u = null;
    }
  }

  /** Nothing to draw (no heatmap trace). */
  _clear() {
    this._destroyPlot();
    this.key = null;
    this.refs = [];
    this.titleEl.style.display = 'none';
    this.colorbarEl.style.display = 'none';
    this.tooltipEl.style.display = 'none';
  }

  /**
   * Whether the host element's height comes only from its content (e.g. no
   * height set). Measured with the chart hidden, so the chart's own size
   * can't feed back into it.
   */
  _hostHasNoHeight() {
    const display = this.root.style.display;
    this.root.style.display = 'none';
    const h = this.el.clientHeight;
    this.root.style.display = display;
    return h < 20;
  }

  _size() {
    const width = this.plotEl.clientWidth || DEFAULT_WIDTH;
    // Like Plotly, use a default height when the host doesn't provide one.
    const height = this._hostHasNoHeight() ? DEFAULT_HEIGHT : this.plotEl.clientHeight;
    return { width: Math.max(100, Math.floor(width)), height: Math.max(80, Math.floor(height)) };
  }

  _build(trace, layout, config, key, refs, ranges) {
    this._destroyPlot();
    this.key = key;
    this.refs = refs;

    const title = titleText(layout.title);
    this.titleEl.textContent = title;
    this.titleEl.style.display = title ? '' : 'none';

    this.model = buildHeatmapModel(trace);
    const { opts, data, lut } = heatmapConfig(this.model, {
      xTitle: titleText(layout.xaxis?.title),
      yTitle: titleText(layout.yaxis?.title),
    });
    this.lut = lut;
    // Before sizing, so the plot leaves room for the colour bar.
    this._renderColorbar();

    const plugins = [];
    if (config.scrollZoom !== false) plugins.push(wheelZoomPlugin());
    plugins.push({
      hooks: {
        setScale: () => this._scheduleEmit(),
        setCursor: (u) => this._onCursor(u),
        setSize: () => this._positionColorbar(),
        ready: () => this._positionColorbar(),
      },
    });

    opts.plugins = plugins;
    opts.cursor = {
      ...(opts.cursor || {}),
      drag: { x: true, y: true, uni: 30 },
      // Double-click is handled below so both axes reset.
      bind: { dblclick: () => () => null },
    };
    const size = this._size();
    opts.width = size.width;
    opts.height = size.height;

    this.autoPending = true;
    this.expected = null;
    this.u = new uPlot(opts, data, this.plotEl);
    this.u.over.addEventListener('dblclick', () => this.resetRange());
    this.u.over.addEventListener('mouseleave', () => (this.tooltipEl.style.display = 'none'));

    this.lastLayoutRanges = { x: null, y: null };
    this._applyLayoutRanges(ranges, true);
  }

  _applyLayoutRanges(ranges, fresh) {
    const prev = this.lastLayoutRanges;
    this.lastLayoutRanges = ranges;
    if (ranges.x || ranges.y) {
      this.setRange(ranges);
    } else if (!fresh && (prev.x || prev.y)) {
      this.resetRange();
    }
  }

  _scheduleEmit() {
    if (this.emitQueued) return;
    this.emitQueued = true;
    Promise.resolve().then(() => {
      this.emitQueued = false;
      if (!this.u) return;
      const range = this.getRange();
      if (!range.x || !range.y) return;
      const auto = this.autoPending;
      this.autoPending = false;
      if (this.expected && near(range.x, this.expected.x) && near(range.y, this.expected.y)) {
        this.expected = null;
        return;
      }
      this.expected = null;
      if (this.onRangeChange) this.onRangeChange(range, { auto });
    });
  }

  _onCursor(u) {
    const tip = this.tooltipEl;
    const { left, top } = u.cursor;
    if (left == null || left < 0 || top == null || top < 0) {
      tip.style.display = 'none';
      return;
    }
    const i = Math.round(u.posToVal(left, 'x'));
    const j = Math.round(u.posToVal(top, 'y'));
    const v = valueAt(this.model, i, j);
    if (i < 0 || j < 0 || i >= this.model.nx || j >= this.model.ny) {
      tip.style.display = 'none';
      return;
    }
    tip.textContent = `x: ${this.model.xLabels[i]}\ny: ${this.model.yLabels[j]}\nz: ${Number.isFinite(v) ? formatValue(v) : 'n/a'}`;
    tip.style.display = 'block';
    const overRect = u.over.getBoundingClientRect();
    const plotRect = this.plotEl.getBoundingClientRect();
    let tx = overRect.left - plotRect.left + left + 12;
    let ty = overRect.top - plotRect.top + top + 12;
    if (tx + tip.offsetWidth > this.plotEl.clientWidth) tx -= tip.offsetWidth + 24;
    if (ty + tip.offsetHeight > this.plotEl.clientHeight) ty -= tip.offsetHeight + 24;
    tip.style.left = `${Math.max(0, tx)}px`;
    tip.style.top = `${Math.max(0, ty)}px`;
  }

  _renderColorbar() {
    const cb = this.colorbarEl;
    cb.style.display = '';
    cb.textContent = '';
    const gradient = div('pdh-colorbar-gradient', cb);
    const stops = this.model.stops.map(([s, c]) => `${c} ${Number(s) * 100}%`).join(', ');
    gradient.style.background = `linear-gradient(to top, ${stops})`;
    this.colorbarLabels = [];
    const ticks = 5;
    const span = this.model.max - this.model.min;
    for (let k = 0; k < ticks; k++) {
      const t = k / (ticks - 1);
      const label = div('pdh-colorbar-label', cb);
      let v = this.model.min + span * t;
      if (Math.abs(v) < Math.abs(span) * 1e-9) v = 0; // floating point noise around zero
      label.textContent = formatValue(v);
      this.colorbarLabels.push({ el: label, t });
    }
  }

  _positionColorbar() {
    if (!this.u) return;
    const gradient = this.colorbarEl.querySelector('.pdh-colorbar-gradient');
    if (!gradient) return;
    const overRect = this.u.over.getBoundingClientRect();
    const cbRect = this.colorbarEl.getBoundingClientRect();
    const top = overRect.top - cbRect.top;
    const height = overRect.height;
    gradient.style.top = `${top}px`;
    gradient.style.height = `${height}px`;
    for (const { el, t } of this.colorbarLabels) {
      el.style.top = `${top + (1 - t) * height}px`;
    }
  }
}

/**
 * Create a heatmap inside `el` (the chart fills `el`; give it a height).
 *
 * @param {HTMLElement} el
 * @param {Object} options
 * @param {Array} options.data Plotly-shaped traces; the first heatmap trace is drawn.
 * @param {Object} options.layout Plotly-shaped layout.
 * @param {Object} options.config {scrollZoom}.
 * @param {Function} options.onRangeChange Called with ({x, y}, {auto}) after the
 *   visible range changes through user interaction or auto-ranging (not for
 *   setRange() or layout ranges passed in).
 */
export function createChart(el, { data = [], layout = {}, config = {}, onRangeChange } = {}) {
  injectStyles();
  const chart = new UplotChart(el, onRangeChange);
  chart.react(data, layout, config);
  return chart;
}
