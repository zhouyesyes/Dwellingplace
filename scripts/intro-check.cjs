// 在手机画布上按帧推进，模拟图片迟到和主线程短暂停顿，不依赖网络速度。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async()=>{
  const browser=await chromium.launch();
  try {
    const html=fs.readFileSync('dist/index.html','utf8');
    const code=fs.readFileSync('src/intro.js','utf8');
    assert(html.includes(code));
    for(const mode of ['light','dark','reduced','default']){
      const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:mode==='reduced'?'reduce':'no-preference'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      let release;
      const gate=new Promise(resolve=>release=resolve);
      await page.route('https://local.test/**',async r=>{
        const path=new URL(r.request().url()).pathname;
        if(path==='/')return r.fulfill({contentType:'text/html',body:'<div id="qisuo-intro"><canvas></canvas></div><div id="app"></div>'});
        if(mode==='dark')await gate;
        return r.fulfill({path:'public'+path});
      });
      await page.goto('https://local.test/');
      await page.evaluate(mode=>{
        document.documentElement.dataset.theme=mode;
        if(mode!=='default')localStorage.setItem('qisuo-intro-appearance','{"theme":"christmas"}');
        let frame,now=0;
        window.requestAnimationFrame=cb=>{frame=cb;return 1};
        performance.now=()=>now;
        window.tick=(n,ms=20)=>{for(let i=0;i<n;i++)frame(now+=ms)};
        const proto=CanvasRenderingContext2D.prototype;
        const draw=proto.drawImage;
        window.paints=[];
        proto.drawImage=function(img,...args){paints.push([img.src.split('/').pop(),this.globalAlpha]);draw.call(this,img,...args)};
      },mode);
      await page.addScriptTag({content:code});
      if(mode==='dark'){
        await page.evaluate(()=>{tick(60);tick(1,2500)});
        assert.equal(await page.evaluate(()=>paints.length),0);
        release();
      }
      if(mode!=='default')await page.waitForFunction(()=>performance.getEntriesByType('resource').length>=2,null,{polling:50});
      await page.waitForTimeout(100);
      await page.evaluate(()=>tick(1));
      if(mode==='dark')assert.equal(await page.evaluate(()=>paints[0][1]),0);
      if(mode==='light'||mode==='dark'){
        for(const [i,n] of [25,32,38,36,32].entries()){
          await page.evaluate(n=>tick(n),n);
          await page.screenshot({path:'/tmp/intro-'+mode+'-'+i+'.png'});
        }
        assert(await page.evaluate(()=>paints.some(([k,a])=>k==='greeting.webp'&&a>0&&a<1)));
      }
      assert.equal(await page.locator('#qisuo-intro').count(),1);
      await page.evaluate(()=>{qisuoIntro.ready();tick(12)});
      if(mode==='reduced')assert.equal(await page.locator('#qisuo-intro').count(),0);
      await page.evaluate(()=>tick(250));
      assert.equal(await page.locator('#qisuo-intro').count(),0);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(mode,'通过');
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
