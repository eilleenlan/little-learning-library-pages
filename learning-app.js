import {learnerStorage,pagesMode} from './site-storage.js';
import {openCatalogImport} from './learner-catalog-import.js';
import {openFamilySync} from './family-sync-ui.js';
import {pageTools,compactNavigation,scrollContent,rememberDetails,rememberScroll} from './ui-shell.js';
import {createLearningWorkspace} from './personal-workspace.js';
import {familyMembers,findMember} from './family-members.js';
import {localLearningRepository} from './local-data.js';
import {createResourceBrowser} from './resource-browser.js';
const main=document.querySelector('main'),nav=document.querySelector('nav');let member=null,resources=null;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
const image=m=>{const img=el('img');img.src=m.avatar;img.alt=m.nickname+'的頭像';img.width=128;img.height=128;img.decoding='async';return img;};
function card(title,message){const section=el('section');section.className='card';section.append(el('h3',title),el('p',message));main.append(section);return section;}
const storage=learnerStorage();
const repository=localLearningRepository(storage);
let publishedCatalog=null,publishedError=null;
if(pagesMode&&document.documentElement.dataset.catalog==='approved'){
 try{
  const response=await fetch(new URL('./public-catalog.json',import.meta.url),{cache:'no-cache'});
  if(!response.ok)throw Error('公開教材索引無法載入');
  const raw=await response.text();
  publishedCatalog=localLearningRepository({getItem:()=>raw}).readCatalog();
 }catch(error){publishedError=error;}
}
const syncButton=()=>button('家庭資料同步',()=>openFamilySync(storage,()=>{if(member)view('home');}));
const loadResources=()=>{resources=repository.readCatalog()??publishedCatalog;if(!resources&&publishedError)throw publishedError;return resources;};
const workspace=createLearningWorkspace({main,storage:storage,getMember:()=>member,getResources:loadResources,onNavigate:mode=>view(mode),setPageActions:(...nodes)=>chrome.actions(...nodes)});
const browser=createResourceBrowser(main,()=>resources,(mode,courseId)=>view(mode,courseId),{onAddSelection:(selection,mode)=>workspace.addFromBrowser(selection,mode),onLearn:item=>workspace.beginFromBrowser(item)});
const chrome=pageTools(main);
const names={home:'個人首頁',plans:'我的自主學習清單',records:'我的學習紀錄',systematic:'系統性預習',thematic:'主題式複習',library:'課程資源庫'};
function picker(notice=''){storage.removeItem('little-library-learner-page');workspace.dispose();member=null;resources=null;nav.replaceChildren();document.getElementById?.('shared-health')?.replaceChildren();document.getElementById?.('page-tools')?.replaceChildren();main.replaceChildren(el('h2','今天是誰要來學習呢？'));main.append(el('p','選一位學習夥伴，開始今天的探索。'));const grid=el('div');grid.className='member-grid';for(const m of familyMembers){const b=button('',()=>{member=findMember(m.id);view('home');});b.className='member-card';b.dataset.memberId=m.id;b.setAttribute('aria-label','進入'+m.nickname+'的學習空間');b.append(image(m),el('strong',m.nickname));grid.append(b);}main.append(grid,syncButton());
 if(pagesMode){
  const section=card('教材匯入／更新','請使用館長私下提供的教材 JSON。');
  try{if(!loadResources()?.courses.length)section.append(el('p','此瀏覽器尚無教材，請先匯入。'));}
  catch{section.append(el('p','此瀏覽器的教材暫時無法讀取。'));}
  if(notice){const status=el('p',notice);status.setAttribute('role','status');section.append(status);}
  section.append(button('教材匯入／更新',()=>openCatalogImport(storage,()=>picker('教材已儲存。'))));
 }
}
function renderView(mode,courseId=''){
 if(!member)return picker();storage.setItem('little-library-learner-page',JSON.stringify({memberId:member.id,mode,courseId}));workspace.dispose();
 nav.replaceChildren();for(const [key,label] of Object.entries(names)){const b=button(label,()=>view(key));b.setAttribute('aria-current',mode===key?'page':'false');nav.append(b);}nav.append(button('切換家庭成員',()=>picker()));compactNavigation(nav,names,mode,view);
 main.replaceChildren();const profile=el('div');profile.className='learner-profile';profile.append(image(member),el('div',member.nickname+'的學習空間 · 學習者'));if(mode!=='home')profile.append(button('返回個人首頁',()=>view('home')));chrome.identity(profile,el('h2',names[mode]??names.home));try{workspace.renderHealth(document.getElementById?.('shared-health'));}catch{}scrollContent(0);
 if(mode==='home'){
  try{workspace.renderHome();}catch(e){card('個人資料暫時無法讀取',e.message);}
  const grid=el('div');grid.className='entry-grid';for(const key of ['plans','records','systematic','thematic','library']){const b=button('',()=>view(key));b.className='learning-entry';b.append(el('strong',names[key]),el('span',key==='plans'?'依自己的節奏安排':key==='records'?'依實際學習登記':'自由瀏覽全部課程'));grid.append(b);}const switcher=button('切換家庭成員',()=>picker());switcher.className='learning-entry';grid.append(switcher,syncButton());main.append(grid);return;
 }
 if(['plans','records'].includes(mode)){try{if(mode==='plans')workspace.renderPlans();else workspace.renderRecords();}catch(e){card('個人資料暫時無法讀取',e.message);}return;}
 try{resources=loadResources();if(!resources){card('尚無課程資源','此瀏覽器尚無教材。請返回家庭成員選擇頁匯入館長提供的教材。');return;}browser.render(mode,courseId);}catch(e){card('課程資源暫時無法讀取',e.message);}
}
function view(mode,courseId=''){renderView(mode,courseId);if(member){const scope='learner:'+member.id+':'+mode+':'+(mode==='plans'?storage.getItem('little-library-ui-plan-'+member.id)??'all':'all');rememberDetails(main,scope);rememberScroll(main,scope);}}
let saved={};try{saved=JSON.parse(storage.getItem('little-library-learner-page')??'{}');}catch{}member=findMember(saved.memberId);if(member)view(Object.hasOwn(names,saved.mode)?saved.mode:'home',saved.courseId??'');else picker();
