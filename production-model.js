import {validate,normalize,resourceCollections} from './model.js';
export const productionKey='little-library-production-resources-v1';
export const migrationBackupKey='little-library-production-before-003C';
export const extendedCollections=[...resourceCollections,'auxiliaryResources'];
export function migrateProduction(input){const d=structuredClone(input);if(d?.schemaVersion===1&&d.packageType==='resources'&&d.dataKind==='production'&&['1.1','1.2'].includes(d.specVersion)){d.specVersion='1.2';d.auxiliaryResources??=[];}return d;}
export const emptyProduction=()=>({schemaVersion:1,specVersion:'1.2',packageType:'resources',dataKind:'production',...Object.fromEntries(extendedCollections.map(k=>[k,[]]))});
export function validateProduction(pkg){try{
 if(!pkg||pkg.schemaVersion!==1||!['1.1','1.2'].includes(pkg.specVersion)||pkg.packageType!=='resources'||pkg.dataKind!=='production')return ['正式資源區只接受 v1.1/v1.2 production resources 包。'];
 if(pkg.specVersion==='1.1')return validate({...pkg,dataKind:'test'});
 const core=structuredClone(pkg);core.specVersion='1.1';core.dataKind='test';delete core.auxiliaryResources;
 const errors=[];const nonnegative=x=>Number.isSafeInteger(x)&&x>=0;
 const extension=(r,fields)=>{for(const k of ['order','catalogOrder','durationSeconds'])if(fields.includes(k)&&r[k]!==undefined&&!nonnegative(r[k]))errors.push(`${r.id}：${k} 必須為非負整數`);if(r.notes!==undefined&&typeof r.notes!=='string')errors.push(`${r.id}：notes 必須是字串`);if(r.url!==undefined){try{const u=new URL(r.url);if(u.protocol!=='https:'||u.username||u.password)throw 0;for(const key of u.searchParams.keys())if(/token|password|credential|secret|signature|authorization|session|jwt|samlresponse|^(auth|code|key|sig|ticket|pwd)$/i.test(key))throw 0;if(/(?:token|password|credential|secret|session|jwt)\s*=/i.test(decodeURIComponent(u.hash))||/\.(m3u8|mpd|mp4|webm|vtt|srt)(?:$|[?#])/i.test(r.url))throw 0;}catch{if(r.url!=='')errors.push(`${r.id}：網址無效`);}}};
 for(const r of core.videos??[]){extension(r,['catalogOrder']);delete r.catalogOrder;}
 for(const r of core.tasks??[]){extension(r,['order','durationSeconds']);for(const k of ['url','order','notes','durationSeconds'])delete r[k];}
 errors.push(...validate(core));
 if(!Array.isArray(pkg.auxiliaryResources))return [...errors,'auxiliaryResources 必須是陣列'];
 const seen=new Set(),allowed=['id','title','type','binding','url','order','notes','durationSeconds','start'];
 for(const r of pkg.auxiliaryResources){if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(r.id)||seen.has(r.id)){errors.push('輔助資源 ID 無效或重複');continue;}seen.add(r.id);if(Object.keys(r).some(k=>!allowed.includes(k))||typeof r.title!=='string'||!r.title.trim()||typeof r.type!=='string'||!/^[a-z][a-z0-9_-]{0,49}$/.test(r.type)||!nonnegative(r.order))errors.push(`${r.id}：輔助資源欄位無效`);const targets={course:'courses',chapter:'chapters',video:'videos'},b=r.binding;if(!b||!Object.hasOwn(targets,b.level)||Object.keys(b).some(k=>!['level','targetId'].includes(k))||!pkg[targets[b.level]]?.some(x=>x.id===b.targetId))errors.push(`${r.id}：輔助資源歸屬無效`);extension(r,['order','durationSeconds']);if(r.start!==undefined&&(typeof r.start!=='boolean'||r.binding?.level!=='course'))errors.push(r.id+'：start 僅允許課程層級布林值');}
 return errors;
 }catch{return ['正式資源包欄位型別無效'];}}
const stable=x=>JSON.stringify(sort(x));function sort(x){if(Array.isArray(x))return x.map(sort);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])]));return x;}
export function prepareProductionImport(pkg,current){try{
 const errors=validateProduction(current);if(errors.length)return {errors};
 if(!pkg||pkg.schemaVersion!==1||!['1.1','1.2'].includes(pkg.specVersion)||pkg.packageType!=='resources'||pkg.dataKind!=='production')return {errors:['正式資源區只接受 production resources 包。']};
 const allowed=['schemaVersion','specVersion','packageType','dataKind',...(pkg.specVersion==='1.1'?resourceCollections:extendedCollections)];
 if(Object.keys(pkg).some(k=>!allowed.includes(k))||allowed.slice(4).some(k=>!Array.isArray(pkg[k])))return {errors:['資源包集合無效或包含私人資料。']};
 if(pkg.specVersion==='1.1'&&(pkg.tasks.some(r=>r&&['url','order','notes','durationSeconds'].some(k=>Object.hasOwn(r,k)))||pkg.videos.some(r=>r&&Object.hasOwn(r,'catalogOrder'))))return {errors:['v1.1 不接受 v1.2 擴充欄位，請明確提供 specVersion: 1.2。']};
 const incoming=normalize(migrateProduction(pkg)),next=normalize(migrateProduction(current)),counts={},conflicts=[];
 for(const k of extendedCollections){const seen=new Set();counts[k]={added:0,reused:0};for(const row of incoming[k]){if(!row||typeof row.id!=='string'||seen.has(row.id)){conflicts.push(`${k}：ID 無效或重複`);continue;}seen.add(row.id);const old=next[k].find(x=>x.id===row.id);if(old){if(stable(old)!==stable(row))conflicts.push(`${k}/${row.id}：同 ID 不同內容，匯入衝突`);else counts[k].reused++;}else{next[k].push(row);counts[k].added++;}}}
 conflicts.push(...validateProduction(next));return {errors:conflicts,next,counts};
 }catch{return {errors:['資料格式無效，未寫入任何資料。']};}}
export function saveResourceSnapshot(storage,expectedRaw,next){
 if(storage.getItem(productionKey)!==expectedRaw)throw Error('資料已在其他頁面更新，請重新預覽。');
 const errors=validateProduction(next);if(errors.length)throw Error(errors.join('\n'));
 if(expectedRaw&&JSON.parse(expectedRaw).specVersion==='1.1'&&storage.getItem(migrationBackupKey)===null)storage.setItem(migrationBackupKey,expectedRaw);
 storage.setItem(productionKey,JSON.stringify(next));return next;
}
export function commitProduction(storage,pkg,expectedRaw){const raw=storage.getItem(productionKey);if(raw!==expectedRaw)throw Error('資料已在其他頁面更新，請重新預覽。');const result=prepareProductionImport(pkg,raw===null?emptyProduction():JSON.parse(raw));if(result.errors.length)throw Error(result.errors.join('\n'));return saveResourceSnapshot(storage,raw,result.next);}
export {ordered,duration,courseFor,tasksFor,videosForTopic} from './resource-readonly.js';
