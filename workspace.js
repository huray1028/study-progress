/* Additional views share the existing local tasks, courses and study logs. */
let plannerOffset = 0;
let plannerFilter = '';
let plannerHideDone = false;
const ROOM_NOTES_KEY = 'studyRoomNotes_v1';

function roomDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return localDateString(date);
}

function renderRoom() {
  const tasks = tasksFor(todayStr());
  const minutes = loadStudyLog().filter(l => l.date === todayStr()).reduce((sum,l) => sum + l.minutes, 0);
  const goals = loadStudyGoals();
  const subjects = Object.values(SUBJECTS);
  document.getElementById('roomMetrics').innerHTML = [
    ['今日專注', minutes, '分鐘', goals.dailyMin ? `每日目標 ${goals.dailyMin} 分鐘` : '每一分鐘，都算數'],
    ['今日任務', `${tasks.filter(t=>t.done).length} / ${tasks.length}`, '項', tasks.length && tasks.every(t=>t.done) ? '今天的安排都完成了' : '把大目標拆成小步驟'],
    ['近 7 天累積', weekTotal(0), '分鐘', '持續累積自己的節奏'],
    ['連續學習', computeStreak(), '天', '慢慢來，也是在前進']
  ].map(([title,value,unit,hint]) => `<div class="overview-metric"><small>${title}</small><strong>${value}<span>${unit}</span></strong><p>${hint}</p></div>`).join('');
  const symbols = ['∿','Ω','∑','φ'];
  document.getElementById('roomCourses').innerHTML = subjects.slice(0,4).map((subject,i) => {
    const stats = subjectStats(subject.key);
    const percent = stats.total ? Math.round(stats.watched/stats.total*100) : 0;
    return `<button class="course-tile" data-course="${escapeHtml(subject.key)}"><span class="course-symbol">${symbols[i]}</span><b>${escapeHtml(subject.name)}</b><small>${escapeHtml(subject.teacher || '我的學習課程')}</small><div class="bar"><span style="width:${percent}%"></span></div><div class="course-meta"><span>${stats.watched} / ${stats.total} 部影片</span><span>${percent}%</span></div></button>`;
  }).join('') || '<div class="empty">從科目頁建立你的第一個課程。</div>';
  document.querySelectorAll('[data-course]').forEach(button => button.onclick = () => openSubject(button.dataset.course));
  document.getElementById('roomCourseCount').textContent = `${subjects.length} 個科目，照自己的步調學習`;
  const pending = loadTasks().filter(t=>!t.done && t.date < todayStr()).length;
  document.getElementById('roomPlannerHint').textContent = pending ? `${pending} 項待重新安排 →` : '看看這週的安排 →';
}

function submitQuickTask(event) {
  event.preventDefault();
  const input = document.getElementById('roomQuickTask');
  if (!input.value.trim()) return;
  addTask(todayStr(), input.value.slice(0,300));
  input.value = '';
  refreshTaskViews();
  toast('已加入今日任務');
}

function plannerWeekDates() {
  const monday = new Date();
  monday.setHours(12,0,0,0);
  monday.setDate(monday.getDate() - (monday.getDay()+6)%7 + plannerOffset*7);
  return Array.from({length:7}, (_,i) => {
    const day = new Date(monday); day.setDate(day.getDate()+i); return localDateString(day);
  });
}

