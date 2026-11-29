// Opens a media file for streaming reads. The file is never loaded fully into memory.
import { Input, BlobSource, ALL_FORMATS } from 'mediabunny';

export function openInput(file: Blob): Input {
  return new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
}
