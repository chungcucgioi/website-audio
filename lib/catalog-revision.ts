import {env} from 'cloudflare:workers';

export async function revision(): Promise<number> {
  return (await env.DB!.prepare("SELECT value FROM app_meta WHERE key='revision'").first<number>('value')) ?? 0;
}

let lastRead = 0, latest = 0;
export async function commitCatalogChange(statements: D1PreparedStatement[]) {
  // Commit permission changes and their notification together, even across Workers.
  const result = await env.DB!.batch<{value:number}>([...statements, env.DB!.prepare(
    "INSERT INTO app_meta(key,value) VALUES('revision',1) ON CONFLICT(key) DO UPDATE SET value=value+1 RETURNING value"
  )]);
  latest = Math.max(latest, Number(result[result.length - 1].results[0].value));
  lastRead = Date.now();
  return result;
}

async function streamRevision() {
  // Only numbers are shared between connections, never request-bound I/O.
  if (Date.now() - lastRead >= 350) {
    const value = await revision();
    latest = Math.max(value, latest);
    lastRead = Date.now();
  }
  return latest;
}

export function catalogEvents(req: Request) {
  // Older tabs still expect a heartbeat on every tick. New clients only
  // need one every five ticks, but always receive changes immediately.
  const quiet = new URL(req.url).searchParams.get('heartbeat') === 'slow';
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined, closed = false;
  let stop: () => void;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stop = () => {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        req.signal.removeEventListener('abort', stop);
        try { controller.close(); } catch {}
      };
      let ticks = 0, sent = -1;
      const tick = async () => {
        try {
          const value = await streamRevision();
          if (closed) return;
          if (!quiet || value !== sent || ticks % 5 === 0) {
            controller.enqueue(encoder.encode('event: revision\ndata: ' + value + '\n\n'));
            sent = value;
          }
          if (++ticks >= 40) return stop();
          timer = setTimeout(tick, 900);
        } catch { stop(); }
      };
      req.signal.addEventListener('abort', stop, {once:true});
      controller.enqueue(encoder.encode('retry: 500\n\n'));
      void tick();
    },
    cancel() { stop(); }
  });
  return new Response(body, {headers: {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no'
  }});
}
