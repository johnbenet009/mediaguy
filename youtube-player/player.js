const query = new URLSearchParams(location.search);
const videoId = query.get('video') || '';
const playlistId = query.get('list') || '';
const auto = query.get('autoplay') === '1';
const mode = query.get('mode') || 'preview';
const output = mode === 'output';
const validVideo = /^[A-Za-z0-9_-]{11}$/.test(videoId);
const validPlaylist = /^[A-Za-z0-9_-]{6,150}$/.test(playlistId);
const message = document.getElementById('message');
const statusText = document.getElementById('status');
const retry = document.getElementById('retry');
const watch = document.getElementById('watch');
let player, observer, reportTimer;
let ready = false, failed = false, visible = false, started = false, blocked = false;
let retriedMuted = false;
let pendingCue = null, appliedCue = false;
let preferences = { muted: true, volume: 100, loop: 'none' };
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const send = (type, data = {}) => parent.postMessage({type, ...data}, '*');
function report() {
    if (failed) return;
    send('mediaguy-youtube-status', {
        ready: ready && !failed, time: finite(player?.getCurrentTime?.()), duration: finite(player?.getDuration?.()),
        index: Math.max(0, finite(player?.getPlaylistIndex?.())), state: finite(player?.getPlayerState?.(), -1),
        muted: player?.isMuted?.() ?? preferences.muted, blocked,
    });
}
watch.href = validVideo ? 'https://www.youtube.com/watch?v=' + videoId : 'https://www.youtube.com/playlist?list=' + playlistId;
retry.onclick = () => location.reload();
message.hidden = output;
function fail(text, retryable = true) {
    failed = true;
    clearTimeout(timeout);
    if (reportTimer) clearInterval(reportTimer);
    observer?.disconnect?.();
    player?.destroy?.();
    message.hidden = output;
    statusText.textContent = text;
    watch.hidden = !validVideo && !validPlaylist;
    retry.hidden = !retryable;
    send('mediaguy-youtube-status',{ready:false,time:0,duration:0,index:0,state:-1,muted:true,error:text});
}
function applyPreferences() {
    if (!ready || failed) return;
    player.setVolume(preferences.volume);
    if (preferences.muted || output || retriedMuted) player.mute();
    else player.unMute();
    if (validPlaylist) player.setLoop?.(preferences.loop === 'all');
}
function applyCue(cue, force = false) {
    if (!ready || failed || !cue) return;
    const time = Math.max(0, finite(cue.time));
    const index = Math.max(0, Math.min(10000, Math.floor(finite(cue.index))));
    const currentIndex = Math.max(0, finite(player.getPlaylistIndex?.()));
    const currentState = player.getPlayerState?.();
    if (validPlaylist && index !== currentIndex && player.loadPlaylist) {
        player.loadPlaylist({list:playlistId,listType:'playlist',index,startSeconds:time});
    } else if (force || Math.abs(finite(player.getCurrentTime?.()) - time) > (cue.playing ? 1.7 : 0.35)) {
        player.seekTo?.(time, true);
    }
    applyPreferences();
    if (cue.playing && (force || ![1,3].includes(currentState))) player.playVideo();
    if (!cue.playing && currentState !== 2) player.pauseVideo?.();
    appliedCue = true;
}
function maybePlay() {
    if (!ready || failed || started || !visible || document.visibilityState === 'hidden') return;
    if ((!auto || query.get('cue')==='1') && !pendingCue) return;
    started = true;
    if (pendingCue) applyCue(pendingCue, true);
    else {applyPreferences();player.playVideo();}
}
window.addEventListener('message', event => {
    if (event.source !== parent || !['null','file://','https://mg.localhost',location.origin].includes(event.origin)) return;
    const data = event.data;
    if (data?.type === 'mediaguy-youtube-settings') {
        preferences = {muted:data.muted !== false,volume:Number.isFinite(data.volume)?Math.min(100,Math.max(0,data.volume)):100,loop:['none','one','all'].includes(data.loop)?data.loop:'none'};
        applyPreferences();
    } else if (data?.type === 'mediaguy-youtube-cue' && Number.isFinite(data.time)) {
        pendingCue = {time:data.time,index:data.index,playing:data.playing===true};
        if (started && ready) applyCue(pendingCue,!appliedCue);
        else maybePlay();
    } else if (data?.type === 'mediaguy-youtube-command' && ready && !failed && !output) {
        started = true; blocked=false;
        if (data.action === 'play') {retriedMuted=false;applyPreferences();player.playVideo();}
        if (data.action === 'pause') player.pauseVideo?.();
        if (data.action === 'seek' && Number.isFinite(data.time)) player.seekTo?.(Math.max(0,data.time),true);
        if (data.action === 'previous' && validPlaylist) player.previousVideo?.();
        if (data.action === 'next' && validPlaylist) player.nextVideo?.();
        report();
    }
});
window.onYouTubeIframeAPIReady = () => {
    if (failed) return;
    player = new YT.Player('player', {
        width:'100%',height:'100%',
        ...(validVideo ? {videoId} : {}),
        playerVars:{autoplay:0,playsinline:1,rel:0,controls:mode==='preview'?1:0,disablekb:mode==='preview'?0:1,fs:mode==='preview'?1:0,cc_load_policy:0,origin:location.origin,widget_referrer:'https://com.stage-timer.app/',...(validPlaylist?{listType:'playlist',list:playlistId}:{})},
        events:{
            onReady(event) {
                ready=true;clearTimeout(timeout);message.hidden=true;
                const iframe=event.target.getIframe();iframe.hidden=false;
                iframe.setAttribute('allow','autoplay; encrypted-media; picture-in-picture; fullscreen');
                applyPreferences();
                send('mediaguy-youtube-ready');
                report();
                observer=new IntersectionObserver(entries=>{
                    visible=entries[0].intersectionRatio>0.5 && (mode!=="preview" || (iframe.clientWidth>=200&&iframe.clientHeight>=200));
                    maybePlay();
                },{threshold:[0,0.5,0.51,1]});
                observer.observe(iframe);
                document.addEventListener('visibilitychange',maybePlay);
                if (!output && typeof setInterval==='function') reportTimer=setInterval(()=>report(),500);
            },
            onStateChange(event) {
                if(event.data===1){blocked=false;applyPreferences();}
                if(event.data===0&&((!validPlaylist&&preferences.loop!=='none')||(validPlaylist&&preferences.loop==='one'))){event.target.seekTo(0,true);event.target.playVideo();}
                if(!output || event.data===1 || event.data===2)report();
            },
            onError(event) {
                const code=event.data;
                if(code===100)fail('This video is private or unavailable.',false);
                else if(code===101||code===150)fail('The owner does not allow this video to play here.',false);
                else if(code===153)fail('YouTube could not verify MediaGuy. Try again or open on YouTube.');
                else if(code===2)fail('This YouTube link is not valid.',false);
                else fail('YouTube could not play this video. Check the connection and try again.');
            },
            onAutoplayBlocked(){
                if(mode!=='preview' && !retriedMuted && pendingCue?.playing){
                    retriedMuted=true;
                    applyCue(pendingCue,true);
                } else {blocked=true;report();}
            },
        },
    });
};
const timeout=setTimeout(()=>fail('YouTube is taking too long to load. Check your internet and try again.'),20000);
if(!validVideo&&!validPlaylist)fail('This YouTube link is not valid.',false);
else{const api=document.createElement('script');api.src='https://www.youtube.com/iframe_api';api.onerror=()=>fail('Could not connect to YouTube. Check your internet.');document.head.append(api);}
