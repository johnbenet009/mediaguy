export function timerOverlayVisible(mode, timer, extraRunning, transitionRunning) {
  if (mode === 'hidden') return false;
  if (mode === 'shown') return true;
  return Number(timer?.minutes || 0) * 60 + Number(timer?.seconds || 0) > 0 || Boolean(extraRunning || transitionRunning);
}
