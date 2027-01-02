import type { MiddlewareHandler } from 'hono';

const KB = 1024;
const MB = 1024 * KB;

// Everything we serve is small JSON or a form post. Uploads and voice clips are the exceptions.
const DEFAULT_MAX_BYTES = 1 * MB;
const UPLOAD_MAX_BYTES = 25 * MB;
const VOICE_MAX_BYTES = 12 * MB;

const UPLOAD_PATHS = new Set([
  '/api/files',
  '/api/files/',
  '/api/career/documents',
  '/api/career/profile/image',
  '/api/career/resume/analyze',
  '/api/career/resume/convert',
]);

function maxBodyBytesFor(method: string, path: string) {
  if (method === 'POST' && UPLOAD_PATHS.has(path)) return UPLOAD_MAX_BYTES;
  if (method === 'POST' && path === '/api/voice/transcribe') return VOICE_MAX_BYTES;
  return DEFAULT_MAX_BYTES;
}

// Content-Length is checked up front and streamed bytes are counted otherwise, so an oversized body
// is rejected before the handler buffers it.
//
// This isn't Hono's bodyLimit because the server runs with `overrideGlobalObjects: false`. There,
// Hono's `new Request(c.req.raw, ...)` throws ("Cannot read private member #state"), which turned
// every chunked or unsized upload into a 500. Rebuild from the URL instead.
const BODYLESS_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'DELETE']);

/** The whole body, or null once it passes `maxBytes`. */
async function readUpTo(body: ReadableStream<Uint8Array>, maxBytes: number) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      // Leave the rest for drainRejectedBody to discard.
      reader.releaseLock();
      return null;
    }
    chunks.push(new Uint8Array(value));
  }
  return new Blob(chunks);
}

export function requestBodyLimit(): MiddlewareHandler {
  return async (c, next) => {
    const request = c.req.raw;
    if (BODYLESS_METHODS.has(request.method) || !request.body) return next();
    const maxBytes = maxBodyBytesFor(request.method, c.req.path);
    const tooLarge = () =>
      c.json({ error: 'payload_too_large', message: 'Request body too large.' }, 413);

    const declared = request.headers.get('content-length');
    if (declared !== null && !request.headers.has('transfer-encoding')) {
      return Number(declared) > maxBytes ? tooLarge() : next();
    }

    const body = await readUpTo(request.body, maxBytes);
    if (!body) return tooLarge();
    c.req.raw = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      signal: request.signal,
      body,
    });
    return next();
  };
}
