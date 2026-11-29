// Generates small synthetic test clips with ffmpeg (no personal videos are ever used or committed).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

export const FIXTURES = 'test-results/fixtures';

export default function globalSetup(): void {
  mkdirSync(FIXTURES, { recursive: true });
  const common = ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '4', '-shortest'];
  const make = (name: string, args: string[]) => {
    const out = `${FIXTURES}/${name}`;
    if (existsSync(out)) return;
    try {
      execFileSync('ffmpeg', [...common, ...args, out], { stdio: 'ignore' });
    } catch {
      console.warn(`ffmpeg could not create ${name}; related tests will be skipped`);
    }
  };
  make('h264-aac.mp4', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2']);
  make('hevc-10bit.mp4', ['-c:v', 'libx265', '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1', '-c:a', 'aac', '-ac', '2']);
  make('vp9-opus.webm', ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-c:a', 'libopus', '-ac', '2']);
}
