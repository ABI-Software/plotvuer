<template>
  <div class="container">
    <div v-if="plotTitle" class="plot-title">{{ plotTitle }}</div>
    <div class="plot-area">
      <OpenCORPlot v-if="plotData" ref="plot" :data="plotData" theme="light" />
    </div>
    <div v-if="selectorUi" class="chooser-container" :class="{ inactive: loading }">
      <span>
        <el-select
          ref="selectBox"
          v-model="filterX"
          class="channel-select"
          size="large"
          multiple
          filterable
          collapse-tags
          default-first-option
          :teleported="false"
          placeholder="select"
        >
          <el-option v-for="item in traceNames" :key="item" :label="item" :value="item"></el-option>
        </el-select>
      </span>
      <span>
        <el-button class="view-heatmap-button" @click="filterPlot">Filter plot</el-button>
      </span>
    </div>
  </div>
</template>

<script>
import { markRaw, toRaw } from 'vue';
import OpenCORPlot from '@opencor/plot';
import '@opencor/plot/style.css';
import { toOpenCORPlotData } from '@abi-software/plotdatahelpers';
import DataManager from '@/js/data_manager';
import PlotCommon from '@/mixins/plot_common';

export default {
  name: 'TimeseriesPlot',
  components: { OpenCORPlot },
  mixins: [PlotCommon],
  data: function () {
    return {
      dataValues: markRaw([]),
      filterX: [],
      parsedData: null,
      plotData: null,
      plotTitle: '',
      time: markRaw([]),
      traceData: null,
      traceNames: [],
      xAxisLabel: 'time',
    };
  },
  computed: {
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
  watch: {
    sourceData: function () {
      this.loadData(this.sourceData);
    },
  },
  mounted: function () {
    this.loadData(this.sourceData);
  },
  methods: {
    /**
     * Draw Plotly-shaped traces and layout with @opencor/plot.
     */
    renderPlot(data, layout) {
      const { data: plotData, title, ranges } = toOpenCORPlotData(toRaw(data), toRaw(layout));
      this.plotTitle = title;
      // @opencor/plot only watches for a new data object, and doesn't need its
      // (large) arrays to be reactive.
      this.plotData = markRaw(plotData);
      if (ranges.x || ranges.y) {
        this.$nextTick(() => {
          this.$refs.plot?.setRanges({ x: ranges.x ?? undefined, y: ranges.y ?? undefined });
        });
      }
    },
    loadData(sourceData) {
      if (sourceData.url) {
        this.loading = true;
        DataManager.loadFile(sourceData.url, this.dataReady); // Use url
      } else {
        const layout = this.plotLayout ? this.plotLayout : this.layout;
        this.renderPlot(this.sourceData.data, layout);
      }
    },
    dataReady(data) {
      const start = Date.now();
      if (this.fullMetadata['no-header']) {
        DataManager.loadFile(this.supplementalData[0].url, this.headerDataReady);
      }
      this.loading = false;
      // this.handleResize()
      this.parsedData = markRaw(data);
      this.findYaxesCols();
      this.populateTime();
      this.populateDataValues();
      if (!this.fullMetadata['no-header']) {
        this.populateXaxisLabel();
        this.populateTraceNames();
      }
      this.createPlot(this.time, this.xAxisLabel, this.dataValues, this.traceNames);
      console.log(Date.now() - start);
    },
    headerDataReady(data) {
      this.traceData = markRaw(data);
      this.populateXaxisLabel();
      this.populateTraceNames();
      if (!this.loading) {
        this.createPlot(this.time, this.xAxisLabel, this.dataValues, this.traceNames);
      }
    },
    filterPlot() {
      let xTraceNames = this.filterX;
      if (xTraceNames.length === 0) {
        this.createPlot(this.time, this.xAxisLabel, this.dataValues, this.traceNames);
        return;
      }
      let colIndeces = [];
      for (let i of xTraceNames) {
        colIndeces.push(this.fullMetadata['y-axes-columns'][this.traceNames.indexOf(i)]);
      }
      let all_data = this.parsedData.data;
      if (!this.fullMetadata['no-header']) {
        all_data = all_data.slice(1);
      }
      let datat = [];
      for (let col of colIndeces) {
        const filteredCol = all_data.map((row) => {
          return row[col];
        });
        datat.push(filteredCol);
      }
      this.createPlot(this.time, this.xAxisLabel, datat, xTraceNames);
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
    findYaxesCols() {
      if (this.fullMetadata['y-axes-columns'].length === 0) {
        let yCols = Array(this.parsedData.data[0].length).keys(); // count up to number of coloumns
        yCols.shift();
        yCols.shift(); // remove first two values
        this.fullMetadata['y-axes-columns'] = yCols;
      }
    },
    populateXaxisLabel() {
      if (this.fullMetadata['no-header']) {
        this.xAxisLabel = this.traceData.data[0][this.fullMetadata['x-axis-column']];
      } else {
        this.xAxisLabel = this.parsedData.data[0][this.fullMetadata['x-axis-column']];
      }
    },
    populateTraceNames() {
      if (this.fullMetadata['no-header']) {
        this.traceNames.splice(0, this.traceNames.length);
        for (let col of this.fullMetadata['y-axes-columns']) {
          this.traceNames.push(this.traceData.data[0][col]);
        }
      } else {
        this.traceNames = [];
        for (let col of this.fullMetadata['y-axes-columns']) {
          this.traceNames.push(this.parsedData.data[0][col]);
        }
      }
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

.plot-title {
  flex: none;
  padding: 4px 8px;
  overflow: hidden;
  font-size: 16px;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* @opencor/plot fills its container, which therefore needs a height. */
.plot-area {
  flex: 1 1 auto;
  min-height: 160px;
}

.chooser-container {
  flex: none;
}

.channel-select {
  max-width: 320px;
  margin: 8px;
  margin-left: 0px;
  margin-right: 16px;
  border-radius: 4px;
  box-shadow: 0 2px 4px 0 rgba(0, 0, 0, 0.12);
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

.el-select-dropdown__item {
  font-family: Arial, Helvetica, sans-serif;
}
</style>
