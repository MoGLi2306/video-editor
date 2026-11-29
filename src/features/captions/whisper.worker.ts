// Runs Whisper (speech to text) on the device, in a background worker so the editor stays responsive.
// The model (~250MB) is downloaded once from Hugging Face and kept in the browser cache; after that it works offline.
// The ONNX runtime files are bundled with the app (no CDN).
import { pipeline, env, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url';

export const MODEL = 'onnx-community/whisper-small';

env.allowLocalModels = false;
env.useBrowserCache = true;
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number } };
if (onnx.wasm) {
  onnx.wasm.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };
  // GitHub Pages can't send the headers needed for threads, so run single-threaded.
  onnx.wasm.numThreads = 1;
}

export type WorkerIn =
  | { type: 'load'; offlineOnly: boolean }
  | { type: 'run'; audio: Float32Array; language: string | null };
export type WorkerOut =
  | { type: 'progress'; file: string; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'result'; words: boolean; chunks: { timestamp: [number, number | null]; text: string }[] }
  | { type: 'error'; message: string };

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
const post = (m: WorkerOut) => (self as unknown as Worker).postMessage(m);

function load(offlineOnly: boolean) {
  if (!asr) {
    // The browser cache is checked first, so after the one-time download this works offline.
    // (Turning remote models off would also block reading them from the cache.)
    void offlineOnly;
    asr = pipeline('automatic-speech-recognition', MODEL, {
      device: 'wasm',
      dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === 'progress' && p.file) post({ type: 'progress', file: p.file, loaded: p.loaded ?? 0, total: p.total ?? 0 });
      },
    }) as Promise<AutomaticSpeechRecognitionPipeline>;
    asr.catch(() => { asr = null; });
  }
  return asr;
}

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      await load(m.offlineOnly);
      post({ type: 'ready' });
    } else if (m.type === 'run') {
      const t = await load(true);
      const opts = { language: m.language ?? undefined, task: 'transcribe' as const, chunk_length_s: 30, stride_length_s: 5 };
      let out;
      let words = true;
      try {
        // a time for every word gives much better captions; not every model export supports it
        out = await t(m.audio, { ...opts, return_timestamps: 'word' });
      } catch {
        words = false;
        out = await t(m.audio, { ...opts, return_timestamps: true });
      }
      const res = Array.isArray(out) ? out[0] : out;
      post({ type: 'result', words, chunks: (res as { chunks?: { timestamp: [number, number | null]; text: string }[] }).chunks ?? [] });
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
