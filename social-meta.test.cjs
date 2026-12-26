const assert=require('node:assert/strict');
const {test}=require('node:test');
const {listPages,publish,publicAccount,validateSchedule,validUrl}=require('./social-meta');
const account={id:'101',name:'Church',token:'private-token',instagram:{id:'202',username:'church'}};
const image='data:image/jpeg;base64,/9j/2Q==';
const response=data=>({ok:true,json:async()=>data});
test('page access tokens stay out of display account data',async()=>{
    const list=await listPages('user-token',async(url,options)=>{
        assert.match(url,/v25\.0\/me\/accounts/);
        assert.equal(options.headers.Authorization,'Bearer user-token');
        return response({data:[{id:'101',name:'Church',access_token:'private-token',instagram_business_account:{id:'202',username:'church'}}]});
    });
    assert.deepEqual(list,[account]);
    assert.equal(publicAccount(list[0]).token,undefined);
});
test('Facebook scheduling first uploads an unpublished photo then creates a scheduled feed post',async()=>{
    const calls=[];
    const when=new Date(Date.now()+86400000).toISOString();
    const result=await publish(account,{platform:'facebook',caption:'Review me',image,when},async(url,options)=>{
        calls.push([url,options.body]);
        return response({id:calls.length===1?'303':'101_404'});
    });
    assert.equal(calls[0][1].get('published'),'false');
    assert.equal(calls[1][1].get('unpublished_content_type'),'SCHEDULED');
    assert.deepEqual(JSON.parse(calls[1][1].get('attached_media')),[{media_fbid:'303'}]);
    assert.equal(result.id,'101_404');
});
test('Instagram creates a container, checks readiness and publishes separately',async()=>{
    const calls=[];
    const result=await publish(account,{platform:'instagram',caption:'Reviewed',imageUrl:'https://church.example.com/day.jpg'},async(url,options)=>{
        calls.push([url,options.body]);
        return response(calls.length===1?{id:'303'}:calls.length===2?{status_code:'FINISHED'}:{id:'404'});
    });
    assert.match(calls[0][0],/202\/media$/);
    assert.match(calls[2][0],/202\/media_publish$/);
    assert.equal(calls[2][1].get('creation_id'),'303');
    assert.equal(result.id,'404');
});
test('invalid publishing requests never reach Meta',async()=>{
    const no=()=>{throw Error('Unexpected call');};
    await assert.rejects(publish(account,{platform:'instagram',caption:'ok',imageUrl:'http://localhost/a.jpg'},no),/HTTPS/);
    await assert.rejects(publish(account,{platform:'facebook',caption:'ok',image,when:new Date().toISOString()},no),/15 minutes/);
    await assert.rejects(publish(account,{platform:'instagram',caption:'ok',imageUrl:'https://example.com/a.jpg',when:new Date().toISOString()},no),/Business Suite/);
    assert.equal(validUrl('https://127.0.0.1/a.jpg'),false);
    assert.throws(()=>validateSchedule('invalid'));
});
