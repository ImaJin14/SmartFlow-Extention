import type { ToolSchema } from './types';

/**
 * Checks a model-supplied tool input against the tool's schema. Model output is
 * never trusted: a tool only runs when every required field is present and every
 * field has the declared type. Returns a description of the problem, or ''.
 */
export function validateInput(schema: ToolSchema, input: unknown): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'The input must be an object.';
  const record = input as Record<string, unknown>;
  for (const key of schema.required) {
    if (record[key] === undefined || record[key] === null) return `Missing required field "${key}".`;
  }
  for (const [key, value] of Object.entries(record)) {
    const spec = schema.properties[key];
    if (!spec) return `Unknown field "${key}".`;
    if (value === undefined || value === null) continue;
    if (spec.type === 'array') {
      if (!Array.isArray(value)) return `"${key}" must be a list.`;
      const itemType = spec.items?.type;
      if (itemType && !value.every((v) => matches(itemType, v))) return `Every item in "${key}" must be ${article(itemType)} ${itemType}.`;
    } else if (!matches(spec.type, value)) {
      return `"${key}" must be ${article(spec.type)} ${spec.type}.`;
    }
    if (spec.enum && !spec.enum.includes(String(value))) return `"${key}" must be one of: ${spec.enum.join(', ')}.`;
  }
  return '';
}

const article = (word: string) => (/^[aeiou]/.test(word) ? 'an' : 'a');

function matches(type: string, value: unknown): boolean {
  if (type === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === type;
}
