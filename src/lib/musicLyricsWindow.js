// 跨 App 歌词试验：优先使用文档画中画，否则尝试画布视频画中画。
// 始终共用原播放器；视频只有静音画面，不复制音频、不改系统播放会话。
import { reactive } from 'vue';
import { getMusicPlayer } from './musicPlayer.js';
import { lyricOf, lineAt } from './music/music.mjs';

export const lyricsWindowState = reactive({ open: false, busy: false, error: '', kind: '' });
let session;
const font = '"PingFang SC", -apple-system, sans-serif';
export function lyricsWindowSupport(doc = document, win = window) {
  if (!win.isSecureContext) return '';
  if (win.documentPictureInPicture?.requestWindow) return 'document';
  const video = doc.createElement('video'), canvas = doc.createElement('canvas');
  if (typeof canvas.captureStream !== 'function') return '';
  if (doc.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') return 'video';
  if (typeof video.webkitSetPresentationMode === 'function') return 'webkit';
  return '';
}
function palette() {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries({ paper: '--shell-paper', ink: '--shell-ink', muted: '--shell-muted', accent: '--shell-orange' }).map(([key, value]) => [key, css.getPropertyValue(value).trim()]));
}
function listen(s, target, type, fn) { target.addEventListener(type, fn); s.cleanups.push(() => target.removeEventListener(type, fn)); }
function read(s) {
  const song = s.player.current();
  if (song !== s.song) {
    s.song = song; s.lines = [];
    if (song) lyricOf(song).then(lines => { if (session === s && s.song === song) { s.lines = lines; s.render?.(); } }).catch(() => {});
  }
  const lines = s.player.lyric().length ? s.player.lyric() : s.lines;
  const i = Math.max(0, lineAt(lines, s.player.audio.currentTime || 0));
  return { title: song?.title || 'A little music', artist: song?.artist || '', prev: lines[i - 1]?.text || '', current: lines[i]?.text || (s.player.playing() ? '暂无歌词' : '暂停中'), next: lines[i + 1]?.text || '', playing: s.player.playing() };
}
function cleanup(s) {
  if (!s || s.closed) return;
  s.closed = true;
  s.clock?.clearInterval(s.timer);
  s.cleanups.forEach(fn => fn());
  if (s.video) { s.video.pause(); s.video.srcObject = null; s.video.remove(); }
  s.stream?.getTracks().forEach(track => track.stop());
  if (session === s) { session = null; lyricsWindowState.open = false; lyricsWindowState.kind = ''; }
}
export async function closeLyricsWindow() {
  const s = session;
  if (!s) return;
  try {
    if (s.pipWindow && !s.pipWindow.closed) s.pipWindow.close();
    else if (document.pictureInPictureElement === s.video) await document.exitPictureInPicture();
    else if (s.video?.webkitPresentationMode === 'picture-in-picture') s.video.webkitSetPresentationMode('inline');
  } finally { cleanup(s); }
}
function text(doc, tag, className, parent) {
  const node = doc.createElement(tag); node.className = className; parent.append(node); return node;
}
function documentContent(s, pip) {
  const doc = pip.document;
  doc.title = '栖所 · 悬浮歌词';
  const style = doc.createElement('style');
  style.textContent = `*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:13px/1.5 ${font}}main{padding:18px 22px;text-align:center}header{display:flex;align-items:center;justify-content:space-between;color:var(--muted);font-size:10px;letter-spacing:1.3px}.mark{color:var(--accent);font-size:22px}.title{margin:9px 0 0;font-size:13px;font-weight:500;overflow-wrap:anywhere}.artist{margin:2px 0 12px;font-size:10px;color:var(--muted)}.line{margin:6px 0;font-size:12px;color:var(--muted);overflow-wrap:anywhere}.current{font-size:16px;color:var(--accent);margin:10px 0}nav{display:flex;justify-content:center;gap:25px;margin-top:13px}button{border:0;border-radius:50%;width:32px;height:32px;background:none;color:var(--ink);font:20px ${font};cursor:pointer}button.play{background:var(--accent);color:var(--paper);font-size:13px}button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`;
  doc.head.append(style);
  const main = text(doc, 'main', '', doc.body), header = text(doc, 'header', '', main);
  text(doc, 'span', 'mark', header).textContent = '*'; text(doc, 'span', '', header).textContent = 'OUR LITTLE SOUNDTRACK';
  const title = text(doc, 'h1', 'title', main), artist = text(doc, 'p', 'artist', main);
  const prev = text(doc, 'p', 'line', main), current = text(doc, 'p', 'line current', main), next = text(doc, 'p', 'line', main);
  const nav = text(doc, 'nav', '', main);
  const control = (label, glyph, action, name = '') => { const b = text(doc, 'button', name, nav); b.type = 'button'; b.setAttribute('aria-label', label); b.textContent = glyph; listen(s, b, 'click', () => Promise.resolve(action()).catch(() => {})); return b; };
  control('上一首', '‹', () => s.player.prev());
  const play = control('播放', '▶︎', () => s.player.toggle(), 'play');
  control('下一首', '›', () => s.player.next());
  s.render = () => {
    if (s.closed) return;
    const data = read(s), colors = palette();
    Object.entries(colors).forEach(([k,v]) => doc.documentElement.style.setProperty('--' + k, v));
    title.textContent = data.title; artist.textContent = data.artist;
    prev.textContent = data.prev; current.textContent = data.current; next.textContent = data.next;
    play.textContent = data.playing ? 'Ⅱ' : '▶︎'; play.setAttribute('aria-label', data.playing ? '暂停' : '播放');
  };
}
function fitLines(ctx, value, x, y, maxWidth, lineHeight, maxLines = 2) {
  let line = '', rows = [];
  for (const char of Array.from(value)) {
    if (ctx.measureText(line + char).width > maxWidth && line) { rows.push(line); line = char; }
    else line += char;
  }
  if (line) rows.push(line);
  const visible = rows.slice(0, maxLines);
  if (rows.length > maxLines) visible[maxLines - 1] = visible[maxLines - 1].slice(0, -1) + '…';
  visible.forEach((row, i) => ctx.fillText(row, x, y + (i - (visible.length - 1) / 2) * lineHeight));
}
function videoContent(s) {
  const canvas = document.createElement('canvas'); canvas.width = 720; canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法生成歌词画面');
  s.render = () => {
    if (s.closed) return;
    const data = read(s), c = palette();
    ctx.fillStyle = c.paper; ctx.fillRect(0, 0, 720, 360); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = c.muted; ctx.font = `17px ${font}`; ctx.fillText('OUR LITTLE SOUNDTRACK', 360, 35);
    ctx.fillStyle = c.ink; ctx.font = `24px ${font}`; fitLines(ctx, data.title, 360, 78, 640, 28, 1);
    ctx.fillStyle = c.muted; ctx.font = `18px ${font}`; fitLines(ctx, data.artist, 360, 109, 640, 22, 1);
    ctx.font = `21px ${font}`; fitLines(ctx, data.prev, 360, 155, 630, 25, 1);
    ctx.fillStyle = c.accent; ctx.font = `30px ${font}`; fitLines(ctx, data.current, 360, 215, 630, 37);
    ctx.fillStyle = c.muted; ctx.font = `21px ${font}`; fitLines(ctx, data.next, 360, 279, 630, 25, 1);
    ctx.font = `16px ${font}`; ctx.fillText(data.playing ? '栖所 · 正在播放' : '栖所 · 已暂停', 360, 329);
    s.stream?.getVideoTracks()[0]?.requestFrame?.();
  };
  s.render();
  s.stream = canvas.captureStream(8);
  const video = s.video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('aria-hidden', 'true');
  video.style.cssText = 'position:fixed;width:1px;height:1px;left:-10px;bottom:0;pointer-events:none;';
  video.srcObject = s.stream; document.body.append(video);
  return video;
}
async function waitForVideo(promise) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('画中画视频没有准备好')), 10000); })]); }
  finally { clearTimeout(timer); }
}
export async function openLyricsWindow() {
  if (lyricsWindowState.busy) return;
  if (session && lyricsWindowState.open) return closeLyricsWindow();
  lyricsWindowState.error = '';
  const kind = lyricsWindowSupport();
  if (!kind) {
    lyricsWindowState.error = '当前浏览器不支持跨 App 歌词画中画。iPhone 可尝试在 Safari 中打开；仍不支持时，这台设备暂时无法使用。'; return;
  }
  const player = getMusicPlayer();
  if (!player.current()) { lyricsWindowState.error = '先选一首歌，再开启悬浮歌词。'; return; }
  lyricsWindowState.busy = true;
  const s = session = { player, cleanups: [], lines: [], closed: false, clock: window };
  try {
    if (kind === 'document') {
      // 必须在点击事件中立刻请求，避免丢失浏览器的用户手势许可。
      s.pipWindow = await window.documentPictureInPicture.requestWindow({ width: 360, height: 280 });
      if (s.closed) { s.pipWindow.close(); return; }
      documentContent(s, s.pipWindow); s.clock = s.pipWindow;
      listen(s, s.pipWindow, 'pagehide', () => cleanup(s));
    } else {
      const video = videoContent(s);
      // 先持续送帧，再等待视频准备好，避免 captureStream 首帧与 play 相互等待。
      s.timer = window.setInterval(() => s.render?.(), 250);
      s.render();
      await waitForVideo(video.play());
      if (kind === 'video') await video.requestPictureInPicture();
      else {
        if (video.webkitSupportsPresentationMode && !video.webkitSupportsPresentationMode('picture-in-picture')) throw new Error('当前视频无法画中画');
        video.webkitSetPresentationMode('picture-in-picture');
      }
      let pauseTimer;
      s.cleanups.push(() => clearTimeout(pauseTimer));
      listen(s, video, 'pause', () => {
        // 系统关闭小窗也可能先发 pause，稍后确认仍在画中画才控制音乐。
        clearTimeout(pauseTimer);
        pauseTimer = setTimeout(() => {
          const inPip = document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture';
          if (!s.closed && inPip && video.paused && s.player.playing()) Promise.resolve(s.player.toggle()).catch(() => {});
        }, 120);
      });
      listen(s, video, 'play', () => { if (!s.closed && lyricsWindowState.open && !s.player.playing()) Promise.resolve(s.player.toggle()).catch(() => {}); });
      listen(s, video, 'leavepictureinpicture', () => cleanup(s));
      listen(s, video, 'webkitpresentationmodechanged', () => { if (video.webkitPresentationMode !== 'picture-in-picture') cleanup(s); });
    }
    lyricsWindowState.open = true; lyricsWindowState.kind = kind;
    for (const event of ['timeupdate', 'playing', 'pause', 'seeked', 'loadedmetadata', 'emptied']) listen(s, player.audio, event, () => s.render?.());
    listen(s, document, 'visibilitychange', () => s.render?.());
    listen(s, window, 'pagehide', () => cleanup(s));
    s.timer ??= s.clock.setInterval(() => s.render?.(), 250);
    s.render();
  } catch {
    cleanup(s);
    lyricsWindowState.error = '系统未能打开歌词画中画，音乐仍沿用原播放器。可先播放歌曲后再试；iPhone 添加到主屏幕后的支持情况需要实测。';
  } finally { lyricsWindowState.busy = false; }
}
