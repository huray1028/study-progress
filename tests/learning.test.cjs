const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const L=require('../learning-core.js');
const day='2026-12-10';
const subjects={a:{key:'a',name:'科目 A',chapterFn:item=>item.chapter},b:{key:'b',name:'科目 B',chapterFn:item=>item.chapter},custom:{key:'custom',name:'新增科目'}};
const raw={a:[{id:'a1',t:'A 影片 1',chapter:'第一章'},{id:'a2',t:'A 影片 2',chapter:'第一章'}],b:[{id:'b1',t:'B 影片 1',chapter:'第一章'}],custom:[]};
function question(overrides={}) {return {id:'q1',title:'第 12 題',chapterId:'auto:第一章',prompt:'題目',answer:'解答',note:'列式卡點',reason:'觀念不熟',image:'',answerImage:'',status:'active',box:0,createdAt:day,nextReview:day,history:[],...overrides};}
function recommendation(db,overrides={}) {return L.recommend({db,subjects,raw,progress:{},exams:{},day,...overrides});}
function memoryStorage() {const map=new Map();return {getItem:key=>map.get(key) || null,setItem:(key,value)=>map.set(key,value)};}

test('all real built-in subjects group every video into stable chapters',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const code=html.slice(html.indexOf('const CIRCUITS_CHAPTERS'),html.indexOf('const STORAGE_KEY'));
  const data=vm.runInNewContext(code+'; ({SUBJECTS,RAW});');
  const db=L.empty();
  assert.equal(Object.keys(data.SUBJECTS).length,4);
  for(const [key,subject] of Object.entries(data.SUBJECTS)) {
    const chapters=L.chapters(db,key,subject,data.RAW[key]);
    assert.ok(chapters.length>0,key);
    assert.equal(chapters.flatMap(ch=>ch.videoIds).length,data.RAW[key].length,key);
    assert.equal(new Set(chapters.flatMap(ch=>ch.videoIds)).size,data.RAW[key].length,key);
    assert.deepEqual(L.chapters(db,key,subject,data.RAW[key]).map(ch=>ch.id),chapters.map(ch=>ch.id));
  }
});
test('new empty subjects and custom chapters use the same API',()=>{
  const db=L.empty();
  assert.equal(L.chapters(db,'custom',subjects.custom,[])[0].name,'自主學習');
  L.subject(db,'custom').chapters.push({id:'manual',name:'手寫講義第一章'});
  assert.deepEqual(L.chapters(db,'custom',subjects.custom,[]).map(ch=>ch.name),['自主學習','手寫講義第一章']);
  L.subject(db,'custom').mastery.manual={level:1,note:'還不懂',updatedAt:day};
  assert.equal(recommendation(db,{subjectKey:'custom'})[0].chapterId,'manual');
});
test('same chapter names and question IDs stay isolated by subject',()=>{
  const db=L.empty();
  L.subject(db,'a').questions.push(question());
  L.subject(db,'b').questions.push(question({title:'B 題目'}));
  L.subject(db,'a').mastery['auto:第一章']={level:1,note:'A 的卡點',updatedAt:day};
  const updated=L.review(db.subjects.a.questions[0],'hint',day);
  db.subjects.a.questions[0]=updated;
  assert.equal(db.subjects.b.questions[0].history.length,0);
  assert.equal(db.subjects.b.questions[0].nextReview,day);
  assert.equal(db.subjects.b.mastery['auto:第一章'],undefined);
  assert.deepEqual(recommendation(db,{subjectKey:'b'}).map(i=>i.subjectKey),['b','b']);
});
test('successful reviews lengthen spacing; hint or stuck resets to next day',()=>{
  let q=question();
  for(const [expected,reviewDay] of [['2026-12-13','2026-12-10'],['2026-12-20','2026-12-13'],['2027-01-03','2026-12-20'],['2027-02-02','2027-01-03']]) {
    q=L.review(q,'independent',reviewDay);assert.equal(q.nextReview,expected);
  }
  q=L.review(q,'stuck','2027-02-02','忘了列式');
  assert.equal(q.nextReview,'2027-02-03');assert.equal(q.box,0);
  assert.equal(q.history.at(-1).note,'忘了列式');
  q=L.review(q,'hint','2027-02-03');assert.equal(q.nextReview,'2027-02-04');
});
test('review never changes chapter mastery or original question and has no time limit',()=>{
  const q=question(); const reviewed=L.review(q,'independent',day);
  assert.equal(q.history.length,0);assert.equal(reviewed.history.length,1);
  assert.ok(!('duration' in reviewed));assert.ok(!('timeLimit' in reviewed));
  assert.throws(()=>L.review(question({status:'resolved'}),'hint',day));
  assert.throws(()=>L.review(q,'unknown',day));
});
test('due questions rank first; resolved, future and removed-subject questions are excluded',()=>{
  const db=L.empty();
  L.subject(db,'a').questions.push(question(),question({id:'future',nextReview:'2026-12-11'}),question({id:'done',status:'resolved'}));
  L.subject(db,'removed').questions.push(question());
  const items=recommendation(db,{minutes:60});
  assert.equal(items[0].questionId,'q1');
  assert.ok(items.every(i=>i.questionId!=='future' && i.questionId!=='done' && i.subjectKey!=='removed'));
});
test('upcoming exams prioritize weak chapters and watched videos are skipped',()=>{
  const db=L.empty();
  L.subject(db,'a').mastery['auto:第一章']={level:1,note:'',updatedAt:day};
  L.subject(db,'b').mastery['auto:第一章']={level:1,note:'',updatedAt:day};
  const items=recommendation(db,{exams:{b:[{date:'2026-12-12',label:'小考'}]},progress:{a:{a1:{watched:true}}},minutes:60});
  assert.equal(items[0].subjectKey,'b');assert.ok(items[0].reason.includes('小考'));
  assert.ok(items.some(i=>i.videoId==='a2'));assert.ok(items.every(i=>i.videoId!=='a1'));
});
test('tired sessions prefer known content; selected subject and replacement exclusions are respected',()=>{
  const db=L.empty();
  const data=L.subject(db,'a');
  data.mastery['auto:第一章']={level:3,note:'',updatedAt:day};
  const items=recommendation(db,{subjectKey:'a',mood:'tired'});
  assert.equal(items[0].kind,'chapter');assert.ok(items[0].title.includes('回想'));
  assert.ok(items.every(i=>i.subjectKey==='a'));
  const replacements=recommendation(db,{exclude:items.map(i=>i.id)});
  assert.ok(replacements.every(i=>!items.some(previous=>previous.id===i.id)));
});
test('session size is a suggestion, with no per-question duration or forced deadline',()=>{
  const db=L.empty();
  for(let i=0;i<8;i++) L.subject(db,'a').questions.push(question({id:'q'+i}));
  for(const [minutes,count] of [[15,2],[30,3],[60,4]]) {
    const items=recommendation(db,{minutes});assert.equal(items.length,count);
    assert.equal(new Set(items.map(i=>i.id)).size,count);
    assert.ok(items.every(i=>!('minutes' in i) && !('deadline' in i) && !('timeLimit' in i)));
  }
});
test('backup round trip preserves photos, notes, mastery, history and session progress',()=>{
  const db=L.empty(), data=L.subject(db,'custom');
  data.chapters.push({id:'manual',name:'第一章'});
  data.mastery.manual={level:2,note:'概念筆記',updatedAt:day};
  const image='data:image/jpeg;base64,aGVsbG8=';
  data.questions.push(L.review(question({image,answerImage:image,chapterId:'manual'}),'hint',day,'重做心得'));
  db.sessions.push({id:'session1',date:day,minutes:30,mood:'normal',subjectKey:'custom',items:[{id:'i',kind:'question',subjectKey:'custom',questionId:'q1',chapterId:'manual',title:'重做',reason:'到期',done:true}]});db.activeSession='session1';
  const restored=L.normalize(JSON.parse(JSON.stringify(db)));
  assert.equal(restored.subjects.custom.questions[0].image,image);
  assert.equal(restored.subjects.custom.questions[0].answerImage,image);
  assert.equal(restored.subjects.custom.questions[0].history[0].note,'重做心得');
  assert.equal(restored.subjects.custom.mastery.manual.level,2);
  assert.equal(restored.sessions[0].items[0].done,true);assert.equal(restored.activeSession,'session1');
});
test('repository failures never overwrite the last saved data',()=>{
  const storage=memoryStorage(),repo=L.repository(storage);
  repo.update(db=>L.subject(db,'a').questions.push(question()));
  const original=storage.getItem(L.KEY);
  storage.setItem=()=>{throw Object.assign(new Error('full'),{name:'QuotaExceededError'});};
  assert.throws(()=>repo.update(db=>db.subjects.a.questions.push(question({id:'q2'}))),{name:'QuotaExceededError'});
  assert.equal(storage.getItem(L.KEY),original);
  assert.equal(repo.read().subjects.a.questions.length,1);
});
test('future reviews do not block a new offline subject from starting its chapter',()=>{
  const db=L.empty();L.subject(db,'custom').questions.push(question({nextReview:'2026-12-20',chapterId:'manual'}));
  db.subjects.custom.chapters.push({id:'manual',name:'自訂章節'});
  const items=recommendation(db,{subjectKey:'custom'});
  assert.equal(items[0].kind,'chapter');assert.equal(items[0].chapterId,'manual');
  assert.ok(items.every(item=>item.kind!=='question'));
});
test('malformed or unsupported backup data is rejected; invalid images and states are sanitized',()=>{
  assert.throws(()=>L.normalize({version:2}));assert.throws(()=>L.normalize(null));
  const db=L.empty();L.subject(db,'a').questions.push(question({box:1.5,image:'javascript:alert(1)',nextReview:'2026-02-30'}));
  const result=L.normalize(db).subjects.a.questions[0];
  assert.equal(result.box,1);assert.equal(result.image,'');assert.equal(result.nextReview,'');
  assert.equal(L.review(result,'independent',day).nextReview,'2026-12-17');
});
test('dictionary keys cannot pollute prototypes',()=>{
  const db=L.empty(); L.subject(db,'__proto__').questions.push(question());
  const result=L.normalize(JSON.parse(JSON.stringify(db)));
  assert.equal(result.subjects.__proto__.questions.length,1);
  assert.equal({}.questions,undefined);
});
test('failed full import rolls back changed and new storage entries without losing existing data',()=>{
  const values=new Map([['existing','old'],['notes','keep']]);
  const storage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:key=>values.get(key) ?? null,
    removeItem:key=>values.delete(key),setItem:(key,value)=>{if(value==='too-big') throw Object.assign(new Error('quota'),{name:'QuotaExceededError'});values.set(key,value);}};
  assert.throws(()=>L.storageTransaction(storage,()=>{storage.setItem('existing','new');storage.setItem('added','new');storage.setItem(L.KEY,'too-big');}),{name:'QuotaExceededError'});
  assert.deepEqual([...values],[['notes','keep'],['existing','old']]);
  L.storageTransaction(storage,()=>storage.setItem('existing','successful import'));
  assert.equal(storage.getItem('existing'),'successful import');
});
