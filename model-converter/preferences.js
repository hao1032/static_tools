const key = 'model-converter.preferences.v1';
const settings = Object.create(null);

try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) Object.assign(settings, saved);
} catch {
  // Storage may be unavailable or contain an incomplete entry.
}

export function remember(values) {
  Object.assign(settings, values);
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    // Keep preferences for the current page even when storage is blocked.
  }
}

export function preference(name, fallback, allowed) {
  const value = settings[name];
  if (allowed) return allowed.includes(value) ? value : fallback;
  return typeof value === typeof fallback ? value : fallback;
}

// Only bind stable UI options. File inputs, model trees and generated results stay in memory.
export function bindOptions(...ids) {
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el.type === 'checkbox') {
      el.checked = preference(id, el.defaultChecked);
      el.addEventListener('change', () => remember({ [id]: el.checked }));
    } else if (el.options) {
      el.value = preference(
        id,
        el.value,
        Array.from(el.options, (option) => option.value),
      );
      el.addEventListener('change', () => remember({ [id]: el.value }));
    } else {
      restoreNumber(el, id, el.defaultValue);
      el.addEventListener('input', () => {
        if (el.value && el.validity.valid) remember({ [id]: el.valueAsNumber });
      });
    }
  }
}

export function restoreNumber(el, name, fallback) {
  const value = preference(name, Number(fallback));
  el.value = Number.isFinite(value) ? value : fallback;
  if (!el.value || !el.validity.valid) el.value = fallback;
}
