/* All subjects use the same panels, repository and session rules. */
const learnCore = StudyLearning;
const learnRepo = learnCore.repository(localStorage);
const learnFilters = new Map();
const learnReasons = ['觀念不熟','列式卡住','計算失誤','看錯題意','其他'];
let learnMenuSettings = { minutes:30, mood:'normal', subjectKey:'' };
const learnEscape = value => escapeHtml(String(value ?? ''));

function learnButton(action, label, data = {}, primary = false) {
  return `<button type="button" class="btn ${primary?'primary':''}" data-learn="${action}" ${Object.entries(data).map(([key,value])=>`data-${key}="${learnEscape(value)}"`).join(' ')}>${learnEscape(label)}</button>`;
}
function learnChapters(db,key) { return learnCore.chapters(db,key,SUBJECTS[key],RAW[key] || []); }
function learnChapterName(db,key,id) { return learnChapters(db,key).find(ch=>ch.id===id)?.name || '未分類章節'; }
function learnRefresh() {
  if (currentSubject && SUBJECTS[currentSubject]) renderLearningSubject(currentSubject);
  renderLearningMenu();
}
function learnCommit(callback) {
  try { const value=learnRepo.update(callback); learnRefresh(); return {ok:true,value}; }
  catch(error) { toast(error.name==='QuotaExceededError'?'本機空間不足，資料尚未儲存；請先匯出備份或縮減圖片。':`尚未儲存：${error.message}`); return {ok:false}; }
}
function learnError(error) {
  return `<div class="learning-empty">學習資料暫時無法讀取：${learnEscape(error.message)}<br>請保留現有資料並使用備份還原。</div>`;
}

function renderLearningSubject(key) {
  const masteryHost=document.getElementById('learningMastery');
  const notebookHost=document.getElementById('learningNotebook');
  if(!masteryHost || !notebookHost || !SUBJECTS[key]) return;
  const expanded=new Set([...masteryHost.querySelectorAll('details[open] [data-learning-form="mastery"]')].filter(form=>form.dataset.subject===key).map(form=>form.dataset.chapter));
  try {
    const db=learnRepo.read();
    const data=learnCore.subject(db,key);
    const chapters=learnChapters(db,key);
    const counts=learnCore.LEVELS.map((_,level)=>chapters.filter(ch=>(data.mastery[ch.id]?.level || 0)===level).length);
    masteryHost.innerHTML=`<div class="learning-intro"><h2>看過了，也問問自己懂了多少。</h2><p>依照實際解題感受更新章節掌握度，並記下還不懂的地方。觀看進度與掌握度分開記錄。</p><div class="learning-counts">${counts.map((count,i)=>`<span>${learnCore.LEVELS[i]} <b>${count}</b></span>`).join('')}</div></div>
      <div class="learning-toolbar"><h2>章節地圖 <span class="chip">${chapters.length}</span></h2>${learnButton('add-chapter','＋ 自訂章節',{subject:key})}</div>
      ${chapters.map(ch=>{
        const mastery=data.mastery[ch.id] || {level:0,note:''};
        const questions=data.questions.filter(q=>q.chapterId===ch.id && q.status!=='resolved');
        const watched=ch.videoIds.filter(id=>state[key]?.[id]?.watched).length;
        return `<details class="learning-chapter"><summary><b>${learnEscape(ch.name)}</b><span class="learning-level level-${mastery.level}">${learnCore.LEVELS[mastery.level]}</span><small class="card-note">${ch.videoIds.length?`影片 ${watched}/${ch.videoIds.length} · `:''}待複習 ${questions.length} 題</small></summary><div class="learning-chapter-body"><form class="learning-form" data-learning-form="mastery" data-subject="${learnEscape(key)}" data-chapter="${learnEscape(ch.id)}"><label>目前的掌握度<select class="sel" name="level">${learnCore.LEVELS.map((label,i)=>`<option value="${i}" ${mastery.level===i?'selected':''}>${label}</option>`).join('')}</select></label><label>這裡我還不懂<textarea class="inp" name="note" maxlength="10000" placeholder="例如：為什麼這一步可以忽略初始條件？">${learnEscape(mastery.note)}</textarea></label><div class="learning-form-actions">${mastery.updatedAt?`<span class="card-note">上次更新 ${mastery.updatedAt}</span>`:''}<button class="btn primary" type="submit">儲存掌握度</button>${learnButton('add-question','＋ 記一道錯題',{subject:key,chapter:ch.id})}${learnButton('chapter-questions','查看章節錯題',{subject:key,chapter:ch.id})}</div></form></div></details>`;
      }).join('')}`;
    masteryHost.querySelectorAll('[data-learning-form="mastery"]').forEach(form=>{if(expanded.has(form.dataset.chapter)) form.closest('details').open=true;});
    renderLearningNotebook(key,db);
  } catch(error) { masteryHost.innerHTML=learnError(error); notebookHost.innerHTML=learnError(error); }
}

