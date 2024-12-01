export default class PromptAPI {
    static MAX_TOKENS = 1024;
    static SYSTEM_TOKENS = 26;
    static AVAILABLE_TOKENS = this.MAX_TOKENS - this.SYSTEM_TOKENS;

    static async isSupported() {
        if (!window.ai?.promptModel) {
            throw new Error('AI Prompt API is not supported in this browser');
        }
        const capabilities = await window.ai.promptModel.capabilities();
        return capabilities.available !== 'no';
    }

    static async create(config = { temperature: 0.7, topK: 3, systemPrompt: 'You are a helpful assistant.' }, progressCallback) {
        const capabilities = await window.ai.promptModel.capabilities();
        const session = await window.ai.promptModel.create(config, progressCallback);

        if (capabilities.available === 'after-download') {
            session.addEventListener('downloadprogress', progressCallback);
            await session.ready;
        }

        return session;
    }

    static validatePrompt(text) {
        const estimatedTokens = Math.ceil(text.length / 4); // Rough estimate: 1 token ≈ 4 characters
        if (estimatedTokens > this.AVAILABLE_TOKENS) {
            throw new Error(`Prompt may exceed available token limit of ${this.AVAILABLE_TOKENS}`);
        }
    }
}
