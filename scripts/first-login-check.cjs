// 只使用隔离的浏览器和模拟同步接口。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
(async () => {
  const browser = await chromium.launch();
  const url = process.env.QISUO_TEST_URL || 'http://127.0.0.1:5199/';
  const password = randomBytes(18).toString('hex');
  const token = randomBytes(32).toString('base64url');
  const errors = [];
  try {
    for (const theme of ['light', 'dark', 'pair']) {
      const p = await browser.newPage({viewport:{width:390,height:844}, colorScheme: theme==='dark'?'dark':'light',serviceWorkers:'block'});
      p.on('pageerror', e => errors.push(e.message));
      await p.route('**/.well-known/qisuo-sync', r => r.fulfill({json:{version:1,endpoint:'/sync'}}));
      await p.route('**/sync/**', async r => {
        const req = r.request(), path = new URL(req.url()).pathname;
        if (path === '/sync/login') {
          const body = req.postDataJSON();
          if (body.password !== password) return r.fulfill({status:401,json:{error:{message:'账号或密码不正确'}}});
          return r.fulfill({json:{device:{name:body.name,id:'test'},token}});
        }
        if (req.headers().authorization !== 'Bearer '+token) return r.fulfill({status:401,json:{}});
        if(path === '/sync/changes') return r.fulfill({json:{seq:0,items:[]}});
        return r.fulfill({status:503,json:{}});
      });
      await p.goto(url);
      const dialog = p.getByRole('dialog',{name:'登录栖所'});
      await dialog.waitFor();
      assert.equal(await p.locator('.app-workspace').count(),0);
      await p.screenshot({path:'/tmp/login-'+theme+'.png'});
      if(theme==='pair'){
        await p.getByRole('button',{name:'绑定码',exact:true}).click();
        await p.getByLabel('绑定码',{exact:true}).waitFor();
        await p.getByRole('button',{name:'扫码',exact:true}).click();
        await p.getByRole('button',{name:'开启摄像头'}).waitFor();
      }else{
        if(theme==='dark'){
          await p.getByText('暂时跳过',{exact:true}).click();
        }else{
          await p.reload();await dialog.waitFor();
          await p.getByLabel('账号',{exact:true}).fill('测试账号');
          await p.getByLabel('密码',{exact:true}).fill(password+'x');
          await p.getByText('登录并同步',{exact:true}).click();
          await p.getByRole('alert').waitFor();
          await p.getByLabel('密码',{exact:true}).fill(password);
          await p.getByText('登录并同步',{exact:true}).click();
          await p.getByText('进入栖所',{exact:true}).waitFor();
          await p.getByText('进入栖所',{exact:true}).click();
        }
        await p.locator('.app-workspace').waitFor();
        await p.reload();await p.locator('.app-workspace').waitFor();
        assert.equal(await dialog.count(),0);
      }
      await p.close();
      console.log(theme,'通过');
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
