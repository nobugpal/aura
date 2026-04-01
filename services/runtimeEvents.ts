export const MODEL_SETTINGS_UPDATED_EVENT = 'aura:model-settings-updated';

export const notifyModelSettingsUpdated = (): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(MODEL_SETTINGS_UPDATED_EVENT));
};

export const subscribeToModelSettingsUpdated = (listener: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  const handleUpdate = () => listener();
  window.addEventListener(MODEL_SETTINGS_UPDATED_EVENT, handleUpdate);

  return () => {
    window.removeEventListener(MODEL_SETTINGS_UPDATED_EVENT, handleUpdate);
  };
};
