export interface Tier2IdType {
  label: string;
  pattern: RegExp;
  hint: string;
}

export const TIER2_ID_TYPES: Record<string, Tier2IdType> = {
  nin: { label: 'National Identity Number (NIN)', pattern: /^\d{11}$/, hint: 'NIN must be 11 digits.' },
  passport: { label: 'International Passport', pattern: /^[A-Z0-9]{6,9}$/, hint: 'Passport number must be 6 to 9 letters or digits.' },
  drivers_license: { label: "Driver's Licence", pattern: /^[A-Z0-9]{8,20}$/, hint: "Driver's licence number must be 8 to 20 letters or digits." },
  voters_card: { label: "Voter's Card", pattern: /^[A-Z0-9]{9,19}$/, hint: "Voter's card number must be 9 to 19 letters or digits." },
};

export const ADDRESS_PROOF_TYPES = ['utility_bill', 'bank_statement', 'tenancy_agreement'] as const;

export const normalizeId = (value: string): string => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function validateTier2Id(type: string, number: string): string | null {
  const spec = Object.hasOwn(TIER2_ID_TYPES, type) ? TIER2_ID_TYPES[type] : undefined;
  if (!spec) return 'Unsupported ID type.';
  return spec.pattern.test(normalizeId(number)) ? null : spec.hint;
}

export function maskId(number: string): string {
  const id = normalizeId(number);
  return `${'*'.repeat(Math.max(0, id.length - 4))}${id.slice(-4)}`;
}
