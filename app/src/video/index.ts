import type { SampleClip, VideoApi } from '../contracts';
import { createLiveCamera, createSimCamera } from './camera';
import { compile } from './compile';
import { record } from './record';

export { CameraError } from './errors';
export { compile, createLiveCamera, createSimCamera, record };

export async function samples(): Promise<SampleClip[]> {
  const r = await fetch(new URL('samples/manifest.json', document.baseURI));
  if (!r.ok) throw new Error(`Samples unavailable (${r.status})`);
  return (await r.json() as { samples: SampleClip[] }).samples;
}

// Compile-time check that the exports match the contract.
({ compile, record, createLiveCamera, createSimCamera, samples }) satisfies VideoApi;
