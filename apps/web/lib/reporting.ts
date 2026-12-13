export function todayInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${read('year')}-${read('month')}-${read('day')}`;
}

export function formatMoney(minor: number, currency: string, exponent: number): string {
  const amount = minor / 10 ** exponent;

  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: exponent,
      maximumFractionDigits: exponent,
    }).format(amount);
  } catch {
    return `${amount.toFixed(exponent)} ${currency}`;
  }
}

export function formatDateTimeInZone(value: string, timeZone: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(date);
}

export function formatDateInZone(value: string, timeZone: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    dateStyle: 'medium',
  }).format(date);
}

export function formatQuantity(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
}

/** Formats an integer minor-unit amount as a plain decimal string for text inputs (e.g. 1500, 2 -> "15.00"). */
export function minorToDecimalInput(minor: number, exponent: number): string {
  const safeMinor = Number.isSafeInteger(minor) && minor >= 0 ? minor : 0;
  if (exponent <= 0) {
    return String(safeMinor);
  }
  const digits = String(safeMinor).padStart(exponent + 1, '0');
  return `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
}

/** Parses a plain decimal currency string into integer minor units without floating-point drift. */
export function parseDecimalToMinor(
  raw: string,
  exponent: number,
  maxMinor = Number.MAX_SAFE_INTEGER,
): number | null {
  const cleaned = raw.trim().replace(/,/g, '');
  if (cleaned.length === 0) {
    return null;
  }

  if (exponent <= 0) {
    if (!/^\d+$/.test(cleaned)) {
      return null;
    }
    const value = Number(cleaned);
    return Number.isSafeInteger(value) && value >= 0 && value <= maxMinor ? value : null;
  }

  const match = /^(\d+)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) {
    return null;
  }

  const wholePart = match[1];
  const fractionPart = match[2] ?? '';
  if (fractionPart.length > exponent) {
    return null;
  }

  const combined = `${wholePart}${fractionPart.padEnd(exponent, '0')}`;
  const value = Number(combined);
  return Number.isSafeInteger(value) && value >= 0 && value <= maxMinor ? value : null;
}
