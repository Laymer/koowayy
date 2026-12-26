import {
  describeProperties,
  formatDimensions,
  formatNumber,
  formatProbability,
  formatWeight,
} from './format';

describe('formatting', () => {
  it('groups thousands and keeps decimals', () => {
    expect(formatNumber(17500)).toBe('17,500');
    expect(formatDimensions({ length: 1230.5, width: 165, height: 310 })).toBe(
      '1,230.5 × 165 × 310 mm',
    );
    expect(formatDimensions({ length: 27.712812921, width: 24, height: 80 })).toBe(
      '27.71 × 24 × 80 mm',
    );
  });

  it('never shows a small positive size as zero', () => {
    expect(formatDimensions({ length: 0.004, width: 0.00123456, height: 0.000001 })).toBe(
      '0.004 × 0.001235 × 0.000001 mm',
    );
    expect(formatDimensions({ length: 0.01, width: 0.0099999, height: 0 })).toBe(
      '0.01 × 0.01 × 0 mm',
    );
  });

  it.each([
    [0.0113, '11.3 g'],
    [0.9999, '999.9 g'],
    [14.2, '14.2 kg'],
    [12345.6, '12,345.6 kg'],
  ])('shows %d kg as %s', (kilograms, text) => {
    expect(formatWeight(kilograms)).toBe(text);
  });

  it('shows probabilities exactly, including zero and very small values', () => {
    expect(formatProbability({ percent: 0.35, period: 'YEAR' })).toBe('0.35% / year');
    expect(formatProbability({ percent: 0, period: 'DAY' })).toBe('0% / day');
    expect(formatProbability({ percent: 0.000000001, period: 'MONTH' })).toBe(
      '0.000000001% / month',
    );
  });

  it('uses property metadata and falls back to readable names', () => {
    expect(
      describeProperties(
        { maxPressureBar: 16, strengthClass: '8.8', flanged: false, extra: null },
        { maxPressureBar: { label: 'Maximum pressure', unit: 'bar' } },
      ),
    ).toEqual([
      { label: 'Maximum pressure', value: '16 bar' },
      { label: 'Strength class', value: '8.8' },
      { label: 'Flanged', value: 'No' },
      { label: 'Extra', value: '—' },
    ]);
  });
});
