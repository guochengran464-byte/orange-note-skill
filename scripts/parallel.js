/* Evaluate on the controller-owned StereoNote page. Keep authentication and
 * binary data in the browser. A repeat call in the same tab returns progress. */
(async (path, key, start, total, filename) => {
  const base = location.pathname.match(/^(.*\/notebook\/st\/[^/]+\/)/);
  if (!base || path.split('/').some(x => x === '..' || x === '.')) throw Error('invalid_path');
  const url = location.origin + base[1] + 'files/' + path.split('/').map(encodeURIComponent).join('/');
  if (new URL(url).origin !== location.origin) throw Error('invalid_origin');
  if (window[key]) return window[key].status;

  const size = 16 * 1024 * 1024;
  const count = Math.ceil((total - start) / size);
  let next = 0;
  const parts = [];
  const status = {bytes: 0, retries: 0, done: false};
  const controller = new AbortController();
  const state = window[key] = {status, controller};

  async function worker() {
    while (next < count && !controller.signal.aborted) {
      const i = next++;
      const a = start + i * size;
      const b = Math.min(total, a + size) - 1;
      for (let j = 0; ; j++) {
        if (controller.signal.aborted) return;
        const ac = new AbortController();
        const stop = () => ac.abort();
        const timer = setTimeout(stop, 45000);
        controller.signal.addEventListener('abort', stop);
        try {
          const r = await fetch(url, {
            credentials: 'same-origin', cache: 'no-store', redirect: 'error',
            signal: ac.signal, headers: {Range: 'bytes=' + a + '-' + b}
          });
          if (r.status !== 206 || r.headers.get('content-range') !== 'bytes ' + a + '-' + b + '/' + total) {
            ac.abort();
            if (r.status === 408 || r.status === 429 || r.status >= 500) throw Error('transient_' + r.status);
            throw Error('invalid_range_' + r.status);
          }
          const blob = await r.blob();
          if (blob.size !== b - a + 1) throw Error('short_read');
          parts[i] = blob;
          status.bytes += blob.size;
          break;
        } catch (e) {
          if (controller.signal.aborted || j >= 4 || String(e).includes('invalid_range')) throw e;
          status.retries++;
          await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** j));
        } finally {
          clearTimeout(timer);
          controller.signal.removeEventListener('abort', stop);
        }
      }
    }
  }

  Promise.all(Array.from({length: 4}, worker)).then(() => {
    if (controller.signal.aborted) return;
    const file = new Blob(parts, {type: 'application/octet-stream'});
    if (file.size !== total - start) throw Error('size_mismatch');
    const link = document.createElement('a');
    link.href = state.url = URL.createObjectURL(file);
    link.download = filename;
    document.body.appendChild(link);
    try { link.click(); } finally { link.remove(); }
    status.done = true;
  }).catch(e => {
    status.error = String(e).slice(0, 120);
    controller.abort();
  });
  return status;
})
