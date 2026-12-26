/* Shared browser / Node codec. SSplayer RoutineNotesArchive v2, SSNOTE01. */
(() => {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder('utf-8',{fatal:true});
  const uuid = () => crypto.randomUUID().toUpperCase();
  const idOK = x => typeof x==='string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(x);
  const now = () => Date.now()/1000-978307200;
  const size = s => enc.encode(s).length;
  const limit = 8*1024*1024;
  function requireIt(condition,message) { if (!condition) throw new Error(message); }
  const eqRelease=(a,b)=>a?.programID===b.programID && a.releaseID===b.releaseID;
  const tracksFor=(course,t)=>course.tracks.filter(x=>x.key===t);
  function identity(course,t) {
    return {version:1,kind:'music',release:course.release,catalogTrackID:t.catalog,variant:t.variant,contentSHA256:t.sha};
  }
  function blank(course,name='我的教练笔记') {
    return {edition:{id:uuid(),name}, books:course.tracks.map(t=>({
      id:uuid(),trackID:uuid(),title:t.title,identity:identity(course,t),notes:[]
    }))};
  }
  const graphemes = s=>typeof Intl.Segmenter==='function' ? [...new Intl.Segmenter().segment(s)].length : [...s].length;
  function validateEdition(e) {
    requireIt(e && idOK(e.id) && typeof e.name==='string' && e.name.trim() && !/[\p{Cc}\p{Cf}]/u.test(e.name)
      && size(e.name)<=256 && graphemes(e.name)<=80,'署名需为 1–80 字，不能含控制字符，最多 256 字节。');
  }
  function validateNote(n,d) {
    requireIt(idOK(n.id) && idOK(n.revisionID) && Number.isFinite(n.modifiedAt),'笔记 ID 或修订信息无效。');
    requireIt(typeof n.text==='string' && n.text.trim() && size(n.text)<=32768,'请填写笔记正文，每条不超过 32 KB。');
    requireIt(n.time==null || (Number.isFinite(n.time) && n.time>=0 && n.time<=d),'定位超出本节时长。');
  }
  function match(course,a) {
    requireIt(course.ready,course.warning||'当前项目暂不支持 App 回导。');
    requireIt(a?.format==='SSplayer.routine-notes' && ((a.version===1 && a.edition==null)||a.version===2)
      && eqRelease(a.release,course.release),'笔记版本或套路不匹配。请使用相同套路的文件。');
    if(a.version===2) validateEdition(a.edition);
    requireIt(Array.isArray(a.sections)&&a.sections.length>0&&a.sections.length<=500,'没有可导入的笔记或节数过多。');
    const seenBooks=new Set(), seenTracks=new Set();
    let count=0;
    const pairs=a.sections.map(s=>{
      const b=s.notebook, i=b?.identity;
      requireIt(idOK(b?.id)&&idOK(b.trackID)&&b.edition==null && typeof b.title==='string' && size(b.title)<=4096 &&
        !seenBooks.has(b.id.toLowerCase()) && Array.isArray(b.notes) && b.notes.length && b.notes.length<=2000,'笔记本结构或条数不符合 App 要求。');
      if(b.songTags!=null){
        const g=b.songTags;
        requireIt(Array.isArray(g.values) && g.values.length<=3 && Number.isFinite(g.modifiedAt) && idOK(g.revisionID)
          && g.values.every(s=>typeof s==='string' && s && s.trim()===s && graphemes(s)<=24 && !/[\p{Cc}\p{Cf}]/u.test(s))
          && new Set(g.values.map(s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase())).size===g.values.length,'歌曲标签无效。');
      }
      seenBooks.add(b.id.toLowerCase());
      requireIt(i?.version===1 && i.kind==='music' && eqRelease(i.release,course.release) &&
        Number.isFinite(s.duration) && s.duration>0 && s.duration<=86400,'无效的曲目身份或时长。');
      const candidates=course.tracks.filter(t=>t.code===s.sectionCode && i.catalogTrackID===t.catalog && i.variant===t.variant &&
        t.sha===i.contentSHA256 && Math.abs(s.duration-t.duration)<=1);
      const t=candidates[0];
      requireIt(candidates.length===1 && !seenTracks.has(t.key),'有歌曲版本、音频指纹或时长不一致，或出现多重匹配。未改动当前笔记。');
      seenTracks.add(t.key);
      const ids=new Set();
      for(const n of b.notes){
        validateNote(n,Math.min(s.duration,t.duration));
        const id=n.id.toLowerCase();
        requireIt(!ids.has(id),'同一本内有重复的笔记 ID。');ids.add(id);count++;
      }
      return {t,b};
    });
    requireIt(count<=50000 && size(JSON.stringify(a))<=limit,'笔记数量或体积超出 App 限制。');
    return pairs;
  }
  function restore(course,a) {
    const pairs=match(course,a), state=blank(course,'共享笔记');
    if(a.edition) state.edition={id:a.edition.id,name:a.edition.name};
    for (const {t,b} of pairs) {
      const book=state.books[course.tracks.indexOf(t)];
      book.id=b.id; book.trackID=b.trackID; book.title=b.title;
      book.notes=b.notes.map(n=>({id:n.id,revisionID:n.revisionID,modifiedAt:n.modifiedAt,text:n.text,...(n.time!=null?{time:n.time}:{})}));
      if(b.songTags!=null)book.songTags={values:b.songTags.values,revisionID:b.songTags.revisionID,modifiedAt:b.songTags.modifiedAt};
    }
    return state;
  }
  function archive(course,state) {
    const sections=[];
    state.books.forEach((book,j)=>{
      if(!book.notes.length) return;
      const t=course.tracks[j]; sections.push({sectionCode:t.code,duration:t.duration,notebook:book});
    });
    const a={format:'SSplayer.routine-notes',version:2,release:course.release,edition:state.edition,sections};
    match(course,a);
    return a;
  }
  async function keyFor(password,header,op) {
    requireIt(globalThis.crypto?.subtle,'请在支持 Web Crypto 的 Safari、Chrome 或 Edge 中打开本地文件。');
    const p=enc.encode(password.normalize('NFC'));
    requireIt(password.trim() && p.length<=256,'密码不能为空，不能超过 256 字节。');
    const base=await crypto.subtle.importKey('raw',p,'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:header.slice(12,28)},base,
      {name:'AES-GCM',length:256},false,[op]);
  }
  async function seal(a,password) {
    const bytes=enc.encode(JSON.stringify(a)); requireIt(bytes.length<=limit,'笔记超过 8 MiB。');
    const h=crypto.getRandomValues(new Uint8Array(40));
    h.set(enc.encode('SSNOTE01'));new DataView(h.buffer).setUint32(8,600000,false);
    const additionalData=h.slice(0,28), iv=h.slice(28),key=await keyFor(password,h,'encrypt');
    const box=await crypto.subtle.encrypt({name:'AES-GCM',additionalData,iv},key,bytes);
    const result=new Uint8Array(40+box.byteLength);result.set(h);result.set(new Uint8Array(box),40);return result;
  }
  async function openNote(bytes,password) {
    requireIt(bytes.length>56 && bytes.length<=limit+56 && dec.decode(bytes.slice(0,8))==='SSNOTE01' &&
      new DataView(bytes.buffer,bytes.byteOffset,bytes.length).getUint32(8,false)===600000,'无法识别文件头或笔记大小不符。');
    const additionalData=bytes.slice(0,28),iv=bytes.slice(28,40),key=await keyFor(password,additionalData,'decrypt');
    try {
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',additionalData,iv},key,bytes.slice(40));
      return JSON.parse(dec.decode(clear));
    }catch{throw new Error('密码不符或文件损坏。原有笔记未改动。');}
  }
  function time(s) {
    if(typeof s==='number')return s;
    const m=String(s).trim().match(/^(\d{1,4})[:：]([0-5]\d(?:\.\d+)?)$/);
    return m?Number(m[1])*60+Number(m[2]):NaN;
  }
  function stamp(n) {
    if(n==null)return '本节全局';
    const v=Math.round(n*1000);
    return String(Math.floor(v/60000)).padStart(2,'0')+':'+String(Math.floor(v%60000/1000)).padStart(2,'0')+
      (v%1000?'.'+String(v%1000).padStart(3,'0').replace(/0+$/,''):'');
  }
  const samePoint=(a,b)=>a==null||b==null ? a==null&&b==null : Math.round(a*1000)===Math.round(b*1000);
  function create(text,at,old) {
    text=text.trim();
    if(old && old.text===text && samePoint(old.time,at))return old;
    return {id:old?.id||uuid(),revisionID:uuid(),modifiedAt:now(),text,...(at!=null?{time:at}:{})};
  }
  // Track-relative and long-form video seconds are two distinct clocks.
  function project(t,n,from){
    const a=t.sync?.anchors;
    if(!a || a.length<2 || !Number.isFinite(n) || n<a[0][from] || n>a.at(-1)[from])return null;
    const to=1-from;
    for(let i=1;i<a.length;i++){
      const start=a[i-1],end=a[i];
      if(n>end[from])continue;
      if(n===start[from])return start[to];
      if(n===end[from])return end[to];
      const span=end[from]-start[from];if(!(span>0))return null;
      return start[to]+(end[to]-start[to])*((n-start[from])/span);
    }
    return null;
  }
  const toVideo=(track,seconds)=>project(track,seconds,1);
  function captured(course,seconds){
    const hit=fromVideo(course,seconds);
    if(!hit)return null;
    const music=course.tracks[hit.j];
    const tick=Math.round(hit.at*1000);
    const cue=music.cues.find(c=>Math.round(c.time*1000)===tick);
    return {j:hit.j,at:cue?cue.time:Math.min(tick/1000,music.duration)};
  }
  function fromVideo(course,seconds){
    const hits=[];
    course.tracks.forEach((t,j)=>{
      const at=project(t,seconds,0);
      if(at!=null&&at>=0&&at<=t.duration)hits.push({j,at,start:t.sync.anchors[0][0],end:t.sync.anchors.at(-1)[0]});
    });
    hits.sort((a,b)=>a.start-b.start);
    // A few milliseconds of MP3 tail padding can overlap the next downbeat.
    if(hits.length===2 && hits[0].start<hits[1].start && hits[0].end-hits[1].start<=.12)return hits[1];
    return hits.length===1?hits[0]:null;
  }
  function resolve(course,plan) {
    requireIt(plan?.format==='ssplayer.coach-plan.v1' && plan.courseID===course.id,'建议单与本次课程不匹配，需用同一份课程索引生成。');
    requireIt(Array.isArray(plan.notes) && plan.notes.length && plan.notes.length<=2000,'建议单没有笔记或本批超过 2000 条。');
    return plan.notes.map((r,i)=>{
      const original=r?.original;
      requireIt(original==null||(typeof original==='string'&&size(original)<=32768),'建议单原文无效。');
      if(Object.hasOwn(r,'videoTime')){
        const p=captured(course,time(r.videoTime));
        requireIt(p && !['cue','global','time'].some(k=>Object.hasOwn(r,k)) &&
          (r.track==null||r.track===course.tracks[p.j].key),'第 '+(i+1)+' 条视频定位无法唯一对应音乐，请核对过场、录音或小节。');
        r={track:course.tracks[p.j].key,time:p.at,text:r.text};
      }
      const ts=tracksFor(course,r.track), t=ts[0];
      const fail='第 '+(i+1)+' 条建议的曲目、定位或内容无效。';
      requireIt(ts.length===1 && typeof r.text==='string' && ['cue','time','global'].filter(k=>Object.hasOwn(r,k)).length===1,fail);
      let at;
      if(r.global===true)at=null;
      else if(typeof r.cue==='string'){
        const c=t.cues.find(c=>c.id===r.cue); requireIt(c,fail);at=c.time;
      }else{requireIt(Object.hasOwn(r,'time'),fail);at=time(r.time);}
      const n=create(r.text,at);validateNote(n,t.duration);
      return {j:course.tracks.indexOf(t),at,text:n.text,...(original?{original}:{})};
    });
  }
  function apply(course,state,rows) {
    const next=structuredClone(state);let added=0;
    for(const {j,at,text} of rows) {
      const book=next.books[j], t=course.tracks[j];
      const n=create(text,at);validateNote(n,t.duration);
      if(book.notes.some(x=>samePoint(x.time,n.time)&&x.text===n.text))continue;
      book.notes.push(n); added++;
    }
    if(course.ready && added)archive(course,next);
    return {next,added};
  }
  globalThis.Coach={uuid,now,limit,requireIt,blank,validateNote,validateEdition,match,restore,archive,seal,openNote,
    time,stamp,samePoint,create,resolve,apply,toVideo,fromVideo,captured};
})();
