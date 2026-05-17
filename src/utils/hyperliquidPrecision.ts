const MAX_DECIMALS = {
  perp: 6,
  spot: 8,
} as const;

type HyperliquidMarketType = keyof typeof MAX_DECIMALS;
type RoundingMode = 'nearest' | 'down' | 'up';

const getDecimalCount = (value: number) => {
  const normalized = value.toString().toLowerCase();

  if (normalized.includes('e')) {
    const [coefficient, exponentPart] = normalized.split('e');
    const exponent = Number(exponentPart);
    const coefficientDecimals = (coefficient.split('.')[1] || '').length;
    return Math.max(0, coefficientDecimals - exponent);
  }

  return (normalized.split('.')[1] || '').length;
};

const roundWithMode = (
  value: number,
  decimals: number,
  mode: RoundingMode,
) => {
  const factor = 10 ** decimals;

  if (mode === 'down') {
    return Math.floor(value * factor) / factor;
  }

  if (mode === 'up') {
    return Math.ceil(value * factor) / factor;
  }

  return Math.round(value * factor) / factor;
};

const getMaxPriceDecimals = (
  price: number,
  szDecimals: number,
  marketType: HyperliquidMarketType,
) => {
  if (!Number.isFinite(price) || price === 0) {
    return Math.max(0, MAX_DECIMALS[marketType] - szDecimals);
  }

  const absPrice = Math.abs(price);

  if (Number.isInteger(absPrice)) {
    return 0;
  }

  const decimalLimit = Math.max(0, MAX_DECIMALS[marketType] - szDecimals);
  const significantFigureLimit = Math.max(
    0,
    5 - Math.floor(Math.log10(absPrice)) - 1,
  );

  return Math.min(decimalLimit, significantFigureLimit);
};

export const roundHyperliquidPrice = (
  price: number,
  szDecimals: number,
  marketType: HyperliquidMarketType = 'perp',
  mode: RoundingMode = 'nearest',
) => {
  if (!Number.isFinite(price)) {
    return 0;
  }

  if (price === 0) {
    return 0;
  }

  const decimals = getMaxPriceDecimals(price, szDecimals, marketType);
  return roundWithMode(price, decimals, mode);
};

export const formatHyperliquidPrice = (
  price: number,
  szDecimals: number,
  marketType: HyperliquidMarketType = 'perp',
  mode: RoundingMode = 'nearest',
) => {
  const rounded = roundHyperliquidPrice(price, szDecimals, marketType, mode);
  const decimals = getMaxPriceDecimals(rounded, szDecimals, marketType);
  return rounded.toFixed(decimals);
};

export const roundHyperliquidSize = (
  size: number,
  szDecimals: number,
  mode: RoundingMode = 'nearest',
) => {
  if (!Number.isFinite(size)) {
    return 0;
  }

  return roundWithMode(size, Math.max(0, szDecimals), mode);
};

export const formatHyperliquidSize = (
  size: number,
  szDecimals: number,
  mode: RoundingMode = 'nearest',
) => {
  return roundHyperliquidSize(size, szDecimals, mode).toFixed(
    Math.max(0, szDecimals),
  );
};

export const isValidHyperliquidPrice = (
  price: number,
  szDecimals: number,
  marketType: HyperliquidMarketType = 'perp',
) => {
  if (!Number.isFinite(price) || price <= 0) {
    return false;
  }

  if (Number.isInteger(price)) {
    return true;
  }

  const maxDecimals = getMaxPriceDecimals(price, szDecimals, marketType);
  return getDecimalCount(price) <= maxDecimals;
};

export const isValidHyperliquidSize = (size: number, szDecimals: number) => {
  if (!Number.isFinite(size) || size <= 0) {
    return false;
  }

  return getDecimalCount(size) <= Math.max(0, szDecimals);
};

