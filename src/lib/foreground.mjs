// 显式选择优先；旧配置没有这一项时跟随主题，默认花瓣、圣诞雪花。
export function foregroundKind(settings) {
  if (['petals','snow','none'].includes(settings.foreground)) return settings.foreground;
  return settings.appearance?.theme === 'christmas' ? 'snow' : 'petals';
}
