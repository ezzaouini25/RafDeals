// Static check for the admin API and pages.
//
// Every exported HTTP handler in app/api/admin/**/route.ts must check the signed-in account,
// and return early when the check fails, BEFORE it touches the database or file storage.
// The permission it asks for must be the one in NEEDS below. Every admin page must have its
// own entry in lib/admin-access.ts.
//
// Usage:  node scripts/check-admin-auth.mjs [project-dir]
// Exit code 0 = everything passes, 1 = at least one problem.

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// 'public' = no session needed, 'any' = any signed-in account, otherwise the permission.
// One string covers every method of the route; an object names them one by one.
const CONTENT = { GET: 'content.read', POST: 'content.create', PUT: 'content.edit_own_draft', DELETE: 'content.publish' };
const TAXONOMY = { GET: 'content.read', POST: 'categories.manage', PUT: 'categories.manage', DELETE: 'categories.manage' };
const NEEDS = {
  'auth/login': 'public',
  'auth/logout': 'any',
  'auth/me': 'any',

  'ads': 'site.manage',
  'advertisements': 'site.manage',
  'counters': 'site.manage',
  'header-scripts': 'site.manage',
  'legal-pages': 'site.manage',
  'legal-pages/cleanup-images': 'site.manage',
  'sponsors': 'site.manage',

  'users': { GET: 'editors.manage', POST: 'editors.manage', PUT: 'editors.manage', PATCH: 'editors.manage', DELETE: 'admins.manage' },

  'members': 'moderation.manage',
  'members/action': 'moderation.manage',
  'members/read': 'moderation.manage',
  'notifications': 'moderation.manage',
  'notifications/action': 'moderation.manage',
  'notifications/read': 'moderation.manage',
  'reviews': 'moderation.manage',
  'testimonials': 'moderation.manage',
  'testimonials/proof': 'moderation.manage',
  'suspend': 'blocks.manage',

  'articles': CONTENT,
  'articles/edit': CONTENT,
  'articles/new': CONTENT,
  'deals': CONTENT,
  'deals/edit': CONTENT,
  'offers': CONTENT,
  'offers/edit': CONTENT,
  'offers/new': CONTENT,
  'authors': TAXONOMY,
  'categories': TAXONOMY,

  'contacts': 'contacts.manage',
  'contacts/read': 'contacts.manage',
  'subscriptions': 'subscribers.manage',
  'subscriptions/notifications': 'subscribers.manage',
  'subscriptions/read': 'subscribers.manage',

  'review-queue': 'content.publish',
  'activity': 'activity.read',
  'dashboard': 'dashboard.own',
  'stats': 'dashboard.full',
  'media': 'media.upload',
  'media/delete': 'media.delete',
  'upload': 'media.upload',
  'settings': 'account.own',
};

const HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const root = path.resolve(process.argv[2] ?? '.');
const apiDir = path.join(root, 'app', 'api', 'admin');

function findRoutes(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return findRoutes(full);
    return /^route\.(ts|tsx|js)$/.test(entry.name) ? [full] : [];
  });
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

// Strips await, parentheses, "as X" and "!" around an expression.
function unwrap(expr) {
  while (
    expr &&
    (ts.isAwaitExpression(expr) || ts.isParenthesizedExpression(expr) ||
      ts.isAsExpression(expr) || ts.isNonNullExpression(expr))
  ) {
    expr = expr.expression;
  }
  return expr;
}

const callName = (expr) =>
  expr && ts.isCallExpression(expr) && ts.isIdentifier(expr.expression) ? expr.expression.text : null;

// The checks themselves, and modules that hold only rules, are not data access
// (safe-error only turns an error into a log label or a sentence)
const NOT_DATA = ['@/lib/admin-auth', '@/lib/admin-guard', '@/lib/permissions', '@/lib/safe-error'];
const isDataModule = (spec) =>
  !NOT_DATA.includes(spec) &&
  (spec.startsWith('@/lib/') || spec.startsWith('.') || spec === '@vercel/blob' || spec.startsWith('mysql2'));

