/* 开场独立于 Vue 启动；上次配色先画出来，应用就绪后再完成淡出。 */
(() => {
  const root=document.documentElement,host=document.getElementById('qisuo-intro');
  if(!host)return;
  const canvas=host.querySelector('canvas'),ctx=canvas.getContext('2d');
  if(!ctx){host.remove();return;}
  const scriptUrl=document.currentScript.src;
  let appearance,started=performance.now(),ready=false,finished=false,fadeAt=null,raf;
  let assetDeadline=0,assetsStarted=false;
  try{appearance=JSON.parse(localStorage.getItem('qisuo-intro-appearance'));}catch{}
  const fallback={theme:'default',light:{paper:'#fbf6f1',accent:'#ed8552',line:'#eddfd6'},dark:{paper:'#272321',accent:'#ffad7d',line:'#4a3c35'}};
  const valid=c=>/^#[0-9a-f]{6}$/i.test(c||'');
  const normalize=a=>({theme:a?.theme==='christmas'?'christmas':'default',...Object.fromEntries(['light','dark'].map(k=>[k,Object.fromEntries(['paper','accent','line'].map(n=>[n,valid(a?.[k]?.[n])?a[k][n]:fallback[k][n]]))]))});
  appearance=normalize(appearance);
  host.style.background=appearance[root.dataset.theme==='dark'?'dark':'light'].paper;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tree=new Image(),greeting=new Image();
  function assets(){if(assetsStarted||appearance.theme!=='christmas')return;assetsStarted=true;assetDeadline=performance.now()+2200;tree.src=new URL('intro/tree.webp',scriptUrl);greeting.src=new URL('intro/greeting.webp',scriptUrl);}
  const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>1-Math.pow(1-clamp(x),3),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
  function stroke(points,color,width=2,p=1){if(points.length<2)return;ctx.beginPath();const lengths=[0];for(let i=1;i<points.length;i++)lengths[i]=lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);const limit=lengths.at(-1)*clamp(p);ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++){if(lengths[i]<=limit)ctx.lineTo(...points[i]);else{const r=(limit-lengths[i-1])/(lengths[i]-lengths[i-1]);ctx.lineTo(points[i-1][0]+(points[i][0]-points[i-1][0])*r,points[i-1][1]+(points[i][1]-points[i-1][1])*r);break}}ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();}
  function star(x,y,r,rotation,color){ctx.save();ctx.translate(x,y);ctx.rotate(rotation);for(let a=0;a<3;a++){ctx.save();ctx.rotate(a*Math.PI/3);stroke([[0,-r],[-.35,-r*.4],[.2,r*.45],[0,r]],color,3.2);ctx.restore()}ctx.restore();}
  function dot(x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,r,r*.96,-.06,0,Math.PI*2);ctx.fill();}
  const thread=Array.from({length:141},(_,i)=>[-70+i,Math.sin((-70+i)/23)*7]);
  const wire=document.createElementNS('http://www.w3.org/2000/svg','path');wire.setAttribute('d','M 10 146 C -13 134 -27 112 -11 94 C 3 78 59 80 61 57 C 65 37 -62 58 -57 26 C -55 5 44 24 36 -8 C 31 -29 -28 -7 -27 -38 C -27 -58 19 -43 14 -66 C 10 -82 -13 -84 -9 -105 C -6 -119 11 -123 5 -139');
  const length=wire.getTotalLength(),wireSamples=Array.from({length:Math.ceil(length/1.4)},(_,i)=>{const p=wire.getPointAtLength(i*1.4);return[p.x,p.y]}),bulbs=[.25,.34,.44,.53,.64,.74,.84,.92].map(f=>({f,p:wire.getPointAtLength(length*f)}));
  function standard(t,colors){const p=clamp((t-.3)/2.1),gather=smooth((t-2.65)/.5);ctx.save();ctx.globalAlpha*=1-gather;stroke(thread,colors.line,1.5);stroke(thread,colors.accent,2,p);[-42,0,42].forEach(x=>{ctx.save();ctx.globalAlpha*=.14+.86*ease((p-(x+70)/140)/.1);dot(x*(1-gather),Math.sin(x/23)*7*(1-gather),3.1,colors.accent);ctx.restore()});if(p<1)dot(-70+p*140,Math.sin((-70+p*140)/23)*7,3.2,colors.accent);ctx.restore();ctx.save();ctx.globalAlpha*=gather;star(0,0,11*ease((t-2.6)/.45),Math.PI/3*(1-gather),colors.accent);ctx.restore();}
  function christmas(t,dark,colors){
    if(!tree.complete||!tree.naturalWidth){standard(t,colors);return;}
    ctx.translate(0,20);ctx.drawImage(tree,-103,-103,206,206);
    const progress=clamp((t-.45)/2.15),points=wireSamples.slice(0,Math.ceil(length*progress/1.4)),tip=wire.getPointAtLength(length*progress);points.push([tip.x,tip.y]);stroke(points,dark?'#875f54':'#927568',2.3);stroke(points,dark?'#d98a79':'#c27b69',1.35);
    for(const {f,p} of bulbs){const on=ease((progress-f)/.055);if(!on)continue;ctx.save();ctx.globalAlpha*=on;if(dark){const glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,9);glow.addColorStop(0,'#f2df9d75');glow.addColorStop(1,'#f2df9d00');ctx.fillStyle=glow;ctx.fillRect(p.x-9,p.y-9,18,18)}dot(p.x,p.y,2.7,'#f2dfa1');ctx.restore()}
    const spin=1-Math.pow(1-clamp((t-.2)/2.55),2);star(0,-92,10,Math.PI*2*spin,dark?'#f0cf85':'#e6a36c');
    ctx.save();ctx.globalAlpha*=ease((t-2.85)/.55);if(greeting.complete&&greeting.naturalWidth)ctx.drawImage(greeting,-98,-208,196,66);ctx.restore();
  }
  function end(){if(finished)return;finished=true;cancelAnimationFrame(raf);removeEventListener('resize',resize);host.remove();document.getElementById('app')?.removeAttribute('aria-busy');}
  function resize(){const d=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(innerWidth*d);canvas.height=Math.round(innerHeight*d);}
  function draw(now){if(finished)return;const dark=root.dataset.theme==='dark',colors=appearance[dark?'dark':'light'],seasonal=appearance.theme==='christmas';host.style.background=colors.paper;
    const waiting=seasonal&&assetsStarted&&(!tree.complete||!greeting.complete)&&now<assetDeadline;
    if(waiting)started=now;
    const elapsed=(now-started)/1000,t=reduced?3.5:elapsed,min=reduced?.15:seasonal?4.1:3.4;
    if(ready&&elapsed>=min&&!waiting&&fadeAt===null)fadeAt=now;
    const out=fadeAt===null?0:clamp((now-fadeAt)/(reduced?80:450));
    host.style.opacity=String(1-out);if(out>=1){end();return;}
    const d=Math.min(devicePixelRatio||1,2);ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,innerWidth,innerHeight);ctx.translate(innerWidth/2,innerHeight/2);const scale=Math.min(1,innerWidth/320,innerHeight/440);ctx.scale(scale,scale);ctx.globalAlpha=ease(t/.35);
    if(!waiting){if(seasonal)christmas(t,dark,colors);else standard(t,colors)}
    raf=requestAnimationFrame(draw);
  }
  window.qisuoIntro={setAppearance(value){const next=normalize(value);if(next.theme!==appearance.theme){started=performance.now();fadeAt=null}appearance=next;assets()},ready(){ready=true},dismiss:end};
  addEventListener('resize',resize);resize();assets();raf=requestAnimationFrame(draw);
  // 脚本出错也不把原页面永远挡住。
  addEventListener('error',()=>{if(ready)end()},{once:true});
})();
