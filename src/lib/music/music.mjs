import {createSourceRace} from './source-race.mjs';
import {beginAudioAttempt,probeAudioUrl,isPreviewDuration,createPlaybackWatchdog} from './audio-attempt.mjs';
import {createMusicSearch} from './music-search.mjs';
import { attachMediaSession } from './media-session.mjs';
// 小吧台的音乐：搜歌、贴网易云链接加歌、歌单、歌词、播放
// 歌都来自第三方公开的 Meting 接口（参考 QuietRoom 的做法，代码是自己写的）：几个节点一起问，谁先回用谁；
// 接口哪天不能用、会员歌能不能放，都看接口那边，不保证
export const MUSIC_APIS = [
    'https://meting.imlam.com/api', 'https://api.qijieya.cn/meting/', 'https://api.i-meto.com/meting/api',
    'https://api.injahow.cn/meting/', 'https://api.amarea.cn/meting/', 'https://api.moeyao.cn/meting/',
];

// QQ 音乐的备用来源（参考 Rainday 用的 vkeys 接口）：网易云搜不到、或者放不出来时才去这里找
export const QQ_API = 'https://api.vkeys.cn/v2/music/tencent';
// 另一个网易云的来源（Rainday 默认用的 GD 音乐台）：很多会员歌在这里能拿到完整的播放地址，放歌时先问它
export const GD_API = 'https://music-api.gdstudio.xyz/api.php';

