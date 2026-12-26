import { Category, Definition, Probability } from '../../core/contracts/api';

// The database stores percentages with nine decimals. Rounding could hide an override.
const decimal = new Intl.NumberFormat('en', { maximumFractionDigits: 9 });
const compact = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });

/** Sizes can be calculated, such as the width of a hexagon across its corners. */
const millimetres = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

export function formatNumber(value: number): string {
  return decimal.format(value);
}

export function formatDimensions({ length, width, height }: Definition['dimensionsMm']): string {
  return `${[length, width, height].map(formatMillimetres).join(' × ')} mm`;
}

/** Two decimals would show a very small size as zero. */
function formatMillimetres(size: number): string {
  return (size > 0 && size < 0.01 ? compact : millimetres).format(size);
}

export function formatWeight(kilograms: number): string {
  if (kilograms < 1) return `${compact.format(kilograms * 1000)} g`;
  return `${kilograms < 1000 ? compact.format(kilograms) : decimal.format(kilograms)} kg`;
}

const PERIODS: Readonly<Record<Probability['period'], string>> = {
  DAY: 'day',
  MONTH: 'month',
  YEAR: 'year',
};

export function formatProbability({ percent, period }: Probability): string {
  return `${formatNumber(percent)}% / ${PERIODS[period]}`;
}

export interface Property {
  readonly label: string;
  readonly value: string;
}

/** Labels category-specific values with the metadata that the backend supplies. */
export function describeProperties(
  properties: Readonly<Record<string, unknown>>,
  metadata: Category['propertyMetadata'] = {},
): Property[] {
  return Object.entries(properties).map(([key, value]) => {
    const { label, unit } = metadata[key] ?? {};
    const text = formatValue(value);
    return { label: label ?? humanize(key), value: unit ? `${text} ${unit}` : text };
  });
}

function formatValue(value: unknown): string {
  switch (typeof value) {
    case 'number':
      return formatNumber(value);
    case 'boolean':
      return value ? 'Yes' : 'No';
    case 'string':
      return value;
    default:
      return value == null ? '—' : JSON.stringify(value);
  }
}

function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
