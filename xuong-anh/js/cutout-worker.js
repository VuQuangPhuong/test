import { cutout } from './cutout.js';
onmessage = async ({ data: { id, blob, opts } }) => {
  try { postMessage({ id, done: await cutout(blob, opts, p => postMessage({ id, p })) }); }
  catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
