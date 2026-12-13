// Run: node --test scripts/tests/db-ssl.test.mjs
//
// TLS settings of the database connection (SEC-10). Nothing connects here.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { loadTs, root } from './load-ts.mjs';

const { buildSslOptions } = loadTs('lib/db-ssl.ts');

const PEM = '-----BEGIN CERTIFICATE-----\nZmFrZQ==\n-----END CERTIFICATE-----\n';
const FILE = Buffer.from('-----BEGIN CERTIFICATE-----\nZmlsZQ==\n-----END CERTIFICATE-----\n');
const noFile = () => null;
const withFile = () => FILE;

let warnings = [];
const realWarn = console.warn;
beforeEach(() => {
  warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
});
afterEach(() => (console.warn = realWarn));

test('by default the connection is the same as before, with one warning if not verified', () => {
  assert.equal(buildSslOptions({}, withFile), undefined);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /not verified/i);

  warnings = [];
  assert.deepEqual(buildSslOptions({ DB_SSL: 'true' }, noFile), { rejectUnauthorized: false });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /not verified/i);

  warnings = [];
  assert.deepEqual(buildSslOptions({ DB_SSL: 'true' }, withFile), { ca: FILE, rejectUnauthorized: true });
  assert.equal(warnings.length, 0);
});

test('DB_CA_CERT gives the certificate, also when pasted on one line', () => {
  const expected = { ca: PEM, rejectUnauthorized: true };
  assert.deepEqual(buildSslOptions({ DB_SSL: 'true', DB_CA_CERT: PEM }, withFile), expected);
  assert.deepEqual(buildSslOptions({ DB_SSL: 'true', DB_CA_CERT: PEM.replace(/\n/g, '\\n') }, noFile), expected);
  assert.equal(warnings.length, 0);
});

test('strict mode verifies, also without DB_SSL', () => {
  const env = { DB_SSL_STRICT: 'true', DB_CA_CERT: PEM };
  assert.deepEqual(buildSslOptions(env, noFile), { ca: PEM, rejectUnauthorized: true });
  assert.deepEqual(buildSslOptions({ DB_SSL_STRICT: 'true' }, withFile), { ca: FILE, rejectUnauthorized: true });
});

test('strict mode without a certificate fails, and never connects unverified', () => {
  for (const env of [{ DB_SSL_STRICT: 'true' }, { DB_SSL_STRICT: 'true', DB_SSL: 'true', DB_CA_CERT: '  ' }]) {
    assert.throws(() => buildSslOptions(env, noFile), /DB_CA_CERT/);
  }
});

test('lib/mysql.ts has no TLS setting of its own', () => {
  const source = fs.readFileSync(path.join(root, 'lib', 'mysql.ts'), 'utf8');
  assert.ok(!source.includes('rejectUnauthorized'));
  assert.match(source, /buildSslOptions\(\)/);
});
