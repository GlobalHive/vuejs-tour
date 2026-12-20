# The onBefore Hook

Use `onBefore` to prepare a step's target. Pass a function, not a promise. If the function returns a promise, VueJS Tour waits for it before positioning the tooltip.

For example, open a panel and wait for Vue to render it before targeting its button:

```vue
<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { VTour, type ITourStep } from '@globalhive/vuejs-tour';

const showPanel = ref(false);

const steps: ITourStep[] = [
  {
    target: '#settings-button',
    content: 'Open your settings here.',
    onBefore: async () => {
      showPanel.value = true;
      await nextTick();
    },
  },
];
</script>

<template>
  <VTour :steps="steps" auto-start />
  <button v-if="showPanel" id="settings-button" type="button">Settings</button>
</template>
```

A synchronous function is also fine if the target already exists. To leave a step out of the tour, use [`enabled`](./the-step-type); returning `false` from a hook does not skip it.