function renderLearningNotebook(key,db=learnRepo.read()) {
  const host=document.getElementById('learningNotebook'); if(!host) return;
  const data=learnCore.subject(db,key);
  const filters=learnFilters.get(key) || {chapter:'',status:'active',reason:'',search:''};
  learnFilters.set(key,filters);
  const due=data.questions.filter(q=>learnCore.due(q,todayStr())).length;
  host.innerHTML=`<div class="learning-toolbar"><div><h2>錯題本</h2><span class="card-note">待複習 ${data.questions.filter(q=>q.status!=='resolved').length} · 今天可重做 ${due}</span></div>${learnButton('add-question','＋ 新增錯題',{subject:key},true)}</div><p class="learning-help">先藏起解答，照自己的步調重做。題目不計時；重做結果會安排下次複習。</p>
    <div class="learning-filters"><input class="inp" aria-label="搜尋錯題" data-learning-filter="search" data-subject="${learnEscape(key)}" value="${learnEscape(filters.search)}" placeholder="搜尋題號、題目或卡點…"><select class="sel" aria-label="錯題章節" data-learning-filter="chapter" data-subject="${learnEscape(key)}"><option value="">全部章節</option>${learnChapters(db,key).map(ch=>`<option value="${learnEscape(ch.id)}" ${filters.chapter===ch.id?'selected':''}>${learnEscape(ch.name)}</option>`).join('')}</select><select class="sel" aria-label="錯題狀態" data-learning-filter="status" data-subject="${learnEscape(key)}">${[['active','待複習'],['due','今天可重做'],['resolved','已解決'],['all','全部狀態']].map(([value,label])=>`<option value="${value}" ${filters.status===value?'selected':''}>${label}</option>`).join('')}</select><select class="sel" aria-label="錯誤原因篩選" data-learning-filter="reason" data-subject="${learnEscape(key)}"><option value="">全部錯誤原因</option>${learnReasons.map(reason=>`<option ${filters.reason===reason?'selected':''}>${reason}</option>`).join('')}</select></div><div id="learningQuestionList"></div>`;
  renderLearningQuestionList(key,db);
}

function renderLearningQuestionList(key,db=learnRepo.read()) {
  const host=document.getElementById('learningQuestionList'); if(!host) return;
  const data=learnCore.subject(db,key), filters=learnFilters.get(key);
  const query=filters.search.trim().toLowerCase();
  const questions=data.questions.filter(q=>(!filters.chapter || q.chapterId===filters.chapter) && (!filters.reason || q.reason===filters.reason) && (filters.status==='all' || (filters.status==='due'?learnCore.due(q,todayStr()):q.status===filters.status)) && (!query || [q.title,q.prompt,q.note,q.reason].some(value=>value.toLowerCase().includes(query)))).sort((a,b)=>(a.nextReview || '').localeCompare(b.nextReview || '') || b.createdAt.localeCompare(a.createdAt));
  host.innerHTML=questions.length?questions.map(q=>`<article class="learning-question"><h3>${learnEscape(q.title)}</h3><div class="learning-tags"><span>${learnEscape(learnChapterName(db,key,q.chapterId))}</span><span>${learnEscape(q.reason || '尚未分類原因')}</span><span class="${learnCore.due(q,todayStr())?'learning-due':''}">${q.status==='resolved'?'已解決':learnCore.due(q,todayStr())?'今天可重做':`下次 ${q.nextReview}`}</span><span>重做 ${q.history.length} 次</span>${q.image?'<span>附題目圖片</span>':''}</div><div class="learning-preview-text">${learnEscape(q.prompt || q.note || '打開題目，從自己的想法開始。')}</div><div class="learning-question-actions">${q.status==='resolved'?learnButton('reopen-question','移回待複習',{subject:key,question:q.id}):learnButton('review-question','開始重做',{subject:key,question:q.id},true)}${learnButton('edit-question','編輯題目',{subject:key,question:q.id})}${q.status!=='resolved'?learnButton('resolve-question','移到已解決',{subject:key,question:q.id}):''}</div></article>`).join(''):`<div class="learning-empty">${data.questions.length?'沒有符合篩選條件的錯題。':'還沒有錯題。先記題號或貼一張圖片，其他內容可以慢慢補。'}</div>`;
}

