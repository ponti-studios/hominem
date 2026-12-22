/**
 * Minimal Language Server Protocol client for tsrs, the same server VS Code runs for this repo (see
 * .vscode/settings.json). Driving it directly gives real hover, diagnostics and references answers
 * without a GUI editor.
 */
import { spawn } from 'node:child_process';
import fs, { readFileSync } from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import url, { pathToFileURL } from 'node:url';

/** The native binary, spawned directly so that its pid is the one to measure. */
async function resolveServerPath(root) {
  const launcher = path.join(root, 'node_modules/tsrs/lib/getExePath.js');
  const { default: getExePath } = await import(pathToFileURL(launcher).href);
  return getExePath({ fs, module, path, url });
}

export class LanguageServerClient {
  static async start(root, { logStderr = false } = {}) {
    const client = new LanguageServerClient(await resolveServerPath(root), root, logStderr);
    await client.request('initialize', {
      processId: process.pid,
      rootUri: pathToFileURL(root).href,
      capabilities: { textDocument: { hover: { contentFormat: ['plaintext'] } } },
    });
    client.notify('initialized', {});
    return client;
  }

  constructor(serverPath, root, logStderr) {
    this.proc = spawn(serverPath, ['--lsp', '--stdio'], {
      cwd: root,
      stdio: ['pipe', 'pipe', logStderr ? 'inherit' : 'ignore'],
    });
    this.buffer = Buffer.alloc(0);
    this.id = 0;
    this.pending = new Map();
    this.proc.stdout.on('data', (chunk) => this.onData(chunk));
    this.proc.on('exit', (code) => this.failAll(new Error(`language server exited (${code})`)));
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (true) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;
      const header = this.buffer.subarray(0, headerEnd).toString('utf8');
      const length = Number(header.match(/Content-Length: (\d+)/i)?.[1]);
      const end = headerEnd + 4 + length;
      if (this.buffer.length < end) return;
      const body = this.buffer.subarray(headerEnd + 4, end).toString('utf8');
      this.buffer = this.buffer.subarray(end);
      this.handleMessage(JSON.parse(body));
    }
  }

  handleMessage(message) {
    if (message.method) {
      // Requests from the server (configuration, capability registration) need an answer.
      if (message.id !== undefined) {
        const items = message.params?.items;
        this.write({ id: message.id, result: items ? items.map(() => null) : null });
      }
      return;
    }
    const waiter = this.pending.get(message.id);
    if (!waiter) return;
    this.pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  }

  failAll(error) {
    for (const waiter of this.pending.values()) waiter.reject(error);
    this.pending.clear();
  }

  write(message) {
    const body = JSON.stringify({ jsonrpc: '2.0', ...message });
    this.proc.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  }

  notify(method, params) {
    this.write({ method, params });
  }

  request(method, params, timeoutMs = 45000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timeout waiting for ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (result) => {
          clearTimeout(timer);
          resolve(result);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.write({ id, method, params });
    });
  }

  open(file) {
    this.notify('textDocument/didOpen', {
      textDocument: {
        uri: pathToFileURL(file).href,
        languageId: file.endsWith('x') ? 'typescriptreact' : 'typescript',
        version: 1,
        text: readFileSync(file, 'utf8'),
      },
    });
  }

  async hover(file, position) {
    const result = await this.request('textDocument/hover', {
      textDocument: { uri: pathToFileURL(file).href },
      position,
    });
    return result?.contents?.value ?? '';
  }

  diagnostics(file) {
    return this.request('textDocument/diagnostic', {
      textDocument: { uri: pathToFileURL(file).href },
    });
  }

  async definition(file, position) {
    const result = await this.request('textDocument/definition', {
      textDocument: { uri: pathToFileURL(file).href },
      position,
    });
    return [result ?? []].flat().map((location) => location.targetUri ?? location.uri);
  }

  references(file, position) {
    return this.request('textDocument/references', {
      textDocument: { uri: pathToFileURL(file).href },
      position,
      context: { includeDeclaration: true },
    });
  }

  kill() {
    this.proc.kill();
  }
}

/** Zero-based position of the first line of `file` that `pattern` matches, on its captured symbol. */
export function findPosition(file, symbol, { declaration = false } = {}) {
  const pattern = declaration
    ? new RegExp(`\\b(?:type|interface|class|function|const)\\s+(${symbol})\\b`)
    : new RegExp(`\\b(${symbol})\\b`);
  for (const [line, text] of readFileSync(file, 'utf8').split('\n').entries()) {
    const match = pattern.exec(text);
    if (match) return { line, character: match.index + match[0].lastIndexOf(symbol) };
  }
  throw new Error(`Fixture drifted: could not find "${symbol}" in ${file}.`);
}

export function rssMb(pid) {
  try {
    const status = readFileSync(`/proc/${pid}/status`, 'utf8');
    const match = status.match(/VmRSS:\s+(\d+) kB/);
    return match ? Math.round(Number(match[1]) / 1024) : null;
  } catch {
    return null;
  }
}
