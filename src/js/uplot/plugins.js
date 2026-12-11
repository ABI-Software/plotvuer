/**
 * Mouse wheel zoom, replacing Plotly's scrollZoom.
 */

const ZOOM_FACTOR = 0.75;

/** Zoom both axes about the cursor with the mouse wheel. */
export function wheelZoomPlugin() {
  return {
    hooks: {
      ready: (u) => {
        const over = u.over;
        const onWheel = (e) => {
          if (u.scales.x.min == null || u.scales.y.min == null) return;
          e.preventDefault();
          const rect = over.getBoundingClientRect();
          const left = e.clientX - rect.left;
          const top = e.clientY - rect.top;
          const factor = e.deltaY < 0 ? ZOOM_FACTOR : 1 / ZOOM_FACTOR;
          const xVal = u.posToVal(left, 'x');
          const yVal = u.posToVal(top, 'y');
          const xs = u.scales.x;
          const ys = u.scales.y;
          u.batch(() => {
            u.setScale('x', {
              min: xVal - (xVal - xs.min) * factor,
              max: xVal + (xs.max - xVal) * factor,
            });
            u.setScale('y', {
              min: yVal - (yVal - ys.min) * factor,
              max: yVal + (ys.max - yVal) * factor,
            });
          });
        };
        over.addEventListener('wheel', onWheel, { passive: false });
        u._pdhWheel = onWheel;
      },
      destroy: (u) => {
        if (u._pdhWheel) u.over.removeEventListener('wheel', u._pdhWheel);
      },
    },
  };
}
