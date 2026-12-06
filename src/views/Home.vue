<template>
  <div class="home">
    <h1>Test page for Plotvuer</h1>
    <button @click="$router.push('heatmap')">Show Heatmap</button>
    <button @click="$router.push('timeseries')">Show Timeseries</button>
    <p>
      To plot your own CSV file, add
      <code>?url=</code>
      and its (encoded) URL to either page, with
      <code>&amp;log</code>
      for a log scale (heatmap) or
      <code>&amp;x=</code>
      and a column name or number for the x axis (timeseries).
    </p>
  </div>
</template>

<script>
export default {
  name: 'Home',
};
</script>