const str = v => String(v ?? '').trim();
const norm = s => str(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\([^)]*\)|（[^）]*）|\[[^\]]*\]/g, '').replace(/[\s·,，/&、]/g, '');
// 网易云：纯数字 ID，或者分享出来的链接
export function neteaseId(raw) {
    const s = str(raw);
    if (/^\d{3,}$/.test(s)) return s;
    const m = s.match(/music\.163\.com\/.*?(?:[?&#]id=|\/song\/)(\d+)/);
    return m ? m[1] : '';
}
function apiUrl(base, params) {
    const u = new URL(base);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
    return u.href;
}
// 几个节点一起问，第一个有结果的算数；都不行就报错
async function ask(params, { timeout = 12000 } = {}) {
    const ctrls = [];
    const one = base => new Promise((resolve, reject) => {
        const c = new AbortController(); ctrls.push(c);
        const t = setTimeout(() => c.abort(), timeout);
        fetch(apiUrl(base, params), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal, cache: 'no-store' })
            .then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then(d => { const rows = rowsOf(d); rows.length ? resolve({ base, rows }) : reject(new Error('空的')); })
            .catch(reject).finally(() => clearTimeout(t));
    });
    try { return await Promise.any(MUSIC_APIS.map(one)); }
    catch { throw new Error('音乐接口都没回应，过一会儿再试'); }
    finally { ctrls.forEach(c => c.abort()); }
}
function rowsOf(d) {
    if (Array.isArray(d)) return d;
    return [d?.data, d?.result, d?.list, d?.data?.list, d?.result?.songs, d?.songs, d?.data?.songs, d?.data?.song?.list].find(Array.isArray) || [];
}
function idOf(x) {
    const direct = x?.id ?? x?.songid ?? x?.songId ?? x?.mid ?? x?.songmid;
    if (direct != null && str(direct)) return str(direct);
    const m = String(x?.url || '').match(/[?&](?:id|songid|mid)=([^&#]+)/i);
    return m ? decodeURIComponent(m[1]) : '';
}
function artistText(value){
    if(Array.isArray(value))return value.map(artistText).filter(Boolean).join(' / ');
    return typeof value==='object'&&value?str(value.name??value.title):str(value);
}
function trackDuration(x) {
    const raw = x.time ?? x.duration ?? x.interval ?? x.dt ?? 0;
    const seconds = typeof raw === 'string' && raw.includes(':')
        ? raw.split(':').reduce((total, part) => total * 60 + (+part || 0), 0)
        : +raw || 0;
    return (x.dt != null && raw === x.dt) || seconds > 3600 ? Math.round(seconds / 1000) : seconds;
}
function trackOf(x, base) {
    const id = idOf(x); if (!id) return null;
    const artist = artistText(x.artist ?? x.artists ?? x.ar ?? x.author ?? x.singer);
    const raw = str(x.url || x.audio);
    const direct = /^https?:\/\//.test(raw) && !/[?&]type=(url|song)\b|\/api(\/|\?)|meting/i.test(raw) ? raw : '';
    const dur = trackDuration(x);
    const cover = str(x.pic || x.cover || x.album?.picUrl || x.al?.picUrl).replace(/^(?:http:)?\/\//, 'https://');
    return { id, title: str(x.name ?? x.title ?? x.songname ?? x.song) || '未命名', artist, cover: /^https?:/.test(cover) ? cover : '', picId: str(x.pic_id), lyricId: str(x.lyric_id), lrc: str(x.lrc ?? x.lyric), base, direct, dur };
}

const pagedSearch=createMusicSearch({
    netease:async query=>{
        const load=async page=>{
            const result=await getJson(GD_API+'?'+new URLSearchParams({types:'search',source:'netease',name:query,count:20,pages:page}),4000);
            return rowsOf(result).map(x=>trackOf(x)).filter(Boolean);
        };
        return {rows:await load(1),load};
    },
    qq:async query=>({rows:await searchQQ(query,1),load:page=>searchQQ(query,page)}),
    meting:async query=>{
        const {base,rows}=await ask({server:'netease',type:'search',id:query,page:1,limit:20},{timeout:4000});
        return {rows:rows.map(x=>trackOf(x,base)).filter(Boolean),load:async page=>rowsOf(await getJson(apiUrl(base,{server:'netease',type:'search',id:query,page,offset:(page-1)*20,limit:20}),4000)).map(x=>trackOf(x,base)).filter(Boolean)};
    },
});
export async function searchSongs(q,page=1,options={}) {
    q=str(q);if(!q)return [];
    const id=neteaseId(q);if(id)return page===1?[await songById(id)].filter(Boolean):[];
    return rankSongs(await pagedSearch(q,page,options),q);
}
// 搜出来的排个序：歌名正好是搜的那个 > 歌名开头是 > 歌名里有 > 歌手对得上；翻唱、伴奏、DJ、现场这些往后放
const VARIANT = /demo|试听|清唱|剪辑|降调|升调|加速|慢速|cover|翻唱|翻自|伴奏|纯音乐|instrumental|karaoke|\bdj\b|remix|live|现场|版\)|版）|铃声|片段|女声版|男声版|抖音|0\.\d+x|倍速/i;
// Automatic playback requires the same title, artist and requested version.
// Search ranking alone is not an identity check: a cover can mention the original singer.
export function matchingSong(list, title, artist = '') {
    const clean = value => str(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const base = value => clean(norm(value));
    const artists = value => str(value).split(/\s*(?:[,，/、;&＆]| feat\.? | ft\.? | featuring )\s*/i).map(base).filter(Boolean);
    const wanted = artists(artist);
    const candidates = list.filter(track => {
        if (!base(title) || base(track.title) !== base(title)) return false;
        if ((VARIANT.test(title) || VARIANT.test(track.title)) && clean(track.title) !== clean(title)) return false;
        const actual = artists(track.artist);
        return wanted.every(name => actual.includes(name));
    });
    if(!wanted.length && new Set(candidates.map(t=>artists(t.artist).sort().join('|'))).size>1)return null;
    return candidates[0] || null;
}
// Prefer the requested recording, but uncertainty is never a playback permission gate.
export function bestSong(list,title,artist=''){
    const exact=matchingSong(list,title,artist);if(exact)return exact;
    const clean=value=>norm(value).replace(/[^\p{L}\p{N}]/gu,'');
    const wanted=clean(title),performer=clean(artist);
    const similarity=(a,b)=>{
        if(!a||!b)return 0;let row=Array.from({length:b.length+1},(_,i)=>i);
        for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)next.push(Math.min(next[j]+1,row[j+1]+1,row[j]+(a[i]===b[j]?0:1)));row=next;}
        return 1-row[b.length]/Math.max(a.length,b.length);
    };
    return list.map((track,index)=>{
        const actual=clean(track.title),singer=clean(track.artist);
        const sameArtist=performer&&singer&&(singer===performer||singer.includes(performer));
        return {track,score:similarity(wanted,actual)*80+(actual===wanted?50:0)+(sameArtist?120:0)-(VARIANT.test(track.title)?35:0)-index*.01};
    }).sort((a,b)=>b.score-a.score)[0]?.track||null;
}
// Try normal metadata spellings and independent search sources before declaring an empty search.
export async function findSong(title,artist='',{search=searchSongs}={}){
    const query=[title,artist].filter(Boolean).join(' ');let candidates=[];
    try{candidates=await search(query);}catch{/* Another search source may still work. */}
    const exact=matchingSong(candidates,title,artist);if(exact)return {track:exact,candidates,query,exact:true};
    if(artist&&candidates.length&&!matchingSong(candidates,title,artist)){
        try{const rows=await search(artist);candidates=[...new Map([...candidates,...rows].map(t=>[`${t.src||'netease'}:${t.id}`,t])).values()];}catch{/* Existing results remain playable. */}
    }
    if(!candidates.length){
        const plain=query.normalize('NFKD').replace(/\p{M}/gu,'');
        const queries=[...(plain!==query?[plain]:[]),title].filter((q,i,a)=>q&&q!==query&&a.indexOf(q)===i);
        for(const q of queries){try{const rows=await search(q);candidates.push(...rows);}catch{/* Try the next query. */}if(candidates.length)break;}
    }
    const track=bestSong(candidates,title,artist);
    return {track,candidates,query,exact:!!track&&!!matchingSong([track],title,artist)};
}
export function rankSongs(list, q) {
    const nq = norm(q), words = str(q).split(/\s+/).map(norm).filter(Boolean);
    const score = (t, i) => {
        const title = norm(t.title), artist = norm(t.artist);
        let s = 0, inTitle = 0, inArtist = 0;
        for (const w of words) { if (title.includes(w)) inTitle++; else if (artist.includes(w)) inArtist++; }
        const covered = inTitle + inArtist === words.length;
        if (covered && inTitle && inArtist) s += 120;          // 「体面 于文文」：歌名有体面、歌手是于文文，最该在前
        else if (words.length === 1 && title === nq) s += 100;  // 只搜歌名：歌名正好是它
        else if (covered && inTitle) s += words.length > 1 ? 40 : 70; // 字全在歌名里（多半是别人上传的同名翻唱）
        else if (inTitle) s += 30;
        else if (inArtist) s += 15;                              // 只有歌手对上：这个歌手的别的歌
        if (words.some(w => title === w)) s += 20;              // 歌名正好是其中一个词
        if (VARIANT.test(t.title)) s -= 45;
        return s - i * 0.5; // 分一样时照接口原来的顺序
    };
    return list.map((t, i) => ({ t, s: score(t, i) })).sort((a, b) => b.s - a.s).map(x => x.t);
}
// QQ 音乐（备用）
async function getJson(url, timeout = 12000, signal) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), timeout),abort=()=>c.abort();
    if(signal?.aborted)c.abort();else signal?.addEventListener('abort',abort,{once:true});
    try { const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(t);signal?.removeEventListener('abort',abort); }
}
export async function searchQQ(q, page = 1, {signal}={}) {
    try {
        const d = await getJson(QQ_API + '?word=' + encodeURIComponent(q) + '&page=' + page + '&num=20',12000,signal);
        const rows = rowsOf(d);
        return rows.slice(0, 20).map(x => {
            const id = str(x.id ?? x.mid ?? x.songmid); if (!id) return null;
            const artist = artistText(x.singer ?? x.artist ?? x.artists ?? x.ar);
            return { id, qqMid:str(x.mid??x.songmid),qqType:Number(x.type)||0,src: 'qq', dur: trackDuration(x), title: str(x.song ?? x.songname ?? x.name ?? x.title) || '未命名', artist, cover: str(x.cover || x.pic || (x.album?.mid && 'https://y.gtimg.cn/music/photo_new/T002R300x300M000' + x.album.mid + '.jpg')), lrc: '' };
        }).filter(Boolean);
    } catch { return []; }
}
// QQ may return cleartext CDN links. Keep secure pages and WebKit on HTTPS.
function qqAudioUrl(value){
    const text=str(value),url=text.startsWith('//')?'https:'+text:text;
    try{const parsed=new URL(url);if(parsed.protocol==='http:'&&/(?:^|\.)(?:qqmusic\.qq\.com|tc\.qq\.com)$/i.test(parsed.hostname))return url.replace(/^http:/i,'https:');}catch{return '';}
    return /^https?:/i.test(url)?url:'';
}
// Ask for a normal web-playable quality, rather than the API's changing highest default.
async function qqUrl(t, {standardOnly=false,qualityOnly=null,signal}={}) {
    const identity=str(t.qqMid)||str(t.id),key=/^\d+$/.test(identity)?'id':'mid';
    const standardIdentity=str(t.id)||identity,standardKey=/^\d+$/.test(standardIdentity)?'id':'mid';
    const attempts=[{key,identity,quality:8},{key:standardKey,identity:standardIdentity,quality:4},{key:standardKey,identity:standardIdentity,quality:null}];
    for(const attempt of qualityOnly?attempts.filter(a=>a.quality===(qualityOnly==='auto'?null:qualityOnly)):standardOnly?attempts.filter(a=>a.quality===4):attempts){
        const params=new URLSearchParams({[attempt.key]:attempt.identity,ekey:0});
        if(attempt.quality!==null)params.set('quality',String(attempt.quality));
        if(t.qqType)params.set('type',String(t.qqType));
        try{
            const d=await getJson(QQ_API+'?'+params,8000,signal);
            const x=Array.isArray(d?.data)?d.data[0]:d?.data||d;
            const url=qqAudioUrl(x?.url);if(!url||str(x?.ekey))continue;
            if(x.cover)t.cover=x.cover;
            if(x.lyric&&!t.lrc)t.lrc=x.lyric;
            t.qqRequestedQuality=attempt.quality??'auto';t.qqQuality=str(x.quality);t.qqPreview=/试听|preview|trial/i.test(t.qqQuality);
            return url;
        }catch{/* A failed HQ/MID response may still work with the standard numeric-ID request. */}
    }
    throw new Error('QQ 音乐暂时没有返回播放地址');
}
// Some QQ CDNs label MP3 bytes as form data. Retry as a locally typed audio Blob
// only after native playback fails; keep direct streaming as the normal path.
export async function qqAudioBlob(url, {signal}={}) {
    const limit=24*1024*1024;
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal});
    if(!response.ok)throw new Error('QQ 音源下载失败');
    if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw new Error('QQ 音源过大');}
    const chunks=[];let size=0;
    if(response.body?.getReader){
        const reader=response.body.getReader();
        try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw new Error('QQ 音源过大');chunks.push(value);}}
        catch(error){await reader.cancel().catch(()=>{});throw error;}
        finally{reader.releaseLock();}
    }else{const bytes=await response.arrayBuffer();if(bytes.byteLength>limit)throw new Error('QQ 音源过大');chunks.push(bytes);}
    const blob=new Blob(chunks),head=new Uint8Array(await blob.slice(0,16).arrayBuffer());
    const tag=(start,length)=>String.fromCharCode(...head.slice(start,start+length));
    const formats = [
        [tag(0,3)==='ID3'||(head[0]===255&&(head[1]&224)===224),'audio/mpeg'],
        [tag(0,4)==='RIFF'&&tag(8,4)==='WAVE','audio/wav'],
        [tag(4,4)==='ftyp','audio/mp4'],
        [tag(0,4)==='OggS','audio/ogg'],
        [tag(0,4)==='fLaC','audio/flac'],
    ];
    const type = formats.find(([matches]) => matches)?.[1];
    if(!type)throw new Error('QQ 返回的内容不是可识别的音频');
    return new Blob([blob],{type});
}
// Automatic cross-platform replacements must credit the requested singer.
// This does not gate playback of tracks the user explicitly selects.
export function counterpartSong(list,title,artist='') {
    const names=value=>str(value).split(/[\/&,，、;；]+/).map(norm).filter(Boolean);
    const wanted=names(artist);
    return bestSong(list.filter(track=>norm(track.title)===norm(title)&&wanted.every(name=>names(track.artist).includes(name))),title,artist);
}
// 网易云放不出来：按歌名 + 歌手去 QQ 找同一首
export async function qqTwin(t, {signal}={}) {
    const list = await searchQQ([t.title, t.artist].filter(Boolean).join(' '),1,{signal});
    return counterpartSong(list,t.title,t.artist);
}
async function gdUrl(t, {signal}={}) {
    const d = await getJson(GD_API + '?' + new URLSearchParams({ types: 'url', source: 'netease', id: t.id, br: 320 }), 2500, signal);
    const u = str(d?.url || d?.data?.url);
    if (!/^https?:/.test(u)) throw new Error('GD 没给地址');
    return u.replace(/^http:/, 'https:');
}
// 一串来源，每个带名字（k）：哪个放得出来就记在这首歌上（t.ok），下次先试它，不用再一个个等
const SOURCE_CACHE_MS = 10 * 60 * 1000;
export async function sourceList(t) {
    const list = [];
    const age = Date.now() - (t.okAt || 0);
    const cached = /^https?:/.test(t.okUrl || '') && age >= 0 && age < SOURCE_CACHE_MS;
    const add = async (k, get) => { try { const u = await get(); if (u && !list.some(x => x.u === u)) list.push({ k, u }); } catch { /* try another source */ } };
    if (t.src === 'qq') {
        if (t.ok === 'qq' && cached) {
            list.push({ k: 'qq', u: qqAudioUrl(t.okUrl) });
            list.push({ k: 'qq', get: () => qqUrl(t) });
        } else await add('qq', () => qqUrl(t));
        list.push({k:'qq',get:()=>{if(t.qqRequestedQuality===4)throw new Error('标准音质已尝试');return qqUrl(t,{standardOnly:true});}});
        list.push({k:'qq',get:()=>qqUrl(t,{qualityOnly:'auto'})});
    } else {
        const bases = [...new Set([t.base, ...MUSIC_APIS].filter(Boolean))];
        const savedMeting = t.ok?.startsWith('m:');
        if (savedMeting) list.push({ k: t.ok, u: apiUrl(t.ok.slice(2), { server: 'netease', type: 'url', id: t.id }) });
        if (t.ok === 'gd' && cached) list.push({ k: 'gd', u: t.okUrl });
        if (t.ok === 'gd' && !cached) await add('gd', () => gdUrl(t));
        if (t.direct) list.push({ k: 'direct', u: t.direct });
        // Never block a known working endpoint while preparing an unrelated backup.
        if (list.length) list.push({ k: 'gd', get: () => gdUrl(t) });
        else if (t.ok !== 'gd') await add('gd', () => gdUrl(t));
        for (const base of bases) if ('m:' + base !== t.ok) list.push({ k: 'm:' + base, u: apiUrl(base, { server: 'netease', type: 'url', id: t.id }) });
    }
    const i = list.findIndex(x => x.k === t.ok && x.u);
    if (i > 0) list.unshift(...list.splice(i, 1));
    return list;
}
export async function sourceUrl(t) { return (await sourceList(t))[0]?.u; }
export async function songById(id) {
    const { base, rows } = await ask({ server: 'netease', type: 'song', id });
    return trackOf({ id, ...rows[0] }, base);
}
// 播放地址：Meting 的 url 接口会跳到真正的音频，<audio> 自己跟着跳
export const playUrl = t => apiUrl(t.base || MUSIC_APIS[0], { server: 'netease', type: 'url', id: t.id });
// 封面：好几个地方都能拿，第一个加载不出来就换下一个（<img> 出错时自己往后换）
export function coverList(t) {
    const out = [];
    if (t.cover && /^https?:/.test(t.cover)) out.push(t.cover);
    const cached = gotCover.get(coverKey(t));
    if (cached) out.push(cached);
    // Meting 的 pic 接口要的是封面的编号（pic_id），不是歌的编号；从 GD 搜到的歌以前传错了，所以封面全出不来
    if (t.src !== 'qq' && t.picId) for (const b of [...new Set([t.base, ...MUSIC_APIS].filter(Boolean))]) out.push(apiUrl(b, { server: 'netease', type: 'pic', id: t.picId }));
    return out;
}
export const coverUrl = t => coverList(t)[0] || '';
// 没有现成封面的：问 GD 要一张真的图片地址，记在歌上（下次不用再问）
// 一次最多问 3 个（一下子问 20 个会被 GD 限流，后面的全拿不到）；问到的这次打开期间都记着
const gotCover = new Map();
const coverKey = t => (t.src || 'netease') + ':' + (t.picId || t.id);
let coverBusy = 0; const coverWait = [];
const coverSlot = () => (coverBusy < 3 ? (coverBusy++, Promise.resolve()) : new Promise(r => coverWait.push(r)));
const coverDone = () => { const next = coverWait.shift(); if (next) next(); else coverBusy--; };
const coverJobs=new Map(),coverRetryAt=new Map();
export async function resolveCover(t, options={}) {
    if(!t||t.pending||(!options.refresh&&/^https?:/.test(t.cover||'')))return false;
    const key=(t.src||'netease')+':'+t.id;
    if(coverRetryAt.get(key)>Date.now())return false;
    let job=coverJobs.get(key);
    if(!job){
        job=loadCover(t,options).then(ok=>{if(!ok)coverRetryAt.set(key,Date.now()+15000);else coverRetryAt.delete(key);return ok?t.cover:'';}).finally(()=>coverJobs.delete(key));
        coverJobs.set(key,job);
    }
    const cover=await job;if(cover){t.cover=cover;return true;}return false;
}
async function loadCover(t, { refresh = false } = {}) {
    if (!t || (!refresh && t.cover && /^https?:/.test(t.cover))) return false;
    const key = coverKey(t);
    if (refresh) gotCover.delete(key);
    if (gotCover.has(key)) { t.cover = gotCover.get(key); return true; }
    await coverSlot();
    const got = u => { t.cover = u.replace(/^http:/, 'https:'); gotCover.set(key, t.cover); return true; };
    try {
        if (t.src === 'qq') {
            const details = { ...t, cover: '' };
            await qqUrl(details);
            return !!details.cover && got(details.cover);
        }
        // 以前存下来、没记封面编号的歌：先问 Meting 这首歌的资料，里面有封面地址
        if (!t.picId) {
            try {
                const { rows } = await ask({ server: 'netease', type: 'song', id: t.id }, { timeout: 6000 });
                const pic = str(rows[0]?.pic ?? rows[0]?.cover);
                if (/^https?:/.test(pic)) return got(pic);
                if (rows[0]?.pic_id) t.picId = str(rows[0].pic_id);
            } catch { /* 问不到就接着问 GD */ }
        }
        const d = await getJson(GD_API + '?' + new URLSearchParams({ types: 'pic', source: 'netease', id: t.picId || t.id, size: 300 }), 6000);
        const u = str(d?.url || d?.data?.url);
        if (/^https?:/.test(u)) return got(u);
    } catch { /* 拿不到就用别的 */ }
    finally { coverDone(); }
    return false;
}

