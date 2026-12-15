<template>
  <div ref="plotContainer" class="container">
    <div v-if="errorMessage" class="plot-error" role="alert">{{ errorMessage }}</div>
    <div v-show="!errorMessage" ref="plotlyplot" class="vue-plotly" />
    <div
      v-if="selectorUi && !errorMessage"
      class="chooser-container"
      :class="{ inactive: loading }"
    >
      <!-- Virtualised selects: heatmaps can have tens of thousands of rows, which
           el-select (one el-option each) takes minutes to set up. -->
      <div class="filters">
        <span>
          <el-select-v2
            v-model="filterX"
            class="channel-select"
            :options="columnOptions"
            v-help-mode="{
              id: 'plot-column-select',
              area: 'plot-filter',
              title: 'Columns',
              description: 'Choose the columns to show. You can type to search the list.',
              placement: 'bottom',
            }"
            popper-class="plotvuer-select-popper"
            multiple
            filterable
            collapse-tags
            default-first-option
            placeholder="Select"
          />
        </span>
        <span>
          <el-select-v2
            v-model="filterY"
            class="channel-select"
            :options="rowOptions"
            v-help-mode="{
              id: 'plot-row-select',
              area: 'plot-filter',
              title: 'Rows',
              description: 'Choose the rows to show. You can type to search the list.',
              placement: 'bottom',
            }"
            popper-class="plotvuer-select-popper"
            multiple
            filterable
            collapse-tags
            default-first-option
            placeholder="Select"
          />
        </span>
        <span>
          <el-button
            class="view-heatmap-button"
            v-help-mode="{
              id: 'plot-filter-apply',
              area: 'plot-filter',
              title: 'Filter plot',
              description: 'Update the plot to show only the chosen rows and columns.',
              placement: 'bottom',
            }"
            @click="filterPlot"
          >
            Filter plot
          </el-button>
        </span>
        <span>
          <el-button
            class="view-heatmap-button"
            v-help-mode="{
              id: 'plot-log-toggle',
              area: 'plot-filter',
              title: 'Toggle log',
              description: 'Switch the values between a linear and a log scale.',
              placement: 'bottom',
            }"
            @click="logToggle"
          >
            Toggle log
          </el-button>
        </span>
      </div>
      <PlotControls @zoom-in="zoom(0.5)" @zoom-out="zoom(2)" @reset="resetZoom" />
    </div>
  </div>
</template>

<script>
import { markRaw, toRaw } from 'vue';
import { createChart } from '@/js/uplot/chart';
import DataManager from '@/js/data_manager';
import PlotCommon, { isNumeric, NO_DATA_MESSAGE, READ_ERROR_MESSAGE } from '@/mixins/plot_common';
import PlotControls from './PlotControls.vue';

