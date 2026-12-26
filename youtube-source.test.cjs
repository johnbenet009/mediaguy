const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createYouTubePlayerServer } = require('./youtube-player-server');
const { parseYouTubeSource, buildYouTubeEmbedUrl } = require('./vite-core/src/components/youtubeSource.js');
const path = require('node:path');

test('parses YouTube video, shorts, live and playlist URLs', () => {
    const videoId = 'AbCd_123-Xy';
    for (const link of ['https://youtu.be/' + videoId, 'https://youtube.com/shorts/' + videoId, 'https://youtube.com/live/' + videoId, 'https://youtube.com/watch?v=' + videoId]) {
        assert.deepEqual(parseYouTubeSource(link), { videoId, playlistId: '' });
    }
    assert.deepEqual(parseYouTubeSource('https://youtube.com/watch?v=' + videoId + '&list=PL123456789'), { videoId, playlistId: 'PL123456789' });
    assert.deepEqual(parseYouTubeSource('https://youtube.com/playlist?list=PL123456789'), { videoId: '', playlistId: 'PL123456789' });
    for (const link of ['https://youtube.com.evil.invalid/watch?v=' + videoId, 'ftp://youtube.com/watch?v=' + videoId, 'https://youtu.be/invalid']) assert.equal(parseYouTubeSource(link), null);
});

test('builds embeds with real origin, optional autoplay and correct loop handling', () => {
    const input = 'https://youtube.com/watch?v=AbCd_123-Xy&list=PL123456789';
    const embed = new URL(buildYouTubeEmbedUrl(input, 'all', true, { origin: 'https://remote.example.org', autoplay: false }));
    assert.equal(embed.origin, 'https://www.youtube.com');
    assert.equal(embed.searchParams.get('origin'), 'https://remote.example.org');
    assert.equal(embed.searchParams.get('autoplay'), '0');
    assert.equal(embed.searchParams.get('mute'), '1');
    assert.equal(embed.searchParams.get('loop'), '1');
    assert.equal(embed.searchParams.get('list'), 'PL123456789');
    assert.equal(embed.searchParams.has('playlist'), false);
    const single = new URL(buildYouTubeEmbedUrl(input, 'one', true));
    assert.equal(single.searchParams.has('list'), false);
    assert.equal(single.searchParams.get('playlist'), 'AbCd_123-Xy');
    assert.equal(single.searchParams.has('origin'), false);
    assert.match(buildYouTubeEmbedUrl('https://youtube.com/playlist?list=PL123456789'), /\/embed\/videoseries\?/);
});

test('local YouTube player serves only its isolated files and identifies its own embed requests', async () => {
    const server = createYouTubePlayerServer(path.join(__dirname, 'youtube-player'));
    try {
        const urls = await Promise.all([server.start(), server.start()]);
        assert.equal(urls[0], urls[1]);
        const url = new URL(urls[0]);
        assert.equal(url.hostname, '127.0.0.1');
        const response = await fetch(url);
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
        assert.match(await response.text(), /youtube-player\.js/);
        assert.equal((await fetch(new URL('/youtube-player.js', url))).status, 200);
        assert.equal((await fetch(new URL('/package.json', url))).status, 404);
        const details = { url: 'https://www.youtube.com/embed/AbCd_123-Xy', resourceType: 'subFrame', requestHeaders: { referer: url.origin + '/', Origin: url.origin } };
        const headers = server.identifyEmbedRequest(details, 'com.stage-timer.app');
        assert.equal(headers.Referer, 'https://com.stage-timer.app/');
        assert.equal(headers.Origin, url.origin);
        assert.equal(headers.referer, undefined);
        for (const other of [{...details, resourceType: 'xhr'}, {...details, url: 'https://www.youtube.com/watch?v=AbCd_123-Xy'}, {...details, requestHeaders: { referer: 'https://another.example/' }}]) {
            assert.deepEqual(server.identifyEmbedRequest(other, 'com.stage-timer.app'), other.requestHeaders);
        }
    } finally { server.stop(); }
});

