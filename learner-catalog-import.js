import {productionKey, migrateProduction, validateProduction, extendedCollections} from './production-model.js';
import {normalize} from './model.js';
import {downloadFamilyJson} from './family-sync-ui.js';

export function previewCatalogImport(raw, previousRaw) {
 const source = normalize(JSON.parse(raw.replace(/^\uFEFF/, '')));
 const errors = validateProduction(source);
 if (errors.length) throw Error(errors.slice(0, 5).join('；'));
 const catalog = migrateProduction(source);
 const previous = previousRaw === null ? null : JSON.parse(previousRaw);
 const counts = Object.fromEntries(extendedCollections.map(key => {
  const currentIds = new Set((previous?.[key] ?? []).map(row => row.id));
  const nextIds = new Set(catalog[key].map(row => row.id));
  return [key, {
   total: nextIds.size,
   added: [...nextIds].filter(id => !currentIds.has(id)).length,
   removed: [...currentIds].filter(id => !nextIds.has(id)).length
  }];
 }));
 return {catalog, previous, previousRaw, counts};
}

export function applyCatalogImport(storage, preview, downloadBackup) {
 if (storage.getItem(productionKey) !== preview.previousRaw) {
  throw Error('教材已在其他頁面更新，請重新預覽。');
 }
 const next = JSON.stringify(preview.catalog);
 if (preview.previous !== null) downloadBackup(preview.previous);
 // The catalog is one storage entry. A failed setItem leaves its old value intact.
 storage.setItem(productionKey, next);
}

export function openCatalogImport(storage, onSaved) {
 const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
 };
 const button = (text, click) => {
  const node = el('button', text);
  node.type = 'button';
  node.onclick = click;
  return node;
 };
 const dialog = el('dialog');
 dialog.className = 'learning-dialog';
 dialog.setAttribute('aria-label', '教材匯入／更新');
 const file = el('input');
 file.type = 'file';
 file.accept = '.json,application/json';
 file.setAttribute('aria-label', '選取教材 JSON');
 const status = el('p');
 status.setAttribute('role', 'status');
 const details = el('ul');
 let preview;
 let selection = 0;
 const confirm = button('確認匯入教材', () => {
  try {
   applyCatalogImport(storage, preview, data => downloadFamilyJson(data, 'library-resources-before-update'));
  } catch (error) {
   status.textContent = '教材未更新。' + (error.name === 'QuotaExceededError' ? '此瀏覽器的儲存空間不足。' : error.message);
   return;
  }
  dialog.close();
  onSaved();
 });
 const backup = button('下載目前教材備份', () => {
  try {
   downloadFamilyJson(preview.previous, 'library-resources-before-update');
  } catch (error) {
   status.textContent = '備份無法下載。' + error.message;
  }
 });
 backup.hidden = true;
 confirm.disabled = true;
 file.onchange = async () => {
  const request = ++selection;
  const chosen = file.files[0];
  confirm.disabled = true;
  backup.hidden = true;
  details.replaceChildren();
  status.textContent = '';
  if (!chosen) return;
  try {
   const raw = await chosen.text();
   if (request !== selection || !dialog.open) return;
   preview = previewCatalogImport(raw, storage.getItem(productionKey));
   const labels = {platforms:'平台', instructors:'授課老師', subjects:'科目', courses:'課程', chapters:'章節', videos:'影片', topics:'主題', videoRelations:'影片關聯', tasks:'任務', auxiliaryResources:'附屬資源'};
   details.replaceChildren(...Object.entries(labels).map(([key, label]) => {
    const {total, added, removed} = preview.counts[key];
    return el('li', label + ' ' + total + (preview.previous ? '（新增 ' + added + '、移除 ' + removed + '）' : ''));
   }));
   status.textContent = preview.previous
    ? '更新預覽。確認時會下載舊教材備份，並以新檔替換教材。原有計畫及紀錄會保留。'
    : '匯入預覽。請核對教材數量後確認。';
   confirm.textContent = preview.previous ? '備份並確認更新' : '確認匯入教材';
   backup.hidden = preview.previous === null;
   confirm.disabled = false;
  } catch (error) {
   if (request !== selection || !dialog.open) return;
   status.textContent = error instanceof SyntaxError ? '檔案格式錯誤，請選擇館長提供的教材 JSON。' : error.message;
  }
 };
 dialog.append(el('h2', '教材匯入／更新'), el('p', '選擇館長提供的教材 JSON。教材只儲存在此瀏覽器。'),
  file, status, details, backup, confirm, button('取消', () => dialog.close()));
 dialog.addEventListener('close', () => dialog.remove(), {once:true});
 document.body.append(dialog);
 dialog.showModal();
}
