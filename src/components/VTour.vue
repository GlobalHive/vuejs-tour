<script setup lang="ts">
import { createPopper, type NanoPop } from 'nanopop';
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from 'vue';
import jump from 'jump.js';
import type {
  VTourProps,
  VTourEmits,
  VTourData,
  VTourExposedMethods,
} from '../Types';
import { easeInOutQuad, easingFunctions } from '../easing';

const props = withDefaults(defineProps<VTourProps>(), {
  name: 'tour',
  backdrop: false,
  autoStart: false,
  startDelay: 0,
  highlight: false,
  margin: 8,
  defaultPlacement: 'right',
  saveToLocalStorage: 'never',
  hideSkip: false,
  hideArrow: false,
  noScroll: false,
  resizeTimeout: 250,
  enableA11y: false, // Conservative default - can be enabled when accessibility is fully vetted
  keyboardNav: true,
  ariaLabel: 'Guided tour',
  teleportDelay: 100,
  // New flag to control hot-switch behavior (on by default for backward compatibility)
  restartOnPropChange: true,
});

// Emit definitions using standardized VTourEmits type
const emit = defineEmits<VTourEmits>();

// Reactive state with cleaner naming
const saveKey = computed(() => (props.name ? `vjt-${props.name}` : 'vjt-tour'));
const vTour = ref<NanoPop>();

const currentStepIndex = ref(0);
const lastStepIndex = ref(0);
const nextStepIndex = ref(1);

const getCurrentStep = computed(() => props.steps[currentStepIndex.value]);
const getLastStep = computed(() => props.steps[lastStepIndex.value]);
const getNextStep = computed(() => props.steps[nextStepIndex.value]);

const findNextEnabledStep = (startIndex: number): number | undefined => {
  for (let index = startIndex; index < props.steps.length; index++) {
    if (props.steps[index]?.enabled !== false) return index;
  }
};

const findPreviousEnabledStep = (startIndex: number): number | undefined => {
  for (let index = startIndex; index >= 0; index--) {
    if (props.steps[index]?.enabled !== false) return index;
  }
};

const getStepNumber = (stepIndex: number): number =>
  props.steps.slice(0, stepIndex + 1).filter((step) => step.enabled !== false)
    .length;

const setCurrentStep = (stepIndex: number): void => {
  currentStepIndex.value = stepIndex;
  lastStepIndex.value = findPreviousEnabledStep(stepIndex - 1) ?? stepIndex;
  nextStepIndex.value =
    findNextEnabledStep(stepIndex + 1) ?? props.steps.length;
};

// Reactive data structure for compatibility
const _CurrentStep: VTourData = reactive({
  currentStep: currentStepIndex,
  lastStep: lastStepIndex,
  nextStep: nextStepIndex,
  getCurrentStep,
  getLastStep,
  getNextStep,
});

const isLastStep = computed(
  () => findNextEnabledStep(currentStepIndex.value + 1) === undefined
);
const enabledStepCount = computed(
  () => props.steps.filter((step) => step.enabled !== false).length
);

const getNextLabel = computed(() => {
  return isLastStep.value
    ? (props.buttonLabels?.done ?? 'Done')
    : (props.buttonLabels?.next ?? 'Next');
});

const getClipPath = ref('');

// Reactive visibility controls for modal behavior
const tourVisible = ref(false);
const backdropVisible = ref(false);
const currentPlacement = ref('right');
const isTransitioning = ref(false); // Hide tooltip during step transitions

// Unique IDs and classes for this tour instance (based on name prop)
// Empty name = backward compatible IDs (vjt-tooltip, vjt-backdrop)
// Non-empty name = scoped IDs (vjt-myname-tooltip, vjt-myname-backdrop)
const tourId = computed(() => (props.name ? `vjt-${props.name}` : 'vjt'));
const tooltipId = computed(() => `${tourId.value}-vjt-tooltip`);
const backdropId = computed(() => `${tourId.value}-vjt-backdrop`);
const arrowId = computed(() => `${tourId.value}-vjt-arrow`);
const highlightClassFor = (name?: string): string =>
  name ? `${name}vjt-highlight` : 'vjt-highlight';
const highlightClass = computed(() => highlightClassFor(props.name));

// Cache DOM element references (populated after Teleport renders)
const _Tooltip = ref<HTMLElement>();

// Accessibility: Store previous focus to restore on close
let previousFocus: HTMLElement | null = null;