test('player responds to authorized settings, visibility and playback errors without reloading', () => {
    const vm = require('node:vm');
    const fs = require('node:fs');
    const source = fs.readFileSync(path.join(__dirname, 'youtube-player', 'player.js'), 'utf8');
    const nodes = Object.fromEntries(['message', 'status', 'retry', 'watch', 'player'].map(id => [id, {hidden: false}]));
    const events = {};
    const parent = { postMessage() {} };
    const iframe = {hidden: true, clientWidth: 640, clientHeight: 360, setAttribute() {}};
    let playerOptions;
    let observer;
    const state = {muted: true, volume: 0, plays: 0};
    const context = {
        URLSearchParams, location: {search: '?video=AbCd_123-Xy&autoplay=1', origin: 'http://127.0.0.1:1234'},
        document: {getElementById: id => nodes[id], createElement: () => ({}), head: {append() {}}, visibilityState: 'visible', addEventListener() {}},
        window: {addEventListener: (type, handler) => {events[type] = handler;}},
        parent, setTimeout: () => 1, clearTimeout() {},
        IntersectionObserver: class {constructor(cb) {observer = cb;} observe() {}},
        YT: {Player: function(id, options) {
            playerOptions = options;
            this.getIframe = () => iframe;
            this.setVolume = volume => {state.volume = volume;};
            this.mute = () => {state.muted = true;};
            this.unMute = () => {state.muted = false;};
            this.playVideo = () => {state.plays++; options.events.onStateChange({data: 1, target: this});};
            this.destroy = () => {state.destroyed = true;};
            state.player = this;
        }},
    };
    vm.runInNewContext(source, context);
    context.window.onYouTubeIframeAPIReady();
    assert.equal(playerOptions.playerVars.origin, context.location.origin);
    playerOptions.events.onReady({target: state.player});
    assert.equal(nodes.message.hidden, true);
    assert.equal(state.plays, 0);
    events.message({source: {}, origin: 'null', data: {type: 'mediaguy-youtube-settings', muted: false, volume: 30}});
    assert.equal(state.muted, true);
    events.message({source: parent, origin: 'null', data: {type: 'mediaguy-youtube-settings', muted: false, volume: 30}});
    assert.equal(state.volume, 30);
    assert.equal(state.muted, false);
    observer([{intersectionRatio: 0.4}]);
    assert.equal(state.plays, 0);
    observer([{intersectionRatio: 0.9}]);
    assert.equal(state.plays, 1);
    assert.equal(state.muted, false);
    playerOptions.events.onError({data: 101});
    assert.equal(state.destroyed, true);
    assert.equal(nodes.message.hidden, false);
    assert.match(nodes.status.textContent, /owner does not allow/);
});

test('preview cue preserves the chosen playlist item and time and follows the program clock', () => {
    const {createYouTubeCue, cueTime, matchesYouTubeCue} = require('./vite-core/src/components/youtubePlayback.js');
    const url = 'https://youtube.com/playlist?list=PL123456789';
    const cue = createYouTubeCue('source-a',url,{ready:true,time:142.5,duration:900,index:3,state:2,muted:true},10000);
    assert.deepEqual(cue,{sourceId:'source-a',url,time:142.5,duration:900,index:3,playing:true,at:10000});
    assert.equal(cueTime(cue,12500),145);
    assert.equal(cueTime({...cue,playing:false},12500),142.5);
    assert.equal(cueTime({...cue,time:899},12500),900);
    assert.equal(matchesYouTubeCue(cue,'source-a',url),true);
    assert.equal(matchesYouTubeCue(cue,'source-b',url),false);
    assert.equal(matchesYouTubeCue(cue,'source-a',url+'x'),false);
    assert.equal(createYouTubeCue('source-a',url,{ready:false,time:100},10000).time,0);
});

test('program waits for a cue and plays at its position; audience player stays muted and hides errors', () => {
    const vm = require('node:vm');
    const fs = require('node:fs');
    const source = fs.readFileSync(path.join(__dirname,'youtube-player','player.js'),'utf8');
    for (const mode of ['program','output']) {
        const nodes = Object.fromEntries(['message','status','retry','watch','player'].map(id=>[id,{hidden:false}]));
        const events = {};
        const parent = {postMessage(){}};
        const iframe = {hidden:true,clientWidth:640,clientHeight:360,setAttribute(){}};
        let options, observe, instance;
        const state = {time:0,playing:false,muted:true,volume:0};
        const location = {search:'?video=AbCd_123-Xy&autoplay=1&cue=1&mode='+mode,origin:'http://127.0.0.1:1234'};
        const context = {URLSearchParams,location,document:{getElementById:id=>nodes[id],createElement:()=>({}),head:{append(){}},visibilityState:'visible',addEventListener(){}},window:{addEventListener:(type,handler)=>{events[type]=handler;}},parent,setTimeout:()=>1,clearTimeout(){},IntersectionObserver:class{constructor(cb){observe=cb;}observe(){}},YT:{Player:function(id,opts){options=opts;instance=this;this.getIframe=()=>iframe;this.getCurrentTime=()=>state.time;this.getPlayerState=()=>state.playing?1:2;this.seekTo=time=>{state.time=time;};this.playVideo=()=>{state.playing=true;};this.pauseVideo=()=>{state.playing=false;};this.mute=()=>{state.muted=true;};this.unMute=()=>{state.muted=false;};this.setVolume=volume=>{state.volume=volume;};this.destroy=()=>{};}}};
        vm.runInNewContext(source,context);
        context.window.onYouTubeIframeAPIReady();
        assert.equal(options.playerVars.controls,0);
        assert.equal(options.playerVars.cc_load_policy,0);
        options.events.onReady({target:instance});
        observe([{intersectionRatio:1}]);
        assert.equal(state.playing,false);
        const send=(data,origin='null')=>events.message({source:parent,origin,data});
        send({type:'mediaguy-youtube-settings',muted:false,volume:70});
        assert.equal(state.muted,mode==='output');
        send({type:'mediaguy-youtube-cue',time:142.5,index:0,playing:true},'https://untrusted.example');
        assert.equal(state.time,0);
        send({type:'mediaguy-youtube-cue',time:142.5,index:0,playing:true});
        assert.equal(state.time,142.5);
        assert.equal(state.playing,true);
        send({type:'mediaguy-youtube-cue',time:155,index:0,playing:false});
        assert.equal(state.time,155);
        assert.equal(state.playing,false);
        options.events.onError({data:101});
        assert.equal(nodes.message.hidden,mode==='output');
    }
});
