const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html','utf8');
const workspace = fs.readFileSync('workspace.js','utf8');
function sourceFunction(source,name) {
  const match=source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`));
  assert.ok(match,`Missing function ${name}`);
  return match[0];
}
function dateContext(instant,timeZone='Asia/Taipei') {
  process.env.TZ=timeZone;
  class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [instant])); } }
  const context=vm.createContext({ Date:TestDate, pad2:value=>String(value).padStart(2,'0'), plannerOffset:0 });
  vm.runInContext(sourceFunction(html,'localDateString')+'\n'+sourceFunction(workspace,'plannerWeekDates'),context);
  return expression=>vm.runInContext(expression,context);
}

test('Taiwan midnight stays on the local day instead of UTC yesterday',()=>{
  const run=dateContext('2026-12-06T16:05:00Z');
  assert.equal(run('localDateString()'),'2026-12-07');
});
test('Sunday belongs to the preceding Monday and next week crosses year correctly',()=>{
  const run=dateContext('2027-01-03T10:00:00+08:00');
  assert.deepEqual(Array.from(run('plannerWeekDates()')),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
  assert.equal(run('plannerOffset=1;plannerWeekDates()[0]'),'2027-01-04');
  assert.equal(run('plannerOffset=-1;plannerWeekDates()[6]'),'2026-12-27');
});
test('week navigation handles leap day',()=>{
  const run=dateContext('2028-02-29T00:15:00+08:00');
  assert.equal(run('plannerWeekDates()[0]'),'2028-02-28');
  assert.equal(run('plannerWeekDates()[6]'),'2028-03-05');
});
test('calendar days remain consecutive across daylight saving changes',()=>{
  const run=dateContext('2027-03-14T12:00:00-04:00','America/New_York');
  assert.equal(run('plannerWeekDates()[0]'),'2027-03-08');
  assert.equal(run('plannerWeekDates()[6]'),'2027-03-14');
});
test('every offline precache asset exists, including the new UI',()=>{
  const worker=fs.readFileSync('sw.js','utf8');
  const assets=worker.match(/const ASSETS = \[([^]*?)\];/)[1].matchAll(/"\.\/([^"]*)"/g);
  const paths=Array.from(assets,match=>match[1] || 'index.html');
  assert.ok(paths.includes('workspace.css'));
  assert.ok(paths.includes('workspace.js'));
  paths.forEach(file=>assert.ok(fs.existsSync(file),`Missing offline file: ${file}`));
});
test('all inline and external application scripts compile',()=>{
  for(const match of html.matchAll(/<script>([^]*?)<\/script>/g)) new vm.Script(match[1]);
  new vm.Script(workspace);
  new vm.Script(fs.readFileSync('learning-core.js','utf8'));
  new vm.Script(fs.readFileSync('learning-ui.js','utf8'));
  new vm.Script(fs.readFileSync('sw.js','utf8'));
});
test('task names and imported identifiers remain safe inside HTML attributes',()=>{
  const context=vm.createContext({ SUBJECTS:{} });
  vm.runInContext(sourceFunction(html,'escapeHtml')+'\n'+sourceFunction(html,'taskRowHtml'),context);
  const task={id:'test\"\'id',title:'題目 "A" <script>測試</script>',done:false};
  context.task=task;
  const rendered=vm.runInContext('taskRowHtml(task)',context);
  assert.ok(rendered.includes('&lt;script&gt;'));
  assert.ok(rendered.includes('&quot;A&quot;'));
  const handler=rendered.match(/onchange="([^"]*)"/)[1]
    .replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&amp;','&');
  let received;
  vm.runInNewContext(handler,{toggleTask:id=>received=id});
  assert.equal(received,task.id);
});
test('offline worker returns cached assets, uses HTML only for navigation',async()=>{
  const listeners={};
  const cachedCss=new Response('body { color: green; }');
  const cachedPage=new Response('<html>Study room</html>');
  const context=vm.createContext({
    URL,Response,
    self:{ location:{origin:'http://localhost:8765'}, addEventListener:(name,handler)=>listeners[name]=handler },
    caches:{match:async request=>request==='./index.html'?cachedPage:request.url?.endsWith('workspace.css')?cachedCss:undefined},
    fetch:async()=>{throw new Error('offline');}
  });
  vm.runInContext(fs.readFileSync('sw.js','utf8'),context);
  function request(path,mode) {
    let response;
    listeners.fetch({request:{method:'GET',url:'http://localhost:8765/'+path,mode},respondWith:result=>response=result});
    return response;
  }
  assert.equal(await request('workspace.css','no-cors'),cachedCss);
  assert.equal(await request('unavailable-page','navigate'),cachedPage);
  assert.equal((await request('missing.js','no-cors')).type,'error');
});
