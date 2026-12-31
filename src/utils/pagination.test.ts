import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPaginationRange, paginateItems } from './pagination';

test('paginateItems slices items accurately and clamps out-of-range pages', () => {
  const data = Array.from({ length: 23 }, (_, i) => i + 1);

  const page1 = paginateItems(data, 1, 10);
  assert.deepEqual(page1.pageItems, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(page1.safePage, 1);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.startItem, 1);
  assert.equal(page1.endItem, 10);

  const page3 = paginateItems(data, 3, 10);
  assert.deepEqual(page3.pageItems, [21, 22, 23]);
  assert.equal(page3.safePage, 3);
  assert.equal(page3.startItem, 21);
  assert.equal(page3.endItem, 23);

  // Clamps high & low pages safely
  const clampedHigh = paginateItems(data, 99, 10);
  assert.equal(clampedHigh.safePage, 3);
  assert.deepEqual(clampedHigh.pageItems, [21, 22, 23]);

  const clampedLow = paginateItems(data, -2, 10);
  assert.equal(clampedLow.safePage, 1);
  assert.equal(clampedLow.pageItems.length, 10);

  // Empty array
  const empty = paginateItems([], 2, 5);
  assert.equal(empty.totalItems, 0);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.startItem, 0);
  assert.equal(empty.endItem, 0);
});

test('buildPaginationRange returns compact page tokens with ellipses', () => {
  assert.deepEqual(buildPaginationRange(1, 4), [1, 2, 3, 4]);
  assert.deepEqual(buildPaginationRange(1, 10), [1, 2, 3, 4, 'ellipsis', 10]);
  assert.deepEqual(buildPaginationRange(5, 10), [1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
  assert.deepEqual(buildPaginationRange(9, 10), [1, 'ellipsis', 7, 8, 9, 10]);
});
