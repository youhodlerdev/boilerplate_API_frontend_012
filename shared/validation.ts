// Pure validation primitives shared by browser forms and the BFF.
export const decimalPattern = /^(0|[1-9]\d{0,29})(\.\d{1,18})?$/;
export function decimalUnits(value: string): bigint | null {
  if (!decimalPattern.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 10n ** 18n + BigInt(fraction.padEnd(18, "0"));
}
export function validIban(value: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value)) return false;
  const reordered = value.slice(4) + value.slice(0, 4);
  let remainder = 0;
  for (const char of reordered) {
    const digits = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits)
      remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}
export const bicPattern = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
