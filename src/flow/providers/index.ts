import type { FlowSettings, Provider } from '../types';
import { anthropicProvider } from './anthropic';
import { builtinProvider } from './builtin';
import { geminiProvider } from './gemini';
import { openaiProvider } from './openai';

export function createProvider(settings: FlowSettings): Provider {
  if (settings.provider === 'openai') return openaiProvider(settings);
  if (settings.provider === 'gemini') return geminiProvider(settings);
  if (settings.provider === 'builtin') return builtinProvider(settings);
  return anthropicProvider(settings);
}
