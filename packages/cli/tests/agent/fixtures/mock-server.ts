/** A loopback JSON server for connector cases. Routes get the parsed URL and JSON body. */
import { createServer, type IncomingMessage } from 'node:http';

export type Route = (
  url: URL,
  request: IncomingMessage,
  input: Record<string, unknown>,
) => [number, unknown];

export async function startMockServer(route: Route) {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString();
      const [status, payload] = route(
        new URL(request.url ?? '/', 'http://127.0.0.1'),
        request,
        raw.startsWith('{') ? (JSON.parse(raw) as Record<string, unknown>) : {},
      );
      const body = JSON.stringify(payload);
      response.writeHead(status, {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
      });
      response.end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
