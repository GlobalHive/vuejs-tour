# Multiple Tours

To create multiple tours, use the `steps` and `name` props to switch between different tours.

## Switch an active tour automatically

Give each tour a distinct `name` and replace the `steps` array when you switch. By default, `restartOnPropChange` is enabled: changing the name or steps array restarts an open tour. If no tour is open, use `startTour()` to open the selected tour.

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { VTour, type ITourStep } from '@globalhive/vuejs-tour';

const onboarding: ITourStep[] = [
  { target: '#welcome', content: 'Welcome!' },
];
const tips: ITourStep[] = [
  { target: '#settings', content: 'Change your preferences here.' },
];

const tourName = ref('onboarding');
const tourSteps = ref(onboarding);

function switchTour() {
  const showTips = tourName.value === 'onboarding';
  tourName.value = showTips ? 'tips' : 'onboarding';
  tourSteps.value = showTips ? tips : onboarding;
}
</script>

<template>
  <VTour :steps="tourSteps" :name="tourName" auto-start />
  <h1 id="welcome">Welcome</h1>
  <button id="settings" type="button">Settings</button>
  <button type="button" @click="switchTour">Switch tour</button>
</template>
```

## Switch manually

Set `:restart-on-prop-change="false"` if you want to choose when the tour switches. In the previous example, add the `nextTick` import and component ref, then call `startTour()` after Vue applies the new props:

```typescript
import { nextTick, ref } from 'vue';
import type { VTourExposedMethods } from '@globalhive/vuejs-tour';

const tour = ref<VTourExposedMethods | null>(null);

async function switchTour() {
  const showTips = tourName.value === 'onboarding';
  tourName.value = showTips ? 'tips' : 'onboarding';
  tourSteps.value = showTips ? tips : onboarding;
  await nextTick();
  await tour.value?.startTour();
}
```

```vue
<VTour
  ref="tour"
  :steps="tourSteps"
  :name="tourName"
  :restart-on-prop-change="false"
  auto-start
/>
```

Calling `startTour()` again with the same name and steps leaves an open tour where it is. A saved completed tour stays closed when selected.

For multiple independent `VTour` components on the same page, give each a unique name. The name scopes the tooltip IDs, highlight classes, and progress keys.

# Saving Progress

You can save a user’s progress in the browser’s localStorage so they can resume later.

## Using the `saveToLocalStorage` prop

Set the `saveToLocalStorage` prop on `VTour` to control if/when progress is saved. Accepted values: `never`, `step`, `end`. The default is `never`.

```vue
<script setup lang="ts">
// ...
const steps = [...];
</script>

<template>
  <!-- No persistence (default) -->
  <VTour :steps="steps" autoStart />

  <!-- Save current step index after each step -->
  <VTour :steps="steps" name="onboarding" autoStart saveToLocalStorage="step" />

  <!-- Mark tour as completed only at the end -->
  <VTour :steps="steps" name="tips" autoStart saveToLocalStorage="end" />
</template>
```

Notes

- Keys are scoped by the tour’s `name`. The storage key is `vjt-${name}`. If `name` is empty, the key is `vjt-tour`.
- With multiple tours, give each tour a unique `name` so their progress is isolated.

### `never`

No progress is read or saved. When starting a closed tour, it opens at the first enabled step.

### `step`

Saves the current step index after each step. If the user leaves mid‑tour, the next start resumes at the saved step for that tour’s `name`.

- Key format: `localStorage.setItem('vjt-<name>', '<stepIndex>')`
- Works per tour. Switching `name` switches the storage key, so tours don’t affect each other.

### `end`

Saves only when the tour completes. If the user exits before completion, the next start begins at the first step.

- Completion flag: `localStorage.setItem('vjt-<name>', 'true')`
- When this flag is present, subsequent `startTour()` calls will no‑op unless you reset.

### Resetting or clearing progress

- Programmatic reset (recommended): call `resetTour()` to clear state and, if desired, restart.
- Manual clear: `localStorage.removeItem('vjt-<name>')`

### Multiple tours and hot‑switching

- Multiple independent tours: Use distinct `name` values to keep DOM ids, highlight classes, and storage keys separate.
- Swapping tours at runtime (changing `name` and/or `steps`):
  - Each tour resumes from its own saved state (for `step`) or completion flag (for `end`), based on the new `name`.
  - If you keep the watcher that restarts on prop changes, switching `name`/`steps` will auto‑restart the visible tour using the correct per‑name key.

Small copy edit: “everytime” → “every time”.
