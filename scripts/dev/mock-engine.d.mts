// Types for the runtime-neutral mock engine (implementation in mock-engine.mjs).
export type EngineRequest = { method: string; url: string; headers: Record<string, string | undefined>; body?: Uint8Array; destroy?: () => void };
export type EngineResponse = { setHeader(name: string, value: string): void; writeHead(status: number, headers?: Record<string, string>): void; end(data?: string | Uint8Array): void; headersSent?: boolean };
export function configureEngine(options?: { base?: string; demoPassword?: string; uuid?: () => string; ttl?: number }): void;
export function handle(req: EngineRequest, res: EngineResponse): Promise<void>;
export const PAN_NOTICE_VERSION: string;
