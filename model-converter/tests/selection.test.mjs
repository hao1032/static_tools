import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionRect, updateSelection } from '../selection.js';

const rect = { left: 30, top: 10, width: 300, height: 150 };
const point = (clientX, clientY) => ({ clientX, clientY });

test('点选允许轻微抖动，开始框选后拖回起点也不触发点选', () => {
  const start = point(60, 40);
  assert.equal(selectionRect(rect, start, point(63, 42), false), undefined);
  assert.deepEqual(selectionRect(rect, start, start, true), { left: 30, top: 30, width: 1, height: 1 });
});

test('框选支持反向拖动，鼠标移出画布时限制在画布内', () => {
  const a = point(60, 40);
  const b = point(190, 100);
  const box = { left: 30, top: 30, width: 130, height: 60 };
  assert.deepEqual(selectionRect(rect, a, b), box);
  assert.deepEqual(selectionRect(rect, b, a), box);
  assert.deepEqual(selectionRect(rect, a, point(-5, 250)), { left: 0, top: 30, width: 30, height: 120 });
});

test('普通选择替换选集，Ctrl 反选命中项，单击空白清空', () => {
  const initial = new Set([0, 1]);
  const hits = new Set([1, 3]);
  assert.deepEqual(updateSelection(initial, hits, false), hits);
  assert.deepEqual(updateSelection(initial, hits, true), new Set([0, 3]));
  assert.deepEqual(updateSelection(initial, [3], true), new Set([0, 1, 3]));
  assert.deepEqual(updateSelection(initial, [], false), new Set());
  assert.deepEqual(updateSelection(initial, [], true), new Set([0, 1]));
});
