// Local learner profiles only. Selecting a profile never grants manager permission.
export const familyMembers=Object.freeze([
 {id:'member-mom',nickname:'媽媽',avatar:'./assets/avatars/mom.jpg'},
 {id:'member-n',nickname:'N',avatar:'./assets/avatars/n.jpg'},
 {id:'member-l',nickname:'L',avatar:'./assets/avatars/l.jpg'},
 {id:'member-c',nickname:'C',avatar:'./assets/avatars/c.jpg'},
 {id:'member-ym',nickname:'YM',avatar:'./assets/avatars/ym.jpg'},
 {id:'member-yl',nickname:'YL',avatar:'./assets/avatars/yl.jpg'}
].map(Object.freeze));
export const findMember=id=>familyMembers.find(m=>m.id===id)??null;
