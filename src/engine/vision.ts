// On-device vision (MediaPipe, Apache-2.0): cutting a person out of the background, and finding faces.
// The engine (wasm) ships with the app. The two small models (about 0.5MB together) are downloaded once
// from Google's public model storage and kept on the phone. No picture ever leaves the phone.
import { ImageSegmenter, FaceDetector } from '@mediapipe/tasks-vision';
type WasmFileset = Parameters<typeof ImageSegmenter.createFromOptions>[0];
import type { VideoSampleSink } from 'mediabunny';
import wasmLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

const MODELS = {
  segment: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
  face: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite',
};
const CACHE = 'ai-models-v1';

async function model(url: string): Promise<Uint8Array> {
  const cache = await caches.open(CACHE).catch(() => null);
  let res = await cache?.match(url);
  if (!res) {
    res = await fetch(url).catch(() => undefined);
    if (!res?.ok) throw new Error('צריך חיבור לאינטרנט בפעם הראשונה, כדי להוריד את המודל (כחצי מגה)');
    await cache?.put(url, res.clone());
  }
  return new Uint8Array(await res.arrayBuffer());
}

let fileset: Promise<WasmFileset> | null = null;
const files = () => (fileset ??= Promise.resolve({ wasmLoaderPath: new URL(wasmLoader, location.href).href, wasmBinaryPath: new URL(wasmBinary, location.href).href }));

// ---------- person cut-out ----------
let segmenter: ImageSegmenter | null = null;
let segLoading: Promise<void> | null = null;
let clock = 0;

/** Loads the cut-out model (once). */
export function loadCutout(): Promise<void> {
  return (segLoading ??= (async () => {
    segmenter = await ImageSegmenter.createFromOptions(await files(), {
      baseOptions: { modelAssetBuffer: await model(MODELS.segment), delegate: 'CPU' },
      runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
    });
  })().catch((e) => { segLoading = null; throw e; }));
}
export const cutoutReady = () => !!segmenter;

let maskCv: OffscreenCanvas | null = null;
/** Keeps only the person in the picture on t (w×h), with soft edges. Does nothing until the model is loaded. */
export function cutOutPerson(t: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, canvas: OffscreenCanvas, w: number, h: number) {
  if (!segmenter) return;
  const r = segmenter.segmentForVideo(canvas, (clock += 33));
  try {
    const masks = r.confidenceMasks ?? [];
    const m = masks[masks.length - 1];
    if (!m) return;
    const conf = m.getAsFloat32Array();
    const mc = maskCv && maskCv.width === m.width && maskCv.height === m.height ? maskCv : (maskCv = new OffscreenCanvas(m.width, m.height));
    const mg = mc.getContext('2d')!;
    const img = mg.createImageData(m.width, m.height);
    for (let i = 0; i < conf.length; i++) {
      const a = Math.max(0, Math.min(1, (conf[i] - 0.3) / 0.4)); // soft edge between 30% and 70% sure
      img.data[i * 4 + 3] = Math.round(a * a * (3 - 2 * a) * 255);
    }
    mg.putImageData(img, 0, 0);
    t.globalCompositeOperation = 'destination-in';
    t.imageSmoothingQuality = 'high';
    t.drawImage(mc, 0, 0, w, h);
    t.globalCompositeOperation = 'source-over';
  } finally {
    r.close();
  }
}

// ---------- faces ----------
let faces: FaceDetector | null = null;
async function loadFaces() {
  faces ??= await FaceDetector.createFromOptions(await files(), {
    baseOptions: { modelAssetBuffer: await model(MODELS.face), delegate: 'CPU' },
    runningMode: 'IMAGE', minDetectionConfidence: 0.5,
  });
  return faces;
}

/** Where the main face is (centre, 0..1 of the picture) every `step` seconds between from and to (source times). */
export async function faceTrack(sink: VideoSampleSink, first: number, from: number, to: number, step: number, signal: AbortSignal, onProgress: (p: number) => void): Promise<{ t: number; x: number; y: number }[]> {
  const det = await loadFaces();
  const times: number[] = [];
  for (let t = from; t < to; t += step) times.push(t);
  if (!times.length || to - times[times.length - 1] > step / 2) times.push(Math.max(from, to - 0.05));
  const cv = new OffscreenCanvas(320, 320);
  const g = cv.getContext('2d')!;
  const out: { t: number; x: number; y: number }[] = [];
  let i = 0;
  for await (const s of sink.samplesAtTimestamps(times.map((t) => first + t))) {
    if (signal.aborted) throw new DOMException('canceled', 'AbortError');
    const t = times[i++];
    if (!s) continue;
    const w = 320, h = Math.round((320 * s.displayHeight) / s.displayWidth);
    if (cv.height !== h) cv.height = h;
    s.draw(g, 0, 0, w, h);
    s.close();
    const r = det.detect(cv);
    // the biggest face is the one the video is about
    const best = r.detections.map((d) => d.boundingBox).filter(Boolean).sort((a, b) => b!.width * b!.height - a!.width * a!.height)[0];
    if (best) out.push({ t, x: (best.originX + best.width / 2) / w, y: (best.originY + best.height / 2) / h });
    onProgress(i / times.length);
  }
  return out;
}