export default {
  name: 'HeatmapPlot',
  components: { PlotControls },
  mixins: [PlotCommon],
  data: function () {
    return {
      columnHeaders: [],
      rowHeaders: [],
      dataValues: markRaw([]),
      filterX: [],
      filterY: [],
      loading: false,
      logScale: false,
      logDataValues: markRaw([]),
      resizeObserver: null,
    };
  },
  computed: {
    fullMetadata() {
      let metadata = JSON.parse(JSON.stringify(this.metadata));
      if (!metadata.columnHeaderSize) {
        metadata.columnHeaderSize = 1;
      }
      if (!metadata.columnHeaderIndex) {
        metadata.columnHeaderIndex = 0;
      }
      if (!metadata.rowHeaderSize) {
        metadata.rowHeaderSize = 1;
      }
      if (!metadata.rowHeaderIndex) {
        metadata.rowHeaderIndex = 0;
      }
      return metadata;
    },
    // Whether the metadata asks for a log scale when the data is loaded. "Toggle log" switches
    // between the two either way.
    logScaleEnabled() {
      return this.metadata?.logScale ? true : false;
    },
    plotTitle() {
      return this.logScale ? this.title + ' (Log scale)' : this.title;
    },
    // Options are valued by index, since labels can repeat (e.g. gene names).
    columnOptions() {
      return markRaw(
        this.columnHeaders.map((item, index) => ({ label: String(item ?? ''), value: index })),
      );
    },
    rowOptions() {
      return markRaw(
        this.rowHeaders.map((item, index) => ({ label: String(item ?? ''), value: index })),
      );
    },
  },
  mounted: function () {
    this.loadData(this.sourceData);
    this.resizeObserver = new ResizeObserver(() => {
      if (this.chart) {
        this.chart.resize();
      }
    });
    this.resizeObserver.observe(this.$refs.plotContainer);
  },
  beforeUnmount: function () {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    if (this.chart) {
      this.chart.destroy();
      this.chart = null;
    }
  },
  methods: {
    /**
     * Draw Plotly-shaped traces and layout with uPlot.
     */
    renderPlot(data, layout) {
      const rawData = toRaw(data);
      const rawLayout = toRaw(layout);
      const config = toRaw(this.options);
      if (this.chart) {
        this.chart.react(rawData, rawLayout, config);
      } else {
        this.chart = createChart(this.$refs.plotlyplot, {
          data: rawData,
          layout: rawLayout,
          config,
        });
      }
    },
    clearPlot() {
      if (this.chart) {
        this.chart.destroy();
        this.chart = null;
      }
    },
    /**
     * Zoom about the centre of the view (in with a factor below 1, out with one above 1), but
     * not out beyond the whole heatmap, as the zoom icons do.
     */
    zoom(factor) {
      this.chart?.zoom(factor);
    },
    resetZoom() {
      this.chart?.resetRange();
    },
    loadData(sourceData) {
      this.errorMessage = '';
      if (sourceData.url) {
        this.loading = true;
        DataManager.loadFile(sourceData.url, this.dataReady, this.loadError);
        return;
      }
      // Plotly-shaped traces. No traces, or traces with no values (e.g. while waiting for some
      // results), are an empty heatmap, but values none of which are numbers aren't.
      const traces = this.sourceData.data ?? [];
      if (!Array.isArray(traces)) {
        this.showError(READ_ERROR_MESSAGE);
        return;
      }
      const values = traces.flatMap((trace) =>
        Array.isArray(trace?.z) ? trace.z.flatMap((row) => (Array.isArray(row) ? row : [])) : [],
      );
      if (values.length > 0 && !values.some(isNumeric)) {
        this.showError(NO_DATA_MESSAGE);
        return;
      }
      try {
        const layout = this.sourceData.layout ? this.sourceData.layout : this.layout;
        this.renderPlot(traces, layout);
      } catch (error) {
        console.error('plotvuer:', error);
        this.showError(READ_ERROR_MESSAGE);
      }
    },
    dataReady(data) {
      this.loading = false;
      // The selections hold indices into the previous data.
      this.filterX = [];
      this.filterY = [];
      // E.g. an empty file, or a page (rather than a CSV file) with no numbers in it.
      const rows = data?.data;
      if (!Array.isArray(rows) || !rows.some((row) => Array.isArray(row) && row.some(isNumeric))) {
        this.showError(NO_DATA_MESSAGE);
        return;
      }
      try {
        this.populateColumnHeaders(data);
        this.populateRowHeaders(data);
        this.populateDataValues(data);
      } catch (error) {
        console.error('plotvuer:', error);
        this.showError(READ_ERROR_MESSAGE);
        return;
      }
      // The values (i.e. without the header rows and columns) need at least one number.
      if (
        this.columnHeaders.length === 0 ||
        this.rowHeaders.length === 0 ||
        !this.dataValues.some((row) => row.some(isNumeric))
      ) {
        this.showError(NO_DATA_MESSAGE);
        return;
      }
      // The log values of the previous data, if any, no longer apply.
      this.logDataValues = markRaw([]);
      this.logScale = this.logScaleEnabled;
      try {
        this.drawPlot();
      } catch (error) {
        console.error('plotvuer:', error);
        this.showError(READ_ERROR_MESSAGE);
      }
    },
    /**
     * The values to plot: the log values (computed when first needed) on a log scale.
     */
    plottedValues() {
      if (!this.logScale) return this.dataValues;
      if (this.logDataValues.length !== this.dataValues.length) {
        this.logDataValues = markRaw(this.dataValues.map((row) => row.map((c) => Math.log10(c))));
      }
      return this.logDataValues;
    },
    logToggle() {
      this.logScale = !this.logScale;
      this.drawPlot();
    },
    filterPlot() {
      this.drawPlot();
    },
    /**
     * Draw the chosen columns and rows (filterX and filterY hold their indices), or all of
     * them, on the current scale.
     */
    drawPlot() {
      const values = this.plottedValues();
      if (this.filterX.length === 0 && this.filterY.length === 0) {
        this.createPlot(this.columnHeaders, this.rowHeaders, values, 'heatmap');
        return;
      }
      const colIndexes =
        this.filterX.length > 0 ? [...this.filterX] : this.columnHeaders.map((_, i) => i);
      const rowIndexes =
        this.filterY.length > 0 ? [...this.filterY] : this.rowHeaders.map((_, i) => i);
      const datat = rowIndexes.map((row) => colIndexes.map((col) => values[row]?.[col]));
      this.createPlot(
        colIndexes.map((col) => this.columnHeaders[col]),
        rowIndexes.map((row) => this.rowHeaders[row]),
        datat,
        'heatmap',
      );
    },
    createPlot(xValues, yValues, zValues, plotType) {
      var tdata = [
        {
          x: xValues,
          y: yValues,
          z: zValues,
          type: plotType,
        },
      ];
      const heatmapLayout = { title: { text: this.plotTitle } };
      const layout = { ...this.layout, ...heatmapLayout, ...this.plotLayout };
      this.renderPlot(tdata, layout);
    },
    populateColumnHeaders(parsedData) {
      let all_data = parsedData.data;
      let headers = [...all_data[this.fullMetadata.columnHeaderIndex]];
      this.columnHeaders = headers.slice(this.fullMetadata.rowHeaderSize);
    },
    populateRowHeaders(parsedData) {
      let all_data = parsedData.data;
      const col = all_data.map((row) => {
        return row[this.fullMetadata.rowHeaderIndex];
      });
      this.rowHeaders = col.slice(this.fullMetadata.columnHeaderSize);
    },
    populateDataValues(parsedData) {
      let all_data = parsedData.data;
      const headers_removed = all_data.slice(this.fullMetadata.columnHeaderSize);
      this.dataValues = markRaw(
        headers_removed.map((row) => {
          return row.slice(this.fullMetadata.rowHeaderSize);
        }),
      );
    },
  },
};
</script>

<style scoped>
/* The look of the selects is in PlotVuer.vue. */
.channel-select {
  min-width: 220px;
  max-width: 320px;
  margin: 8px;
  margin-left: 0px;
  margin-right: 16px;
}
.view-heatmap-button {
  border-radius: 4px;
  box-shadow: 0 2px 4px 0 rgba(0, 0, 0, 0.12);
  border: solid 1px #d8dce6;
  background-color: #8300bf;
  margin: 8px;
  margin-left: 0px;
  margin-right: 16px;

  font-size: 14px;
  font-weight: 500;
  font-stretch: normal;
  font-style: normal;
  line-height: 1;
  letter-spacing: normal;
  color: white;
}
</style>
