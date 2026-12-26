import {loadLearningResources} from './resource-readonly.js';
import {loadFamily,readOwn,updateMember} from './personal-store.js';

export function localLearningRepository(storage){
 return {
  mode:'local',
  readCatalog:()=>loadLearningResources(storage),
  readFamily:()=>loadFamily(storage),
  readMember:id=>readOwn(storage,id),
  updateMember:(id,revision,recipe)=>updateMember(storage,id,revision,recipe)
 };
}
