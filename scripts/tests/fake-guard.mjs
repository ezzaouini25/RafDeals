// A signed-in account for route tests that are about something other than sign-in. It uses
// the real permission rules (lib/admin-access.ts) and skips the cookie and the user row.
import { loadTs } from './load-ts.mjs';

const { allows } = loadTs('lib/admin-access.ts');

export function fakeGuard(role = 'admin', { rolesActive = false, id = 1 } = {}) {
  const user = {
    id,
    role,
    name: role,
    username: role,
    email: `${role}@example.invalid`,
    picture: null,
    rolesActive,
    mustChangePassword: false,
    can: (permission) => allows(role, rolesActive, permission),
  };
  const refused = { ok: false, response: Response.json({ error: 'Forbidden' }, { status: 403 }) };
  return {
    currentAdmin: async () => ({ ok: true, user }),
    requirePermission: async (permission) => (user.can(permission) ? { ok: true, user } : refused),
  };
}
