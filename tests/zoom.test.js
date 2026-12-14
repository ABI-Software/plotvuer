import { describe, expect, it } from 'vitest';

import { zoomRange } from '../src/js/zoom';

describe('zoomRange', () => {
  it('zooms in and out about the centre', () => {
    expect(zoomRange([0, 10], 0.5)).toEqual([2.5, 7.5]);
    expect(zoomRange([2.5, 7.5], 2)).toEqual([0, 10]);
  });

  it('keeps the range within the whole plot', () => {
    // Zooming out near an end shifts the range back into the whole plot.
    expect(zoomRange([0, 2], 2, [0, 10])).toEqual([0, 4]);
    expect(zoomRange([8, 10], 2, [0, 10])).toEqual([6, 10]);
  });

  it('returns null rather than a range at least as big as the whole plot', () => {
    expect(zoomRange([2.5, 7.5], 2, [0, 10])).toBeNull();
    expect(zoomRange([0, 10], 2, [0, 10])).toBeNull();
    // Without the whole plot, there is no limit.
    expect(zoomRange([0, 10], 2)).toEqual([-5, 15]);
  });

  it('zooms a logarithmic range in log units', () => {
    const [min, max] = zoomRange([1, 10000], 0.5, null, true);
    expect(min).toBeCloseTo(10);
    expect(max).toBeCloseTo(1000);
  });
});