function learnDialog(title,html) {
  const previous=document.getElementById('learningDialog'); if(previous) {previous.close();previous.remove();}
  const dialog=document.createElement('dialog'); dialog.id='learningDialog'; dialog.className='learning-dialog';
  dialog.setAttribute('aria-labelledby','learningDialogTitle');
  dialog.innerHTML=`<header><h2 id="learningDialogTitle">${learnEscape(title)}</h2><button type="button" class="btn" aria-label="關閉學習視窗">✕</button></header><div class="learning-dialog-content">${html}</div>`;
  dialog.querySelector('header button').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog); dialog.showModal(); return dialog;
}
function learnDialogError(dialog,error) {
  dialog.querySelector('.learning-form-error').textContent=error.name==='QuotaExceededError'?'本機空間不足，尚未儲存。請先匯出備份，或移除這次新增的圖片。':error.message;
}
function learnAddChapter(key) {
  const dialog=learnDialog('新增自訂章節',`<form class="learning-form"><label>章節名稱<input class="inp" name="name" maxlength="200" placeholder="例如：第三章・交流穩態分析" required autofocus></label><p class="learning-help">可以依課本、講義或自己的讀書順序建立章節。</p><div class="learning-form-error" role="alert"></div><button class="btn primary" type="submit">建立章節</button></form>`);
  dialog.querySelector('form').onsubmit=event=>{
    event.preventDefault(); const name=event.target.elements.name.value.trim(); if(!name) return;
    try { learnRepo.update(db=>{
      if(learnChapters(db,key).some(ch=>ch.name===name)) throw new Error('這個章節已經存在，請使用不同名稱');
      learnCore.subject(db,key).chapters.push({id:'chapter:'+learnCore.uid(),name});
    }); dialog.close(); learnRefresh(); toast('章節已建立'); }
    catch(error) { learnDialogError(dialog,error); }
  };
}

async function learnCompressPhoto(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('請選擇 JPG、PNG 或 WebP 圖片');
  if(file.size>20*1024*1024) throw new Error('這張圖片過大，請選擇 20 MB 以下的圖片');
  const url=URL.createObjectURL(file);
  try {
    const image=new Image(); image.src=url; await image.decode();
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,1400/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio)); canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const context=canvas.getContext('2d'); context.fillStyle='#fff'; context.fillRect(0,0,canvas.width,canvas.height); context.drawImage(image,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',0.78);
    if(data.length>650000) data=canvas.toDataURL('image/jpeg',0.55);
    if(data.length>650000) throw new Error('壓縮後仍然過大，請先裁切成題目範圍再加入');
    return data;
  } finally { URL.revokeObjectURL(url); }
}

