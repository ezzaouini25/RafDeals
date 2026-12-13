// The admin menu, for the sidebar and the mobile drawer. An entry shows when the account
// holds its permission; the server checks every page and request again.
import {
  LayoutDashboard,
  Boxes,
  ShoppingCart,
  FileText,
  ClipboardCheck,
  Users,
  History,
  MessageSquare,
  MessageCircle,
  Megaphone,
  Handshake,
} from 'lucide-react';
import { pathPermission } from '@/lib/admin-access';
import type { Permission } from '@/lib/permissions';

const ITEMS = [
  { title: 'Dashboard', href: '/admin', icon: LayoutDashboard },
  { title: 'Offers', href: '/admin/offers', icon: Boxes },
  { title: 'Deals', href: '/admin/deals', icon: ShoppingCart },
  { title: 'Articles', href: '/admin/articles', icon: FileText },
  { title: 'Review queue', href: '/admin/review-queue', icon: ClipboardCheck, fromRoles: true },
  { title: 'Users', href: '/admin/users', icon: Users },
  { title: 'Activity', href: '/admin/activity', icon: History, fromRoles: true },
  { title: 'Contacts', href: '/admin/contacts', icon: MessageSquare },
  { title: 'Members Area', href: '/admin/members', icon: MessageCircle },
  { title: 'Advertisements', href: '/admin/advertisements', icon: Megaphone },
  { title: 'Sponsors', href: '/admin/sponsors', icon: Handshake },
];

export interface MenuAccount {
  role: string;
  rolesActive: boolean;
  can: (permission: Permission) => boolean;
}

export function menuItems({ role, rolesActive, can }: MenuAccount) {
  return ITEMS.filter(
    (item) => can(pathPermission(item.href)) && (!item.fromRoles || rolesActive || role !== 'editor'),
  ).map((item) => {
    const need = pathPermission(item.href);
    // The small tag next to entries that not everyone sees
    const tag = need === 'site.manage' ? (rolesActive ? 'OWNER' : 'ADMIN') : need === 'editors.manage' ? 'ADMIN' : '';
    return { ...item, tag };
  });
}
