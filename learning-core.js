/* Shared data model and recommendation rules. No DOM or network dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudyLearning = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const KEY = 'studyLearning_v1';
  const LEVELS = ['尚未開始', '還在理解', '可以解題', '熟悉穩定'];
  const OUTCOMES = { independent: '自己做出來', hint: '需要提示', stuck: '還是不會' };
  const text = (value, max = 10000) => typeof value === 'string' ? value.slice(0, max) : '';
  const date = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return '';
    const d = new Date(value + 'T12:00:00');
    return Number.isNaN(d.getTime()) || localDay(d) !== value ? '' : value;
  };
  const photo = value => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value || '') && value.length <= 700000 ? value : '';
  function localDay(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function addDays(day, count) {
    const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + count); return localDay(d);
  }
  function uid() { return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); }
  function empty() { return { version:1, subjects:Object.create(null), sessions:[], activeSession:null }; }
  function normalize(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || input.version !== 1) throw new Error('學習資料格式不正確或版本不支援');
    const result = empty();
    for (const [key, source] of Object.entries(input.subjects || {})) {
      if (!source || typeof source !== 'object') continue;
      const item = { chapters:[], mastery:Object.create(null), questions:[] };
      const chapterIds = new Set();
      for (const ch of Array.isArray(source.chapters) ? source.chapters : []) {
        if (!ch || !text(ch.id,500) || !text(ch.name,200).trim() || chapterIds.has(ch.id)) continue;
        chapterIds.add(ch.id); item.chapters.push({id:text(ch.id,500), name:text(ch.name,200).trim()});
      }
      for (const [id, mastery] of Object.entries(source.mastery || {})) {
        if (!mastery || typeof mastery !== 'object') continue;
        item.mastery[id] = { level:[0,1,2,3].includes(mastery.level) ? mastery.level : 0, note:text(mastery.note), updatedAt:date(mastery.updatedAt) };
      }
      const ids = new Set();
      for (const q of Array.isArray(source.questions) ? source.questions : []) {
        if (!q || !text(q.id,200) || !text(q.title,300).trim() || ids.has(q.id)) continue;
        ids.add(q.id);
        item.questions.push({
          id:text(q.id,200), title:text(q.title,300).trim(), chapterId:text(q.chapterId,500),
          prompt:text(q.prompt), answer:text(q.answer), note:text(q.note), reason:text(q.reason,100),
          image:photo(q.image), answerImage:photo(q.answerImage), status:q.status === 'resolved' ? 'resolved' : 'active',
          box:Math.min(4, Math.max(0,Math.floor(Number(q.box)||0))), createdAt:date(q.createdAt), nextReview:date(q.nextReview),
          history:(Array.isArray(q.history) ? q.history : []).filter(h=>h && OUTCOMES[h.outcome] && date(h.date)).slice(-100).map(h=>({date:h.date,outcome:h.outcome,note:text(h.note,2000)}))
        });
      }
      result.subjects[key] = item;
    }
    const sessionIds = new Set();
    for (const session of Array.isArray(input.sessions) ? input.sessions.slice(-10) : []) {
      if (!session || !text(session.id,200) || sessionIds.has(session.id)) continue;
      sessionIds.add(session.id);
      result.sessions.push({id:text(session.id,200), date:date(session.date), minutes:[15,30,60].includes(session.minutes) ? session.minutes : 30,
        mood:['tired','normal','energetic'].includes(session.mood) ? session.mood : 'normal', subjectKey:text(session.subjectKey,200),
        items:(Array.isArray(session.items) ? session.items : []).filter(i=>i && ['question','chapter','video'].includes(i.kind)).slice(0,5).map(i=>({id:text(i.id,500),kind:i.kind,subjectKey:text(i.subjectKey,200),chapterId:text(i.chapterId,500),questionId:text(i.questionId,200),videoId:text(i.videoId,200),title:text(i.title,400),reason:text(i.reason,600),done:i.done === true}))});
    }
    result.activeSession = result.sessions.some(s=>s.id===input.activeSession) ? input.activeSession : null;
    return result;
  }
  function subject(db, key) {
    if (!Object.hasOwn(db.subjects,key)) db.subjects[key]={chapters:[],mastery:Object.create(null),questions:[]};
    return db.subjects[key];
  }
  function chapters(db, key, descriptor, videos = []) {
    const grouped = new Map();
    videos.forEach((video,index)=>{
      let name = descriptor.chapterFn ? descriptor.chapterFn(video,index) : '';
      name = text(name,200).trim() || '自主學習';
      const id = 'auto:' + name;
      if (!grouped.has(id)) grouped.set(id,{id,name,videoIds:[]});
      grouped.get(id).videoIds.push(video.id);
    });
    if (!grouped.size) grouped.set('auto:自主學習',{id:'auto:自主學習',name:'自主學習',videoIds:[]});
    const data = Object.hasOwn(db.subjects,key) ? db.subjects[key] : {chapters:[]};
    data.chapters.forEach(ch=>{if(!grouped.has(ch.id)) grouped.set(ch.id,{...ch,videoIds:[]});});
    return [...grouped.values()];
  }
  function review(question, outcome, day, note = '') {
    if (!OUTCOMES[outcome]) throw new Error('請選擇這次的解題結果');
    if (question.status === 'resolved') throw new Error('請先將這題移回待複習');
    if (!date(day)) throw new Error('複習日期不正確');
    const box = outcome === 'independent' ? Math.min(4,(question.box || 0)+1) : 0;
    const interval = outcome === 'independent' ? [0,3,7,14,30][box] : 1;
    return {...question,box,nextReview:addDays(day,interval),history:[...question.history,{date:day,outcome,note:text(note,2000)}].slice(-100)};
  }
  function due(question, day) { return question.status !== 'resolved' && (!question.nextReview || question.nextReview <= day); }
  function recommend({db, subjects, raw, progress, exams, day, minutes = 30, mood = 'normal', subjectKey = '', exclude = []}) {
    const candidates = [];
    for (const [key, descriptor] of Object.entries(subjects)) {
      if (subjectKey && key !== subjectKey) continue;
      const data = Object.hasOwn(db.subjects,key) ? db.subjects[key] : {questions:[],mastery:{}};
      const allChapters = chapters(db,key,descriptor,raw[key] || []);
      const soon = (exams[key] || []).filter(ex=>ex.date>=day && ex.date<=addDays(day,14)).sort((a,b)=>a.date.localeCompare(b.date))[0];
      const examBonus = soon ? 35 : 0;
      const examReason = soon ? `；${soon.date} 有${soon.label || '考試'}` : '';
      data.questions.filter(q=>due(q,day)).forEach(q=>candidates.push({id:`question:${key}:${q.id}`,kind:'question',subjectKey:key,chapterId:q.chapterId,questionId:q.id,title:`重做：${q.title}`,reason:`${q.nextReview && q.nextReview<day?'已到期':'今天可複習'}，${q.history.length?'上次'+OUTCOMES[q.history.at(-1).outcome]:'尚未重做'}${examReason}`,score:200+examBonus+(q.history.at(-1)?.outcome==='stuck'?15:0)}));
      allChapters.forEach(ch=>{
        const mastery=data.mastery[ch.id] || {level:0,note:''};
        if (mastery.level===1 || mastery.note || (mood==='tired' && mastery.level>=2)) {
          candidates.push({id:`chapter:${key}:${ch.id}`,kind:'chapter',subjectKey:key,chapterId:ch.id,title:`${mastery.level>=2?'回想':'釐清'}：${ch.name}`,reason:`掌握度：${LEVELS[mastery.level]}${mastery.note?'；有記下待釐清的卡點':''}${examReason}`,score:80+examBonus+(mastery.note?10:0)+(mood==='tired' && mastery.level>=2?25:0)});
        }
      });
      if (mood !== 'tired' || !candidates.some(c=>c.subjectKey===key)) {
        const next = (raw[key] || []).find(v=>!progress[key]?.[v.id]?.watched);
        if(next) {
          const ch=allChapters.find(c=>c.videoIds.includes(next.id));
          candidates.push({id:`video:${key}:${next.id}`,kind:'video',subjectKey:key,chapterId:ch?.id || '',videoId:next.id,title:`繼續學習：${next.t}`,reason:`接著看一小段，不必一次看完整部影片${examReason}`,score:45+examBonus+(mood==='energetic'?30:0)});
        } else if(!allChapters.some(ch=>(data.mastery[ch.id]?.level || 0)>0) && !candidates.some(c=>c.subjectKey===key && c.kind==='chapter')) {
          const first=allChapters.find(ch=>ch.id!=='auto:自主學習') || allChapters[0];
          candidates.push({id:`chapter:${key}:${first.id}`,kind:'chapter',subjectKey:key,chapterId:first.id,title:`開始整理：${first.name}`,reason:'先選一小段教材，記下目前懂了多少',score:20+examBonus});
        }
      }
    }
    candidates.sort((a,b)=>b.score-a.score || a.id.localeCompare(b.id));
    const limit = minutes<=15 ? 2 : minutes>=60 ? 4 : 3;
    const selected=[]; const usedChapters=new Set();
    for (const item of candidates) {
      if(exclude.includes(item.id)) continue;
      const group=item.subjectKey+'|'+item.chapterId;
      if(item.kind==='chapter' && usedChapters.has(group)) continue;
      selected.push(item); usedChapters.add(group);
      if(selected.length>=limit) break;
    }
    return selected.map(({score,...item})=>({...item,done:false}));
  }
  function repository(storage) {
    function read() { const value=storage.getItem(KEY); return value ? normalize(JSON.parse(value)) : empty(); }
    function write(db) { const clean=normalize(db); storage.setItem(KEY,JSON.stringify(clean)); return clean; }
    return {read,write,update(callback) {const db=read(); const result=callback(db); write(db); return result;}};
  }
  function storageTransaction(storage,callback) {
    const before=new Map(Array.from({length:storage.length},(_,i)=>{const key=storage.key(i);return [key,storage.getItem(key)];}));
    try {return callback();}
    catch(error) {
      const keys=Array.from({length:storage.length},(_,i)=>storage.key(i));
      // Free changed entries before restoring originals so quota failure is reversible.
      keys.forEach(key=>{if(!before.has(key) || before.get(key)!==storage.getItem(key)) storage.removeItem(key);});
      before.forEach((value,key)=>{if(storage.getItem(key)!==value) storage.setItem(key,value);});
      throw error;
    }
  }
  return { KEY,LEVELS,OUTCOMES,localDay,addDays,uid,empty,normalize,subject,chapters,review,due,recommend,repository,storageTransaction };
});
