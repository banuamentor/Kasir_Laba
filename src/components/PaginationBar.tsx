import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buildPaginationRange, paginateItems } from '../utils/pagination';

export interface UsePaginationResult<T> {
  pageItems: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startItem: number;
  endItem: number;
  pageSize: number;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
}

/**
 * Stateful client-side pagination hook that automatically clamps the current page
 * whenever filters or data updates change the total item count.
 */
export function usePagination<T>(
  items: readonly T[],
  defaultPageSize = 10
): UsePaginationResult<T> {
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(defaultPageSize);

  const result = useMemo(
    () => paginateItems(items, page, pageSize),
    [items, page, pageSize]
  );

  useEffect(() => {
    if (page !== result.safePage) {
      setPageState(result.safePage);
    }
  }, [page, result.safePage]);

  const setPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), result.totalPages);
    setPageState(clamped);
  };

  const setPageSize = (nextSize: number) => {
    setPageSizeState(nextSize);
    setPageState(1);
  };

  return {
    pageItems: result.pageItems,
    currentPage: result.safePage,
    totalPages: result.totalPages,
    totalItems: result.totalItems,
    startItem: result.startItem,
    endItem: result.endItem,
    pageSize,
    setPage,
    setPageSize,
  };
}

interface PaginationBarProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startItem: number;
  endItem: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  compact?: boolean;
  standalone?: boolean;
}

export function PaginationBar({
  currentPage,
  totalPages,
  totalItems,
  startItem,
  endItem,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [5, 10, 20, 50],
  itemLabel = 'data',
  compact = false,
  standalone = false,
}: PaginationBarProps) {
  const minOption = Math.min(...pageSizeOptions);
  if (totalItems === 0 || (totalPages <= 1 && totalItems <= minOption)) {
    return null;
  }

  const tokens = buildPaginationRange(currentPage, totalPages);

  return (
    <div
      className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
        standalone
          ? 'rounded-2xl border border-slate-200 bg-white'
          : 'border-t border-slate-200 bg-slate-50/70'
      } ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3 sm:px-5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 sm:justify-start">
        <span className="font-mono tabular-nums">
          Menampilkan <strong className="text-slate-900">{startItem}–{endItem}</strong> dari{' '}
          <strong className="text-slate-900">{totalItems}</strong> {itemLabel}
        </span>

        {onPageSizeChange && totalItems > minOption && (
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <span>Per hal:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label={`Jumlah ${itemLabel} per halaman`}
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white pl-2 pr-6 font-mono text-xs font-semibold text-slate-800 focus:border-emerald-700 focus:outline-none"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <nav
          aria-label={`Navigasi halaman ${itemLabel}`}
          className="flex items-center justify-between gap-1.5 sm:justify-end"
        >
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            aria-label="Halaman sebelumnya"
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Sebelumnya</span>
          </button>

          {/* Compact mobile page indicator */}
          <span className="px-2 font-mono text-xs font-semibold text-slate-700 tabular-nums sm:hidden">
            {currentPage} / {totalPages}
          </span>

          {/* Desktop/tablet clickable page numbers */}
          <div className="hidden items-center gap-1 sm:flex">
            {tokens.map((tok, idx) =>
              tok === 'ellipsis' ? (
                <span
                  key={`el-${idx}`}
                  className="px-1.5 font-mono text-xs text-slate-400"
                  aria-hidden="true"
                >
                  …
                </span>
              ) : (
                <button
                  key={tok}
                  type="button"
                  onClick={() => onPageChange(tok)}
                  aria-current={tok === currentPage ? 'page' : undefined}
                  className={`inline-flex h-[38px] min-w-[38px] items-center justify-center rounded-lg px-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                    tok === currentPage
                      ? 'bg-emerald-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tok}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            aria-label="Halaman berikutnya"
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            <span>Berikutnya</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
