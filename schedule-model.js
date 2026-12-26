import {today,validDate,resourceKey,stamp} from './personal-store.js';
import {ownPlan,itemComplete,planProgress,findResource} from './plan-model.js';
import {viewingSeconds} from './resource-readonly.js';
const dayNumber=date=>new Date(date+'T12:00:00Z').getUTCDay();
const nextDateLimit=date=>{const d=new Date(date+'T12:00:00Z');d.setUTCFullYear(d.getUTCFullYear()+10);return d.toISOString().slice(0,10);};
const nextDate=date=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
export function calendarDays(plan,config,now=Date.now()){
 const end=[plan.endDate,plan.targetDate].filter(Boolean).sort()[0];if(!end)return [];
 const start=plan.startDate&&plan.startDate>today(now)?plan.startDate:today(now);if(!validDate(start)||!validDate(end))throw Error('排程日期無效');
 const dates=[];for(let date=start;date<=end;date=nextDate(date)){if(date>nextDateLimit(start))throw Error('日期範圍過長，請縮短期間或手動安排');dates.push(date);}return dates.filter(date=>!config.restWeekdays.includes(dayNumber(date))&&!config.restDates.includes(date));
}
export function scheduleCapacity(plan,config,now=Date.now()){const seconds=date=>((dayNumber(date)===0||dayNumber(date)===6?config.weekendMinutes:config.weekdayMinutes)??0)*60;const configured=config.weekdayMinutes!==null&&config.weekendMinutes!==null;const dates=calendarDays(plan,config,now).filter(date=>(dayNumber(date)===0||dayNumber(date)===6?config.weekendMinutes:config.weekdayMinutes)===null||seconds(date)>0);return {dates,seconds,availableSeconds:dates.reduce((n,d)=>n+seconds(d),0)};}
export function proposeSchedule(member,plan,db,config,{allowManualOverride=false,now=Date.now()}={}){
 if(!Array.isArray(config.restWeekdays)||config.restWeekdays.some(d=>!Number.isInteger(d)||d<0||d>6)||!Array.isArray(config.restDates)||config.restDates.some(d=>!validDate(d)))throw Error('休息日設定無效');
 if(!plan.endDate&&!plan.targetDate)throw Error('未設目標或結束日期，仍可使用清單；如需排程請先設定日期');
 if(config.weekdayMinutes===null||config.weekendMinutes===null||!Number.isFinite(config.weekdayMinutes)||!Number.isFinite(config.weekendMinutes)||config.weekdayMinutes<0||config.weekendMinutes<0)throw Error('請明確設定平日與週末的預計分鐘（可填0表示不安排）');
 const capacity=scheduleCapacity(plan,config,now),byKey=new Map(plan.items.map(i=>[resourceKey(i),i])),old=plan.schedule.assignments;
 const completed=old.filter(a=>byKey.has(a.itemKey)&&itemComplete(member,plan,byKey.get(a.itemKey)));
 const locked=old.filter(a=>byKey.has(a.itemKey)&&!itemComplete(member,plan,byKey.get(a.itemKey))&&a.manual&&(!allowManualOverride||byKey.get(a.itemKey).kind!=='video'));
 const assignments=[...completed,...locked].map(a=>({...a})),warnings=[],unassigned=[],usage=new Map();
 for(const a of locked){const item=byKey.get(a.itemKey);if(item.kind==='video'){const r=findResource(db,item);usage.set(a.date,(usage.get(a.date)||0)+(r?viewingSeconds(r):item.estimatedSeconds));}}
 let cursor=0;
 for(const item of plan.items){const key=resourceKey(item);if(itemComplete(member,plan,item))continue;const reserved=locked.find(a=>a.itemKey===key);if(reserved){while(cursor<capacity.dates.length&&capacity.dates[cursor]<reserved.date)cursor++;continue;}if(item.kind!=='video')continue;
  const r=findResource(db,item);if(!r){unassigned.push(key);warnings.push(item.titleSnapshot+'：資源目前不存在，未自動安排');continue;}const seconds=viewingSeconds(r);let assigned=false;
  while(cursor<capacity.dates.length){const date=capacity.dates[cursor],limit=capacity.seconds(date),used=usage.get(date)||0;if(limit<=0){cursor++;continue;}
   // Preserve the item's order. A single whole film may exceed an otherwise empty day.
   if(used===0||used+seconds<=limit){assignments.push({itemKey:key,date,manual:false});usage.set(date,used+seconds);if(seconds>limit)warnings.push(r.title+'：單片超過當日預計時間，已保留完整影片');assigned=true;break;}cursor++;
  }if(!assigned)unassigned.push(key);
 }
 const progress=planProgress(member,plan,db),manualChanged=old.filter(a=>a.manual&&!itemComplete(member,plan,byKey.get(a.itemKey)??{})&&!assignments.some(n=>n.itemKey===a.itemKey&&n.date===a.date));
 return {config:{restWeekdays:[...config.restWeekdays],restDates:[...config.restDates],weekdayMinutes:config.weekdayMinutes,weekendMinutes:config.weekendMinutes},assignments,unassigned,warnings,availableDays:capacity.dates.length,availableSeconds:capacity.availableSeconds,remainingSeconds:progress.remainingSeconds,gapSeconds:Math.max(0,progress.remainingSeconds-capacity.availableSeconds),dailyAverageSeconds:capacity.dates.length?Math.ceil(progress.remainingSeconds/capacity.dates.length):null,manualChanged:manualChanged.map(a=>a.itemKey),allowManualOverride,planUpdatedAt:plan.updatedAt};
}
export function applySchedule(member,planId,proposal,now=Date.now()){
 const plan=ownPlan(member,planId);if(plan.updatedAt!==proposal.planUpdatedAt)throw Error('計畫已改動，請重新產生建議');
 const byKey=new Map(plan.items.map(i=>[resourceKey(i),i]));
 for(const prior of plan.schedule.assignments){const item=byKey.get(prior.itemKey);if(!item)continue;const next=proposal.assignments.find(a=>a.itemKey===prior.itemKey);if(itemComplete(member,plan,item)&&(!next||next.date!==prior.date||next.manual!==prior.manual))throw Error('不可改動已完成項目的排程');if(prior.manual&&!itemComplete(member,plan,item)&&(!next||next.date!==prior.date)&&!proposal.allowManualOverride)throw Error('未確認覆蓋手動安排');}
 plan.schedule={...structuredClone(proposal.config),assignments:structuredClone(proposal.assignments)};plan.updatedAt=stamp(now);
}
export function manuallySchedule(member,planId,key,date,now=Date.now()){const plan=ownPlan(member,planId),item=plan.items.find(i=>resourceKey(i)===key);if(!item)throw Error('項目不存在');if(itemComplete(member,plan,item))throw Error('已完成項目保留原安排，不由重新排程修改');if(date&&!validDate(date))throw Error('日期無效');plan.schedule.assignments=plan.schedule.assignments.filter(a=>a.itemKey!==key);if(date)plan.schedule.assignments.push({itemKey:key,date,manual:true});plan.updatedAt=stamp(now);}
