const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:@+~/-]{0,239}$/;
const names = { gemini: 'Google Gemini', openai: 'OpenAI', copilot: 'GitHub Copilot' };
class CatalogueError extends Error {}
const excluded = /(?:^|[-_/])(?:embedding[s]?|embed|whisper|tts|speech|transcribe|transcription|audio|realtime|image|imagen|dall-e|moderation|search|rerank|computer-use|live|veo|lyria|sora|deep-research|codex)(?:$|[-_/])/i;

function normalizeProviderModels(provider, rows) {
    if (!Array.isArray(rows)) throw new CatalogueError('The provider returned an invalid model catalogue.');
    const models = new Map();
    for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const id = provider === 'gemini' ? (typeof row.name === 'string' && row.name.startsWith('models/') ? row.name.slice(7) : '') : row.id;
        if (typeof id !== 'string' || !ID.test(id)) continue;
        if (provider === 'gemini' && (!Array.isArray(row.supportedGenerationMethods) || !row.supportedGenerationMethods.includes('generateContent') || excluded.test(id))) continue;
        if (provider === 'openai' && (excluded.test(id) || /^(?:babbage|davinci)(?:-|$)/i.test(id) || row.shutdown_date && Date.parse(row.shutdown_date) <= Date.now())) continue;
        if (provider === 'copilot' && row.policy?.state && row.policy.state !== 'enabled') continue;
        const name = provider === 'gemini' ? row.displayName : row.name;
        models.set(id, { id, name: typeof name === 'string' && name.trim() ? name.slice(0, 250) : id });
    }
    return [...models.values()].sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

async function fetchProviderModels(provider, key, fetcher = fetch) {
    if (provider !== 'gemini' && provider !== 'openai') throw new CatalogueError('Select a valid AI provider.');
    if (!key) throw new CatalogueError('Save your API key first.');
    const rows = [];
    const seen = new Set();
    let cursor = '';
    for (let page = 0; page < 100; page++) {
        const gemini = provider === 'gemini';
        const url = new URL(gemini ? 'https://generativelanguage.googleapis.com/v1beta/models' : 'https://api.openai.com/v1/models');
        if (gemini) url.searchParams.set('pageSize', '100');
        if (cursor) url.searchParams.set(gemini ? 'pageToken' : 'after', cursor);
        let response;
        try {
            response = await fetcher(url.href, { headers: gemini ? { 'x-goog-api-key': key, Accept: 'application/json' } : { Authorization: 'Bearer ' + key, Accept: 'application/json' }, signal: AbortSignal.timeout(15000), redirect: 'error' });
        } catch {
            throw new CatalogueError(names[provider] + ' could not be reached. Check your internet connection and refresh the models.');
        }
        if (!response.ok) {
            if (response.status === 400) throw new CatalogueError(names[provider] + ' could not load models. Check that your key is valid for this API.');
            throw providerError(provider, { status: response.status });
        }
        const body = await response.json();
        const data = gemini ? body.models : body.data;
        if (!Array.isArray(data)) throw new CatalogueError('The provider returned an invalid model catalogue.');
        rows.push(...data);
        const next = gemini ? body.nextPageToken : body.has_more ? body.last_id || data.at(-1)?.id : '';
        if (!next) {
            if (!gemini && body.has_more) throw new CatalogueError('The provider returned an incomplete model catalogue.');
            return normalizeProviderModels(provider, rows);
        }
        if (typeof next !== 'string' || seen.has(next)) throw new CatalogueError('The provider returned an incomplete model catalogue.');
        seen.add(next);
        cursor = next;
    }
    throw new CatalogueError('The model catalogue is too large. Refresh and try again.');
}

function resolveProviderModel(provider, requested, models) {
    if (typeof requested !== 'string' || !ID.test(requested)) throw new CatalogueError('Open AI settings and select a model for ' + names[provider] + '.');
    const selected = models.find(model => model.id === requested);
    if (!selected) throw new CatalogueError('The selected ' + names[provider] + ' model is no longer available for this account. Refresh the models in AI settings and choose another model.');
    return selected;
}

function providerError(provider, error) {
    if (error instanceof CatalogueError) return error;
    const name = names[provider] || 'AI provider';
    const status = Number(error?.status || error?.statusCode || error?.error?.code);
    if (status === 401 || status === 403) return new CatalogueError(name + ' rejected the key or account permissions. Check AI settings.');
    if (status === 404) return new CatalogueError('The selected ' + name + ' model or endpoint is unavailable. Refresh models in AI settings and choose another.');
    if (status === 429) return new CatalogueError(name + ' usage limit reached. Check your quota or try again later.');
    if (status === 402) return new CatalogueError(name + ' credits or billing need attention.');
    if (status === 400 || status === 413 || status === 422) return new CatalogueError(name + ' could not process this request. Select a compatible text model or try a shorter transcript.');
    if (status >= 500) return new CatalogueError(name + ' is temporarily unavailable. Try again later.');
    if (error?.message === 'No content returned') return new CatalogueError(name + ' returned no text. Try another model.');
    if (error?.message === 'The transcript is too long to summarize reliably. Try a shorter section.' || error?.message === 'Transcript requires more than 100 segments.') return new CatalogueError(error.message);
    return new CatalogueError(name + ' request failed. Check your internet connection, key and model in AI settings.');
}

function createOpenAICompletion(client, model, prompt, final = false) {
    return client.chat.completions.create({ model, messages: [{ role: 'user', content: prompt }], max_completion_tokens: final ? 8000 : 4000 });
}

module.exports = { normalizeProviderModels, fetchProviderModels, resolveProviderModel, providerError, createOpenAICompletion };
