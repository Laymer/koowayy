/** Position of one page in a result list. Pages count from 1, as people do. */
export interface PageSummary {
  readonly first: number;
  readonly last: number;
  readonly total: number;
  readonly pageCount: number;
}

export function summarizePage(page: {
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly items: readonly unknown[];
}): PageSummary {
  const offset = page.page * page.size;
  return {
    first: offset + 1,
    last: offset + page.items.length,
    total: page.totalElements,
    pageCount: Math.ceil(page.totalElements / page.size),
  };
}

/** Reads a page number from the address bar. Anything invalid means the first page. */
export function parsePage(value: string | undefined): number {
  return value !== undefined && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : 1;
}
