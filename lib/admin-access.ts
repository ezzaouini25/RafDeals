// Which permission an admin page or API address needs, and how permissions are read before
// the roles migration. Used by middleware.ts (Edge) and by the Node checks: no Node-only
// modules here.
import { can, type Permission } from './permissions';

// What an "editor" account could do before roles existed. It stays that way until the
// migration runs. Before it, an "admin" account can do everything, as an owner can.
const EDITOR_BEFORE_ROLES: Permission[] = [
  'account.own',
  'moderation.manage',
  'content.read',
  'content.create',
  'content.publish',
  'content.edit_own_draft',
  'categories.manage',
  'dashboard.own',
  'dashboard.full',
  'contacts.manage',
  'media.upload',
];

export function allows(role: string, rolesActive: boolean, permission: Permission): boolean {
  if (rolesActive) return can(role, permission);
  if (role === 'admin' || role === 'owner') return can('owner', permission);
  return role === 'editor' && EDITOR_BEFORE_ROLES.includes(permission);
}

// First part of the address after /admin/
const PAGES: Record<string, Permission> = {
  '': 'dashboard.own',
  settings: 'account.own',
  offers: 'content.read',
  deals: 'content.read',
  articles: 'content.read',
  'review-queue': 'content.publish',
  categories: 'categories.manage',
  authors: 'categories.manage',
  users: 'editors.manage',
  activity: 'activity.read',
  testimonials: 'moderation.manage',
  reviews: 'moderation.manage',
  members: 'moderation.manage',
  notifications: 'moderation.manage',
  suspend: 'blocks.manage',
  contacts: 'contacts.manage',
  subscriptions: 'subscribers.manage',
  counters: 'site.manage',
  'header-scripts': 'site.manage',
  'legal-pages': 'site.manage',
  ads: 'site.manage',
  advertisements: 'site.manage',
  sponsors: 'site.manage',
};

// First part of the address after /api/admin/. The least any of its methods needs;
// each handler checks its own permission again.
const APIS: Record<string, Permission> = {
  auth: 'account.own',
  settings: 'account.own',
  dashboard: 'dashboard.own',
  stats: 'dashboard.full',
  offers: 'content.read',
  deals: 'content.read',
  articles: 'content.read',
  categories: 'content.read',
  authors: 'content.read',
  upload: 'media.upload',
  media: 'media.upload',
  'review-queue': 'content.publish',
  users: 'editors.manage',
  activity: 'activity.read',
  testimonials: 'moderation.manage',
  reviews: 'moderation.manage',
  members: 'moderation.manage',
  notifications: 'moderation.manage',
  suspend: 'blocks.manage',
  contacts: 'contacts.manage',
  subscriptions: 'subscribers.manage',
  counters: 'site.manage',
  'header-scripts': 'site.manage',
  'legal-pages': 'site.manage',
  ads: 'site.manage',
  advertisements: 'site.manage',
  sponsors: 'site.manage',
};

// The permission for an address, given as a decoded lower-case path. An admin address that
// is not listed is for the owner only.
export function pathPermission(path: string): Permission {
  const parts = path.split('/').filter(Boolean);
  const api = parts[0] === 'api';
  const [section = '', action] = parts.slice(api ? 2 : 1);
  const table = api ? APIS : PAGES;
  if (api && section === 'media' && action === 'delete') return 'media.delete';
  if (!api && table[section] === 'content.read' && (action === 'new' || action === 'edit')) {
    return action === 'new' ? 'content.create' : 'content.edit_own_draft';
  }
  return Object.hasOwn(table, section) ? table[section] : 'site.manage';
}

export const isListedAdminPage = (section: string) => Object.hasOwn(PAGES, section);
