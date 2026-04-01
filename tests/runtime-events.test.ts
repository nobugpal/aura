import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MODEL_SETTINGS_UPDATED_EVENT,
  notifyModelSettingsUpdated,
  subscribeToModelSettingsUpdated,
} from '../services/runtimeEvents';

describe('runtimeEvents', () => {
  let originalWindow: typeof globalThis.window | undefined;

  beforeEach(() => {
    originalWindow = globalThis.window;
    const eventBus = new EventTarget();
    const windowLike = {
      addEventListener: eventBus.addEventListener.bind(eventBus),
      removeEventListener: eventBus.removeEventListener.bind(eventBus),
      dispatchEvent: eventBus.dispatchEvent.bind(eventBus),
    } as unknown as typeof globalThis.window;

    vi.stubGlobal('window', windowLike);
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      vi.unstubAllGlobals();
      return;
    }

    vi.stubGlobal('window', originalWindow);
  });

  it('broadcasts model-settings updates to subscribers and cleans up safely', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToModelSettingsUpdated(listener);

    notifyModelSettingsUpdated();
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    notifyModelSettingsUpdated();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('exposes a stable event name for cross-component syncing', () => {
    expect(MODEL_SETTINGS_UPDATED_EVENT).toBe('aura:model-settings-updated');
  });
});
