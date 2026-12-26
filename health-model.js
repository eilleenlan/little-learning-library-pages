import {newId,stamp} from './personal-store.js';
import {findResource,isLearningResource,recordLearning,endActiveOperation} from './plan-model.js';
import {viewingSeconds,urlError,courseFor} from './resource-readonly.js';
export function effectiveHealth(health,now=Date.now()){const h=structuredClone(health);if(h.rest&&now>=Date.parse(h.rest.endAt)){h.estimatedSeconds=0;h.lastRestCompletedAt=h.rest.endAt;h.rest=null;}return h;}
export function healthDecision(health,rule,nextSeconds,now=Date.now()){
 const h=effectiveHealth(health,now);if(!rule?.enabled)return {type:'allow',long:false,estimatedSeconds:h.estimatedSeconds};
 if(h.rest)return {type:'resting',remainingSeconds:Math.max(0,Math.ceil((Date.parse(h.rest.endAt)-now)/1000)),estimatedSeconds:h.estimatedSeconds};
 const rest=h.estimatedSeconds>=rule.thresholdSeconds||nextSeconds<=rule.thresholdSeconds&&h.estimatedSeconds>0&&h.estimatedSeconds+nextSeconds>rule.thresholdSeconds;
 return {type:rest?'rest_required':'allow',long:nextSeconds>rule.thresholdSeconds,suggestedBreakAfterSeconds:Math.max(0,rule.thresholdSeconds-h.estimatedSeconds),estimatedSeconds:h.estimatedSeconds};
}
export function resourceEntrance(db,item){const r=findResource(db,item);if(!r)return null;if(r.url&&!urlError(r.url))return {url:r.url,direct:true};const c=item.kind==='video'?courseFor(db,r):r.binding.level==='course'?db.courses.find(c=>c.id===r.binding.targetId):r.binding.level==='chapter'?db.courses.find(c=>c.id===db.chapters.find(ch=>ch.id===r.binding.targetId)?.courseId):courseFor(db,db.videos.find(v=>v.id===r.binding.targetId)??{});return c?.url&&!urlError(c.url)?{url:c.url,direct:false}:null;}
export function activeFor(member,item){return member.events.find(e=>e.id===member.health.activeEventId&&e.kind===item.kind&&e.resourceId===item.resourceId)??null;}
export function launchLearning(member,rule,db,item,planId=null,{longAccepted=false,closePrevious=false,now=Date.now()}={}){
 const resource=findResource(db,item);if(!isLearningResource(item.kind,resource))throw Error('學習資源不存在');if(!resourceEntrance(db,item))throw Error('入口網址待補，可使用學習紀錄事後登記');if(planId&&!member.plans.some(p=>p.id===planId))throw Error('計畫不屬於此成員');
 const same=activeFor(member,item);if(same)return {event:same,reused:true};
 member.health=effectiveHealth(member.health,now);
 const seconds=item.kind==='video'?viewingSeconds(resource):0,decision=item.kind==='video'?healthDecision(member.health,rule,seconds,now):{type:'allow',long:false};
 if(decision.type!=='allow')throw Error('請先完成適用的休息，或使用規則允許的略過操作');if(decision.long&&!longAccepted)throw Error('請先確認長影片提醒');
 if(member.health.activeEventId&&!closePrevious)throw Error('前次學習操作尚未結束，請先登記或確認結束操作');
 if(member.health.activeEventId)endActiveOperation(member,now);
 const event=recordLearning(member,db,{...item,planId,status:'in_progress',startAt:stamp(now)},now);
 member.health.activeEventId=event.id;member.health.estimatedSeconds+=seconds;return {event,reused:false};
}
export function beginRest(member,rule,now=Date.now()){if(!rule?.enabled)throw Error('此成員尚未啟用護眼規則');member.health=effectiveHealth(member.health,now);if(member.health.rest)return member.health.rest;endActiveOperation(member,now);member.health.rest={id:newId('rest'),startAt:stamp(now),endAt:stamp(now+rule.restSeconds*1000)};return member.health.rest;}
export function skipRest(member,rule,now=Date.now()){if(!rule?.enabled||!rule.allowSkip)throw Error('此成員規則不允許略過休息');endActiveOperation(member,now);member.health.rest=null;member.health.estimatedSeconds=0;member.health.skippedRests.push(stamp(now));}
