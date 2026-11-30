// Extension point for a future AI-backed helper. TODAY EVERYTHING RUNS IN THE GUIDED (rule-based) MODE.
//
// What is here, and what is deliberately not:
//  * `AssistantProvider` is the contract a live AI provider would implement (same inputs, same output
//    shapes as the guided helper, so screens do not change).
//  * `aiProvider` is an explicit "not configured" stub. It makes NO network call, uses NO key and calls NO
//    placeholder endpoint. It always reports `unavailable`, and `runWithFallback` then uses the guided helper.
//  * Nothing in this file reads credentials. A real provider would call a server-side Edge Function; the API
//    key would live only in that function's secrets (see docs/AI_HELPER_PLAN.md).
//
// Consequence for the UI: it can show "Guided helper (not AI)" truthfully, and a provider outage (once a real
// provider exists) degrades to the same guided helper with a plain message instead of an error screen.
import { searchHelp, type HelpAudience, type HelpResult } from './helpContent.ts';
import { suggestFilters, type FilterSuggestion } from './filterParser.ts';
import type { Lookups } from '../discovery/jobFilters.ts';

export type AssistantMode = 'guided' | 'ai';

/** The only mode that exists today. Switching to `ai` needs the approvals listed in docs/AI_HELPER_PLAN.md. */
export function getAssistantMode(): AssistantMode {
  return 'guided';
}

export type ProviderFailure = 'not_configured' | 'unavailable' | 'timeout' | 'rate_limited' | 'refused' | 'invalid_output';

export type ProviderResult<T> = { ok: true; value: T; aiGenerated: boolean } | { ok: false; reason: ProviderFailure };

export interface AssistantProvider {
  readonly id: string;
  /** Suggested filters for a typed sentence. The caller must show them as an editable preview. */
  suggestFilters(input: string, lookups: Lookups): Promise<ProviderResult<FilterSuggestion>>;
  /** Answer a help question from approved content. */
  answerHelp(question: string, audience: HelpAudience): Promise<ProviderResult<HelpResult>>;
}

/** Rule-based provider: always available, never AI, never reads account data. */
export const guidedProvider: AssistantProvider = {
  id: 'guided',
  async suggestFilters(input, lookups) {
    return { ok: true, value: suggestFilters(input, lookups), aiGenerated: false };
  },
  async answerHelp(question, audience) {
    return { ok: true, value: searchHelp(question, audience), aiGenerated: false };
  },
};

/** Placeholder for the real thing: reports that AI is not set up. Makes no request of any kind. */
export const aiProvider: AssistantProvider = {
  id: 'ai-not-configured',
  async suggestFilters() {
    return { ok: false, reason: 'not_configured' };
  },
  async answerHelp() {
    return { ok: false, reason: 'not_configured' };
  },
};

export const FALLBACK_MESSAGE: Record<ProviderFailure, string> = {
  not_configured: 'AI help is not set up, so the guided helper is being used.',
  unavailable: 'The AI service is not available right now, so the guided helper is being used.',
  timeout: 'The AI service took too long, so the guided helper is being used.',
  rate_limited: 'AI help is busy or its limit was reached, so the guided helper is being used.',
  refused: 'The AI service could not help with that request, so the guided helper is being used.',
  invalid_output: 'The AI answer could not be checked, so it was not used. The guided helper is being used.',
};

export type Resolved<T> = { value: T; usedAi: boolean; notice: string | null };

/**
 * Try the preferred provider; on ANY failure (including a thrown error) fall back to the guided provider and say
 * so. The fallback itself is a pure local function, so this never rejects because of a provider problem.
 */
export async function runWithFallback<T>(
  preferred: AssistantProvider,
  call: (p: AssistantProvider) => Promise<ProviderResult<T>>,
): Promise<Resolved<T>> {
  let notice: string | null = null;
  if (preferred.id !== guidedProvider.id) {
    try {
      const r = await call(preferred);
      if (r.ok) return { value: r.value, usedAi: r.aiGenerated, notice: null };
      notice = FALLBACK_MESSAGE[r.reason];
    } catch {
      notice = FALLBACK_MESSAGE.unavailable;
    }
  }
  const g = await call(guidedProvider);
  if (!g.ok) throw new Error('guided helper failed'); // unreachable: the guided provider always succeeds
  return { value: g.value, usedAi: false, notice };
}

/** Provider used by the screens today. */
export function currentProvider(): AssistantProvider {
  return getAssistantMode() === 'ai' ? aiProvider : guidedProvider;
}

/** Text that must accompany anything produced by a real AI provider (not used by the guided helper). */
export const AI_LABEL = 'AI-generated suggestion; user must review.';
