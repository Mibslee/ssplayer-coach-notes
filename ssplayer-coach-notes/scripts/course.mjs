import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import {createHash,createPublicKey,verify} from 'node:crypto';
import './core.js';
const {requireIt:check}=globalThis.Coach, MiB=1048576;
const digest=b=>createHash('sha256').update(b).digest('hex');
const validHash=h=>typeof h==='string' && /^[a-f0-9]{64}$/.test(h);
const str=(s,n=1000)=>typeof s==='string'?s.trim().slice(0,n):'';
const programs={BC:'bodycombat',BJ:'bodyjam',BP:'bodypump',RPM:'rpm'};
const roles={warmup:'热身',combat_1:'格斗 1',power_1:'力量 1',combat_2:'格斗 2',power_2:'力量 2',combat_3:'格斗 3',
 muay_thai:'泰拳',power_3:'力量 3',core:'核心',cooldown:'放松',back:'背部',squats:'深蹲',chest:'胸部',triceps:'肱三头肌',
 biceps:'肱二头肌',lunges:'弓步',shoulders:'肩部',functional_strength:'功能力量',dance_block_1:'舞段 1',dance_block_2:'舞段 2',
 groovedown:'放松',recovery:'恢复',pack_ride:'集体骑行',stretch:'拉伸',hills:'爬坡',intervals:'间歇',speed_work:'速度训练'};
