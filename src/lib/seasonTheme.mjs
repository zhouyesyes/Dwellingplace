import { paletteTokens } from './colorPalette.mjs';
export const appearanceThemes = [
  {id:'default',name:'默认',note:'熟悉的粉杏与日常'},
  {id:'christmas',name:'圣诞',note:'松枝、莓果与温暖冬日'},
];
export const appearanceTheme = value => value === 'christmas' ? 'christmas' : 'default';
export function seasonalTokens(theme, dark = false) {
  if (appearanceTheme(theme) !== 'christmas') return null;
  const base = dark ? {paper:'#18241f',card:'#23342c',accent:'#e3a394'} : {paper:'#faf7ef',card:'#fffdf6',accent:'#a54f45'};
  return {...paletteTokens(base),
    '--shell-ink':dark?'#eee9db':'#3c493f','--text':dark?'#eee9db':'#3c493f',
    '--shell-pink':dark?'#263a30':'#e9eee2','--shell-peach':dark?'#3d342b':'#f2e5ce',
    '--holiday-green':dark?'#b3c9ad':'#40644d','--holiday-gold':dark?'#ddc18a':'#96733d',
    '--green':dark?'#2e4538':'#dfebdb','--pink':dark?'#49332f':'#f3e1d9',
    '--yellow':dark?'#493f2b':'#f3e8ca',
  };
}
