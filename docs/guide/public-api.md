# Public API

Import the component and its public TypeScript types from the package root:

```typescript
import { VTour, type ITourStep, type VTourExposedMethods } from '@globalhive/vuejs-tour';
import '@globalhive/vuejs-tour/dist/style.css';
```

## Props

The TypeScript prop interface is `VTourProps`. Use kebab-case for prop names in templates.

| Prop | Default | Purpose |
| --- | --- | --- |
| `steps` | Required | Array of [`ITourStep`](./the-step-type) entries. |
| `name` | `'tour'` | Identifies the tour in the DOM and in saved progress. Use a unique name for each independent tour. |
| `autoStart` | `false` | Start the tour when the component mounts. |
| `startDelay` | `0` | Delay before startup, in milliseconds. |
| `teleportDelay` | `100` | Delay before positioning the initial tooltip, in milliseconds. |
| `restartOnPropChange` | `true` | Restart an open tour when its name or steps array changes. |
| `saveToLocalStorage` | `'never'` | Accepts `'never'`, `'step'`, or `'end'`. See [Saving Progress](./saving-progress). |
| `defaultPlacement` | `'right'` | Tooltip placement if the step doesn't specify one. |
| `margin` | `8` | Gap between the target and tooltip, in pixels. |
| `backdrop` | `false` | Show a backdrop for all steps. A step can also enable its own backdrop. |
| `highlight` | `false` | Highlight targets for all steps. A step can also enable its own highlight. |
| `hideArrow` | `false` | Hide the tooltip arrow. |
| `hideSkip` | `false` | Hide the default Skip button. |
| `buttonLabels` | Built-in labels | Override any of `next`, `back`, `done`, or `skip`. |
| `noScroll` | `false` | Disable automatic scrolling on all steps. |
| `jumpOptions` | See [Jump Options](./jump-options) | Set the scroll duration, offset, easing, callback, and focus behavior. |
| `resizeTimeout` | `250` | Delay before the final reposition after resizing, in milliseconds. |
| `enableA11y` | `false` | Enable focus management, keyboard navigation, and step announcements. |
| `keyboardNav` | `true` | Enable shortcuts when `enableA11y` is also enabled. |
| `ariaLabel` | `'Guided tour'` | Default accessible label for the tooltip. A step can override it. |

## Methods

Use a component ref typed as `VTourExposedMethods`.

| Method | Behavior |
| --- | --- |
| `startTour()` | Start or resume a tour. If the same name and steps are already open, do nothing. Use `onTourStart` if you need to wait until the initial tooltip is ready. |
| `nextStep()` | Move to the next enabled step, or end the tour if there isn't one. |
| `lastStep()` | Move to the previous enabled step. |
| `goToStep(index)` | Go to an enabled step by its zero-based index in the original array. Invalid or disabled indices are ignored. |
| `stopTour()` | Close the tooltip without recording completion. |
| `endTour()` | Close the tooltip, emit `onTourEnd`, and record completion if saving is enabled. |
| `resetTour(shouldRestart = false)` | Close and reset the tour. Clear saved progress if saving is enabled. Pass `true` to restart. |
| `updatePosition()` | Reposition the active step. This also runs its normal scroll and `onAfter` flow. |
| `updateHighlight()` | Refresh the target highlight and backdrop cutout. |
| `updateBackdrop()` | Refresh backdrop visibility. |

## Events

| Event | Payload | When it fires |
| --- | --- | --- |
| `onTourStart` | None | The initial step is ready. |
| `onTourStep` | Original zero-based step index | After an active step is positioned and its `onAfter` hook finishes. |
| `onTourEnd` | None | The tour ends. Calling `stopTour()` does not emit it. |

The first step can emit `onTourStep` before `onTourStart`.

## Slots

| Slot | Slot props |
| --- | --- |
| `content` | `currentStepIndex`, `currentStepData` |
| `actions` | `lastStep`, `nextStep`, `endTour`, `getNextLabel`, `props`, `_CurrentStep` |

The `actions` slot replaces the built-in buttons. `getNextLabel` is the current Next or Done label. The legacy `_CurrentStep` prop is typed as `VTourData` and provides the current, previous, and next indices and step data.

## Disabled step example

B is disabled below. The tour skips it, but C still has index `2`. With accessibility enabled, C is announced as **Step 2 of 2**.

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { VTour, type ITourStep, type VTourExposedMethods } from '@globalhive/vuejs-tour';
import '@globalhive/vuejs-tour/dist/style.css';

const tour = ref<VTourExposedMethods | null>(null);
const started = ref(false);
const steps: ITourStep[] = [
  { target: '#tour-a', content: 'First step' },
  { target: '#tour-b', content: 'Disabled step', enabled: false },
  { target: '#tour-c', content: 'Last step' },
];

function goToLastStep() {
  void tour.value?.goToStep(2);
}
</script>

<template>
  <VTour
    ref="tour"
    :steps="steps"
    :enable-a11y="true"
    auto-start
    @onTourStart="started = true"
    @onTourEnd="started = false"
  />
  <p id="tour-a">A</p>
  <p id="tour-b">B</p>
  <p id="tour-c">C</p>
  <button type="button" :disabled="!started" @click="goToLastStep">Go to C</button>
</template>
```
