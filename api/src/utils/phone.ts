export function normalizePhone(value: string): string | null {
  const input = value.trim();
  if (!input || input.length > 40 || !/^\+?[\d\s().-]+$/.test(input)) return null;
  const digits = input.replace(/\D/g, '').replace(/^00/, '');
  if (!/^\d{7,15}$/.test(digits) || /^(\d)\1+$/.test(digits)) return null;
  return digits;
}
