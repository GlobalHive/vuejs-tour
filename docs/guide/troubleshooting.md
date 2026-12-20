# Troubleshooting

## The tooltip doesn't show

1. Check the step's selector in the browser console: `document.querySelector('#settings-button')` should return the element you intended. Make sure it isn't hidden or inside a panel that hasn't opened yet.
2. If the target only exists after opening a panel, use [`onBefore`](./the-onbefore-event) to open it and `await nextTick()` before the tour tries to position the tooltip. If the target depends on a request, await that work too. A longer `startDelay` is not a reliable substitute.
3. Check that at least one step is enabled, and either set `auto-start` or call `startTour()` through the mounted component's ref.
4. If the tooltip appears but is unstyled, import the stylesheet once in your app:

   ```typescript
   import '@globalhive/vuejs-tour/dist/style.css';
   ```

## The tour used to open, but it won't start again

If you save progress with `step` or `end`, a completed tour stays closed. Close the tour and clear its saved state with `resetTour()`, or use `resetTour(true)` to clear it and restart. With `save-to-local-storage="never"`, saved progress is ignored.

Give independent tours different `name` values. Tours with the same name share a progress key and reuse the same tooltip IDs. See [Saving Progress](./saving-progress).

## Changing the steps didn't switch tours

Automatic switching applies to an **open** tour. Replace the steps array or change the tour name; mutating the existing array in place doesn't trigger a restart. With `:restart-on-prop-change="false"`, update the props, wait for `nextTick()`, and call `startTour()` yourself. See [Multiple Tours](./multiple-tours).

## A step number doesn't match its index

The tooltip counts only enabled steps. `goToStep(index)`, `onTourStep`, and saved progress use indices from the original array. If B is disabled in A / B / C, the tooltip shows C as **2 of 2**, but its index is `2`. Calling `goToStep(1)` is ignored because B is disabled. See the [example in the API reference](./public-api#disabled-step-example).

## Keyboard shortcuts don't respond

Set `:enable-a11y="true"` and leave `keyboard-nav` enabled. Arrow keys and Enter are intentionally left alone in text inputs, selects, and editable fields. Escape still ends the tour. See [Accessibility](./accessibility).
