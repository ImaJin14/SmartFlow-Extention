import type { FlowSettings, Provider, ToolCall, ToolSpec, TurnResult } from '../types';
import { ProviderUnavailableError } from './errors';

/**
 * Chrome's built-in model (Gemini Nano). It runs on this computer: no key, no account,
 * no credit and no network once it has been downloaded. It is much smaller than the
 * hosted models, so it is given a compact prompt and answers in a fixed JSON shape
 * instead of using a tool-calling protocol, which it does not have.
 */

interface Prompt {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface Session {
  prompt(input: string, options?: { signal?: AbortSignal; responseConstraint?: unknown }): Promise<string>;
  destroy(): void;
}

interface LanguageModelApi {
  availability(options?: unknown): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create(options?: {
    initialPrompts?: Prompt[];
    temperature?: number;
    topK?: number;
    signal?: AbortSignal;
    expectedInputs?: { type: string; languages: string[] }[];
    expectedOutputs?: { type: string; languages: string[] }[];
    monitor?: (monitor: EventTarget) => void;
  }): Promise<Session>;
}

/** The browser's on-device model API, where this Chrome has it. */
export function languageModel(): LanguageModelApi | undefined {
  return (globalThis as unknown as { LanguageModel?: LanguageModelApi }).LanguageModel;
}

export const BUILTIN_LANGUAGES = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };

/** Whether the built-in model can answer right now, and if not, what stands in the way. */
export async function builtinStatus(): Promise<'unsupported' | 'unavailable' | 'downloadable' | 'downloading' | 'available'> {
  const api = languageModel();
  if (!api) return 'unsupported';
  try {
    return await api.availability(BUILTIN_LANGUAGES);
  } catch {
    return 'unavailable';
  }
}

/** Earlier messages are dropped, and long tool results cut, to fit the small model's memory. */
const MAX_MESSAGES = 10;
const MAX_RESULT_CHARS = 2500;
const REPLY = 'reply';
/** The on-device model occasionally stalls; past this a request is given up rather than left hanging. */
const TIMEOUT_MS = 90_000;

/** One line per tool: the small model needs to know what exists, not every detail. */
function toolList(tools: ToolSpec[]): string {
  return tools
    .map((tool) => {
      const args = Object.entries(tool.input_schema.properties)
        .map(([name, spec]) => `${name}${tool.input_schema.required.includes(name) ? '' : '?'}: ${spec.enum ? spec.enum.join('|') : spec.type === 'array' ? `${spec.items?.type ?? 'any'}[]` : spec.type}`)
        .join(', ');
      return `- ${tool.name}(${args}): ${tool.description.split('. ')[0]}.`;
    })
    .join('\n');
}

/** A reply that says something was done. Only true if an action was actually taken. */
const CLAIMS_ACTION = /\b(i['’]ve|i have|i|it['’]s|it is|is now|has been|have been)\s+(now\s+|just\s+|already\s+|successfully\s+)?(paused|resumed|started|ended|stopped|saved|closed|opened|grouped|deleted|removed|switched|created|restored)\b/i;
const RESULT_PREFIX = /^(Result of|The action) /;

/**
 * A small model sometimes says it did something without choosing the action that does it.
 * This is true when its reply claims an action but nothing was done since the person last spoke.
 */
export function claimsWithoutActing(reply: string, lastMessage: string): boolean {
  return CLAIMS_ACTION.test(reply) && !RESULT_PREFIX.test(lastMessage);
}

/** First the model picks what to do; the details of an action are asked for separately. */
function choiceSchema(tools: ToolSpec[]): unknown {
  return {
    type: 'object',
    properties: { action: { type: 'string', enum: [REPLY, ...tools.map((t) => t.name)] }, reply: { type: 'string' } },
    required: ['action', 'reply'],
  };
}

/** Optional details the model filled with nothing are dropped, so they are not mistaken for real values. */
function tidyArgs(tool: ToolSpec, raw: unknown): Record<string, unknown> {
  const given = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(given).filter(([name, value]) => {
      if (!(name in tool.input_schema.properties)) return false;
      if (tool.input_schema.required.includes(name)) return true;
      return value !== null && value !== '' && !(Array.isArray(value) && value.length === 0);
    }),
  );
}

