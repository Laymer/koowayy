import { parsePage, summarizePage } from './pagination';

describe('pagination', () => {
  it('describes a partly filled last page', () => {
    expect(
      summarizePage({ page: 1, size: 25, totalElements: 31, items: Array(6).fill(null) }),
    ).toEqual({ first: 26, last: 31, total: 31, pageCount: 2 });
  });

  it.each([
    ['3', 3],
    [undefined, 1],
    ['0', 1],
    ['-2', 1],
    ['1.5', 1],
    ['1e9', 1],
    ['x', 1],
  ])('reads page %s as %d', (value, page) => {
    expect(parsePage(value)).toBe(page);
  });
});