function touchesData(node, dataNames) {
  let hit = false;
  walk(node, (n) => {
    if (ts.isIdentifier(n) && dataNames.has(n.text)) {
      const p = n.parent;
      const isPropertyName =
        p && (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p)) && p.name === n;
      if (!isPropertyName) hit = true;
    }
    if (ts.isCallExpression(n)) {
      const isImport = n.expression.kind === ts.SyntaxKind.ImportKeyword || callName(n) === 'require';
      const arg = n.arguments[0];
      if (isImport && arg && ts.isStringLiteral(arg) && isDataModule(arg.text)) hit = true;
    }
  });
  return hit;
}

// Names that mean "database or storage access" inside this file.
function findDataNames(sourceFile) {
  const names = new Set();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !isDataModule(statement.moduleSpecifier.text)) continue;
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    if (clause.name) names.add(clause.name.text);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) names.add(bindings.name.text);
    else bindings?.elements.forEach((e) => !e.isTypeOnly && names.add(e.name.text));
  }
  // Local helpers that use those names count as data access too.
  let grew = true;
  while (grew) {
    grew = false;
    for (const statement of sourceFile.statements) {
      if (
        ts.isFunctionDeclaration(statement) && statement.name &&
        !HTTP_METHODS.has(statement.name.text) && !names.has(statement.name.text) &&
        touchesData(statement.body, names)
      ) {
        names.add(statement.name.text);
        grew = true;
      }
    }
  }
  return names;
}

// Functions whose result proves who is signed in. requirePermission and currentAdmin read the
// account from the database; verifySessionToken only reads the cookie, so it is enough only
// where a route is open to "any" signed-in account.
function findSessionSources(sourceFile) {
  const sources = new Map([['requirePermission', 'helper'], ['currentAdmin', 'helper'], ['verifySessionToken', 'user']]);
  for (const statement of sourceFile.statements) {
    if (!ts.isFunctionDeclaration(statement) || !statement.name) continue;
    if (HTTP_METHODS.has(statement.name.text)) continue;
    walk(statement.body, (n) => {
      if (ts.isReturnStatement(n) && callName(unwrap(n.expression)) === 'verifySessionToken') {
        sources.set(statement.name.text, 'user');
      }
    });
  }
  return sources;
}

const alwaysReturns = (statement) =>
  ts.isReturnStatement(statement) ||
  (ts.isBlock(statement) && statement.statements.length > 0 &&
    ts.isReturnStatement(statement.statements[statement.statements.length - 1]));

function orParts(expr) {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    return [...orParts(expr.left), ...orParts(expr.right)];
  }
  return [expr];
}

const compact = (node) => node.getText().replace(/\s+/g, '').replace(/["`]/g, "'");

// Returns { grants } when the handler is guarded, or { problem }.
function analyse(handler, dataNames, sources) {
  const queue = [...handler.body.statements];
  let session = null;
  let grants = null;

  while (queue.length > 0) {
    const statement = queue.shift();

    if (!grants && ts.isTryStatement(statement)) {
      const other = [statement.catchClause, statement.finallyBlock].filter(Boolean);
      if (other.some((n) => touchesData(n, dataNames))) {
        return { problem: 'catch/finally can reach data without a session check' };
      }
      queue.unshift(...statement.tryBlock.statements);
      continue;
    }

    if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        const call = unwrap(decl.initializer);
        const name = callName(call);
        const kind = sources.get(name);
        if (kind) {
          const arg = call.arguments[0];
          const permission = name === 'requirePermission' && arg && ts.isStringLiteral(arg) ? arg.text : 'any';
          session = { name: decl.name.getText(), kind, permission };
        }
      }
    } else if (ts.isExpressionStatement(statement) && sources.has(callName(unwrap(statement.expression)))) {
      return { problem: 'session check result is ignored' };
    } else if (session && ts.isIfStatement(statement) && alwaysReturns(statement.thenStatement)) {
      const parts = orParts(statement.expression).map(compact);
      const failure = session.kind === 'helper' ? `!${session.name}.ok` : `!${session.name}`;
      if (parts.includes(failure)) {
        grants = session.permission;
        break;
      }
    }
    if (touchesData(statement, dataNames)) return { problem: 'reaches data before the session check' };
  }

  if (grants) return { grants };
  return { problem: session ? 'session check result is not enforced' : 'no session check' };
}

