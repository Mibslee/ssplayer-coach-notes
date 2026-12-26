/* Local navigation shortcuts. Ambiguous requests stay pending for a coach/model decision. */
(()=>{
  'use strict';
  const {time,stamp}=globalThis.Coach;
  const words={
    '刺拳':['jab'],'直拳':['jab','cross','straight punch'],'后手直拳':['cross'],'勾拳':['hook','uppercut'],'摆拳':['hook'],
    '横勾拳':['hook'],'上勾拳':['uppercut'],'前踢':['front kick'],'侧踢':['side kick'],'后踢':['back kick'],'回旋踢':['roundhouse kick'],
    '扫踢':['roundhouse kick'],'提膝':['knee'],'膝击':['knee'],'跑膝':['running knee'],'肘击':['elbow'],'格斗站姿':['combat stance'],
    '深蹲':['squat'],'弓步':['lunge'],'俯卧撑':['pushup','push-up','push up'],'平板':['plank'],'卷腹':['crunch'],
    '硬拉':['deadlift','dead lift'],'划船':['row'],'跑步':['run'],'拉伸':['stretch'],'恢复':['recover'],'转场':['transition'],
    '换边':['repeat sequence','other side','switch side'],'跳跃':['jump'],'爬坡':['climb'],'加速':['accelerate','speed up']
  };
  const clean=x=>String(x||'').normalize('NFKC').toLowerCase().replace(/[\s–—_-]+/g,' ').trim();
  const all=(c,core=false)=>clean([c.action,c.block,core?'':c.music,
    core?c.detail?.split('\n').filter(l=>!/^\s*(preview|option|transition)/i.test(l)).join(' '):c.detail,c.counts,c.reps].join(' '));
  function matches(c,q,core=false){
    const hay=all(c,core),needle=clean(q);
    return needle.split(' ').every(k=>hay.includes(k)||(Object.hasOwn(words,k)&&words[k].some(a=>hay.includes(a))));
  }
  function number(x){
    if(/^\d+$/.test(x))return Number(x);
    const one=n=>'零一二三四五六七八九'.indexOf(n.replace('两','二'));
    if(x.includes('十')){const [a,b]=x.split('十');return (a?one(a):1)*10+(b?one(b):0);}
    return one(x);
  }
  function pickTrack(course,head,current){
    const m=head.match(/^(?:第\s*)?([0-9一二三四五六七八九十两]+)\s*(?:首歌?|节|曲)|^(T\d+[a-z]?(?:-[a-z0-9-]+)?)(?=$|[^\da-z])/i);
    if(!m)return {j:current,rest:head,explicit:false};
    const key=m[2]?.toLowerCase()||'t'+number(m[1]);
    const candidates=course.tracks.map((t,j)=>({t,j})).filter(({t})=>m[2]?t.key.toLowerCase()===key:t.code.toLowerCase()===key);
    if(candidates.length!==1)throw new Error('未找到唯一曲目，请用列表中的曲目标识。');
    return {j:candidates[0].j,rest:head.slice(m[0].length).trim(),explicit:true};
  }
  function parseLine(course,line,current){
    const s=line.trim().replace(/^[-•]\s*/,'').replace(/^在/,'');
    const video=s.match(/^(?:视频|影片|video)\s*(\d{1,4}[:：]\d\d(?:\.\d+)?)([\s\S]*)$/i);
    if(video){
      const p=globalThis.Coach.captured(course,time(video[1]));
      const text=video[2].replace(/^[，,：:\s。-]+/,'').trim();
      if(!text)throw new Error('请在视频时间后补充正文。');
      if(!p)throw new Error('视频处于过场或未对齐，请试听后指定本节分秒。');
      return {j:p.j,at:p.at,text};
    }
    const {j,rest}=pickTrack(course,s,current);
    const t=course.tracks[j];
    let target=rest.replace(/^(?:这首歌?|本节|当前曲目)(?:的)?/,'').replace(/^的/,'').trim();
    let parts=target.match(/^(全局(?:笔记)?|整首|整节|不绑时间|\d{1,4}[:：]\d\d(?:\.\d+)?|\d+分(?:\d{1,2}秒)?|\d+(?:\.\d+)?秒)(.*)$/);
    let at=null,text;
    if(parts){
      const loc=parts[1];text=parts[2];
      if(/^\d/.test(loc)){
        if(loc.includes('分')){
          const [m,b]=loc.split('分');const sec=Number(b.replace('秒',''));
          if(sec>=60)throw new Error('秒数应小于 60。');at=Number(m)*60+sec;
        }else at=loc.endsWith('秒')?Number(loc.slice(0,-1)):time(loc);
      }
    }else{
      parts=target.match(/^(.{1,70}?)(?:[：:]|时(?:提醒|说)|提醒我|提醒大家)(.+)$/);
      if(!parts)throw new Error('请给出全局、时间点或动作。复杂描述可交给 Skill。');
      let move=parts[1].trim().replace(/(?:的时候|时)$/,'');
      const ord=move.match(/^(?:第([一二三四五六七八九十两0-9]+)(次|段)|最后一(次|段))\s*/);
      if(ord)move=move.slice(ord[0].length).trim();
      if(!move)throw new Error('请补充具体动作。');
      const choices=t.cues.filter(c=>matches(c,move,true));
      const index=ord?(ord[1]?number(ord[1])-1:choices.length-1):0;
      const repeated=choices.some(c=>Number(String(c.reps||'').match(/\d+/)?.[0])>1||
        /(?:[2-9]|\d{2,})\s*[x×]/i.test(c.action)||/combo|组合/i.test(c.action)||
        !matches({action:c.action},move,true));
      const sequence=ord&&(ord[2]||ord[3])==='段';
      if(!choices.length)throw new Error('未定位到动作，可先搜索或指定分秒。');
      if(!choices[index]||(!ord&&choices.length!==1)||(repeated&&!sequence)){
        const err=new Error(repeated?'动作会重复或位于组合内。以下为段落起点，请试听后指定分秒或第几段。':'有多个可能位置，请试听后指定分秒。');
        err.candidates=choices.slice(0,8).map(c=>({j,at:c.time,label:t.key+' '+stamp(c.time)+(c.reps?' · '+c.reps:'')}));
        throw err;
      }
      at=choices[index].time;text=parts[2];
    }
    if(at!==null&&(!Number.isFinite(at)||at<0||at>t.duration))throw new Error('时间超出该曲目或格式有误。');
    text=text.replace(/^[\s，,：:。-]+/,'').trim();
    if(!text)throw new Error('请补充要写入的内容。');
    return {j,at,text};
  }
  // Offline preview only. Preserve technical wording, numbers, negatives and rhythmic repetition.
  function polish(raw,style='light'){
    if(style==='original')return raw;
    const parts=raw.split(/\r?\n/).map(line=>{
      const tag=line.match(/^\s*【[^】\n]{1,20}】\s*/)?.[0]||'';
      const body=line.slice(tag.length);
      // Require a pause around ambiguous fillers such as 那个. Keep 那个方向.
      let x=body.trim().replace(/(^|[，,。！!？?；;、\s])(?:(?:[嗯呃额唔]+|那个啥|就是说|怎么说呢|那个|这个嘛|然后呢)(?:[，,、\s]+|$))+/gu,'$1');
      x=x.replace(/^[嗯呃唔]{1,4}(?=[\u4e00-\u9fff])/u,'').replace(/([，。！？、])\s+/gu,'$1').trim();
      if(!x||!(/[\p{L}\p{N}]/u.test(x)))return line;
      if(style==='cue'){
        x=x.replace(/^(?:接下来[，,]?)?(?:咱们|我们|大家)(?:一起来|一起)?(?=先|再|向|左|右|保持|注意|收|抬|放|稳|提|不要|别)/u,'')
          .replace(/^(?:请大家|大家)(?=跟|看|准备)/u,'').replace(/^记得要(?=收|抬|放|稳|提|先|保持)/u,'');
      }else if(style==='formal'){
        x=x.replace(/^咱们/u,'我们').replace(/^记得要/u,'注意').replace(/^大家记得/u,'请注意')
          .replace(/([收稳好住齐来去下上])(?:哈|哦)(?=[，。！？!?,]|$)/gu,'$1');
      }
      if((style==='cue'||style==='formal')&&/[\p{L}\p{N}]$/u.test(x))x+=style==='cue'?'！':'。';
      return tag+x;
    });
    return parts.join('\n');
  }
  globalThis.CoachLang={words,matches,pickTrack,parseLine,clean,polish};
})();
