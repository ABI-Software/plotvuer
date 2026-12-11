// Query parameters of the demo pages, e.g. `/timeseries?url=https%3A%2F%2Fexample.com%2Fdata.csv&x=Time`.

/** The value of a query parameter (the first one if repeated), '' when given without a value, or null when absent. */
function queryParam(route, name) {
  const value = route.query[name];
  const first = Array.isArray(value) ? value[0] : value;
  if (first === undefined) return null;
  return first === null ? '' : String(first).trim();
}

/** `url`: the CSV file to plot instead of the demo file, or null. */
export function queryUrl(route) {
  return queryParam(route, 'url') || null;
}

/** `x`: the x column of a timeseries, as a column name or a number counted from 0 (default: the first column). */
export function queryXColumn(route) {
  return queryParam(route, 'x') || 0;
}

/** `log`: whether to use a log scale (`log`, `log=1`, `log=true`; `log=0` or `log=false` to turn it off). */
export function queryLog(route) {
  const value = queryParam(route, 'log');
  return value !== null && !['0', 'false', 'no', 'off'].includes(value.toLowerCase());
}
