export default class WriteAPI {
    static async isSupported() {
        if (!window.ai?.writer) {
            throw new Error('AI Writing is not supported in this browser');
        }
        const capabilities = await window.ai.writer.capabilities();
        return capabilities.available !== 'no';
    }

    static async create(config = { style: 'professional', tone: 'neutral', format: 'markdown' }, progressCallback) {
        const capabilities = await window.ai.writer.capabilities();
        const session = await window.ai.writer.create(config, progressCallback);

        if (capabilities.available === 'after-download') {
            session.addEventListener('downloadprogress', progressCallback);
            await session.ready;
        }

        return session;
    }
}
