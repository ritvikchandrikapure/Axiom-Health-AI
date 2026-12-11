import { useEffect, useRef } from 'react';
import { startVisiblePolling } from '../lib/visiblePolling.js';
export function useVisiblePolling(task, interval, { enabled = true, canPoll } = {}) {
  const latest = useRef({ task, canPoll });
  latest.current = { task, canPoll };
  useEffect(() => {
    if (!enabled) return;
    return startVisiblePolling({ task: () => latest.current.task(), canPoll: () => latest.current.canPoll?.() ?? true, interval, documentRef: document, windowRef: window, navigatorRef: navigator });
  }, [enabled, interval]);
}