function learnEditQuestion(key,id='',chapterId='') {
  const db=learnRepo.read(); const data=learnCore.subject(db,key);
  const existing=data.questions.find(q=>q.id===id);
  if(id && !existing) return toast('這題已不存在');
  const chapters=learnChapters(db,key);
  const draft=existing || {title:'',chapterId:chapterId || chapters[0].id,prompt:'',answer:'',reason:'觀念不熟',note:'',image:'',answerImage:'',nextReview:todayStr()};
  let images={image:draft.image,answerImage:draft.answerImage}; let busy=0;
  const photoVersions={image:0,answerImage:0};
  const dialog=learnDialog(existing?'編輯錯題':'記下一道錯題',`<form class="learning-form" id="learningQuestionForm"><label>題目名稱／題號<input class="inp" name="title" maxlength="300" value="${learnEscape(draft.title)}" placeholder="例如：課本 P.85 第 12 題" required autofocus></label><div class="learning-form-row"><label>所屬章節<select class="sel" name="chapterId">${chapters.map(ch=>`<option value="${learnEscape(ch.id)}" ${ch.id===draft.chapterId?'selected':''}>${learnEscape(ch.name)}</option>`).join('')}</select></label><label>卡住的原因<select class="sel" name="reason">${learnReasons.map(reason=>`<option ${reason===draft.reason?'selected':''}>${reason}</option>`).join('')}</select></label></div><label>題目文字（選填）<textarea class="inp" name="prompt" maxlength="10000" placeholder="可以先只記題號，也能在這裡貼上文字。">${learnEscape(draft.prompt)}</textarea></label>
    <div class="learning-upload"><label>題目圖片（選填）<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label><div data-image-preview="image"></div><button class="btn" type="button" data-remove-photo="image">移除題目圖片</button></div>
    <label>自己的卡點／想法<textarea class="inp" name="note" maxlength="10000" placeholder="例如：知道要用節點分析，但不確定電流方向。">${learnEscape(draft.note)}</textarea></label><label>解答與解法（選填）<textarea class="inp" name="answer" maxlength="10000" placeholder="重做時會先藏起這段內容。">${learnEscape(draft.answer)}</textarea></label>
    <div class="learning-upload"><label>解答圖片（選填）<input type="file" name="answerImage" accept="image/jpeg,image/png,image/webp"></label><div data-image-preview="answerImage"></div><button class="btn" type="button" data-remove-photo="answerImage">移除解答圖片</button></div>
    <label>下次複習日期<input class="inp" type="date" name="nextReview" value="${draft.nextReview || todayStr()}" required></label><p class="learning-help">圖片會壓縮後儲存在這台裝置。也可以先點圖片欄位，再直接貼上剪貼簿圖片；重做不設作答時限。</p><div class="learning-form-error" role="alert"></div><button class="btn primary" type="submit">儲存錯題</button></form>`);
  function paintPhoto(field) { const host=dialog.querySelector(`[data-image-preview="${field}"]`); host.innerHTML=images[field]?`<img class="learning-photo" alt="${field==='image'?'題目':'解答'}圖片預覽" src="${images[field]}">`:''; }
  let pasteTarget='image';
  for(const field of ['image','answerImage']) {
    paintPhoto(field);
    const input=dialog.querySelector(`[name="${field}"]`);
    input.onfocus=()=>pasteTarget=field;
    input.onchange=()=>{if(input.files[0]) processPhoto(field,input.files[0]);};
    dialog.querySelector(`[data-remove-photo="${field}"]`).onclick=()=>{photoVersions[field]++;images[field]='';input.value='';paintPhoto(field);};
  }
  async function processPhoto(field,file) {
    const version=++photoVersions[field];
    busy++; dialog.querySelector('.learning-form-error').textContent='正在處理圖片…';
    try { const compressed=await learnCompressPhoto(file); if(dialog.isConnected && version===photoVersions[field]){images[field]=compressed;paintPhoto(field);dialog.querySelector('.learning-form-error').textContent='';} }
    catch(error) {if(dialog.isConnected) learnDialogError(dialog,error);} finally {busy--;}
  }
  dialog.addEventListener('paste',event=>{
    const file=[...(event.clipboardData?.items || [])].find(item=>item.type.startsWith('image/'))?.getAsFile();
    if(file) {event.preventDefault();processPhoto(pasteTarget,file);}
  });
  dialog.querySelector('form').onsubmit=event=>{
    event.preventDefault(); if(busy) return learnDialogError(dialog,new Error('圖片處理中，請稍後再儲存'));
    const form=event.target; const title=form.elements.title.value.trim(); if(!title) return;
    try {
      learnRepo.update(current=>{
        const target=learnCore.subject(current,key);
        const previous=target.questions.find(q=>q.id===id);
        if(id && !previous) throw new Error('這題已在其他視窗移除，請重新開啟');
        const value={...(previous || {id:learnCore.uid(),createdAt:todayStr(),history:[],status:'active',box:0}),title,chapterId:form.elements.chapterId.value,reason:form.elements.reason.value,prompt:form.elements.prompt.value,note:form.elements.note.value,answer:form.elements.answer.value,nextReview:form.elements.nextReview.value,...images};
        if(previous) target.questions[target.questions.findIndex(q=>q.id===id)]=value; else target.questions.push(value);
      }); dialog.close(); learnRefresh(); toast('錯題已儲存');
    } catch(error) {learnDialogError(dialog,error);}
  };
}

