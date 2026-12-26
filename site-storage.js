export const pagesMode=globalThis.document?.documentElement?.dataset?.deployment==='pages';

export function learnerStorage(storage=globalThis.localStorage){
 if(!pagesMode||!storage)return storage;
 const prefix='little-learning-library-pages-v1:';
 return {
  getItem:key=>storage.getItem(prefix+key),
  setItem:(key,value)=>storage.setItem(prefix+key,value),
  removeItem:key=>storage.removeItem(prefix+key)
 };
}
