import {pagesMode} from './site-storage.js';
// Optional local data; unavailable in a clean clone or static learner build. Never writes storage.
export const localSettings=await (async()=>{if(pagesMode||!globalThis.location?.protocol?.startsWith('http'))return {};try{const r=await fetch('/api/local-settings',{cache:'no-store'});return r.ok?await r.json():{};}catch{return {};}})();