function learnReviewQuestion(key,id,sessionItemId='') {
  const db=learnRepo.read(); const q=learnCore.subject(db,key).questions.find(item=>item.id===id);
  if(!q) return toast('這題已不存在');
  if(q.status==='resolved') return toast('請先將這題移回待複習');
  const dialog=learnDialog('先試著自己解一次',`<div class="learning-tags"><span>${learnEscape(SUBJECTS[key].name)}</span><span>${learnEscape(learnChapterName(db,key,q.chapterId))}</span><span>不設作答時限</span></div><h3>${learnEscape(q.title)}</h3><pre>${learnEscape(q.prompt || '請依題號打開原題，或參考下方圖片。')}</pre>${q.image?`<img class="learning-photo" src="${q.image}" alt="題目圖片">`:''}<p class="learning-help">先在紙本或平板上試做，準備好再展開解答。</p><details class="learning-reveal"><summary>查看解答與上次卡點</summary><pre>${learnEscape(q.answer || '還沒有加入解答，可先對照課本或講義。')}</pre>${q.answerImage?`<img class="learning-photo" src="${q.answerImage}" alt="解答圖片">`:''}${q.note?`<p class="learning-help">上次的卡點</p><pre>${learnEscape(q.note)}</pre>`:''}</details><form class="learning-form"><label>這次的發現（選填）<textarea class="inp" name="reviewNote" maxlength="2000" placeholder="哪一步已經會了？還卡在哪裡？"></textarea></label><p class="learning-help">選擇結果後才會記錄這次複習，章節掌握度由你自行更新。</p><div class="learning-form-error" role="alert"></div><div class="learning-rating">${Object.entries(learnCore.OUTCOMES).map(([value,label])=>`<button class="btn ${value==='independent'?'primary':''}" type="submit" name="outcome" value="${value}">${label}</button>`).join('')}</div></form><details style="margin-top:20px"><summary class="learning-help">過去的重做紀錄（${q.history.length}）</summary>${q.history.slice().reverse().map(h=>`<div class="learning-history">${h.date} · ${learnCore.OUTCOMES[h.outcome]}${h.note?`<p>${learnEscape(h.note)}</p>`:''}</div>`).join('') || '<p class="learning-help">這將是你的第一次重做。</p>'}</details>`);
  dialog.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    const outcome=event.submitter?.value; if(!outcome) return;
    try {
      let nextReview;
      learnRepo.update(current=>{
        const data=learnCore.subject(current,key), index=data.questions.findIndex(item=>item.id===id);
        if(index<0) throw new Error('這題已不存在');
        data.questions[index]=learnCore.review(data.questions[index],outcome,todayStr(),event.target.elements.reviewNote.value);
        nextReview=data.questions[index].nextReview;
        if(sessionItemId) {const session=current.sessions.find(s=>s.id===current.activeSession); const item=session?.items.find(i=>i.id===sessionItemId);if(item) item.done=true;}
      }); dialog.close(); learnRefresh(); toast(`已記錄：${learnCore.OUTCOMES[outcome]}，下次複習 ${nextReview}`);
    } catch(error) {learnDialogError(dialog,error);}
  };
}

