<template>
  <div class="plotvuer_parent" data-help-scope>
    <template v-if="plotType != '-plot'">
      <component
        :is="plotType"
        :sourceData="dataSource"
        :plotLayout="layout"
        :version="metadata.version"
        :metadata="metadata.attrs"
        :selectorUi="selectorUi"
        :supplementalData="supplementalData"
        @error="onError"
      ></component>
    </template>
  </div>
</template>

<script>
import TimeseriesPlot from './TimeseriesPlot.vue';
import HeatmapPlot from './HeatmapPlot.vue';
import { collectHelpModeSteps } from '@abi-software/map-utilities';
const KNOWN_VERSIONS = ['1.2.0', '1.1.0'];

export default {
  name: 'PlotVuer',
  components: {
    TimeseriesPlot,
    HeatmapPlot,
  },
  props: {
    /**
     * The object with `url` property
     * where the `url` is the source url to load the data.
     */
    dataSource: {
      type: Object,
      required: true,
      default: () => {},
    },
    /**
     * The metadata object
     * with `version`, `type`, and `attrs` properties.
     */
    metadata: {
      type: Object,
      required: true,
      validator: function (value) {
        return KNOWN_VERSIONS.includes(value.version) && value.type === 'plot';
      },
    },
    /**
     * The plotLayout for UI.
     */
    plotLayout: {
      type: Object,
      /**
       * `{
       * paper_bgcolor: 'rgba(0,0,0,0)',
          plot_bgcolor: 'rgba(0,0,0,0)',
          autosize: true,
          margin: {
            t: 25,
            l: 55,
            r: 55,
            b: 90,
            pad: 4
          },
          loading: false,
          options: {
            responsive: true,
            scrollZoom: true
          }
       * }`
       */
      default: () => {
        return {
          paper_bgcolor: 'rgba(0,0,0,0)',
          plot_bgcolor: 'rgba(0,0,0,0)',
          autosize: true,
          margin: {
            t: 25,
            l: 55,
            r: 55,
            b: 90,
            pad: 4,
          },
          loading: false,
          options: {
            responsive: true,
            scrollZoom: true,
          },
        };
      },
    },
    /**
     * The supplemental data to load.
     */
    supplementalData: {
      type: Array,
      default: () => [],
    },
    /**
     * The option to show the selector UI.
     */
    selectorUi: {
      type: Boolean,
      default: true,
    },
  },
  emits: [
    /**
     * Emitted with an `Error` when the source data can't be plotted, in which case the plot is
     * replaced by a message: its file can't be downloaded (e.g. `error.message` is
     * `'Not Found'`, or a message of plotvuer's own over HTTP/2), or it has no data that can
     * be plotted (e.g. no numbers) or can't be read. It is also emitted when a supplemental
     * file can't be downloaded, but the plot is then still shown.
     */
    'error',
  ],
  computed: {
    plotType: function () {
      return this.metadata.attrs.style + '-plot';
    },
    layout: function () {
      // return layout in metadat if it exists. If not use the prop
      let layout = this.metadata
        ? this.metadata.attrs
          ? this.metadata.attrs.layout
            ? this.metadata.attrs.layout
            : this.plotLayout
          : this.plotLayout
        : this.plotLayout;
      return layout;
    },
  },
  methods: {
    /**
     * @public
     * Function to get the help mode steps of this plot, from the elements with ``v-help-mode``,
     * to be used with ``HelpModeTour`` and ``HelpModeHover`` from ``@abi-software/map-utilities``.
     * @returns {Array} The list of help steps.
     */
    getHelpModeSteps: function () {
      return collectHelpModeSteps(this.$el);
    },
    onError: function (error) {
      this.$emit('error', error);
    },
  },
};
</script>

<style scoped>
.plotvuer_parent {
  height: 100%;
  min-height: 160px;
  width: 100%;
  padding-bottom: 8px;
  position: relative;
  overflow: hidden;
  box-sizing: border-box;
}
</style>

<style>
.inactive {
  pointer-events: none;
  opacity: 0.4;
}

/* What replaces a plot whose source data can't be plotted. */
.plotvuer_parent .plot-error {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 160px;
  box-sizing: border-box;
  padding: 16px;
  color: var(--el-text-color-regular, #606266);
  font-size: 14px;
  text-align: center;
}

/* The controls below a plot: its filters (which wrap onto more lines if needed), then its zoom
   icons at the right end. */
.plotvuer_parent .chooser-container {
  display: flex;
  align-items: center;
}

.plotvuer_parent .chooser-container > .filters {
  flex: 1 1 auto;
  min-width: 0;
}

/* At the bottom right, even when the filters take several lines (in the same 8px margins). */
.plotvuer_parent .chooser-container > .zoom-controls {
  align-self: flex-end;
  margin: 8px 8px 8px auto;
}

.plotvuer_parent,
.plotvuer-select-popper {
  --el-color-primary: #8300bf;
  --el-color-primary-light-7: #dab3ec;
  --el-color-primary-light-8: #e6ccf2;
  --el-color-primary-light-9: #f3e6f9;
}

.plotvuer_parent .channel-select .el-select__wrapper {
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  box-shadow: none;
  background-color: #fff;
  color: rgb(48, 49, 51);
  font-weight: 500;
}

.plotvuer_parent .channel-select .el-select__wrapper.is-focused {
  border-color: var(--el-color-primary);
}

.plotvuer-select-popper .el-select-dropdown__item {
  font-family: Asap, sans-serif;
  text-align: left;
}

.plotvuer-select-popper .el-select-dropdown__item.is-selected {
  color: var(--el-color-primary);
  font-weight: normal;
}
</style>
