import test from 'node:test';
import assert from 'node:assert/strict';
import {isPreviewDuration,probeAudioUrl,createPlaybackWatchdog} from '../src/lib/music/audio-attempt.mjs';

test('识别疑似30/60秒试听，同时保留完整时长明确的短曲',()=>{
    for(const duration of [29.5,30,60,60.8])assert(isPreviewDuration(duration));
    for(const [duration,expected] of [[45,180],[60,240],[90,300]])assert(isPreviewDuration(duration,expected));
    for(const [duration,expected] of [[30,30],[60,60],[90,90],[176,180],[120,180]])assert(!isPreviewDuration(duration,expected));
    for(const duration of [NaN,Infinity,0,-1])assert(!isPreviewDuration(duration,180));
});

function fakeMedia(t) {
    const originalAudio=Object.getOwnPropertyDescriptor(globalThis,'Audio');
    const originalDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
    const created=[];
    class Audio extends EventTarget {
        readyState=0;duration=NaN;buffered={length:0};removed=false;src='';
        constructor(){super();created.push(this);}
        setAttribute(){}
        removeAttribute(){this.src='';}
        load(){}
        pause(){}
        remove(){this.removed=true;}
    }
    Object.defineProperty(globalThis,'Audio',{configurable:true,value:Audio});
    Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{append(){}}}});
    t.after(()=>{
        if(originalAudio)Object.defineProperty(globalThis,'Audio',originalAudio);else delete globalThis.Audio;
        if(originalDocument)Object.defineProperty(globalThis,'document',originalDocument);else delete globalThis.document;
    });
    return created;
}

test('可解码但时长未返回时继续等待，durationchange后才确认歌曲',async t=>{
    const created=fakeMedia(t);
    const pending=probeAudioUrl('https://audio.example.test/owned-track',{requireDuration:true,acceptDuration:d=>!isPreviewDuration(d,180)});
    const audio=created[0];let settled=false;pending.then(()=>{settled=true;});
    audio.readyState=3;audio.dispatchEvent(new Event('canplay'));await Promise.resolve();
    assert.equal(settled,false);
    audio.duration=180;audio.dispatchEvent(new Event('durationchange'));
    assert.equal(await pending,true);assert(audio.removed);assert.equal(audio.src,'');
});

test('在metadata阶段拒绝试听，取消检测也会释放临时音频',async t=>{
    const created=fakeMedia(t);
    const pending=probeAudioUrl('https://audio.example.test/preview',{requireDuration:true,acceptDuration:d=>!isPreviewDuration(d,180)});
    const audio=created[0];audio.duration=60;audio.readyState=1;audio.dispatchEvent(new Event('loadedmetadata'));
    assert.equal(await pending,false);assert(audio.removed);
    const controller=new AbortController();
    const cancelled=probeAudioUrl('https://audio.example.test/cancelled',{signal:controller.signal,requireDuration:true});
    controller.abort();assert.equal(await cancelled,false);assert(created[1].removed);
});

test('时长一直未返回时有超时上限',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const created=fakeMedia(t);
    const pending=probeAudioUrl('https://audio.example.test/no-metadata',{timeout:100,maxTimeout:200,requireDuration:true});
    created[0].readyState=3;created[0].dispatchEvent(new Event('canplay'));
    t.mock.timers.tick(101);assert.equal(await pending,false);assert(created[0].removed);
});

test('监测中途卡顿，正常前进则继续观察，暂停/后台/清除后不恢复',t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const audio={paused:false,currentTime:40};let active=true,stalls=0;
    const watchdog=createPlaybackWatchdog(audio,{timeout:100,isActive:()=>active,onStall:()=>{stalls++;}});
    watchdog.arm();audio.currentTime=42;t.mock.timers.tick(101);assert.equal(stalls,0);
    t.mock.timers.tick(101);assert.equal(stalls,1);
    watchdog.arm();audio.paused=true;t.mock.timers.tick(101);assert.equal(stalls,1);
    audio.paused=false;watchdog.arm();active=false;t.mock.timers.tick(101);assert.equal(stalls,1);
    active=true;watchdog.arm();watchdog.clear();t.mock.timers.tick(101);assert.equal(stalls,1);
});
