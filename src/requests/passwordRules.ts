import type { RuleDefinition } from '../lib/core/validation/types.js';

/** Shared password rules. bcrypt silently ignores bytes past 72, so reject them instead. */
export const passwordRules = (...extra: RuleDefinition[]): RuleDefinition[] => [
  'required',
  'string',
  'min:8',
  (value) =>
    typeof value !== 'string' || Buffer.byteLength(value, 'utf8') <= 72
      || 'Password must be no more than 72 bytes.',
  ...extra,
];
