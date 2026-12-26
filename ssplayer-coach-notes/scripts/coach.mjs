#!/usr/bin/env node
import fs from 'node:fs';
import {parseArgs} from 'node:util';
import {small,courseFrom} from './course.mjs';
import './core.js';
const C=globalThis.Coach;
const options=Object.fromEntries(['media','routine','mapping','video','pdf','audio-dir','timeline','cover','catalog','out','index','plan','name'].map(k=>[k,{type:'string'}]));
const write=(file,buf)=>{C.requireIt(file,'请指定输出路径 --out。');fs.writeFileSync(file,buf,{flag:'wx',mode:0o600});};
const get=f=>fs.readFileSync(new URL(f,import.meta.url),'utf8');
const json=path=>JSON.parse(small(path,24*1048576));
const embed=d=>JSON.stringify(d).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
function makeHTML(course,plan){
  if(plan)C.resolve(course,plan);
  const parts={STYLE:get('../assets/style.css'),DATA:embed({course,plan}),CORE:get('core.js'),LANG:get('language.js'),APP:get('../assets/app.js')};
  return get('../assets/page.html').replace(/@@(STYLE|DATA|CORE|LANG|APP)@@/g,(_,k)=>parts[k]);
}
function describe(c){
  return {course:c.name,courseID:c.id,tracks:c.tracks.length,cues:c.tracks.reduce((n,t)=>n+t.cues.length,0),
    noCues:c.tracks.filter(t=>!t.cues.length).map(t=>t.key),videoSections:c.tracks.filter(t=>t.sync).length,pdfPages:Object.keys(c.pages||{}).length,printedTimes:Object.values(c.pages||{}).reduce((a,b)=>a+b.marks.length,0),issues:c.issues,waveCount:c.waveCount||0,skipped:c.skipped,source:c.source,timelineVerified:c.timelineVerified,
    canExport:c.ready,warning:c.warning};
}
function readIndex(path){
  const raw=small(path,24*1048576).toString('utf8');
  const start='<script id="payload" type="application/json">';
  let d;
  if(raw.startsWith('<!doctype html>')){
    const i=raw.indexOf(start),end=raw.indexOf('</script>',i+start.length);
    C.requireIt(i>=0&&end>i,'请选择本 Skill 生成的入口。');
    d=JSON.parse(raw.slice(i+start.length,end)).course;
  }else d=JSON.parse(raw);
  C.requireIt(d?.format==='ssplayer.coach-course.v2'&&['originals','portable'].includes(d.sourceKind)&&Array.isArray(d.tracks),'请使用 make 生成的索引或空白入口。');
  return d;
}
async function pass(){
  C.requireIt(!process.stdin.isTTY,'只接受通过受保护的标准输入传入的密码。可直接在网页里自行设置。');
  const a=[];let n=0;
  for await (const p of process.stdin){n+=p.length;C.requireIt(n<1024,'密码过长。');a.push(p);}
  return Buffer.concat(a).toString('utf8').replace(/\r?\n$/,'');
}
async function main(){
  const {values:o,positionals:[op,file,second]}=parseArgs({allowPositionals:true,options});
  const ask='先发一套未加密的课程文件夹或自制包，里面要有每首歌的原始音乐。视频、原谱 PDF 和动作表有就一起放进来。我会先检查素材，生成一份空白备课页。无需旧笔记或密码。';
  if(!op)return console.log(ask+'\n命令帮助请运行 node scripts/coach.mjs help');
  if(op==='help')return console.log('make FOLDER_OR_ROUTINE --out PAGE.html [--media copy|link|ask] [--routine BC109] [--video FILE] [--pdf FILE] [--mapping FILE] [--index COURSE.json] [--cover COVER.jpg] [--audio-dir AUDIO_FOLDER] [--timeline TIMELINE.json] [--plan PLAN.json]\nscan FOLDER_OR_ROUTINE [--timeline TIMELINE.json]\nfind COURSE.json [T2|QUERY]\nreview COURSE.json PLAN.json\ncheck COURSE.json NOTES.ssnote < password-stdin\nexport COURSE.json PLAN.json --out NEW.ssnote [--name 署名] < password-stdin');
  if(op==='make'||op==='scan'){
    C.requireIt(file&&fs.existsSync(file),ask);
    if(op==='make'){
      C.requireIt(o.out?.toLowerCase().endsWith('.html'),'请指定新 HTML 路径。');
      C.requireIt(!fs.existsSync(o.out)&&(!o.index||(!fs.existsSync(o.index)&&o.index!==o.out)),'输出路径已占用，原文件保留。请使用新路径。');
    }else {delete o.out;}
    const course=courseFrom(file,o);
    if(op==='make'){
      const page=makeHTML(course,o.plan&&json(o.plan));
      if(o.index){const {cover,pages,...index}=course;index.tracks=course.tracks.map(({wave,...t})=>t);write(o.index,JSON.stringify(index,null,2));}
      write(o.out,page);
    }
    console.log(JSON.stringify(describe(course),null,2));return;
  }
  const c=readIndex(file);
  if(op==='find'){
    await import('./language.js');
    console.log(c.name,c.id);
    for(const t of c.tracks){
      const all=second?.toUpperCase()===t.key.toUpperCase();
      const cues=second?t.cues.filter(x=>all||CoachLang.matches(x,second)):[];
      if(second&&!all&&!cues.length&&!t.title.toLowerCase().includes(second.toLowerCase()))continue;
      console.log(t.key,t.role,t.title,C.stamp(t.duration),t.variant);
      for(const x of cues)console.log(' ',x.id,C.stamp(x.time),x.block,x.action.replace(/\s+/g,' '),x.counts,x.reps,x.music,x.detail.replace(/\n+/g,' / '));
    }
    return;
  }
  if(op==='check'){
    const bytes=small(second,C.limit+56);
    const a=await C.openNote(bytes,await pass()),matched=C.match(c,a);
    console.log(JSON.stringify({matched:matched.map(({t,b})=>[t.key,b.notes.length,b.notes.filter(x=>x.time==null).length]),version:a.version}));
    return;
  }
  if(op==='export'||op==='review'){
    const plan=json(second),rows=C.resolve(c,plan),{next,added}=C.apply(c,C.blank(c,o.name),rows);
    if(op==='export'){
      const a=C.archive(c,next),key=await pass(),bytes=await C.seal(a,key);
      C.match(c,await C.openNote(bytes,key));write(o.out,bytes);
    }
    console.log(JSON.stringify({course:c.name,canExport:c.ready,added,skippedDuplicates:rows.length-added,
      anchors:rows.map(x=>[c.tracks[x.j].key,C.stamp(x.at)])}));
    return;
  }
  throw new Error('未知命令，请运行 help。');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