function renderPlanner() {
  const dates = plannerWeekDates();
  const tasks = loadTasks();
  const filtered = tasks.filter(t => (!plannerFilter || t.subjectKey === plannerFilter) && (!plannerHideDone || !t.done));
  document.getElementById('plannerRange').textContent = `${dates[0].replaceAll('-',' / ')} — ${dates[6].slice(5).replace('-',' / ')}`;
  document.getElementById('weekBoard').innerHTML = dates.map((date,i) => {
    const items = filtered.filter(t=>t.date===date);
    return `<div class="week-day ${date===todayStr()?'today':''}"><div class="week-day-head"><div><small>星期${'一二三四五六日'[i]}${date===todayStr()?' · 今天':''}</small><strong>${Number(date.slice(-2))}</strong></div><button class="text-button" data-plan-day="${date}" aria-label="新增 ${date} 任務">＋</button></div>${items.map(taskRowHtml).join('') || '<div class="week-empty">留一點空白，也很好。</div>'}</div>`;
  }).join('');
  document.querySelectorAll('[data-plan-day]').forEach(button => button.onclick = () => openDayModal(button.dataset.planDay));
  const weekTasks = tasks.filter(t=>dates.includes(t.date) && (!plannerFilter || t.subjectKey===plannerFilter));
  document.getElementById('plannerSummary').textContent = `這週共 ${weekTasks.length} 項任務，已完成 ${weekTasks.filter(t=>t.done).length} 項。安排適量，留點時間給自己。`;
  const overdue = tasks.filter(t=>!t.done && t.date<todayStr() && (!plannerFilter || t.subjectKey===plannerFilter));
  document.getElementById('plannerOverdue').innerHTML = `<div class="card-head"><div class="card-title">待重新安排 <span class="chip">${overdue.length}</span></div><span class="card-note">不必趕上昨天，從今天繼續</span></div>` + (overdue.map(t=>`<div class="overdue-item"><small>${escapeHtml(t.date)}</small><span>${escapeHtml(t.title)}</span><button class="btn" data-reschedule="${escapeHtml(t.id)}">移到今天</button></div>`).join('') || '<div class="empty">沒有逾期任務，安心照自己的步調前進。</div>');
  document.querySelectorAll('[data-reschedule]').forEach(button => button.onclick = () => {
    const list = loadTasks();
    const task = list.find(t=>t.id===button.dataset.reschedule);
    if (!task) return;
    const previousDate = task.date;
    task.date = todayStr(); saveTasks(list); refreshTaskViews();
    toast('已移到今天');
    // Keep one reversible action available after moving a task.
    const undo = document.createElement('button'); undo.className='btn'; undo.textContent='復原移動';
    undo.onclick=()=>{ const current=loadTasks(); const item=current.find(t=>t.id===task.id); if(item){item.date=previousDate;saveTasks(current);refreshTaskViews();} undo.remove(); };
    document.getElementById('plannerSummary').append(' ',undo);
  });
}

function shiftPlanner(amount) { plannerOffset += amount; renderPlanner(); }
function populatePlannerSubjects() {
  ['plannerSubject','plannerFilter'].forEach(id => {
    const select = document.getElementById(id); const previous = select.value;
    select.innerHTML = `<option value="">${id==='plannerFilter'?'全部科目':'不指定科目'}</option>` + Object.values(SUBJECTS).map(s=>`<option value="${escapeHtml(s.key)}">${escapeHtml(s.name)}</option>`).join('');
    if (SUBJECTS[previous]) select.value = previous;
  });
}

function submitPlannerTask(event) {
  event.preventDefault();
  const input=document.getElementById('plannerTaskTitle');
  const date=document.getElementById('plannerTaskDate').value;
  if(!input.value.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  addTask(date,input.value.slice(0,300),document.getElementById('plannerSubject').value);
  input.value=''; refreshTaskViews(); toast('已加入讀書計畫'); input.focus();
}

const originalRenderToday = renderToday;
renderToday = function() { originalRenderToday(); renderRoom(); };
const originalRefreshTasks = refreshTaskViews;
refreshTaskViews = function() { originalRefreshTasks(); renderRoom(); renderPlanner(); };
const originalSwitchView = switchView;
switchView = function(view) {
  originalSwitchView(view);
  const names={today:'今日總覽',planner:'每週計畫',subjects:'我的科目',stats:'學習統計',calendar:'行事曆',diary:'讀書日記',achievements:'成就收藏',settings:'偏好設定'};
  document.getElementById('workspaceCurrentView').textContent=names[view] || '學習工作台';
  document.querySelectorAll('.nav-item,.mnav-item').forEach(button=>{
    if(button.dataset.view===view) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current');
  });
  if(view==='planner') { populatePlannerSubjects(); renderPlanner(); }
};

const notes=document.getElementById('roomNotes');
notes.value=localStorage.getItem(ROOM_NOTES_KEY) || '';
notes.addEventListener('input',()=>{
  try { localStorage.setItem(ROOM_NOTES_KEY,notes.value); document.getElementById('roomNotesStatus').textContent='已儲存在這台裝置'; }
  catch { document.getElementById('roomNotesStatus').textContent='儲存空間不足，請先複製筆記備份'; }
});
document.getElementById('plannerTaskDate').value=todayStr();
populatePlannerSubjects(); renderPlanner(); renderRoom();
switchView('today');

// Refresh date-sensitive information when returning to a tab or crossing midnight.
let roomLastDate=todayStr();
function refreshRoomDate() {
  if(roomLastDate===todayStr()) return;
  roomLastDate=todayStr(); renderToday(); renderPlanner(); renderMonthCalendar();
  document.getElementById('plannerTaskDate').value=roomLastDate;
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) refreshRoomDate(); });
setInterval(refreshRoomDate,60000);
