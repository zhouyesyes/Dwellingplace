import { ref, shallowRef, watch, watchEffect, onBeforeUnmount } from 'vue';
import { store } from '../store/index.js';
import { useImage } from './images.js';
import { dominantColor, paletteFromSeed, paletteTokens } from './colorPalette.mjs';
import { appearanceTheme, seasonalTokens } from './seasonTheme.mjs';
export const coverAnalysis = shallowRef(null);
export const appearanceRevision = ref(0);
export const colorPresets = [
  {name:'粉杏',paper:'#fbf6f1',card:'#fffaf6',accent:'#ed8552'},
  {name:'海盐',paper:'#f0f5f5',card:'#f9fcfc',accent:'#59878e'},
  {name:'奶桃',paper:'#faf3f1',card:'#fffafa',accent:'#cf887b'},
  {name:'燕麦',paper:'#f6f4ed',card:'#fffdf7',accent:'#9b8a56'},
];
export function appearanceSettings() { return store.settings.appearance ??= {mode:'fixed',fixed:{...colorPresets[0]}}; }
export function useAppearance() {
  const cover=useImage(()=>store.profile.cover),dark=ref(document.documentElement.dataset.theme==='dark');
  const observer=new MutationObserver(()=>dark.value=document.documentElement.dataset.theme==='dark');
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  watch(cover,async(url,_,onCleanup)=>{
    let cancelled=false;onCleanup(()=>cancelled=true);coverAnalysis.value=null;
    if(!url)return;
    try {
      const img=new Image();img.src=url;await img.decode();if(cancelled)return;
      const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,64,64);
      const data=ctx.getImageData(0,0,64,64).data,seed=dominantColor(data);
      coverAnalysis.value={width:img.width,height:img.height,data,seed};
      const settings=store.settings.appearance;
      if(settings?.mode==='cover'){settings.seed=seed;settings.coverId=store.profile.cover;}
    }catch{ /* 图片未同步完成时沿用现有配色，等图片可读后再计算。 */ }
  },{immediate:true});
  let applied=[],revision=0,lastIntro='';
  watchEffect(()=>{
    const config=store.settings.appearance,isDark=dark.value;
    const fixed=config?.mode==='cover'?paletteFromSeed(coverAnalysis.value?.seed||config.seed):config?.fixed;
    const theme=appearanceTheme(config?.theme);
    const values=seasonalTokens(theme,isDark)||(config?paletteTokens(fixed,isDark):{});
    const root=document.documentElement;
    root.dataset.appearance=theme;
    applied.forEach(key=>{if(!(key in values))root.style.removeProperty(key);});
    Object.entries(values).forEach(([key,value])=>root.style.setProperty(key,value));applied=Object.keys(values);
    // 给下一次启动留一份轻量配色，加载 Vue/IndexedDB 前就能与主题一致。
    const intro={theme};
    for(const [name,isDark] of [['light',false],['dark',true]]){
      const tokens=seasonalTokens(theme,isDark)||paletteTokens(fixed,isDark);
      intro[name]={paper:tokens['--shell-paper'],accent:tokens['--shell-orange'],line:tokens['--shell-line']};
    }
    const serialized=JSON.stringify(intro);
    if(serialized!==lastIntro){lastIntro=serialized;try{localStorage.setItem('qisuo-intro-appearance',serialized);}catch{}window.qisuoIntro?.setAppearance(intro);}
    appearanceRevision.value=++revision;
  });
  onBeforeUnmount(()=>{observer.disconnect();delete document.documentElement.dataset.appearance;applied.forEach(key=>document.documentElement.style.removeProperty(key));});
}