// 歌词：[mm:ss.xx] 一行一句
// 好几个地方挨个问，谁给了像样的歌词用谁：歌上记的 → 搜出这首的那个节点和别的 Meting 节点 → GD
// （以前只问一个节点，那个节点挂了或者歌是从 GD 搜到的，就一直没歌词）
const gotLrc = new Map(),pendingLrc=new Map();
const lrcText = raw => {
    if (raw && typeof raw === 'object') {
        for (const key of ['yrc', 'lyric', 'lrc', 'data']) { const text = lrcText(raw[key]); if (text && /\[\d{1,2}:\d|\[\d+,\d+\]/.test(text)) return text; }
        return '';
    }
    const s = String(raw || '').trim();
    if (!s.startsWith('{')) return s;
    try { return lrcText(JSON.parse(s)); } catch { return ''; }
};
async function fetchText(url, timeout = 6000) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
    try { const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal }); return r.ok ? await r.text() : ''; }
    catch { return ''; } finally { clearTimeout(t); }
}
export async function lyricOf(t) {
    const key = (t.src || 'n') + ':' + t.id;
    const inline=t.lrc&&!/^https?:/.test(t.lrc)?parseLrc(t.lrc):[];
    if(inline.length){gotLrc.set(key,inline);return inline;}
    if (gotLrc.has(key)) return gotLrc.get(key);
    const tries = [];
    if (/^https?:/.test(t.lrc || '')) tries.push(() => fetchText(t.lrc));
    if (t.src === 'qq') {
        const identity=str(t.qqMid)||str(t.id),key=/^\d+$/.test(identity)?'id':'mid';
        tries.push(()=>fetchText(QQ_API+'/lyric?'+new URLSearchParams({[key]:identity}),6000));
    } else {
        const id = t.lyricId || t.id;
        // Meting 节点一起问，第一个有歌词的算
        tries.push(() => Promise.any([...new Set([t.base, ...MUSIC_APIS].filter(Boolean))].map(b => fetchText(apiUrl(b, { server: 'netease', type: 'yrc', id }), 1500).then(x => (parseLrc(lrcText(x)).length ? x : Promise.reject())))).catch(() => ''));
        tries.push(() => Promise.any([...new Set([t.base, ...MUSIC_APIS].filter(Boolean))].map(b => fetchText(apiUrl(b, { server: 'netease', type: 'lrc', id })).then(x => (parseLrc(lrcText(x)).length ? x : Promise.reject())))).catch(() => ''));
        tries.push(() => fetchText(GD_API + '?' + new URLSearchParams({ types: 'lyric', source: 'netease', id })));
    }
    if(pendingLrc.has(key))return pendingLrc.get(key);
    const job=(async()=>{
        for(const get of tries){const lines=parseLrc(lrcText(await get()));if(lines.length){gotLrc.set(key,lines);return lines;}}
        return [];
    })();
    pendingLrc.set(key,job);try{return await job;}finally{if(pendingLrc.get(key)===job)pendingLrc.delete(key);}
}
export function parseLrc(text) {
    text = lrcText(text);
    const precise = [];
    for (const row of text.split(/\r?\n/)) {
        const head = row.match(/^\[(\d+),(\d+)\]/); if (!head) continue;
        let words = [...row.slice(head[0].length).matchAll(/\((\d+),(\d+),\d+\)([^()]*)/g)].map(m => ({ text:m[3], start:+m[1]/1000, end:(+m[1]+ +m[2])/1000 }));
        // QQ YRC writes the text before (start,duration); NetEase writes timings before the text.
        if(!words.length)words=[...row.slice(head[0].length).matchAll(/([^()]*)\((\d+),(\d+)\)/g)].map(m=>({text:m[1],start:+m[2]/1000,end:(+m[2]+ +m[3])/1000}));
        if (words.length) precise.push({t:+head[1]/1000,text:words.map(w=>w.text).join(''),words});
    }
    if (precise.length) return precise.sort((a,b)=>a.t-b.t);
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
        const tags = [...line.matchAll(/\[(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/g)];
        const words = line.replace(/\[[^\]]*\]/g, '').trim();
        if (!tags.length || !words) continue;
        for (const m of tags) out.push({ t: +m[1] * 60 + +m[2], text: words });
    }
    out.sort((a, b) => a.t - b.t);
    // Ordinary LRC has only line timing. Estimate character timing for visual progress.
    return out.map((line, index) => {
        const duration = Math.max(.2, Math.min(8, (out[index + 1]?.t ?? line.t + 4) - line.t));
        const chars = Array.from(line.text);
        return {...line, estimated: true, words: chars.map((text, i) => ({text, start:line.t + duration*i/chars.length, end:line.t + duration*(i+1)/chars.length}))};
    });
}
export const lineAt = (lrc, sec) => { let cur = -1; for (let i = 0; i < lrc.length; i++) { if (lrc[i].t <= sec + 0.2) cur = i; else break; } return cur; };

