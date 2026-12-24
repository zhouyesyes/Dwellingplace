// 日历继续按天保存最新心情；时间轴保存真实变化，旧数据只展示保留下来的快照。
export const moodSnapshotId=m=>`mood-snapshot:${m.id}:${Number(m.ts)||0}:${m.cleared?'clear':m.key}:${m.text||''}`;
const sameMood=(a,b)=>a.who===b.who && a.date===b.date && (Number(a.ts)||0)===(Number(b.ts)||0) && !!a.cleared===!!b.cleared && a.key===b.key && (a.text||'')===(b.text||'');
export function retainMoodSnapshot(history,mood) {
 if(!mood || history.some(x=>sameMood(x,mood)))return;
 history.push({...mood,id:moodSnapshotId(mood),snapshot:true});
}
export function writeMood(moods,history,next) {
 const i=moods.findIndex(x=>x.id===next.id),old=moods[i];
 if(old && !!old.cleared===!!next.cleared && old.key===next.key && (old.text||'')===(next.text||''))return old;
 retainMoodSnapshot(history,old);
 const event={...next,id:next.eventId};delete event.eventId;
 const current={...next};delete current.eventId;
 history.push(event);if(i<0)moods.push(current);else moods.splice(i,1,current);
 return current;
}
export function currentMood(moods,who,today) {
 const last=moods.filter(m=>m.who===who && m.date<=today).sort((a,b)=>b.date.localeCompare(a.date)||(Number(b.ts)||0)-(Number(a.ts)||0))[0];
 return last && !last.cleared ? last : null;
}
export function moodTimelineEntries(moods,history,who) {
 const out=history.filter(x=>x.who===who).map(x=>({...x}));
 for(const mood of moods.filter(x=>x.who===who))retainMoodSnapshot(out,mood);
 const ids=new Map();for(const entry of out)if(!ids.has(entry.id))ids.set(entry.id,entry);
 return [...ids.values()].sort((a,b)=>b.date.localeCompare(a.date)||(Number(b.ts)||0)-(Number(a.ts)||0)||a.id.localeCompare(b.id));
}
