/**
 * Conversion of Plotly-shaped line traces into the data of @opencor/plot
 * (https://github.com/opencor/plot), i.e. its `PlotData`.
 *
 * @opencor/plot only plots numbers, so x values that are dates or times of day
 * become seconds from the first value, and other text becomes the index of each
 * distinct value. These x values are labelled with their original text (e.g.
 * `3:42:40.863 PM`) or category, which @opencor/plot shows as tick labels and in
 * its hover tooltip.
 *
 * This module doesn't depend on @opencor/plot (or Vue, or uPlot).
 */
import { detectXType, isBlank, parseDate, toNumber } from './uplot/convert';
import { axisRange, DEFAULT_COLORWAY, titleText } from './uplot/layout';

const LINE_TRACE_TYPES = [undefined, 'scatter', 'scattergl'];
const SAMPLE_SIZE = 1000;
const SECONDS_PER_DAY = 86400;
// E.g. 15:42:40, 3:42:40.863 PM or 3:42 pm.
const TIME_OF_DAY = /^\s*(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?\s*([AaPp][Mm])?\s*$/;

/**
 * The name of a trace: its own, or `trace <index>` (its position among the traces) if it has
 * none (e.g. a blank cell in the header row of a CSV file).
 */
export function traceName(name, index) {
  return isBlank(name) ? `trace ${index}` : String(name);
}

/** Names and titles are HTML to @opencor/plot, so escape them. */
export function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Seconds since midnight for a time of day (e.g. '3:42:40.863 PM'), or null. */
export function parseTimeOfDay(v) {
  if (typeof v !== 'string') return null;
  const match = TIME_OF_DAY.exec(v);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] === undefined ? 0 : Number(match[3]);
  const meridiem = match[4]?.toUpperCase();
  if (minutes > 59 || seconds >= 60) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (meridiem === 'PM' ? 12 : 0);
  } else if (hours > 23) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

function isTimeOfDay(xArrays) {
  let total = 0;
  let times = 0;
  for (const arr of xArrays) {
    if (!arr) continue;
    for (let i = 0; i < arr.length && total < SAMPLE_SIZE; i++) {
      if (isBlank(arr[i])) continue;
      total++;
      if (parseTimeOfDay(arr[i]) !== null) times++;
    }
  }
  return total > 0 && times * 2 >= total;
}

function firstNonBlank(xArrays) {
  for (const arr of xArrays) {
    if (!arr) continue;
    for (let i = 0; i < arr.length; i++) {
      if (!isBlank(arr[i])) return String(arr[i]).trim();
    }
  }
  return null;
}

/**
 * Convert raw x values into numbers (NaN where there is no usable value, i.e. a
 * gap in the trace). `state` is shared by all the traces of a plot, so that
 * they use the same origin (dates and times) and the same indices (categories).
 */
function convertX(rawX, xType, state) {
  const out = new Float64Array(rawX.length);
  if (xType === 'numeric') {
    for (let i = 0; i < rawX.length; i++) out[i] = toNumber(rawX[i]) ?? NaN;
  } else if (xType === 'category') {
    for (let i = 0; i < rawX.length; i++) {
      const v = rawX[i];
      if (isBlank(v)) {
        out[i] = NaN;
        continue;
      }
      const key = String(v);
      let index = state.categories.get(key);
      if (index === undefined) {
        index = state.categories.size;
        state.categories.set(key, index);
      }
      out[i] = index;
    }
  } else {
    // Dates and times of day, in seconds from the first value of the plot.
    let previous = null;
    let dayOffset = 0;
    for (let i = 0; i < rawX.length; i++) {
      const v = rawX[i];
      let seconds = null;
      if (!isBlank(v)) {
        seconds = xType === 'date' ? (parseDate(v) ?? toNumber(v)) : parseTimeOfDay(v);
      }
      if (seconds === null) {
        out[i] = NaN;
        continue;
      }
      if (xType === 'time') {
        // A time of day that goes back by more than 12 hours has gone past midnight.
        if (previous !== null && seconds + dayOffset < previous - SECONDS_PER_DAY / 2)
          dayOffset += SECONDS_PER_DAY;
        seconds += dayOffset;
        previous = seconds;
      }
      state.origin ??= seconds;
      out[i] = seconds - state.origin;
    }
  }
  return out;
}

function toY(rawY, length) {
  const out = new Float64Array(length);
  for (let i = 0; i < length; i++) out[i] = toNumber(rawY?.[i]) ?? NaN;
  return out;
}

function traceColor(trace, index, colorway) {
  const color =
    trace.line?.color ?? (typeof trace.marker?.color === 'string' ? trace.marker.color : undefined);
  return typeof color === 'string' && color !== '' ? color : colorway[index % colorway.length];
}

