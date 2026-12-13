// The only way Claude Code (or anyone) changes the real database in Phase 5C.
//
//   node --env-file=.env.local scripts/db-edit.mjs docs/db-edits/001-name.json            (dry run)
//   node --env-file=.env.local scripts/db-edit.mjs docs/db-edits/001-name.json --apply --confirm <plan id>
//   (a batch whose name has AFTER-DEPLOY in it also needs --deployed, said only once the new code is live)
//   node --env-file=.env.local scripts/db-edit.mjs --rollback backups/db-edits/<time>.json [--apply --confirm <id>]
//   node --env-file=.env.local scripts/db-edit.mjs --migrate docs/migrations/<file>.sql [--apply --confirm <id>]
//
// A dry run is the default: it prints the changes, saves them to reports/db-edits/NNN.md and
// writes nothing. Writing needs --apply and the plan id that the dry run printed (the owner types
// "yes" for that plan; at a terminal the script asks for it itself). The rules are in
// scripts/lib/db-safe.mjs.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import {
  addedColumns, applyPlan, applyRollback, checkMigration, planBatch, planRollback, renderDiff,
  rollbackPathOf, runMigration, validateBatch,
} from './lib/db-safe.mjs';

function parseArgs(argv) {
  const out = { apply: false, confirm: null, file: null, mode: 'batch', deployed: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--apply') out.apply = true;
    else if (arg === '--deployed') out.deployed = true;
    else if (arg === '--confirm') out.confirm = argv[++i] ?? null;
    else if (arg === '--rollback') { out.mode = 'rollback'; out.file = argv[++i] ?? null; }
    else if (arg === '--migrate') { out.mode = 'migrate'; out.file = argv[++i] ?? null; }
    else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}.`);
    else if (!out.file) out.file = arg;
    else throw new Error('Only one file at a time.');
  }
  if (!out.file) throw new Error('Name a batch file, or use --rollback <file> or --migrate <file>.');
  return out;
}

// `deps` lets the tests run this without a terminal or a real database
export async function run(argv, deps = {}) {
  const {
    connect = async () => (await import('./lib/db-connect.mjs')).connect(),
    out = (line) => console.log(line),
    root = process.cwd(),
    ask = null,
    now = new Date(),
    nowMs = Date.now(),
  } = deps;
  const args = parseArgs(argv);
  const file = path.resolve(root, args.file);
  if (!fs.existsSync(file)) throw new Error(`The file ${args.file} does not exist.`);
  const reportDir = path.join(root, 'reports', 'db-edits');
  const backupDir = path.join(root, 'backups', 'db-edits');

  // A typed "yes" at a terminal counts as the plan id that was just shown
  const confirmation = async (planId) => {
    if (args.confirm) return args.confirm;
    if (ask) return (await ask('Type yes to write these changes: ')).trim().toLowerCase() === 'yes' ? planId : null;
    return null;
  };

  if (args.mode === 'migrate') {
    const sql = fs.readFileSync(file, 'utf8');
    if (/roles-audit-stats/i.test(path.basename(file))) throw new Error('This is the Phase 5A roles migration. It is never run by this tool: the owner runs it after the deploy.');
    const { problems, statements } = checkMigration(sql);
    out(`--- ${args.file} ---\n${sql}\n--- end of file ---`);
    if (problems.length) throw new Error(`This file is refused:\n  ${problems.join('\n  ')}`);
    const rollback = rollbackPathOf(args.file);
    if (!fs.existsSync(path.resolve(root, rollback))) throw new Error(`There is no rollback file (${rollback}). Write it first.`);
    const planId = crypto.createHash('sha256').update(sql).digest('hex').slice(0, 12);
    out(`Statements: ${statements.length}. Adds: ${addedColumns(statements).join(', ') || 'nothing new'}.`);
    out(`Rollback file: ${rollback}`);
    out(`Plan id: ${planId}`);
    if (!args.apply) { out('Dry run: nothing was written. Add --apply --confirm <plan id> after the owner has said yes.'); return { applied: false, planId }; }
    if ((await confirmation(planId)) !== planId) throw new Error('Not confirmed; nothing was written.');
    const db = await connect();
    try {
      for (const step of await runMigration(db, statements)) out(`  ${step.result}: ${step.statement}`);
    } finally {
      await db.close();
    }
    out('Done. Redeploy (or restart) the site so it notices new columns.');
    return { applied: true, planId };
  }

  // a dry run connects read-only: the server itself would refuse a write
  const db = await connect({ readOnly: !args.apply });
  try {
    if (args.mode === 'rollback') {
      const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
      const plan = await planRollback(db, backup);
      const text = renderDiff(plan, { title: `Rollback of ${path.basename(file)}`, full: true });
      fs.mkdirSync(reportDir, { recursive: true });
      fs.writeFileSync(path.join(reportDir, `rollback-${path.basename(file, '.json')}.md`), text);
      out(renderDiff(plan, { title: `Rollback of ${path.basename(file)}` }));
      for (const problem of plan.problems) out(`PROBLEM: ${problem}`);
      if (!args.apply) { out('Dry run: nothing was written.'); return { applied: false, planId: plan.planId }; }
      if ((await confirmation(plan.planId)) !== plan.planId) throw new Error('Not confirmed; nothing was written.');
      const done = await applyRollback(db, plan, { confirm: plan.planId });
      out(`Rolled back ${done.rows} row${done.rows === 1 ? '' : 's'}.`);
      return { applied: true, planId: plan.planId };
    }

    if (args.apply && /after-deploy/i.test(path.basename(file)) && !args.deployed) {
      throw new Error('This batch is marked AFTER DEPLOY: it depends on code that must be live first. Add --deployed only after the owner says the deploy is done.');
    }
    const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
    const { errors, entries } = validateBatch(batch);
    if (errors.length) throw new Error(`The batch is refused:\n  ${errors.join('\n  ')}`);
    const plan = await planBatch(db, entries);
    const number = path.basename(file).match(/^(\d+)/)?.[1] ?? path.basename(file, '.json');
    const text = renderDiff(plan, { title: `Database edit ${path.basename(file)}`, full: true });
    fs.mkdirSync(reportDir, { recursive: true });
    fs.writeFileSync(path.join(reportDir, `${number}.md`), text);
    out(renderDiff(plan, { title: `Database edit ${path.basename(file)}` }));
    out(`Full diff saved to reports/db-edits/${number}.md`);
    for (const problem of plan.problems) out(`PROBLEM: ${problem}`);
    if (plan.problems.length) throw new Error('The plan has problems; nothing was written.');
    if (!args.apply) { out(`Dry run: nothing was written. After the owner says yes: --apply --confirm ${plan.planId}`); return { applied: false, planId: plan.planId }; }
    if ((await confirmation(plan.planId)) !== plan.planId) throw new Error('Not confirmed; nothing was written.');
    const done = await applyPlan(db, plan, { confirm: plan.planId, backupDir, name: path.basename(file), now, nowMs });
    out(`Wrote ${done.rows} row${done.rows === 1 ? '' : 's'}. Old values saved to ${path.relative(root, done.backupFile).replace(/\\/g, '/')}`);
    out(`To undo: node --env-file=.env.local scripts/db-edit.mjs --rollback ${path.relative(root, done.backupFile).replace(/\\/g, '/')}`);
    return { applied: true, planId: plan.planId, backupFile: done.backupFile };
  } finally {
    await db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { safeMessage } = await import('./lib/db-connect.mjs');
  const rl = process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
  try {
    await run(process.argv.slice(2), { ask: rl ? (q) => rl.question(q) : null });
  } catch (error) {
    console.error(`STOPPED: ${safeMessage(error)}`);
    process.exitCode = 1;
  } finally {
    rl?.close();
  }
}
