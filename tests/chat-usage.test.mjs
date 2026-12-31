import test from "node:test";
import assert from "node:assert/strict";
import { calendarDays, replyCounter } from "../src/lib/chatUsage.js";

test("只统计连续十四个本地自然日，跨年不补旧日期",()=>{
  const dates=calendarDays(new Date(2027,0,3));
  assert.equal(dates.length,14);
  assert.equal(dates.at(-1),"2026-12-21");
});
test("按回复去重，工具往返只算一轮，Codex 读取回执型号",()=>{
  const ts = new Date(2026,11,31,12).getTime();
  const counter=replyCounter(calendarDays(new Date(ts)));
  const msg={ts,from:"ai",model:"Codex",actualModel:"6.3",rounds:3,usage:{input:10,output:4}};
  counter.add([{...msg,id:"a"},{...msg,id:"b"},{...msg,id:"c",wakeId:"w"},{...msg,id:"d",error:true},{...msg,id:"e",pending:true},{...msg,id:"f",ts:new Date(2026,11,14).getTime()}]);
  counter.add([{...msg,id:"a"},{...msg,id:"g",actualModel:null}]);
  const [day]=counter.rows();
  assert.equal(day.count,3);
  assert.deepEqual(day.models[0],{key:"Codex · 6.3",count:2,input:20,output:8});
  assert.equal(day.models[1].key,"Codex · 型号未记录");
});
