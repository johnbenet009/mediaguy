const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { normalizeProviderModels, fetchProviderModels, resolveProviderModel, providerError, createOpenAICompletion } = require('./ai-models');

const gemini = id => ({ name:'models/'+id, displayName:id, supportedGenerationMethods:['generateContent'] });

test('Gemini dynamically filters models that support generateContent and text output', () => {
    const models = normalizeProviderModels('gemini', [gemini('gemini-future-text'),gemini('gemini-future-image'),gemini('gemini-future-tts'),{name:'models/embed',supportedGenerationMethods:['embedContent']},null,gemini('bad model')]);
    assert.deepEqual(models.map(m=>m.id),['gemini-future-text']);
});

test('Gemini loads all catalogue pages using header-only API key', async () => {
    const seen = [];
    const models = await fetchProviderModels('gemini','test-secret',async (url,options)=>{
        const parsed = new URL(url);
        assert.equal(parsed.origin,'https://generativelanguage.googleapis.com');
        assert.equal(parsed.pathname,'/v1beta/models');
        assert.equal(options.headers['x-goog-api-key'],'test-secret');
        assert.equal(options.redirect,'error');
        assert.ok(!url.includes('test-secret'));
        seen.push(parsed.searchParams.get('pageToken'));
        return {ok:true,json:async()=> seen.length===1?{models:[gemini('future-one')],nextPageToken:'next'}:{models:[gemini('future-two')]}};
    });
    assert.deepEqual(seen,[null,'next']);
    assert.deepEqual(models.map(m=>m.id),['future-one','future-two']);
});

test('OpenAI filters known incompatible models and accepts future and fine-tuned text models', () => {
    const models = normalizeProviderModels('openai',['gpt-future','o99','ft:gpt-future:org:custom','gpt-image-42','whisper-1','text-embedding-new','gpt-realtime-experiment','gpt-audio','davinci-002'].map(id=>({id})));
    assert.deepEqual(models.map(m=>m.id),['ft:gpt-future:org:custom','gpt-future','o99']);
});

test('OpenAI catalogue uses account key and pagination, never sends key in URL', async () => {
    let page=0;
    const models=await fetchProviderModels('openai','secret',async(url,options)=>{
        page++;
        assert.equal(new URL(url).origin,'https://api.openai.com');
        assert.equal(options.headers.Authorization,'Bearer secret');
        assert.equal(new URL(url).searchParams.get('after'),page===1?null:'gpt-future');
        return {ok:true,json:async()=>page===1?{data:[{id:'gpt-future'}],has_more:true,last_id:'gpt-future'}:{data:[{id:'gpt-other'}],has_more:false}};
    });
    assert.equal(models.length,2);
});

test('Copilot catalogue respects policy and returns provider model identifiers', ()=>{
    assert.deepEqual(normalizeProviderModels('copilot',[{id:'new-model',name:'New model',policy:{state:'enabled'}},{id:'blocked',policy:{state:'disabled'}},{id:'consent',policy:{state:'unconfigured'}},{id:'default-model'}]).map(x=>x.id),['default-model','new-model']);
});

test('No stale model or missing selection is silently substituted', ()=>{
    const models=[{id:'new-model',name:'New'}];
    for(const provider of ['copilot','gemini','openai']){
        assert.equal(resolveProviderModel(provider,'new-model',models).id,'new-model');
        assert.throws(()=>resolveProviderModel(provider,'retired',models),/no longer available/);
        assert.throws(()=>resolveProviderModel(provider,undefined,models),/select a model/);
    }
});

test('Catalogue and analysis failures return useful errors without exposing request secrets', async()=>{
    for(const [status,match] of [[401,/rejected/],[429,/usage limit/],[503,/temporarily unavailable/]]){
        await assert.rejects(fetchProviderModels('gemini','secret',async()=>({ok:false,status})),match);
    }
    const error = providerError('gemini',{status:404,message:'https://example.test/?key=secret'});
    assert.match(error.message,/Refresh models/);
    assert.doesNotMatch(error.message,/secret|https/);
    await assert.rejects(fetchProviderModels('gemini','secret',async()=>({ok:true,json:async()=>({models:[],nextPageToken:'repeat'})})),/incomplete/);
});

test('OpenAI sends selected model and current token cap for every generation stage', async()=>{
    const calls=[];
    const client={chat:{completions:{create:async request=>{calls.push(request);return {choices:[{message:{content:'text'}}]};}}}};
    for(const final of [false,false,true]) await createOpenAICompletion(client,'gpt-future','test',final);
    assert.deepEqual(calls.map(c=>c.model),['gpt-future','gpt-future','gpt-future']);
    assert.deepEqual(calls.map(c=>c.max_completion_tokens),[4000,4000,8000]);
    assert.ok(calls.every(c=>!('max_tokens' in c)));
});

test('Backend and frontend wire live model selection for every provider', ()=>{
    const main=fs.readFileSync('main.js','utf8');
    const ui=fs.readFileSync('vite-core/src/components/TranscribeTab.tsx','utf8');
    const gemini=main.slice(main.indexOf('async function analyzeWithGemini'),main.indexOf('async function analyzeWithOpenAI'));
    const openai=main.slice(main.indexOf('async function analyzeWithOpenAI'),main.indexOf('async function analyzeWithOpenRouter'));
    const copilot=main.slice(main.indexOf('async function analyzeWithCopilot'),main.indexOf('async function analyzeWithGemini'));
    assert.match(gemini,/getGenerativeModel\(\{ model: selectedModel \}\)/);
    assert.equal((openai.match(/createOpenAICompletion\(openai, selectedModel/g)||[]).length,3);
    assert.match(copilot,/model: selected.id/);
    assert.match(copilot,/client.listModels\(\)/);
    assert.match(main,/resolveProviderModel\(provider, request\?\.model/);
    assert.match(ui,/model: aiProvider === 'openrouter' \? undefined : directModels\[aiProvider\]/);
    assert.doesNotMatch(ui,/gemini-1\.5-flash|gpt-4o-mini/);
    assert.ok(require('./package.json').build.files.includes('ai-models.js'));
});
