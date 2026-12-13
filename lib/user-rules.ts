// What one account may do to another. Pure rules; app/api/admin/users does the database work
// and the check that at least one active owner stays.
import { ROLES, can } from './permissions';

export const MIN_PASSWORD_LENGTH = 12;

export interface Actor {
  id: number;
  role: string;
}

export interface Account {
  id: number;
  role: string;
  is_active?: unknown;
  is_blocked?: unknown;
}

// The new values of an edit. A field that is left out stays as it is.
export interface AccountChange {
  role?: string;
  is_active?: boolean;
  is_blocked?: boolean;
  details?: boolean; // name, username or email differ
}

export const passwordError = (password: unknown): string | null =>
  typeof password === 'string' && password.length >= MIN_PASSWORD_LENGTH
    ? null
    : `The password needs at least ${MIN_PASSWORD_LENGTH} characters.`;

// As at sign-in: only an explicit "no" means disabled
export const isActive = (account: Account) => account.is_active !== 0 && account.is_active !== false && !account.is_blocked;
export const isActiveOwner = (account: Account) => account.role === 'owner' && isActive(account);

const ownerLevel = (actor: Actor) => can(actor.role, 'admins.manage');
const mayTouch = (actor: Actor, target: Account) =>
  ownerLevel(actor) || (can(actor.role, 'editors.manage') && target.role === 'editor');

const REFUSED = 'You cannot change this account.';
const OWN_PASSWORD = 'Change your own password in Settings, with your current password.';

// "roles" is the set that may be stored: before the migration it differs from ROLES.
export function createError(actor: Actor, role: string, roles: readonly string[] = ROLES): string | null {
  if (!roles.includes(role)) return 'Choose a role: owner, admin or editor.';
  if (ownerLevel(actor)) return null;
  return can(actor.role, 'editors.manage') && role === 'editor' ? null : 'You can create editor accounts only.';
}

export function changeError(
  actor: Actor,
  target: Account,
  change: AccountChange,
  roles: readonly string[] = ROLES,
): string | null {
  const newRole = change.role !== undefined && change.role !== target.role;
  const stops = change.is_active === false || change.is_blocked === true;
  if (actor.id === target.id) {
    if (newRole) return 'You cannot change your own role.';
    if (stops) return 'You cannot disable your own account.';
  }
  if (!mayTouch(actor, target)) return REFUSED;
  if (newRole && !ownerLevel(actor)) return 'Only the owner can change roles.';
  if (newRole && !roles.includes(change.role!)) return 'Choose a role: owner, admin or editor.';
  if (change.details && !ownerLevel(actor) && actor.id !== target.id) return 'Only the owner can edit account details.';
  return null;
}

export function resetPasswordError(actor: Actor, target: Account): string | null {
  if (actor.id === target.id) return OWN_PASSWORD;
  return mayTouch(actor, target) ? null : REFUSED;
}

export function deleteError(actor: Actor, target: Account): string | null {
  if (actor.id === target.id) return 'You cannot delete your own account.';
  return ownerLevel(actor) ? null : REFUSED;
}

// Does this change take away an active owner? Then another active owner must remain.
export function removesOwner(target: Account, change: AccountChange | 'delete'): boolean {
  if (!isActiveOwner(target)) return false;
  if (change === 'delete') return true;
  return (change.role !== undefined && change.role !== 'owner') || change.is_active === false || change.is_blocked === true;
}
