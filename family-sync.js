import {loadFamily,memberIds,personalKey,validateFamily,validTime} from './personal-store.js';

export const mergeSafetyKey='little-library-family-before-merge';
export const familyBackup=(family,exportedAt)=>({
 backupVersion:1,packageType:'personal-backup',dataKind:'production',family,
 ...(exportedAt?{exportedAt}:{})
});
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
 return value;
}
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));

export function readFamilyBackup(input){
 if(!input||input.backupVersion!==1||input.packageType!=='personal-backup'||input.dataKind!=='production'||
    Object.keys(input).some(key=>!['backupVersion','packageType','dataKind','family','exportedAt'].includes(key))||
    (input.exportedAt!==undefined&&(!input.exportedAt||!validTime(input.exportedAt))))throw Error('家庭備份格式或版本不支援');
 const errors=validateFamily(input.family);
 if(errors.length)throw Error(errors.join('；'));
 return input.family;
}

const eventSignature=e=>JSON.stringify([e.kind,e.resourceId,e.planId,e.date,e.startAt,e.endAt]);

export function previewFamilyMerge(storage,input){
 const expectedRaw=storage.getItem(personalKey);
 const current=loadFamily({getItem:()=>expectedRaw});
 const incoming=readFamilyBackup(input);
 const changes=[],counts={added:0,duplicate:0,review:0,excluded:0,errors:0};
 for(const memberId of memberIds){
  const target=current.members[memberId],source=incoming.members[memberId];
  for(const kind of ['plans','events']){
   const byId=new Map(target[kind].map(row=>[row.id,row]));
   const bySignature=new Map(target.events.map(row=>[eventSignature(row),row]));
   for(const row of source[kind]){
    if(kind==='events'&&(row.id===source.health.activeEventId||row.id===target.health.activeEventId||
       row.status==='in_progress'&&row.startAt&&!row.endAt&&row.positionSeconds===null)){
     counts.excluded++;continue;
    }
    const before=byId.get(row.id);
    if(before&&equal(before,row)){counts.duplicate++;continue;}
    const similar=kind==='events'&&!before?bySignature.get(eventSignature(row)):undefined;
    const type=before?'conflict':similar?'similar':'add';
    counts[type==='add'?'added':'review']++;
    changes.push({key:JSON.stringify([memberId,kind,row.id]),memberId,kind,type,before:before??similar,incoming:row});
    if(kind==='events')bySignature.set(eventSignature(row),row);
   }
  }
 }
 return {expectedRaw,current,changes,counts};
}

export function applyFamilyMerge(storage,input,expectedRaw,choices={}){
 const preview=previewFamilyMerge(storage,input);
 if(preview.expectedRaw!==expectedRaw)throw Error('本機資料已更新，請重新預覽');
 const next=structuredClone(preview.current);
 let added=0,replaced=0,kept=0;
 for(const change of preview.changes){
  if(change.type!=='add'&&choices[change.key]!=='incoming'){kept++;continue;}
  const rows=next.members[change.memberId][change.kind];
  if(change.type==='conflict'){
   rows[rows.findIndex(row=>row.id===change.incoming.id)]=structuredClone(change.incoming);replaced++;
  }else{rows.push(structuredClone(change.incoming));added++;}
 }
 if(!added&&!replaced)return {added,replaced,kept};
 // Health/rules and unresolved historical resource/plan references stay local.
 for(const memberId of memberIds){
  const member=next.members[memberId];
  const ownPlans=new Set(member.plans.map(plan=>plan.id));
  for(const entry of member.events){
   if(entry.planId&&!ownPlans.has(entry.planId)&&memberIds.some(id=>id!==memberId&&next.members[id].plans.some(plan=>plan.id===entry.planId))){
    throw Error('學習紀錄與計畫的成員歸屬不符');
   }
  }
 }
 next.revision++;
 const errors=validateFamily(next);
 if(errors.length)throw Error(errors.join('；'));
 if(storage.getItem(personalKey)!==expectedRaw)throw Error('本機資料已更新，請重新預覽');
 storage.setItem(mergeSafetyKey,JSON.stringify(familyBackup(preview.current,new Date().toISOString())));
 // One authoritative family key. Failed setItem leaves it unchanged.
 storage.setItem(personalKey,JSON.stringify(next));
 return {added,replaced,kept};
}
