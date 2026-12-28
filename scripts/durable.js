/* Only transfer bounded byte ranges to this invocation's loopback receiver. */
(async (path, key, endpoint, size, total, ranges) => {
  const base = location.pathname.match(/^(.*\/notebook\/st\/[^/]+\/)/);
  if (!base || path.split('/').some(x => x === '..' || x === '.')) throw Error('invalid_path');
  const url = location.origin + base[1] + 'files/' + path.split('/').map(encodeURIComponent).join('/');
  if (new URL(url).origin !== location.origin ||
      !/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}\/$/.test(endpoint)) throw Error('invalid_origin');
  const status = {bytes: 0, retries: 0, done: false};
  const controller = new AbortController();
  window[key] = {status, controller};
  let cursor = 0;
  async function worker() {
    while (cursor < ranges.length && !controller.signal.aborted) {
      const range = ranges[cursor];
      const i = range[0]++;
      if (range[0] === range[1]) cursor++;
      const a = i * size, b = Math.min(total, a + size) - 1;
      let data;
      for (let j = 0; ; j++) {
        if (controller.signal.aborted) return;
        const ac = new AbortController();
        const stop = () => ac.abort();
        const timer = setTimeout(stop, 45000);
        controller.signal.addEventListener('abort', stop);
        try {
          if (!data) {
            const r = await fetch(url, {credentials:'same-origin', cache:'no-store',
              redirect:'error', signal:ac.signal, headers:{Range:'bytes=' + a + '-' + b}});
            if (r.status !== 206 || r.headers.get('content-range') !== 'bytes ' + a + '-' + b + '/' + total) {
              ac.abort();
              if ([408,429].includes(r.status) || r.status >= 500) throw Error('transient_' + r.status);
              throw Error('invalid_range_' + r.status);
            }
            const buf = await r.blob();
            if (buf.size !== b-a+1) throw Error('short_read');
            data = buf.slice(0, buf.size, "");
          }
          const ack = await fetch(endpoint + i, {method:'POST', credentials:'omit',
            referrerPolicy:'no-referrer', redirect:'error', signal:ac.signal, body:data});
          if (ack.status !== 204) throw Error('receiver_' + ack.status);
          status.bytes += data.size;
          break;
        } catch (e) {
          if (controller.signal.aborted || j >= (data ? 1 : 5) || /invalid_range|receiver_/.test(String(e))) throw e;
          status.retries++;
          await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** j));
        } finally {
          clearTimeout(timer);
          controller.signal.removeEventListener('abort',stop);
        }
      }
    }
  }
  Promise.all(Array.from({length:6},worker)).then(() => {status.done = true;})
    .catch(e => {status.error = String(e).slice(0,120); controller.abort();});
  return status;
})
