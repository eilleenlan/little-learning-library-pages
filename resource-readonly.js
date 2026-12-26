// Shared read-only resource helpers. No import, edit, backup or storage-write operations.
export const resourceStorageKey='little-library-production-resources-v1';
export const ordered=rows=>[...rows].sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
export const duration=seconds=>seconds<3600?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:`${Math.floor(seconds/3600)} 小時 ${Math.floor(seconds%3600/60)} 分 ${seconds%60} 秒`;
export function courseFor(db,video){const chapter=db.chapters.find(c=>c.id===video.chapterId);return db.courses.find(c=>c.id===chapter?.courseId);}
export function tasksFor(db,video){const course=courseFor(db,video);return db.tasks.filter(t=>t.binding.level==='video'&&t.binding.targetId===video.id||t.binding.level==='chapter'&&t.binding.targetId===video.chapterId||t.binding.level==='course'&&t.binding.targetId===course?.id);}
export function videosForTopic(db,topicId){const ids=new Set([topicId]);let changed=true;while(changed){changed=false;for(const t of db.topics)if(ids.has(t.parentId)&&!ids.has(t.id)){ids.add(t.id);changed=true;}}return db.videos.filter(v=>v.topicIds.some(id=>ids.has(id)));}

export function urlError(value){
 if(value==='')return '';
 try{if(typeof value!=='string'||value!==value.trim())throw 0;const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)throw 0;
 const sensitive=/(?:^|[^a-z])(token|access_token|refresh_token|id_token|password|passwd|pwd|secret|credential|authorization|auth|session|sessionid|session_id|jwt|api_key|apikey|key|signature|sig|ticket|samlresponse|code)(?:$|[^a-z])/i;
 for(const k of u.searchParams.keys())if(sensitive.test(k)||/(token|password|credential|secret|signature|authorization|session|jwt|samlresponse)/i.test(k))return '網址含疑似登入憑證，請改用不含憑證的入口。';
 if(sensitive.test(decodeURIComponent(u.hash))||/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./.test(value))return '網址含疑似登入憑證。';
 if(/\.(m3u8|mpd|mp4|webm|vtt|srt)(?:$|[?#])/i.test(value))return '請提供入口頁，不接受串流、影片或字幕檔案。';
 return '';}catch{return '僅接受完整 HTTPS 入口網址（不得含帳號密碼）。';}
}
export const viewingSeconds=v=>v.watchRange?v.watchRange.endSeconds-v.watchRange.startSeconds:v.durationSeconds;
export const sumTime=videos=>videos.reduce((n,v)=>n+viewingSeconds(v),0);
export function courseVideos(db,id){return db.videos.filter(v=>courseFor(db,v)?.id===id);}
export function urlStats(db,c){const videos=courseVideos(db,c.id),linked=videos.filter(v=>v.url).length;return {total:videos.length,linked,missing:videos.length-linked,courseOnly:c.platformId==='sat'};}

export const resourceTypes={introduction:'課程介紹',instruction:'使用說明',announcement:'課程公告',worksheet:'學習單',preparation:'課前準備',session_info:'課堂／直播資訊',quiz:'測驗',assignment:'作業',certificate:'完課與證書',support:'學習支援',tutorial:'操作教學',other:'其他資源'};
export function rootTopic(db,id){let t=db.topics.find(x=>x.id===id);const seen=new Set();while(t?.parentId&&!seen.has(t.id)){seen.add(t.id);t=db.topics.find(x=>x.id===t.parentId);}return t;}
export function courseDomains(db,course){return [...new Set(course.topicIds.map(id=>rootTopic(db,id)?.id).filter(Boolean))];}
export function domainsFor(db,subject){return db.topics.filter(t=>!t.parentId&&(!subject||t.subjectId===subject));}
export function filterCourses(db,{subject='',domain='',platform='',keyword=''}={}){const q=keyword.trim().toLocaleLowerCase();return db.courses.filter(c=>(!subject||c.subjectId===subject)&&(!domain||courseDomains(db,c).includes(domain))&&(!platform||c.platformId===platform)&&(!q||[c.title,db.platforms.find(p=>p.id===c.platformId)?.title,...c.instructorIds.map(id=>db.instructors.find(i=>i.id===id)?.title)].join(' ').toLocaleLowerCase().includes(q)));}
export function topicDescendants(db,root){const ids=new Set([root]);let changed=true;while(changed){changed=false;for(const t of db.topics)if(ids.has(t.parentId)&&!ids.has(t.id)){ids.add(t.id);changed=true;}}return db.topics.filter(t=>ids.has(t.id));}
export function bindingCourse(db,b){if(b.level==='course')return db.courses.find(c=>c.id===b.targetId);if(b.level==='chapter')return db.courses.find(c=>c.id===db.chapters.find(ch=>ch.id===b.targetId)?.courseId);return courseFor(db,db.videos.find(v=>v.id===b.targetId)??{});}
export function bindingLabel(db,b){return ({course:db.courses,chapter:db.chapters,video:db.videos}[b.level]??[]).find(r=>r.id===b.targetId)?.title??'歸屬待確認';}
export function boundResources(db,level,id){return [...db.tasks.map(r=>({...r,collection:'tasks'})),...(db.auxiliaryResources??[]).map(r=>({...r,collection:'auxiliaryResources'}))].filter(r=>r.binding.level===level&&r.binding.targetId===id).sort((a,b)=>(a.order??Number.MAX_SAFE_INTEGER)-(b.order??Number.MAX_SAFE_INTEGER)||a.id.localeCompare(b.id));}
export function startUrl(db,c){return (db.auxiliaryResources??[]).filter(r=>r.binding.level==='course'&&r.binding.targetId===c.id&&r.start===true&&r.url).sort((a,b)=>a.order-b.order)[0]?.url??c.url;}
export function chapterSequence(db,id){return [...db.videos.filter(v=>v.chapterId===id).map(v=>({...v,collection:'videos',sequence:v.catalogOrder??v.order})),...boundResources(db,'chapter',id).map(r=>({...r,sequence:r.order??Number.MAX_SAFE_INTEGER}))].sort((a,b)=>a.sequence-b.sequence||a.id.localeCompare(b.id));}
// Read-only loader for the existing browser resource key; never imports manager modules.
export function loadLearningResources(storage){
 const raw=storage.getItem(resourceStorageKey);if(raw===null)return null;
 const d=JSON.parse(raw),keys=['platforms','instructors','subjects','courses','chapters','videos','videoRelations','topics','tasks'];
 if(!d||d.schemaVersion!==1||!['1.1','1.2'].includes(d.specVersion)||d.packageType!=='resources'||d.dataKind!=='production'||Object.keys(d).some(k=>!['schemaVersion','specVersion','packageType','dataKind',...keys,...(d.specVersion==='1.2'?['auxiliaryResources']:[])].includes(k)))throw Error('本機正式資源格式不符，原資料已保留，請告知館長。');
 if(d.specVersion==='1.2'&&!Array.isArray(d.auxiliaryResources))throw Error('本機輔助資源格式不符，請告知館長。');d.auxiliaryResources??=[];
 for(const k of [...keys,'auxiliaryResources']){if(!Array.isArray(d[k]))throw Error('本機資源集合不完整，請告知館長。');const ids=new Set();for(const r of d[k]){if(!r||typeof r.id!=='string'||ids.has(r.id))throw Error('本機資源 ID 無效或重複，請告知館長。');ids.add(r.id);if(['platforms','instructors','subjects','courses','chapters','videos','topics','tasks','auxiliaryResources'].includes(k)&&typeof r.title!=='string')throw Error('本機資源名稱格式不符。');}}
 const has=(k,id)=>d[k].some(r=>r.id===id);
 for(const c of d.courses){c.topicIds??=[];c.instructorIds??=[];if(!Array.isArray(c.topicIds)||!Array.isArray(c.instructorIds)||c.topicIds.some(id=>!has('topics',id))||c.instructorIds.some(id=>!has('instructors',id)))throw Error('課程分類或講師參照無效。');}
 for(const ch of d.chapters)if(!has('courses',ch.courseId)||!Number.isSafeInteger(ch.order))throw Error('章節參照或順序無效。');
 for(const v of d.videos){v.topicIds??=[];if(!has('chapters',v.chapterId)||!Array.isArray(v.topicIds)||v.topicIds.some(id=>!has('topics',id))||!Number.isSafeInteger(v.order)||!Number.isSafeInteger(v.durationSeconds)||v.durationSeconds<0)throw Error('影片參照或片長無效。');}
 for(const t of d.topics){const seen=new Set();let n=t;while(n){if(seen.has(n.id))throw Error('主題階層有循環。');seen.add(n.id);if(n.parentId&&!has('topics',n.parentId))throw Error('主題參照無效。');n=d.topics.find(x=>x.id===n.parentId);}}
 for(const r of [...d.tasks,...d.auxiliaryResources]){const target={course:'courses',chapter:'chapters',video:'videos'}[r.binding?.level];if(!target||!has(target,r.binding.targetId))throw Error('任務或輔助資源參照無效。');}
 for(const r of d.videoRelations)if(!has('videos',r.sourceVideoId)||!has('videos',r.targetVideoId))throw Error('影片關聯參照無效。');
 return d;
}
