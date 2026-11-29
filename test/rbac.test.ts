import assert from 'node:assert/strict';
import test from 'node:test';
import { can } from '../src/lib/rbac/can.js';

test('can(): exact, wildcard, superadmin and denial', () => {
  const support = { roles: ['support'], permissions: ['pay.refund', 'wallet.*'] };
  assert.equal(can(support, 'pay.refund'), true);
  assert.equal(can(support, 'wallet.credit'), true);
  assert.equal(can(support, 'pay.payout'), false);
  assert.equal(can({ roles: ['superadmin'], permissions: [] }, 'anything.at.all'), true);
  assert.equal(can({ roles: [], permissions: [] }, 'pay.refund'), false);
});
