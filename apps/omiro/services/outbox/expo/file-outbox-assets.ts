import { Directory, File, Paths } from 'expo-file-system';

import type { OutboxAssetStore } from '../core/types';

export interface OutboxFileSystemDriver {
  baseDirectory(): Directory;
  exists(target: File): boolean;
  delete(target: File): void;
  copy(source: File, destination: File): Promise<void>;
}

function safeSegment(value: string, fallback: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+$/, '');
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

function joinRef(ref: string): string[] {
  return ref.split('/').filter((segment) => segment.length > 0);
}

function fileAt(base: Directory, ref: string): File {
  return new File(base, ...joinRef(ref));
}

const expoDriver: OutboxFileSystemDriver = {
  baseDirectory: () => new Directory(Paths.document, 'Omiro', 'Outbox'),
  exists: (target) => target.exists,
  delete: (target) => target.delete(),
  copy: async (source, destination) => {
    await source.copy(destination, { overwrite: true });
  },
};

export function createFileOutboxAssets(
  driver: OutboxFileSystemDriver = expoDriver,
): OutboxAssetStore {
  return {
    async stage(accountId, operationId, asset) {
      const base = driver.baseDirectory();
      const accountRef = safeSegment(accountId, 'account');
      const operationRef = safeSegment(operationId, 'operation');
      const accountDir = new Directory(base, accountRef);
      const operationDir = new Directory(accountDir, operationRef);
      operationDir.create({ intermediates: true, idempotent: true });

      const source = new File(asset.sourceUri);
      if (!driver.exists(source)) {
        throw new Error('Voice recording file is missing.');
      }
      const fileName = safeSegment(asset.name, 'recording.m4a');
      const destination = new File(operationDir, fileName);
      await driver.copy(source, destination);
      return {
        ref: `${accountRef}/${operationRef}/${fileName}`,
        name: asset.name,
      };
    },
    async resolve(_accountId, ref) {
      const base = driver.baseDirectory();
      return fileAt(base, ref).uri;
    },
    async remove(_accountId, ref) {
      const base = driver.baseDirectory();
      const target = fileAt(base, ref);
      if (driver.exists(target)) {
        driver.delete(target);
      }
    },
    async gcOrphans(accountId, liveRefs) {
      const base = driver.baseDirectory();
      const accountRef = safeSegment(accountId, 'account');
      const accountDir = new Directory(base, accountRef);
      if (!accountDir.exists) {
        return;
      }

      for (const operationEntry of accountDir.list()) {
        if (!(operationEntry instanceof Directory)) {
          continue;
        }
        for (const entry of operationEntry.list()) {
          if (!(entry instanceof File)) {
            continue;
          }
          const ref = `${accountRef}/${operationEntry.name}/${entry.name}`;
          if (!liveRefs.has(ref) && driver.exists(entry)) {
            driver.delete(entry);
          }
        }
      }
    },
  };
}
