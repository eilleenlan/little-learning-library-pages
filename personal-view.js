import {learnerStorage} from './site-storage.js';
import {scrollContent,markDetails} from './ui-shell.js';
import {findResource,itemComplete,itemStatus,isWorksheet,worksheetState,preparationNames,statusNames,modeNames} from './plan-model.js';
import {resourceKey} from './personal-store.js';
import {courseFor,bindingCourse,viewingSeconds,duration} from './resource-readonly.js';
export const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
export const button=(label,fn)=>{const n=el('button',label);n.type='button';n.className=/取消|返回|修正|調整/.test(label)?'secondary':'';n.onclick=fn;return n;};
export const readableTime=value=>value?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)):'未填';
export function resourceContext(db,item){const r=findResource(db,item),c=item.kind==='video'?courseFor(db,r??{}):r?bindingCourse(db,r.binding):null;const ch=item.kind==='video'?db?.chapters.find(ch=>ch.id===r?.chapterId):r?.binding.level==='chapter'?db.chapters.find(ch=>ch.id===r.binding.targetId):r?.binding.level==='video'?db.chapters.find(ch=>ch.id===db.videos.find(v=>v.id===r.binding.targetId)?.chapterId):null;return {course:c,chapter:ch,label:[c?.title,ch?.title].filter(Boolean).join(' ／ ')};}
export function eventStatus(e){return e.resourceType==='worksheet'?preparationNames[e.preparationStatus??'not_downloaded']+(e.preparationStatus===undefined?'（舊紀錄未確認準備狀態）':''):e.kind==='video'?statusNames[e.status]:{not_started:'尚未開始',in_progress:'進行中',completed:'已完成'}[e.status];}
export function groupedItems(parent,member,plan,db,renderItem){const courses=new Map();for(const item of plan.items){const ctx=resourceContext(db,item),cid=ctx.course?.id??'unavailable';if(!courses.has(cid))courses.set(cid,{id:cid,title:ctx.course?.title??'資源待核對',chapters:new Map()});const group=courses.get(cid),chid=ctx.chapter?.id??'course';if(!group.chapters.has(chid))group.chapters.set(chid,{id:chid,title:ctx.chapter?.title??'課程層級資源',items:[]});group.chapters.get(chid).items.push(item);}for(const group of courses.values()){const course=markDetails(el('details'),'course:'+group.id,1);course.className+=' card compact';course.append(el('summary',group.title));for(const chapter of group.chapters.values()){const unit=markDetails(el('details'),'unit:'+group.id+':'+chapter.id,2);unit.className+=' plan-unit';const counted=chapter.items.filter(i=>!isWorksheet(db,i)),done=counted.filter(i=>itemComplete(member,plan,i)).length,sheets=chapter.items.filter(i=>isWorksheet(db,i)),started=done||counted.some(i=>itemStatus(member,plan,i)==='in_progress');const state=!counted.length?'':done===counted.length?'✓ 已完成':started?'◐ 進行中':'○ 尚未開始';unit.dataset.state=done===counted.length&&counted.length?'completed':started?'in_progress':'not_started';unit.append(el('summary',chapter.title+(counted.length?'｜'+state+' '+done+'/'+counted.length:'')+(sheets.length?' · 學習單 '+sheets.map(i=>preparationNames[worksheetState(member,i,plan)]).join('、'):'')));for(const i of chapter.items)renderItem(unit,i,plan.items.indexOf(i));course.append(unit);}parent.append(course);}}
export function historyView(parent,member,db,{overview,onEdit,onLearn,onAdd}={}){
 const header=el('div'),filter=el('details'),controls=el('div');
 header.className='record-page-actions';
 filter.append(el('summary','搜尋／日期篩選'));
 header.append(filter);
 if(onAdd)header.append(button('補登學習紀錄',onAdd));
 controls.className='filter-row';
 const search=el('input'),start=el('input'),end=el('input');
 search.type='search';
 start.type=end.type='date';
 for(const [label,input] of [['搜尋課程、章節或名稱',search],['開始日期',start],['結束日期',end]]){
  const field=el('label',label);
  field.append(input);
  controls.append(field);
 }
 const filtered=el('section'),results=el('div'),pager=el('div');
 filtered.className='card compact record-search-results';
 filtered.setAttribute('aria-label','搜尋結果');
 const full=overview?el('details'):markDetails(el('details'),'history');
 full.className='card compact';
 full.append(el('summary',overview?'完整學習紀錄':'完整學習紀錄｜共 '+member.events.length+' 筆'));
 const stateKey='little-library-ui-history-'+(globalThis.location?.pathname??'')+'-'+member.memberId;
 let saved={};
 try{saved=JSON.parse(learnerStorage()?.getItem(stateKey)??'{}')??{};}catch{}
 search.value=saved.search??'';
 start.value=saved.start??'';
 end.value=saved.end??'';
 full.open=saved.open??false;
 const all=[...member.events].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 const hasFilter=()=>!!(search.value.trim()||start.value||end.value);
 filter.open=hasFilter();
 let page=saved.page??0;
 const saveState=()=>{try{learnerStorage()?.setItem(stateKey,JSON.stringify({search:search.value,start:start.value,end:end.value,page,open:full.open}));}catch{}};
 full.ontoggle=saveState;
 const render=()=>{
  const query=search.value.trim(),active=hasFilter();
  const rows=active?all.filter(e=>(!start.value||e.date>=start.value)&&(!end.value||e.date<=end.value)&&(resourceContext(db,e).label+' '+e.titleSnapshot).includes(query)):all;
  const pages=Math.max(1,Math.ceil(rows.length/20));
  page=Math.max(0,Math.min(page,pages-1));
  if(overview){
   overview.hidden=full.hidden=active;
   filtered.hidden=!active;
  }
  (overview&&active?filtered:full).append(results,pager);
  results.replaceChildren();
  if(!rows.length)results.append(el('p',active?'沒有符合條件的學習紀錄。':'尚無學習紀錄。'));
  for(const e of rows.slice(page*20,page*20+20)){
   const row=markDetails(el('details'),'event:'+e.id,3);
   row.className+=' record-row';
   row.append(el('summary',e.date+'｜'+e.titleSnapshot+'｜'+eventStatus(e)+(e.score!==null?' · 分數 '+e.score:'')),el('p',resourceContext(db,e).label),el('p','操作起訖：'+readableTime(e.startAt)+' → '+readableTime(e.endAt)));
   if(e.positionSeconds!==null)row.append(el('p','上次觀看位置 '+duration(e.positionSeconds)));
   if(onEdit)row.append(button('修正這筆紀錄',()=>onEdit(e)));
   if(onLearn)row.append(button('再次前往學習',()=>onLearn(e)));
   results.append(row);
  }
  const previous=button('上一頁',()=>{page--;render();}),next=button('下一頁',()=>{page++;render();});
  previous.disabled=page===0;
  next.disabled=page+1>=pages;
  pager.replaceChildren(el('span',rows.length+' 筆 · 第 '+(page+1)+'/'+pages+' 頁（每頁20筆）'),previous,next);
  saveState();
 };
 for(const input of [search,start,end])input.oninput=()=>{page=0;render();};
 controls.append(button('清除篩選',()=>{search.value=start.value=end.value='';page=0;render();}));
 if(overview){
  filter.append(controls);
  parent.append(header,filtered,overview,full);
 }else{
  full.append(controls);
  parent.append(full);
 }
 render();
}
export function recentResults(parent,member,db,{collapsed=false}={}){
 const box=el(collapsed?'details':'section');
 box.className='card compact recent-results';
 const rows=[...member.events].filter(e=>e.status==='completed'&&e.resourceType!=='worksheet'||e.resourceType==='worksheet'&&['downloaded','printed'].includes(e.preparationStatus)).sort((a,b)=>b.date.localeCompare(a.date)||b.updatedAt.localeCompare(a.updatedAt)).slice(0,5);
 const description=rows.length?'最近 '+rows.length+' 筆・最後學習日期 '+rows[0].date.replaceAll('-','/'):'尚無已完成成果';
 box.append(collapsed?el('summary','近期學習成果｜'+description):el('h3','近期學習成果'));
 let date='';
 for(const e of rows){
  if(e.date!==date){date=e.date;box.append(el('h4',date));}
  const row=el('article');
  row.className='outcome-row';
  row.append(el('strong',(e.kind==='video'?'▶ 影片':e.resourceType==='quiz'?'✓ 測驗':'▤ 學習單')+'｜'+e.titleSnapshot),el('small',resourceContext(db,e).label),el('span',eventStatus(e)+(e.score!==null?' · 分數 '+e.score:'')));
  box.append(row);
 }
 if(!rows.length&&!collapsed)box.append(el('p','尚無已完成成果'));
 parent.append(box);
 return box;
}
export function learningSummary(member,db){const done=member.events.filter(e=>e.status==='completed'),videoIds=new Set(done.filter(e=>e.kind==='video').map(e=>e.resourceId)),quizIds=new Set(done.filter(e=>e.resourceType==='quiz').map(resourceKey));let seconds=0;for(const id of videoIds){const r=db?.videos.find(v=>v.id===id);if(r)seconds+=viewingSeconds(r);}return {videos:videoIds.size,quizzes:quizIds.size,seconds};}
export function dailySchedule(parent,member,plan,db,assignments=plan.schedule.assignments,{onMove,config=plan.schedule}={}){const groups=new Map(),length=i=>{const r=findResource(db,i);return i.kind==='video'?(r?viewingSeconds(r):i.estimatedSeconds):0;};for(const a of assignments){const item=plan.items.find(i=>resourceKey(i)===a.itemKey);if(!item)continue;if(!groups.has(a.date))groups.set(a.date,[]);groups.get(a.date).push({a,item});}const itemRow=(host,item,a)=>{const complete=itemComplete(member,plan,item),sheet=isWorksheet(db,item),row=el('article');row.className='schedule-item '+(complete&&!sheet?'is-complete':'is-pending');row.dataset.itemKey=resourceKey(item);row.append(el('strong',(sheet?'▤ '+preparationNames[worksheetState(member,item,plan)]:complete?'✓ 已完成':'○ 待完成')+'｜'+item.titleSnapshot),el('small',(item.kind==='video'?duration(length(item)):sheet?'學習準備':'測驗')+(a?.manual?' · 手動安排':'')));if(onMove&&!complete){const controls=el('div');controls.className='date-adjust';const input=el('input');input.type='date';input.value=a?.date??'';input.setAttribute('aria-label',item.titleSnapshot+'的安排日期');controls.append(input,button(a?'調整日期':'安排日期',()=>onMove(item,input.value)));row.append(controls);}host.append(row);};for(const [date,rows] of [...groups].sort(([a],[b])=>a.localeCompare(b))){const d=markDetails(el('details'),'day:'+date,2);d.dataset.date=date;d.className+=' schedule-day';const videos=rows.filter(x=>x.item.kind==='video'),seconds=videos.reduce((n,x)=>n+length(x.item),0),dow=new Date(date+'T12:00:00Z').getUTCDay(),limit=(dow===0||dow===6?config.weekendMinutes:config.weekdayMinutes),counted=rows.filter(x=>!isWorksheet(db,x.item));d.append(el('summary',date+'（'+['日','一','二','三','四','五','六'][dow]+'）｜'+videos.length+' 部 · '+duration(seconds)+(counted.length?' · 完成 '+counted.filter(x=>itemComplete(member,plan,x.item)).length+'/'+counted.length:'')+(limit!==null&&seconds>limit*60?' · 超過建議時間':'')+(rows.some(x=>x.a.manual)?' · 含手動安排':'')));for(const {a,item} of rows)itemRow(d,item,a);parent.append(d);}const unassigned=plan.items.filter(i=>i.kind==='video'&&!itemComplete(member,plan,i)&&!assignments.some(a=>a.itemKey===resourceKey(i)));const pending=markDetails(el('details'),'day:unassigned',2);pending.className+=' schedule-day';pending.append(el('summary','尚未排入 '+unassigned.length+' 部 · '+duration(unassigned.reduce((n,i)=>n+length(i),0))),el('p','可修改日期與可用時間後再預覽。'));for(const i of unassigned)itemRow(pending,i,null);parent.append(pending);}
export function topButton(parent){const b=button('↑ 回到頂部',()=>scrollContent(0,'smooth'));b.className='back-top';parent.append(b);}

