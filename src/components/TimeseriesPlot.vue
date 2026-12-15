<template>
  <div class="container">
    <div class="plot-area">
      <div v-if="errorMessage" class="plot-error" role="alert">{{ errorMessage }}</div>
      <template v-else-if="plotData">
        <OpenCORPlot
          ref="plot"
          :data="plotData"
          :showLegend="showLegend"
          theme="light"
          @rangesUpdated="onRangesUpdated"
          @axesUpdated="onAxesUpdated"
        />
      </template>
    </div>
    <div
      v-if="selectorUi && !errorMessage"
      class="chooser-container"
      :class="{ inactive: loading }"
    >
      <div class="filters">
        <span>
          <el-select-v2
            v-model="filterX"
            class="channel-select"
            :options="traceOptions"
            v-help-mode="{
              id: 'plot-channel-select',
              area: 'plot-filter',
              title: 'Channels',
              description: 'Choose the channels to show. You can type to search the list.',
              placement: 'bottom',
            }"
            popper-class="plotvuer-select-popper"
            multiple
            filterable
            collapse-tags
            default-first-option
            :teleported="false"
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
              description: 'Update the plot to show only the chosen channels.',
              placement: 'bottom',
            }"
            @click="filterPlot"
          >
            Filter plot
          </el-button>
        </span>
      </div>
      <PlotControls @zoom-in="zoom(0.5)" @zoom-out="zoom(2)" @reset="resetZoom" />
    </div>
  </div>
</template>

<script>
import { markRaw, toRaw } from 'vue';
import OpenCORPlot from '@opencor/plot';
import '@opencor/plot/style.css';
import { toOpenCORPlotData, traceName } from '@/js/opencorplot';
import { zoomRange } from '@/js/zoom';
import DataManager from '@/js/data_manager';
import PlotCommon, { isNumeric, NO_DATA_MESSAGE, READ_ERROR_MESSAGE } from '@/mixins/plot_common';
import PlotControls from './PlotControls.vue';

