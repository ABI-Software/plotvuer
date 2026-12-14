<template>
  <div class="zoom-controls">
    <map-svg-sprite-color />
    <el-popover
      content="Zoom in"
      placement="left"
      :teleported="false"
      trigger="hover"
      width="max-content"
      :show-after="tooltipDelay"
      :hide-after="tooltipDelay"
      popper-class="plot-popper"
    >
      <template #reference>
        <map-svg-icon
          icon="zoomIn"
          class="icon-button zoom-in"
          v-help-mode="{
            id: 'plot-zoom-in',
            area: 'zoom',
            title: 'Zoom in',
            description:
              'Zoom in to see more detail. You can also scroll on the plot, or drag across the part to zoom into.',
            placement: 'left',
          }"
          @click="$emit('zoom-in')"
        />
      </template>
    </el-popover>
    <el-popover
      content="Zoom out"
      placement="top-end"
      :teleported="false"
      trigger="hover"
      width="max-content"
      :show-after="tooltipDelay"
      :hide-after="tooltipDelay"
      popper-class="plot-popper"
    >
      <template #reference>
        <map-svg-icon
          icon="zoomOut"
          class="icon-button zoom-out"
          v-help-mode="{
            id: 'plot-zoom-out',
            area: 'zoom',
            title: 'Zoom out',
            description: 'Zoom out to see more. You can also scroll on the plot.',
            placement: 'top',
          }"
          @click="$emit('zoom-out')"
        />
      </template>
    </el-popover>
    <el-popover
      content="Reset zoom"
      placement="top"
      :teleported="false"
      trigger="hover"
      width="max-content"
      :show-after="tooltipDelay"
      :hide-after="tooltipDelay"
      popper-class="plot-popper"
    >
      <template #reference>
        <map-svg-icon
          icon="resetZoom"
          class="icon-button reset-zoom"
          v-help-mode="{
            id: 'plot-zoom-reset',
            area: 'zoom',
            title: 'Reset zoom',
            description:
              'Reset the zoom and position so the whole plot fits in this view. You can also double-click on the plot.',
            placement: 'top',
          }"
          @click="$emit('reset')"
        />
      </template>
    </el-popover>
  </div>
</template>

<script>
import { MapSvgSpriteColor, MapSvgIcon } from '@abi-software/svg-sprite';
import { helpModeDirective } from '@abi-software/map-utilities';

/**
 * The zoom icons (zoom in, zoom out and reset) shown at the right end of the controls below a
 * plot, which emit `zoom-in`, `zoom-out` and `reset` for the plot to act on.
 */
export default {
  name: 'PlotControls',
  components: {
    MapSvgSpriteColor,
    MapSvgIcon,
  },
  directives: {
    helpMode: helpModeDirective,
  },
  emits: ['zoom-in', 'zoom-out', 'reset'],
  data: function () {
    return {
      tooltipDelay: 500,
    };
  },
};
</script>

<style scoped>
/* The icons look like the zoom icons of the other map viewers (e.g. scaffoldvuer). */
.zoom-controls {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}

.icon-button {
  height: 24px !important;
  width: 24px !important;
  padding: 4px;
  color: #8300bf;
  cursor: pointer;
}

.icon-button:focus {
  outline: none;
}

:deep(.plot-popper.el-popper) {
  padding: 6px 4px;
  font-size: 12px;
  color: rgb(48, 49, 51);
  background-color: #f3ecf6;
  border: 1px solid #8300bf;
  white-space: nowrap;
  min-width: unset;
  pointer-events: none;
}

:deep(.plot-popper.el-popper .el-popper__arrow::before) {
  border-color: #8300bf;
  background-color: #f3ecf6;
}
</style>
