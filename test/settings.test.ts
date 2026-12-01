import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decodeSettingValue,
  encodeSettingValue,
  settingDefinitions,
  settingRules,
} from '../src/lib/admin/settings.js';
import { Validator } from '../src/lib/core/validation/Validator.js';

test('settings validation only exposes whitelisted keys', async () => {
  const rules = settingRules();
  assert.deepEqual(Object.keys(rules).sort(), [
    'email_verification_required',
    'maintenance_mode',
    'registration_enabled',
    'support_email',
  ]);

  const changes = await Validator.validate(
    { registration_enabled: false, email_verification_required: true, unknown_setting: true },
    rules,
  );
  assert.deepEqual(changes, { registration_enabled: false, email_verification_required: true });
});

test('email verification is disabled by default and can be enabled in settings', async () => {
  assert.equal(settingDefinitions.email_verification_required.default, false);
  const changes = await Validator.validate({ email_verification_required: true }, settingRules());
  assert.deepEqual(changes, { email_verification_required: true });
});

test('settings validation accepts a blank support email to clear it', async () => {
  const changes = await Validator.validate({ support_email: '' }, settingRules());
  assert.deepEqual(changes, { support_email: '' });
});

test('string setting values round-trip through JSON columns', () => {
  assert.equal(encodeSettingValue(''), '""');
  assert.equal(decodeSettingValue('support_email', encodeSettingValue('')), '');
  assert.equal(
    decodeSettingValue('support_email', encodeSettingValue('admin@example.test')),
    'admin@example.test',
  );
  assert.equal(decodeSettingValue('support_email', 'admin@example.test'), 'admin@example.test');
  assert.equal(decodeSettingValue('registration_enabled', 'true'), true);
});

test('settings validation rejects malformed support email and boolean values', async () => {
  await assert.rejects(
    Validator.validate({ support_email: 'not-an-email' }, settingRules()),
    /Validation failed/,
  );
  await assert.rejects(
    Validator.validate({ maintenance_mode: 'enabled' }, settingRules()),
    /Validation failed/,
  );
});
