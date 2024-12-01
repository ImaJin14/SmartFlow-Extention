export default class SummarizationAPI {
    static MAX_CHARS = 4000;

    static async isSupported() {
        if (!window.ai?.summarizer) {
            throw new Error('AI Summarization is not supported in this browser');
        }
        const capabilities = await window.ai.summarizer.capabilities();
        return capabilities.available !== 'no';
    }

    static async create(config = { type: 'key_points', format: 'markdown', length: 'medium' }, progressCallback) {
        const capabilities = await window.ai.summarizer.capabilities();
        const session = await window.ai.summarizer.create(config, progressCallback);

        if (capabilities.available === 'after-download') {
            session.addEventListener('downloadprogress', progressCallback);
            await session.ready;
        }

        return session;
    }

    static validateContent(text) {
        if (text.length > this.MAX_CHARS) {
            throw new Error(`Text exceeds maximum length of ${this.MAX_CHARS} characters`);
        }
    }
}
