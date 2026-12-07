/** "134,50" / "134.50" / "1.234,50" / "134 kr." → øre; null when it is not an amount. */
export function parseKroner(text: string): number | null {
  const clean = text
    .replace(/\s|kr\.?/gi, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** øre → "134,50" for an input field. */
export const kroner = (ore: number) => (ore / 100).toFixed(2).replace('.', ',');
