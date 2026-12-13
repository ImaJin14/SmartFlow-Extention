/**
 * The chosen model cannot be used with this key: it does not exist, the key has no access
 * to it, or its quota is used up. With automatic selection, the next model is tried instead.
 */
export class ModelUnavailableError extends Error {
  override name = 'ModelUnavailableError';
}

/**
 * This provider cannot answer right now for a reason another provider would not share:
 * the account has no credit, the key was rejected, or the key is being rate-limited.
 * When the user has saved other keys, Flow moves on to one of those.
 */
export class ProviderUnavailableError extends Error {
  override name = 'ProviderUnavailableError';
}
