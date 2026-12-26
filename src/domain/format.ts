export function formatPEN(
  amount: number,
  options?: { signed?: boolean; noSymbol?: boolean; decimals?: number },
): string {
  const decimals = options?.decimals ?? 2;
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  const sign = amount < 0 ? "-" : options?.signed && amount > 0 ? "+" : "";
  if (options?.noSymbol) {
    return `${sign}${formatted}`;
  }
  return `${sign}S/ ${formatted}`;
}

export function formatCentsPEN(
  cents: number,
  options?: { signed?: boolean; noSymbol?: boolean },
): string {
  return formatPEN(cents / 100, options);
}

export function formatPct(decimalRate: number, decimals = 2): string {
  return `${(decimalRate * 100).toFixed(decimals)}%`;
}
