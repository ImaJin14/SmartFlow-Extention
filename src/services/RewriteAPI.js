export default class RewriteAPI {
    static async isSupported() {
        if (!window.ai?.rewriter) {
            throw new Error('AI Rewriting is not supported in this browser');
        }
        const capabilities = await window.ai.rewriter.capabilities();
        return capabilities.available !== 'no';
    }

    static async create(config = { style: 'standard', tone: 'neutral', format: 'markdown', preserveMeaning: true }, progressCallback) {
        const capabilities = await window.ai.rewriter.capabilities();
        const session = await window.ai.rewriter.create(config, progressCallback);

        if (capabilities.available === 'after-download') {
            session.addEventListener('downloadprogress', progressCallback);
            await session.ready;
        }

        return session;
    }
}
