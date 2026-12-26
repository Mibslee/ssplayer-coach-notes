import fs from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {courseFrom} from '../scripts/course.mjs';
import '../scripts/language.js';
const C=globalThis.Coach,L=globalThis.CoachLang;
const d={ready:true,id:'fixture',name:'BC1',release:{programID:'bodycombat',releaseID:'1'},
  tracks:[{key:'T1',code:'T1',sha:'a'.repeat(64),catalog:'bodycombat:1:test',variant:'standard',duration:180,title:'Example',cues:[
    {id:'C1',time:0,action:'Stand',detail:'PREVIEW: L front kick'},
    {id:'C2',time:9.25,action:'L FRONT KICK'},
    {id:'C3',time:51,action:'R FRONT KICK'}]}]};
const plan={format:'ssplayer.coach-plan.v1',courseID:d.id,notes:[
  {track:'T1',global:true,text:'整首'}, {track:'T1',time:'00:00',text:'零秒'},
  {track:'T1',cue:'C2',text:'第一句'}, {track:'T1',time:9.25,text:'第二句'}]};
const rows=C.resolve(d,plan),blank=C.blank(d);
const state=C.apply(d,blank,rows).next, file=C.archive(d,state);
test('blank start, append, non-destructive, same-time cues, zero vs general',()=>{
  assert.equal(blank.books[0].notes.length,0);assert.equal(C.apply(d,state,rows).added,0);
  assert.deepEqual(state.books[0].notes.map(n=>n.time),[undefined,0,9.25,9.25]);
  assert.deepEqual(C.restore(d,file),state);assert.throws(()=>C.archive(d,blank));
  const old=state.books[0].notes[0],update=C.create('new',null,old);
  assert.equal(update.id,old.id);assert.notEqual(update.revisionID,old.revisionID);
  assert.equal(C.create(old.text,null,old),old);
});
test('archive envelope Unicode, repeated exports, wrong password, authentication',async()=>{
  const pw='临时'+C.uuid()+'é';
  const a=await C.seal(file,pw),b=await C.seal(file,pw);
  assert.notDeepEqual(a,b);assert.deepEqual(await C.openNote(a,pw.normalize('NFD')),file);
  await assert.rejects(C.openNote(a,'other'));a[a.length-1]^=1;await assert.rejects(C.openNote(a,pw));
  await assert.rejects(C.seal(file,'  '));await assert.rejects(C.openNote(new Uint8Array(10),pw));
});
test('mismatched recording, duration, ambiguous track, invalid text and wrong plan rejected',()=>{
  for(const [key,value] of [['duration',182],['sha','b'.repeat(64)],['catalog','x'],['variant','bonus'],['code','T2']]){
    const copy=structuredClone(d);copy.tracks[0][key]=value;assert.throws(()=>C.match(copy,file));
  }
  const copy=structuredClone(d);copy.tracks.push(copy.tracks[0]);assert.throws(()=>C.match(copy,file));
  for(const note of [{global:false},{time:-1},{time:181},{time:'00:90'},{cue:'unknown'},{time:0,global:true},{time:0,text:' '}])
    assert.throws(()=>C.resolve(d,{...plan,notes:[{track:'T1',text:'ok',...note}]}));
  assert.throws(()=>C.resolve(d,{...plan,courseID:'other'}));
  assert.throws(()=>C.archive({...d,ready:false},state));
});
test('language navigation distinguishes instruction/preview, ambiguity and millisecond precision',()=>{
  assert.equal(L.parseLine(d,'第1首第二次前踢：激励',0).at,51);
  assert.equal(L.parseLine(d,'第1首第一次前踢：教学',0).at,9.25);
  assert.throws(()=>L.parseLine(d,'前踢：提醒',0));
  assert.throws(()=>L.parseLine(d,'第2首 00:01 不匹配',0));
  assert.equal(L.parseLine(d,'第1首全局：今天',0).at,null);
  assert.equal(L.parseLine(d,'T1 00:00 你好',0).at,0);
  assert.equal(L.parseLine(d,'第1首 01:09.125 再来',0).at,69.125);
});
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
test('unlocked routine must include valid matching music bytes',()=>{
  const temp=fs.mkdtempSync(join(tmpdir(),'coach-'));
  const path=join(temp,'local.ssroutine');
  try{
    const data=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration=6','-codec:a','libmp3lame','-f','mp3','pipe:1']);
    const sha256=createHash('sha256').update(data).digest('hex');
    const manifest={schemaVersion:1,program:'BP',routine:'101',revision:1,music:[{section:'T1',duration:6,variant:'standard',title:'Test',asset:{ext:'mp3',bytes:data.length,sha256},cues:[{time:0,action:'TEST',block:1}]}]};
    const raw=Buffer.from(JSON.stringify(manifest)),header=Buffer.alloc(12);header.write('SSRT0001');header.writeUInt32BE(raw.length,8);
    fs.writeFileSync(path,Buffer.concat([header,raw,data]));
    const c=courseFrom(path);assert(c.ready);assert.equal(c.tracks[0].cues[0].block,'Block 1');assert.equal(c.tracks[0].cues[0].time,0);
    assert(c.tracks[0].wave.length>10);
    const changed=Buffer.from(data);changed[changed.length-1]^=1;
    fs.writeFileSync(path,Buffer.concat([header,raw,changed]));
    assert.throws(()=>courseFrom(path),/指纹/);
  }finally{fs.rmSync(temp,{recursive:true});}
});
test('course cannot start with a locked package, note, video or empty directory',()=>{
  const temp=fs.mkdtempSync(join(tmpdir(),'coach-'));
  try{
    for(const ext of ['sspack','ssnote','mp4','json','ssroutine']){
      const file=join(temp,'test.'+ext);fs.writeFileSync(file,Buffer.alloc(12));assert.throws(()=>courseFrom(file));fs.unlinkSync(file);
    }
    assert.throws(()=>courseFrom(temp),/音乐/);
  }finally{fs.rmdirSync(temp);}
});
const movie={...d,tracks:[{...d.tracks[0],sync:{anchors:[[5,0],[185,180]]}},{...d.tracks[0],key:'T2',code:'T2',sync:{anchors:[[200,0],[260,58],[380,180]]}}]};
test('mapping works in both directions for starts, gaps and calibrated edits',()=>{
  assert.equal(C.fromVideo(movie,4),null);assert.equal(C.fromVideo(movie,190),null);
  assert.deepEqual(C.captured(movie,5),{j:0,at:0});
  assert.deepEqual(C.captured(movie,200),{j:1,at:0});
  assert.deepEqual(C.captured(movie,230),{j:1,at:29});
  assert.equal(C.toVideo(movie.tracks[1],119),320);
  assert.equal(C.fromVideo(movie,381),null);
  assert.deepEqual(C.captured(movie,14.2503),{j:0,at:9.25});
  const partial={...d.tracks[0],sync:{anchors:[[60,20],[143,99]]}};
  assert.equal(C.toVideo(partial,19),null);assert.equal(C.toVideo(partial,100),null);
  const overlap=structuredClone(movie);overlap.tracks[1].sync.anchors[0][0]=175;
  assert.equal(C.fromVideo(overlap,179),null);
});
test('natural language and plan agree on song identity and reject conflicting input',()=>{
  const line=L.parseLine(movie,'视频 03:50：提醒收拳',0);
  assert.deepEqual(line,{j:1,at:29,text:'提醒收拳'});
  assert.deepEqual(C.resolve(movie,{...plan,notes:[{videoTime:'03:50',text:line.text}]}),[line]);
  assert.throws(()=>L.parseLine(movie,'视频 03:10：过场',0));
  assert.throws(()=>C.resolve(movie,{...plan,notes:[{videoTime:230,track:'T1',text:'wrong'}]}));
  assert.throws(()=>C.resolve(movie,{...plan,notes:[{videoTime:230,global:true,text:'wrong'}]}));
});

