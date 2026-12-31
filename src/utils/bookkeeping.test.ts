import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPEX_CATEGORIES,
  buildCopiedRecurringExpenses,
  getPreviousMonthRange,
  resolveHistoricalHpp,
  shiftDateToMonth,
  summarizeExpenses,
} from './bookkeeping';

test('resolveHistoricalHpp picks latest history effectiveFrom <= targetDate', () => {
  const history = [
    { oldHpp: 7200, newHpp: 7800, effectiveFrom: '2026-10-15T00:00:00.000Z' },
    { oldHpp: 7800, newHpp: 8500, effectiveFrom: '2026-11-10T00:00:00.000Z' },
    { oldHpp: 8500, newHpp: 9200, effectiveFrom: '2026-11-20T00:00:00.000Z' },
  ];

  // Between Oct 15 and Nov 10 -> 7800
  const resMid = resolveHistoricalHpp({
    currentHpp: 9200,
    history,
    targetDate: '2026-10-28T10:00:00.000Z',
  });
  assert.equal(resMid.resolvedHpp, 7800);
  assert.equal(resMid.source, 'history');

  // Between Nov 10 and Nov 20 -> 8500
  const resNov15 = resolveHistoricalHpp({
    currentHpp: 9200,
    history,
    targetDate: '2026-11-15T08:30:00.000Z',
  });
  assert.equal(resNov15.resolvedHpp, 8500);
  assert.equal(resNov15.source, 'history');

  // After Nov 20 -> 9200
  const resAfter = resolveHistoricalHpp({
    currentHpp: 9200,
    history,
    targetDate: '2026-11-23T12:00:00.000Z',
  });
  assert.equal(resAfter.resolvedHpp, 9200);
  assert.equal(resAfter.source, 'history');
});

test('resolveHistoricalHpp handles dates prior to earliest history and products with no history', () => {
  // Unsorted input array, targetDate before earliest change -> earliest oldHpp (7200)
  const resBefore = resolveHistoricalHpp({
    currentHpp: 8500,
    history: [
      { oldHpp: 7800, newHpp: 8500, effectiveFrom: '2026-11-10T00:00:00.000Z' },
      { oldHpp: 7200, newHpp: 7800, effectiveFrom: '2026-10-15T00:00:00.000Z' },
    ],
    targetDate: '2026-10-01T09:00:00.000Z',
  });
  assert.equal(resBefore.resolvedHpp, 7200);
  assert.equal(resBefore.source, 'history_before_change');

  // Product with zero history -> currentHpp
  const resEmpty = resolveHistoricalHpp({
    currentHpp: 5200,
    history: [],
    targetDate: '2026-11-01T09:00:00.000Z',
  });
  assert.equal(resEmpty.resolvedHpp, 5200);
  assert.equal(resEmpty.source, 'current_hpp');
  assert.equal(resEmpty.matchedEffectiveFrom, null);
});

test('getPreviousMonthRange handles standard months and January year rollover', () => {
  const nov = getPreviousMonthRange('2026-11');
  assert.equal(nov.previousMonth, '2026-10');
  assert.equal(nov.startDate, '2026-10-01');
  assert.equal(nov.endDate, '2026-10-31');
  assert.equal(nov.targetStartDate, '2026-11-01');
  assert.equal(nov.targetEndDate, '2026-11-30');

  const jan = getPreviousMonthRange('2027-01');
  assert.equal(jan.previousMonth, '2026-12');
  assert.equal(jan.startDate, '2026-12-01');
  assert.equal(jan.endDate, '2026-12-31');
});

test('shiftDateToMonth clamps 31st to valid month end (e.g. Feb 28)', () => {
  assert.equal(shiftDateToMonth('2026-01-31', '2026-02'), '2026-02-28');
  assert.equal(shiftDateToMonth('2026-10-05', '2026-11'), '2026-11-05');
  assert.equal(shiftDateToMonth('2026-10-31', '2026-11'), '2026-11-30');
});

test('buildCopiedRecurringExpenses skips already-copied items idempotently', () => {
  const prev = [
    { category: 'Sewa Tempat', amount: 4500000, expenseDate: '2026-10-01', notes: 'Sewa kios Kemang' },
    { category: 'Gaji Karyawan', amount: 3200000, expenseDate: '2026-10-28', notes: 'Gaji barista' },
    { category: 'Listrik & Air', amount: 850000, expenseDate: '2026-10-31', notes: 'PLN & PDAM' },
  ];

  // First copy: none exist yet in 2026-11
  const first = buildCopiedRecurringExpenses({
    previousMonthRecurring: prev,
    existingTargetExpenses: [],
    targetMonth: '2026-11',
  });
  assert.equal(first.toInsert.length, 3);
  assert.equal(first.skippedCount, 0);
  assert.equal(first.toInsert[2].expenseDate, '2026-11-30');

  // Second copy: Sewa Tempat already copied -> skips 1, inserts 2
  const partial = buildCopiedRecurringExpenses({
    previousMonthRecurring: prev,
    existingTargetExpenses: [
      { category: 'Sewa Tempat', amount: 4500000, expenseDate: '2026-11-01', notes: 'Sewa kios Kemang' },
    ],
    targetMonth: '2026-11',
  });
  assert.equal(partial.toInsert.length, 2);
  assert.equal(partial.skippedCount, 1);
});

test('summarizeExpenses computes exact BIGINT totals and recurring counts', () => {
  const summary = summarizeExpenses([
    { amount: 4500000, isRecurring: true },
    { amount: 3200000, isRecurring: true },
    { amount: 250000, isRecurring: false },
  ]);
  assert.equal(summary.totalAmount, 7950000);
  assert.equal(summary.recurringAmount, 7700000);
  assert.equal(summary.recurringCount, 2);
  assert.equal(summary.count, 3);
  assert.equal(OPEX_CATEGORIES.length, 7);
});
