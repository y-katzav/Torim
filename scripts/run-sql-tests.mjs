// Runs supabase/tests/*.sql against a throwaway Postgres.
// Uses @electric-sql/pglite if installed (npm i -D @electric-sql/pglite),
// otherwise prints the psql equivalent. Never touches a real Supabase project.
//
//   node scripts/run-sql-tests.mjs
//
// The test file is written for psql: lines labelled "(expect ERR)" must error,
// "(expect ok)" must succeed, and "(expect ...)" value labels are checked
// against the first column when they are a plain number/list. Any mismatch
// exits non-zero.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

let PGlite, btreeGist;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
  ({ btree_gist: btreeGist } = await import('@electric-sql/pglite/contrib/btree_gist'));
} catch {
  console.error('PGlite is not installed. Either:');
  console.error('  npm i -D @electric-sql/pglite && npm run test:sql');
  console.error('or with a local Postgres:');
  console.error('  createdb torim_test && psql -d torim_test -v ON_ERROR_STOP=1 \\');
  console.error('    -f supabase/tests/00_local_auth_stub.sql -f supabase/schema.sql -f supabase/tests/01_rls_test.sql');
  process.exit(2);
}

const db = new PGlite({ extensions: { btree_gist: btreeGist } });
await db.exec(read('supabase/tests/00_local_auth_stub.sql'));
await db.exec(read('supabase/schema.sql'));
// Re-running the schema must also succeed (idempotency check).
await db.exec(read('supabase/schema.sql'));
console.log('schema.sql applied twice OK');

// --- minimal psql emulation for 01_rls_test.sql ---
const vars = {};
let failures = 0;
let checks = 0;

function splitStatements(sql) {
  const out = [];
  let cur = '';
  let i = 0;
  while (i < sql.length) {
    const rest = sql.slice(i);
    const dollar = /^\$[A-Za-z_]*\$/.exec(rest);
    if (dollar) {
      const tag = dollar[0];
      const end = sql.indexOf(tag, i + tag.length);
      cur += sql.slice(i, end + tag.length);
      i = end + tag.length;
      continue;
    }
    const ch = sql[i];
    if (ch === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { j += 2; continue; }
          break;
        }
        j++;
      }
      cur += sql.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      const nl = sql.indexOf('\n', i);
      cur += sql.slice(i, nl === -1 ? sql.length : nl);
      i = nl === -1 ? sql.length : nl;
      continue;
    }
    cur += ch;
    i++;
    if (ch === ';') {
      out.push(cur);
      cur = '';
    }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function checkExpectation(stmt, rows, error) {
  const label = /"([^"]*expect[^"]*)"/.exec(stmt)?.[1];
  if (!label) return;
  checks++;
  const first = rows?.[0] ? Object.values(rows[0])[0] : undefined;
  const text = first === undefined || first === null ? '' : String(first);
  let ok = true;
  if (label.includes('expect ERR')) ok = text.startsWith('ERR');
  else if (label.includes('expect ok')) ok = text === 'ok';
  else {
    const m = /expect ([0-9][0-9,]*)/.exec(label);
    if (m) ok = text === m[1] || text.startsWith(m[1] + ',') || Number(text) === Number(m[1]);
    else if (label.includes('expect only')) ok = text.length > 0 && !text.includes(',');
    else if (label.includes('expect 100')) ok = text === '100.00' || text === '100';
  }
  if (error) ok = false;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}  ->  ${error ? 'ERROR: ' + error : text}`);
  if (!ok) failures++;
}

const testSql = read('supabase/tests/01_rls_test.sql')
  .replace(/\\gset\s*\n/g, '\\gset;\n')
  .replace(/\\g\s+\/dev\/null\s*\n/g, '\\g /dev/null;\n');
for (const raw of splitStatements(testSql)) {
  let stmt = raw.trim();
  if (!stmt || stmt === ';') continue;
  // psql meta-commands
  stmt = stmt.replace(/^\\set .*$/m, '').trim();
  const echo = /^\\echo\s+'([^']*)'/.exec(stmt);
  if (echo) {
    console.log(`\n${echo[1]}`);
    stmt = stmt.slice(echo[0].length).trim();
    if (!stmt) continue;
  }
  let gset = false;
  if (/\\gset\s*$/.test(stmt.replace(/;$/, ''))) gset = true;
  stmt = stmt.replace(/\\gset\s*;?$/, '').replace(/\\g\s+\/dev\/null\s*;?$/, '');
  stmt = stmt.replace(/:'(\w+)'/g, (_, name) => `'${String(vars[name] ?? '').replace(/'/g, "''")}'`);
  if (!stmt.trim()) continue;
  try {
    const res = await db.query(stmt);
    if (gset && res.rows?.[0]) Object.assign(vars, res.rows[0]);
    checkExpectation(stmt, res.rows, null);
  } catch (e) {
    checkExpectation(stmt, null, e.message);
    if (!/expect/.test(stmt)) {
      console.error('FAIL  unexpected SQL error:', e.message, '\n  in:', stmt.slice(0, 200));
      failures++;
    }
  }
}

console.log(`\n${checks} labelled checks, ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
