# The Step Type

The Step type is `ITourStep` and it has the following properties:

```typescript
import type { JumpOptions, NanoPopPosition } from '@globalhive/vuejs-tour';

export interface ITourStep {
    readonly target: string; // The target element to attach the step to
    readonly content: string; // Trusted HTML shown in the tooltip
    readonly placement?: NanoPopPosition; // The placement of the step
    readonly onBefore?: () => void | Promise<void>; // Called before the step is shown
    readonly onAfter?: () => void | Promise<void>; // Called after the step is shown
    readonly highlight?: boolean; // Highlight the target element
    readonly backdrop?: boolean; // Show a backdrop if set
    readonly enabled?: boolean; // Include the step in the tour (defaults to true)
    readonly noScroll?: boolean; // Disable scrolling if set
    readonly jumpOptions?: Partial<JumpOptions>; // Override the tour's scroll options
    readonly ariaLabel?: string; // Override the tour's accessible label on this step
}
```

Use `enabled` to conditionally include a step in the tour. Disabled steps are skipped during navigation. The tooltip counts enabled steps only; `goToStep(index)`, `onTourStep`, and saved progress still use the original zero-based array index.

```typescript
const shouldShowAccountStep = await loadAccountStatus();
const steps = [
    { target: '#welcome', content: 'Welcome!' },
    {
        target: '#account',
        content: 'Review your account',
        enabled: shouldShowAccountStep,
    },
];
```
