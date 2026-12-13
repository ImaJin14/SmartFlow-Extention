import { readSse } from '../sse';
import { ModelUnavailableError, ProviderUnavailableError } from './errors';
import type { FlowSettings, Provider, StopReason, ToolCall, TurnResult } from '../types';

interface WireToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface StreamChunk {
  choices?: {
    delta?: { content?: string | null; refusal?: string | null; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] };
    finish_reason?: string | null;
  }[];
  /** Sent in place of content when something fails after the stream has started. */
  error?: { message?: string };
}

async function failure(response: Response): Promise<Error> {
  let detail = '';
  try {
    detail = ((await response.json()) as { error?: { message?: string } }).error?.message ?? '';
  } catch {
    // The body was not JSON; the status code is all there is.
  }
  if (response.status === 401) return new ProviderUnavailableError('Your OpenAI API key was not accepted. Check it in Flow settings.');
  if (response.status === 404 || response.status === 403) {
    return new ModelUnavailableError(`Your OpenAI key cannot use that model. Choose another in Flow settings. ${detail}`.trim());
  }
  if (response.status === 429) return new ProviderUnavailableError(`OpenAI is rate-limiting your key or it is out of credit. ${detail}`.trim());
  return new Error(`OpenAI returned an error (${response.status})${detail ? `: ${detail}` : '.'}`);
}

export function openaiProvider(settings: FlowSettings): Provider {
  const custom = settings.openaiBaseUrl !== '';
  const base = settings.openaiBaseUrl || 'https://api.openai.com';
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.openaiKey}` };

  async function request(path: string, init: RequestInit, sendHeaders: Record<string, string> = headers): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, { ...init, headers: sendHeaders });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw new Error('Could not reach OpenAI. Check your internet connection.');
    }
    if (!response.ok) throw await failure(response);
    return response;
  }

  return {
    userMessage: (text) => ({ role: 'user', content: text }),

    toolResults: (results) => results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.content })),

    async turn({ system, messages, tools, signal, onText }): Promise<TurnResult> {
      const response = await request('/v1/chat/completions', {
        method: 'POST',
        signal,
        body: JSON.stringify({
          model: settings.openaiModel,
          stream: true,
          messages: [{ role: 'system', content: system }, ...messages],
          tools: tools.map((tool) => ({
            type: 'function',
            function: { name: tool.name, description: tool.description, parameters: tool.input_schema },
          })),
        }),
      });

      let text = '';
      let finish = '';
      let refused = false;
      const calls: WireToolCall[] = [];
      for await (const data of readSse(response)) {
        if (data === '[DONE]') break;
        let chunk: StreamChunk;
        try {
          chunk = JSON.parse(data) as StreamChunk;
        } catch {
          continue;
        }
        if (chunk.error) throw new Error(`OpenAI stopped with an error: ${chunk.error.message ?? 'no details given'}`);
        const choice = chunk.choices?.[0];
        if (!choice) continue;
        if (choice.delta?.refusal) refused = true;
        if (choice.delta?.content) {
          text += choice.delta.content;
          onText(choice.delta.content);
        }
        for (const part of choice.delta?.tool_calls ?? []) {
          const call = (calls[part.index] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
          if (part.id) call.id = part.id;
          if (part.function?.name) call.function.name += part.function.name;
          if (part.function?.arguments) call.function.arguments += part.function.arguments;
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      }

      const wire = calls.filter((call) => call && call.id);
      const toolCalls: ToolCall[] = wire.map((call) => {
        try {
          const input: unknown = JSON.parse(call.function.arguments || '{}');
          if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('not an object');
          return { id: call.id, name: call.function.name, input: input as Record<string, unknown> };
        } catch {
          return { id: call.id, name: call.function.name, input: {}, invalid: call.function.arguments };
        }
      });
      const stop: StopReason =
        finish === 'length' ? 'max_tokens' : refused || finish === 'content_filter' ? 'refusal' : toolCalls.length ? 'tools' : 'end';
      return {
        assistant: { role: 'assistant', content: text || null, ...(wire.length ? { tool_calls: wire } : {}) },
        text,
        toolCalls,
        stop,
      };
    },

    async transcribe(wavBase64) {
      // Speech-to-text models are separate from chat models; use the newest the key offers.
      const listed = (await (await request('/v1/models', { method: 'GET' })).json()) as { data?: { id: string }[] };
      const ids = (listed.data ?? []).map((m) => m.id);
      const model = ids.filter((id) => /transcribe/.test(id) && !/diarize/.test(id)).sort().reverse()[0] ?? 'whisper-1';
      const bytes = Uint8Array.from(atob(wavBase64), (c) => c.charCodeAt(0));
      const form = new FormData();
      form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'request.wav');
      form.append('model', model);
      // The browser sets the multipart content type itself, so only the key is sent as a header.
      const response = await request('/v1/audio/transcriptions', { method: 'POST', body: form }, { Authorization: headers.Authorization });
      return ((await response.json()) as { text?: string }).text?.trim() ?? '';
    },

    async listModels() {
      const response = await request('/v1/models', { method: 'GET' });
      const body = (await response.json()) as { data?: { id: string }[] };
      return (body.data ?? [])
        .map((m) => m.id)
        // Chat-capable families only; the list also holds embedding, audio and image models.
        // A proxy may serve models under its own names, so the family check applies to OpenAI itself.
        .filter((id) => (custom || /^(gpt-|o\d|chatgpt-)/.test(id)) && !/(audio|realtime|transcribe|tts|image|embedding|search|instruct)/.test(id))
        .sort()
        .reverse();
    },
  };
}
