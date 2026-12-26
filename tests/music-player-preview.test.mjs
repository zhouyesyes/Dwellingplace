import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayer} from '../src/lib/music/music.mjs';

function fixture(t,mainDuration=180) {
    const names=['Audio','document','navigator','fetch'];
    const previous=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
    const instances=[],players=[],requests=[],statuses=[];
    class Audio extends EventTarget {
        paused=true;ended=false;readyState=0;duration=NaN;currentTime=0;dataset={};buffered={length:0};_src='';
        constructor(){super();instances.push(this);}
        set src(url){this._src=url;this.load();}
        get src(){return this._src;}
        setAttribute(){}
        removeAttribute(){this._src='';}
        remove(){}
        load(){
            const url=this._src;
            if(!url){this.readyState=0;this.duration=NaN;this.currentTime=0;return;}
            queueMicrotask(()=>{
                if(this._src!==url)return;
                this.duration=this===instances[0]?mainDuration:180;this.readyState=3;
                this.dispatchEvent(new Event('loadedmetadata'));
                this.dispatchEvent(new Event('canplay'));
            });
        }
        play(){
            this.paused=false;const url=this._src;
            return Promise.resolve().then(()=>{if(this._src===url&&!this.paused)this.dispatchEvent(new Event('playing'));});
        }
        pause(){if(!this.paused){this.paused=true;this.dispatchEvent(new Event('pause'));}}
    }
    Object.defineProperty(globalThis,'Audio',{configurable:true,value:Audio});
    Object.defineProperty(globalThis,'document',{configurable:true,value:Object.assign(new EventTarget(),{hidden:false,documentElement:{append(){}}})});
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}});
    Object.defineProperty(globalThis,'fetch',{configurable:true,value:url=>{requests.push(url);throw Error('测试禁止联网');}});
    t.after(()=>{
        for(const player of players)player.stop();
        for(const name of names){const descriptor=previous.get(name);if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
    });
    const url='https://audio.example.test/my-library-track';
    const track={id:'owned-test-track',src:'netease',title:'测试曲目',dur:180,cover:'https://audio.example.test/cover.png',lrc:'[00:00]测试文字',
        lastSource:{platform:'netease',kind:'direct',url,at:Date.now(),track:{id:'owned-test-track',dur:180}}};
    const playlist={list:[track],idx:0,mode:'one'};
    const player=createPlayer({load:()=>playlist,save(){},onStatus:status=>statuses.push(status)});
    players.push(player);
    return {player,track,statuses,requests};
}

test('主播放器实际拿到试听时停止，不重复使用探测时的完整版本缓存',async t=>{
    const f=fixture(t,60);
    await f.player.play(0);
    assert.equal(f.player.playing(),false);
    assert.equal(f.player.audio.src,'');
    assert.equal(f.track.lastSource,undefined);
    assert(f.statuses.some(status=>status.includes('试听')));
    assert.equal(f.requests.length,0);
});

test('播放之后才返回试听时长也能停止并移除错误缓存',async t=>{
    const f=fixture(t);
    await f.player.play(0);
    assert.equal(f.player.playing(),true);assert(f.track.lastSource);
    f.player.audio.duration=30;f.player.audio.dispatchEvent(new Event('durationchange'));
    assert.equal(f.player.playing(),false);assert.equal(f.track.lastSource,undefined);assert.equal(f.track.okUrl,undefined);
    assert(f.statuses.some(status=>status.includes('试听')));
    assert.equal(f.requests.length,0);
});

test('试听直到结束才暴露时长时，单曲循环也会停止',async t=>{
    const f=fixture(t);
    await f.player.play(0);
    f.player.audio.duration=60;f.player.audio.ended=true;
    f.player.audio.dispatchEvent(new Event('ended'));
    assert.equal(f.player.playing(),false);
    assert.equal(f.player.audio.src,'');
    assert(f.statuses.some(status=>status.includes('试听')));
    assert.equal(f.requests.length,0);
});
