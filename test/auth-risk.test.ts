import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreLoginRisk } from '../src/lib/auth/risk.js';

test('scores first sign-ins without flagging them by themselves', () => {
  const risk = scoreLoginRisk({
    emailVerified: true,
    ipAddress: '203.0.113.1',
    deviceName: 'Chrome on Android',
    history: [],
    recentFailedAttempts: 0,
    sharedIpAccounts: 0,
    sharedDeviceAccounts: 0,
  });

  assert.equal(risk.score, 10);
  assert.equal(risk.flagged, false);
  assert.deepEqual(risk.signals.map((signal) => signal.code), ['first_login']);
});

test('flags accumulated suspicious sign-in signals', () => {
  const risk = scoreLoginRisk({
    emailVerified: false,
    ipAddress: '203.0.113.2',
    deviceName: 'Firefox on Windows',
    history: [{ ipAddress: '203.0.113.1', deviceName: 'Chrome on Android' }],
    recentFailedAttempts: 5,
    sharedIpAccounts: 2,
    sharedDeviceAccounts: 3,
  });

  assert.equal(risk.score, 100);
  assert.equal(risk.flagged, true);
  assert.deepEqual(risk.signals.map((signal) => signal.code), [
    'new_ip',
    'new_device',
    'failed_burst',
    'shared_ip',
    'shared_device',
    'unverified_email',
  ]);
});

test('does not treat an unknown device label as a new device', () => {
  const risk = scoreLoginRisk({
    emailVerified: true,
    ipAddress: '203.0.113.1',
    deviceName: 'Unknown device',
    history: [{ ipAddress: '203.0.113.1', deviceName: 'Unknown device' }],
    recentFailedAttempts: 0,
    sharedIpAccounts: 0,
    sharedDeviceAccounts: 0,
  });

  assert.equal(risk.score, 0);
  assert.equal(risk.flagged, false);
});