// Default jump.js scroll options (can be overridden via props)
const DEFAULT_JUMP_OPTIONS = {
  duration: 500,
  offset: -100,
};

function readProgress(): string | null {
  if (props.saveToLocalStorage === 'never') return null;
  try {
    return window.localStorage.getItem(saveKey.value);
  } catch {
    return null;
  }
}

function writeProgress(value: string | null): void {
  if (props.saveToLocalStorage === 'never') return;
  try {
    if (value === null) {
      window.localStorage.removeItem(saveKey.value);
    } else {
      window.localStorage.setItem(saveKey.value, value);
    }
  } catch {
    // A tour can still run when browser storage is unavailable.
  }
}

// Track the props used when the tour last started, to allow hot-switch restarts
let lastStarted: Pick<VTourProps, 'name' | 'steps'> | undefined;
let runId = 0;

const findTarget = (selector: string): HTMLElement | null => {
  try {
    return document.querySelector<HTMLElement>(selector);
  } catch {
    return null;
  }
};

const startTour = async (): Promise<void> => {
  const savedProgress = readProgress();
  if (savedProgress === 'true') return;

  // If tour is visible, allow "hot-switch" restart only when incoming props changed
  if (tourVisible.value) {
    if (
      props.name === lastStarted?.name &&
      props.steps === lastStarted?.steps
    ) {
      return;
    }
    // Cleanly stop current tour, then proceed to start with new props
    stopTour();
    const stoppedRun = runId;
    await nextTick();
    if (stoppedRun !== runId) return;
  }

  const firstEnabledStep = findNextEnabledStep(0);
  if (firstEnabledStep === undefined) {
    console.warn('No enabled tour steps available');
    return;
  }

  let startingStep = firstEnabledStep;
  if (props.saveToLocalStorage === 'step') {
    const savedStepIndex = Number.parseInt(savedProgress || '0', 10);
    startingStep =
      findNextEnabledStep(
        Number.isFinite(savedStepIndex) ? Math.max(savedStepIndex, 0) : 0
      ) ?? firstEnabledStep;
  }
  setCurrentStep(startingStep);

  clearTimeout(startDelayTimer);
  clearTimeout(teleportDelayTimer);
  const currentRun = ++runId;
  startDelayTimer = setTimeout(() => {
    void showTour(currentRun).catch((error: unknown) => {
      if (currentRun !== runId) return;
      stopTour();
      console.error('Could not start tour:', error);
    });
  }, props.startDelay);
};

const showTour = async (currentRun: number): Promise<void> => {
  await beforeStep(currentStepIndex.value);
  if (currentRun !== runId) return;

  const currentStepData = getCurrentStep.value;

  if (!currentStepData) {
    console.warn('No step data available');
    return;
  }

  const targetElement = findTarget(currentStepData.target);

  if (!targetElement) {
    console.warn(`Tour target element not found: ${currentStepData.target}`);
    return;
  }

  // Wait for Teleport to render DOM elements, then cache references
  await new Promise((resolve) => {
    teleportDelayTimer = setTimeout(resolve, props.teleportDelay);
  });

  if (currentRun !== runId) return;

  if (!_Tooltip.value) {
    console.warn('Tooltip element not found in DOM');
    return;
  }

  // Store current focus for accessibility restoration
  if (props.enableA11y && typeof document !== 'undefined') {
    previousFocus = document.activeElement as HTMLElement;
  }

  // Show tour content (but keep hidden via isTransitioning) so nanopop can calculate dimensions
  lastStarted = { name: props.name, steps: props.steps };
  tourVisible.value = true;
  isTransitioning.value = true;

  // Wait for Vue to render the content in the DOM with proper dimensions
  await nextTick();

  if (currentRun !== runId) return;

  vTour.value = createPopper(targetElement, _Tooltip.value, {
    position: currentStepData.placement || props.defaultPlacement,
    margin: props.margin,
  });

  await updatePosition();
  if (currentRun !== runId) return;

  // Show tooltip after positioning is complete
  isTransitioning.value = false;

  // Focus the tooltip for accessibility
  if (props.enableA11y) {
    await nextTick();
    if (currentRun !== runId) return;
    _Tooltip.value?.focus();
  }

  emit('onTourStart');
};