function learnAllQuestions() {
  const dialog=learnDialog('全部科目的錯題',`<div class="learning-filters"><input class="inp" aria-label="跨科目搜尋錯題" placeholder="搜尋題號、題目或卡點…"><select class="sel" aria-label="總覽科目"><option value="">全部科目</option>${Object.values(SUBJECTS).map(s=>`<option value="${learnEscape(s.key)}">${learnEscape(s.name)}</option>`).join('')}</select><select class="sel" aria-label="總覽錯題狀態"><option value="active">待複習</option><option value="due">今天可重做</option><option value="resolved">已解決</option><option value="all">全部狀態</option></select></div><div id="learningAllQuestionList"></div>`);
  const search=dialog.querySelector('input'), selects=dialog.querySelectorAll('select');
  function draw() {
    const db=learnRepo.read(), query=search.value.trim().toLowerCase(), key=selects[0].value, status=selects[1].value;
    const questions=Object.keys(SUBJECTS).filter(k=>!key || key===k).flatMap(k=>(db.subjects[k]?.questions || []).map(q=>({key:k,q}))).filter(({q})=>(status==='all' || (status==='due'?learnCore.due(q,todayStr()):q.status===status)) && (!query || [q.title,q.prompt,q.note].some(value=>value.toLowerCase().includes(query)))).sort((a,b)=>(a.q.nextReview || '').localeCompare(b.q.nextReview || ''));
    dialog.querySelector('#learningAllQuestionList').innerHTML=questions.length?questions.map(({key,q})=>`<article class="learning-question"><h3>${learnEscape(q.title)}</h3><div class="learning-tags"><span>${learnEscape(SUBJECTS[key].name)}</span><span>${learnEscape(learnChapterName(db,key,q.chapterId))}</span><span>${q.status==='resolved'?'已解決':learnCore.due(q,todayStr())?'今天可重做':'下次 '+q.nextReview}</span></div><div class="learning-question-actions">${q.status!=='resolved'?learnButton('review-question','開始重做',{subject:key,question:q.id},true):''}${learnButton('subject-notebook','前往科目錯題本',{subject:key})}</div></article>`).join(''):'<div class="learning-empty">沒有符合條件的錯題。</div>';
  }
  search.oninput=draw;selects.forEach(select=>select.onchange=draw);draw();
}

function learningRecommendationInput(db,settings=learnMenuSettings,exclude=[]) {
  return {db,subjects:SUBJECTS,raw:RAW,progress:state,exams:examDates,day:todayStr(),...settings,exclude};
}
function learnActiveSession(db) { return db.sessions.find(s=>s.id===db.activeSession); }
function renderLearningMenu() {
  const host=document.getElementById('learningMenu'); if(!host) return;
  try {
    const db=learnRepo.read(), active=learnActiveSession(db);
    if(learnMenuSettings.subjectKey && !SUBJECTS[learnMenuSettings.subjectKey]) learnMenuSettings.subjectKey='';
    const dueCount=Object.keys(SUBJECTS).reduce((sum,key)=>sum+(db.subjects[key]?.questions.filter(q=>learnCore.due(q,todayStr())).length || 0),0);
    host.innerHTML=`<div class="learning-toolbar" style="margin-top:0"><h2>今天，留一點時間給學習。</h2><div><span class="card-note">${dueCount} 題可複習</span>${learnButton('all-questions','全部科目錯題')}</div></div><p class="learning-help">選擇今天的時間與狀態，從錯題、章節卡點和課程進度中挑幾件事。時間只作安排參考，每一題都可以慢慢做。</p><form class="learning-menu-config" id="learningMenuForm"><label>今天有多少時間<select class="sel" name="minutes">${[15,30,60].map(value=>`<option value="${value}" ${learnMenuSettings.minutes===value?'selected':''}>${value} 分鐘</option>`).join('')}</select></label><label>現在的精神<select class="sel" name="mood">${[['tired','有點累'],['normal','普通'],['energetic','很有精神']].map(([value,label])=>`<option value="${value}" ${learnMenuSettings.mood===value?'selected':''}>${label}</option>`).join('')}</select></label><label>這次想讀<select class="sel" name="subjectKey"><option value="">幫我挑科目</option>${Object.values(SUBJECTS).map(subject=>`<option value="${learnEscape(subject.key)}" ${learnMenuSettings.subjectKey===subject.key?'selected':''}>${learnEscape(subject.name)}</option>`).join('')}</select></label><button class="btn primary" type="submit">${active?'安排新菜單':'幫我安排'}</button></form><div id="learningSession"></div>${db.sessions.length>1?`<details><summary class="learning-help">最近的讀書菜單（最多 10 份）</summary>${db.sessions.filter(s=>s.id!==db.activeSession).slice().reverse().map(s=>`<div class="learning-toolbar"><span class="learning-help">${s.date} · ${s.minutes} 分鐘 · 完成 ${s.items.filter(i=>i.done).length}/${s.items.length}</span>${learnButton('restore-session','接著這份讀',{session:s.id})}</div>`).join('')}</details>`:''}`;
    const form=host.querySelector('form');
    form.onchange=()=>{learnMenuSettings={minutes:Number(form.elements.minutes.value),mood:form.elements.mood.value,subjectKey:form.elements.subjectKey.value};};
    form.onsubmit=event=>{
      event.preventDefault(); form.onchange();
      const result=learnCommit(current=>{
        const items=learnCore.recommend(learningRecommendationInput(current));
        if(!items.length) throw new Error('目前沒有適合的內容。可以先到科目頁新增章節、記一道錯題或更新掌握度。');
        const session={id:learnCore.uid(),date:todayStr(),...learnMenuSettings,items};
        current.sessions.push(session); current.sessions=current.sessions.slice(-10);current.activeSession=session.id;
      }); if(result.ok) toast('讀書菜單已準備好，照自己的步調開始');
    };
    renderLearningSession(db);
  } catch(error) {host.innerHTML=learnError(error);}
}

