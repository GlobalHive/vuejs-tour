import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPopper } from 'nanopop';
import { mount as mountComponent } from '@vue/test-utils';
import { h } from 'vue';
import { VTour, type ITourStep, type VTourProps } from '../../src/vuejs-tour';
import { mountVTour } from '../helpers/mountVTour';
import {
  flushVue,
  startAndWaitReady,
  useFakeTimersPerTest,
} from '../helpers/timers';

describe('tour lifecycle', () => {
  useFakeTimersPerTest();

  const steps: ITourStep[] = [
    { target: '#first', content: 'First' },
    { target: '#second', content: 'Second' },
    { target: '#last', content: 'Last' },
  ];
  let wrapper: ReturnType<typeof mountVTour>;

  function mount(settings: Partial<VTourProps> = {}) {
    wrapper = mountVTour({ steps, autoStart: false, ...settings });
    return wrapper;
  }

  function key(key: string, options: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    });
    window.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    document.body.innerHTML =
      '<button id="first"></button><div id="second"></div><div id="last"></div>';
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.restoreAllMocks();
  });

  it('exposes the tour component from the package entry', () => {
    mount();
    expect(wrapper.findComponent(VTour).exists()).toBe(true);
  });

  it.each([
    ['-2', 0],
    ['bad', 0],
    ['99', 0],
    ['1', 2],
  ])('resumes saved index %s at enabled step %s', async (saved, expected) => {
    localStorage.setItem('vjt-tour', saved);
    mount({
      saveToLocalStorage: 'step',
      steps: [steps[0], { ...steps[1], enabled: false }, steps[2]],
    });
    await startAndWaitReady(wrapper);
    expect(wrapper.emitted('onTourStep')).toEqual([[expected]]);
    expect(localStorage.getItem('vjt-tour')).toBe(String(expected));
  });

  it('saves completion and clears it on reset and restart', async () => {
    mount({ name: '', saveToLocalStorage: 'end' });
    await startAndWaitReady(wrapper);
    wrapper.vm.endTour();
    expect(localStorage.getItem('vjt-tour')).toBe('true');
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();
    expect(wrapper.emitted('onTourStart')).toHaveLength(1);

    wrapper.vm.resetTour(true);
    await vi.runAllTimersAsync();
    expect(wrapper.emitted('onTourStart')).toHaveLength(2);
    expect(localStorage.getItem('vjt-tour')).toBeNull();
  });

  it('does not move to a disabled step by index', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ steps: [steps[0], { ...steps[1], enabled: false }, steps[2]] });
    await startAndWaitReady(wrapper);
    await wrapper.vm.goToStep(1);
    expect(wrapper.emitted('onTourStep')).toEqual([[0]]);
    expect(console.warn).toHaveBeenCalledWith(
      'Cannot navigate to disabled step index: 1'
    );
  });

  it.each([
    [[{ ...steps[0], enabled: false }], 'No enabled tour steps available'],
    [[{ ...steps[0], target: '[' }], 'Tour target element not found: ['],
  ] as const)('does not start an unusable tour', async (entries, warning) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({ steps: entries });
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();
    expect(wrapper.emitted('onTourStart')).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith(warning);
  });

  it('can start after its startup hook rejects', async () => {
    const error = new Error('Target could not be loaded');
    const before = vi.fn().mockRejectedValueOnce(error);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount({ steps: [{ ...steps[0], onBefore: before }] });
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();
    expect(wrapper.emitted('onTourStart')).toBeUndefined();
    expect(console.error).toHaveBeenCalledWith('Could not start tour:', error);

    await startAndWaitReady(wrapper);
    expect(wrapper.emitted('onTourStart')).toHaveLength(1);
  });

  it('does not report a late startup error after stop', async () => {
    let reject!: (error: Error) => void;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount({
      steps: [
        {
          ...steps[0],
          onBefore: () =>
            new Promise<void>((_, fail) => {
              reject = fail;
            }),
        },
      ],
    });
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();
    wrapper.vm.stopTour();
    reject(new Error('Old request failed'));
    await flushVue();
    expect(console.error).not.toHaveBeenCalled();
    expect(wrapper.emitted('onTourStart')).toBeUndefined();
  });

  it('does not resurrect a step when pre-navigation work finishes after stop', async () => {
    let finish!: () => void;
    mount({
      steps: [
        steps[0],
        {
          ...steps[1],
          onBefore: () =>
            new Promise<void>((resolve) => {
              finish = resolve;
            }),
        },
      ],
    });
    await startAndWaitReady(wrapper);
    const navigation = wrapper.vm.nextStep();
    wrapper.vm.stopTour();
    finish();
    await navigation;
    expect(wrapper.emitted('onTourStep')).toEqual([[0]]);
    expect(document.getElementById('vjt-tour-vjt-tooltip')).toHaveAttribute(
      'data-hidden',
      'true'
    );
  });

  it('does not emit a step after its completion hook stops the tour', async () => {
    mount({
      steps: [steps[0], { ...steps[1], onAfter: () => wrapper.vm.stopTour() }],
    });
    await startAndWaitReady(wrapper);
    await wrapper.vm.nextStep();
    expect(wrapper.emitted('onTourStep')).toEqual([[0]]);
  });

  it('does not start when its step is removed by the startup hook', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount({
      steps: [{ ...steps[0], onBefore: () => wrapper.setProps({ steps: [] }) }],
    });
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();
    expect(wrapper.emitted('onTourStart')).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith('No step data available');
  });

  it('switches manually when automatic restarts are disabled', async () => {
    mount({ restartOnPropChange: false });
    await startAndWaitReady(wrapper);
    await wrapper.vm.goToStep(1);
    await wrapper.setProps({ name: 'second-tour' });
    await vi.runAllTimersAsync();
    expect(wrapper.emitted('onTourStart')).toHaveLength(1);

    const tooltip = await startAndWaitReady(wrapper);
    expect(tooltip.id).toBe('vjt-second-tour-vjt-tooltip');
    expect(tooltip.textContent).toContain('First');
    expect(wrapper.emitted('onTourStart')).toHaveLength(2);
  });

  it('stays closed when a manual switch is stopped before rendering', async () => {
    mount({ restartOnPropChange: false });
    await startAndWaitReady(wrapper);
    await wrapper.setProps({ name: 'new-tour' });

    const switching = wrapper.vm.startTour();
    wrapper.vm.stopTour();
    await switching;
    await vi.runAllTimersAsync();

    expect(wrapper.emitted('onTourStart')).toHaveLength(1);
    expect(document.getElementById('vjt-new-tour-vjt-tooltip')).toHaveAttribute(
      'data-hidden',
      'true'
    );
  });

  it('stays stopped if the teleport delay has just ended', async () => {
    mount({ teleportDelay: 20 });
    await wrapper.vm.startTour();
    await vi.advanceTimersByTimeAsync(0);
    vi.advanceTimersByTime(20);
    wrapper.vm.stopTour();
    await flushVue();

    expect(createPopper).not.toHaveBeenCalled();
    expect(wrapper.emitted('onTourStart')).toBeUndefined();
  });

  it('reports a missing tooltip when the host does not render Teleport', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    wrapper = mountComponent(VTour, {
      props: { steps, autoStart: false, teleportDelay: 0 },
      global: { stubs: { Teleport: { render: () => null } } },
    });
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();

    expect(console.warn).toHaveBeenCalledWith(
      'Tooltip element not found in DOM'
    );
    expect(wrapper.emitted('onTourStart')).toBeUndefined();
  });

  it('does not finish startup when the first tooltip content stops it', async () => {
    const attachTo = document.createElement('div');
    document.body.append(attachTo);
    wrapper = mountComponent(VTour, {
      attachTo,
      props: { steps, autoStart: false, teleportDelay: 0 },
      slots: {
        content: () =>
          h(
            'span',
            { onVnodeMounted: () => wrapper.vm.stopTour() },
            'Close on render'
          ),
      },
    });
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();

    expect(createPopper).not.toHaveBeenCalled();
    expect(wrapper.emitted('onTourStart')).toBeUndefined();
  });

  it('does not focus or announce a tooltip stopped as it becomes visible', async () => {
    const opener = document.getElementById('first')!;
    opener.focus();
    mount({ enableA11y: true });
    const tooltip = document.getElementById('vjt-tour-vjt-tooltip')!;
    const stop = vi.fn(() => wrapper.vm.stopTour());
    const observer = new MutationObserver(() => {
      if (tooltip.getAttribute('data-hidden') === 'false') stop();
    });
    observer.observe(tooltip, {
      attributes: true,
      attributeFilter: ['data-hidden'],
    });

    try {
      await wrapper.vm.startTour();
      await vi.runAllTimersAsync();
      expect(stop).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(opener);
      expect(wrapper.emitted('onTourStart')).toBeUndefined();
    } finally {
      observer.disconnect();
    }
  });

  it('honors a stop requested as soon as the caller replaces the steps', async () => {
    mount();
    const tooltip = await startAndWaitReady(wrapper);

    await wrapper.setProps({
      steps: [{ ...steps[0], content: 'Replacement tour' }],
    });
    wrapper.vm.stopTour();
    await vi.runAllTimersAsync();

    expect(wrapper.emitted('onTourStart')).toHaveLength(1);
    expect(tooltip).toHaveAttribute('data-hidden', 'true');
  });

  it('provides previous and next step data to the actions slot', async () => {
    wrapper = mountComponent(VTour, {
      props: { steps, autoStart: false, noScroll: true, teleportDelay: 0 },
      slots: {
        actions: ({ _CurrentStep }) =>
          h(
            'span',
            `${_CurrentStep.getLastStep?.content} / ${_CurrentStep.getNextStep?.content}`
          ),
      },
    });
    const tooltip = await startAndWaitReady(wrapper);
    await wrapper.vm.goToStep(1);
    await flushVue();
    expect(tooltip.textContent).toContain('First / Last');
  });

  it('does not reposition before startup or after the target disappears', async () => {
    const update = vi.fn(() => 'right' as const);
    vi.mocked(createPopper).mockReturnValueOnce({ update });
    mount({ highlight: true, backdrop: true });
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('scroll'));
    await vi.runAllTimersAsync();
    expect(update).not.toHaveBeenCalled();

    await startAndWaitReady(wrapper);
    const backdrop = document.getElementById('vjt-tour-vjt-backdrop')!;
    expect(backdrop.style.clipPath).toContain('polygon');
    update.mockClear();
    document.getElementById('first')!.remove();
    await wrapper.vm.updatePosition();
    window.dispatchEvent(new Event('scroll'));
    await flushVue();

    expect(update).not.toHaveBeenCalled();
    expect(backdrop.style.clipPath).toBe('');
  });

  it('handles an active tour losing its steps with auto-restart disabled', async () => {
    mount({ restartOnPropChange: false });
    await startAndWaitReady(wrapper);
    await wrapper.setProps({ steps: [] });
    await wrapper.vm.updatePosition();
    window.dispatchEvent(new Event('scroll'));
    expect(wrapper.emitted('onTourStep')).toEqual([[0]]);
  });

  it('clears the old highlight when a manual switch selects a completed tour', async () => {
    localStorage.setItem('vjt-completed', 'true');
    mount({
      highlight: true,
      name: 'current',
      restartOnPropChange: false,
      saveToLocalStorage: 'end',
    });
    await startAndWaitReady(wrapper);
    const target = document.getElementById('first')!;
    expect(target).toHaveClass('currentvjt-highlight');

    await wrapper.setProps({ name: 'completed' });
    await wrapper.vm.startTour();
    await vi.runAllTimersAsync();

    expect(target).not.toHaveClass('currentvjt-highlight');
    expect(wrapper.emitted('onTourStart')).toHaveLength(1);
    expect(
      document.getElementById('vjt-completed-vjt-tooltip')
    ).toHaveAttribute('data-hidden', 'true');
  });

  it('does not restart solely because auto-restart was enabled', async () => {
    mount({ restartOnPropChange: false });
    await startAndWaitReady(wrapper);
    await wrapper.setProps({ restartOnPropChange: true });
    await vi.runAllTimersAsync();
    expect(wrapper.emitted('onTourStart')).toHaveLength(1);
  });

  it('uses the requested placement if the positioner cannot fit the tooltip', async () => {
    vi.mocked(createPopper).mockReturnValueOnce({ update: vi.fn(() => null) });
    mount({
      steps: [{ target: '#first', content: 'First' }],
      defaultPlacement: 'bottom',
    });
    const tooltip = await startAndWaitReady(wrapper);
    expect(tooltip.getAttribute('data-arrow')).toBe('bottom');
  });

  it('keeps keyboard events untouched when ignored or already handled', async () => {
    mount({ enableA11y: true });
    expect(key('ArrowRight').defaultPrevented).toBe(false);
    await startAndWaitReady(wrapper);
    expect(key('ArrowLeft').defaultPrevented).toBe(false);
    expect(key('ArrowRight', { isComposing: true }).defaultPrevented).toBe(
      false
    );
    const handled = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      cancelable: true,
    });
    handled.preventDefault();
    window.dispatchEvent(handled);
    await flushVue();
    expect(wrapper.emitted('onTourStep')).toEqual([[0]]);
  });
});