const pins={'667f69f9acad6c03':'eFguMN/SeGGnJllk3BfuMkQDRvmBAlETegXPSvUPgG8='};
export function small(path,limit=8*MiB){
  const stat=fs.statSync(path);check(stat.isFile()&&stat.size>0&&stat.size<=limit,'所选文件为空或体积超出限制。');
  return fs.readFileSync(path);
}
function signed(env){
  const key=Object.hasOwn(pins,env.keyID)&&pins[env.keyID];
  check(key && env.schemaVersion===1,'签发方或签注版本未识别。');
  const payload=Buffer.from(env.fingerprints,'base64'),sig=Buffer.from(env.signature,'base64');
  const domain='SSplayer routine batch approval v1\0';
  const pub=createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(key,'base64').toString('base64url')},format:'jwk'});
  check(verify(null,Buffer.concat([Buffer.from(domain),payload]),pub,sig),'签名校验失败，未生成入口。');
  return JSON.parse(payload);
}
function pack(path) {
  const fd=fs.openSync(path,'r');
  try{
    const total=fs.fstatSync(fd).size;
    let offset=0;
    const read=(count,at)=>{
      check(Number.isSafeInteger(count)&&count>0&&count<=5*MiB&&at+count<=total,'文件不完整或目录长度无效。');
      const buf=Buffer.alloc(count);
      for(let cursor=0;cursor<count;){
        const n=fs.readSync(fd,buf,cursor,count-cursor,at+cursor);
        check(n,'文件未读完整。');cursor+=n;
      }
      return buf;
    };
    const header=()=>{
      const h=read(12,offset), magic=h.toString('ascii',0,8), n=h.readUInt32BE(8);
      const max={SSRS0001:MiB/2,SSRT0001:4*MiB}[magic];
      check(max&&n<=max,'请提供非加密课程文件夹、.ssroutine 或 .ssroutinesigned 原文件。');
      const bytes=read(n,offset+12);
      offset+=12+n;
      return {magic,bytes,data:JSON.parse(bytes)};
    };
    let h=header(), pre=0, approval;
    if(h.magic==='SSRS0001'){
      approval=signed(h.data);pre=offset;h=header();
      check(h.magic==='SSRT0001','已签注文件缺少原始包。');
    }
    const d=h.data;
    check(d.schemaVersion===1&&Array.isArray(d.music),'自制包版本不支持。');
    if(approval){
      check(approval.schemaVersion===1 && approval.packages.some(p=>p.program===d.program&&p.routine===d.routine&&p.revision===d.revision&&
        p.bytes===total-pre&&p.manifestSHA256===digest(h.bytes)),'签注和课程清单不一致。');
    }
    const assets=[...d.music.map(s=>s.asset),d.video?.asset,d.pdf?.asset,d.cover,d.classTemplatesFile].filter(Boolean);
    let cover;
    const slices=[],extras={};
    for(const [index,asset] of assets.entries()){
      const slice={start:offset-pre,length:asset.bytes,ext:asset.ext,sha:asset.sha256};
      if(index<d.music.length)slices.push(slice);
      else if(asset===d.video?.asset)extras.video=slice;
      else if(asset===d.pdf?.asset)extras.pdf=slice;
      check(Number.isSafeInteger(asset.bytes)&&asset.bytes>0&&validHash(asset.sha256),'素材描述不完整。');
      if(asset===d.cover && asset.bytes<=4*MiB){
        cover=read(asset.bytes,offset); check(digest(cover)===asset.sha256,'封面指纹不符。');
      }
      offset+=asset.bytes;
    }
    check(offset===total,'自制包的素材长度与清单不一致。');
    return {program:d.program,routine:d.routine,music:d.music,art:cover?.toString("base64"),approved:!!approval,
      portable:{bytes:total-pre,manifest:digest(h.bytes),slices,...extras},source:approval?'签注包 · 签注与清单已核对':'自制包 · 按清单读取'};
  }finally{fs.closeSync(fd);}
}
function cleanCues(cues,duration) {
  check(Array.isArray(cues)&&cues.length<=20000,'动作表格式异常。');
  const list=[];let block='';
  for(const x of cues){
    if(x.block!=null||x.blockTitle)block=str(x.blockTitle,80)||('Block '+String(x.block).slice(0,24));
    const action=str(x.exercise||x.action,1500),time=x.routineTime??x.time;
    if(!action||!Number.isFinite(time)||time<0||time>duration)continue;
    list.push({time,action,block,counts:str(x.counts,120),reps:str(x.repetitions,120),
      music:str(x.musicCue||x.music,400),detail:str(x.coachingNote,2400),page:x.provenance?.pageNumber??x.page??null});
  }
  return list.sort((a,b)=>a.time-b.time).map((c,i)=>({id:'C'+(i+1),...c}));
}
function coverURL(b) {
  if(!b)return '';
  const mime=b.toString('hex',0,3)==='ffd8ff'?'jpeg':b.toString('hex',0,8)==='89504e470d0a1a0a'?'png':null;
  return mime?'data:image/'+mime+';base64,'+b.toString('base64'):'';
}
export function courseFrom(path,opts={}) {
  const isFolder=fs.statSync(path).isDirectory();
  check(isFolder||/\.(ssroutine|ssroutinesigned)$/i.test(path),'启动需要非加密套路文件夹或非加密自制包。旧笔记、加密包和单独视频均不能作为课程源。');
  const portable=isFolder?null:pack(path);
  const result=spawnSync(process.env.SSCOACH_PYTHON||'python3',['-B',fileURLToPath(new URL('./prepare.py',import.meta.url))],{
    input:JSON.stringify({source:path,opts,portable,approved:!!portable?.approved}),
    env:{...process.env,OPENBLAS_NUM_THREADS:'1',VECLIB_MAXIMUM_THREADS:'1',OMP_NUM_THREADS:'1'},
    encoding:'utf8',maxBuffer:48*MiB,timeout:1800000
  });
  check(!result.error&&result.status===0,result.stderr?.trim()||result.error?.message||'请检查 Python 3、NumPy、ffmpeg 及 ffprobe。');
  const p=JSON.parse(result.stdout);
  const raw=str(p.program,64).toUpperCase(), code=Object.keys(programs).find(x=>programs[x]===raw.toLowerCase())||raw;
  const programID=Object.hasOwn(programs,code)?programs[code]:null;
  let rid=str(p.routine,64);
  for(const prefix of [raw,code])if(rid.startsWith(prefix)&&/^[0-9]+$/.test(rid.slice(prefix.length)))rid=rid.slice(prefix.length);
  const releaseID=/^\d+$/.test(rid)?String(Number(rid)):rid.toLowerCase();
  check(code&&releaseID&&p.music.length>0&&p.music.length<=500,'课程编号或音乐清单异常。');
  const catalog=JSON.parse(small(opts.catalog||new URL('../assets/catalog.json',import.meta.url)));
  const entries=catalog[programID]?.[releaseID];
  let warning=!programID?'此项目在当前 App 中没有原生共享笔记身份，可导出备课稿。':
    !Array.isArray(entries)?'当前快照没有此套路，请更新课程目录或导出备课稿。':'';
  let skipped=0;
  const cover=p.art?Buffer.from(p.art,'base64'):null;
  const used=new Set(),ids=new Set();
  const tracks=p.music.map((s,j)=>{
    const sha=s.asset.sha256,duration=s.duration;
    check(validHash(sha)&&Number.isFinite(duration)&&duration>0&&duration<=86400,'音乐指纹或时长无效。');
    const matches=Array.isArray(entries)?entries.filter(([key,section,variant,,segments])=>{
      const outro=programID==='rpm'&&s.variant==='outro'&&s.section==='T9'&&section==='OUTRO'&&segments.includes('9');
      return (outro||section===s.section||segments.includes(s.section))&&variant===s.variant&&(!s.catalogTrackID||key===s.catalogTrackID);
    }):[];
    if(matches.length!==1&&!warning) warning='有曲目不能唯一匹配 App 目录，请核对版本后导出。当前可以保存备课稿。';
    const [catalog,section,variant,role]=matches.length===1?matches[0]:[null,s.section||'T'+(j+1),s.variant||'standard',''];
    if(catalog && ids.has(catalog+'|'+sha))warning='同一录音有重复归属，需先解决冲突，可先保存备课稿。';
    ids.add(catalog+'|'+sha);
    let key=section;
    if(used.has(key))key=section+'-'+variant+'-'+(j+1);
    check(typeof key==='string' && key && !used.has(key) && Buffer.byteLength(section)<=64,'节编号无效。');used.add(key);
    const raw=s.cues||[], cues=cleanCues(raw,duration);
    skipped+=raw.length-cues.length;
    return {key,code:section,variant,catalog,sha,title:str(s.title,990)||section,
      role:roles[role]||str(s.sectionFunction?.name,100)||role.replaceAll('_',' ')||section,duration,cues,sync:s.sync,wave:s.wave,src:s.src};
  });
  const release={programID,releaseID}, name=code+releaseID.toUpperCase();
  const id=digest(JSON.stringify({name,release,video:p.video?.sha,tracks:tracks.map(t=>
    [t.key,t.sha,t.catalog,t.variant,t.duration,t.sync?.anchors,t.cues.map(c=>[c.time,c.action])])}));
  return {format:'ssplayer.coach-course.v2',sourceKind:isFolder?'originals':'portable',name,id,release,tracks,
    portable:p.portable,cover:coverURL(cover),source:p.source,video:p.video,pages:p.pages,issues:p.issues,
    timelineVerified:!!p.timelineVerified,mediaMode:p.mediaMode,waveCount:tracks.filter(t=>t.wave?.length).length,skipped,ready:!warning,warning};
}
