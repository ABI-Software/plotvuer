/**
 * Parsing of the values of Plotly-shaped traces, shared by the heatmap and the
 * @opencor/plot conversion.
 *
 * Values frequently arrive as strings (PapaParse without dynamicTyping), so
 * everything is coerced to finite numbers, with anything else becoming null.
 */

export function toNumber(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const SAMPLE_SIZE = 1000;
// Looks like a date: has a year-month-day or day/month/year style part.
const DATE_LIKE = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4}/;

export function isBlank(v) {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

export function parseDate(v) {
  if (v instanceof Date) return v.getTime() / 1000;
  if (typeof v !== 'string' || !DATE_LIKE.test(v)) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t / 1000;
}

/**
 * Decide how to treat x values, similar to Plotly's axis auto-typing:
 * 'numeric' when most values are numbers, 'date' when most parse as dates,
 * otherwise 'category'.
 */
export function detectXType(xArrays) {
  let total = 0;
  let numeric = 0;
  let dates = 0;
  for (const arr of xArrays) {
    if (!arr) continue;
    for (let i = 0; i < arr.length && total < SAMPLE_SIZE; i++) {
      const v = arr[i];
      if (isBlank(v)) continue;
      total++;
      if (toNumber(v) !== null) numeric++;
      else if (parseDate(v) !== null) dates++;
    }
  }
  if (total === 0 || numeric * 2 >= total) return 'numeric';
  if (dates * 2 >= total) return 'date';
  return 'category';
}
