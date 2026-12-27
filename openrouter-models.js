const AUTO_FREE_MODEL = 'openrouter/free';
const PROVIDERS = ['copilot', 'gemini', 'openai', 'openrouter'];
const MODEL_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:@+~/-]{0,239}$/;

function chooseProvider(requested, configs) {
    if (requested !== undefined && !PROVIDERS.includes(requested)) throw new Error('Select a valid AI provider in Settings.');
    const provider = requested || PROVIDERS.find(id => configs[id]?.token);
    if (!provider || !configs[provider]?.token) throw new Error('No API key is saved for the selected AI provider. Open AI settings and save its key.');
    return provider;
}

function isFreePricing(pricing) {
    if (!pricing || typeof pricing !== 'object') return false;
    const zero = value => (typeof value === 'string' && value.trim() !== '' || typeof value === 'number') && Number.isFinite(Number(value)) && Number(value) === 0;
    return zero(pricing.prompt) && zero(pricing.completion) && Object.entries(pricing).every(([key,value]) => value == null || zero(value) || key === 'overrides' && Array.isArray(value) && value.length === 0);
}

function normalizeModels(data) {
    if (!Array.isArray(data)) throw new Error('OpenRouter returned an invalid model catalogue.');
    const models = new Map();
    for (const entry of data) {
        if (!entry || typeof entry.id !== 'string' || !MODEL_ID.test(entry.id) || !entry.id.includes('/') || entry.id === AUTO_FREE_MODEL) continue;
        const input = entry.architecture?.input_modalities;
        const output = entry.architecture?.output_modalities;
        if (Array.isArray(input) && !input.includes('text') || Array.isArray(output) && !output.includes('text')) continue;
        const contextLength = Number(entry.context_length);
        models.set(entry.id, {
            id: entry.id,
            name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.slice(0, 250) : entry.id,
            free: isFreePricing(entry.pricing),
            contextLength: Number.isFinite(contextLength) && contextLength > 0 ? contextLength : 0,
        });
    }
    return [...models.values()].sort((a,b) => Number(b.free) - Number(a.free) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

async function fetchOpenRouterModels(apiKey, fetcher = fetch) {
    if (typeof apiKey !== 'string' || !apiKey.trim()) throw new Error('Save your OpenRouter API key first.');
    let response;
    try {
        response = await fetcher('https://openrouter.ai/api/v1/models?input_modalities=text&output_modalities=text&endpoints=%2Fapi%2Fv1%2Fchat%2Fcompletions', {
            headers: { Authorization: 'Bearer ' + apiKey, Accept: 'application/json' },
            signal: AbortSignal.timeout(15000),
            redirect: 'error',
        });
    } catch {
        throw new Error('Could not reach OpenRouter. Check your internet connection and refresh the models.');
    }
    if (!response.ok) {
        if (response.status === 401 || response.status === 403) throw new Error('OpenRouter rejected the API key. Check the key in AI settings.');
        if (response.status === 429) throw new Error('OpenRouter is rate limiting requests. Try again later.');
        throw new Error('OpenRouter model catalogue is temporarily unavailable (HTTP ' + response.status + ').');
    }
    const body = await response.json();
    return normalizeModels(body?.data);
}

async function resolveOpenRouterModel(apiKey, requested, allowPaid, fetcher = fetch) {
    const model = requested === undefined || requested === '' ? AUTO_FREE_MODEL : requested;
    if (model === AUTO_FREE_MODEL) return { id: AUTO_FREE_MODEL, free: true };
    if (typeof model !== 'string' || !MODEL_ID.test(model) || !model.includes('/')) throw new Error('Select an available OpenRouter model or AutoFree.');
    const models = await fetchOpenRouterModels(apiKey, fetcher);
    const selected = models.find(item => item.id === model);
    if (!selected) throw new Error('The selected OpenRouter model is no longer available. Open AI settings and select AutoFree or another model.');
    if (!selected.free && allowPaid !== true) throw new Error('This OpenRouter model may charge credits. Choose AutoFree or confirm a paid model before generating.');
    return selected;
}

function createOpenRouterCompletion(client, selected, prompt, final = false) {
    return client.chat.completions.create({
        model: selected.id,
        ...(selected.free ? { provider: { max_price: { prompt: 0, completion: 0, request: 0 } } } : {}),
        messages: [{ role: 'user', content: prompt }],
        max_tokens: final ? (selected.free ? 4096 : 8000) : (selected.free ? 2048 : 4000),
    });
}

function openRouterError(error, free) {
    const status = Number(error?.status || error?.statusCode || error?.error?.code);
    if (status === 401 || status === 403) return new Error('OpenRouter rejected your key or account permissions. Check AI settings.');
    if (status === 429) return new Error('OpenRouter rate limit reached. Try again later. No paid model was substituted.');
    if (status === 402) return new Error(free ? 'OpenRouter could not fulfill this free request. Check your account limits or try again later. No paid model was substituted.' : 'OpenRouter credits are insufficient for the selected model.');
    if (status === 404 || status === 503 || status === 502) return new Error('The selected OpenRouter route is temporarily unavailable. Try AutoFree or retry later.');
    if (String(error?.message).startsWith('The transcript is too long')) return new Error('The transcript is too long to summarize reliably. Try a shorter section.');
    if (status === 400 || status === 413) return new Error('OpenRouter could not process this request. Try a shorter transcript or select another compatible model.');
    if (error?.message === 'No content returned') return new Error('The selected OpenRouter model returned no text. Retry or select another free model.');
    return new Error('OpenRouter analysis failed. Check your internet connection and try again.');
}

module.exports = { AUTO_FREE_MODEL, chooseProvider, normalizeModels, fetchOpenRouterModels, resolveOpenRouterModel, createOpenRouterCompletion, openRouterError };
