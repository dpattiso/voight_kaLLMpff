import type { Recording } from './recorder';

// Interviews taken down from the real model by the scripted examiner (recorder.ts), one to a file in
// recordings/. They are made with `npm run record`, which asks the model and so costs money; once they
// are here they are replayed for nothing, by the tests and from the developer's console.

const files = import.meta.glob<Recording>('./recordings/*.json', { eager: true, import: 'default' });

export const RECORDINGS: Recording[] = Object.keys(files)
  .sort()
  .map((path) => files[path]);