test('a time alone cannot become a note, including fractional video time',()=>{
  for(const t of ['视频 03:50.123','视频 03:50：','影片 03:50 ， ','视频 03:50']){
    assert.throws(()=>L.parseLine(movie,t,0),/正文/);
  }
  assert.equal(L.parseLine(movie,'视频 03:50.123：3步',0).text,'3步');
});
test('do not assume an ordinal means a block in a repeated combination',()=>{
  const src=structuredClone(d);
  Object.assign(src.tracks[0].cues[1],{reps:'8x',action:'HOOK',detail:'KNEE x2\nFRONT KICK'});
  assert.throws(()=>L.parseLine(src,'第二次前踢：发力',0),e=>e.candidates?.length===2);
  assert.equal(L.parseLine(src,'第二段前踢：发力',0).at,51);
  assert.equal(L.parseLine(src,'第一段前踢：发力',0).at,9.25);
});
test('one millisecond resolution deduplication keeps whole-song and zero separate',()=>{
  const input=[101.123,'01:41.123',101.124,0].map(time=>({track:'T1',time,text:'稳'}));
  input.push({track:'T1',global:true,text:'稳'});
  assert.equal(C.apply(d,blank,C.resolve(d,{...plan,notes:input})).added,4);
});
test('a routine flag or unrelated mapping must not override a mixed recording',()=>{
  const folder=fs.mkdtempSync(join(tmpdir(),'mixed-'));
  try{
    const make=(i,album)=>execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency='+i*220+':duration=6','-metadata','album='+album,join(folder,'0'+i+'-Title.mp3')]);
    make(1,'BC1');make(2,'BC2');
    const mapping=join(folder,'map.json'),options={routine:'BC1',mapping};
    fs.writeFileSync(mapping,'{}');
    assert.throws(()=>courseFrom(folder,options),/BC2/);
    const sha=createHash('sha256').update(fs.readFileSync(join(folder,'02-Title.mp3'))).digest('hex');
    fs.writeFileSync(mapping,JSON.stringify({[sha]:{routine:'BC1',section:'T2'}}));
    assert.equal(courseFrom(folder,options).ready,true);
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
});

test('spoken preview preserves direction, counts, conditions, emphasis and source',()=>{
  const raw='嗯，那个，咱们先向左走 4 拍，再来，再来';
  assert.equal(L.polish(raw,'original'),raw);
  assert.equal(L.polish(raw),'咱们先向左走 4 拍，再来，再来');
  assert.equal(L.polish(raw,'cue'),'先向左走 4 拍，再来，再来！');
  assert.equal(L.polish(raw,'formal'),'我们先向左走 4 拍，再来，再来。');
  assert.equal(L.polish('【教学口令】呃，那个方向不要跳，左、左、右！\n不舒服就停。','cue'),'【教学口令】那个方向不要跳，左、左、右！\n不舒服就停。');
  assert.equal(L.polish('就是这个节奏，然后换边，2×8，4、3、2、1。'),'就是这个节奏，然后换边，2×8，4、3、2、1。');
  assert.equal(L.polish('嗯，呃，'),'嗯，呃，');
  const rows=C.resolve(d,{...plan,notes:[{track:'T1',time:0,text:L.polish(raw,'cue'),original:raw}]});
  assert.equal(rows[0].original,raw);
  const saved=C.archive(d,C.apply(d,blank,rows).next);
  assert.equal(saved.sections[0].notebook.notes[0].text,L.polish(raw,'cue'));
  assert.equal(JSON.stringify(saved).includes('那个'),false);
  assert.equal(saved.sections[0].notebook.notes[0].time,0);
});
