// 两个隔离浏览器设备 + 临时目录真实鉴权服务，只连接回环地址。
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path'), http=require('node:http'), crypto=require('node:crypto');
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qisuo-binding-ui-'));
  process.env.DATA_DIR=dir;
  const master=crypto.randomBytes(32).toString('base64url');
  const {createDeviceSync}=await import('../deploy/qisuo-server/devices.mjs');
  const {handleSync}=await import('../deploy/qisuo-server/sync.mjs');
  let serverOffset=0;
  const service=createDeviceSync({dir,masterMatches:t=>t===master,now:()=>Date.now()+serverOffset});
  const server=http.createServer((req,res)=>{
    const u=new URL(req.url,'http://local');
    const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Expose-Headers':'*'};
    if(u.pathname==='/.well-known/qisuo-sync'){res.writeHead(200,{'Content-Type':'application/json',...cors});return res.end(JSON.stringify({version:1,endpoint:'/sync'}));}
    if(u.pathname.startsWith(`/p/${master}/sync/`)){
      if(!service.legacyAllowed()){res.writeHead(401,cors);return res.end('{}');}
      return handleSync(req,res,u.pathname.slice(`/p/${master}/sync`.length),u.searchParams,cors);
    }
    return service.handle(req,res,u.pathname.slice(5),u.searchParams,cors);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const backend=`http://127.0.0.1:${server.address().port}`;
  const front=process.env.QISUO_TEST_URL||'http://127.0.0.1:5199';
  const browser=await chromium.launch();
  const errors=[], legacyRequests=[];
  const contexts=[];
  const makePage=async(firstLogin=false)=>{
    const context=await browser.newContext({viewport:{width:390,height:844}});contexts.push(context);
    const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/p/'))legacyRequests.push(true);});
    await p.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(u.hostname!=='127.0.0.1'&&u.hostname!=='localhost')return route.abort();
      if(u.origin===new URL(front).origin&&(u.pathname==='/.well-known/qisuo-sync'||u.pathname.startsWith('/sync/')||u.pathname.startsWith('/p/'))){
        const response=await route.fetch({url:backend+u.pathname+u.search});
        return route.fulfill({response});
      }
      return route.continue();
    });
    await p.goto(front);
    if (!firstLogin) await p.getByText('暂时跳过',{exact:true}).click();
    return p;
  };
  const until=async fn=>{const end=Date.now()+15000;while(!await fn()){if(Date.now()>end)throw Error('等待设备同步超时');await new Promise(r=>setTimeout(r,50));}};
  try{
    const old=[{id:'kept',text:'原来云端的聊天',ts:1}];
    assert((await fetch(backend+`/p/${master}/sync/item?k=msgs:kept&base=0`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(old)})).ok);
    const a=await makePage();
    // 已配置设备自动迁移，保留本地内容和云端 rev。
    await a.evaluate(async ({front,master})=>{
      const db=await import('/node_modules/.vite/deps/idb-keyval.js');
      await db.set('note:local','旧设备离线内容');
      await db.set('sync:conf',{url:front+'/p/'+master+'/sync'});
      await db.set('sync:dirty',['note:local']);
      await (await import('/src/lib/sync.js')).startSync();
    },{front,master});
    const first=await a.evaluate(async()=>{const c=await(await import('/node_modules/.vite/deps/idb-keyval.js')).get('sync:conf');return {id:c.device?.id,url:c.url,hasToken:!!c.device?.token};});
    assert(first.hasToken);assert.equal(first.url,front+'/sync');
    assert.equal(await a.evaluate(async()=>(await import('/src/lib/kv.js')).get('note:local')),'旧设备离线内容');
    assert.equal((await a.evaluate(async()=>(await import('/src/lib/kv.js')).get('msgs:kept')))[0].text,'原来云端的聊天');
    await a.goto(front+'/#/settings/sync');
    await a.locator('.account summary').click();
    const password=crypto.randomBytes(18).toString('hex');
    await a.getByRole('button',{name:'设置账号和密码'}).click();
    await a.getByLabel('账号',{exact:true}).fill('小屋');
    await a.getByLabel('新密码',{exact:true}).fill(password);
    await a.getByLabel('确认新密码').fill(password);
    await a.getByRole('button',{name:'保存账号'}).click();
    await a.getByText('小屋',{exact:true}).waitFor();
    assert.equal(await a.locator('.recovery a').getAttribute('href'),front+'/');
    await a.locator('.devices summary').click();
    await a.getByRole('button',{name:'添加设备',exact:true}).click();
    const output=a.getByLabel('一次性绑定码');await output.waitFor();const code=await output.innerText();
    const b=await makePage(!!process.env.QISUO_ACCOUNT_CHECK);
    await b.evaluate(async()=>{await(await import('/src/lib/kv.js')).set('note:new','新设备离线内容');});
    if(process.env.QISUO_ACCOUNT_CHECK){
      await b.getByText('设备名称（选填）',{exact:true}).click();
      assert.equal(await b.getByLabel('数据服务器地址').count(),0);
      await b.getByLabel('设备名称').fill('我的平板');
    }else{
      await b.goto(front+'/#/settings/sync');
      await b.getByText('打开登录卡片',{exact:true}).click();
      await b.getByText('设备名称（选填）',{exact:true}).click();
      await b.getByLabel('设备名称').fill('我的平板');
      await b.getByRole('button',{name:process.env.QISUO_QR_CHECK?'扫码':'绑定码',exact:true}).click();
    }
    if(process.env.QISUO_ACCOUNT_CHECK){
      await b.getByLabel('账号',{exact:true}).fill('小屋');
      await b.getByLabel('密码',{exact:true}).fill(password+'x');
      await b.getByRole('button',{name:'登录并同步'}).click();
      await b.getByText('账号或密码不正确',{exact:true}).waitFor();
      assert.equal(await b.evaluate(async()=>(await import('/node_modules/.vite/deps/idb-keyval.js')).get('sync:conf')),undefined);
      // 让读取交错返回，验证首次同步能并发且保留每一项。
      const token=await a.evaluate(async()=>(await import('/node_modules/.vite/deps/idb-keyval.js')).get('sync:conf').then(c=>c.device.token));
      for(let i=0;i<40;i++)assert((await fetch(backend+'/sync/item?k=note:batch'+i+'&base=0',{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(i)})).ok);
      let active=0,peak=0;
      await b.route('**/sync/item?*',async route=>{
        const u=new URL(route.request().url());
        if(!u.searchParams.get('k').startsWith('note:batch'))return route.fallback();
        peak=Math.max(peak,++active);
        await new Promise(r=>setTimeout(r,80));
        active--;await route.fallback();
      });
      await b.getByLabel('密码',{exact:true}).fill(password);
      await b.getByRole('button',{name:'登录并同步'}).click();
      await b.getByLabel('同步进度').waitFor();
      await until(()=>b.evaluate(async()=>(await import('/src/lib/kv.js')).get('note:batch39').then(v=>v===39)));
      assert(peak>1&&peak<=4);
      assert(await b.evaluate(async secret=>{
        const db=await import('/node_modules/.vite/deps/idb-keyval.js');
        return !JSON.stringify(await db.get('sync:conf')).includes(secret) &&
          (await Promise.all(Array.from({length:40},(_,i)=>db.get('note:batch'+i)))).every((v,i)=>v===i);
      },password));
      await b.locator('.app-workspace').waitFor();
      await b.goto(front+'/#/settings/sync');
      console.log('通过：密码登录、错误密码不绑定、同时下载峰值',peak,'项、40 项全部落盘');
    }else if(process.env.QISUO_QR_CHECK){
      let redeems=0,external=0;
      b.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/sync/redeem')redeems++;if(u.hostname==='untrusted.example')external++;});
      const open=()=>b.getByRole('button',{name:'扫码或识别二维码图片',exact:true}).click();
      const file=(buffer,type='image/png')=>b.getByLabel('选择二维码图片').setInputFiles({name:'fixture.png',mimeType:type,buffer});
      const pngFor=async text=>Buffer.from(await b.evaluate(async text=>{
        const {qrSvg}=await import('/src/lib/bindingQr.js');const img=new Image();img.src='data:image/svg+xml,'+encodeURIComponent(qrSvg(text));await img.decode();
        const c=document.createElement('canvas');c.width=c.height=390;c.getContext('2d').drawImage(img,0,0,390,390);return c.toDataURL('image/png').split(',')[1];
      },text),'base64');
      const original=await a.locator('.binding-qr').screenshot();
      await b.evaluate(()=>{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{throw Object.assign(new Error(),{name:'NotAllowedError'});}});});
      await b.getByRole('button',{name:'开启摄像头',exact:true}).click();await b.getByRole('alert').filter({hasText:'授权'}).waitFor();
      await file(Buffer.from('bad'),'text/plain');await b.getByRole('alert').filter({hasText:'请选择'}).waitFor();
      await file(Buffer.from('bad'));await b.getByRole('alert').filter({hasText:'图片无法读取'}).waitFor();
      const payload={type:'qisuo-device',v:1,code,origin:front};
      await file(await pngFor(JSON.stringify({...payload,v:2})));await b.getByRole('alert').filter({hasText:'协议'}).waitFor();
      await file(await pngFor(JSON.stringify({...payload,origin:'http://untrusted.example'})));await b.getByRole('alert').filter({hasText:'HTTPS'}).waitFor();
      await file(await pngFor(JSON.stringify({...payload,origin:'https://untrusted.example'})));
      await b.getByRole('region',{name:'确认二维码服务器'}).waitFor();assert.equal(redeems,0);assert.equal(external,0);
      assert((await b.getByRole('region',{name:'确认二维码服务器'}).innerText()).includes('https://untrusted.example'));
      await b.getByRole('button',{name:'取消二维码绑定',exact:true}).click();assert.equal(await b.getByRole('region',{name:'确认二维码服务器'}).count(),0);
      // 真实 Canvas MediaStream 走 video/jsqr 实时解码；不访问真实摄像头。
      await b.evaluate(async png=>{
        const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
        window.fixtureCanvas=document.createElement('canvas');const c=window.fixtureCanvas;c.width=c.height=390;c.getContext('2d').drawImage(img,0,0,390,390);
        window.fixtureStream=c.captureStream(5);Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>window.fixtureStream});
      },original.toString('base64'));
      await open();await b.getByRole('button',{name:'开启摄像头',exact:true}).click();
      await b.getByRole('region',{name:'确认二维码服务器'}).waitFor();
      assert(await b.evaluate(()=>window.fixtureStream.getTracks().every(t=>t.readyState==='ended')));assert.equal(redeems,0);
      await b.getByRole('button',{name:'取消二维码绑定',exact:true}).click();
      // 关闭仍在扫描的界面也必须释放全部 tracks。
      await b.evaluate(()=>{window.fixtureCanvas.getContext('2d').fillStyle='white';window.fixtureCanvas.getContext('2d').fillRect(0,0,390,390);window.fixtureStream=window.fixtureCanvas.captureStream(5);});
      await open();await b.getByRole('button',{name:'开启摄像头',exact:true}).click();
      await until(()=>b.evaluate(()=>!!document.querySelector('video')?.srcObject));
      await b.getByRole('button',{name:'关闭扫码界面'}).click();
      assert(await b.evaluate(()=>window.fixtureStream.getTracks().every(t=>t.readyState==='ended')));
      await open();
      const blank=await b.evaluate(()=>window.fixtureCanvas.toDataURL('image/png').split(',')[1]);
      await file(Buffer.from(blank,'base64'));await b.getByRole('alert').filter({hasText:'没有识别到'}).waitFor();
      await file(original);await b.getByRole('region',{name:'确认二维码服务器'}).waitFor();assert.equal(redeems,0);
      for(const theme of ['light','dark']){await b.evaluate(t=>document.documentElement.dataset.theme=t,theme);await b.waitForTimeout(220);await b.screenshot({path:`/tmp/device-qr-confirm-${theme}.png`,fullPage:true,animations:'disabled'});}
      serverOffset=360000;
      await b.getByRole('button',{name:'确认此服务器并绑定',exact:true}).click();
      await b.getByRole('alert').filter({hasText:'过期'}).waitFor();assert.equal(redeems,1);
      assert(!await b.evaluate(async()=>(await import('/node_modules/.vite/deps/idb-keyval.js')).get('sync:conf')));
      serverOffset=0;await a.getByRole('button',{name:'重新生成绑定码',exact:true}).click();
      await until(async()=>await output.innerText()!==code);
      const fresh=await a.locator('.binding-qr').screenshot();
      await open();await file(fresh);await b.getByRole('region',{name:'确认二维码服务器'}).waitFor();assert.equal(redeems,1);
      await b.getByRole('button',{name:'确认此服务器并绑定',exact:true}).click();
      await b.locator('.devices summary').waitFor();assert.equal(redeems,2);assert.equal(external,0);
      console.log('通过：实际二维码图片和相机实时识别、拒绝授权/坏图/非法协议/不安全 origin、跨源仅展示确认、关闭 tracks、过期失败保留、确认后复用兑换接口');
    }else{
      await b.getByLabel('绑定码',{exact:true}).fill(code);
      await b.getByRole('button',{name:'登录并同步',exact:true}).click();
    }
    await b.locator('.devices summary').waitFor();
    await until(()=>b.evaluate(async()=>(await import('/src/lib/kv.js')).get('msgs:kept').then(v=>v?.[0]?.text==='原来云端的聊天')));
    assert.equal(await b.evaluate(async()=>(await import('/src/lib/kv.js')).get('note:new')),'新设备离线内容');
    const confs=await Promise.all([a,b].map(p=>p.evaluate(async()=>{const c=await(await import('/node_modules/.vite/deps/idb-keyval.js')).get('sync:conf');return {token:c.device.token,id:c.device.id};})));
    assert(confs[0].token!==confs[1].token);
    for(const p of [a,b])assert(!p.url().includes(master));
    await a.getByRole('button',{name:'收起',exact:true}).click();
    await a.getByRole('button',{name:'刷新',exact:true}).click();
    await a.locator('.device b').filter({hasText:'我的平板'}).waitFor();
    await a.locator(".devices summary").click();
    for(const theme of ['light','dark']){await a.evaluate(t=>document.documentElement.dataset.theme=t,theme);await a.waitForTimeout(220);await a.screenshot({path:`/tmp/device-sync-${theme}.png`,fullPage:true,animations:'disabled'});}
    await a.setViewportSize({width:820,height:1180});await a.screenshot({path:'/tmp/device-sync-tablet.png',fullPage:true});
    // UI 撤销另一台，原设备仍能读，新设备无法同步，也不能从旧 API 配置绕回主口令。
    await a.locator(".devices summary").click();
    a.once('dialog',d=>d.accept());
    await a.locator('.device').filter({hasText:'我的平板'}).getByRole('button',{name:'撤销'}).click();
    await until(()=>a.locator('.device').filter({hasText:'我的平板'}).innerText().then(s=>s.includes('已撤销')));
    await b.evaluate(async()=>{await(await import('/src/lib/sync.js')).syncNow();});
    assert(await b.evaluate(async()=>(await import('/src/lib/sync.js')).syncState.revoked));
    assert.equal(await b.evaluate(async()=>(await import('/src/lib/kv.js')).get('note:new')),'新设备离线内容');
    // 普通备份、同步状态都不能包含新设备凭证。
    const backup=await a.evaluate(async()=>JSON.parse(await(await(await import('/src/lib/backup.js')).exportAll()).text()));
    assert(!Object.keys(backup.data).some(k=>k.startsWith('sync:')));
    assert(!JSON.stringify(backup).includes(confs[0].token));
    assert(!await a.evaluate(async token=>JSON.stringify((await import('/src/lib/sync.js')).syncState).includes(token),confs[0].token));
    // 另一台仍持有旧配置的设备不会重新引导、不会删除本地内容。
    const c=await makePage();
    await c.evaluate(async({front,master})=>{const db=await import('/node_modules/.vite/deps/idb-keyval.js');await db.set('note:keep','旧设备保留');await db.set('sync:conf',{url:front+'/p/'+master+'/sync'});await(await import('/src/lib/sync.js')).startSync();},{front,master});
    assert.equal(await c.evaluate(async()=>(await import('/src/lib/kv.js')).get('note:keep')),'旧设备保留');
    assert(await c.evaluate(async()=>(await import('/src/lib/sync.js')).syncState.error.includes('绑定码')));
    // 协议探测失败不得降级请求带主口令的旧 URL。
    await c.route('**/.well-known/qisuo-sync',r=>r.fulfill({status:503,json:{error:{message:'暂时离线'}}}));
    await c.evaluate(async()=>{await(await import('/src/lib/sync.js')).startSync();});
    assert.equal(await c.evaluate(async()=>(await import('/src/lib/kv.js')).get('note:keep')),'旧设备保留');
    assert.equal(legacyRequests.length,0);
    assert.deepEqual(errors,[]);
    console.log('通过：旧配置自动迁移、双设备绑定同一云端、各自独立凭证、离线内容保留、界面撤销、旧配置不可绕过、备份排除凭证、手机浅深色和平板截图');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
