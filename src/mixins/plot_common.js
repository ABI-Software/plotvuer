import { helpModeDirective } from '@abi-software/map-utilities';
import { toNumber } from '@/js/uplot/convert';

// What replaces a plot whose source data can't be plotted.
export const NO_DATA_MESSAGE = 'Unable to show the plot: the file has no data that can be plotted.';
export const READ_ERROR_MESSAGE = 'Unable to show the plot: the file could not be read.';

/** Whether a value (e.g. a CSV cell) is a number. */
export function isNumeric(value) {
  return toNumber(value) !== null;
}

export default {
  directives: {
    helpMode: helpModeDirective,
  },
  emits: ['error'],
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
      // The message shown instead of the plot when its source data can't be plotted.
      errorMessage: '',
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
  methods: {
    /**
     * The source data can't be plotted: replace the plot (see `clearPlot()`, which each plot
     * defines) with `message`, and emit an `error` event with `error`, or an `Error` of
     * `message`.
     */
    showError(message, error = new Error(message)) {
      this.loading = false;
      this.errorMessage = message;
      this.clearPlot();
      this.$emit('error', error);
    },
    /**
     * The file couldn't be downloaded. The `error` event gets the `Error` of PapaParse (e.g. with
     * the message `'Not Found'`), or one of our own over HTTP/2, where PapaParse's has no
     * message, since the response has no status text.
     */
    loadError(error) {
      const reason = error?.message;
      this.showError(
        `Unable to show the plot: the file could not be downloaded${reason ? ` (${reason})` : ''}.`,
        error instanceof Error && reason
          ? error
          : new Error(reason || 'The file could not be downloaded.'),
      );
    },
    /**
     * A supplemental file (e.g. the header of a file that has none) couldn't be downloaded:
     * the plot can still be shown, so only emit an `error` event.
     */
    supplementalLoadError(error) {
      this.$emit(
        'error',
        error instanceof Error && error.message
          ? error
          : new Error(error?.message || 'The supplemental file could not be downloaded.'),
      );
    },
  },
};