// Candidate lookup is concurrent across platforms, including a fresh catalog lookup
// so an old playlist ID does not prevent finding the currently playable recording.
function parallelSourceRace(track,{signal,platform,cached,onResult}={}) {
    const netIds=new Set();
    const net=async(t,emit,signal)=>{
        const identity=String(t.id);if(netIds.has(identity))return;netIds.add(identity);
        const offer=(kind,u,family,priority)=>emit({key:`netease:${identity}:${kind}`,k:kind,cacheKey:kind.startsWith('saved:')?kind.slice(6):kind,platform:'netease',track:t,u,family,priority});
        const age=Date.now()-(t.okAt||0);
        if(t.okUrl&&age>=0&&age<SOURCE_CACHE_MS)offer('saved:'+t.ok,t.okUrl,'direct',0);
        if(t.direct)offer('direct',t.direct,'direct',0);
        const bases=[...new Set([t.ok?.startsWith('m:')?t.ok.slice(2):'',t.base,...MUSIC_APIS].filter(Boolean))];
        bases.forEach((base,i)=>offer('m:'+base,apiUrl(base,{server:'netease',type:'url',id:t.id}),'meting',10+i));
        try{offer('gd',await gdUrl(t,{signal}),'gd',1);}catch{/* Other providers are already running. */}
    };
    const qq=async(t,emit,signal)=>{
        const identity=String(t.id),age=Date.now()-(t.okAt||0);
        if(t.ok==='qq'&&!t.qqPreview&&t.okUrl&&age>=0&&age<SOURCE_CACHE_MS)emit({key:`qq:${identity}:saved`,k:'qq',cacheKey:'qq',platform:'qq',track:t,u:qqAudioUrl(t.okUrl),family:'qq',priority:0});
        await Promise.all([4,8,'auto'].map(async quality=>{
            const copy={...t};try{const u=await qqUrl(copy,{qualityOnly:quality,signal});
                emit({key:`qq:${identity}:${quality}`,k:'qq',cacheKey:'qq',platform:'qq',track:copy,u,family:'qq',priority:quality===4?0:quality===8?1:2});
            }catch{/* The other quality and NetEase remain independent. */}
        }));
    };
    const producers=[];
    if(platform!=='netease'){
        if(track.src==='qq')producers.push((emit,signal)=>qq(track,emit,signal));
        else producers.push(async(emit,signal)=>{const twin=await qqTwin(track,{signal});if(twin&&!signal.aborted)await qq(twin,emit,signal);});
    }
    if(platform!=='qq'&&track.src!=='qq')producers.push((emit,signal)=>net(track,emit,signal));
    if(platform!=='qq'&&(track.src==='qq'||!track.catalogVerified))producers.push(async(emit,signal)=>{
        const rows=await searchSongs([track.title,track.artist].filter(Boolean).join(' '),1,{source:'netease',refresh:true});
        if(signal.aborted)return;
        const exact=counterpartSong(rows,track.title,track.artist);
        if(exact)await net(exact,emit,signal);
    });
    const candidates = cached ? [emit => emit({
        key: cached.key || 'last-played', k: cached.kind, platform: cached.platform,
        track: { ...track, ...cached.track, src: cached.platform },
        u: cached.url, family: cached.platform,
    })] : producers;
    return createSourceRace(candidates,async(entry,{signal})=>{
        if(entry.platform==='qq'&&entry.track.qqPreview)return null;
        let preview=false;
        const acceptDuration=duration=>{
            preview=isPreviewDuration(duration,Math.max(entry.track.dur||0,track.dur||0));
            return !preview;
        };
        if(await probeAudioUrl(entry.u,{signal,acceptDuration,requireDuration:true}))return entry;
        if(signal.aborted||preview||entry.platform!=='qq')return null;
        const controller=new AbortController(),abort=()=>controller.abort();
        signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,12000);
        let url;
        try{
            const blob=await qqAudioBlob(entry.u,{signal:controller.signal});if(signal.aborted)return null;
            url=URL.createObjectURL(blob);
            if(await probeAudioUrl(url,{signal,acceptDuration,requireDuration:true}))return {...entry,u:url,remoteUrl:entry.u,dispose:()=>URL.revokeObjectURL(url)};
        }catch{/* Native and typed-audio recovery both failed for this candidate. */}
        finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
        if(url)URL.revokeObjectURL(url);return null;
    },{signal,onResult});
}

