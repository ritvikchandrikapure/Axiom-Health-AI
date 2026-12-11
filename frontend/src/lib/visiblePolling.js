/** Background reads only. Never use this to schedule emergency escalation or delivery. */
export function startVisiblePolling({ task, interval, documentRef, windowRef, navigatorRef, canPoll = () => true, setTimer = setInterval, clearTimer = clearInterval }) {
  let active = true, inFlight = false;
  async function tick() {
    if (!active || inFlight || documentRef.visibilityState !== 'visible' || navigatorRef.onLine === false || !canPoll()) return;
    inFlight = true;
    try { await task(); } catch { /* the caller owns its error UI */ } finally { inFlight = false; }
  }
  const timer = setTimer(tick, interval);
  documentRef.addEventListener('visibilitychange', tick);
  windowRef.addEventListener('online', tick);
  return () => {
    active = false;
    clearTimer(timer);
    documentRef.removeEventListener('visibilitychange', tick);
    windowRef.removeEventListener('online', tick);
  };
}
