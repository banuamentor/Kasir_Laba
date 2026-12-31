export interface PaginationResult<T> {
  pageItems: T[];
  safePage: number;
  totalPages: number;
  totalItems: number;
  startItem: number;
  endItem: number;
}

/**
 * Slices an array safely for 1-indexed pagination, clamping out-of-range page numbers.
 */
export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number
): PaginationResult<T> {
  const safeSize = Math.max(1, Math.trunc(pageSize) || 1);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.trunc(page) || 1), totalPages);

  if (totalItems === 0) {
    return {
      pageItems: [],
      safePage: 1,
      totalPages: 1,
      totalItems: 0,
      startItem: 0,
      endItem: 0,
    };
  }

  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);

  return {
    pageItems: items.slice(startIndex, endIndex),
    safePage,
    totalPages,
    totalItems,
    startItem: startIndex + 1,
    endItem: endIndex,
  };
}

export type PageToken = number | 'ellipsis';

/**
 * Produces a compact sequence of page numbers with ellipses for long page counts.
 */
export function buildPaginationRange(currentPage: number, totalPages: number): PageToken[] {
  const total = Math.max(1, Math.trunc(totalPages) || 1);
  const current = Math.min(Math.max(1, Math.trunc(currentPage) || 1), total);

  if (total <= 5) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }

  if (current <= 3) {
    return [1, 2, 3, 4, 'ellipsis', total];
  }

  if (current >= total - 2) {
    return [1, 'ellipsis', total - 3, total - 2, total - 1, total];
  }

  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total];
}
