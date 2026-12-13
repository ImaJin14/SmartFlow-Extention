export type ProviderName = 'anthropic' | 'openai' | 'gemini' | 'builtin';
export type SpeakMode = 'voice' | 'always' | 'never';
/** When the wake phrase is listened for: never, while the panel is open, or all the time. */
export type ListenMode = 'off' | 'panel' | 'always';

export interface FlowSettings {
  provider: ProviderName;
  anthropicKey: string;
  openaiKey: string;
  geminiKey: string;
  /** The built-in model needs no key; this is 'on' once the user has set it up, '' otherwise. */
  builtinKey: string;
  anthropicModel: string;
  openaiModel: string;
  geminiModel: string;
  builtinModel: string;
  /** Optional replacement API address, for a proxy. Empty means the provider's own API. */
  anthropicBaseUrl: string;
  openaiBaseUrl: string;
  geminiBaseUrl: string;
  builtinBaseUrl: string;
  /** When Flow reads its replies aloud: after a spoken request, always, or never. */
  speak: SpeakMode;
  /** Keep listening for "Hey Flow" while the side panel is open. */
  listen: ListenMode;
  /** Ask before every action that changes a page or closes tabs, not only risky ones. */
  confirmAll: boolean;
  /** If the chosen provider cannot answer (no credit, rejected key, rate limit), use another saved key. */
  fallback: boolean;
  /** Offer tidy-up suggestions when the side panel opens. */
  suggestions: boolean;
}

export interface Memory {
  id: string;
  text: string;
  createdAt: number;
}

export type Risk = 'safe' | 'sensitive' | 'irreversible';

/** A JSON Schema object, limited to the parts Flow's tools use. */
export interface ToolSchema {
  type: 'object';
  properties: Record<string, { type: string; description?: string; enum?: string[]; items?: { type: string } }>;
  required: string[];
}

export interface ToolSpec {
  name: string;
  description: string;
  input_schema: ToolSchema;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  /** Set when the model's arguments could not be parsed; the tool is not run. */
  invalid?: string;
}

export interface ToolResult {
  id: string;
  name: string;
  content: string;
  isError: boolean;
}

export type StopReason = 'end' | 'tools' | 'max_tokens' | 'refusal';

export interface TurnResult {
  /** The provider's own assistant message, stored untouched and sent back on the next request. */
  assistant: unknown;
  text: string;
  toolCalls: ToolCall[];
  stop: StopReason;
}

export interface TurnRequest {
  system: string;
  /** Provider-format messages, exactly as returned by this provider earlier. */
  messages: unknown[];
  tools: ToolSpec[];
  signal: AbortSignal;
  onText: (delta: string) => void;
  /** The request is being sent again from the start; discard any text streamed so far. */
  onRestart?: () => void;
}

export interface Provider {
  userMessage(text: string): unknown;
  toolResults(results: ToolResult[]): unknown[];
  turn(request: TurnRequest): Promise<TurnResult>;
  /** Turns a recording (WAV, base64) into text, on providers that accept audio. */
  transcribe?(wavBase64: string): Promise<string>;
  listModels(): Promise<string[]>;
}

export type ItemKind = 'user' | 'assistant' | 'action' | 'note' | 'error';
export type ActionStatus = 'running' | 'done' | 'failed' | 'denied';

/** One row of the conversation as the side panel shows it. */
export interface ChatItem {
  id: string;
  kind: ItemKind;
  text: string;
  at: number;
  status?: ActionStatus;
  viaVoice?: boolean;
}

/** Something Flow is waiting on the user for before it continues. */
export interface Pending {
  id: string;
  kind: 'confirm' | 'site';
  title: string;
  detail: string;
  /** For `site`: the origin pattern to request, e.g. https://example.com/* */
  origin?: string;
  /** Identifies exactly what was shown to the user, so a yes cannot be applied to anything else. */
  fingerprint: string;
  /** Must be answered with a click: a voice heard nearby is not enough for this one. */
  clickOnly: boolean;
}

/** Tool calls from the model's last message, worked through one at a time so a pause can resume. */
export interface Work {
  calls: ToolCall[];
  results: ToolResult[];
  /** Fingerprints of the calls the user has approved. */
  approved: string[];
}

export type Status = 'idle' | 'thinking' | 'acting' | 'waiting';

export interface FlowState {
  provider: ProviderName;
  items: ChatItem[];
  /** Provider-format conversation. Opaque here; only the provider module reads it. */
  api: unknown[];
  status: Status;
  pending: Pending | null;
  work: Work | null;
  steps: number;
  /** The current turn began with a spoken request. */
  voiceTurn: boolean;
  /** The window whose side panel sent the current request. */
  windowId?: number;
  /** Text from a web page has entered this conversation. See SafetyContext.tainted. */
  tainted: boolean;
  /** Tabs closed so far in the current request. */
  closed: number;
  /** Spoken follow-ups taken since the wake phrase was last said. */
  followUps: number;
}

export interface Suggestion {
  id: string;
  label: string;
  prompt: string;
}

/** Requests the side panel and settings page can make of the background worker. */
export interface FlowApi {
  send: { req: { text: string; viaVoice?: boolean; windowId?: number; followUp?: boolean }; res: null };
  stop: { req: Record<string, never>; res: null };
  confirm: { req: { id: string; approve: boolean }; res: null };
  reset: { req: Record<string, never>; res: null };
  suggestions: { req: { windowId?: number }; res: Suggestion[] };
  'settings.update': { req: Partial<FlowSettings>; res: FlowSettings };
  models: { req: { provider: ProviderName }; res: string[] };
  'memory.delete': { req: { id: string }; res: null };
  /** Try the background listener again, e.g. after the microphone was allowed. */
  'wake.retry': { req: Record<string, never>; res: null };
}

export type FlowApiName = keyof FlowApi;
