const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../scripts/durable.js', 'utf8');

async function run(failure) {
  const calls = [], posted = [];
  const endpoint = 'http://127.0.0.1:12345/' + 'a'.repeat(32) + '/';
  const env = {
    window: {}, URL, AbortController, setTimeout, clearTimeout,
    location:{origin:'https://inner.dcs.cloud',pathname:'/notebook/st/test/sn-agent-lite'},
    fetch: async (url, opts) => {
      if (url.startsWith(endpoint)) {
        assert.equal(opts.credentials,'omit');
        assert.equal(opts.referrerPolicy,'no-referrer');
        assert.equal(opts.redirect,'error');
        posted.push([url.slice(endpoint.length),await opts.body.text()]);
        return {status:204};
      }
      const range = opts.headers.Range.slice(6);
      calls.push(range);
      if (failure === 'transient' && calls.length === 1) throw Error('offline');
      if (failure === 'ignored') return {status:200};
      const [a,b] = range.split('-').map(Number);
      return {status:206,headers:{get:()=> 'bytes ' + range + '/14'},
        blob:async()=>new Blob(['abcdefghijklmn'.slice(a,b+1)])};
    }
  };
  const start = vm.runInNewContext(source, env);
  const status = await start('a','test',endpoint,4,14,[[1,2],[3,4]]);
  for(let i=0; i<300 && !status.done && !status.error; i++) await new Promise(r=>setTimeout(r,10));
  return {calls,posted,status};
}
test('only request missing ranges and retry transient failure',async()=>{
  const {calls,posted,status}=await run('transient');
  assert.equal(status.done,true);
  assert.equal(status.bytes,6);
  assert.equal(status.retries,1);
  assert.deepEqual(calls,['4-7','12-13','4-7']);
  assert.deepEqual(posted.sort(),[['1','efgh'],['3','mn']]);
});
test('refuse ignored ranges before sending bytes locally',async()=>{
  const {posted,status}=await run('ignored');
  assert.match(status.error,/invalid_range_200/);
  assert.deepEqual(posted,[]);
});
