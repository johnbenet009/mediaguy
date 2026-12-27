const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { AUTO_FREE_MODEL, chooseProvider, normalizeModels, fetchOpenRouterModels, resolveOpenRouterModel, createOpenRouterCompletion, openRouterError } = require('./openrouter-models');

const free = { id:'vendor/new-chat:free', name:'Brand new free model', pricing:{ prompt:'0', completion:'0', request:'0' }, architecture:{ input_modalities:['text','image'], output_modalities:['text'] } };
const paid = { id:'vendor/new-paid', name:'Paid chat', pricing:{ prompt:'0.000001', completion:'0.000002' }, architecture:{ input_modalities:['text'], output_modalities:['text'] } };
const mockCatalog = async () => ({ ok:true, json:async()=>({ data:[free,paid] }) });

test('AutoFree is the default request-time router and does not require a catalogue call', async () => {
    const fetcher = async () => { throw new Error('AutoFree should not load models'); };
    assert.deepEqual(await resolveOpenRouterModel('test-key',undefined,false,fetcher), {id:AUTO_FREE_MODEL,free:true});
    assert.deepEqual(await resolveOpenRouterModel('test-key',AUTO_FREE_MODEL,true,fetcher), {id:AUTO_FREE_MODEL,free:true});
});

test('catalogue separates free and paid text models, excludes incompatible and unsafe entries', () => {
    const rows = normalizeModels([paid,free,{...free,id:'vendor/voice',architecture:{input_modalities:['audio'],output_modalities:['text']}},{...free,id:'vendor/image',architecture:{input_modalities:['text'],output_modalities:['image']}},{...free,id:'unsafe model'},{...free,id:'vendor/unknown',pricing:{prompt:'-1',completion:'-1'}},{...free,id:'vendor/changed',pricing:{prompt:'0',completion:'0',request:'0.1'}},{...free,id:'vendor/another',pricing:{prompt:'0',completion:'0',overrides:[]}}]);
    assert.equal(rows.length,5);
    assert.deepEqual(rows.filter(row=>row.free).map(row=>row.id).sort(),['vendor/another','vendor/new-chat:free']);
    assert.equal(rows.find(row=>row.id==='vendor/unknown').free,false);
    assert.equal(rows.find(row=>row.id==='vendor/changed').free,false);
});

test('authenticated catalogue fetch uses the official model endpoint with text filters', async () => {
    const models = await fetchOpenRouterModels('test-key', async (url, options) => {
        assert.equal(new URL(url).origin,'https://openrouter.ai');
        assert.equal(new URL(url).pathname,'/api/v1/models');
        assert.equal(new URL(url).searchParams.get('input_modalities'),'text');
        assert.equal(options.headers.Authorization,'Bearer test-key');
        assert.equal(options.redirect,'error');
        return mockCatalog();
    });
    assert.equal(models.length,2);
    await assert.rejects(fetchOpenRouterModels('test-key',async()=>({ok:false,status:401})),/rejected the API key/);
    await assert.rejects(fetchOpenRouterModels('test-key',async()=>({ok:false,status:429})),/rate limiting/);
});

test('manual model is revalidated at use and cannot charge without explicit consent', async () => {
    assert.equal((await resolveOpenRouterModel('test-key',free.id,false,mockCatalog)).id,free.id);
    await assert.rejects(resolveOpenRouterModel('test-key',paid.id,false,mockCatalog),/may charge credits/);
    assert.equal((await resolveOpenRouterModel('test-key',paid.id,true,mockCatalog)).id,paid.id);
    await assert.rejects(resolveOpenRouterModel('test-key','vendor/retired:free',false,mockCatalog),/no longer available/);
    await assert.rejects(resolveOpenRouterModel('test-key',free.id,false,async()=>({ok:true,json:async()=>({data:[{...free,pricing:paid.pricing}]})})),/may charge credits/);
});

test('free model requests have zero price caps on summaries and final drafts, paid requests use selected ID', async () => {
    const requests = [];
    const client = {chat:{completions:{create:async request=>{requests.push(request);return {model:request.model,choices:[{message:{content:'test'}}]};}}}};
    for(const final of [false,true]) await createOpenRouterCompletion(client,{id:AUTO_FREE_MODEL,free:true},'test',final);
    await createOpenRouterCompletion(client,{id:free.id,free:true},'test',true);
    await createOpenRouterCompletion(client,{id:paid.id,free:false},'test',true);
    assert.deepEqual(requests.map(r=>r.model),[AUTO_FREE_MODEL,AUTO_FREE_MODEL,free.id,paid.id]);
    for(const r of requests.slice(0,3)) assert.deepEqual(r.provider.max_price,{prompt:0,completion:0,request:0});
    assert.equal(requests[3].provider,undefined);
    assert.ok(requests[0].max_tokens < requests[1].max_tokens);
});

test('explicit provider is honored and missing key does not fall back to another provider', () => {
    const configs = {copilot:{token:'c'},openai:{token:'paid'},openrouter:{token:'r'}};
    assert.equal(chooseProvider('openrouter',configs),'openrouter');
    assert.equal(chooseProvider(undefined,configs),'copilot');
    assert.throws(()=>chooseProvider('gemini',configs),/No API key/);
    assert.throws(()=>chooseProvider('not-a-provider',configs),/valid AI provider/);
    assert.match(openRouterError({status:429},true).message,/No paid model was substituted/);
});

test('all OpenRouter analysis stages call the constrained request helper and no hardcoded model remains', () => {
    const main = fs.readFileSync('main.js','utf8');
    const section = main.slice(main.indexOf('async function analyzeWithOpenRouter('),main.indexOf('// Bible projection window support'));
    assert.equal((section.match(/createOpenRouterCompletion\(/g)||[]).length,3);
    assert.doesNotMatch(section,/anthropic\/claude-3\.5-sonnet/);
    assert.match(main,/operatorHandle\('openrouter-models'/);
    assert.match(fs.readFileSync('preload.js','utf8'),/getOpenRouterModels/);
    assert.ok(require('./package.json').build.files.includes('openrouter-models.js'));
});