// 播放器：一个真的 <audio>，不随界面重画；界面每秒问它一次进度
export function createPlayer({ load, save, onChange, onStart, resumePosition, onStatus = () => {}, resolve }) {
    const audio = new Audio();
    audio.preload = 'auto';
    let confirmedSource = '',sourcePlatform='',sourcePreview=false;
    let selectedPlatform = '', preferredPlatform = '', cachedSource = null;
    let skipTimer=0;const failedTracks=new Set();
    const trackIdentity=t=>`${t.src||'netease'}:${t.id||t.title}`;
    let playRevision=0,fallbackJob=null,fallbackRevision=-1,recoveryFailed=false,resolving=false,sourceTrack=null;
    let raceController,sourceRace,sourceDisposer,manualSwitch=false;
    let excludedSources=new Set();
    const shuffleRounds=new WeakMap();
    const shuffleKey=t=>norm(t.title)&&norm(t.artist)?JSON.stringify([norm(t.title),norm(t.artist)]):trackIdentity(t);
    function shuffleNext(playlist,candidates,preview=false) {
        const used=new Set(shuffleRounds.get(playlist)||[]);
        const current=playlist.list[playlist.idx];
        if(current)used.add(shuffleKey(current));
        let available=candidates.filter(index=>!used.has(shuffleKey(playlist.list[index])));
        if(!available.length){
            used.clear();
            available=candidates.filter(index=>!current||shuffleKey(playlist.list[index])!==shuffleKey(current));
            if(!available.length)available=candidates;
        }
        if(!preview)shuffleRounds.set(playlist,used);
        const unique=[...new Map(available.map(index=>[shuffleKey(playlist.list[index]),index])).values()];
        const index=unique[Math.floor(Math.random()*unique.length)];
        return preview?{index,used}:index;
    }
    let stopWait=null,cancelAudioAttempt=null;
    const waitStep=async(promise,cancel=()=>{})=>{
        let interrupt;
        const cancelled=new Promise(resolve=>{interrupt=()=>{cancel();resolve(undefined);};});
        stopWait=interrupt;
        try{return await Promise.race([promise,cancelled]);}
        finally{if(stopWait===interrupt)stopWait=null;}
    };
    const startAudio=async()=>{
        const revision=playRevision;
        const attempt=beginAudioAttempt(audio);cancelAudioAttempt=attempt.cancel;
        let result;
        try{result=await waitStep(attempt.promise,attempt.cancel);}
        finally{if(cancelAudioAttempt===attempt.cancel)cancelAudioAttempt=null;}
        if(revision!==playRevision)return true;
        if(result==='blocked'){watchdog.clear();media.release();onStatus('点播放键继续');onChange?.('error','点一下播放键继续');return true;}
        if(result==='timeout')onStatus('这个来源加载超时，正在换源…');
        if(result==='playing'){watchdog.arm();return true;}
        watchdog.clear();return false;
    };
    const releaseSource=()=>{sourceDisposer?.();sourceDisposer=null;};
    let presentationRevision=0,lyricJobKey='', startAt=0;
    let lrc = [], lrcFor = '', sources = [], srcIdx = 0, playing = null, swapped = false; // swapped：换成了另一个平台的同一首（这时不记来源）
    const st = () => load(); // { list: [], idx, mode }
    const cur = () => st().list[st().idx];
    const watchdog=createPlaybackWatchdog(audio,{
        isActive:()=>!!playing&&!recoveryFailed&&!resolving&&!document.hidden,
        onStall:()=>{
            if(Number.isFinite(audio.currentTime)&&audio.currentTime>0)startAt=audio.currentTime;
            onStatus('播放进度停住了，正在恢复…');
            if(cancelAudioAttempt)cancelAudioAttempt();else fallback();
        },
    });
    // 播放中只预备下一首，锁屏切歌直接复用已经检测好的地址。
    // 随机模式先预览选择，实际切换时才提交本轮记录，不提前消耗随机轮次。
    let warmNext=null;
    const warmValid=plan=>plan&&plan.playlist===st()&&plan.from===playing&&plan.fromIndex===st().idx&&plan.mode===st().mode
        &&plan.list.length===st().list.length&&plan.list.every((track,i)=>track===st().list[i])&&Date.now()-plan.at<5*60*1000;
    function clearWarmNext() {
        const plan=warmNext;warmNext=null;
        if(plan){plan.controller.abort();plan.winner?.dispose?.();}
    }
    function prepareNext() {
        const s=st();
        if(audio.paused||recoveryFailed||resolving||!playing)return;
        if(s.mode==='one'||s.list.length<2){clearWarmNext();return;}
        if(warmValid(warmNext))return;
        clearWarmNext();
        const choice=s.mode==='shuffle'?shuffleNext(s,s.list.map((_,i)=>i),true):{index:(s.idx+1)%s.list.length};
        const target=s.list[choice.index];if(!target||target.pending)return;
        const plan=warmNext={playlist:s,from:playing,fromIndex:s.idx,mode:s.mode,list:[...s.list],index:choice.index,round:choice.used,at:Date.now(),controller:new AbortController(),winner:null};
        const race=parallelSourceRace(target,{signal:plan.controller.signal});
        race.next().then(winner=>{
            if(warmNext!==plan||!warmValid(plan)){winner?.dispose?.();plan.controller.abort();return;}
            plan.winner=winner;plan.controller.abort();
        }).catch(()=>{if(warmNext===plan)plan.controller.abort();});
    }
    function applySource(winner,t) {
        excludedSources.add(winner.key);excludedSources.add(winner.remoteUrl||winner.u);releaseSource();sourceDisposer=winner.dispose;
        sourceTrack=winner.track;sourcePlatform=winner.platform;sourcePreview=sourcePlatform==='qq'&&!!sourceTrack.qqPreview;
        swapped=sourcePlatform!==(t.src==='qq'?'qq':'netease')||String(sourceTrack.id)!==String(t.id);
        if(!swapped)for(const key of ['qqQuality','qqPreview','qqRequestedQuality'])if(sourceTrack[key]!==undefined)t[key]=sourceTrack[key];
        sources=[{...winner,k:winner.cacheKey||winner.k}];srcIdx=0;
        audio.src=winner.u;audio.dataset.src=winner.remoteUrl||winner.u;audio.dataset.id=sourceTrack.id;
    }
    function refreshPresentation(track) {
        const target=playing,revision=presentationRevision;if(!track||!target||track.pending)return;
        const current=()=>playing===target&&presentationRevision===revision;
        if(track!==target&&!target.cover&&track.cover)target.cover=track.cover;
        onChange?.();
        if(!track.cover)resolveCover(track).then(ok=>{if(ok&&current()){if(track!==target&&!target.cover)target.cover=track.cover;save();onChange?.();}}).catch(()=>{});
        const key=(track.src||'n')+':'+track.id+':'+str(track.lrc);
        if(lrcFor===key&&(lrc.length||lyricJobKey===key))return;
        lrcFor=key;lyricJobKey=key;
        lyricOf(track).then(lines=>{if(current()&&lrcFor===key){lrc=lines;onChange?.('state');}}).catch(()=>{}).finally(()=>{if(current()&&lyricJobKey===key)lyricJobKey='';});
    }
    async function play(i,{continueFailures=false,playlist=st(),position=0,platform,switching=false,prepared}={}) {
        clearWarmNext();
        clearTimeout(skipTimer);if(!continueFailures)failedTracks.clear();
        const s = playlist;
        if (i != null) { s.idx = Math.max(0, Math.min(s.list.length - 1, i)); save(); }
        const t = s.list[s.idx]; if (!t) return;
        startAt = Number.isFinite(position) && position > 0 ? position : 0;
        selectedPlatform = platform || '';
        const last = t.lastSource;
        preferredPlatform = platform === undefined && ['qq', 'netease'].includes(last?.platform) ? last.platform : '';
        const age = Date.now() - last?.at;
        cachedSource = last && !last.track?.qqPreview && (preferredPlatform || selectedPlatform === last.platform)
            && /^https?:/.test(last.url) && age >= 0 && age < SOURCE_CACHE_MS ? last : null;
        manualSwitch=switching;
        if(!switching || playing!==t)excludedSources=new Set();
        if(s.mode==='shuffle'){
            if(!shuffleRounds.has(s))shuffleRounds.set(s,new Set());
            shuffleRounds.get(s).add(shuffleKey(t));
        }
        const revision=++playRevision;stopWait?.();watchdog.clear();raceController?.abort();sourceRace=null;releaseSource();
        delete audio.dataset.tried;delete audio.dataset.src;recoveryFailed=false;resolving=true;sources=[];srcIdx=0;sourceTrack=t;
        media.prepare();
        if(playing&&(!audio.paused||audio.ended))media.transition();
        playing = t; swapped = false;
        presentationRevision++;lrc=[];lrcFor='';lyricJobKey='';
        if(!prepared){audio.pause();audio.removeAttribute('src');audio.load();}
        onStart?.(s, t, startAt);
        onChange?.();
        if(prepared){
            resolving=false;applySource(prepared,t);
            // 不经过异步检测，在 ended / 系统下一首回调内立刻对同一个 audio 调用 play。
            const started=startAudio();
            refreshPresentation(sourceTrack);
            const ok=await started;
            if(revision!==playRevision)return;
            if(ok){if(!audio.paused){startAt=0;failedTracks.clear();prepareNext();}onChange?.();return;}
            return fallback();
        }
        // AI 选的歌只有歌名和歌手：第一次放时才去搜，搜到的结果直接写回这首（下次不用再搜）
        if (t.pending) {
            if (!resolve){resolving=false;finishFailure('暂时没搜到歌曲');return;}
            onStatus(`正在找《${t.title}》…`); onChange?.();
            try { await waitStep(resolve(t)); } catch (e) { if(playing!==t||revision!==playRevision)return;resolving=false;finishFailure('暂时没搜到歌曲',e?.message||'没找到这首歌');return; }
            if (playing !== t || revision !== playRevision) return;
        }
        refreshPresentation(t);
        sourcePlatform=t.src==='qq'?'qq':'netease';sourcePreview=false;resolving=false;
        return fallback();
    }
    const next = (auto) => {
        const s = st(); if (!s.list.length) return;
        if (s.mode === 'one' && auto) { clearWarmNext();audio.currentTime = 0; audio.play().catch(() => {}); return; }
        const plan=warmValid(warmNext)?warmNext:null;
        let prepared;
        if(plan){
            s.idx=plan.index;
            if(plan.round)shuffleRounds.set(s,plan.round);
            prepared=plan.winner;plan.winner=null;warmNext=null;plan.controller.abort();
        }else s.idx = s.mode === 'shuffle' ? shuffleNext(s,s.list.map((_,index)=>index)) : (s.idx + 1) % s.list.length;
        save(); return play(undefined,{prepared});
    };
    const prev = () => { const s = st(); if (!s.list.length) return; s.idx = (s.idx - 1 + s.list.length) % s.list.length; save(); play(); };
    audio.addEventListener('ended', () => { if(!rejectPreview()&&!checkSleepTimer())next(true); });
    function rejectPreview() {
        if(!playing||!sourceTrack||!audio.src||recoveryFailed||resolving)return false;
        const expected=Math.max(sourceTrack.dur||0,playing.dur||0);
        if(!sourceTrack.qqPreview&&!isPreviewDuration(audio.duration,expected))return false;
        const url=audio.dataset.src;
        if(playing.lastSource?.url===url)delete playing.lastSource;
        if(playing.okUrl===url){delete playing.okUrl;delete playing.okAt;delete playing.ok;}
        sourcePreview=true;
        cancelAudioAttempt?.();
        save();
        finishFailure('已跳过疑似试听片段','这个链接疑似试听或不完整片段','检测到疑似试听或不完整片段');
        return true;
    }
    audio.addEventListener('loadedmetadata', () => {
        if(rejectPreview())return;
        if (startAt && Number.isFinite(audio.duration) && startAt < audio.duration) audio.currentTime = startAt;
    });
    audio.addEventListener('durationchange', rejectPreview);
    // 现在在干嘛：给界面那一行小字
    const where = (platform = sourcePlatform) => (platform==='qq'?'QQ 音乐':'网易云');
    audio.addEventListener('loadstart', () => {if(playing&&!recoveryFailed)onStatus('正在加载…');});
    audio.addEventListener('waiting', () => {if(playing&&!recoveryFailed){onStatus('缓冲中…（网不好会慢一点）');watchdog.arm();}});
    audio.addEventListener('stalled', () => {if(playing&&!recoveryFailed){onStatus('卡住了，正在检查播放进度…');watchdog.arm();}});
    audio.addEventListener('playing', () => {if(playing&&!recoveryFailed)onStatus('正在播放 · ' + where()+(sourcePlatform==='qq'&&sourcePreview?' · 试听':''));});
    audio.addEventListener('pause', () => { if (!recoveryFailed&&!audio.ended&&audio.currentTime>0)onStatus('暂停了'); });
    // All sources for this song failed: skip within a bounded failure round, even in repeat-one mode.
    function finishFailure(status='放不了',message='可用音源检测失败，点播放可重新检测',reason='') {
        if(recoveryFailed)return;clearWarmNext();recoveryFailed=true;watchdog.clear();releaseSource();raceController?.abort();sourceRace=null;
        audio.pause();audio.removeAttribute('src');audio.load();
        if(selectedPlatform){
            media.release();
            onStatus(reason||where(selectedPlatform)+'暂时放不了，可以再换一个音源。');
            onChange?.('state');
            return;
        }
        const failed=playing,s=st(),list=s.list,revision=playRevision;
        if(failed)failedTracks.add(trackIdentity(failed));
        const candidates=Array.from({length:list.length},(_,offset)=>(s.idx+offset+1)%list.length).filter(index=>!failedTracks.has(trackIdentity(list[index])));
        if(candidates.length){
            const index=s.mode==='shuffle'?shuffleNext(s,candidates):candidates[0],target=list[index];
            onStatus((reason||'这首暂时放不了')+'，正在跳到下一首…');onChange?.('info',`《${failed?.title||'当前歌曲'}》${reason||'暂时放不了'}，跳过这首`);
            skipTimer=setTimeout(()=>{if(playRevision===revision&&recoveryFailed){const live=st(),index=live.list.indexOf(target);if(live===s&&index>=0)play(index,{continueFailures:true});}},0);
        }else{media.release();onStatus(status);onChange?.('error',failedTracks.size>1?'歌单里的歌曲都暂时放不了，点播放可重新检测':message);}
    }
    async function fallback() {
        const t=playing,revision=playRevision;if(!t||recoveryFailed)return;
        if(fallbackJob&&fallbackRevision===revision)return fallbackJob;
        fallbackRevision=revision;
        const current=()=>playing===t&&playRevision===revision&&!recoveryFailed;
        const work=(async()=>{
            while(current()){
                if(!sourceRace){
                    raceController?.abort();raceController=new AbortController();
                    const attempts=excludedSources;
                    sourceRace=parallelSourceRace(t,{signal:raceController.signal,platform:selectedPlatform || preferredPlatform,cached:cachedSource,onResult:(entry,result)=>{
                        if(result==='unavailable')attempts.add(entry.u);
                    }});
                }
                const platform = selectedPlatform || preferredPlatform;
                onStatus(platform?'正在检测'+where(platform)+'音源…':'正在并行检测网易云 / QQ 音源…');
                const round=new AbortController();
                const winner=await waitStep(sourceRace.next(excludedSources,round.signal),()=>round.abort());
                if(!current()){winner?.dispose?.();return;}
                if(!winner){
                    if(round.signal.aborted)continue;
                    // 链接过期就先在原平台找新链接，最后才尝试其他平台。
                    if(cachedSource || preferredPlatform){
                        if(cachedSource)cachedSource=null;
                        else preferredPlatform='';
                        raceController?.abort();sourceRace=null;
                        continue;
                    }
                    if(manualSwitch){
                        manualSwitch=false;
                        if(!audio.src){recoveryFailed=true;media.release();}
                        onStatus('这首歌没有其他可用音源');
                        return;
                    }
                    finishFailure();return;
                }
                applySource(winner,t);
                refreshPresentation(sourceTrack);onStatus('音源已就绪 · '+where());
                if(await startAudio()){
                    if(!current())return;
                    manualSwitch=false;
                    if (!audio.paused) startAt = 0;
                    failedTracks.clear();raceController?.abort();sourceRace=null;onChange?.();return;
                }
            }
        })();
        fallbackJob=work;
        try{await work;}finally{if(fallbackRevision===revision)fallbackJob=null;}
    }
    audio.addEventListener('playing', () => {
        if(recoveryFailed)return;watchdog.clear();
        const t = playing, k = sources[srcIdx]?.k;
        const url = audio.dataset.src;
        if (!t || !sourceTrack || !k || !/^https?:/.test(url || '')) return;
        const { id, dur, lrc, qqPreview } = sourceTrack;
        const at = Date.now();
        const sourceKey = JSON.stringify([t.src, t.id, sourcePlatform, id, k, url]);
        if (sourceKey === confirmedSource && t.lastSource?.url === url) return;
        confirmedSource = sourceKey;
        // 收录平台和实际播放平台可以不同，记下这次真正播出的来源。
        t.lastSource = { platform: sourcePlatform, kind: k, key: sources[srcIdx].key, url, at, track: { id, dur, lrc, qqPreview } };
        if (!swapped) { t.ok = k; t.okUrl = url; t.okAt = at; }
        save();
    });
    audio.addEventListener('pause', () => watchdog.clear());
    audio.addEventListener('error', () => { watchdog.clear(); if (audio.src&&!recoveryFailed&&!resolving&&!cancelAudioAttempt) { if(Number.isFinite(audio.currentTime)&&audio.currentTime>0)startAt=audio.currentTime; fallback(); } });
    audio.addEventListener('play', () => onChange?.('state'));
    audio.addEventListener('pause', () => onChange?.('state'));
    const pausePlayback=()=>{clearWarmNext();manualSwitch=false;clearTimeout(skipTimer);playRevision++;stopWait?.();raceController?.abort();sourceRace=null;resolving=false;watchdog.clear();audio.pause();media.release();};
    const resume = async () => {
        if (recoveryFailed || audio.error || !audio.src || !playing) return play(undefined, { position: resumePosition?.(playing || cur()), platform: selectedPlatform || undefined });
        media.prepare();
        if(!await startAudio())return fallback();
    };
    const media = attachMediaSession(audio,{track:()=>playing,play:resume,pause:pausePlayback,next:()=>next(false),prev});
    let sleepUntil=0,sleepTimer=0;
    function checkSleepTimer() {
        if(!sleepUntil||Date.now()<sleepUntil)return;
        setSleepTimer(0);
        pausePlayback();
        onStatus('定时已到，已暂停');
        return true;
    }
    function setSleepTimer(minutes) {
        clearTimeout(sleepTimer);
        sleepUntil=minutes>0?Date.now()+minutes*60000:0;
        if(sleepUntil)sleepTimer=setTimeout(checkSleepTimer,minutes*60000);
        onChange?.('state');
    }
    audio.addEventListener('timeupdate', () => {if(!checkSleepTimer())prepareNext();});
    audio.addEventListener('playing', prepareNext);
    audio.addEventListener('playing', watchdog.arm);
    document.addEventListener('visibilitychange', () => {
        checkSleepTimer();
        prepareNext();
        watchdog.clear();
        if (!document.hidden && !audio.paused) watchdog.arm();
    });
    function stop() {
        clearWarmNext();
        startAt = 0;
        manualSwitch=false;
        selectedPlatform = ''; preferredPlatform = ''; cachedSource = null;
        clearTimeout(skipTimer);failedTracks.clear();playRevision++;presentationRevision++;stopWait?.();raceController?.abort();sourceRace=null;releaseSource();resolving=false;recoveryFailed=false;sourceTrack=null;playing=null;confirmedSource='';sourcePlatform='';sourcePreview=false;sources=[];srcIdx=0;lrc=[];lrcFor='';watchdog.clear();
        audio.pause();media.release();audio.removeAttribute('src');delete audio.dataset.src;delete audio.dataset.id;delete audio.dataset.tried;audio.load();
        try { if(navigator.mediaSession)navigator.mediaSession.metadata=null; } catch { /* Optional host API. */ }
        onStatus('');onChange?.();
    }
    return {
        audio, play, next, prev, stop, setSleepTimer, sleepUntil:()=>sleepUntil,
        source:()=>({platform:sourcePlatform,preview:sourcePreview}),
        skipSource() {
            if(!playing || recoveryFailed){
                const track=playing || cur();
                if(track)return play(undefined,{position:resumePosition?.(track),platform:'',switching:true});
                return;
            }
            if(resolving || manualSwitch)return;
            clearTimeout(skipTimer);
            watchdog.clear();
            startAt=audio.readyState?audio.currentTime:resumePosition?.(playing)||0;
            selectedPlatform='';preferredPlatform='';cachedSource=null;
            raceController?.abort();sourceRace=null;
            // 旧收藏可能只有缓存地址，仍需避开它对应的接口。
            const active=sources[srcIdx];
            if(active && active.key==='last-played'){
                const id=sourceTrack.id;
                if(active.platform==='qq')excludedSources.add('qq:'+id+':saved');
                else for(const kind of [active.k,'saved:'+active.k])excludedSources.add('netease:'+id+':'+kind);
            }
            manualSwitch=true;
            onStatus('正在找下一个音源…');
            return fallback();
        },
        toggle: () => (audio.paused ? resume() : pausePlayback()),
        seek: frac => { if (audio.duration) audio.currentTime = audio.duration * frac; },
        current: () => playing || cur(), playing: () => !recoveryFailed&&!audio.paused,
        lyric: () => lrc, line: () => lineAt(lrc, audio.currentTime || 0),
        add(t, andPlay, s = st()) {
            let i = s.list.findIndex(x => trackIdentity(x) === trackIdentity(t));
            if (i < 0) { s.list.push(t); i = s.list.length - 1; }
            save(); if (andPlay) play(i); else onChange?.();
            return i;
        },
        remove(i, s = st()) { if(!Number.isInteger(i)||!s.list[i])return;const removed=s.list.splice(i,1)[0];if(i<s.idx)s.idx--;s.idx=Math.max(0,Math.min(s.idx,s.list.length-1));if(playing===removed)stop();save();onChange?.(); },
        mode() { clearWarmNext();const s = st(); s.mode = { all: 'one', one: 'shuffle', shuffle: 'all' }[s.mode || 'all']; shuffleRounds.delete(s); save(); onChange?.();prepareNext(); },
    };
}
