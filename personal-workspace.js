import {localLearningRepository} from './local-data.js';
import {scrollContent,mainPosition,markDetails,captureDetails,applyDetails} from './ui-shell.js';
import {groupedItems,historyView,recentResults,dailySchedule,resourceContext,eventStatus,readableTime,topButton,learningStats,planSummary} from './personal-view.js';
import {stamp,today,resourceKey} from './personal-store.js';
import {createPlan,editPlan,ownPlan,addSelection,removePlanItem,movePlanItem,planProgress,findResource,allLearningResources,expandSelection,itemStatus,itemComplete,recordLearning,recentLearning,courseProgress,endActiveOperation,isWorksheet,worksheetState,preparationNames,modeNames,statusNames} from './plan-model.js';
import {healthDecision,effectiveHealth,launchLearning,beginRest,skipRest,resourceEntrance,activeFor} from './health-model.js';
import {proposeSchedule,applySchedule,manuallySchedule,scheduleCapacity} from './schedule-model.js';
import {duration,courseFor,bindingCourse,viewingSeconds} from './resource-readonly.js';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const btn=(label,fn)=>{const b=el('button',label);b.type='button';b.className=/移除/.test(label)?'danger':/取消|返回|編輯|稍後|關閉/.test(label)?'secondary':'';b.onclick=fn;return b;};
const field=(parent,label,input)=>{const l=el('label',label);if(input.type==='checkbox'){l.textContent='';l.className='check-label';l.append(input,document.createTextNode(label));}else l.append(input);parent.append(l);return input;};
const input=(type,value='')=>{const i=el('input');i.type=type;i.value=value;return i;};
const choice=(rows,value)=>{const s=el('select');for(const [id,title] of rows){const o=el('option',title);o.value=id;s.append(o);}s.value=value??rows[0]?.[0]??'';return s;};
const number=value=>value===''?null:Number(value);
const dateTime=value=>value?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(value)).replace(' ','T').slice(0,16):'';
const parseTime=value=>value?new Date(value+':00+08:00').toISOString():null;
const positionText=value=>value===null?'':Math.floor(value/60)+':'+String(value%60).padStart(2,'0');
function parsePosition(text){if(!text.trim())return null;const parts=text.trim().split(':').map(Number);if(!/^\d+:\d{2}(?::\d{2})?$/.test(text.trim())||parts.at(-1)>59||parts.length===3&&parts[1]>59)throw Error('觀看位置請用分:秒或時:分:秒');return parts.reduce((n,v)=>n*60+v,0);}
function modal(title){const d=el('dialog');d.className='learning-dialog';const body=el('div');body.append(el('h3',title));d.append(body);document.body.append(d);d.onclose=()=>d.remove();d.showModal();return {dialog:d,body,close:()=>d.close()};}
function planFields(parent,plan={},defaultMode='custom'){
 const name=field(parent,'計畫名稱',input('text',plan.name??''));name.required=true;name.maxLength=120;
 const mode=field(parent,'學習類型',choice(Object.entries(modeNames),plan.mode??defaultMode));
 const carry=field(parent,'沿用此成員過去完成成果',input('checkbox'));carry.checked=plan.carryForward??false;mode.onchange=()=>{};;
 const target=field(parent,'目標完成日期（選填）',input('date',plan.targetDate??'')),start=field(parent,'開始日期（選填）',input('date',plan.startDate??'')),end=field(parent,'結束日期（選填）',input('date',plan.endDate??''));
 return ()=>({name:name.value,mode:mode.value,carryForward:carry.checked,targetDate:target.value,startDate:start.value,endDate:end.value});
}
export function createLearningWorkspace({main,storage,getMember,getResources,onNavigate,setPageActions=(...nodes)=>main.append(...nodes)}){
 const uiKey=()=> 'little-library-ui-plan-'+getMember()?.id;let selectedPlanId='',preferredPlanId='',notice='';let loadedOwner='';const retain=()=>{try{storage.setItem(uiKey(),selectedPlanId);}catch{}};const restoreSelection=()=>{if(loadedOwner!==owner()){loadedOwner=owner();selectedPlanId=storage.getItem(uiKey())??'';preferredPlanId=selectedPlanId;}};const timers=new Set();
 const owner=()=>{const m=getMember();if(!m)throw Error('請先選擇家庭成員');return m.id;};
 const repository=localLearningRepository(storage);
 const read=()=>repository.readMember(owner());
 const mutate=(snapshot,recipe)=>{if(owner()!==snapshot.member.memberId)throw Error('成員已切換，請重新開啟表單');return repository.updateMember(snapshot.member.memberId,snapshot.revision,recipe);};
 const db=()=>{const data=getResources();if(!data)throw Error('此瀏覽器尚無正式資源');return data;};
 const section=(title,message,parent=main)=>{const s=el('section');s.className='card compact';s.append(el('h3',title));if(message)s.append(el('p',message));parent.append(s);return s;};
 const refresh=(mode='plans')=>{retain();const y=mainPosition(),open=captureDetails(main);onNavigate(mode);applyDetails(main,open);scrollContent(y);};
 function dispose(){for(const t of timers)clearInterval(t);timers.clear();}
 function renderHealth(parent){
  if(!parent)return;
  const details=el('details'),summary=el('summary'),label=el('span'),info=el('p');
  const hint=el('span');
  hint.className='health-details-hint';
  summary.append(label,hint);
  const updateHint=()=>{hint.textContent=details.open?'收合詳情':'查看詳情';};
  details.ontoggle=updateHint;
  updateHint();
  const action=btn('開始休息',()=>showRest());
  const reminder=el('span');
  reminder.className='health-reminder';
  reminder.setAttribute('role','status');
  details.append(summary,info,action);
  parent.className='shared-health';
  parent.replaceChildren(details,reminder);
  const tick=()=>{
   const snap=read(),rule=snap.rule,health=effectiveHealth(snap.member.health);
   const enabled=!!rule?.enabled;
   action.hidden=!enabled;
   if(!enabled){
    label.textContent=rule?'護眼提醒未啟用':'尚未設定護眼規則';
    info.textContent='可由館長設定此成員的護眼規則。';
    reminder.textContent='';
    return;
   }
   const remaining=Math.max(0,rule.thresholdSeconds-health.estimatedSeconds);
   const rest=health.rest?'休息尚餘 '+duration(Math.max(0,Math.ceil((Date.parse(health.rest.endAt)-Date.now())/1000))):snap.member.health.rest?'休息已完成':'目前未休息';
   label.textContent='護眼 '+duration(health.estimatedSeconds)+' / '+duration(rule.thresholdSeconds);
   info.textContent='估計連續影片負荷 '+duration(health.estimatedSeconds)+' · 距門檻 '+duration(remaining)+' · '+rest;
   const message=health.rest?rest:remaining===0?'已達護眼門檻，請休息':'';
   if(reminder.textContent!==message)reminder.textContent=message;
   action.textContent=health.rest?'查看休息狀態':'開始休息';
  };
  tick();
  timers.add(setInterval(tick,1000));
 }
 function editPlanDialog(planId=null){const snap=read(),old=planId?ownPlan(snap.member,planId):null,m=modal(old?'編輯自主學習計畫':'建立自主學習計畫'),form=el('form'),values=planFields(form,old??{}),error=el('p');m.body.append(form);const save=el('button','儲存計畫');save.type='submit';form.append(error,save,btn('取消',m.close));form.onsubmit=e=>{e.preventDefault();try{let id=planId;mutate(snap,member=>{if(id)editPlan(member,id,values());else id=createPlan(member,values()).id;});selectedPlanId=id;m.close();refresh();}catch(err){error.textContent=err.message;}};}
 function addFromBrowser(selection,contextMode='custom'){
  const snap=read(),data=db(),m=modal('加入我的自主學習計畫'),form=el('form');m.body.append(form);
  const plans=field(form,'加入哪一份計畫',choice([['new','建立新計畫'],...snap.member.plans.map(p=>[p.id,p.name])],snap.member.plans.some(p=>p.id===preferredPlanId)?preferredPlanId:'new'));
  const newFields=el('div'),values=planFields(newFields,{},contextMode==='thematic'?'thematic':contextMode==='systematic'||['course','chapter'].includes(selection.kind)?'systematic':'custom');form.append(newFields);
  const include=field(form,'同時加入範圍內實際存在的學習單與測驗（可調整）',input('checkbox'));const preview=el('p'),error=el('p');form.append(preview,error);
  const show=()=>{newFields.hidden=plans.value!=='new';for(const control of [...allInputs(newFields,'input'),...allInputs(newFields,'select')])control.disabled=plans.value!=='new';const mode=plans.value==='new'?values().mode:snap.member.plans.find(p=>p.id===plans.value).mode;include.checked=false;previewItems();};
  const previewItems=()=>{try{const candidates=expandSelection(data,selection,include.checked),existing=plans.value==='new'?new Set():new Set(snap.member.plans.find(p=>p.id===plans.value).items.map(resourceKey));const fresh=candidates.filter(i=>!existing.has(resourceKey(i))),all=expandSelection(data,selection,true),sum=items=>items.filter(i=>i.kind==='video').reduce((n,i)=>n+i.estimatedSeconds,0);preview.textContent=`${data.courses.find(c=>c.id===selection.id)?.title??data.chapters.find(c=>c.id===selection.id)?.title??findResource(data,{kind:selection.kind,resourceId:selection.id})?.title??''}｜選取影片 ${candidates.filter(i=>i.kind==='video').length} 部 · ${duration(sum(candidates))}；範圍內實際學習單 ${all.filter(i=>isWorksheet(data,i)).length} 份、測驗 ${all.filter(i=>findResource(data,i)?.type==='quiz').length} 份；已存在 ${candidates.length-fresh.length} 項，本次新增 ${fresh.length} 項 · ${duration(sum(fresh))}。`;  }catch(e){error.textContent=e.message;}};
  plans.onchange=show;include.onchange=previewItems;const modeSelect=allInputs(newFields,'select')[0];if(modeSelect){const previous=modeSelect.onchange;modeSelect.onchange=()=>{previous?.();show();};}show();
  const save=el('button','確認加入計畫');save.type='submit';form.append(save,btn('取消',m.close));form.onsubmit=e=>{e.preventDefault();try{let id=plans.value,added=0;mutate(snap,member=>{if(id==='new')id=createPlan(member,values()).id;added=addSelection(member,id,data,selection,include.checked);});selectedPlanId=id;preferredPlanId=id;notice=`已加入 ${added} 項，既有項目與紀錄保留。`;m.close();refresh();}catch(err){error.textContent=err.message;}};
 }
 function showRest(nextItem=null,planId=null){const initial=read(),m=modal('讓眼睛休息一下'),label=el('p'),error=el('p');m.body.append(label,error,el('p','可以離開或關閉資源館，休息時間會保存。結束前次操作不會將影片標為已看完。'));
  const start=btn('開始休息',()=>{try{const s=read();mutate(s,(member,rule)=>beginRest(member,rule));tick();}catch(e){error.textContent=e.message;}}),skip=btn('略過這次休息',()=>{try{const s=read();mutate(s,(member,rule)=>skipRest(member,rule));m.close();if(nextItem)tryStart(nextItem,planId);else refresh('home');}catch(e){error.textContent=e.message;}}),resume=btn(nextItem?'休息完成，繼續前往學習':'休息完成，返回首頁',()=>{const s=read(),h=effectiveHealth(s.member.health);if(s.rule?.enabled&&h.rest)return; m.close();if(nextItem)tryStart(nextItem,planId);else refresh('home');});
  m.body.append(start,skip,resume,btn('先關閉畫面',m.close));
  const tick=()=>{try{if(owner()!==initial.member.memberId){m.close();return;}const s=read(),h=effectiveHealth(s.member.health);const remaining=h.rest?Math.max(0,Math.ceil((Date.parse(h.rest.endAt)-Date.now())/1000)):0;label.textContent=h.rest?'休息尚餘 '+duration(remaining):s.member.health.rest?'休息時間已到，推估負荷將歸零。':'尚未開始休息。';start.disabled=!!h.rest||!s.rule?.enabled;skip.hidden=!s.rule?.enabled||!s.rule.allowSkip;resume.disabled=!!s.rule?.enabled&&(!!h.rest||!s.member.health.rest);}catch(e){error.textContent=e.message;}};tick();const timer=setInterval(tick,1000);timers.add(timer);const oldClose=m.dialog.onclose;m.dialog.onclose=()=>{clearInterval(timer);timers.delete(timer);oldClose();};
 }
 function tryStart(item,planId=null){try{
  const snap=read(),data=db(),r=findResource(data,item),entrance=resourceEntrance(data,item);if(!r||!entrance)throw Error('入口網址待補；可在學習紀錄事後補登。');
  const same=activeFor(snap.member,item),decision=item.kind==='video'&&!same?healthDecision(snap.member.health,snap.rule,viewingSeconds(r)):{type:'allow',long:false};
  if(decision.type!=='allow'){showRest(item,planId);return;}
  const begin=()=>{try{const current=read();const previous=current.member.events.find(e=>e.id===current.member.health.activeEventId);const closePrevious=!!previous&&!activeFor(current.member,item);if(closePrevious&&!confirm('前次操作尚未結束。確認結束前次操作並開始這筆？前次不會自動標為完成。'))return;
    if(!activeFor(current.member,item))mutate(current,(member,rule)=>launchLearning(member,rule,data,item,planId,{longAccepted:true,closePrevious}));
    const opened=window.open(entrance.url,'_blank','noopener,noreferrer');notice=opened===null?'已保存前往學習操作；若新分頁未開啟，請允許後再試，不會重複累加片長。':'已保存本次操作開始時間，未自動標記完成。';refresh('records');
   }catch(e){alert(e.message);}};
  if(decision.long){const m=modal('這部影片較長');m.body.append(el('p',`可以完整觀看，建議約再觀看 ${duration(decision.suggestedBreakAfterSeconds??snap.rule?.thresholdSeconds??0)} 後暫停、看看遠方。這是片長估算，資源館不會自動暫停外部影片。`),btn('我知道了，前往學習',()=>{m.close();begin();}),btn('我想先休息一下',()=>{m.close();showRest(item,planId);}),btn('稍後再看',m.close));}else begin();
 }catch(e){alert(e.message);}}
 function openRecord(item,planId=null,event=null){try{
  let returnMode='records';try{returnMode=JSON.parse(storage.getItem('little-library-learner-page')??'{}').mode??'records';}catch{}const snap=read(),data=db(),r=findResource(data,item);if(!r)throw Error('資源目前不在庫內，歷史紀錄仍保留。');const active=snap.member.events.find(e=>e.id===snap.member.health.activeEventId&&e.kind===item.kind&&e.resourceId===item.resourceId);event??=active??null;
  const m=modal(event?'登記／修正這次學習':'事後補登學習紀錄'),form=el('form');const context=el('p',resourceContext(data,item).label);context.className='record-context';const title=el('h4',r.title);title.className='record-title';form.append(title,context);m.body.append(form);
  const plans=[['','不指定計畫'],...snap.member.plans.map(p=>[p.id,p.name])];if(event?.planId&&!plans.some(([id])=>id===event.planId))plans.push([event.planId,'原計畫已移除（保留關聯）']);const plan=field(form,'所屬學習計畫',choice(plans,event?.planId??planId??''));
  const sheet=isWorksheet(data,item);const labels=sheet?preparationNames:item.kind==='video'?statusNames:{not_started:'尚未開始',in_progress:'進行中',completed:'已完成'};const status=field(form,'學習狀態',choice(Object.entries(labels),sheet?(event?.preparationStatus??'not_downloaded'):(event?.status??'not_started')));
  const date=field(form,'實際學習日期',input('date',event?.date??today())),start=field(form,'開始時間（操作時間，可修改／留白）',input('datetime-local',dateTime(event?.startAt))),end=field(form,'結束時間（操作時間，可修改／留白）',input('datetime-local',dateTime(event?.endAt??(active?.id===event?.id&&event?.startAt?stamp():null))));
  let position=null,score=null;if(item.kind==='video')position=field(form,'上次觀看位置（分:秒或時:分:秒，可留白）',input('text',positionText(event?.positionSeconds??null)));if(position){const label=position.parentElement;const toggle=()=>{if(label)label.hidden=status.value!=='in_progress';};status.onchange=toggle;toggle();}if(r.type==='quiz'){score=field(form,'測驗分數（選填，不預設滿分）',input('number',event?.score??''));score.min='0';score.step='any';}
  form.append(el('small','時間為操作或自行登記的時間，非實際影片播放時間。'));const error=el('p'),save=el('button','確認儲存學習紀錄');save.type='submit';const actions=el('div');actions.className='dialog-actions';actions.append(save,btn('取消',m.close));form.append(error,actions);
  form.onsubmit=e=>{e.preventDefault();try{mutate(snap,member=>recordLearning(member,data,{id:event?.id,kind:item.kind,resourceId:item.resourceId,planId:plan.value||null,status:sheet?(event?.status??'not_started'):status.value,...(sheet?{preparationStatus:status.value}:{}),date:date.value,startAt:parseTime(start.value),endAt:parseTime(end.value),positionSeconds:position?(status.value==='in_progress'?parsePosition(position.value):event?.positionSeconds??null):null,score:score?number(score.value):null}));m.close();notice='已依你的確認保存紀錄，過往其他次數保留。';refresh(returnMode);}catch(err){error.textContent=err.message;}};
 }catch(e){alert(e.message);}}
 function recordChooser(){const data=db(),m=modal('選擇要補登的實際資源');const course=field(m.body,'課程',choice(data.courses.map(c=>[c.id,c.title]))),resources=el('select');field(m.body,'影片／實際存在的學習單或測驗',resources);let choices=[];const fill=()=>{choices=allLearningResources(data).filter(x=>(x.kind==='video'?courseFor(data,x.resource):bindingCourse(data,x.resource.binding))?.id===course.value);resources.replaceChildren();for(const x of choices){const o=el('option',`${x.kind==='video'?'影片':x.resource.type==='quiz'?'測驗':'學習單'}｜${x.title}`);o.value=resourceKey(x);resources.append(o);}resources.value=choices[0]?resourceKey(choices[0]):'';};course.onchange=fill;fill();m.body.append(btn('開啟補登表單',()=>{const selected=choices.find(x=>resourceKey(x)===resources.value);if(!selected)return;m.close();openRecord(selected);}),btn('取消',m.close));}
 function schedulePanel(plan,snap,data){const box=el('details');box.className='plan-schedule';box.open=false;markDetails(box,'schedule-settings',2);box.append(el('summary','排程設定'));const summary=section('時間統計與彈性排程');const summaryText=el('p');summary.append(summaryText);main.append(box);const p=planProgress(snap.member,plan,data);box.append(el('p',`影片 ${p.videos} 部 · 總片長 ${duration(p.totalSeconds)} · 已完成 ${duration(p.completedSeconds)} · 剩餘 ${duration(p.remainingSeconds)}`),el('small','只估影片有效片長，不估筆記、學習單或測驗時間；每日時間是建議，不是觀看限制。'));
  const weekday=field(box,'平日預計分鐘（週一至週五，可填0）',input('number',plan.schedule.weekdayMinutes??'')),weekend=field(box,'週末預計分鐘（週六、日，可填0）',input('number',plan.schedule.weekendMinutes??''));weekday.min=weekend.min='0';weekday.step=weekend.step='any';
  const weekdays=el('div');weekdays.className='row';box.append(el('p','每週休息日'),weekdays);const restChecks=[];for(const [i,name] of ['週日','週一','週二','週三','週四','週五','週六'].entries()){const check=input('checkbox');check.checked=plan.schedule.restWeekdays.includes(i);field(weekdays,name,check);restChecks.push(check);}const dates=field(box,'另外休息的日期（YYYY-MM-DD，以逗號分隔）',input('text',plan.schedule.restDates.join(',')));const override=field(box,'重新排程時，也調整我手動安排的日期',input('checkbox'));box.append(el('small','未勾選時保留手動安排；勾選後可重新安排尚未完成的手動項目，仍須預覽確認。'));const result=el('div');box.append(result);
  const config=()=>({restWeekdays:restChecks.flatMap((c,i)=>c.checked?[i]:[]),restDates:dates.value.split(',').map(s=>s.trim()).filter(Boolean),weekdayMinutes:number(weekday.value),weekendMinutes:number(weekend.value)});
  box.append(btn('儲存排程偏好（不改安排）',()=>{try{mutate(snap,member=>{const p=ownPlan(member,plan.id);p.schedule={...p.schedule,...config()};p.updatedAt=stamp();});notice='排程偏好已保存，原手動日期與完成紀錄不變。';refresh();}catch(e){result.append(el('p',e.message));}}));
  const capacityText=el('p');const capacitySummary=()=>{try{const cap=scheduleCapacity(plan,config());capacityText.textContent=plan.targetDate||plan.endDate?`剩餘可安排 ${cap.dates.length} 天 · 每日平均影片建議 ${cap.dates.length?duration(Math.ceil(p.remainingSeconds/cap.dates.length)):'無可用日期'} · 可安排時間 ${duration(cap.availableSeconds)} · 時間缺口 ${duration(Math.max(0,p.remainingSeconds-cap.availableSeconds))}`:'未設日期，仍可使用清單。';}catch(e){capacityText.textContent=e.message;}};for(const i of [weekday,weekend,dates,...restChecks])i.oninput=capacitySummary;capacitySummary();summaryText.textContent='剩餘影片 '+duration(p.remainingSeconds)+' · '+capacityText.textContent;box.append(capacityText);
  const showProposal=(proposal,movedKey='',movedDate='')=>{const open=captureDetails(result),y=mainPosition();result.replaceChildren(el('h4','排程預覽（尚未寫入）'),el('p',`可安排 ${proposal.availableDays} 天 · 每日平均 ${duration(proposal.dailyAverageSeconds??0)} · 可用 ${duration(proposal.availableSeconds)} · 剩餘 ${duration(proposal.remainingSeconds)} · 時間缺口 ${duration(proposal.gapSeconds)}`));for(const warning of proposal.warnings)result.append(el('p',warning));dailySchedule(result,snap.member,plan,data,proposal.assignments,{config:proposal.config,onMove:(item,date)=>{if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return;const old=proposal.assignments.find(a=>a.itemKey===resourceKey(item));if(old?.manual&&!proposal.allowManualOverride&&old.date!==date){if(!confirm('這會調整你手動安排的日期，確認？'))return;proposal.allowManualOverride=true;}proposal.assignments=proposal.assignments.filter(a=>a.itemKey!==resourceKey(item));if(date)proposal.assignments.push({itemKey:resourceKey(item),date,manual:true});showProposal(proposal,resourceKey(item),date);}});result.append(btn('確認採用以上排程',()=>{try{if(proposal.manualChanged.length&&!confirm('將調整原手動安排，確認？'))return;mutate(snap,member=>applySchedule(member,plan.id,proposal));notice='已保存排程；已完成紀錄不變。';refresh();}catch(e){result.append(el('p',e.message));}}),btn('返回修改排程條件',()=>{result.replaceChildren();weekday.focus();}),btn('重新產生建議',generate),btn('取消本次預覽',()=>result.replaceChildren(el('p','已取消，原排程未變更。'))));applyDetails(result,open);scrollContent(y);revealMoved(result,movedKey,movedDate);};
  const generate=()=>{try{showProposal(proposeSchedule(snap.member,plan,data,config(),{allowManualOverride:override.checked}));}catch(e){result.replaceChildren(el('p',e.message));}};box.append(btn('產生剩餘項目排程建議',generate));
  const current=markDetails(el('details'),'confirmed-schedule',2);current.className+=' confirmed-schedule';current.append(el('summary','已確認的每日排程'));const days=el('div');current.append(days);const renderDays=(key='',date='')=>{const open=captureDetails(days),y=mainPosition(),fresh=read(),freshPlan=ownPlan(fresh.member,plan.id);days.replaceChildren();dailySchedule(days,fresh.member,freshPlan,data,freshPlan.schedule.assignments,{onMove:(item,newDate)=>{try{const s=read();const updated=mutate(s,m=>manuallySchedule(m,plan.id,resourceKey(item),newDate));Object.assign(snap,updated);Object.assign(plan,ownPlan(updated.member,plan.id));renderDays(resourceKey(item),newDate);}catch(e){alert(e.message);}}});applyDetails(days,open);scrollContent(y);revealMoved(days,key,date);};renderDays();summary.append(btn('查看每日排程',()=>{current.open=true;}));summary.append(current);

 }
 function renderPlans(){
  restoreSelection();
  const snap=read(),data=getResources();
  if(notice){const n=el('p',notice);n.setAttribute('role','status');main.append(n);notice='';}
  setPageActions(btn('建立學習計畫',()=>editPlanDialog()));
  const plan=snap.member.plans.find(p=>p.id===selectedPlanId);
  if(!plan){
   selectedPlanId='';
   retain();
   const grid=el('div');
   grid.className='entry-grid';
   main.append(grid);
   for(const p of snap.member.plans){
    grid.append(planSummary(p,planProgress(snap.member,p,data),{
     onDetails:()=>{selectedPlanId=p.id;retain();onNavigate('plans');scrollContent(0);}
    }));
   }
   if(!snap.member.plans.length)section('尚無自主學習計畫','先建立計畫，或從資源瀏覽時加入。');
   topButton(main);
   return;
  }
  preferredPlanId=plan.id;setPageActions(btn('返回計畫總覽',()=>{selectedPlanId='';retain();onNavigate('plans');window.scrollTo(0,0);}));const stat=planProgress(snap.member,plan,data),head=section(plan.name,`${modeNames[plan.mode]} · ${plan.carryForward?'沿用既有成果':'本次獨立進度'}`);head.append(el('p',`整體完成 ${stat.completed}/${stat.items}（${stat.percent}%） · 影片完成 ${stat.completedVideos}/${stat.videos} · 剩餘 ${duration(stat.remainingSeconds)}`));if(stat.worksheets)head.append(el('p',`學習單 ${stat.worksheets} 份 · 已下載 ${stat.downloadedWorksheets} · 已列印 ${stat.printedWorksheets}：不計完成率。`));head.append(btn('編輯名稱、類型及日期',()=>editPlanDialog(plan.id)),btn('移除此計畫',()=>{if(!confirm('只移除此計畫，個人歷史紀錄保留。確認？'))return;mutate(snap,m=>{m.plans=m.plans.filter(p=>p.id!==plan.id);});selectedPlanId='';refresh();}));
 const next=plan.items.find(i=>!isWorksheet(data,i)&&!itemComplete(snap.member,plan,i));if(next){const box=section('下一步學習項目',next.titleSnapshot);box.append(btn('前往學習',()=>tryStart(next,plan.id)));}schedulePanel(plan,snap,data);
 if(!plan.items.length)section('尚無學習項目','從資源庫挑選內容。');groupedItems(main,snap.member,plan,data,(parent,item,index)=>{const r=findResource(data,item),key=resourceKey(item),box=el('article');box.className='plan-item';box.dataset.itemKey=key;box.append(el('strong',`${index+1}. ${r?.title??item.titleSnapshot}`),el('p',isWorksheet(data,item)?preparationNames[worksheetState(snap.member,item,plan)]:item.kind==='video'?statusNames[itemStatus(snap.member,plan,item)]+' · '+duration(r?viewingSeconds(r):item.estimatedSeconds):itemComplete(snap.member,plan,item)?'已完成':'尚未完成'));if(r)box.append(btn('前往學習',()=>tryStart(item,plan.id)),btn('登記／補登這項學習',()=>openRecord(item,plan.id)));const detail=markDetails(el('details'),'item-tools:'+key,4);detail.append(el('summary','⚙ 順序、安排日期及移除'),btn('上移',()=>{mutate(snap,m=>movePlanItem(m,plan.id,key,-1));refresh();}),btn('下移',()=>{mutate(snap,m=>movePlanItem(m,plan.id,key,1));refresh();}),btn('移除此項目',()=>{mutate(snap,m=>removePlanItem(m,plan.id,key));notice='已移除項目，歷史紀錄保留。';refresh();}));const assigned=plan.schedule.assignments.find(a=>a.itemKey===key),date=field(detail,'安排日期（留白為不安排）',input('date',assigned?.date??'')),load=el('p');const seconds=i=>i.kind==='video'?(findResource(data,i)?viewingSeconds(findResource(data,i)):i.estimatedSeconds):0;const usage=d=>plan.schedule.assignments.filter(a=>a.date===d&&a.itemKey!==key).reduce((n,a)=>n+seconds(plan.items.find(i=>resourceKey(i)===a.itemKey)),0);const describe=()=>{load.textContent=`原日 ${assigned?.date??'未安排'}（不含本片）${duration(assigned?usage(assigned.date):0)}；目標日既有 ${duration(date.value?usage(date.value):0)}；移入後 ${duration((date.value?usage(date.value):0)+seconds(item))}`;};date.oninput=describe;describe();detail.append(load);const move=btn('確認移動日期',()=>{try{mutate(snap,m=>manuallySchedule(m,plan.id,key,date.value));notice='日期已保存。';refresh();}catch(e){alert(e.message);}});move.disabled=itemComplete(snap.member,plan,item);detail.append(move);box.append(detail);parent.append(box);});topButton(main);
 }
 function renderRecords(){
  const snap=read(),data=getResources();
  if(notice){main.append(el('p',notice));notice='';}
  const overview=el('div');
  overview.className='record-overview';
  overview.append(learningStats(snap.member,data));
  const active=snap.member.events.find(e=>e.id===snap.member.health.activeEventId);
  if(active){
   const box=el('details');
   box.className='card compact pending-learning';
   box.append(el('summary','本次操作尚未登記結束'),el('p',active.titleSnapshot+' · 開始 '+readableTime(active.startAt)));
   box.append(btn('返回後登記這次學習',()=>openRecord(active,active.planId,active)),btn('只結束操作，不標記完成',()=>{
    mutate(snap,member=>endActiveOperation(member));
    refresh('records');
   }));
   overview.append(box);
  }
  recentResults(overview,snap.member,data,{collapsed:true});
  const cumulative=section('課程累積成果','',overview);
  for(const course of courseProgress(snap.member,data)){
   const row=markDetails(el('details'),'accumulated:'+course.id,1);
   const summary=el('summary',course.title+' · 影片 '+course.completedVideos+'/'+course.videos);
   const progress=el('progress');
   progress.max=course.videos||1;
   progress.value=course.completedVideos;
   progress.setAttribute('aria-label',course.title+'影片完成進度');
   summary.append(progress);
   row.append(summary,el('p','測驗 '+course.completedQuizzes+'/'+course.quizzes+(course.worksheets?' · 學習單準備另記':'')));
   cumulative.append(row);
  }
  historyView(main,snap.member,data,{
   overview,
   onEdit:e=>openRecord(e,e.planId,e),
   onLearn:e=>tryStart(e,e.planId&&snap.member.plans.some(p=>p.id===e.planId)?e.planId:null),
   onAdd:()=>{try{recordChooser();}catch(e){alert(e.message);}}
  });
  topButton(main);
 }
 function renderHome(){const snap=read(),recent=recentLearning(snap.member);const box=section('最近學習／繼續學習',recent?recent.titleSnapshot+' · '+(recent.kind==='video'?statusNames[recent.status]:recent.status==='completed'?'已完成':'進行中'):'目前沒有學習紀錄。你可以先建立自己的計畫，或自由瀏覽課程。');if(recent)box.append(btn('繼續學習',()=>tryStart(recent,recent.planId&&snap.member.plans.some(p=>p.id===recent.planId)?recent.planId:null)),btn('查看這次紀錄',()=>openRecord(recent,recent.planId,recent)));}
 return {renderHealth,renderPlans,renderRecords,renderHome,addFromBrowser,beginFromBrowser:(item)=>tryStart(item,preferredPlanId&&read().member.plans.some(p=>p.id===preferredPlanId&&p.items.some(i=>resourceKey(i)===resourceKey(item)))?preferredPlanId:null),dispose};
}
function allInputs(root,tag){return [...root.children].flatMap(n=>[...(n.tagName?.toLowerCase()===tag?[n]:[]),...allInputs(n,tag)]);}

function revealMoved(root,key,date){if(!key)return;for(const d of root.querySelectorAll?.('[data-date]')??[])if(d.dataset.date===date)d.open=true;const item=[...(root.querySelectorAll?.('[data-item-key]')??[])].find(n=>n.dataset.itemKey===key);if(item){item.classList.add('just-moved');item.scrollIntoView?.({block:'nearest'});}}
