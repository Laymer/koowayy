import { RecentValues } from './recent-values';

describe('RecentValues', () => {
  it('has no statistics without measurements', () => {
    const values = new RecentValues(3);
    expect([values.mean, values.p95]).toEqual([null, null]);
  });

  it('reports the mean and the 95th percentile', () => {
    const values = new RecentValues(100);
    for (let i = 100; i > 0; i--) values.add(i);
    expect(values.mean).toBe(50.5);
    expect(values.p95).toBe(95);
  });

  it('forgets old measurements', () => {
    const values = new RecentValues(2);
    [1000, 1, 3].forEach((value) => {
      values.add(value);
    });
    expect([values.mean, values.p95]).toEqual([2, 3]);
  });
});