const stopTour = (): void => {
  runId++;
  clearTimeout(startDelayTimer);
  clearTimeout(teleportDelayTimer);

  // Hide tour and backdrop immediately
  tourVisible.value = false;
  backdropVisible.value = false;
  isTransitioning.value = false;

  // Remove highlights for this tour instance only
  clearHighlight(highlightClass.value);

  // Destroy nanopop instance so it can be recreated on next tour start
  if (vTour.value) {
    vTour.value = undefined;
  }

  // Restore previous focus for accessibility
  if (props.enableA11y && previousFocus) {
    previousFocus.focus();
    previousFocus = null;
  }
};

const resetTour = (shouldRestart = false): void => {
  stopTour();
  currentStepIndex.value = 0;
  lastStepIndex.value = 0;
  nextStepIndex.value = 1;
  writeProgress(null);
  if (shouldRestart) startTour();
};

const nextStep = async (): Promise<void> => {
  const stepIndex = findNextEnabledStep(currentStepIndex.value + 1);
  if (stepIndex === undefined) {
    endTour();
    return;
  }

  await showStep(stepIndex);
};

const lastStep = async (): Promise<void> => {
  const stepIndex = findPreviousEnabledStep(currentStepIndex.value - 1);
  if (stepIndex !== undefined) await showStep(stepIndex);
};

const endTour = (): void => {
  stopTour();
  writeProgress('true');
  emit('onTourEnd');
};

const goToStep = async (stepIndex: number): Promise<void> => {
  if (
    !Number.isInteger(stepIndex) ||
    stepIndex < 0 ||
    stepIndex >= props.steps.length
  ) {
    console.warn(`Invalid step index: ${stepIndex}`);
    return;
  }
  if (props.steps[stepIndex]?.enabled === false) {
    console.warn(`Cannot navigate to disabled step index: ${stepIndex}`);
    return;
  }

  await showStep(stepIndex);
};

const showStep = async (stepIndex: number): Promise<void> => {
  const currentRun = runId;
  const step = props.steps[stepIndex];
  await beforeStep(stepIndex);
  if (currentRun !== runId || props.steps[stepIndex] !== step) return;

  isTransitioning.value = true;
  setCurrentStep(stepIndex);
  try {
    await updatePosition();
  } finally {
    if (currentRun === runId && currentStepIndex.value === stepIndex) {
      isTransitioning.value = false;
    }
  }
};

const beforeStep = async (step: number): Promise<void> => {
  const stepData = props.steps[step];
  if (stepData?.onBefore) {
    await stepData.onBefore();
  }
};

// Helper function to set the placement attribute for CSS styling
// Sets data-arrow attribute based on tooltip placement so CSS can style the arrow accordingly
const setPlacementAttribute = (placement: string | null | undefined): void => {
  if (!placement || !_Tooltip.value) return;

  _Tooltip.value.setAttribute('data-arrow', placement);
  currentPlacement.value = placement;
};

// Core positioning logic - updates tooltip, highlight, and backdrop without scrolling or events
const updateTooltipPosition = (): void => {
  const currentStepData = getCurrentStep.value;
  if (!currentStepData || !vTour.value) return;

  const targetElement = findTarget(currentStepData.target);

  if (!targetElement) return;

  // Update highlight and backdrop for current position
  updateHighlight();
  updateBackdrop();

  // Update popper position and set placement attribute
  const actualPlacement = vTour.value.update({
    reference: targetElement,
    position: currentStepData.placement || props.defaultPlacement,
  });

  setPlacementAttribute(actualPlacement || props.defaultPlacement);
};

// Full position update with optional scrolling, callbacks, and events
const updatePosition = async (): Promise<void> => {
  const currentRun = runId;
  const stepIndex = currentStepIndex.value;
  const currentStepData = getCurrentStep.value;
  if (!currentStepData) return;

  const targetElement = findTarget(currentStepData.target);

  if (!targetElement || !_Tooltip.value || !vTour.value) {
    return;
  }

  const isCurrent = () =>
    currentRun === runId &&
    currentStepIndex.value === stepIndex &&
    getCurrentStep.value === currentStepData;

  if (!props.noScroll && !currentStepData.noScroll) {
    const { duration, offset, easing, a11y, callback } = {
      ...props.jumpOptions,
      ...currentStepData.jumpOptions,
    };

    await new Promise<void>((resolve) => {
      const easingFn =
        easing && Object.prototype.hasOwnProperty.call(easingFunctions, easing)
          ? easingFunctions[easing]
          : easeInOutQuad;
      jump(targetElement, {
        duration: duration ?? DEFAULT_JUMP_OPTIONS.duration,
        offset: offset ?? DEFAULT_JUMP_OPTIONS.offset,
        easing: easingFn,
        a11y: a11y ?? props.enableA11y,
        callback: () => resolve(),
      });
    });
    if (!isCurrent()) return;
    callback?.();
  }

  if (!isCurrent()) return;

  // Update tooltip position (includes highlight, backdrop, and nanopop positioning)
  updateTooltipPosition();

  if (props.saveToLocalStorage === 'step') {
    writeProgress(String(stepIndex));
  }

  if (currentStepData.onAfter) {
    await currentStepData.onAfter();
  }

  if (isCurrent()) emit('onTourStep', stepIndex);
};

