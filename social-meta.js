const { isIP } = require('node:net');
const VERSION = 'v25.0';
const publicAccount = a => a ? {id:a.id,name:a.name,instagram:a.instagram || null} : null;
const numericId = id => typeof id === 'string' && /^\d{1,30}$/.test(id);
const validUrl = value => {
    try {
        const u=new URL(value);
        return u.protocol==='https:' && !u.username && !u.password && !u.port && !isIP(u.hostname) && !u.hostname.includes(':') && u.hostname.includes('.') && !/\.(local|localhost|internal|test|invalid|lan|home)$/i.test(u.hostname);
    } catch { return false; }
};
const validateSchedule = (value, now=Date.now()) => {
    const time=Date.parse(value);
    if (!Number.isFinite(time) || time < now+15*60000 || time > now+28*86400000) throw new Error('Choose a date 15 minutes to 28 days from now.');
    return Math.floor(time/1000);
};
async function graph(path, token, body, fetcher=fetch) {
    const response=await fetcher('https://graph.facebook.com/'+VERSION+'/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token},body,signal:AbortSignal.timeout(45000),redirect:'error'});
    const data=await response.json();
    if (!response.ok || data.error) {
        const code=data.error?.code;
        throw new Error(code===190?'Meta sign-in expired. Reconnect your account.':code===200||code===10?'Meta permission denied. Check your Page role and app permissions.':'Meta could not complete the request'+(Number.isInteger(code)?' (code '+code+')':'')+'. Check Business Suite before retrying.');
    }
    return data;
}
async function listPages(token, fetcher=fetch) {
    if(typeof token!=='string'||!/^[A-Za-z0-9._|-]+$/.test(token.trim())||token.length>10000) throw new Error('Enter a valid Meta user access token.');
    const accounts=[];
    let after='';
    for(let i=0;i<10;i++) {
        const query=new URLSearchParams({fields:'id,name,access_token,instagram_business_account{id,username}',limit:'100'});
        if(after) query.set('after',after);
        const data=await graph('me/accounts?'+query,token.trim(),undefined,fetcher);
        for(const a of data.data||[]) if(numericId(a.id)&&typeof a.access_token==='string') accounts.push({id:a.id,name:String(a.name||a.id),token:a.access_token,instagram:numericId(a.instagram_business_account?.id)?{id:a.instagram_business_account.id,username:String(a.instagram_business_account.username||'')}:null});
        if(!data.paging?.next||!data.paging?.cursors?.after) break;
        after=data.paging.cursors.after;
    }
    if(!accounts.length) throw new Error('No managed Facebook Pages found. Check your Page access and permissions.');
    return accounts;
}
async function publish(account, request, fetcher=fetch) {
    if(!account || !numericId(account.id)) throw new Error('Connect a Facebook Page first.');
    const {platform,caption,image,when,imageUrl}=request||{};
    if(typeof caption!=='string'||caption.length>2200) throw new Error('Caption must be at most 2,200 characters.');
    if(platform==='instagram') {
        if(when) throw new Error('Schedule Instagram posts in Business Suite.');
        if(!numericId(account.instagram?.id)) throw new Error('Link a professional Instagram account to your Facebook Page.');
        if(!validUrl(imageUrl)) throw new Error('Enter a publicly accessible HTTPS JPEG image URL.');
        const container=await graph(account.instagram.id+'/media',account.token,new URLSearchParams({image_url:imageUrl,caption}),fetcher);
        if(!numericId(container.id)) throw new Error('Meta did not return a media container.');
        let ready=false;
        for(let i=0;i<8;i++){
            const status=await graph(container.id+'?fields=status_code',account.token,undefined,fetcher);
            if(status.status_code==='FINISHED'){ready=true;break;}
            if(['ERROR','EXPIRED'].includes(status.status_code))throw new Error('Instagram could not process the image. Verify the public JPEG URL.');
            await new Promise(resolve=>setTimeout(resolve,1500));
        }
        if(!ready)throw new Error('Instagram image processing is not ready. Check Business Suite before trying again.');
        const result=await graph(account.instagram.id+'/media_publish',account.token,new URLSearchParams({creation_id:container.id}),fetcher);
        if(!numericId(result.id)) throw new Error('Publishing result uncertain. Check Business Suite.');
        return {id:result.id};
    }
    if(platform!=='facebook') throw new Error('Choose a supported platform.');
    const schedule=when?validateSchedule(when):null;
    if(typeof image!=='string'||image.length>28e6||!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image)) throw new Error('Choose a valid graphic smaller than 20 MB.');
    const mime=image.startsWith('data:image/png')?'image/png':'image/jpeg';
    const bytes=Buffer.from(image.split(',')[1],'base64');
    if(!(mime==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes[0]===255&&bytes[1]===216)) throw new Error('Invalid image.');
    const form=new FormData();
    form.append('source',new Blob([bytes],{type:mime}),mime==='image/png'?'post.png':'post.jpg');
    form.append('published',schedule?'false':'true');
    if(!schedule) form.append('caption',caption);
    const photo=await graph(account.id+'/photos',account.token,form,fetcher);
    if(!numericId(photo.id)) throw new Error('Photo upload result uncertain. Check Business Suite.');
    if(!schedule) return {id:photo.post_id||photo.id};
    const result=await graph(account.id+'/feed',account.token,new URLSearchParams({message:caption,published:'false',scheduled_publish_time:String(schedule),unpublished_content_type:'SCHEDULED',attached_media:JSON.stringify([{media_fbid:photo.id}])}),fetcher);
    if(!result.id) throw new Error('Schedule result uncertain. Check Business Suite.');
    return {id:result.id};
}
module.exports={listPages,publish,publicAccount,validateSchedule,validUrl};
