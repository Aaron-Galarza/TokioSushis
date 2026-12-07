import { io } from 'socket.io-client';
import { adminToken, apiBaseUrl, isAdminSessionValid } from '@/lib/admin-session';

export async function GET(request: Request) {
  const token = await adminToken();
  if (!token || !await isAdminSessionValid(token)) return new Response(null, { status: 401 });
  const socket = io(new URL(apiBaseUrl()).origin, { auth: { token }, autoConnect: false, reconnection: false, transports: ['websocket'] });
  let close = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (data: string) => controller.enqueue(new TextEncoder().encode(data));
      const heartbeat = setInterval(() => send(': heartbeat\n\n'), 15000);
      close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        request.signal.removeEventListener('abort', close);
        socket.removeAllListeners();
        socket.disconnect();
        controller.close();
      };
      request.signal.addEventListener('abort', close, { once: true });
      if (request.signal.aborted) return close();
      for (const event of ['connect', 'new-order', 'order-updated', 'order-deleted']) {
        socket.on(event, () => send('data: refresh\n\n'));
      }
      socket.on('connect_error', close);
      socket.on('disconnect', close);
      socket.connect();
    },
    cancel() { close(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
