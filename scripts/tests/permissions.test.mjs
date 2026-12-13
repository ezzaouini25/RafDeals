// Run: node --test scripts/tests/permissions.test.mjs
//
// The role matrix and the account protection rules, as written in the Phase 5A task.

import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

const { PERMISSIONS, ROLES, EDITOR_CAN_EDIT_OWN_DRAFTS, can } = loadTs('lib/permissions.ts');
const rules = loadTs('lib/user-rules.ts');

// permission: [owner, admin, editor]
const MATRIX = {
  'account.own': [1, 1, 1],
  'site.manage': [1, 0, 0],
  'admins.manage': [1, 0, 0],
  'editors.manage': [1, 1, 0],
  'moderation.manage': [1, 1, 0],
  'blocks.manage': [1, 1, 0],
  'content.read': [1, 1, 1],
  'content.create': [1, 1, 1],
  'content.publish': [1, 1, 0],
  'content.edit_own_draft': [1, 1, 0],
  'categories.manage': [1, 1, 0],
  'dashboard.own': [1, 1, 1],
  'dashboard.full': [1, 1, 0],
  'contacts.manage': [1, 1, 0],
  'subscribers.manage': [1, 1, 0],
  'media.upload': [1, 1, 1],
  'media.delete': [1, 1, 0],
  'activity.read': [1, 1, 0],
};

test('every permission has exactly the listed roles', () => {
  assert.deepEqual([...PERMISSIONS].sort(), Object.keys(MATRIX).sort());
  for (const [permission, expected] of Object.entries(MATRIX)) {
    assert.deepEqual(ROLES.map((role) => Number(can(role, permission))), expected, permission);
  }
});

test('an unknown role or permission gets nothing', () => {
  for (const role of ['user', '', 'Owner', undefined, null]) {
    for (const permission of PERMISSIONS) assert.equal(can(role, permission), false, `${role} ${permission}`);
  }
  assert.equal(can('owner', 'everything'), false);
});

test('editing own drafts is off by default', () => {
  assert.equal(EDITOR_CAN_EDIT_OWN_DRAFTS, false);
});

const owner = { id: 1, role: 'owner' };
const admin = { id: 2, role: 'admin' };
const editor = { id: 3, role: 'editor' };
const account = (id, role) => ({ id, role, is_active: 1, is_blocked: 0 });

test('nobody changes their own role or disables or deletes themselves', () => {
  for (const actor of [owner, admin, editor]) {
    const self = account(actor.id, actor.role);
    assert.match(rules.changeError(actor, self, { role: 'admin' === actor.role ? 'owner' : 'admin' }), /own role/);
    assert.match(rules.changeError(actor, self, { is_active: false }), /own account/);
    assert.match(rules.deleteError(actor, self), /own account/);
    assert.match(rules.resetPasswordError(actor, self), /Settings/);
  }
});

test('an admin handles editors only', () => {
  for (const target of [account(1, 'owner'), account(9, 'admin'), account(8, 'user')]) {
    assert.ok(rules.changeError(admin, target, { is_active: false }), target.role);
    assert.ok(rules.changeError(admin, target, { is_active: true }), target.role);
    assert.ok(rules.resetPasswordError(admin, target), target.role);
    assert.ok(rules.deleteError(admin, target), target.role);
  }
  const other = account(10, 'editor');
  assert.equal(rules.createError(admin, 'editor'), null);
  assert.ok(rules.createError(admin, 'admin'));
  assert.ok(rules.createError(admin, 'owner'));
  assert.equal(rules.changeError(admin, other, { is_active: false }), null);
  assert.equal(rules.resetPasswordError(admin, other), null);
  assert.ok(rules.changeError(admin, other, { role: 'admin' }), 'only the owner changes roles');
  assert.ok(rules.changeError(admin, other, { details: true }));
  assert.ok(rules.deleteError(admin, other), 'deleting is not in the admin column');
});

test('an editor handles no account', () => {
  const other = account(10, 'editor');
  assert.ok(rules.createError(editor, 'editor'));
  assert.ok(rules.changeError(editor, other, { is_active: false }));
  assert.ok(rules.resetPasswordError(editor, other));
  assert.ok(rules.deleteError(editor, other));
});

test('the owner handles every other account, with known roles only', () => {
  for (const role of ROLES) assert.equal(rules.createError(owner, role), null);
  assert.ok(rules.createError(owner, 'user'));
  const other = account(9, 'admin');
  assert.equal(rules.changeError(owner, other, { role: 'editor', details: true, is_active: false }), null);
  assert.ok(rules.changeError(owner, other, { role: 'root' }));
  assert.equal(rules.deleteError(owner, other), null);
});

test('taking away an active owner is recognised', () => {
  const target = account(5, 'owner');
  for (const change of ['delete', { role: 'admin' }, { is_active: false }, { is_blocked: true }]) {
    assert.equal(rules.removesOwner(target, change), true, JSON.stringify(change));
  }
  assert.equal(rules.removesOwner(target, { role: 'owner', is_active: true }), false);
  assert.equal(rules.removesOwner({ ...target, is_active: 0 }, 'delete'), false);
  assert.equal(rules.removesOwner(account(6, 'admin'), 'delete'), false);
});

test('a password needs 12 characters', () => {
  assert.ok(rules.passwordError('elevenchars'));
  assert.ok(rules.passwordError(undefined));
  assert.equal(rules.passwordError('twelve chars'), null);
});