const results = [];
const seen = new Set();

for (const file of findRoutes(apiDir).sort()) {
  const route = path.relative(apiDir, path.dirname(file)).split(path.sep).join('/');
  seen.add(route);
  const sourceFile = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const dataNames = findDataNames(sourceFile);
  const sources = findSessionSources(sourceFile);
  const needs = NEEDS[route];

  for (const statement of sourceFile.statements) {
    const exported = ts.canHaveModifiers(statement) &&
      ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      results.push({ route, method: '?', problem: 'cannot analyse this export form' });
      continue;
    }
    if (!exported) continue;
    if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (HTTP_METHODS.has(decl.name.getText())) {
          results.push({ route, method: decl.name.getText(), problem: 'cannot analyse "export const" handler' });
        }
      }
      continue;
    }
    if (!ts.isFunctionDeclaration(statement) || !HTTP_METHODS.has(statement.name?.text)) continue;

    const method = statement.name.text;
    const expected = typeof needs === 'object' ? needs[method] : needs;
    if (!expected) {
      results.push({ route, method, problem: 'route or method is not listed in NEEDS' });
    } else if (expected === 'public') {
      results.push({ route, method, expected, grants: 'public' });
    } else {
      const outcome = analyse(statement, dataNames, sources);
      if (outcome.grants && outcome.grants !== expected) {
        results.push({ route, method, expected, problem: `asks for "${outcome.grants}"` });
      } else {
        results.push({ route, method, expected, ...outcome });
      }
    }
  }
}

for (const route of Object.keys(NEEDS)) {
  if (!seen.has(route)) results.push({ route, method: '-', problem: 'listed in NEEDS but the file is missing' });
}

// Every admin page names its permission, so a new page is not left to the owner-only default
const access = fs.readFileSync(path.join(root, 'lib', 'admin-access.ts'), 'utf8');
const listed = new Set(
  [...(access.match(/const PAGES[^{]*\{([\s\S]*?)\n\};/)?.[1] ?? '').matchAll(/^\s*'?([\w-]*)'?:/gm)].map((m) => m[1]),
);
const pageDir = path.join(root, 'app', 'admin');
const sections = ['', ...fs.readdirSync(pageDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)];
const unlisted = sections.filter((section) => section !== 'login' && !listed.has(section));
for (const section of unlisted) results.push({ route: `page /admin/${section}`, method: '-', problem: 'page has no entry in lib/admin-access.ts' });

console.log('RESULT  ROUTE (/api/admin/...)        METHOD  PERMISSION              DETAIL');
for (const r of results) {
  console.log(
    [
      (r.problem ? 'FAIL' : 'PASS').padEnd(7),
      r.route.padEnd(29),
      r.method.padEnd(7),
      (r.expected ?? '-').padEnd(23),
      r.problem ?? (r.expected === 'public' ? 'public by design' : 'checked before any data access'),
    ].join(' '),
  );
}

const failed = results.filter((r) => r.problem);
console.log(
  `\n${seen.size} route files, ${results.length} handlers, ` +
    `${results.length - failed.length} passed, ${failed.length} failed. ` +
    `${sections.length - 1 - unlisted.length} admin page sections listed.`,
);
process.exit(failed.length > 0 ? 1 : 0);
