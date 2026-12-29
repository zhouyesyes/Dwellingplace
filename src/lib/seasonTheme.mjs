import { paletteTokens } from './colorPalette.mjs';
export const appearanceThemes = [
  {id:'default',name:'默认',note:'熟悉的粉杏与日常'},
  {id:'christmas',name:'圣诞',note:'松枝、莓果与温暖冬日'},
];
export const appearanceTheme = value => value === 'christmas' ? 'christmas' : 'default';
export function seasonalTokens(theme, dark = false) {
  if (appearanceTheme(theme) !== 'christmas') return null;
  const base = dark ? {paper:'#18281f',card:'#243a2e',accent:'#efa394'} : {paper:'#fbf8f0',card:'#fffdf7',accent:'#b3483e'};
  return {...paletteTokens(base),
    '--shell-ink':dark?'#eee9dc':'#344b3d','--text':dark?'#eee9dc':'#344b3d',
    '--shell-pink':dark?'#2b4434':'#e8eee1','--shell-peach':dark?'#4a332c':'#f3e3d8',
    '--holiday-green':dark?'#b7d1b8':'#38634b','--holiday-gold':dark?'#ddc18a':'#96733d',
    '--green':dark?'#2e4538':'#dfebdb','--pink':dark?'#49332f':'#f3e1d9',
    '--yellow':dark?'#493f2b':'#f3e8ca',
    '--holiday-chat':dark?'#683d40':'#e2eadc','--holiday-chat-alt':dark?'#5e3539':'#f2e1da',
    '--holiday-chat-line':dark?'#86575a':'#ccd9c5',
  };
}

// 同屏不同入口使用不同图案，不循环复用；同一功能在别处仍沿用同一枚。
export const seasonalMarkers = Object.freeze({
 'Shared spaces':1,'Chat settings':3,
 Home:14,Preferences:17,
 Library:9,'Co-writing':0,Workbench:5,Days:6,Memory:7,Letters:8,Mailbox:12,Settings:14,
 Persona:10,Summary:11,Stickers:2,'Voice & drawing':4,'Wake-up':16,'Switch conversation':15,'Desktop pet':13,
});
