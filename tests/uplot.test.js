import { describe, expect, it } from 'vitest';

import { detectXType, toNumber } from '../src/js/uplot/convert';
import {
  buildLUT,
  colorIndex,
  parseColor,
  resolveColorscale,
  RDBU,
} from '../src/js/uplot/colorscale';
import {
  buildHeatmapModel,
  heatmapConfig,
  truncateLabel,
  valueAt,
  visibleRange,
} from '../src/js/uplot/heatmap';
import { axisRange, structuralKey, titleText } from '../src/js/uplot/layout';
import { formatValue } from '../src/js/uplot/chart';

describe('toNumber', () => {
  it('coerces CSV strings and rejects non-finite values', () => {
    expect(toNumber('1.5')).toBe(1.5);
    expect(toNumber(' 2 ')).toBe(2);
    expect(toNumber('')).toBeNull();
    expect(toNumber('abc')).toBeNull();
    expect(toNumber(undefined)).toBeNull();
    expect(toNumber(-Infinity)).toBeNull();
    expect(toNumber(NaN)).toBeNull();
  });
});

describe('detectXType', () => {
  it('types x like Plotly, by most of the values', () => {
    expect(detectXType([['0', '1', 'n/a']])).toBe('numeric');
    expect(detectXType([['2019-12-17 10:00:00', '2019-12-18', '']])).toBe('date');
    expect(
      detectXType([
        ['a', 'b'],
        ['c', '1', 'd'],
      ]),
    ).toBe('category');
    expect(detectXType([[], undefined])).toBe('numeric');
  });
});

describe('colorscale', () => {
  it('parses rgb and hex colours', () => {
    expect(parseColor('rgb(5,10,172)')).toEqual([5, 10, 172]);
    expect(parseColor('#ff0000')).toEqual([255, 0, 0]);
    expect(parseColor('#0f0')).toEqual([0, 255, 0]);
  });

  it('builds a LUT matching the end stops', () => {
    const lut = buildLUT(RDBU, 256);
    expect(lut.css[0]).toBe('rgb(5,10,172)');
    expect(lut.css[255]).toBe('rgb(178,10,28)');
  });

  it('maps values to indices, skipping non-finite', () => {
    expect(colorIndex(0, 0, 10, 256)).toBe(0);
    expect(colorIndex(10, 0, 10, 256)).toBe(255);
    expect(colorIndex(20, 0, 10, 256)).toBe(255);
    expect(colorIndex(NaN, 0, 10, 256)).toBe(-1);
    expect(colorIndex(5, 5, 5, 256)).toBe(127);
  });

  it('resolves and reverses colorscales', () => {
    expect(resolveColorscale({})).toBe(RDBU);
    const rev = resolveColorscale({ reversescale: true });
    expect(rev[0]).toEqual([0, 'rgb(178,10,28)']);
  });
});

describe('heatmap', () => {
  const trace = {
    x: ['a', 'b', 'c'],
    y: ['r1', 'r2'],
    z: [
      ['1', '2', '3'],
      ['4', '', '-Infinity'],
    ],
    type: 'heatmap',
  };

  it('builds a flat model with labels and range', () => {
    const m = buildHeatmapModel(trace);
    expect(m.nx).toBe(3);
    expect(m.ny).toBe(2);
    expect(m.min).toBe(1);
    expect(m.max).toBe(4);
    expect(valueAt(m, 2, 0)).toBe(3);
    expect(valueAt(m, 0, 1)).toBe(4);
    expect(Number.isNaN(valueAt(m, 1, 1))).toBe(true);
    expect(Number.isNaN(valueAt(m, 2, 1))).toBe(true);
    expect(m.xLabels).toEqual(['a', 'b', 'c']);
  });

  it('honours zmin/zmax and fills missing labels with indices', () => {
    const m = buildHeatmapModel({ z: [[1, 2]], zmin: 0, zmax: 10 });
    expect(m.min).toBe(0);
    expect(m.max).toBe(10);
    expect(m.xLabels).toEqual(['0', '1']);
  });

  it('computes visible category ranges', () => {
    expect(visibleRange(-0.5, 2.5, 3)).toEqual([0, 2]);
    expect(visibleRange(0.6, 1.4, 3)).toEqual([1, 1]);
    expect(visibleRange(-5, 50, 3)).toEqual([0, 2]);
  });

  it('pads x data with cell edges and fixes the y range', () => {
    const m = buildHeatmapModel(trace);
    const { opts, data } = heatmapConfig(m);
    expect(data[0]).toEqual([-0.5, 0, 1, 2, 2.5]);
    expect(opts.scales.y.range()).toEqual([-0.5, 1.5]);
    expect(opts.scales.x.range(null, 0.2, 1.3)).toEqual([0.2, 1.3]);
  });

  it('truncates long labels', () => {
    expect(truncateLabel('x'.repeat(40)).length).toBe(30);
    expect(truncateLabel('short')).toBe('short');
  });
});

describe('layout helpers', () => {
  it('reads titles in both Plotly forms', () => {
    expect(titleText('A')).toBe('A');
    expect(titleText({ text: 'B' })).toBe('B');
    expect(titleText(undefined)).toBe('');
  });

  it('reads explicit ranges only', () => {
    expect(axisRange({ range: [2, 1] })).toEqual([1, 2]);
    expect(axisRange({ range: [1, 2], autorange: true })).toBeNull();
    expect(axisRange({})).toBeNull();
  });

  it('ignores ranges in the structural key', () => {
    const a = structuralKey({ title: 't', xaxis: { range: [0, 1], title: 'x' } });
    const b = structuralKey({ title: 't', xaxis: { autorange: true, title: 'x' } });
    expect(a).toBe(b);
  });
});

describe('formatValue', () => {
  it('formats numbers compactly', () => {
    expect(formatValue(3)).toBe('3');
    expect(formatValue(1.23456)).toBe('1.235');
    expect(formatValue(0.00001234)).toBe('1.234e-5');
    expect(formatValue(NaN)).toBe('');
  });
});
