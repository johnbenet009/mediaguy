export function openDirect(deviceId, profile, ready, fallback) {
  let closed = false;
  let stream;
  let muteTimer;
  const stop = () => stream?.getTracks().forEach(track => track.stop());
  function close() {
    closed = true;
    clearTimeout(deadline);
    clearTimeout(muteTimer);
    stop();
  }
  function fail() {
    if (closed) return;
    close();
    fallback();
  }
  const deadline = setTimeout(fail, 2500);
  async function start() {
    const {width, height, fps} = profile;
    stream = await navigator.mediaDevices.getUserMedia({
      audio:false, video:{deviceId:{exact:deviceId}, width:{ideal:width},
        height:{ideal:height}, frameRate:{ideal:fps,max:fps}}
    });
    if (closed) return stop();
    const track = stream.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') return fail();
    function show() {
      if (closed) return;
      clearTimeout(deadline);
      clearTimeout(muteTimer);
      ready(stream, fail);
    }
    track.onended = fail;
    track.onmute = () => { clearTimeout(muteTimer); muteTimer = setTimeout(fail,1500); };
    track.onunmute = show;
    if (!track.muted) show();
  }
  start().catch(fail);
  return close;
}

export function stallCounter(fail) {
  let last;
  let stalled = 0;
  return (video, frames) => {
    if (!video || video !== last?.video || frames !== last.frames) stalled = 0;
    else if (++stalled === 2) fail();
    last = {video, frames};
  };
}
