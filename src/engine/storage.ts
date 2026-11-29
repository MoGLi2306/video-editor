// OPFS (the app's private file storage) helpers.

export async function opfsWritable(name: string): Promise<{ handle: FileSystemFileHandle; writable: FileSystemWritableFileStream } | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(name, { create: true });
    if (typeof (handle as { createWritable?: unknown }).createWritable !== 'function') return null;
    const writable = await handle.createWritable();
    return { handle, writable };
  } catch {
    return null;
  }
}


/** Streams the whole file into OPFS to measure copy speed, then deletes the copy. */
export async function copyTest(file: File, onProgress: (p: number) => void, signal: AbortSignal): Promise<{ mbps: number; ms: number }> {
  const opfs = await opfsWritable('copy-test.tmp');
  if (!opfs) throw new Error('אין כתיבה בזרימה ל-OPFS');
  const root = await navigator.storage.getDirectory();
  const reader = file.stream().getReader();
  const t0 = performance.now();
  let done = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException('canceled', 'AbortError');
      const { value, done: end } = await reader.read();
      if (end) break;
      await opfs.writable.write(value);
      done += value.byteLength;
      onProgress(done / file.size);
    }
    await opfs.writable.close();
  } catch (e) {
    try { await opfs.writable.abort(); } catch { /* ignore */ }
    throw e;
  } finally {
    try { await root.removeEntry('copy-test.tmp'); } catch { /* ignore */ }
  }
  const ms = performance.now() - t0;
  return { mbps: done / 1e6 / (ms / 1000), ms };
}

