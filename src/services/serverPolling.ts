import type {ServerNode} from '../types';

export function startServerPolling(read: () => Promise<ServerNode[]>, receive: (servers: ServerNode[]) => void, failed: () => void, visible: () => boolean) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => { if (!stopped) timer = setTimeout(tick, 30000); };
  const tick = async () => {
    if (stopped) return;
    try {
      if (visible()) {
        const servers = await read();
        if (!stopped) receive(servers);
      }
    } catch { if (!stopped) failed(); }
    finally { schedule(); }
  };
  schedule();
  return () => { stopped = true; clearTimeout(timer); };
}