function clearHighlight(className: string): void {
  for (const element of Array.from(
    document.getElementsByClassName(className)
  )) {
    element.classList.remove(className);
  }
}

const updateHighlight = (): void => {
  // Remove existing highlights for this tour instance only
  clearHighlight(highlightClass.value);

  const currentStepData = getCurrentStep.value;

  // Check if highlighting is disabled or no step data
  if (!currentStepData || (!props.highlight && !currentStepData.highlight)) {
    // Reset clip-path when highlighting is disabled
    getClipPath.value = '';
    return;
  }

  const targetElement = findTarget(currentStepData.target);

  if (!targetElement) {
    return;
  }

  targetElement.classList.add(highlightClass.value);
  getClipPath.value = getClipPathValues(targetElement);
};

const updateBackdrop = (): void => {
  const currentStepData = getCurrentStep.value;
  // Show backdrop if global backdrop is enabled OR step has backdrop
  const shouldShowBackdrop = props.backdrop || !!currentStepData?.backdrop;

  backdropVisible.value = shouldShowBackdrop;
};

// Redraw layers for resize/scroll events - updates position without scrolling or events
const redrawLayers = (): void => {
  if (!tourVisible.value) return; // Only redraw if tour is active

  updateTooltipPosition();
};

// Resize handling with debounce
let resizeTimer: ReturnType<typeof setTimeout> | undefined;
let startDelayTimer: ReturnType<typeof setTimeout> | undefined;
let teleportDelayTimer: ReturnType<typeof setTimeout> | undefined;

const onResizeEnd = (): void => {
  clearTimeout(resizeTimer);
  redrawLayers();

  resizeTimer = setTimeout(() => {
    redrawLayers();
  }, props.resizeTimeout);
};

// Utility functions
function getClipPathValues(targetElement: HTMLElement): string {
  const rect = targetElement.getBoundingClientRect();
  return `polygon(
    0% 0%,
    0% 100%,
    ${rect.left}px 100%,
    ${rect.left}px ${rect.top}px,
    ${rect.right}px ${rect.top}px,
    ${rect.right}px ${rect.bottom}px,
    ${rect.left}px ${rect.bottom}px,
    ${rect.left}px 100%,
    100% 100%,
    100% 0%
  )`;
}

// Initialize clip path (will be updated when highlight is applied)
getClipPath.value = '';

// Scroll handling to update position during scroll
const onScroll = (): void => {
  if (!tourVisible.value) return; // Only update if tour is active

  redrawLayers();
};

// Keyboard navigation handler
const onKeydown = (event: KeyboardEvent): void => {
  if (!tourVisible.value || !props.enableA11y || !props.keyboardNav) return;
  if (event.defaultPrevented || event.isComposing) return;
  if (
    event.key !== 'Escape' &&
    event.target instanceof Element &&
    event.target.closest('input, textarea, select, [contenteditable="true"]')
  ) {
    return;
  }

  switch (event.key) {
    case 'Escape':
      endTour();
      event.preventDefault();
      break;
    case 'ArrowRight':
    case 'Enter':
      // Only handle Enter if it's not from a button click
      if (
        event.key === 'Enter' &&
        (event.target as HTMLElement)?.tagName === 'BUTTON'
      ) {
        return;
      }
      nextStep();
      event.preventDefault();
      break;
    case 'ArrowLeft':
      if (currentStepIndex.value > 0) {
        lastStep();
        event.preventDefault();
      }
      break;
  }
};

