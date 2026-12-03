// Copies a file into app storage (OPFS) from a worker, with the sync access handle.
// Used when the browser has no createWritable() on the main thread (older Safari).
/// <reference lib="webworker" />

interface Job { name: string; file: Blob }

self.onmessage = async (e: MessageEvent<Job>) => {
  const { name, file } = e.data;
  let handle: FileSystemSyncAccessHandle | null = null;
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('media', { create: true });
    const fh = await dir.getFileHandle(name, { create: true });
    handle = await (fh as unknown as { createSyncAccessHandle(): Promise<FileSystemSyncAccessHandle> }).createSyncAccessHandle();
    handle.truncate(0);
    const reader = file.stream().getReader();
    let at = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      handle.write(value, { at });
      at += value.byteLength;
    }
    handle.flush();
    handle.close();
    handle = null;
    self.postMessage({ ok: true });
  } catch (err) {
    try { handle?.close(); } catch { /* ignore */ }
    self.postMessage({ ok: false, error: (err as Error)?.name || 'Error', message: String((err as Error)?.message ?? err) });
  }
};