function renderLearningSession(db=learnRepo.read()) {
  const host=document.getElementById('learningSession'); if(!host) return;
  const session=learnActiveSession(db);
  if(!session) {host.innerHTML='<div class="learning-empty">不用先安排完整的一天，從眼前的一小步開始。</div>';return;}
  const valid=session.items.filter(item=>SUBJECTS[item.subjectKey]);
  const done=valid.filter(item=>item.done).length;
  host.innerHTML=`<div class="learning-session-status"><span>${session.date} 的讀書菜單 · 預留 ${session.minutes} 分鐘</span><b>${done}/${valid.length} 完成</b></div>${session.date!==todayStr()?'<p class="learning-help">這是先前保留的菜單，可以接著讀，或重新安排今天的內容。</p>':''}${valid.map(item=>{
    const question=item.kind==='question'?db.subjects[item.subjectKey]?.questions.find(q=>q.id===item.questionId):null;
    const missingQuestion=item.kind==='question' && !question;
    return `<div class="learning-menu-item ${item.done?'done':''}"><input type="checkbox" aria-label="完成菜單：${learnEscape(item.title)}" data-learning-item="${learnEscape(item.id)}" ${item.done?'checked':''}><div><h3>${learnEscape(item.title)}</h3><p>${learnEscape(SUBJECTS[item.subjectKey].name)} · ${learnEscape(item.reason)}</p>${missingQuestion?'<p class="learning-help">原題已不存在，可換一個內容。</p>':question?.status==='resolved'?'<p class="learning-help">這題已移到已解決，可勾選完成或換一個內容。</p>':learnButton('session-open',item.kind==='question'?'打開題目重做':item.kind==='video'?'前往影片清單':'查看章節掌握度',{item:item.id},true)} ${!item.done?learnButton('session-replace','換一個內容',{item:item.id}):''}</div></div>`;
  }).join('')}${!valid.length?'<p class="learning-empty">這份菜單的科目已移除，請重新安排。</p>':done===valid.length?'<p class="learning-help">這次安排都完成了。可以休息，也可以另開一份菜單。</p>':'<p class="learning-help">做完一小步再勾選；中途離開也會保留進度，下次接著讀。</p>'}`;
}

function learnOpenChapter(key,chapterId,tab='mastery') {
  openSubject(key); switchDetailTab(tab);
  if(tab==='mastery') {
    const form=[...document.querySelectorAll('[data-learning-form="mastery"]')].find(el=>el.dataset.chapter===chapterId);
    if(form) {form.closest('details').open=true;form.closest('details').scrollIntoView({behavior:'smooth',block:'start'});}
  }
}

