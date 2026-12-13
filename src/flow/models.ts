import type { ProviderName } from './types';

/** The numbers in a model name, for comparing versions: "gemini-3.6-flash" → [3.6]. */
function version(id: string): number {
  const match = /(\d+(?:\.\d+)?)/.exec(id.replace(/-(\d)-(\d)(?=-|$)/, '-$1.$2'));
  return match ? Number(match[1]) : 0;
}

type Rule = [pattern: RegExp, score: number];

function ranked(models: string[], rules: Rule[]): string[] {
  const score = (id: string) => rules.reduce((sum, [pattern, points]) => sum + (pattern.test(id) ? points : 0), 0);
  return [...models].sort((a, b) => score(b) - score(a) || version(b) - version(a) || a.localeCompare(b));
}

// Dated snapshots and previews are passed over in favour of the plain, current name.
const UNSTABLE: Rule = [/preview|exp|beta|latest|\d{4}-?\d{2}-?\d{2}|\d{6,}/, -40];

/**
 * Orders the models a key can use, best first, for automatic selection. The aim is a capable
 * model the key can actually call, so Flow tries them in this order until one works.
 */
export function rankModels(provider: ProviderName, models: string[]): string[] {
  if (provider === 'anthropic') {
    // Capability order within the Claude family; the newest version of each tier wins ties.
    return ranked(models, [[/opus/, 300], [/sonnet/, 200], [/haiku/, 100], [/fable|mythos/, 50], UNSTABLE]);
  }
  if (provider === 'builtin') return models;
  if (provider === 'gemini') {
    // Everyday models first: they are the ones a new or free-tier key is most likely to have quota for.
    return ranked(models, [[/hydrogen/, 320], [/flash/, 300], [/neon/, 250], [/pro|carbon/, 200], [/lite/, -150], [/^gemini-/, 500], UNSTABLE]);
  }
  return ranked(models, [[/^gpt-\d/, 500], [/^chatgpt-/, 100], [/mini/, -60], [/nano/, -120], [/pro\b/, -200], [/codex/, -150], UNSTABLE]);
}
