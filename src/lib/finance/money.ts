const maximumMinorUnits = Number.MAX_SAFE_INTEGER;

export function currencyFractionDigits(currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

export function parseMinorUnits(input: string, currency: string, allowZero = false) {
  const [whole, fraction = ""] = input.split(".");
  const fractionDigits = currencyFractionDigits(currency);
  if (!/^\d+(?:\.\d+)?$/.test(input) || fraction.length > fractionDigits) return null;
  const amount = Number(whole) * (10 ** fractionDigits) + Number(fraction.padEnd(fractionDigits, "0") || "0");
  if (!Number.isSafeInteger(amount) || amount > maximumMinorUnits || (!allowZero && amount === 0)) return null;
  return amount;
}

export function moneyFromMinor(minor: number, currency: string) {
  const digits = currencyFractionDigits(currency);
  return new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: digits }).format(minor / (10 ** digits));
}
