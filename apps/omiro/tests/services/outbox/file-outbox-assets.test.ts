import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsState = vi.hoisted(() => ({
  files: new Map<string, string>(),
  dirs: new Set<string>(),
}));

vi.mock('expo-file-system', () => {
  function joinUris(parts: (string | File | Directory)[]): string {
    let uri = '';
    for (const part of parts) {
      const piece: string = typeof part === 'string' ? part : part.uri;
      if (!uri) {
        uri = piece;
      } else if (uri.endsWith('/')) {
        uri = `${uri}${piece.replace(/^\/+/, '')}`;
      } else {
        uri = `${uri}/${piece.replace(/^\/+/, '')}`;
      }
    }
    return uri;
  }

  function parentUris(uri: string): string[] {
    const result: string[] = [];
    let current = uri;
    while (current.includes('/')) {
      const index = current.lastIndexOf('/');
      if (index <= 'file://'.length - 1) {
        break;
      }
      current = current.slice(0, index);
      result.push(current);
    }
    return result;
  }

  class File {
    readonly uri: string;

    constructor(...parts: (string | File | Directory)[]) {
      this.uri = joinUris(parts);
    }

    get name(): string {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }

    get exists(): boolean {
      return fsState.files.has(this.uri);
    }

    delete(): void {
      fsState.files.delete(this.uri);
    }

    async copy(destination: File, options?: { overwrite?: boolean }): Promise<void> {
      if (!fsState.files.has(this.uri)) {
        throw new Error('source missing');
      }
      if (fsState.files.has(destination.uri) && !options?.overwrite) {
        throw new Error('destination exists');
      }
      fsState.files.set(destination.uri, fsState.files.get(this.uri) ?? '');
    }
  }

  class Directory {
    readonly uri: string;

    constructor(...parts: (string | File | Directory)[]) {
      this.uri = joinUris(parts).replace(/\/$/, '');
    }

    get name(): string {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }

    get exists(): boolean {
      return fsState.dirs.has(this.uri);
    }

    create(options?: { intermediates?: boolean }): void {
      fsState.dirs.add(this.uri);
      if (options?.intermediates) {
        for (const parent of parentUris(this.uri)) {
          fsState.dirs.add(parent);
        }
      }
    }

    list(): (File | Directory)[] {
      const prefix = `${this.uri}/`;
      const entries: (File | Directory)[] = [];
      for (const dir of fsState.dirs) {
        if (!dir.startsWith(prefix)) {
          continue;
        }
        const rest = dir.slice(prefix.length);
        if (!rest.includes('/')) {
          entries.push(new Directory(dir));
        }
      }
      for (const file of fsState.files.keys()) {
        if (!file.startsWith(prefix)) {
          continue;
        }
        const rest = file.slice(prefix.length);
        if (!rest.includes('/')) {
          entries.push(new File(file));
        }
      }
      return entries;
    }
  }

  return {
    File,
    Directory,
    Paths: { document: new Directory('file:///docs') },
  };
});

const { createFileOutboxAssets } = await import('~/services/outbox/expo/file-outbox-assets');

describe('createFileOutboxAssets', () => {
  beforeEach(() => {
    fsState.files.clear();
    fsState.dirs.clear();
  });

  it('stages a recording in the outbox directory, resolves it, and removes it', async () => {
    fsState.files.set('file:///tmp/voice.m4a', 'audio-bytes');
    const assets = createFileOutboxAssets();

    const staged = await assets.stage('account-1', 'op-1', {
      sourceUri: 'file:///tmp/voice.m4a',
      name: 'voice recording.m4a',
    });

    expect(staged).toEqual({
      ref: 'account-1/op-1/voice_recording.m4a',
      name: 'voice recording.m4a',
    });
    expect(fsState.files.get('file:///docs/Omiro/Outbox/account-1/op-1/voice_recording.m4a')).toBe(
      'audio-bytes',
    );
    await expect(assets.resolve('account-1', staged.ref)).resolves.toBe(
      'file:///docs/Omiro/Outbox/account-1/op-1/voice_recording.m4a',
    );

    await assets.remove('account-1', staged.ref);
    expect(fsState.files.has('file:///docs/Omiro/Outbox/account-1/op-1/voice_recording.m4a')).toBe(
      false,
    );
  });

  it('rejects a missing source recording', async () => {
    const assets = createFileOutboxAssets();

    await expect(
      assets.stage('account-1', 'op-1', {
        sourceUri: 'file:///tmp/missing.m4a',
        name: 'missing.m4a',
      }),
    ).rejects.toThrow('Voice recording file is missing.');
  });

  it('removes unreferenced staged files during orphan cleanup', async () => {
    fsState.files.set('file:///tmp/one.m4a', 'one');
    fsState.files.set('file:///tmp/two.m4a', 'two');
    const assets = createFileOutboxAssets();
    const kept = await assets.stage('account-1', 'op-1', {
      sourceUri: 'file:///tmp/one.m4a',
      name: 'one.m4a',
    });
    const orphan = await assets.stage('account-1', 'op-2', {
      sourceUri: 'file:///tmp/two.m4a',
      name: 'two.m4a',
    });

    await assets.gcOrphans?.('account-1', new Set([kept.ref]));

    expect(fsState.files.has('file:///docs/Omiro/Outbox/account-1/op-1/one.m4a')).toBe(true);
    expect(fsState.files.has(`file:///docs/Omiro/Outbox/${orphan.ref}`)).toBe(false);
  });
});