export function builtinProvider(_settings: FlowSettings): Provider {
  return {
    userMessage: (text) => ({ role: 'user', content: text }) satisfies Prompt,

    // The model has no tool protocol, so results go back to it as plain text.
    toolResults: (results) => [
      {
        role: 'user',
        content: results
          .map((r) => `${r.isError ? 'The action' : 'Result of'} ${r.name}${r.isError ? ' failed' : ''}: ${r.content.slice(0, MAX_RESULT_CHARS)}`)
          .join('\n\n')
          // This is not the person speaking, and the model should not answer as if it were.
          .concat('\n\n(This is the outcome of your action, not a message from the person. Tell them what happened in a sentence or two, or take another action if one is still needed.)'),
      } satisfies Prompt,
    ],

    async turn({ system, messages, tools, signal, onText }): Promise<TurnResult> {
      const api = languageModel();
      const status = await builtinStatus();
      if (!api || status !== 'available') {
        throw new ProviderUnavailableError(
          status === 'unsupported' || status === 'unavailable'
            ? 'This computer or Chrome version cannot run the built-in model.'
            : 'The built-in model has not been downloaded yet. Set it up in Flow settings.',
        );
      }
      const history = (messages as Prompt[]).slice(-MAX_MESSAGES);
      const last = history[history.length - 1];
      const instructions = `${system}

You can act by choosing one of these actions:
${toolList(tools)}

Answer with one JSON object and nothing else: {"action": "<an action name, or ${REPLY}>", "reply": "<what to say to the person, when action is ${REPLY}; otherwise empty>"}. If you choose an action you will be asked for its details next.
Use "${REPLY}" when you can answer, or once an action's result tells you what you needed. Take one action at a time.
In "reply", write plain sentences for the person: no lists, no asterisks, no code formatting, and never mention JSON, actions or tool names. Copy names and numbers exactly as the person gave them.
You cannot do anything by saying it. To pause, start, save, close, open or group something you must choose that action. Never tell the person something was done unless an action's result in this conversation says so.
Only state facts that appear in an action's result. Never invent tab names, addresses, times or numbers. If a result does not contain what was asked, say you do not know.`;

      // The request ends on the user's Stop or on the time limit, whichever comes first.
      const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
      const attempt = async (prompts: Prompt[]): Promise<{ action: string; reply: string; args: unknown }> => {
        const setup = { initialPrompts: [{ role: 'system' as const, content: instructions }, ...prompts.slice(0, -1)], signal: limit, ...BUILTIN_LANGUAGES };
        // A low temperature keeps a small model closer to what it was given. Where Chrome does not accept
        // the setting, the session is created with its defaults instead.
        const session = await api.create({ ...setup, temperature: 0.1, topK: 1 }).catch(() => api.create(setup));
        try {
          const first = await session.prompt(prompts[prompts.length - 1]?.content ?? '', { signal: limit, responseConstraint: choiceSchema(tools) });
          let choice: { action?: unknown; reply?: unknown };
          try {
            choice = JSON.parse(first) as typeof choice;
          } catch {
            // Not the JSON asked for; treat whatever it wrote as its reply.
            return { action: REPLY, reply: first, args: {} };
          }
          const action = typeof choice.action === 'string' ? choice.action : REPLY;
          const reply = typeof choice.reply === 'string' ? choice.reply : '';
          const chosen = tools.find((t) => t.name === action);
          if (!chosen || Object.keys(chosen.input_schema.properties).length === 0) return { action, reply, args: {} };
          // Held to this action's own schema, the model cannot leave out a required detail such as a name.
          const details = Object.entries(chosen.input_schema.properties)
            .map(([name, spec]) => `- ${name}${chosen.input_schema.required.includes(name) ? ' (required)' : ' (optional: include it whenever the person mentioned it)'}: ${spec.description ?? spec.type}`)
            .join('\n');
          const second = await session.prompt(`Give the details for ${chosen.name} as one JSON object, taken from what the person asked for:\n${details}`, {
            signal: limit,
            responseConstraint: chosen.input_schema,
          });
          let args: unknown = {};
          try {
            args = JSON.parse(second);
          } catch {
            // Left empty; the agent's own check reports what is missing.
          }
          return { action, reply, args };
        } finally {
          session.destroy();
        }
      };

      let answer: Awaited<ReturnType<typeof attempt>>;
      try {
        answer = await attempt(history);
      } catch (error) {
        if (signal.aborted) throw error;
        if (limit.aborted) throw new Error('The built-in model took too long to answer. Try again, or ask for something simpler.');
        // Too much for the model's memory: try once more with only the latest message.
        if (error instanceof DOMException && error.name === 'QuotaExceededError' && last) answer = await attempt([last]);
        else if (error instanceof DOMException && error.name === 'NotSupportedError') throw new ProviderUnavailableError('The built-in model cannot handle this request.');
        else throw error;
      }

      if (!tools.some((t) => t.name === answer.action) && last && claimsWithoutActing(answer.reply, last.content)) {
        // It said it was done but did nothing. Give it one chance to take the action for real.
        const nudge: Prompt = { role: 'user', content: `${last.content}\n\n(Nothing has been done yet. If this needs an action, choose that action now instead of replying.)` };
        answer = await attempt([...history.slice(0, -1), nudge]).catch(() => answer);
        if (!tools.some((t) => t.name === answer.action) && claimsWithoutActing(answer.reply, last.content)) {
          answer = { action: REPLY, reply: 'I could not do that. Please ask again in different words, or use the buttons in SmartFlow.', args: {} };
        }
      }

      const tool = tools.find((t) => t.name === answer.action);
      if (!tool) {
        // Tool names and code marks sometimes leak into its wording; they mean nothing to the person.
        const text = answer.reply
          .replace(/[`´ˋ]/g, '')
          .replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (name) => name.replace(/_/g, ' '))
          .trim();
        if (text) onText(text);
        return { assistant: { role: 'assistant', content: JSON.stringify({ action: REPLY, reply: text }) } satisfies Prompt, text, toolCalls: [], stop: 'end' };
      }
      const input = tidyArgs(tool, answer.args);
      const call: ToolCall = { id: `sff-${crypto.randomUUID()}`, name: tool.name, input };
      return { assistant: { role: 'assistant', content: JSON.stringify({ action: tool.name, args: input }) } satisfies Prompt, text: '', toolCalls: [call], stop: 'tools' };
    },

    listModels: async () => ['gemini-nano'],
  };
}
