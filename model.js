export const resourceCollections=['platforms','instructors','subjects','courses','chapters','videos','videoRelations','topics','tasks'];
export const collections=[...resourceCollections,'learningLists','learningRecords','members'];
export const empty=()=>({schemaVersion:1,specVersion:'1.1',packageType:'backup',dataKind:'test',...Object.fromEntries(collections.map(k=>[k,[]]))});
const idPattern=/^[A-Za-z0-9_-]{1,100}$/;
const codePattern=/^[a-z][a-z0-9_-]{0,49}$/;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function sort(x){if(Array.isArray(x))return x.map(sort);if(object(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])]));return x;}
const canonical=x=>JSON.stringify(sort(x));
export function normalize(input){
 const d=structuredClone(input);if(!object(d))return d;
 const legacy=d.schemaVersion===1&&d.specVersion===undefined&&d.packageType===undefined;
 if(legacy){d.specVersion='1.1';d.packageType='backup';d.subjects??=[];
  if(Array.isArray(d.tasks))d.tasks=d.tasks.map(t=>{if(!object(t)||t.binding!==undefined||t.videoId===undefined)return t;const {videoId,...rest}=t;return {...rest,binding:{level:'video',targetId:videoId}};});
  if(Array.isArray(d.learningLists))d.learningLists=d.learningLists.map(l=>{if(!object(l)||l.items!==undefined||!Array.isArray(l.videoIds))return l;const {videoIds,...rest}=l;return {...rest,items:videoIds.map((id,order)=>({type:'video',targetId:id,order}))};});
 }
 for(const k of ['courses','videos','learningLists'])if(Array.isArray(d[k]))d[k]=d[k].map(r=>{if(!object(r))return r;const x={...r};if(k==='courses'){if(x.instructorIds===undefined)x.instructorIds=[];if(x.topicIds===undefined)x.topicIds=[];if(x.courseType===undefined)x.courseType='general';}if(k==='videos'){if(x.topicIds===undefined)x.topicIds=[];if(x.videoType===undefined)x.videoType='lesson';}if(k==='learningLists'&&x.mode===undefined)x.mode='custom';return x;});
 return d;
}
const fields={platforms:['id','title','url'],instructors:['id','title'],subjects:['id','title'],courses:['id','title','status','platformId','url','instructorIds','subjectId','topicIds','courseType','description','subtitle'],chapters:['id','courseId','title','order'],videos:['id','chapterId','title','order','durationSeconds','topicIds','url','watchRange','videoType'],videoRelations:['id','sourceVideoId','targetVideoId','type'],topics:['id','title','subjectId','parentId'],tasks:['id','title','type','binding'],learningLists:['id','memberId','title','mode','targetDate','assignedBy','items'],learningRecords:['id','memberId','videoId'],members:['id','nickname','avatar','role']};
export function validate(input){try{return validateData(normalize(input));}catch{return ['資料欄位型別無效，請依規格修正。'];}}
function validateData(d){
 const errors=[];const fail=(r,m)=>errors.push(`${r?.id??'資料包'}：${m}`);
 if(!object(d)||d.schemaVersion!==1||d.specVersion!=='1.1'||!['resources','backup'].includes(d.packageType)||d.dataKind!=='test')return ['本機只接受 schemaVersion: 1、specVersion: "1.1"、packageType: resources/backup、dataKind: test（或可轉換的舊 v1 測試包）。'];
 const keys=d.packageType==='resources'?resourceCollections:collections;
 for(const k of Object.keys(d))if(!['schemaVersion','specVersion','packageType','dataKind',...keys].includes(k))fail(null,`不允許欄位 ${k}`);
 for(const k of keys){if(!Array.isArray(d[k])){fail(null,`${k} 必須是陣列`);continue;}const ids=new Set();for(const r of d[k]){if(!object(r)||typeof r.id!=='string'||!idPattern.test(r.id)||ids.has(r.id)){fail(r,`${k} ID 無效或重複`);continue;}ids.add(r.id);for(const f of Object.keys(r))if(!fields[k].includes(f))fail(r,`不允許欄位 ${f}`);}}
 if(errors.length)return errors;
 const has=(k,id)=>typeof id==='string'&&idPattern.test(id)&&(d[k]??[]).some(r=>r.id===id);
 const ref=(r,f,k,required=true)=>{if((required||r[f]!==undefined)&&!has(k,r[f]))fail(r,`${f} 找不到對應 ${k}`);};
 const refs=(r,f,k)=>{if(!Array.isArray(r[f])||new Set(r[f]).size!==r[f].length){fail(r,`${f} 必須是無重複 ID 陣列`);return;}for(const id of r[f])if(!has(k,id))fail(r,`${f} 找不到 ${id}`);};
 for(const k of keys)for(const r of d[k]){if(fields[k].includes('title')&&!text(r.title))fail(r,'title 必須是非空字串');if(r.url!==undefined){try{if(typeof r.url!=='string'||(r.url!==''&&new URL(r.url).protocol!=='https:'))throw 0;}catch{fail(r,'url 僅接受 HTTPS 網址或空字串');}}}
 for(const c of d.courses){if(!['active','archived'].includes(c.status))fail(c,'status 無效');ref(c,'platformId','platforms',false);ref(c,'subjectId','subjects',false);refs(c,'instructorIds','instructors');refs(c,'topicIds','topics');if(typeof c.courseType!=='string'||!codePattern.test(c.courseType))fail(c,'courseType 代碼無效');for(const f of ['subtitle','description'])if(c[f]!==undefined&&typeof c[f]!=='string')fail(c,`${f} 必須是字串`);if(Array.isArray(c.topicIds))for(const id of c.topicIds){const t=d.topics.find(t=>t.id===id);if(t&&c.subjectId!==undefined&&t.subjectId!==c.subjectId)fail(c,'主題與課程科目不一致');}}
 for(const c of d.chapters){ref(c,'courseId','courses');if(!integer(c.order))fail(c,'order 必須是非負整數');}
 for(const v of d.videos){ref(v,'chapterId','chapters');refs(v,'topicIds','topics');if(!integer(v.order)||!integer(v.durationSeconds))fail(v,'order、durationSeconds 必須是非負整數');if(typeof v.videoType!=='string'||!codePattern.test(v.videoType))fail(v,'videoType 代碼無效');if(v.watchRange!==undefined){const w=v.watchRange;if(!object(w)||Object.keys(w).some(k=>!['startSeconds','endSeconds'].includes(k))||!integer(w.startSeconds)||!integer(w.endSeconds)||w.endSeconds<=w.startSeconds||w.endSeconds>v.durationSeconds)fail(v,'watchRange 無效');}}
 for(const t of d.topics){ref(t,'subjectId','subjects',false);ref(t,'parentId','topics',false);if(t.parentId!==undefined){const p=d.topics.find(x=>x.id===t.parentId);if(p&&p.subjectId!==t.subjectId)fail(t,'父子主題必須同科目');}const seen=new Set();let current=t;while(current){if(seen.has(current.id)){fail(t,'主題階層循環');break;}seen.add(current.id);current=d.topics.find(x=>x.id===current.parentId);}}
 for(const t of d.tasks){if(typeof t.type!=='string'||!codePattern.test(t.type))fail(t,'任務 type 代碼無效');const b=t.binding,targets={course:'courses',chapter:'chapters',video:'videos'};if(!object(b)||!Object.hasOwn(targets,b.level)||Object.keys(b).some(k=>!['level','targetId'].includes(k))||!has(targets[b.level],b.targetId))fail(t,'binding 須指定有效課程、章節或影片');}
 for(const r of d.videoRelations){ref(r,'sourceVideoId','videos');ref(r,'targetVideoId','videos');if(r.sourceVideoId===r.targetVideoId||!['suspected','identical','version','excerpt'].includes(r.type))fail(r,'影片關聯無效');}
 for(const m of d.members??[])if(!text(m.nickname)||!text(m.avatar)||!['curator','learner'].includes(m.role))fail(m,'成員暱稱、頭像或權限無效');
 for(const r of d.learningRecords??[]){ref(r,'memberId','members');ref(r,'videoId','videos');}
 for(const l of d.learningLists??[]){ref(l,'memberId','members');if(!['systematic','thematic','custom'].includes(l.mode))fail(l,'mode 無效');if(l.targetDate!==undefined&&!date(l.targetDate))fail(l,'targetDate 必須是有效 YYYY-MM-DD');ref(l,'assignedBy','members',false);if(l.assignedBy!==undefined&&d.members.find(m=>m.id===l.assignedBy)?.role!=='curator')fail(l,'assignedBy 必須是館長');if(!Array.isArray(l.items)){fail(l,'items 必須是陣列');continue;}const orders=new Set();for(const item of l.items){if(!object(item)||!['video','task'].includes(item.type)||!integer(item.order)||orders.has(item.order)||Object.keys(item).some(k=>!['type','targetId','order'].includes(k))||!has(item.type==='video'?'videos':'tasks',item.targetId))fail(l,'items 類型、參照或順序無效');orders.add(item?.order);}}
 return errors;
}
export function prepareImport(input,current){try{
 const pkg=normalize(input),base=normalize(current);const baseErrors=validate(base);if(baseErrors.length)return {errors:baseErrors};
 if(!object(pkg)||pkg.packageType!=='resources')return {errors:['日常匯入只接受 resources 資源包；backup 完整備份包本階段不開放還原。']};
 const allowed=['schemaVersion','specVersion','packageType','dataKind',...resourceCollections];
 if(pkg.schemaVersion!==1||pkg.specVersion!=='1.1'||pkg.dataKind!=='test'||Object.keys(pkg).some(k=>!allowed.includes(k))||resourceCollections.some(k=>!Array.isArray(pkg[k])))return {errors:['資源包格式無效，或含不允許的家庭／學習資料。']};
 const next=structuredClone(base),errors=[],counts={};
 for(const k of resourceCollections){const seen=new Set();counts[k]={added:0,reused:0};for(const row of pkg[k]){if(!object(row)||typeof row.id!=='string'||!idPattern.test(row.id)||seen.has(row.id)){errors.push(`${k}：ID 無效或包內重複`);continue;}seen.add(row.id);const old=next[k].find(x=>x.id===row.id);if(old){if(canonical(old)!==canonical(row))errors.push(`${k}/${row.id}：同 ID 不同內容，匯入衝突`);else counts[k].reused++;}else{next[k].push(row);counts[k].added++;}}}
 errors.push(...validate(next));return {errors,next,counts};
 }catch{return {errors:['資料格式無效，未變更任何資料。']};}}
