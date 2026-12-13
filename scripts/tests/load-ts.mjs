// Loads a TypeScript file of this project into a test, with chosen imports replaced by fakes.
// It needs no test framework or extra package: it uses the project's own TypeScript.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const nodeRequire = createRequire(path.join(root, 'package.json'));

// These reach the database or file storage. A test must always replace them,
// so that no test can read or write real data by accident.
const MUST_BE_FAKED = ['@/lib/db', '@/lib/mysql', '@vercel/blob', 'mysql2', 'mysql2/promise'];
const NEVER_LOADED = ['db.ts', 'mysql.ts'].map((name) => path.join(root, 'lib', name));

function sourceFile(base) {
  const found = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
  if (!found) throw new Error(`Cannot find module ${base}`);
  return found;
}

export function loadTs(file, fakes = {}) {
  const loaded = new Map();

  function load(absolute) {
    if (loaded.has(absolute)) return loaded.get(absolute).exports;
    if (NEVER_LOADED.includes(absolute)) throw new Error(`Test must fake the import of ${absolute}`);

    const target = { exports: {} };
    loaded.set(absolute, target);
    const { outputText } = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
      fileName: absolute,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        jsx: ts.JsxEmit.React,
      },
    });

    const requireFrom = (name) => {
      if (Object.hasOwn(fakes, name)) return fakes[name];
      if (MUST_BE_FAKED.includes(name)) throw new Error(`Test must fake "${name}" (${absolute})`);
      if (name.startsWith('@/')) return load(sourceFile(path.join(root, name.slice(2))));
      if (name.startsWith('.')) return load(sourceFile(path.resolve(path.dirname(absolute), name)));
      return nodeRequire(name);
    };

    new Function('require', 'module', 'exports', outputText)(requireFrom, target, target.exports);
    return target.exports;
  }

  return load(path.resolve(root, file));
}
