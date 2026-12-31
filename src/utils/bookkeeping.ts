import type { HistoricalHppSource } from '../types/kasirlaba.ts';

export const OPEX_CATEGORIES = [
  'Bahan Kemasan Tambahan',
  'Listrik & Air',
  'Sewa Tempat',
  'Gaji Karyawan',
  'Iklan & Promosi',
  'Transportasi',
  'Lainnya',
] as const;

export type OpexCategory = (typeof OPEX_CATEGORIES)[number];

export interface HppHistoryPoint {
  oldHpp: number;
  newHpp: number;
  effectiveFrom: Date | string;
}

export interface ResolvedHistoricalHpp {
  resolvedHpp: number;
  source: HistoricalHppSource;
  matchedEffectiveFrom: string | null;
}

/**
 * Resolves the effective unit HPP of a product at a specific backdated timestamp.
 *
 * Rules:
 * 1. If one or more product_hpp_history records exist with effectiveFrom <= targetDate,
 *    pick the most recent one and return its newHpp (source = 'history').
 * 2. Otherwise, if history records exist ONLY after targetDate, return the earliest
 *    subsequent record's oldHpp (the exact cost right before that first recorded change,
 *    source = 'history_before_change').
 * 3. If no history exists for the product at all, fall back to currentHpp
 *    (source = 'current_hpp').
 */
export function resolveHistoricalHpp(params: {
  currentHpp: number;
  history: HppHistoryPoint[];
  targetDate: Date | string;
}): ResolvedHistoricalHpp {
  const targetMs =
    params.targetDate instanceof Date
      ? params.targetDate.getTime()
      : new Date(params.targetDate).getTime();

  const fallbackHpp = Math.max(0, Math.trunc(Number(params.currentHpp) || 0));

  if (!Number.isFinite(targetMs) || params.history.length === 0) {
    return {
      resolvedHpp: fallbackHpp,
      source: 'current_hpp',
      matchedEffectiveFrom: null,
    };
  }

  const normalized = params.history
    .map((h) => {
      const d = h.effectiveFrom instanceof Date ? h.effectiveFrom : new Date(h.effectiveFrom);
      return {
        oldHpp: Math.max(0, Math.trunc(Number(h.oldHpp) || 0)),
        newHpp: Math.max(0, Math.trunc(Number(h.newHpp) || 0)),
        ms: d.getTime(),
        iso: d.toISOString(),
      };
    })
    .filter((h) => Number.isFinite(h.ms))
    .sort((a, b) => a.ms - b.ms);

  if (normalized.length === 0) {
    return {
      resolvedHpp: fallbackHpp,
      source: 'current_hpp',
      matchedEffectiveFrom: null,
    };
  }

  // Find latest entry with ms <= targetMs
  let latestBeforeOrAt: (typeof normalized)[number] | null = null;
  for (const entry of normalized) {
    if (entry.ms <= targetMs) {
      latestBeforeOrAt = entry;
    } else {
      break;
    }
  }

  if (latestBeforeOrAt) {
    return {
      resolvedHpp: latestBeforeOrAt.newHpp,
      source: 'history',
      matchedEffectiveFrom: latestBeforeOrAt.iso,
    };
  }

  // No history record on or before targetDate, but there is a recorded change after targetDate.
  // Its oldHpp represents the historical cost in effect prior to that change.
  const earliestAfter = normalized[0];
  return {
    resolvedHpp: earliestAfter.oldHpp,
    source: 'history_before_change',
    matchedEffectiveFrom: earliestAfter.iso,
  };
}

/**
 * Returns the YYYY-MM string and inclusive start/end YYYY-MM-DD dates for the month
 * immediately preceding `targetMonth` (YYYY-MM).
 */
export function getPreviousMonthRange(targetMonth: string): {
  previousMonth: string;
  startDate: string;
  endDate: string;
  targetStartDate: string;
  targetEndDate: string;
} {
  const match = /^(\d{4})-(\d{2})$/.exec(targetMonth.trim());
  if (!match) {
    throw new Error('Format bulan harus YYYY-MM.');
  }

  const year = Number(match[1]);
  const month = Number(match[2]); // 1..12
  if (month < 1 || month > 12) {
    throw new Error('Bulan harus antara 01 sampai 12.');
  }

  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;

  const prevDaysInMonth = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
  const targetDaysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const prevMonthStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
  const targetMonthStr = `${year}-${String(month).padStart(2, '0')}`;

  return {
    previousMonth: prevMonthStr,
    startDate: `${prevMonthStr}-01`,
    endDate: `${prevMonthStr}-${String(prevDaysInMonth).padStart(2, '0')}`,
    targetStartDate: `${targetMonthStr}-01`,
    targetEndDate: `${targetMonthStr}-${String(targetDaysInMonth).padStart(2, '0')}`,
  };
}

