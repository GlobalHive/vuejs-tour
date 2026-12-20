# The onAfter Hook

Use `onAfter` to run work after the step has been positioned and any automatic scrolling has finished. Pass a function, not a promise. VueJS Tour waits for a returned promise before completing the transition and emitting `onTourStep`, as long as the tour is still active on that step.

```typescript
import type { ITourStep } from '@globalhive/vuejs-tour';

const steps: ITourStep[] = [
  {
    target: '#settings-button',
    content: 'Open your settings here.',
    onAfter: () => {
      console.log('The settings step has been positioned.');
    },
  },
];
```

If you need to wait for asynchronous work, use an `async` function:

```typescript
const onAfter: ITourStep['onAfter'] = async () => {
  await fetch('/api/tour-progress', {
    method: 'POST',
    body: 'settings',
  });
};
```

If the work doesn't need to finish before the tooltip appears, handle it outside the hook so it doesn't delay the transition.
