// LOCAL VALIDATION ONLY (no Docker / Supabase CLI needed).
// Applies supabase/migrations/*.sql (and optionally supabase/seed.sql) to an
// in-memory PGlite database behind a Supabase shim, then runs every
// supabase/tests/database/*.test.sql file with a small pgTAP-compatible shim.
//
//   cd supabase/tests/harness && npm install && npm test
//   node run.mjs --seed      # also load supabase/seed.sql before the tests
//
// This validates SQL syntax, constraints, RLS, grants and RPC behaviour. It does
// NOT replace `supabase test db` against a real local Supabase stack.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const withSeed = process.argv.includes('--seed');
const verbose = process.argv.includes('--verbose');

const read = (p) => readFileSync(p, 'utf8');
const sqlFiles = (dir, suffix) =>
  readdirSync(dir).filter((f) => f.endsWith(suffix)).sort().map((f) => join(dir, f));

// Split SQL into top-level statements (handles '...', $tag$...$tag$, -- and /* */),
// so a failing statement can be reported precisely.
function splitSql(sql) {
  const out = [];
  let cur = '';
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const two = sql.slice(i, i + 2);
    if (two === '--') {
      const e = sql.indexOf('\n', i);
      const end = e === -1 ? sql.length : e;
      cur += sql.slice(i, end);
      i = end;
    } else if (two === '/*') {
      const e = sql.indexOf('*/', i + 2);
      const end = e === -1 ? sql.length : e + 2;
      cur += sql.slice(i, end);
      i = end;
    } else if (c === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j++;
      }
      cur += sql.slice(i, j + 1);
      i = j + 1;
    } else if (c === '$') {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
      if (m) {
        const tag = m[0];
        const e = sql.indexOf(tag, i + tag.length);
        const end = e === -1 ? sql.length : e + tag.length;
        cur += sql.slice(i, end);
        i = end;
      } else {
        cur += c;
        i++;
      }
    } else if (c === ';') {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      i++;
    } else {
      cur += c;
      i++;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter((s) => s.replace(/--.*$/gm, '').trim().length > 0);
}

const db = new PGlite();
let failed = 0;

async function run(label, sql) {
  try {
    return await db.exec(sql);
  } catch (e) {
    console.error(`\nFAILED: ${label}\n  ${e.message}`);
    process.exit(1);
  }
}

await run('supabase shim', read(join(here, 'supabase_shim.sql')));
for (const f of sqlFiles(join(root, 'migrations'), '.sql')) {
  await run(`migration ${f.split(/[\\/]/).pop()}`, read(f));
  console.log(`applied  ${f.split(/[\\/]/).pop()}`);
}
// Mutation checking: `--mutate "<sql>"` applies extra SQL (a deliberate weakening)
// after the migrations; the test-suite is expected to FAIL when it does.
const mutateIdx = process.argv.indexOf('--mutate');
if (mutateIdx !== -1) {
  await run('mutation', process.argv[mutateIdx + 1]);
  console.log('mutation applied');
}
await run('pgTAP shim', read(join(here, 'pgtap_shim.sql')));
await db.exec(`set search_path = public, tap`);
if (withSeed) {
  await run('seed.sql', read(join(root, 'seed.sql')));
  console.log('applied  seed.sql');
}

for (const f of sqlFiles(join(root, 'tests', 'database'), '.test.sql')) {
  const name = f.split(/[\\/]/).pop();
  const results = [];
  let broke = false;
  for (const stmt of splitSql(read(f))) {
    try {
      results.push(...(await db.exec(stmt)));
    } catch (e) {
      console.error(`\nTEST FILE ERROR ${name}\n  ${e.message}\n  while running: ${stmt.slice(0, 300).replace(/\s+/g, ' ')}`);
      failed++;
      broke = true;
      await db.exec('reset role').catch(() => {});
      await db.exec('rollback').catch(() => {});
      break;
    }
  }
  if (broke) {
    const partial = results.flatMap((r) => r.rows.map((row) => Object.values(row)[0])).filter((v) => typeof v === 'string')
      .flatMap((l) => l.split('\n'));
    const early = partial.filter((l, i) => l.startsWith('not ok') || (i > 0 && partial[i - 1].startsWith('not ok') && l.startsWith('#')));
    console.log(`  (stopped early; ${partial.filter((l) => l.startsWith('ok')).length} passed before the error)`);
    early.forEach((l) => console.log('  ' + l));
    continue;
  }
  const lines = results.flatMap((r) => r.rows.map((row) => Object.values(row)[0])).filter((v) => typeof v === 'string');
  const tap = lines.flatMap((l) => l.split('\n'));
  const bad = tap.filter((l) => l.startsWith('not ok'));
  const ok = tap.filter((l) => l.startsWith('ok')).length;
  console.log(`\n${name}: ${ok} passed, ${bad.length} failed`);
  if (verbose) tap.forEach((l) => console.log('  ' + l));
  if (bad.length) {
    failed += bad.length;
    const idx = tap.map((l, i) => (l.startsWith('not ok') ? i : -1)).filter((i) => i >= 0);
    idx.forEach((i) => console.log('  ' + tap[i] + (tap[i + 1]?.startsWith('#') ? '\n  ' + tap[i + 1] : '')));
  }
}

console.log(failed ? `\n${failed} FAILURE(S)` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