/**
 * Safely shifts a YYYY-MM-DD date string into `targetMonth` (YYYY-MM),
 * clamping days like 31 to 28/29/30 when target month has fewer days.
 */
export function shiftDateToMonth(sourceDate: string, targetMonth: string): string {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sourceDate.trim());
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(targetMonth.trim());
  if (!dateMatch || !monthMatch) {
    return `${targetMonth}-01`;
  }

  const targetYear = Number(monthMatch[1]);
  const targetMonthNum = Number(monthMatch[2]);
  const sourceDay = Number(dateMatch[3]);
  const maxDay = new Date(Date.UTC(targetYear, targetMonthNum, 0)).getUTCDate();
  const clampedDay = Math.min(Math.max(1, sourceDay), maxDay);

  return `${targetYear}-${String(targetMonthNum).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export interface RecurringExpenseSeedRow {
  category: string;
  amount: number;
  expenseDate: string;
  notes: string | null;
}

/**
 * Computes which recurring expenses from previous month should be inserted into
 * `targetMonth`, skipping duplicates already present in `existingTargetExpenses`.
 */
export function buildCopiedRecurringExpenses(params: {
  previousMonthRecurring: RecurringExpenseSeedRow[];
  existingTargetExpenses: RecurringExpenseSeedRow[];
  targetMonth: string;
}): {
  toInsert: Array<{
    category: string;
    amount: number;
    expenseDate: string;
    isRecurring: true;
    notes: string | null;
  }>;
  skippedCount: number;
} {
  const makeSignature = (row: { category: string; amount: number; notes: string | null }) =>
    `${row.category.trim().toLowerCase()}|${Math.trunc(row.amount)}|${(row.notes ?? '').trim().toLowerCase()}`;

  const existingSignatures = new Set(params.existingTargetExpenses.map(makeSignature));
  const toInsert: Array<{
    category: string;
    amount: number;
    expenseDate: string;
    isRecurring: true;
    notes: string | null;
  }> = [];
  let skippedCount = 0;

  for (const item of params.previousMonthRecurring) {
    const sig = makeSignature(item);
    if (existingSignatures.has(sig)) {
      skippedCount += 1;
      continue;
    }
    existingSignatures.add(sig);
    toInsert.push({
      category: item.category,
      amount: Math.max(0, Math.trunc(item.amount)),
      expenseDate: shiftDateToMonth(item.expenseDate, params.targetMonth),
      isRecurring: true,
      notes: item.notes,
    });
  }

  return { toInsert, skippedCount };
}

export function summarizeExpenses(
  expenses: Array<{ amount: number; isRecurring: boolean }>
): {
  totalAmount: number;
  recurringAmount: number;
  recurringCount: number;
  count: number;
} {
  let totalAmount = 0;
  let recurringAmount = 0;
  let recurringCount = 0;

  for (const exp of expenses) {
    const amt = Math.trunc(Number(exp.amount) || 0);
    totalAmount += amt;
    if (exp.isRecurring) {
      recurringAmount += amt;
      recurringCount += 1;
    }
  }

  return {
    totalAmount,
    recurringAmount,
    recurringCount,
    count: expenses.length,
  };
}

/**
 * Formats a Date into `YYYY-MM-DDTHH:mm` in local browser time for <input type="datetime-local" />.
 */
export function toLocalDateTimeInputValue(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function toLocalDateInputValue(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function toLocalMonthInputValue(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatMonthLabelId(monthStr: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthStr.trim());
  if (!match) return monthStr;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  return `${MONTH_NAMES_ID[monthIdx] ?? match[2]} ${year}`;
}

export function formatDateOnlyId(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  const [, year, mm, dd] = match;
  const monthName = MONTH_NAMES_ID[Number(mm) - 1]?.slice(0, 3) ?? mm;
  return `${Number(dd)} ${monthName} ${year}`;
}
