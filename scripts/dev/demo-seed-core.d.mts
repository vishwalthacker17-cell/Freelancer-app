// Types for the shared demo seed (implementation in demo-seed-core.mjs).
export function runDemoSeed(options: { base: string; fetchImpl: typeof fetch; uuid?: () => string }): Promise<{ ok: true; project: string }>;
