// The two choices at the top of the screen, remembered in this browser.
// (The phone version in settings.js keeps them in on-device storage instead.)
const KEY = 'order-flow-settings';

export function loadSettings(defaults) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    return { ...defaults, ...saved };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not being able to remember a choice is not worth interrupting anyone for.
  }
}
