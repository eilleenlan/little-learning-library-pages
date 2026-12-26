import {familyBackup,previewFamilyMerge,applyFamilyMerge,mergeSafetyKey} from './family-sync.js';
import {loadFamily} from './personal-store.js';
import {findMember} from './family-members.js';

export function downloadFamilyJson(value,prefix='family-learning-backup'){
 const timestamp=new Date().toISOString().replaceAll(':','-').replace('.','-');
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;link.download=prefix+'_'+timestamp+'.json';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function openFamilySync(storage,onMerged){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const dialog=el('dialog');
 dialog.className='learning-dialog';
 dialog.setAttribute('aria-label','家庭資料同步');
 const heading=el('h3','合併預覽'),output=el('div'),status=el('p');
 heading.hidden=true;
 status.setAttribute('role','status');
 const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
 const report=error=>{status.textContent=error.message;};
 const file=el('input');
 file.type='file';file.accept='.json,application/json';
 file.setAttribute('aria-label','選取家庭學習 JSON');
 const backup=button('下載合併前安全備份',()=>{
  try{const raw=storage.getItem(mergeSafetyKey);if(raw)downloadFamilyJson(JSON.parse(raw),'family-before-merge');}catch(e){report(e);}
 });
 const refreshBackup=()=>{backup.hidden=storage.getItem(mergeSafetyKey)===null;};
 refreshBackup();
 dialog.append(el('h2','家庭資料同步'),el('p','合併計畫及已保存紀錄。護眼設定、即時狀態和進行中的操作留在本裝置。'),
  button('匯出學習資料',()=>{try{downloadFamilyJson(familyBackup(loadFamily(storage),new Date().toISOString()));}catch(e){report(e);}}),
  backup,file,heading,status,output,button('取消／關閉',()=>dialog.close()));
 let generation=0;
 file.onchange=async()=>{
  const version=++generation;
  output.replaceChildren();status.textContent='';heading.hidden=true;
  if(!file.files.length)return;
  try{
   if(file.files[0].size>10000000)throw Error('檔案超過 10 MB');
   const input=JSON.parse((await file.files[0].text()).replace(/^\uFEFF/,''));
   if(version!==generation||!dialog.open)return;
   const review=previewFamilyMerge(storage,input),choices=Object.create(null);
   const {added,duplicate,review:pending,excluded}=review.counts;
   heading.hidden=false;
   status.textContent='新增 '+added+'、重複略過 '+duplicate+'、待確認 '+pending+'、略過未結束操作 '+excluded+'、錯誤 0';
   if(added){
    const additions=el('details'),items=el('ul');
    additions.append(el('summary','新增資料明細（'+added+' 筆）'),items);
    for(const item of review.changes.filter(change=>change.type==='add')){
     const type=item.kind==='plans'?'學習計畫':'學習紀錄';
     const name=item.incoming.name??item.incoming.titleSnapshot;
     items.append(el('li',findMember(item.memberId).nickname+' · '+type+' · '+name));
    }
    output.append(additions);
   }
   for(const item of review.changes.filter(change=>change.type!=='add')){
    const title=item.incoming.name??item.incoming.titleSnapshot;
    const details=el('details');
    details.append(el('summary',findMember(item.memberId).nickname+' · '+title+' · '+(item.type==='similar'?'疑似相同紀錄':'同 ID 內容不同')));
    const keys=new Set([...Object.keys(item.before),...Object.keys(item.incoming)]);
    for(const key of keys){
     const before=JSON.stringify(item.before[key]),incoming=JSON.stringify(item.incoming[key]);
     if(before!==incoming)details.append(el('p',key+'｜目前 '+(before??'無')+' → 匯入 '+(incoming??'無')));
    }
    const choice=el('select');
    for(const [value,label] of [['keep','保留目前資料'],['incoming',item.type==='similar'?'保留兩筆，加入匯入紀錄':'採用匯入資料']]){
     const option=el('option',label);option.value=value;choice.append(option);
    }
    choice.setAttribute('aria-label','處理 '+title);
    choice.onchange=()=>{choices[item.key]=choice.value;};
    details.append(choice);output.append(details);
   }
   output.append(button('確認合併',()=>{
    try{
     const result=applyFamilyMerge(storage,input,review.expectedRaw,choices);
     output.replaceChildren();file.value='';heading.hidden=true;
     status.textContent='合併完成。新增 '+result.added+'、採用匯入 '+result.replaced+'、保留目前 '+result.kept+'、重複略過 '+duplicate+'、略過未結束 '+excluded;
     refreshBackup();onMerged();
    }catch(e){refreshBackup();report(e);}
   }));
  }catch(e){if(version===generation)status.textContent='錯誤 1｜'+e.message;}
 };
 dialog.onclose=()=>{generation++;dialog.remove();};
 document.body.append(dialog);dialog.showModal();
}