export default {
  name: 'TimeseriesPlot',
  components: { OpenCORPlot, PlotControls },
  mixins: [PlotCommon],
  data: function () {
    return {
      dataValues: markRaw([]),
      filterX: [],
      // The ranges of the axes and, from when they weren't zoomed, of the whole plot, and
      // whether the axes are logarithmic, for the zoom icons.
      ranges: null,
      fullRanges: { x: null, y: null },
      logAxes: { x: false, y: false },
      parsedData: null,
      plotData: null,
      // As in Plotly: only with several traces, unless the layout says otherwise (`showlegend`).
      showLegend: true,
      time: markRaw([]),
      traceData: null,
      traceNames: [],
      xAxisLabel: 'time',
    };
  },
  computed: {
    // Options are valued by index, since trace names can repeat.
    traceOptions() {
      return markRaw(
        this.traceNames.map((name, index) => ({ label: String(name ?? ''), value: index })),
      );
    },
    fullMetadata() {
      let metadata = JSON.parse(JSON.stringify(this.metadata));
      if (!metadata['y-axes-columns']) {
        metadata['y-axes-columns'] = [];
      }
      if (!metadata['x-axis-column']) {
        metadata['x-axis-column'] = 0;
      }
      if (!metadata['no-header']) {
        metadata['no-header'] = false;
      }
      if (!metadata['row-major']) {
        metadata['row-major'] = false;
      }
      return metadata;
    },
  },
  mounted: function () {
    this.loadData(this.sourceData);
  },
  methods: {
    /**
     * Draw Plotly-shaped traces and layout with @opencor/plot, which also draws the titles,
     * the labels of non-numeric x values (e.g. times of day) and the ranges of the layout.
     */
    renderPlot(data, layout) {
      const { data: plotData } = toOpenCORPlotData(toRaw(data), toRaw(layout));
      this.showLegend =
        typeof layout?.showlegend === 'boolean' ? layout.showlegend : plotData.traces.length > 1;
      // @opencor/plot only watches for a new data object, and doesn't need its
      // (large) arrays to be reactive.
      this.plotData = markRaw(plotData);
    },
    clearPlot() {
      this.plotData = null;
    },
    onRangesUpdated(ranges) {
      this.ranges = ranges;
      if (!ranges.zoomed.x) this.fullRanges.x = ranges.x;
      if (!ranges.zoomed.y) this.fullRanges.y = ranges.y;
    },
    onAxesUpdated(settings) {
      this.logAxes = { x: settings.x.log, y: settings.y.log };
    },
    /**
     * Zoom both axes about the centre of the view (in with a factor below 1, out with one
     * above 1), but not out beyond the whole plot, as the zoom icons do.
     */
    zoom(factor) {
      if (!this.ranges) return;
      this.$refs.plot?.setRanges(
        {
          x: zoomRange(this.ranges.x, factor, this.fullRanges.x, this.logAxes.x),
          y: zoomRange(this.ranges.y, factor, this.fullRanges.y, this.logAxes.y),
        },
        { animate: true },
      );
    },
    resetZoom() {
      this.$refs.plot?.setRanges({ x: null, y: null }, { animate: true });
    },
    /** Whether the plot has at least one point, i.e. an x and a y that are both numbers. */
    hasPoints() {
      return (this.plotData?.traces ?? []).some((trace) =>
        trace.y.some((y, i) => Number.isFinite(y) && Number.isFinite(trace.x[i])),
      );
    },
    loadData(sourceData) {
      this.errorMessage = '';
      if (sourceData.url) {
        this.loading = true;
        DataManager.loadFile(sourceData.url, this.dataReady, this.loadError);
        return;
      }
      // Plotly-shaped traces. No traces, or traces with no values (e.g. while waiting for the
      // results of a simulation), are an empty plot, but values none of which can be plotted
      // aren't.
      const traces = this.sourceData.data ?? [];
      if (!Array.isArray(traces)) {
        this.showError(READ_ERROR_MESSAGE);
        return;
      }
      try {
        const layout = this.plotLayout ? this.plotLayout : this.layout;
        this.renderPlot(traces, layout);
      } catch (error) {
        console.error('plotvuer:', error);
        this.showError(READ_ERROR_MESSAGE);
        return;
      }
      const hasValues = this.plotData.traces.some((trace) => trace.y.length > 0);
      if (hasValues && !this.hasPoints()) {
        this.showError(NO_DATA_MESSAGE);
      }
    },
    dataReady(data) {
      const start = Date.now();
      this.loading = false;
      // The selection holds indices into the previous data.
      this.filterX = [];
      // E.g. an empty file, or a page (rather than a CSV file) with no numbers in it.
      const rows = data?.data;
      if (!Array.isArray(rows) || !rows.some((row) => Array.isArray(row) && row.some(isNumeric))) {
        this.showError(NO_DATA_MESSAGE);
        return;
      }
      try {
        this.parsedData = markRaw(data);
        this.findXaxisCol();
        this.findYaxesCols();
        this.populateTime();
        this.populateDataValues();
        if (this.fullMetadata['no-header']) {
          // The header of the previous file no longer applies.
          this.traceData = null;
        } else {
          this.populateXaxisLabel();
        }
        this.populateTraceNames();
        this.createPlot(this.time, this.xAxisLabel, this.dataValues, this.traceNames);
      } catch (error) {
        console.error('plotvuer:', error);
        this.showError(READ_ERROR_MESSAGE);
        return;
      }
      if (!this.hasPoints()) {
        this.showError(NO_DATA_MESSAGE);
        return;
      }
      if (this.fullMetadata['no-header'] && this.supplementalData[0]?.url) {
        DataManager.loadFile(
          this.supplementalData[0].url,
          this.headerDataReady,
          this.supplementalLoadError,
        );
      }
      console.log(Date.now() - start);
    },
    headerDataReady(data) {
      // The plot is still shown (with numbered names) if the header can't be used.
      if (this.errorMessage) return;
      try {
        this.traceData = markRaw(data);
        this.populateXaxisLabel();
        this.populateTraceNames();
        this.createPlot(this.time, this.xAxisLabel, this.dataValues, this.traceNames);
      } catch (error) {
        console.error('plotvuer:', error);
        this.supplementalLoadError(new Error('The supplemental file could not be read.'));
      }
    },
    filterPlot() {
      // filterX holds trace indices, which index both dataValues and traceNames.
      if (this.filterX.length === 0) {
        this.createPlot(this.time, this.xAxisLabel, this.dataValues, this.traceNames);
        return;
      }
      const traces = [...this.filterX];
      this.createPlot(
        this.time,
        this.xAxisLabel,
        traces.map((i) => this.dataValues[i]),
        traces.map((i) => this.traceNames[i]),
      );
    },
    createPlot(xValues, xValuesLabel, yValues, traceNames) {
      let tdata = [];
      for (let i = 0; i < yValues.length; i++) {
        tdata.push({
          type: 'scatter',
          mode: 'lines',
          name: traceNames[i],
          x: xValues,
          y: yValues[i],
        });
      }
      let currentLayout = this.plotLayout ? this.plotLayout : this.layout;
      let newContent = { title: { text: this.title }, xaxis: { title: { text: xValuesLabel } } };
      let tlayout = { ...toRaw(currentLayout), ...newContent };
      this.renderPlot(tdata, tlayout);
    },
    /**
     * 'x-axis-column' may also be a column name from the header row (or a number given as
     * text): turn it into a column number, falling back to the first column.
     */
    findXaxisCol() {
      const xColumn = this.fullMetadata['x-axis-column'];
      if (typeof xColumn !== 'string') return;
      const wanted = xColumn.trim();
      let index = -1;
      if (/^\d+$/.test(wanted)) {
        index = Number(wanted);
      } else if (!this.fullMetadata['no-header']) {
        const headers = this.parsedData.data[0] ?? [];
        index = headers.findIndex(
          (header) => String(header).trim().toLowerCase() === wanted.toLowerCase(),
        );
      }
      if (index < 0 || index >= (this.parsedData.data[0]?.length ?? 0)) {
        console.warn(`plotvuer: no column "${xColumn}" for x, using the first column.`);
        index = 0;
      }
      this.fullMetadata['x-axis-column'] = index;
    },
    findYaxesCols() {
      if (this.fullMetadata['y-axes-columns'].length === 0) {
        // No y columns given: plot every other column than the x one that has numbers
        // (looking at the first rows), leaving out text columns such as dates.
        const xColumn = this.fullMetadata['x-axis-column'];
        const rows = this.parsedData.data.slice(this.fullMetadata['no-header'] ? 0 : 1, 101);
        const hasNumbers = (column) =>
          rows.some((row) => {
            const value = String(row[column] ?? '').trim();
            return value !== '' && Number.isFinite(Number(value));
          });
        this.fullMetadata['y-axes-columns'] = [
          ...Array(this.parsedData.data[0].length).keys(),
        ].filter((column) => column !== xColumn && hasNumbers(column));
      }
    },
    populateXaxisLabel() {
      if (this.fullMetadata['no-header']) {
        this.xAxisLabel = this.traceData.data[0][this.fullMetadata['x-axis-column']];
      } else {
        this.xAxisLabel = this.parsedData.data[0][this.fullMetadata['x-axis-column']];
      }
    },
    /**
     * The names of the traces, from the header row (of the file, or of its supplemental file),
     * if any. A trace without a name is named after its position among all the traces (e.g.
     * `trace 3`), as in the legend, so that the channel select, the legend and a filtered plot
     * all use the same names.
     */
    populateTraceNames() {
      const header =
        (this.fullMetadata['no-header'] ? this.traceData?.data?.[0] : this.parsedData.data[0]) ??
        [];
      this.traceNames = this.fullMetadata['y-axes-columns'].map((col, index) =>
        traceName(header[col], index),
      );
    },
    populateTime() {
      const this_ = this;
      let all_data = this.parsedData.data;
      if (!this.fullMetadata['no-header']) {
        all_data = all_data.slice(1);
      }
      this.time = markRaw(
        all_data.map(function (row) {
          return row[this_.fullMetadata['x-axis-column']];
        }),
      );
    },
    populateDataValues() {
      let all_data = this.parsedData.data;
      if (!this.fullMetadata['no-header']) {
        all_data = all_data.slice(1);
      }
      let datat = [];
      for (let col of this.fullMetadata['y-axes-columns']) {
        const filteredRow = all_data.map((row) => {
          return row[col];
        });
        datat.push(filteredRow);
      }
      this.dataValues = markRaw(datat);
    },
  },
};
</script>

<style scoped>
.container {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* @opencor/plot fills its container, which therefore needs a height. */
.plot-area {
  flex: 1 1 auto;
  min-height: 160px;
}

.chooser-container {
  flex: none;
}

/* The look of the select is in PlotVuer.vue. */
.channel-select {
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
