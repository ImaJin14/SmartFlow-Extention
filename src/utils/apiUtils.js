/**
 * Utility functions for API calls
 */

/**
 * API request timeout in milliseconds
 */
const REQUEST_TIMEOUT = 30000;

/**
 * Custom error for API calls
 */
export class APIError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
    this.name = 'APIError';
  }
}

/**
 * Makes an API request with timeout
 * @param {Promise} promise - API promise
 * @param {number} timeout - Timeout in milliseconds
 * @returns {Promise} API response
 */
const withTimeout = (promise, timeout = REQUEST_TIMEOUT) => {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new APIError('Request timeout')), timeout)
    )
  ]);
};

/**
 * Makes an API request
 * @param {string} url - API endpoint
 * @param {Object} options - Request options
 * @returns {Promise} API response
 */
export const makeRequest = async (url, options = {}) => {
  const defaultOptions = {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    },
    timeout: REQUEST_TIMEOUT,
    ...options
  };

  try {
    const response = await withTimeout(
      fetch(url, defaultOptions),
      defaultOptions.timeout
    );

    if (!response.ok) {
      throw new APIError(
        'API request failed',
        response.status,
        await response.json()
      );
    }

    return await response.json();
  } catch (error) {
    if (error instanceof APIError) {
      throw error;
    }
    throw new APIError(error.message);
  }
};

/**
 * Retries an API request
 * @param {Function} fn - API request function
 * @param {number} retries - Number of retries
 * @param {number} delay - Delay between retries in milliseconds
 * @returns {Promise} API response
 */
export const retry = async (fn, retries = 3, delay = 1000) => {
  try {
    return await fn();
  } catch (error) {
    if (retries === 0) throw error;
    await new Promise(resolve => setTimeout(resolve, delay));
    return retry(fn, retries - 1, delay * 2);
  }
};

/**
 * Rate limits API requests
 * @param {Function} fn - API request function
 * @param {number} limit - Request limit
 * @param {number} interval - Time interval in milliseconds
 * @returns {Function} Rate limited function
 */
export const rateLimit = (fn, limit = 10, interval = 60000) => {
  const requests = [];
  
  return async (...args) => {
    const now = Date.now();
    requests.push(now);
    
    const windowStart = now - interval;
    while (requests.length && requests[0] <= windowStart) {
      requests.shift();
    }
    
    if (requests.length > limit) {
      throw new APIError('Rate limit exceeded');
    }
    
    return fn(...args);
  };
};

/**
 * Caches API responses
 * @param {Function} fn - API request function
 * @param {number} ttl - Cache TTL in milliseconds
 * @returns {Function} Cached function
 */
export const withCache = (fn, ttl = 300000) => {
  const cache = new Map();
  
  return async (...args) => {
    const key = JSON.stringify(args);
    const cached = cache.get(key);
    
    if (cached && Date.now() - cached.timestamp < ttl) {
      return cached.data;
    }
    
    const data = await fn(...args);
    cache.set(key, { data, timestamp: Date.now() });
    return data;
  };
};

export default {
  makeRequest,
  retry,
  rateLimit,
  withCache,
  APIError
};