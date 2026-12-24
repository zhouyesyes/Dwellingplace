import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {createInterface} from 'node:readline';
const data=await mkdtemp(join(tmpdir(),'qisuo-model-data-'));
const oldData=process.env.DATA_DIR;process.env.DATA_DIR=data;
const {runChatTurn}=await import('../deploy/qisuo-server/codex.mjs');
if(oldData===undefined)delete process.env.DATA_DIR;else process.env.DATA_DIR=oldData;
test.after(()=>rm(data,{recursive:true,force:true}));
async function run(t,{model,resume=false,reroute,missingThread=false}={}) {
 const root=await mkdtemp(join(tmpdir(),'qmodel-')),socket=join(root,'worker.sock'),methods=[],reported=[];
 const server=createServer(peer=>{
  const lines=createInterface({input:peer});peer.on('close',()=>lines.close());
  const send=m=>peer.write(JSON.stringify(m)+'\n');let retried=false;
  lines.on('line',raw=>{
   const m=JSON.parse(raw);if(!m.method)return;methods.push(m.method);
   if(m.method==='initialize')send({id:m.id,result:{}});
   if(['thread/start','thread/resume'].includes(m.method)){
    if(missingThread&&!retried){retried=true;send({id:m.id,error:{message:'unknown thread'}});return;}
    send({id:m.id,result:{thread:{id:'test-thread'},...(model===undefined?{}:{model})}});
   }
   if(m.method==='turn/start'){
    send({id:m.id,result:{turn:{id:'test-turn'}}});
    send({method:'model/rerouted',params:{threadId:'different-thread',toModel:'wrong-model'}});
    if(reroute)send({method:'model/rerouted',params:{threadId:'test-thread',turnId:'test-turn',toModel:reroute}});
    send({method:'item/completed',params:{threadId:'test-thread',item:{type:'agentMessage',text:'回答'}}});
    send({method:'thread/tokenUsage/updated',params:{threadId:'test-thread',tokenUsage:{last:{inputTokens:12,outputTokens:3}}}});
    send({method:'turn/completed',params:{threadId:'test-thread',turn:{id:'test-turn',status:'completed'}}});
   }
  });
 });
 await new Promise(resolve=>server.listen(socket,resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});});
 const value=await runChatTurn({cwd:root,env:{},worker:{path:socket,extraWorkspaces:[],shots:''},prompt:'测试',followup:'测试',attachments:[],fileText:'',threadId:resume?'test-thread':undefined,signal:new AbortController().signal,progress:()=>{},onText:()=>{},onModel:m=>reported.push(m),timeout:3000});
 return {value,methods,reported};
}
test('新会话真实型号进入即时回调和最终结果，保留正文和用量',async t=>{
 const {value,reported}=await run(t,{model:'actual-codex-model'});assert.equal(value.model,'actual-codex-model');assert.deepEqual(reported,['actual-codex-model']);assert.equal(value.text,'回答');assert.equal(value.usage.input,12);
});
test('续接和失效会话重建使用回执型号，模型转向后更新',async t=>{
 const {value,methods,reported}=await run(t,{model:'first-model',resume:true,missingThread:true,reroute:'second-model'});assert(methods.includes('thread/resume'));assert(methods.includes('thread/start'));assert.equal(value.model,'second-model');assert.deepEqual(reported,['first-model','second-model']);
});
test('缺型号或非法字段时不以Codex或Chat配置填充',async t=>{
 for(const model of [undefined,{name:'guess'},'secret\nwrong','x'.repeat(121)]){const {value,reported}=await run(t,{model});assert.equal(value.model,'');assert.deepEqual(reported,[]);}
});