export function learningStats(member,db){
 const stats=learningSummary(member,db),section=el('section'),grid=el('div');
 grid.className='stats-grid';
 for(const [label,value] of [['累積看完影片',stats.videos+' 部'],['完成測驗',stats.quizzes+' 份'],['累積完成影片片長',duration(stats.seconds)]]){
  const card=el('div');
  card.className='stat-card';
  card.append(el('small',label),el('strong',value));
  grid.append(card);
 }
 section.append(grid,el('small','片長依教材有效範圍統計，非實際觀看時間。'));
 return section;
}

export function planSummary(plan,stat,{detailed=false,onDetails}={}){
 const card=el('section');
 card.className='card compact plan-overview-card';
 if(!detailed){
  const heading=el('h3',plan.name);
  heading.className='plan-card-heading';
  heading.append(el('span',stat.items&&stat.completed===stat.items?'計畫已完成':'持續學習中'));
  card.append(heading);
 }
 card.append(el('p',modeNames[plan.mode]));
 const metrics=el('div');
 metrics.className='plan-card-metrics';
 const metric=(label,value)=>{
  const cell=el('div');
  cell.append(el('small',label),el('strong',value));
  metrics.append(cell);
  return cell;
 };
 const overall=metric('整體完成進度',stat.percent+'%');
 const bar=el('progress');
 bar.max=100;
 bar.value=stat.percent;
 bar.setAttribute('aria-label','整體完成進度');
 overall.append(bar,el('small','已完成 '+stat.completed+' / '+stat.items+' 項'));
 metric('影片進度',stat.completedVideos+' / '+stat.videos+' 部');
 if(detailed)metric('已完成片長',duration(stat.completedSeconds));
 const minutes=Math.floor(stat.remainingSeconds/60);
 let remaining=minutes+' 分';
 if(minutes>=60)remaining=Math.floor(minutes/60)+' 小時 '+minutes%60+' 分';
 if(stat.remainingSeconds>0&&minutes===0)remaining='不到 1 分';
 metric('剩餘片長',detailed?duration(stat.remainingSeconds):remaining);
 const date=value=>value.replaceAll('-','/');
 if(plan.targetDate)metric('目標日期',date(plan.targetDate));
 card.append(metrics);
 let period='';
 if(plan.startDate&&plan.endDate)period=date(plan.startDate)+' ～ '+date(plan.endDate);
 else if(plan.startDate)period=date(plan.startDate)+' 起';
 else if(plan.endDate)period='至 '+date(plan.endDate);
 if(period)card.append(el('p','學習期間：'+period));
 if(onDetails)card.append(button('查看計畫明細',onDetails));
 return card;
}
