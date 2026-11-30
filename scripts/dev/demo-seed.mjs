// DEMO SEED for the LOCAL MOCK BACKEND only (scripts/dev/mock-supabase.mjs). Never point it at a real Supabase project:
// it refuses any URL that is not 127.0.0.1 / localhost.
//
//   node scripts/dev/mock-supabase.mjs        (terminal 1)
//   npm run demo:seed                         (terminal 2: resets the mock and loads the demo data)
//
// The story itself lives in scripts/dev/demo-seed-core.mjs (shared with the in-browser Demo Preview).
import { runDemoSeed } from './demo-seed-core.mjs';

const BASE = process.env.MOCK_URL ?? 'http://127.0.0.1:54329';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) {
  console.error('demo-seed only runs against the local mock backend.');
  process.exit(1);
}

runDemoSeed({ base: BASE, fetchImpl: fetch })
  .then((summary) => console.log(JSON.stringify(summary, null, 2)))
  .catch((e) => {
    console.error(`demo-seed failed: ${e.message}`);
    process.exit(1);
  });
