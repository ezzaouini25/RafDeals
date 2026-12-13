// Who may do what. Nothing here reads the database, the request or the environment.

export const ROLES = ['owner', 'admin', 'editor'] as const;
export type Role = (typeof ROLES)[number];

// false: an editor cannot edit anything, not even their own drafts.
// true: an editor may edit items they created that are still a draft or waiting for review.
// A published or approved item is never editable by an editor.
export const EDITOR_CAN_EDIT_OWN_DRAFTS = false;

export const PERMISSIONS = [
  'account.own', // own profile and password
  'site.manage', // header scripts, counters, legal pages, advertisements, sponsors
  'admins.manage', // admin and owner accounts, anyone's role, deleting accounts
  'editors.manage', // editor accounts: list, create, disable, reset password
  'moderation.manage', // testimonials, reviews, blog comments
  'blocks.manage', // blocked visitors
  'content.read', // offers, deals, articles
  'content.create',
  'content.publish', // edit existing, publish, unpublish, delete, review queue
  'content.edit_own_draft',
  'categories.manage', // categories and authors
  'dashboard.own',
  'dashboard.full',
  'contacts.manage',
  'subscribers.manage',
  'media.upload',
  'media.delete',
  'activity.read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ADMIN_MAY_NOT: Permission[] = ['site.manage', 'admins.manage'];

const EDITOR_MAY: Permission[] = [
  'account.own',
  'content.read',
  'content.create',
  'dashboard.own',
  'media.upload',
  ...(EDITOR_CAN_EDIT_OWN_DRAFTS ? (['content.edit_own_draft'] as const) : []),
];

export function can(role: string, permission: Permission): boolean {
  if (!PERMISSIONS.includes(permission)) return false;
  if (role === 'owner') return true;
  if (role === 'admin') return !ADMIN_MAY_NOT.includes(permission);
  return role === 'editor' && EDITOR_MAY.includes(permission);
}
