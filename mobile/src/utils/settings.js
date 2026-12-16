import Storage from 'expo-sqlite/kv-store';

// The two choices at the top of the screen, remembered on this device.
const KEY = 'order-flow-settings';

export function loadSettings(defaults) {
  try {
    const saved = JSON.parse(Storage.getItemSync(KEY) || '{}');
    return { ...defaults, ...saved };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings) {
  try {
    Storage.setItemSync(KEY, JSON.stringify(settings));
  } catch {
    // Not being able to remember a choice is not worth interrupting anyone for.
  }
}
