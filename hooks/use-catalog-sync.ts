'use client';
import {useEffect,useRef} from 'react';
import {requestJSON} from '../lib/request-json';

export function useCatalogSync(dataRef:any, reload:(silent?:boolean)=>Promise<any>) {
  const latest = useRef(reload);
  latest.current = reload;

  useEffect(() => {
    let source: EventSource | null = null, channel: BroadcastChannel | null = null;
    let stopped = false, loading = false, force = false, checking = false;
    let wanted = 0, heartbeat = 0, opened = 0, backoff = 500, checkDelay = 1300, loadDelay = 1200;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    // The server still checks for changes every 900 ms. Quiet streams
    // report every 4.5 s. Only run fallback polling after a missed beat.
    const staleAfter = 6500;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    function watch(delay = 1300) {
      clearTimeout(watchdog);
      if (!stopped) watchdog = setTimeout(check, delay);
    }

    // Remember the highest announced revision even if a previous request is still running.
    async function refresh() {
      if (stopped || loading || (!force && wanted <= dataRef.current.revision)) return;
      clearTimeout(retry);
      force = false;
      loading = true;
      let failed = false;
      try { await latest.current(true); loadDelay = 1200; }
      catch { failed = true; force = true; loadDelay = Math.min(20000, loadDelay * 2); }
      finally {
        loading = false;
        if (!stopped && (force || wanted > dataRef.current.revision)) {
          retry = setTimeout(refresh, failed ? loadDelay + Math.random() * 500 : 60);
        }
      }
    }
    function announce(value: number) {
      if (!Number.isSafeInteger(value) || value < 0 || stopped) return;
      wanted = Math.max(wanted, value);
      if (wanted > dataRef.current.revision) void refresh();
    }
    function resync() { force = true; void refresh(); }
    function close() {
      clearTimeout(reconnect);
      source?.close();
      source = null;
      heartbeat = 0;
    }
    function open() {
      if (stopped || source || typeof EventSource === 'undefined') return;
      try {
        const stream = new EventSource('/api/events?heartbeat=slow');
        source = stream;
        opened = Date.now();
        stream.addEventListener('revision', event => {
          if (source !== stream) return;
          const version = Number((event as MessageEvent).data);
          if (!Number.isSafeInteger(version) || version < 0) return;
          heartbeat = Date.now();
          watch(staleAfter);
          backoff = 500; checkDelay = 1300;
          announce(version);
        });
        stream.onerror = () => {
          if (source !== stream || stopped) return;
          close();
          reconnect = setTimeout(open, backoff + Math.random() * 400);
          backoff = Math.min(15000, backoff * 2);
          watch();
        };
      } catch { close(); }
    }
    // The transport can remain open even when a network proxy buffers the event stream.
    async function check() {
      if (stopped || checking) return;
      const age = Date.now() - heartbeat;
      if (heartbeat && age >= 0 && age < staleAfter) return watch(staleAfter - age);
      if (source && Date.now() - (heartbeat || opened) > 7500) { close(); open(); }
      checking = true;
      try {
        const state = await requestJSON('/api/sync', {}, {signal:controller.signal, timeoutMs:4000});
        checkDelay = 1300;
        announce(state.revision);
      } catch { checkDelay = Math.min(15000,checkDelay * 2); }
      finally {
        checking = false;
        // A heartbeat may have arrived while the fallback request was pending.
        watch(heartbeat && Date.now() - heartbeat < staleAfter ? staleAfter : checkDelay);
      }
    }
    function resume() {
      if (document.hidden) return;
      if (!source || Date.now() - (heartbeat || opened) > staleAfter) { close(); open(); watch(); }
      resync();
    }
    function online() { close(); open(); watch(); resync(); }
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('nghe-catalog-v4');
        channel.addEventListener('message', resync);
      }
    } catch { /* Storage restrictions must not disable server synchronization. */ }
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('online', online);
    open();
    watch();
    return () => {
      stopped = true;
      close();
      controller.abort();
      channel?.close();
      clearTimeout(watchdog);
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', online);
    };
  }, []);
}