document.addEventListener('submit',event=>{
  const form=event.target.closest('[data-learning-form="mastery"]'); if(!form) return;
  event.preventDefault();
  const result=learnCommit(db=>{
    learnCore.subject(db,form.dataset.subject).mastery[form.dataset.chapter]={level:Number(form.elements.level.value),note:form.elements.note.value,updatedAt:todayStr()};
  }); if(result.ok) toast('掌握度與卡點已儲存');
});
document.addEventListener('change',event=>{
  if(event.target.dataset.learningFilter && event.target.dataset.learningFilter!=='search') {
    const key=event.target.dataset.subject;learnFilters.get(key)[event.target.dataset.learningFilter]=event.target.value;renderLearningQuestionList(key);
  }
  if(event.target.dataset.learningItem) {
    const id=event.target.dataset.learningItem,done=event.target.checked;
    learnCommit(db=>{const item=learnActiveSession(db)?.items.find(i=>i.id===id);if(item) item.done=done;});
  }
});
document.addEventListener('input',event=>{
  if(event.target.dataset.learningFilter==='search') {const key=event.target.dataset.subject;learnFilters.get(key).search=event.target.value;renderLearningQuestionList(key);}
});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-learn]'); if(!button) return;
  const {learn:action,subject:key,chapter,question:id,item:itemId,session:sessionId}=button.dataset;
  try {
    if(action==='all-questions') learnAllQuestions();
    if(action==='subject-notebook') {document.getElementById('learningDialog')?.close();learnFilters.set(key,{chapter:'',status:'all',reason:'',search:''});openSubject(key);switchDetailTab('mistakes');}
    if(action==='add-chapter') learnAddChapter(key);
    if(action==='add-question') learnEditQuestion(key,'',chapter);
    if(action==='edit-question') learnEditQuestion(key,id);
    if(action==='review-question') learnReviewQuestion(key,id);
    if(action==='chapter-questions') {learnFilters.set(key,{chapter,status:'all',reason:'',search:''});renderLearningNotebook(key);switchDetailTab('mistakes');}
    if(action==='resolve-question' || action==='reopen-question') {
      const result=learnCommit(db=>{const q=learnCore.subject(db,key).questions.find(q=>q.id===id);if(!q) throw new Error('這題已不存在');q.status=action==='resolve-question'?'resolved':'active';if(q.status==='active') q.nextReview=todayStr();});
      if(result.ok) toast(action==='resolve-question'?'已移到已解決，仍可隨時移回':'已移回待複習');
    }
    if(action==='restore-session') learnCommit(db=>{db.activeSession=sessionId;});
    if(action==='session-open') {
      const db=learnRepo.read(),item=learnActiveSession(db)?.items.find(i=>i.id===itemId);if(!item || !SUBJECTS[item.subjectKey]) return;
      if(item.kind==='question') learnReviewQuestion(item.subjectKey,item.questionId,item.id);
      else if(item.kind==='chapter') learnOpenChapter(item.subjectKey,item.chapterId);
      else {
        openSubject(item.subjectKey);switchDetailTab('units');
        const row=[...document.querySelectorAll('.unit')].find(el=>el.dataset.id===item.videoId);
        row?.scrollIntoView({behavior:'smooth',block:'center'});
      }
    }
    if(action==='session-replace') learnCommit(db=>{
      const session=learnActiveSession(db);if(!session) return;
      const index=session.items.findIndex(i=>i.id===itemId);if(index<0) return;
      const alternatives=learnCore.recommend(learningRecommendationInput(db,session,session.items.map(i=>i.id)));
      if(!alternatives.length) throw new Error('目前沒有其他適合的內容。可以調整科目，或新增章節卡點與錯題。');
      session.items[index]=alternatives[0];
    });
  } catch(error) {toast(error.message);}
});

function createOfflineStudySubject() {
  const name=document.getElementById('newSubjName').value.trim();
  if(!name) return toast('請先輸入科目名稱');
  const key='custom_'+learnCore.uid();
  const entry={key,name,teacher:document.getElementById('newSubjTeacher').value.trim(),textbookNote:document.getElementById('newSubjNote').value.trim(),playlist:'',items:[]};
  const list=loadCustomSubjectsList(); list.push(entry);
  try {saveCustomSubjectsList(list);} catch(error) {return toast('科目尚未儲存：'+error.message);}
  registerCustomSubject(entry);
  ['newSubjName','newSubjTeacher','newSubjNote','newSubjUrl'].forEach(id=>document.getElementById(id).value='');
  populateTimerSubjectSelect();renderSubjectGrid();renderToday();toggleAddSubject();openSubject(key);switchDetailTab('mastery');toast('已建立本機科目，可以開始整理章節與錯題');
}

const learnOriginalRenderRoom=renderRoom;
renderRoom=function(){learnOriginalRenderRoom();renderLearningMenu();};
renderLearningMenu();
