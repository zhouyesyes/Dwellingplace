import test from 'node:test';
import assert from 'node:assert/strict';
import { attachMediaSession } from '../src/lib/music/media-session.mjs';

test('换歌等待期间保留系统播放状态，主动暂停才释放音频会话', () => {
  const names = ['navigator', 'document', 'MediaMetadata'];
  const originals = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const actions = new Map();
  const mediaSession = { playbackState: 'none', setActionHandler: (name, handler) => actions.set(name, handler) };
  const audioSession = { type: 'auto' };
  class Audio extends EventTarget {
    paused = false; currentTime = 0; removed = false;
    setAttribute() {}
    remove() { this.removed = true; }
  }
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaSession, audioSession } });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: { append() {} } } });
    Object.defineProperty(globalThis, 'MediaMetadata', { configurable: true, value: class { constructor(data) { Object.assign(this, data); } } });
    const audio = new Audio();
    let controls;
    controls = attachMediaSession(audio, {
      track: () => ({ title: '下一首', artist: '栖所' }),
      play() { audio.paused = false; audio.dispatchEvent(new Event('playing')); },
      pause() { audio.paused = true; audio.dispatchEvent(new Event('pause')); controls.release(); },
      next() {}, prev() {},
    });
    audio.dispatchEvent(new Event('playing'));
    assert.equal(audioSession.type, 'playback');
    assert.equal(mediaSession.metadata.title, '下一首');
    controls.transition();
    audio.paused = true;
    audio.dispatchEvent(new Event('pause'));
    audio.dispatchEvent(new Event('ended'));
    assert.equal(mediaSession.playbackState, 'playing');
    assert.equal(audioSession.type, 'playback');
    actions.get('pause')();
    assert.equal(mediaSession.playbackState, 'paused');
    assert.equal(audioSession.type, 'auto');
    actions.get('play')();
    assert.equal(mediaSession.playbackState, 'playing');
    actions.get('seekto')({ seekTime: 42 });
    assert.equal(audio.currentTime, 42);
    controls.dispose();
    assert.equal(audioSession.type, 'auto');
    assert(audio.removed);
    assert([...actions.values()].every(handler => handler === null));
  } finally {
    names.forEach((name, i) => originals[i] ? Object.defineProperty(globalThis, name, originals[i]) : delete globalThis[name]);
  }
});