// Lifecycle hooks
onMounted(() => {
  // Vue refs will be set automatically for Teleported elements
  // No need to manually query DOM for refs

  if (props.keyboardNav) window.addEventListener('keydown', onKeydown);

  if (props.autoStart) {
    startTour();
  }

  window.addEventListener('resize', onResizeEnd);
  window.addEventListener('scroll', onScroll, true); // Use capture phase to catch all scrolls
});

watch(
  () => props.keyboardNav,
  (enabled) => {
    if (enabled) {
      window.addEventListener('keydown', onKeydown);
    } else {
      window.removeEventListener('keydown', onKeydown);
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('resize', onResizeEnd);
  window.removeEventListener('scroll', onScroll, true);

  clearTimeout(resizeTimer);
  stopTour();
});

// Seamless auto-switching, gated by restartOnPropChange
watch(
  () => [props.name, props.steps, props.restartOnPropChange] as const,
  async ([newName, newSteps, enabled], [oldName, oldSteps]) => {
    if (!enabled) return; // opt-out supported
    if (!tourVisible.value) return; // only when tour is currently visible

    const nameChanged = newName !== oldName;
    const stepsChanged = newSteps !== oldSteps;
    if (!(nameChanged || stepsChanged)) return;

    // Clean up old highlights manually if name changed
    if (nameChanged) clearHighlight(highlightClassFor(oldName));

    stopTour();
    const stoppedRun = runId;
    await nextTick();
    if (stoppedRun === runId) await startTour();
  }
);

// Expose public API
defineExpose<VTourExposedMethods>({
  startTour,
  nextStep,
  lastStep,
  endTour,
  stopTour,
  goToStep,
  resetTour,
  updatePosition,
  updateHighlight,
  updateBackdrop,
});
</script>

<template>
  <Teleport to="body">
    <div
      class="vjt-modal-overlay"
      :class="{ 'vjt-tour-active': tourVisible }"
      :data-hidden="!tourVisible"
    >
      <div
        :id="backdropId"
        :data-hidden="!backdropVisible"
        :style="{ 'clip-path': getClipPath }"
      />
      <div
        :id="tooltipId"
        ref="_Tooltip"
        role="dialog"
        :aria-modal="enableA11y ? 'true' : undefined"
        :aria-label="getCurrentStep?.ariaLabel || ariaLabel"
        :aria-describedby="`${tooltipId}-content`"
        :tabindex="enableA11y ? '0' : undefined"
        :data-hidden="!tourVisible || isTransitioning"
      >
        <div v-if="tourVisible" :key="`step-${currentStepIndex}`">
          <!-- Screen reader announcement for step changes -->
          <div
            v-if="enableA11y"
            role="status"
            aria-live="polite"
            aria-atomic="true"
            class="vjt-sr-only"
          >
            Step {{ getStepNumber(currentStepIndex) }} of
            {{ enabledStepCount }}
          </div>

          <div :id="arrowId" v-if="!hideArrow"></div>
          <slot
            name="content"
            :current-step-index="currentStepIndex"
            :current-step-data="getCurrentStep"
          >
            <div
              :id="`${tooltipId}-content`"
              v-html="_CurrentStep.getCurrentStep?.content"
            />
          </slot>

          <slot
            name="actions"
            :lastStep="lastStep"
            :nextStep="nextStep"
            :endTour="endTour"
            :getNextLabel="getNextLabel"
            :props="props"
            :_CurrentStep="_CurrentStep"
          >
            <div class="vjt-actions">
              <button
                v-if="lastStepIndex < currentStepIndex"
                type="button"
                @click.prevent="lastStep"
                :aria-label="
                  enableA11y
                    ? `Go to previous step, step ${getStepNumber(lastStepIndex)} of ${enabledStepCount}`
                    : undefined
                "
              >
                {{ props.buttonLabels?.back || 'Back' }}
              </button>

              <button
                v-if="!props.hideSkip"
                type="button"
                @click.prevent="endTour"
                :aria-label="enableA11y ? 'Skip tour and close' : undefined"
              >
                {{ props.buttonLabels?.skip || 'Skip' }}
              </button>

              <button
                type="button"
                @click.prevent="nextStep"
                :aria-label="
                  enableA11y
                    ? isLastStep
                      ? 'Finish tour'
                      : `Go to next step, step ${getStepNumber(nextStepIndex)} of ${enabledStepCount}`
                    : undefined
                "
              >
                {{ getNextLabel }}
              </button>
            </div>
          </slot>
        </div>
      </div>
    </div>
  </Teleport>
</template>