const labelText = (v) => (isBlank(v) ? '' : String(v).trim());

/**
 * The labels of the x axis (its `labels`), or null for numeric x values: the
 * original text of dates and times of day, and the name of each category.
 * Label texts are plain text to @opencor/plot, so they aren't escaped.
 */
function xAxisLabels(xType, xCache, state) {
  if (xType === 'category') {
    const texts = Array.from(state.categories.keys(), labelText);
    return { values: Float64Array.from(texts, (_, i) => i), texts };
  }
  if (xType !== 'date' && xType !== 'time') return null;
  // Each distinct x array (usually only one, shared by all the traces) labels its
  // own values; @opencor/plot sorts them and ignores repeated values.
  const entries = Array.from(xCache);
  const length = entries.reduce((total, [, values]) => total + values.length, 0);
  const values = entries.length === 1 ? entries[0][1] : new Float64Array(length);
  const texts = new Array(length);
  let offset = 0;
  for (const [raw, converted] of entries) {
    if (values !== converted) values.set(converted, offset);
    for (let i = 0; i < converted.length; i++) texts[offset + i] = labelText(raw[i]);
    offset += converted.length;
  }
  return { values, texts };
}

/**
 * Convert Plotly-shaped line traces and layout into @opencor/plot data.
 *
 * Returns {data, title, ranges, xType}:
 *  - data: the `PlotData` to give to @opencor/plot, with the plot title, the axis
 *    titles, labels (for non-numeric x values) and explicit ranges. Traces whose
 *    `visible` is false or 'legendonly' are left out; non-line traces (e.g.
 *    heatmaps) are ignored.
 *  - title: the plot title (plain text, from `layout.title`).
 *  - ranges: {x, y}, the explicit axis ranges of the layout (or null), which are
 *    also the `range` of the axes of `data`.
 *  - xType: 'numeric', 'date', 'time' (time of day) or 'category'.
 */
export function toOpenCORPlotData(traces, layout) {
  const lineTraces = (Array.isArray(traces) ? traces : []).filter(
    (t) => t && LINE_TRACE_TYPES.includes(t.type),
  );
  const shown = [];
  lineTraces.forEach((trace, index) => {
    if (trace.visible !== false && trace.visible !== 'legendonly') shown.push({ trace, index });
  });

  const xArrays = shown.map(({ trace }) => trace.x);
  let xType = detectXType(xArrays);
  if (xType === 'category' && isTimeOfDay(xArrays)) xType = 'time';

  const xTitle = titleText(layout?.xaxis?.title).trim();
  const yTitle = titleText(layout?.yaxis?.title).trim();
  const colorway =
    Array.isArray(layout?.colorway) && layout.colorway.length ? layout.colorway : DEFAULT_COLORWAY;

  // What the x values are, in the CSV export, which has the values rather than their labels.
  let xValue = xTitle || 'x';
  if (xType === 'date' || xType === 'time') {
    xValue = `${xTitle || 'Time'} (s from ${firstNonBlank(xArrays) ?? ''})`;
  } else if (xType === 'category') {
    xValue = `${xTitle || 'Category'} (index)`;
  }

  const state = { origin: null, categories: new Map() };
  // Traces that share their x values (as Plotly traces often do) share their Float64Array.
  const xCache = new Map();
  const plotTraces = shown.map(({ trace, index }) => {
    const length = trace.x ? trace.x.length : (trace.y?.length ?? 0);
    let x = trace.x ? xCache.get(trace.x) : undefined;
    if (!x) {
      x = trace.x ? convertX(trace.x, xType, state) : Float64Array.from({ length }, (_, i) => i);
      if (trace.x) xCache.set(trace.x, x);
    }
    const name = traceName(trace.name, index);
    return {
      name: escapeHtml(name),
      traceId: name,
      x,
      xValue,
      y: toY(trace.y, x.length),
      yValue: name,
      line: { color: traceColor(trace, index, colorway) },
    };
  });

  const title = titleText(layout?.title);
  const ranges = { x: axisRange(layout?.xaxis), y: axisRange(layout?.yaxis) };

  const xAxis = {};
  if (xTitle) xAxis.title = escapeHtml(xTitle);
  const labels = xAxisLabels(xType, xCache, state);
  if (labels) xAxis.labels = labels;
  if (ranges.x) xAxis.range = ranges.x;
  const yAxis = {};
  if (yTitle) yAxis.title = escapeHtml(yTitle);
  if (ranges.y) yAxis.range = ranges.y;

  const data = { traces: plotTraces };
  if (title) data.title = escapeHtml(title);
  if (Object.keys(xAxis).length) data.xAxis = xAxis;
  if (Object.keys(yAxis).length) data.yAxis = yAxis;

  return { data, title, ranges, xType };
}
