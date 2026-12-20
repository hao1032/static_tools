import test from 'node:test';
import assert from 'node:assert/strict';

// Import a fresh module instance to simulate reloading the page.
let loadCount = 0;
const reload = () => import('../preferences.js?test=' + ++loadCount);

function useStorage(t, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
}

test('preferences survive reload, retaining separate targets and units', async (t) => {
  const data = new Map();
  useStorage(t, {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
  });
  const first = await reload();
  first.remember({ 'target.faces': 4200, 'inputUnit.stl': 'in', grid: false });
  first.remember({ 'target.mb': 0.8, 'inputUnit.obj': 'cm' });
  const { preference } = await reload();
  assert.equal(preference('target.faces', 10000), 4200);
  assert.equal(preference('target.mb', 1), 0.8);
  assert.equal(preference('inputUnit.stl', 'mm'), 'in');
  assert.equal(preference('inputUnit.obj', 'mm'), 'cm');
  assert.equal(preference('grid', true), false);
});

test('invalid settings and disabled storage leave the page usable', async (t) => {
  const storage = {
    getItem: () => '{bad',
    setItem: () => {
      throw Error('blocked');
    },
  };
  useStorage(t, storage);
  const { preference, remember } = await reload();
  assert.equal(preference('format', 'stl'), 'stl');
  remember({ format: 'unknown', grid: 'true', sync: false });
  assert.equal(preference('format', 'stl', ['stl', '3mf']), 'stl');
  assert.equal(preference('grid', false), false);
  assert.equal(preference('sync', true), false);
});
