// LOCAL MOCK of the Supabase API for development and automated tests: an HTTP host around scripts/dev/mock-engine.mjs
// (where all the behaviour lives). Fictional data only; never pointed at real users.
//   node scripts/dev/mock-supabase.mjs        (or: npm run mock)
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329
//   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_LOCALMOCK
// Test controls (GET /__admin/...) are documented in mock-engine.mjs.
import http from 'node:http';

import { PAN_NOTICE_VERSION, configureEngine, handle } from './mock-engine.mjs';

const PORT = Number(process.env.PORT ?? 54329);
const BASE = `http://127.0.0.1:${PORT}`;
/** Password of the seeded FICTIONAL demo accounts on this local mock only (see docs/DEMO_SCRIPT.md). */
export const DEMO_PASSWORD = 'DemoPass#2026';
configureEngine({ base: BASE, demoPassword: DEMO_PASSWORD });

http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (d) => chunks.push(d));
  req.on('end', () => {
    req.body = Buffer.concat(chunks);
    handle(req, res).catch((e) => {
      console.error('mock error:', e?.message ?? e);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
}).listen(PORT, '127.0.0.1', () => console.log(`mock supabase on ${BASE} (notice ${PAN_NOTICE_VERSION})`));
