import { computed } from 'vue';
import { store } from '../store/index.js';
export function webLyricsConfig(){
 if(!store.settings.webLyrics||typeof store.settings.webLyrics!=='object'||Array.isArray(store.settings.webLyrics))store.settings.webLyrics={enabled:false,width:300,position:{x:.5,y:.8}};
 return store.settings.webLyrics;
}
export const webLyricsOpen=computed({get:()=>store.settings.webLyrics?.enabled===true,set:value=>{webLyricsConfig().enabled=!!value;}});
export const toggleWebLyrics=()=>{webLyricsOpen.value=!webLyricsOpen.value;};
