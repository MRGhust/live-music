import fs from 'fs';
import path from 'path';

export interface DataPaths {
  dataDir: string;
  audioDir: string;
  coversDir: string;
  dbFile: string;
  isPersistentMount: boolean;
}

declare global {
  // eslint-disable-next-line no-var
  var __livemusicDataPaths: DataPaths | undefined;
}

function tryWritableDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.R_OK | fs.constants.W_OK);
    const probe = path.join(dir, `.write_probe_${process.pid}_${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export function getDataPaths(): DataPaths {
  if (globalThis.__livemusicDataPaths) {
    return globalThis.__livemusicDataPaths;
  }

  let dataDir: string;
  let isPersistentMount = false;

  const envDir = process.env.DATA_DIR?.trim();
  const localDir = path.join(process.cwd(), 'data');
  const tmpDir = '/tmp/livemusic-data';

  if (envDir && tryWritableDir(envDir)) {
    dataDir = path.resolve(envDir);
    isPersistentMount = dataDir === '/data';
  } else if (tryWritableDir('/data')) {
    dataDir = '/data';
    isPersistentMount = true;
  } else if (tryWritableDir(localDir)) {
    dataDir = localDir;
  } else {
    fs.mkdirSync(tmpDir, { recursive: true });
    dataDir = tmpDir;
  }

  const audioDir = path.join(dataDir, 'audio');
  const coversDir = path.join(dataDir, 'covers');
  const dbFile = path.join(dataDir, 'db.json');

  fs.mkdirSync(audioDir, { recursive: true });
  fs.mkdirSync(coversDir, { recursive: true });

  const resolved: DataPaths = {
    dataDir,
    audioDir,
    coversDir,
    dbFile,
    isPersistentMount,
  };

  globalThis.__livemusicDataPaths = resolved;
  return resolved;
}

export function safeJoinWithin(baseDir: string, fileName: string): string | null {
  const cleanName = path.basename(fileName);
  if (!cleanName || cleanName !== fileName || cleanName.includes('\0')) {
    return null;
  }
  const fullPath = path.resolve(baseDir, cleanName);
  const resolvedBase = path.resolve(baseDir) + path.sep;
  if (!fullPath.startsWith(resolvedBase)) {
    return null;
  }
  return fullPath;
}
