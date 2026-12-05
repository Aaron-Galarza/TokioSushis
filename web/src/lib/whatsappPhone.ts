import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { normalizePhone } from './phone';

/** Converts stored local numbers and international numbers to WhatsApp's dialling format. */
export function toWhatsAppPhone(value: string): string | null {
  if (typeof value !== 'string') return null;
  const digits = normalizePhone(value);
  if (!digits) return null;
  const explicitInternational = /^(?:\+|00)/.test(value.trim());
  // Existing orders use Argentine national numbers, including 0/15 dialling prefixes.
  // International numbers without + are also stored by the checkout.
  const national = !explicitInternational && (
    /^0?[123]\d{9}$/.test(digits) ||
    /^9[123]\d{9}$/.test(digits) ||
    // Domestic 15 adds exactly two digits (plus an optional leading 0).
    // Without the length check, e.g. a US +1 215... stored without + is misread.
    (/^0?[123]\d{1,3}15\d{6,8}$/.test(digits) &&
      (digits.length === (digits.startsWith('0') ? 13 : 12)))
  );
  const parsed = national
    ? parsePhoneNumberFromString(value.trim(), { defaultCountry: 'AR', extract: false })
    : parsePhoneNumberFromString(`+${digits}`, { extract: false });
  if (!parsed?.isPossible()) return null;
  if (parsed.countryCallingCode === '54') {
    const number = String(parsed.nationalNumber);
    if (number.length === 10) return `549${number}`;
    if (number.length === 11 && number.startsWith('9')) return `54${number}`;
    return null;
  }
  return parsed.number.slice(1);
}
