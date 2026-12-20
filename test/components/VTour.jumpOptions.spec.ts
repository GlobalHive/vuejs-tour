import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ITourStep } from '../../src/Types';
import jump from 'jump.js';
import {
  useFakeTimersPerTest,
  startAndWaitReady,
  flushVue,
} from '../helpers/timers';
import { mountVTour } from '../helpers/mountVTour';

// Mock jump.js
vi.mock('jump.js', () => ({
  default: vi.fn((target, options) => {
    // Immediately call the callback
    if (options?.callback) {
      options.callback();
    }
  }),
}));

describe('VTour Component - Jump Options', () => {
  useFakeTimersPerTest();

  const steps: ITourStep[] = [
    {
      target: '#step1',
      content: 'Step 1',
    },
    {
      target: '#step2',
      content: 'Step 2',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = `
      <div id="step1">Target 1</div>
      <div id="step2">Target 2</div>
    `;
  });

  it('should use default jump options when none provided', async () => {
    const wrapper = mountVTour({ steps, noScroll: false });

    await startAndWaitReady(wrapper);

    expect(jump).toHaveBeenCalled();
    const callArgs = (jump as any).mock.calls[0][1];

    // Should use default values (a11y follows enableA11y prop which defaults to true via mountVTour)
    expect(callArgs.duration).toBe(500);
    expect(callArgs.offset).toBe(-100);
    expect(typeof callArgs.easing).toBe('function'); // Should be easeInOutQuad function
    expect(callArgs.a11y).toBe(true); // mountVTour defaults enableA11y to true

    wrapper.unmount();
  });

  it('should use global jump options from props', async () => {
    const wrapper = mountVTour({
      steps,
      noScroll: false,
      jumpOptions: {
        duration: 1000,
        offset: -200,
        a11y: true,
      },
    });

    await startAndWaitReady(wrapper);

    expect(jump).toHaveBeenCalled();
    const callArgs = (jump as any).mock.calls[0][1];

    // Should use global custom values
    expect(callArgs.duration).toBe(1000);
    expect(callArgs.offset).toBe(-200);
    expect(callArgs.a11y).toBe(true);
    expect(typeof callArgs.easing).toBe('function'); // Default easeInOutQuad

    wrapper.unmount();
  });

  it('should use step-specific jump options that override global options', async () => {
    const stepsWithOptions: ITourStep[] = [
      {
        target: '#step1',
        content: 'Step 1',
        jumpOptions: {
          duration: 300,
          offset: -50,
        },
      },
    ];

    const wrapper = mountVTour({
      steps: stepsWithOptions,
      noScroll: false,
      jumpOptions: {
        duration: 1000,
        offset: -200,
        a11y: true,
      },
    });

    await startAndWaitReady(wrapper);

    expect(jump).toHaveBeenCalled();
    const callArgs = (jump as any).mock.calls[0][1];

    // Step options should override global options
    expect(callArgs.duration).toBe(300);
    expect(callArgs.offset).toBe(-50);
    expect(callArgs.a11y).toBe(true); // From global
    expect(typeof callArgs.easing).toBe('function'); // Default easeInOutQuad

    wrapper.unmount();
  });

  it('runs the per-step scroll callback instead of the global callback', async () => {
    const globalCallback = vi.fn();
    const stepCallback = vi.fn();
    const wrapper = mountVTour({
      steps: [
        { ...steps[0], jumpOptions: { callback: stepCallback } },
        steps[1],
      ],
      noScroll: false,
      jumpOptions: { callback: globalCallback },
    });
    try {
      await startAndWaitReady(wrapper);

      expect(stepCallback).toHaveBeenCalledTimes(1);
      expect(globalCallback).not.toHaveBeenCalled();

      await wrapper.vm.goToStep(1);
      expect(globalCallback).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });

  it('ignores the completion of a scroll from a stopped tour', async () => {
    let finish!: () => void;
    vi.mocked(jump).mockImplementationOnce((_target, options) => {
      finish = options!.callback!;
    });
    const callback = vi.fn();
    const wrapper = mountVTour({
      steps,
      autoStart: false,
      noScroll: false,
      jumpOptions: { callback },
    });
    try {
      await wrapper.vm.startTour();
      await vi.runAllTimersAsync();
      expect(jump).toHaveBeenCalledTimes(1);

      wrapper.vm.stopTour();
      finish();
      await flushVue();

      expect(callback).not.toHaveBeenCalled();
      expect(wrapper.emitted('onTourStep')).toBeUndefined();
      expect(wrapper.emitted('onTourStart')).toBeUndefined();
    } finally {
      wrapper.unmount();
    }
  });

  it('does not report a shown step if its scroll callback stops the tour', async () => {
    const wrapper = mountVTour({
      steps,
      autoStart: false,
      noScroll: false,
      jumpOptions: { callback: () => wrapper.vm.stopTour() },
    });
    try {
      await wrapper.vm.startTour();
      await vi.runAllTimersAsync();
      expect(wrapper.emitted('onTourStep')).toBeUndefined();
      expect(wrapper.emitted('onTourStart')).toBeUndefined();
    } finally {
      wrapper.unmount();
    }
  });

  it('should not scroll when noScroll is enabled', async () => {
    const wrapper = mountVTour({
      steps,
      noScroll: true,
      jumpOptions: {
        duration: 1000,
      },
    });

    await startAndWaitReady(wrapper);

    // jump.js should not be called when noScroll is true
    expect(jump).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('should support different easing names', async () => {
    const wrapper = mountVTour({
      steps,
      noScroll: false,
      jumpOptions: {
        easing: 'easeInCubic',
      },
    });

    await startAndWaitReady(wrapper);

    expect(jump).toHaveBeenCalled();
    const callArgs = (jump as any).mock.calls[0][1];

    // Should map string to easing function
    expect(typeof callArgs.easing).toBe('function');

    wrapper.unmount();
  });

  it('should respect enableA11y prop for jump.js a11y option', async () => {
    // Test with enableA11y: false
    const wrapper1 = mountVTour({ steps, enableA11y: false, noScroll: false });

    await startAndWaitReady(wrapper1);

    expect(jump).toHaveBeenCalled();
    const callArgs1 = (jump as any).mock.calls[0][1];
    expect(callArgs1.a11y).toBe(false);

    wrapper1.unmount();
    vi.clearAllMocks();

    // Test with enableA11y: true (explicit)
    const wrapper2 = mountVTour({ steps, enableA11y: true, noScroll: false });

    await startAndWaitReady(wrapper2);

    expect(jump).toHaveBeenCalled();
    const callArgs2 = (jump as any).mock.calls[0][1];
    expect(callArgs2.a11y).toBe(true);

    wrapper2.unmount();
  });

  it('should not override default easing with undefined values', async () => {
    const wrapper = mountVTour({
      steps,
      noScroll: false,
      jumpOptions: {
        duration: 1000,
        // easing is undefined, should use default 'easeInOutQuad'
      } as any,
    });

    await startAndWaitReady(wrapper);

    expect(jump).toHaveBeenCalled();
    const callArgs = (jump as any).mock.calls[0][1];

    // Should still have the default easing function, not undefined
    expect(typeof callArgs.easing).toBe('function');
    expect(callArgs.duration).toBe(1000); // Custom duration should be applied

    wrapper.unmount();
  });
});
