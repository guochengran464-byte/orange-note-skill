const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../scripts/parallel.js', 'utf8');

async function simulate(failure) {
  const calls = [], window = {};
  let saved;
  class LocalURL extends URL {
    static createObjectURL(blob) { saved = blob; return 'blob:test'; }
  }
  const env = {
    window, Blob, URL: LocalURL, AbortController, setTimeout, clearTimeout,
    location: {origin: 'https://test.invalid', pathname: '/notebook/st/demo/sn-agent-lite'},
    document: {createElement: () => ({click(){}, remove(){}}), body: {appendChild(){}}},
    fetch: async (url, options) => {
      assert.equal(url, 'https://test.invalid/notebook/st/demo/files/a%20b');
      const range = options.headers.Range.slice(6);
      calls.push(range);
      if (failure === 'ignored') return {status: 200};
      if (failure === 'transient' && calls.length === 1) throw Error('timeout');
      const [a,b] = range.split('-').map(Number);
      const expected = 'bytes ' + range + '/13';
      return {status:206, headers: {get:() => failure === 'wrong' ? 'bytes 0-3/13' : expected},
        blob:async () => new Blob(['0123456789abc'.slice(a,b+1)])};
    }
  };
  const run = vm.runInNewContext(source.replace('16 * 1024 * 1024', '4'), env);
  const status = await run('a b','test',2,13,'test.bin');
  for (let i=0; i<300 && !status.done && !status.error; i++) {
    await new Promise(resolve => setTimeout(resolve,10));
  }
  return {status, saved, calls};
}
test('retry one failed range and assemble in offset order', async () => {
  const {status, saved, calls} = await simulate('transient');
  assert.equal(status.done,true);
  assert.equal(status.retries,1);
  assert.deepEqual(calls,['2-5','6-9','10-12','2-5']);
  assert.equal(await saved.text(),'23456789abc');
});
for (const error of ['ignored','wrong']) {
  test('reject ' + error + ' range without publication', async () => {
    const {status, saved} = await simulate(error);
    assert.match(status.error,/invalid_range/);
    assert.equal(saved,undefined);
  });
}
