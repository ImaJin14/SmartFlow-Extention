export default class TranslationAPI {
    static async isSupported() {
        if (!window.ai?.translator) {
            throw new Error('AI Translation is not supported in this browser');
        }
        const capabilities = await window.ai.translator.capabilities();
        return capabilities.available !== 'no';
    }

    static async create(config = { sourceLanguage: 'auto', targetLanguage: 'en' }, progressCallback) {
        const capabilities = await window.ai.translator.capabilities();
        const session = await window.ai.translator.create(config, progressCallback);

        if (capabilities.available === 'after-download') {
            session.addEventListener('downloadprogress', progressCallback);
            await session.ready;
        }

        return session;
    }
}
