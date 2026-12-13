import { readSse } from '../sse';
import { ModelUnavailableError, ProviderUnavailableError } from './errors';
import type { FlowSettings, Provider, StopReason, ToolCall, ToolSchema, TurnResult } from '../types';

/** One piece of a Gemini message. Kept loose: unknown fields are stored and sent back untouched. */
type Part = Record<string, unknown> & {
  text?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
};

interface StreamChunk {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

/** Gemini's schema format names its types in capitals: OBJECT, STRING, INTEGER, ARRAY. */
function toGeminiSchema(schema: ToolSchema): Record<string, unknown> {
  return {
    type: 'OBJECT',
    properties: Object.fromEntries(
      Object.entries(schema.properties).map(([key, spec]) => [
        key,
        {
          type: spec.type.toUpperCase(),
          ...(spec.description ? { description: spec.description } : {}),
          ...(spec.enum ? { enum: spec.enum } : {}),
          ...(spec.items ? { items: { type: spec.items.type.toUpperCase() } } : {}),
        },
      ]),
    ),
    ...(schema.required.length ? { required: schema.required } : {}),
  };
}

/** Reasons Gemini gives for stopping that mean the reply is unusable, in words a person can act on. */
const FAILED: Record<string, string> = {
  MALFORMED_FUNCTION_CALL: 'Gemini tried to use a tool but its request was garbled. Try again, or pick a different model.',
  UNEXPECTED_TOOL_CALL: 'Gemini tried to use a tool it was not given. Try again, or pick a different model.',
  TOO_MANY_TOOL_CALLS: 'Gemini asked for too many actions at once. Try a smaller request.',
  MISSING_THOUGHT_SIGNATURE: 'Gemini rejected the conversation history. Start a new conversation and try again.',
  MALFORMED_RESPONSE: 'Gemini returned a reply that could not be read. Try again.',
  OTHER: 'Gemini stopped without giving a reason. Try again.',
};

/** Marks tool-call IDs made up here, for models that do not supply their own. */
const LOCAL_ID = 'sff-';
const BLOCKED = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY']);

async function failure(response: Response): Promise<Error> {
  let detail = '';
  let status = '';
  try {
    const body = (await response.json()) as { error?: { message?: string; status?: string } };
    detail = body.error?.message ?? '';
    status = body.error?.status ?? '';
  } catch {
    // The body was not JSON; the status code is all there is.
  }
  if (response.status === 401 || response.status === 403 || /API key not valid|API_KEY_INVALID/i.test(detail)) {
    return new ProviderUnavailableError('Your Gemini API key was not accepted. Check it in Flow settings.');
  }
  if (response.status === 404) return new ModelUnavailableError('That Gemini model was not found. Choose another in Flow settings.');
  if (response.status === 429 || status === 'RESOURCE_EXHAUSTED') {
    // A free or new key often has no quota at all for the larger models, so this counts as unavailable.
    return new ModelUnavailableError(`Gemini says your key is over its quota or rate limit for this model. Wait a little, or pick a different model. ${detail}`.trim());
  }
  return new Error(`Gemini returned an error (${response.status})${detail ? `: ${detail}` : '.'}`);
}

/** Uses Gemini's own API, where returning a tool call's thought signature is a documented requirement. */
export function geminiProvider(settings: FlowSettings): Provider {
  const base = settings.geminiBaseUrl || 'https://generativelanguage.googleapis.com';
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': settings.geminiKey };

  async function request(path: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, { ...init, headers });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw new Error('Could not reach Gemini. Check your internet connection.');
    }
    if (!response.ok) throw await failure(response);
    return response;
  }

  return {
    userMessage: (text) => ({ role: 'user', parts: [{ text }] }),

    // All results for one model message go back together in a single user message.
    toolResults: (results) => [
      {
        role: 'user',
        parts: results.map((r) => ({
          functionResponse: {
            ...(r.id.startsWith(LOCAL_ID) ? {} : { id: r.id }),
            name: r.name,
            response: r.isError ? { error: r.content } : { result: r.content },
          },
        })),
      },
    ],

    async turn({ system, messages, tools, signal, onText }): Promise<TurnResult> {
      const response = await request(`/v1beta/models/${encodeURIComponent(settings.geminiModel)}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: messages,
          tools: [
            {
              functionDeclarations: tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                // Gemini rejects an object schema with no properties, so tools without inputs send none.
                ...(Object.keys(tool.input_schema.properties).length ? { parameters: toGeminiSchema(tool.input_schema) } : {}),
              })),
            },
          ],
        }),
      });

      const parts: Part[] = [];
      let text = '';
      let finish = '';
      let blocked = false;
      for await (const data of readSse(response)) {
        let chunk: StreamChunk;
        try {
          chunk = JSON.parse(data) as StreamChunk;
        } catch {
          continue;
        }
        if (chunk.promptFeedback?.blockReason) blocked = true;
        const candidate = chunk.candidates?.[0];
        if (!candidate) continue;
        for (const part of candidate.content?.parts ?? []) {
          const last = parts[parts.length - 1];
          const plainText = (p: Part | undefined) => !!p && typeof p.text === 'string' && Object.keys(p).length === 1;
          // Join runs of plain text; any part carrying something else is kept exactly as it arrived.
          if (plainText(part) && plainText(last)) last!.text += part.text!;
          else parts.push({ ...part });
          if (typeof part.text === 'string' && part.thought !== true) {
            text += part.text;
            if (part.text) onText(part.text);
          }
        }
        if (candidate.finishReason) finish = candidate.finishReason;
      }

      const toolCalls: ToolCall[] = [];
      for (const part of parts) {
        const call = part.functionCall;
        if (!call) continue;
        const args = call.args;
        const valid = args === undefined || (typeof args === 'object' && args !== null && !Array.isArray(args));
        toolCalls.push({
          id: call.id ?? `${LOCAL_ID}${crypto.randomUUID()}`,
          name: call.name,
          input: valid ? (args ?? {}) : {},
          ...(valid ? {} : { invalid: JSON.stringify(args) }),
        });
      }
      if (!toolCalls.length && !text.trim() && FAILED[finish]) throw new Error(FAILED[finish]);
      const stop: StopReason =
        blocked || BLOCKED.has(finish) ? 'refusal' : finish === 'MAX_TOKENS' ? 'max_tokens' : toolCalls.length ? 'tools' : 'end';
      return {
        // An empty message cannot be sent back, so a blocked reply is recorded as a short placeholder.
        assistant: { role: 'model', parts: parts.length ? parts : [{ text: '(no reply)' }] },
        text,
        toolCalls,
        stop,
      };
    },

    async transcribe(wavBase64) {
      const response = await request(`/v1beta/models/${encodeURIComponent(settings.geminiModel)}:generateContent`, {
        method: 'POST',
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: 'audio/wav', data: wavBase64 } },
                { text: 'Write down exactly what the person says in this recording, in the language they speak. Reply with their words only, with no quotation marks, labels or comments. If there is no speech, reply with nothing.' },
              ],
            },
          ],
        }),
      });
      const body = (await response.json()) as StreamChunk;
      return (body.candidates?.[0]?.content?.parts ?? [])
        .filter((part) => typeof part.text === 'string' && part.thought !== true)
        .map((part) => part.text)
        .join('')
        .trim();
    },

    async listModels() {
      const found: string[] = [];
      let pageToken = '';
      do {
        const response = await request(`/v1beta/models?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`, { method: 'GET' });
        const body = (await response.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
        for (const model of body.models ?? []) {
          const id = model.name.replace(/^models\//, '');
          const chat = !model.supportedGenerationMethods || model.supportedGenerationMethods.includes('generateContent');
          if (chat && !/(embedding|tts|live|image|imagen|veo|aqa|translate|audio)/.test(id)) found.push(id);
        }
        pageToken = body.nextPageToken ?? '';
      } while (pageToken);
      return found.sort().reverse();
    },
  };
}
