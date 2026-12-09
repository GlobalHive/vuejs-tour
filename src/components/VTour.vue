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

// Props with defaults
// Note: widen the local type so this compiles even if VTourProps isn't updated yet.
type LocalVTourProps = VTourProps & { restartOnPropChange?: boolean };

const props = withDefaults(defineProps<LocalVTourProps>(), {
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
const _Backdrop = ref<HTMLElement>();

// Accessibility: Store previous focus to restore on close
let previousFocus: HTMLElement | null = null;

// Default jump.js scroll options (can be overridden via props)
const DEFAULT_JUMP_OPTIONS = {
  duration: 500,
  offset: -100,
};

// Helper to check if tour was completed and saved to localStorage
const isTourCompleted = (): boolean => {
  return localStorage.getItem(saveKey.value) === 'true';
};

// Track the props used when the tour last started, to allow hot-switch restarts
const lastStarted = reactive<{
  name: string | undefined;
  stepsRef: unknown | null;
}>({
  name: undefined,
  stepsRef: null,
});

const startTour = async (): Promise<void> => {
  if (isTourCompleted()) return;

  // If tour is visible, allow "hot-switch" restart only when incoming props changed
  if (tourVisible.value) {
    const nameChanged = props.name !== lastStarted.name;
    const stepsChanged = props.steps !== lastStarted.stepsRef;
    if (!(nameChanged || stepsChanged)) {
      // No meaningful change -> no-op for backward behavior
      return;
    }
    // Cleanly stop current tour, then proceed to start with new props
    stopTour();
    await nextTick();
  }

  const firstEnabledStep = findNextEnabledStep(0);
  if (firstEnabledStep === undefined) {
    console.warn('No enabled tour steps available');
    return;
  }

  let startingStep = firstEnabledStep;
  if (props.saveToLocalStorage === 'step') {
    const savedStep = localStorage.getItem(saveKey.value);
    const savedStepIndex = Number.parseInt(savedStep || '0', 10);
    startingStep =
      findNextEnabledStep(
        Number.isFinite(savedStepIndex) ? Math.max(savedStepIndex, 0) : 0
      ) ?? firstEnabledStep;
  }
  setCurrentStep(startingStep);

  startDelayTimer = setTimeout(async () => {
    await beforeStep(currentStepIndex.value);

    const currentStepData = getCurrentStep.value;

    if (!currentStepData) {
      console.warn('No step data available');
      return;
    }

    const targetElement = document.querySelector(
      currentStepData.target
    ) as HTMLElement;

    if (!targetElement) {
      console.warn(`Tour target element not found: ${currentStepData.target}`);
      return;
    }

    // Wait for Teleport to render DOM elements, then cache references
    await new Promise((resolve) => {
      teleportDelayTimer = setTimeout(resolve, props.teleportDelay);
    });

    // Vue ref is preferred, but if not yet bound, fall back to query (defensive)
    if (!_Tooltip.value) {
      _Tooltip.value = document.querySelector(
        `#${tooltipId.value}`
      ) as HTMLElement;
    }

    if (!_Backdrop.value) {
      _Backdrop.value = document.querySelector(
        `#${backdropId.value}`
      ) as HTMLElement;
    }

    if (!_Tooltip.value) {
      console.warn('Tooltip element not found in DOM');
      return;
    }

    // Store current focus for accessibility restoration
    if (props.enableA11y && typeof document !== 'undefined') {
      previousFocus = document.activeElement as HTMLElement;
    }

    // Show tour content (but keep hidden via isTransitioning) so nanopop can calculate dimensions
    tourVisible.value = true;
    isTransitioning.value = true;

    // Wait for Vue to render the content in the DOM with proper dimensions
    await nextTick();

    // (Re)create popper for this run
    {
      const shouldHighlight = props.highlight || currentStepData.highlight;
      const calculatedMargin = props.margin || (shouldHighlight ? 14 : 8);

      vTour.value = createPopper(targetElement, _Tooltip.value, {
        position: currentStepData.placement || props.defaultPlacement,
        margin: calculatedMargin,
      });
    }

    await updatePosition();

    // Show tooltip after positioning is complete
    isTransitioning.value = false;

    // Focus the tooltip for accessibility
    if (props.enableA11y) {
      await nextTick();
      _Tooltip.value?.focus();
    }

    // Record the props used for this start so we can detect future hot-switches
    lastStarted.name = props.name;
    lastStarted.stepsRef = props.steps;

    emit('onTourStart');
  }, props.startDelay);
};

const stopTour = (): void => {
  // Clear any pending timeouts
  clearTimeout(startDelayTimer);
  clearTimeout(teleportDelayTimer);

  // Hide tour and backdrop immediately
  tourVisible.value = false;
  backdropVisible.value = false;
  isTransitioning.value = false;

  // Remove highlights for this tour instance only
  document
    .querySelectorAll(`.${highlightClass.value}`)
    .forEach((element) => element.classList.remove(highlightClass.value));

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
  localStorage.removeItem(saveKey.value);
  if (shouldRestart) startTour();
};

const nextStep = async (): Promise<void> => {
  const stepIndex = findNextEnabledStep(currentStepIndex.value + 1);
  if (stepIndex === undefined) {
    endTour();
    return;
  }

  await beforeStep(stepIndex);

  // Hide tooltip during transition to prevent content flash
  isTransitioning.value = true;

  setCurrentStep(stepIndex);
  await updatePosition();

  // Show tooltip after positioning is complete
  isTransitioning.value = false;
};

const lastStep = async (): Promise<void> => {
  const stepIndex = findPreviousEnabledStep(currentStepIndex.value - 1);
  if (stepIndex === undefined) return;

  await beforeStep(stepIndex);

  // Hide tooltip during transition to prevent content flash
  isTransitioning.value = true;

  setCurrentStep(stepIndex);
  await updatePosition();

  // Show tooltip after positioning is complete
  isTransitioning.value = false;
};

const endTour = (): void => {
  stopTour();
  if (props.saveToLocalStorage !== 'never') {
    localStorage.setItem(saveKey.value, 'true');
  }
  emit('onTourEnd');
};

const goToStep = async (stepIndex: number): Promise<void> => {
  if (stepIndex < 0 || stepIndex >= props.steps.length) {
    console.warn(`Invalid step index: ${stepIndex}`);
    return;
  }
  if (props.steps[stepIndex]?.enabled === false) {
    console.warn(`Cannot navigate to disabled step index: ${stepIndex}`);
    return;
  }

  await beforeStep(stepIndex);

  // Hide tooltip during transition to prevent content flash
  isTransitioning.value = true;

  setCurrentStep(stepIndex);
  await updatePosition();

  // Show tooltip after positioning is complete
  isTransitioning.value = false;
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

  const targetElement = document.querySelector(
    currentStepData.target
  ) as HTMLElement;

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
  const currentStepData = getCurrentStep.value;
  if (!currentStepData) return;

  const targetElement = document.querySelector(
    currentStepData.target
  ) as HTMLElement;

  if (!targetElement || !_Tooltip.value || !vTour.value) {
    return;
  }

  // Scroll to target first if needed
  if (!props.noScroll && !currentStepData.noScroll) {
    await new Promise<void>((resolve) => {
      // Merge jump options: step > global > defaults
      const merged = {
        duration: DEFAULT_JUMP_OPTIONS.duration,
        offset: DEFAULT_JUMP_OPTIONS.offset,
        easing: 'easeInOutQuad',
        a11y: props.enableA11y,
        ...props.jumpOptions,
        ...currentStepData.jumpOptions,
      };

      // Map string easing name to function (jump.js requirement)
      const easingFn = easingFunctions[merged.easing] || easeInOutQuad;

      jump(targetElement, {
        duration: merged.duration,
        offset: merged.offset,
        easing: easingFn,
        a11y: merged.a11y,
        callback: () => resolve(),
      });
    });
  }

  // Update tooltip position (includes highlight, backdrop, and nanopop positioning)
  updateTooltipPosition();

  if (props.saveToLocalStorage === 'step') {
    localStorage.setItem(saveKey.value, currentStepIndex.value.toString());
  }

  if (currentStepData.onAfter) {
    await currentStepData.onAfter();
  }

  emit('onTourStep', currentStepIndex.value);
};

const updateHighlight = (): void => {
  // Remove existing highlights for this tour instance only
  document
    .querySelectorAll(`.${highlightClass.value}`)
    .forEach((element) => element.classList.remove(highlightClass.value));

  const currentStepData = getCurrentStep.value;

  // Check if highlighting is disabled or no step data
  if (!currentStepData || (!props.highlight && !currentStepData.highlight)) {
    // Reset clip-path when highlighting is disabled
    getClipPath.value = '';
    return;
  }

  const targetElement = document.querySelector(
    currentStepData.target
  ) as HTMLElement;

  if (!targetElement) {
    return;
  }

  targetElement.classList.add(highlightClass.value);
  getClipPath.value = getClipPathValues(`.${highlightClass.value}`);
};

const updateBackdrop = (): void => {
  const currentStepData = getCurrentStep.value;
  // Show backdrop if global backdrop is enabled OR step has backdrop
  const shouldShowBackdrop = props.backdrop || !!currentStepData?.backdrop;

  backdropVisible.value = shouldShowBackdrop;
};

// Redraw layers for resize/scroll events - updates position without scrolling or events
const redrawLayers = (): void => {
  if (isTourCompleted()) return;
  if (!tourVisible.value) return; // Only redraw if tour is active

  updateTooltipPosition();
};

// Resize handling with debounce
let resizeTimer: ReturnType<typeof setTimeout> | undefined;
let startDelayTimer: ReturnType<typeof setTimeout> | undefined;
let teleportDelayTimer: ReturnType<typeof setTimeout> | undefined;

const onResizeEnd = (): void => {
  if (isTourCompleted()) return;

  clearTimeout(resizeTimer);
  redrawLayers();

  resizeTimer = setTimeout(() => {
    redrawLayers();
  }, props.resizeTimeout);
};

// Utility functions
function getClipPathValues(targetSelector: string): string {
  // Guard against SSR environment where document is not available
  if (typeof document === 'undefined') return '';

  const targetElement = document.querySelector(targetSelector) as HTMLElement;
  if (!targetElement) return '';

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
  if (isTourCompleted()) return;
  if (!tourVisible.value) return; // Only update if tour is active

  redrawLayers();
};

// Keyboard navigation handler
const onKeydown = (event: KeyboardEvent): void => {
  if (!tourVisible.value || !props.enableA11y || !props.keyboardNav) return;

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

  // Set up keyboard navigation if enabled
  if (props.keyboardNav) {
    window.addEventListener('keydown', onKeydown);
  }

  if (props.autoStart) {
    startTour();
  }

  window.addEventListener('resize', onResizeEnd);
  window.addEventListener('scroll', onScroll, true); // Use capture phase to catch all scrolls
});

onUnmounted(() => {
  // Clean up event listeners
  if (props.keyboardNav) {
    window.removeEventListener('keydown', onKeydown);
  }
  window.removeEventListener('resize', onResizeEnd);
  window.removeEventListener('scroll', onScroll, true);

  // Clear all timers
  clearTimeout(resizeTimer);
  clearTimeout(startDelayTimer);
  clearTimeout(teleportDelayTimer);

  // Ensure tour is stopped and cleaned up when component unmounts
  if (tourVisible.value) {
    stopTour();
  }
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
    if (nameChanged) {
      const oldHighlightClass = highlightClassFor(oldName);
      document
        .querySelectorAll(`.${oldHighlightClass}`)
        .forEach((element) => element.classList.remove(oldHighlightClass));
    }

    stopTour();
    await nextTick();
    startTour(); // uses current props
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
