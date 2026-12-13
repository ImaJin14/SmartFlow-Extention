import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_MODELS } from '../store';
import { ModelUnavailableError, ProviderUnavailableError } from './errors';
import type { FlowSettings, Provider, StopReason, ToolCall, TurnRequest, TurnResult } from '../types';

/** Models for which the API can hand a declined request to another model inside the same call. */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2']);
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
// Remembered for the life of the worker if the API turns the option down, so it is not retried every turn.
let fallbackRejected = false;

function friendly(error: unknown): Error {
  if (error instanceof Anthropic.AuthenticationError) return new ProviderUnavailableError('Your Claude API key was not accepted. Check it in Flow settings.');
  if (error instanceof Anthropic.PermissionDeniedError) return new ModelUnavailableError('Your Claude API key is not allowed to use this model. Choose another in Flow settings.');
  if (error instanceof Anthropic.NotFoundError) return new ModelUnavailableError('That Claude model was not found. Choose another in Flow settings.');
  if (error instanceof Anthropic.RateLimitError) return new ProviderUnavailableError('Claude is rate-limiting your key right now. Wait a moment and try again.');
  // Billing problems arrive as an ordinary 400 with no error class of their own.
  if (error instanceof Anthropic.BadRequestError && /credit balance/i.test(error.message)) {
    return new ProviderUnavailableError('Your Anthropic account has no API credit. Add credit under Plans & Billing in the Anthropic Console, then try again.');
  }
  if (error instanceof Anthropic.APIConnectionError) return new Error('Could not reach Claude. Check your internet connection.');
  if (error instanceof Anthropic.APIError) return new Error(`Claude returned an error (${error.status ?? 'unknown'}): ${error.message}`);
  return error instanceof Error ? error : new Error(String(error));
}

function stopReason(reason: Anthropic.Beta.BetaMessage['stop_reason']): StopReason {
  if (reason === 'tool_use') return 'tools';
  if (reason === 'max_tokens') return 'max_tokens';
  if (reason === 'refusal') return 'refusal';
  return 'end';
}

export function anthropicProvider(settings: FlowSettings): Provider {
  // A custom address means a proxy sits in front of the API; leave newer optional fields off for it.
  const custom = settings.anthropicBaseUrl !== '';
  const client = new Anthropic({
    // An empty key is replaced so the client can be built; the agent reports the missing key before any request.
    apiKey: settings.anthropicKey || 'not-set',
    // The key belongs to the person using the extension and is stored only in their browser.
    dangerouslyAllowBrowser: true,
    ...(custom ? { baseURL: settings.anthropicBaseUrl } : {}),
  });
  const model = settings.anthropicModel;

  async function once(request: TurnRequest, useFallback: boolean): Promise<Anthropic.Beta.BetaMessage> {
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 32000,
        system: request.system,
        messages: request.messages as Anthropic.Beta.BetaMessageParam[],
        // With eager streaming the API no longer validates tool inputs, so the agent validates every one.
        tools: request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.input_schema as unknown as Anthropic.Beta.BetaTool.InputSchema,
          ...(custom ? {} : { eager_input_streaming: true }),
        })),
        cache_control: { type: 'ephemeral' },
        // Requests here are short assistant tasks where a quick answer matters more than depth.
        output_config: { effort: 'low' },
        ...(useFallback ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
      },
      { signal: request.signal },
    );
    stream.on('text', request.onText);
    return stream.finalMessage();
  }

  return {
    userMessage: (text) => ({ role: 'user', content: text }) satisfies Anthropic.Beta.BetaMessageParam,

    toolResults: (results) => [
      {
        role: 'user',
        // Every result for one assistant message goes back in a single user message.
        content: results.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.id, content: r.content, is_error: r.isError })),
      } satisfies Anthropic.Beta.BetaMessageParam,
    ],

    async turn(request): Promise<TurnResult> {
      let message: Anthropic.Beta.BetaMessage | undefined;
      for (let attempt = 0; !message; attempt++) {
        const useFallback = !custom && !fallbackRejected && FALLBACK_MODELS.has(model);
        try {
          message = await once(request, useFallback);
        } catch (error) {
          if (request.signal.aborted) throw error;
          // Only a complaint about the fallback option itself means it should be dropped.
          if (error instanceof Anthropic.BadRequestError && useFallback && /fallback/i.test(error.message)) {
            fallbackRejected = true;
            continue;
          }
          // Anything that is not an API error is a dropped connection or a tool input that
          // could not be parsed; the turn was never recorded, so it is safe to ask again.
          if (error instanceof Anthropic.APIError || attempt >= 2) throw friendly(error);
          // Starting over: the text streamed so far belongs to the attempt that failed.
          request.onRestart?.();
        }
      }
      const toolCalls: ToolCall[] = message.content
        .filter((block): block is Anthropic.Beta.BetaToolUseBlock => block.type === 'tool_use')
        .map((block) => ({ id: block.id, name: block.name, input: (block.input ?? {}) as Record<string, unknown> }));
      const text = message.content
        .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('');
      return {
        // The whole content array is kept and replayed unchanged, thinking blocks included.
        assistant: { role: 'assistant', content: message.content },
        text,
        toolCalls,
        stop: stopReason(message.stop_reason),
      };
    },

    async listModels() {
      const found: string[] = [];
      try {
        for await (const item of client.models.list()) found.push(item.id);
      } catch (error) {
        throw friendly(error);
      }
      // Only the current models are offered: the request this client sends uses options older ones reject.
      return ANTHROPIC_MODELS.filter((id) => custom || found.length === 0 || found.includes(id));
    },
  };
}
