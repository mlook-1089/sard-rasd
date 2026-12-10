'use client';
import { useEffect } from 'react';
import { HEARTBEAT_INTERVAL_MS } from '@/lib/sessionLiveness';

/**
 * يبقي الجلسة «مباشرة» عند الخادم ما دامت مفتوحة في أي شاشة (التسميع أو المصحف):
 * - نبضة كل ٣٠ ثانية، وفورًا إذا رجع المسمع للصفحة أو رجع النت
 * - يمنع انطفاء الشاشة أثناء التسميع (Wake Lock) لأن الجوال يوقف النبض إذا قفلت شاشته
 */
export function useSessionHeartbeat(sessionId: number | null | undefined) {
  useEffect(() => {
    if (!sessionId) return;
    let stopped = false;
    let lock: any = null;

    const ping = (event: 'alive' | 'unload') => {
      try {
        if (event === 'unload' && typeof navigator.sendBeacon === 'function') {
          navigator.sendBeacon(`/api/sessions/${sessionId}/heartbeat`, new Blob([JSON.stringify({ event })], { type: 'application/json' }));
          return;
        }
        fetch(`/api/sessions/${sessionId}/heartbeat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ event }),
          keepalive: true,
          cache: 'no-store'
        }).catch(() => {});
      } catch {}
    };

    const keepAwake = async () => {
      try {
        const wl = (navigator as any).wakeLock;
        if (!wl || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
        lock = await wl.request('screen');
        if (stopped) { lock.release().catch(() => {}); lock = null; }
      } catch {}
    };

    ping('alive');
    keepAwake();
    const iv = setInterval(() => { if (!stopped) ping('alive'); }, HEARTBEAT_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') { ping('alive'); keepAwake(); }
    };
    const onAlive = () => ping('alive');
    const onHide = () => ping('unload');
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onAlive);
    window.addEventListener('online', onAlive);
    window.addEventListener('pagehide', onHide);

    return () => {
      stopped = true;
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onAlive);
      window.removeEventListener('online', onAlive);
      window.removeEventListener('pagehide', onHide);
      try { lock?.release?.(); } catch {}
    };
  }, [sessionId]);
}
