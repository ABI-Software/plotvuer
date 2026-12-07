import { helpModeDirective } from '@abi-software/map-utilities';

export default {
  directives: {
    helpMode: helpModeDirective,
  },
  props: {
    metadata: {
      type: Object,
      required: true,
    },
    sourceData: {
      type: Object,
      required: true,
    },
    plotLayout: {
      type: Object,
      required: true,
    },
    supplementalData: {
      type: Array,
      required: true,
    },
    version: {
      type: String,
      required: true,
    },
    selectorUi: {
      type: Boolean,
      default: true,
    },
  },
  data: function () {
    return {
      layout: {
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
      },
      loading: false,
      options: {
        responsive: true,
        scrollZoom: true,
      },
    };
  },
  computed: {
    title() {
      const filename = this.sourceData.url.split('\\').pop().split('/').pop();
      return filename.split('.')[0];
    },
  },
  watch: {
    sourceData: function (newSource, oldSource) {
      // A new object for the same source (e.g. `{ url }` written inline in a template, which is
      // recreated on every render) isn't new data: don't reload it, or reset the selections.
      const sameSource = newSource?.url
        ? newSource.url === oldSource?.url
        : newSource?.data === oldSource?.data;
      if (!sameSource) {
        this.loadData(this.sourceData);
      }
    },
  },
};
