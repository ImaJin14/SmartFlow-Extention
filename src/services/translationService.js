import { makeRequest, retry } from '../utils/apiUtils';

const GOOGLE_TRANSLATE_API_KEY = process.env.REACT_APP_GOOGLE_TRANSLATE_API_KEY;
const GOOGLE_TRANSLATE_API_URL = 'https://translation.googleapis.com/language/translate/v2';

class TranslationService {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Get supported languages
   * @returns {Promise<Array>} List of supported languages
   */
  async getSupportedLanguages() {
    try {
      const response = await makeRequest(
        `${GOOGLE_TRANSLATE_API_URL}/languages?key=${GOOGLE_TRANSLATE_API_KEY}&target=en`
      );
      return response.data.languages;
    } catch (error) {
      console.error('Error fetching supported languages:', error);
      throw error;
    }
  }

  /**
   * Translate text to target language
   * @param {string} text - Text to translate
   * @param {string} targetLang - Target language code
   * @param {string} sourceLang - Source language code (optional)
   * @returns {Promise<string>} Translated text
   */
  async translateText(text, targetLang, sourceLang = '') {
    // Check cache first
    const cacheKey = `${text}_${targetLang}_${sourceLang}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    try {
      const response = await retry(() => makeRequest(
        `${GOOGLE_TRANSLATE_API_URL}?key=${GOOGLE_TRANSLATE_API_KEY}`,
        {
          method: 'POST',
          body: JSON.stringify({
            q: text,
            target: targetLang,
            ...(sourceLang && { source: sourceLang })
          })
        }
      ));

      const translatedText = response.data.translations[0].translatedText;
      this.cache.set(cacheKey, translatedText);
      
      return translatedText;
    } catch (error) {
      console.error('Translation error:', error);
      throw error;
    }
  }

  /**
   * Batch translate multiple texts
   * @param {Array<string>} texts - Array of texts to translate
   * @param {string} targetLang - Target language code
   * @param {string} sourceLang - Source language code (optional)
   * @returns {Promise<Array<string>>} Array of translated texts
   */
  async batchTranslate(texts, targetLang, sourceLang = '') {
    try {
      const response = await retry(() => makeRequest(
        `${GOOGLE_TRANSLATE_API_URL}?key=${GOOGLE_TRANSLATE_API_KEY}`,
        {
          method: 'POST',
          body: JSON.stringify({
            q: texts,
            target: targetLang,
            ...(sourceLang && { source: sourceLang })
          })
        }
      ));

      return response.data.translations.map(t => t.translatedText);
    } catch (error) {
      console.error('Batch translation error:', error);
      throw error;
    }
  }

  /**
   * Detect language of text
   * @param {string} text - Text to detect language for
   * @returns {Promise<string>} Detected language code
   */
  async detectLanguage(text) {
    try {
      const response = await makeRequest(
        `${GOOGLE_TRANSLATE_API_URL}/detect?key=${GOOGLE_TRANSLATE_API_KEY}`,
        {
          method: 'POST',
          body: JSON.stringify({ q: text })
        }
      );

      return response.data.detections[0][0].language;
    } catch (error) {
      console.error('Language detection error:', error);
      throw error;
    }
  }

  /**
   * Clear translation cache
   */
  clearCache() {
    this.cache.clear();
  }
}

export const translationService = new TranslationService();