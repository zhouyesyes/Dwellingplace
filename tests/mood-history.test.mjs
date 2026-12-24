import test from 'node:test';
import assert from 'node:assert/strict';
import {writeMood,currentMood,moodTimelineEntries} from '../src/lib/moodHistoryCore.mjs';
const day='2026-12-24',who='main';
const entry=(key,ts,date=day)=>({id:`${date}:${who}`,who,date,key,text:key,ts,cleared:false,eventId:`event-${ts}`});
test('旧快照保留，真实变化逐条保存；重复状态不伪造时间',()=>{
 const old=entry('sunny',1);delete old.eventId;const moods=[old],history=[];
 assert.equal(moodTimelineEntries(moods,history,who).length,1);
 writeMood(moods,history,entry('rain',2));writeMood(moods,history,entry('night',3));
 const repeated=writeMood(moods,history,entry('night',4));
 assert.equal(repeated.ts,3);assert.equal(history.length,3);
 assert.deepEqual(moodTimelineEntries(moods,history,who).map(x=>x.key),['night','rain','sunny']);
 assert.equal(history[0].ts,1);assert.equal(history[0].snapshot,true);
});
test('清除保留时间轴，不复活昨天的心情',()=>{
 const moods=[],history=[];
 writeMood(moods,history,entry('sunny',1,'2026-12-23'));writeMood(moods,history,entry('rain',2));
 writeMood(moods,history,{...entry(null,3),text:'',cleared:true});
 assert.equal(currentMood(moods,who,day),null);
 assert.equal(moodTimelineEntries(moods,history,who).length,3);
 assert.equal(moodTimelineEntries(moods,history,who)[0].cleared,true);
});
test('补记旧日期和未来记录不覆盖此刻，角色隔离',()=>{
 const moods=[],history=[];
 writeMood(moods,history,entry('night',2));writeMood(moods,history,entry('rain',5,'2026-12-23'));writeMood(moods,history,entry('sunny',6,'2026-12-25'));
 moods.push({...entry('bottle',7),who:'crab',id:`${day}:crab`});
 assert.equal(currentMood(moods,who,day).key,'night');
 assert.equal(moodTimelineEntries(moods,history,who).length,3);
 assert.equal(moodTimelineEntries(moods,history,'crab').length,1);
});
test('缺时间的旧记录不补造时间，快照ID确定且同步副本去重',()=>{
 const old=entry('sunny',0);delete old.eventId;
 const first=moodTimelineEntries([old],[],who)[0];
 const again=moodTimelineEntries([old],[first,{...first}],who);
 assert.equal(first.ts,0);assert.equal(again.length,1);assert.equal(again[0].id,first.id);
});
