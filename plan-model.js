import {ordered,courseFor,bindingCourse,boundResources,chapterSequence,viewingSeconds} from './resource-readonly.js';
import {newId,stamp,today,resourceKey} from './personal-store.js';
export const modeNames={systematic:'系統性預習',thematic:'主題式複習',custom:'自訂'};
export const statusNames={not_started:'尚未觀看',in_progress:'觀看中',completed:'已看完'};
export function findResource(db,item){return ({video:db?.videos,task:db?.tasks,auxiliary:db?.auxiliaryResources}[item.kind]??[]).find(r=>r.id===item.resourceId)??null;}
export function isLearningResource(kind,r){return !!r&&(kind==='video'||['task','auxiliary'].includes(kind)&&['worksheet','quiz'].includes(r.type));}
export function allLearningResources(db){return [...(db?.videos??[]).map(r=>({kind:'video',resourceId:r.id,title:r.title,resource:r})),...(db?.tasks??[]).filter(r=>['worksheet','quiz'].includes(r.type)).map(r=>({kind:'task',resourceId:r.id,title:r.title,resource:r})),...(db?.auxiliaryResources??[]).filter(r=>['worksheet','quiz'].includes(r.type)).map(r=>({kind:'auxiliary',resourceId:r.id,title:r.title,resource:r}))];}
export function expandSelection(db,selection,includeTasks=false){
 const out=[],seen=new Set();const add=(kind,r)=>{if(!isLearningResource(kind,r))return;const key=kind+':'+r.id;if(seen.has(key))return;seen.add(key);out.push({kind,resourceId:r.id,titleSnapshot:r.title,estimatedSeconds:kind==='video'?viewingSeconds(r):0});};
 const bound=(level,id)=>{if(includeTasks)for(const r of boundResources(db,level,id))add(r.collection==='tasks'?'task':'auxiliary',r);};
 const video=v=>{add('video',v);if(v)bound('video',v.id);};
 const chapter=ch=>{if(!ch)return;for(const r of chapterSequence(db,ch.id)){if(r.collection==='videos')video(r);else if(includeTasks)add(r.collection==='tasks'?'task':'auxiliary',r);}};
 if(selection.kind==='course'){const c=db.courses.find(r=>r.id===selection.id);if(!c)throw Error('課程不存在');bound('course',c.id);for(const ch of ordered(db.chapters.filter(ch=>ch.courseId===c.id)))chapter(ch);}
 else if(selection.kind==='chapter'){const ch=db.chapters.find(r=>r.id===selection.id);if(!ch)throw Error('章節不存在');chapter(ch);}
 else if(selection.kind==='video'){const v=db.videos.find(r=>r.id===selection.id);if(!v)throw Error('影片不存在');video(v);}
 else {const item={kind:selection.kind,resourceId:selection.id},r=findResource(db,item);if(!isLearningResource(item.kind,r))throw Error('只能加入實際存在的影片、學習單或測驗');add(item.kind,r);}
 return out;
}
export function createPlan(member,fields,now=Date.now()){
 const mode=fields.mode??'custom',plan={id:newId('plan'),memberId:member.memberId,name:fields.name?.trim()??'',mode,carryForward:fields.carryForward??false,targetDate:fields.targetDate||null,startDate:fields.startDate||null,endDate:fields.endDate||null,items:[],schedule:{restWeekdays:[],restDates:[],weekdayMinutes:null,weekendMinutes:null,assignments:[]},createdAt:stamp(now),updatedAt:stamp(now)};member.plans.push(plan);return plan;
}
export function ownPlan(member,id){const p=member.plans.find(p=>p.id===id&&p.memberId===member.memberId);if(!p)throw Error('這位成員沒有這份計畫');return p;}
export function editPlan(member,id,fields,now=Date.now()){const p=ownPlan(member,id);for(const k of ['name','mode','carryForward','targetDate','startDate','endDate'])if(Object.hasOwn(fields,k))p[k]=['targetDate','startDate','endDate'].includes(k)?fields[k]||null:k==='name'?fields[k].trim():fields[k];p.updatedAt=stamp(now);return p;}
export function addSelection(member,planId,db,selection,includeTasks,now=Date.now()){const p=ownPlan(member,planId),known=new Set(p.items.map(resourceKey)),items=expandSelection(db,selection,includeTasks??false);let added=0;for(const item of items)if(!known.has(resourceKey(item))){p.items.push(item);known.add(resourceKey(item));added++;}p.updatedAt=stamp(now);return added;}
export function removePlanItem(member,planId,key,now=Date.now()){const p=ownPlan(member,planId);p.items=p.items.filter(i=>resourceKey(i)!==key);p.schedule.assignments=p.schedule.assignments.filter(a=>a.itemKey!==key);p.updatedAt=stamp(now);}
export function movePlanItem(member,planId,key,direction,now=Date.now()){const p=ownPlan(member,planId),i=p.items.findIndex(x=>resourceKey(x)===key),j=i+direction;if(i<0||j<0||j>=p.items.length)return;[p.items[i],p.items[j]]=[p.items[j],p.items[i]];p.updatedAt=stamp(now);}
export function latestEvent(member,item,plan=null){return member.events.filter(e=>e.kind===item.kind&&e.resourceId===item.resourceId&&(!plan||plan.carryForward||e.planId===plan.id)).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)||Date.parse(b.createdAt)-Date.parse(a.createdAt))[0]??null;}
export function itemComplete(member,plan,item){return member.events.some(e=>e.kind===item.kind&&e.resourceId===item.resourceId&&e.status==='completed'&&(plan.carryForward||e.planId===plan.id));}
export function itemStatus(member,plan,item){return itemComplete(member,plan,item)?'completed':latestEvent(member,item,plan)?.status??'not_started';}
export function planProgress(member,plan,db){const counted=plan.items.filter(i=>!isWorksheet(db,i)),videos=plan.items.filter(i=>i.kind==='video'),seconds=i=>{const r=findResource(db,i);return r?viewingSeconds(r):i.estimatedSeconds;},done=counted.filter(i=>itemComplete(member,plan,i)),doneVideos=videos.filter(i=>itemComplete(member,plan,i));return {items:counted.length,completed:done.length,percent:counted.length?Math.round(done.length/counted.length*100):0,videos:videos.length,completedVideos:doneVideos.length,videoPercent:videos.length?Math.round(doneVideos.length/videos.length*100):0,totalSeconds:videos.reduce((n,i)=>n+seconds(i),0),completedSeconds:doneVideos.reduce((n,i)=>n+seconds(i),0),remainingSeconds:videos.filter(i=>!itemComplete(member,plan,i)).reduce((n,i)=>n+seconds(i),0),worksheets:plan.items.filter(i=>findResource(db,i)?.type==='worksheet').length,downloadedWorksheets:plan.items.filter(i=>isWorksheet(db,i)&&worksheetState(member,i,plan)==='downloaded').length,printedWorksheets:plan.items.filter(i=>isWorksheet(db,i)&&worksheetState(member,i,plan)==='printed').length,quizzes:plan.items.filter(i=>findResource(db,i)?.type==='quiz').length,unavailable:plan.items.filter(i=>!findResource(db,i)).length};}
export function recordLearning(member,db,input,now=Date.now()){
 const item={kind:input.kind,resourceId:input.resourceId},r=findResource(db,item);if(!isLearningResource(item.kind,r))throw Error('這筆資源不存在或不是可記錄的學習項目');
 const old=input.id?member.events.find(e=>e.id===input.id&&e.memberId===member.memberId):null;if(input.id&&!old)throw Error('學習紀錄不存在');if(old&&(old.kind!==item.kind||old.resourceId!==item.resourceId))throw Error('編輯紀錄不可換成另一筆資源');
 if(input.planId&&!member.plans.some(p=>p.id===input.planId)&&input.planId!==old?.planId)throw Error('計畫不屬於此成員');
 if(input.positionSeconds!==null&&input.positionSeconds!==undefined&&(item.kind!=='video'||input.positionSeconds>r.durationSeconds))throw Error('觀看位置必須在影片完整片長內');
 if(input.score!==null&&input.score!==undefined&&r.type!=='quiz')throw Error('只有測驗可登記分數');
 const event={...(old??{}),id:old?.id??newId('event'),memberId:member.memberId,kind:item.kind,resourceId:item.resourceId,resourceType:item.kind==='video'?r.videoType:r.type,titleSnapshot:r.title,planId:input.planId||null,status:input.status??'not_started',date:input.date??today(now),startAt:input.startAt??null,endAt:input.endAt??null,positionSeconds:input.positionSeconds??null,score:input.score??null,createdAt:old?.createdAt??stamp(now),updatedAt:stamp(now)};
 if(r.type==='worksheet'){event.preparationStatus=input.preparationStatus??old?.preparationStatus??latestEvent(member,item)?.preparationStatus??'not_downloaded';}
 if(old)member.events[member.events.findIndex(e=>e.id===old.id)]=event;else member.events.push(event);
 if(member.health.activeEventId===event.id&&(event.endAt!==null||event.status==='completed'))member.health.activeEventId=null;
 return event;
}
export function endActiveOperation(member,now=Date.now()){const event=member.events.find(e=>e.id===member.health.activeEventId);if(event&&!event.endAt){event.endAt=stamp(now);event.updatedAt=stamp(now);}member.health.activeEventId=null;return event;}
export function recentLearning(member){return [...member.events].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]??null;}
export function courseProgress(member,db){if(!db)return [];const all=allLearningResources(db),done=new Set(member.events.filter(e=>e.status==='completed').map(resourceKey));return db.courses.map(c=>{const resources=all.filter(i=>(i.kind==='video'?courseFor(db,i.resource):bindingCourse(db,i.resource.binding))?.id===c.id),seen=member.events.some(e=>resources.some(i=>resourceKey(i)===resourceKey(e))),videos=resources.filter(i=>i.kind==='video'),sheets=resources.filter(i=>i.resource.type==='worksheet'),quizzes=resources.filter(i=>i.resource.type==='quiz');return {id:c.id,title:c.title,seen,videos:videos.length,completedVideos:videos.filter(i=>done.has(resourceKey(i))).length,worksheets:sheets.length,completedWorksheets:sheets.filter(i=>done.has(resourceKey(i))).length,quizzes:quizzes.length,completedQuizzes:quizzes.filter(i=>done.has(resourceKey(i))).length};}).filter(c=>c.seen);}

export const isWorksheet=(db,item)=>findResource(db,item)?.type==='worksheet'||item.resourceType==='worksheet';
export const worksheetState=(member,item,plan=null)=>latestEvent(member,item,plan)?.preparationStatus??'not_downloaded';
export const preparationNames={not_downloaded:'尚未下載',downloaded:'已下載',printed:'已列印'};
