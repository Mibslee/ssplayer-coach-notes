(() => {
 'use strict';
 const $=id=>document.getElementById(id), C=globalThis.Coach, L=globalThis.CoachLang;
 const {course:d,plan}=JSON.parse($('payload').textContent), {tracks}=d;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const fmt=C.stamp, txt=(id,s)=>$(id).textContent=s, html=(id,s)=>$(id).innerHTML=s;
 const title=t=>t.key+' · '+t.role+(t.variant!=='standard'?' · '+t.variant:'');
 const mm=()=>matchMedia('(max-width:710px)').matches, show=id=>$(id).scrollIntoView({block:'start'});
 const modal=$('modal'), small=(s)=>'<p class="bodyText">'+esc(s)+'</p>';
 const trigger=(id,f)=>$(id).onclick=f;
 let state,j=0,at=null,editing=null,dirty=false,draft='',draftTrack=null,draftTime=null,undoDraft=null,timer,focusCue=null,undoState=null,busy=false;
 const cur=()=>tracks[j], book=()=>state.books[j], num=()=>state.books.reduce((n,b)=>n+b.notes.length,0);
 const input=()=>$('text').value.trim();
 function flash(s,undo=false){
   clearTimeout(timer);$('toast').hidden=false;txt('toast',s);
   if(undo){const btn=document.createElement('button');btn.textContent='撤销';btn.onclick=()=>{
     if(!undoState||!canLeave())return;
     if(undoDraft&&draft===undoDraft.after){draft=undoDraft.before;draftTrack=undoDraft.track;draftTime=undoDraft.time;}
     undoDraft=null;state=undoState;dirty=true;undoState=null;reset();render();flash('已撤销');
   };$('toast').append(btn);}
   timer=setTimeout(()=>{$('toast').hidden=true;undoState=null;},undo?7500:3600);
 }
 function report(err){
   if(modal.open){$('formError').hidden=false;txt('formError',err.message||err);}
   else flash(err.message||err);
 }
 window.addEventListener('error',e=>report(e.error||e.message));
 window.addEventListener('unhandledrejection',e=>{e.preventDefault();report(e.reason);});
 window.addEventListener('beforeunload',e=>{
   if(dirty||input()||draft.trim()){e.preventDefault();e.returnValue=true;}
 });
 function popup(name,body){
   txt('modalTitle',name);html('inside',body);$('formError').hidden=true;modal.scrollTop=0;
   if(!modal.open)modal.showModal();
 }
 function hide(){if(!busy)modal.close();}
 modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 modal.addEventListener('close',()=>{html('inside','');$('formError').hidden=true;});
 trigger('close',hide);
 function download(filename,data,mime='application/octet-stream'){
   const url=URL.createObjectURL(new Blob([data],{type:mime})),a=document.createElement('a');
   a.href=url;a.download=filename.replace(/[\x00-\x1f\\/:*?"<>|]/g,'-');document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 function saveJSON(name,x){download(name,JSON.stringify(x,null,2),'application/json');}
 function canLeave(){
   if(input()||editing){flash('请先加入、保存或取消当前输入。');tab(false);if(mm())show('side');return false;}return true;
 }
 function reset(){
   editing=null;$('text').value='';$('cancel').hidden=true;txt('save','＋ 加入笔记');
 }
 function tab(list){
   $('compose').hidden=list;$('overview').hidden=!list;
   $('writeTab').classList.toggle('active',!list);$('allTab').classList.toggle('active',list);
   if(list)drawList();
 }
 function status(){
   txt('total',num());txt('saved',dirty||input()?'尚未导出':num()?'本地编辑':'关闭前请导出');
   const pending=draft.split(/\r?\n/).filter(x=>x.trim()).length;
   txt('batchBtn',pending?'继续整理 · '+pending+' 行待处理':'批量写入 / 交给 Skill 整理');
   txt('coverage',state.books.filter(b=>b.notes.length).length+' / '+tracks.length+' 已写');
 }
 function nav(){
   const t=cur();
   html('course',(d.cover?'<img src="'+esc(d.cover)+'" alt="课程封面">':'<div class="art">'+esc(d.name.slice(0,2))+'</div>')+
     '<div><h2>'+esc(d.name)+'</h2><small>'+tracks.length+' 首 · '+(tracks.some(t=>t.cues.length)?tracks.reduce((n,t)=>n+t.cues.length,0)+' 个动作点':'按时间定位')+'</small></div>');
   $('infoBtn').textContent='课程信息 · '+(d.timelineVerified?'已核对动作表':'查看来源');
   const top=$('tracks').scrollTop;
   html('tracks',tracks.map((x,k)=>{
     const n=state.books[k].notes.length;return '<button class="track '+(j===k?'selected':'')+'" data-j="'+k+'" aria-pressed="'+(j===k)+'" title="'+esc(x.key+' '+x.title)+'"><span class="num">'+esc(/^T[0-9]+$/.test(x.key)?x.key.slice(1).padStart(2,'0'):x.key)+'</span><span class="cut"><b>'+esc(x.role+(x.variant==='standard'?'':' · '+x.variant))+'</b><small>'+esc(x.title)+'</small></span>'+(n?'<span class="dot">'+n+'</span>':'<small>'+fmt(Math.floor(x.duration))+'</small>')+'</button>';
   }).join(''));
   $('tracks').scrollTop=top;
   html('choose',tracks.map((x,k)=>'<option value="'+k+'">'+esc(d.name+'  /  '+title(x)+'  '+x.title)+'</option>').join(''));
   $('choose').value=j;
   html('songTitle','<div class="eyebrow"><span class="tag">'+esc(title(t))+'</span> '+fmt(Math.floor(t.duration))+'</div><div class="titleRow"><h1>'+esc(t.title)+'</h1><button class="flat" id="songGlobal">＋ 本节全局</button></div>');
   trigger('songGlobal',()=>choose(j,null,true));
   const left=n=>' style="left:'+Math.min(100,n/t.duration*100).toFixed(4)+'%"';
   html('ruler',t.cues.map(x=>'<i'+left(x.time)+'></i>').join('')+book().notes.filter(n=>n.time!=null).map(n=>'<em'+left(n.time)+'></em>').join('')+(at!=null?'<b class="pin"'+left(at)+'></b>':''));
   paintWave(t);
   html('rulerText','<span>00:00</span><span>'+(at==null?'点波形定位 · 绿色标记为笔记':'已选 '+fmt(at)+' · 本节内时间')+'</span><span>'+fmt(Math.floor(t.duration))+'</span>');
 }
 function choose(k,time,go=false,cue=null){
   if(!Number.isInteger(k)||!tracks[k])return;
   if((j!==k||editing)&&!canLeave()){$('choose').value=j;return;}
   if(time!=null&&(!Number.isFinite(time)||time<0||time>tracks[k].duration)){flash('请输入本节内时间，如 01:20');return;}
   const changed=k!==j;
   if(!following){audio.pause();movie.pause();}
   if(mode==='sheet'&&time!=null&&time!==at){
     const page=allPages.find(([,p])=>p.marks.some(m=>m.j===k&&m.at===time));
     if(page&&page[0]!==currentPage)currentPage=page[0];
   }
   j=k;at=time;focusCue=cue;$('search').value='';tab(false);render();
   if(!following)seek(time??0);
   if(changed){loadSlice();$('timeline').scrollTop=0;if(!mm()&&!following)show('workspace');}
   if(go)focusRow();
   if(go){if(mm())show('side');else $('text').focus({preventScroll:true});}
 }
 function nearest(t,n){return n==null?null:(t.cues.find(c=>c.id===focusCue&&c.time===n)||t.cues.filter(c=>c.time<=n).at(-1));}
 function cueRow(t,k,c,search=false){
   const hits=state.books[k].notes.filter(n=>n.time===c.time).length, on=k===j&&c===nearest(t,at);
   const rest=(c.detail||'').split('\n').filter(x=>x.trim()&&!/^(\s*CTS|\s*\d+$|\s*(?:PREVIEW|OPTION|NOTE|TRANSITION|COACH|LEVEL|TIP))/i.test(x)).slice(0,2).join('  /  ');
   const subtitle=[search?title(t):'',c.music,Number.isInteger(c.page)?'谱页 '+c.page:''].filter(Boolean).join('  ·  ');
   return '<button class="cue'+(on?' selected':'')+'" data-k="'+k+'" data-id="'+esc(c.id)+'" data-time="'+c.time+'" aria-pressed="'+on+'"><span class="when">'+fmt(c.time)+'</span><span class="desc"><b>'+esc(c.action)+'</b>'+(rest?'<span class="combo">'+esc(rest.slice(0,90))+'</span>':'')+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</span><span class="beats">'+esc([c.counts,c.reps].filter(Boolean).join('\n'))+'</span>'+(hits?'<span class="dot">'+hits+'</span>':'')+'</button>';
 }
 function timeline(){
   const q=$('search').value.trim(),t=cur();
   if(!q){
     html('listTitle','<strong>'+(t.cues.length?'动作时间线':'按时间写笔记')+'</strong><small>'+(t.cues.length?t.cues.length+' 个定位点 · 点击动作添加':'本节 '+fmt(Math.floor(t.duration)))+'</small>');
     let block='';
     html('timeline',t.cues.length?t.cues.map(c=>{
       const sep=c.block&&c.block!==block?'<div class="block">'+esc(c.block)+'</div>':'';block=c.block;
       return sep+cueRow(t,j,c);
     }).join(''):'<div class="empty">这首没有可读取的动作表，点波形或播放时点「记此刻」即可选点。</div>');
     return;
   }
   let rows=[];
   try{
     const {j:k,rest,explicit}=L.pickTrack(d,q,j),when=C.time(rest);
     if(Number.isFinite(when)){
       if(when<=tracks[k].duration)rows.push(cueRow(tracks[k],k,{time:when,action:'定位到 '+fmt(when),music:tracks[k].title},true));
     }else{
       for(const [i,x] of tracks.entries()){
         if(explicit&&i!==k)continue;
         if(!rest||L.clean(title(x)+' '+x.title).includes(L.clean(rest)))rows.push('<button class="cue" data-k="'+i+'"><span class="when">'+esc(x.key)+'</span><span class="desc"><b>'+esc(x.title)+'</b><small>'+esc(x.role)+' · 打开整首</small></span></button>');
         if(rest)for(const c of x.cues)if(L.matches(c,rest))rows.push(cueRow(x,i,c,true));
       }
     }
   }catch{}
   html('listTitle','<strong>搜索结果 · '+rows.length+'</strong><button class="flat" id="clear">返回时间线</button>');
   trigger('clear',()=>{$('search').value='';timeline();});
   html('timeline',rows.slice(0,160).join('')+(rows.length>160?'<p class="empty">仅显示前 160 条，请缩小范围。</p>':'')||'<div class="empty">没有找到匹配位置。试试曲目编号、英文动作名或 01:20。</div>');
 }
 function compose(){
   txt('target',title(cur()));$('global').classList.toggle('active',at==null);$('timed').classList.toggle('active',at!=null);
   $('global').setAttribute('aria-pressed',at==null);$('timed').setAttribute('aria-pressed',at!=null);
   const c=nearest(cur(),at);
   html('where',at==null?'只记在这首歌里。点动作、波形或「记此刻」可绑定时间。':
     '<div class="row"><label for="time">本节时间</label><input class="box" id="time" value="'+fmt(at)+'" inputmode="text"><small>可精调</small></div>'+
     (c?'<b>'+(c.time===at?'':'前一动作 · '+fmt(c.time)+' ') +esc(c.action)+'</b>'+
       (c.detail?'<details><summary>查看动作细节</summary><p>'+esc(c.detail)+'</p></details>':''):'从本节开头计时。'));
   if($('time')){
     $('time').onchange=()=>{if(syncTime()){seek(at);nav();timeline();compose();focusRow();}};
     $('time').onkeydown=e=>{if(e.key==='Enter')$('time').blur();};
   }
   const notes=book().notes;
   html('recent','<div class="row"><h3>本节笔记 · '+notes.length+'</h3>'+(notes.length?'<button class="flat" id="more">查看全部</button>':'')+'</div>'+
    (notes.length?notes.slice().sort((a,b)=>b.modifiedAt-a.modifiedAt).slice(0,4).map(n=>noteHTML(n,j)).join(''):'<p>先写整首的教学重点，或选一个时间点，给那个瞬间留句话。</p>'));
   if($('more'))trigger('more',()=>tab(true));
 }
 function syncTime(){
   if(at==null||!$('time')||$('time').value===fmt(at))return true;
   const v=C.time($('time').value);
   if(!Number.isFinite(v)||v<0||v>cur().duration){flash('请输入本节内的分秒，例如 01:20。');return false;}
   at=v;focusCue=null;return true;
 }
 function noteHTML(n,k){
   return '<div class="note" data-note="'+esc(n.id)+'" data-k="'+k+'"><div class="row"><button class="noteLink" data-do="locate">'+esc(tracks[k].key)+' · '+fmt(n.time)+'</button><button class="flat" data-do="edit">编辑</button><button class="flat danger" data-do="delete">删除</button></div><p>'+esc(n.text)+'</p></div>';
 }
 function drawList(){
   const pending=draft.split(/\r?\n/).filter(x=>x.trim()).length;
   html('overview', '<div class="row"><h3>'+esc(state.edition.name)+'</h3><small>'+num()+' 条</small></div>'+
    (pending?'<button class="line" id="pendingBtn">继续整理 · '+pending+' 行待处理</button>':'')+
    (num()?state.books.map((b,k)=>b.notes.length?'<div class="block">'+esc(title(tracks[k]))+'</div>'+
      b.notes.slice().sort((a,b)=>(a.time??-1)-(b.time??-1)).map(n=>noteHTML(n,k)).join(''):'').join(''):'<div class="empty">这里会按歌曲和时间汇总。<br>回到「写笔记」开始第一条。</div>'));
   if(pending)trigger('pendingBtn',batch);
 }
 function render(){status();nav();timeline();compose();if(!$('overview').hidden)drawList();}
 function store(){
   if(!syncTime())return;
   const text=input(),old=book().notes.find(n=>n.id===editing),n=C.create(text,at,old);
   try{
     C.validateNote(n,cur().duration);
     const copy=structuredClone(state),notes=copy.books[j].notes;
     C.requireIt(!notes.some(x=>x.id!==editing&&C.samePoint(n.time,x.time)&&x.text===n.text),'同一位置已有这条笔记，原文已保留。');
     if(old)notes[notes.findIndex(x=>x.id===editing)]=n;else notes.push(n);
     if(d.ready)C.archive(d,copy);
     undoDraft=null;undoState=state;state=copy;dirty=true;reset();render();flash((old?'已更新 ':'已加入 ')+cur().key+' · '+fmt(at),true);
   }catch(e){report(e);}
 }
 function noteAction(e){
   const action=e.target.closest('[data-do]'),row=e.target.closest('[data-note]');
   if(!action||!row||!canLeave())return;
   const k=Number(row.dataset.k),n=state.books[k].notes.find(n=>n.id===row.dataset.note);
   if(action.dataset.do==='delete'){
     undoDraft=null;undoState=structuredClone(state);state.books[k].notes=state.books[k].notes.filter(x=>x!==n);
     dirty=true;render();flash('已删除一条笔记',true);return;
   }
   choose(k,n.time??null,false);
   if(action.dataset.do==='edit'){
     editing=n.id;$('text').value=n.text;txt('save','保存修改');$('cancel').hidden=false;
     if(mm())show('side');$('text').focus({preventScroll:true});
   }else back();
 }
 function back(){
   const target=document.querySelector('.cue.selected');
   if(target){
     if(mm()){$('timeline').scrollTop=target.offsetTop-$('timeline').offsetTop;show('workspace');}
     else target.scrollIntoView({block:'center'});
   }else show('workspace');
 }


 const audio=$('sound'),movie=$('movie'),sources=new Map();
 const allPages=Object.entries(d.pages||{});
 let mode=d.video?.src&&cur().sync?'video':'audio',following=false,loadedKey='',pendingAudio=null,pendingMovie=null;
 let movieReady=false,packFile=null,packBase=0,seq=0,shownSheet='',currentPage='',videoFileURL='';
 const hexDigest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
 const videoAt=(t,point)=>C.toVideo(t,point);
 const papers=()=>allPages.filter(([,page])=>page.marks.some(m=>m.j===j));
 function focusRow(){
   const row=$('timeline').querySelector('.cue.selected'),list=$('timeline');
   if(row)list.scrollTop=Math.max(0,row.offsetTop-list.clientHeight*.36);
 }
 function sheetView(){
   const entries=papers();
   $('viewSheet').disabled=!entries.length;
   if(mode!=='sheet'||!entries.length)return;
   const preferred=entries.find(([,p])=>p.marks.some(m=>m.j===j&&m.at===at));
   if(!entries.some(([n])=>n===currentPage))currentPage=(preferred||entries[0])[0];
   const [no,page]=entries.find(([n])=>n===currentPage);
   const k=j+'-'+no;
   if(shownSheet===k){
     for(const node of $('sheet').querySelectorAll('button'))node.classList.toggle('selected',Number(node.dataset.at)===at);
     return;
   }
   shownSheet=k;
   html('paperTabs','<span class="caption">点绿色时间行定位</span><span><button id="zoomSheet" class="chip">'+($('sheet').classList.contains('zoom')?'适宽':'放大')+'</button>'+entries.map(([n])=>'<button class="chip '+(n===no?'chosen':'')+'" data-page="'+esc(n)+'">第 '+esc(n)+' 页</button>').join(' ')+'</span>');
   trigger('zoomSheet',()=>{
     const on=$('sheet').classList.toggle('zoom');
     txt('zoomSheet',on?'适宽':'放大');
     centerSheet();
   });
   const rows=page.marks.filter(m=>m.j===j).sort((a,b)=>a.y-b.y);
   const render=rows.map((m,i)=>{
     const bottom=rows[i+1]?.y??(m.y+.065);
     const height=Math.max(.008,Math.min(.075,bottom-m.y-.001));
     return '<button class="sheetRow '+(m.at===at?'selected':'')+'" aria-label="选取原谱 '+fmt(m.at)+'" title="'+fmt(m.at)+'" data-at="'+m.at+'" style="top:'+Math.max(0,(m.y-.003)*100)+'%;height:'+(height*100)+'%;left:'+Math.max(0,(m.x-.014)*100)+'%"></button>';
   }).join('');
   html('sheet','<img alt="第 '+esc(no)+' 页原谱" src="'+esc(page.image)+'">'+render);
   const pic=$('sheet').querySelector('img');
   const centerSheet=()=>{
     const active=$('sheet').querySelector('.selected')||$('sheet button');
     if(active)$('sheetScroll').scrollTop=Math.max(0,active.offsetTop-65);
   };
   pic.onload=()=>requestAnimationFrame(centerSheet);if(pic.complete)requestAnimationFrame(centerSheet);
 }
 function drawPane(){
   if(mode==='sheet'&&!papers().length)mode='audio';
   if(mode==='video'&&(!d.video||!cur().sync||!movie.hasAttribute('src')))mode='audio';
   $('screen').hidden=mode!=='video';$('paper').hidden=mode!=='sheet';
   $('player').hidden=mode==='video'||!audio.hasAttribute('src');
   $('viewVideo').disabled=!d.video||!cur().sync;
   for(const m of ['Video','Audio','Sheet']){
     const el=$('view'+m),on=m.toLowerCase()===mode;
     el.classList.toggle('active',on);el.setAttribute('aria-pressed',on);
   }
   sheetView();updateClock(false);
 }
 function paintWave(t){
   const area=$('ruler');area.classList.toggle('wave',!!t.wave);
   area.setAttribute('aria-valuemax',t.duration);area.setAttribute('aria-valuenow',at??0);
   area.setAttribute('aria-valuetext',fmt(at??0));
   if(t.wave?.length){
     const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=144;
     const ctx=canvas.getContext('2d');
     for(let i=0;i<240;i++){
       const a=Math.floor(i*t.wave.length/240),b=Math.max(a+1,Math.floor((i+1)*t.wave.length/240));
       const height=Math.max(3,Math.max(...t.wave.slice(a,b))*1.3);
       ctx.fillStyle=at!=null&&i/240<=at/t.duration?'#167457':'#75a690';
       ctx.fillRect(i*6,72-height/2,4.25,height);
     }
     area.prepend(canvas);
   }
   const cursor=document.createElement('i');cursor.id='head';area.append(cursor);
   const src=sources.get(t.sha)||t.src||null;
   if(loadedKey!==t.key||audio.getAttribute('src')!==src){
     loadedKey=t.key;audio.pause();pendingAudio=at??0;currentPage='';shownSheet='';
     if(src)audio.setAttribute('src',src);else audio.removeAttribute('src');
     audio.load();
   }
   drawPane();
 }
 function position(){
   if(mode==='video')return movieReady&&pendingMovie==null?C.fromVideo(d,movie.currentTime):null;
   if(audio.readyState>0&&audio.hasAttribute('src'))return {j,at:Math.max(0,Math.min(cur().duration,audio.currentTime))};
   return at!=null?{j,at}:null;
 }
 function updateClock(allowFollow=true){
   const video=mode==='video',pt=position();
   if(video&&pt&&allowFollow&&pt.j!==j&&!input()&&!editing&&!modal.open&&!$('search').value&&!following){
     following=true;try{choose(pt.j,null);}finally{following=false;}
   }
   const canCapture=!!pt&&(!video||(!movie.seeking&&movieReady))&&(!pt||pt.j===j||(!input()&&!editing));
   $('capture').disabled=!canCapture;
   const now=pt?.at;
   txt('clock',pt?tracks[pt.j].key+' · '+fmt(now):video?(movieReady?'过场或未对齐':'正在载入视频'):'点击下方波形');
   txt('subClock',video?'视频 '+fmt(movie.currentTime)+(pt?'  →  歌内时间':' · 暂不能取点'):pt?'本节音乐时间':'选择原始音乐可试听');
   const head=$('head');
   if(head){
     head.hidden=!pt||pt.j!==j;
     if(!head.hidden)head.style.left=Math.min(100,now/cur().duration*100)+'%';
   }
   const c=pt&&pt.j===j?nearest(cur(),now):null;
   const active=$('timeline').querySelector('.playing');
   const next=c&&$('timeline').querySelector('.cue[data-k="'+j+'"][data-id="'+c.id+'"]');
   if(active!==next){
     active?.classList.remove('playing');next?.classList.add('playing');
     if(next&&!(video?movie:audio).paused&&!$('search').value){
       const box=next.getBoundingClientRect(),list=$('timeline').getBoundingClientRect();
       if(box.bottom>list.bottom||box.top<list.top)$('timeline').scrollTop+=box.top-list.top-28;
     }
   }
 }
 function seek(point){
   if(point==null)return;
   if(mode==='video'){
     const sec=videoAt(cur(),point);
     if(sec==null){
       mode='audio';movie.pause();drawPane();flash('这个位置没有可靠的视频对齐，已切到音乐时间。');
     }else{
       if(movieReady){
         pendingMovie=null;
         if(Math.abs(movie.currentTime-sec)>.0005)movie.currentTime=Math.max(0,Math.min(movie.duration,sec));
       }else pendingMovie=sec;
     }
   }
   if(mode!=='video'){
     if(audio.readyState>0){audio.currentTime=Math.max(0,Math.min(audio.duration,point));pendingAudio=null;}
     else pendingAudio=point;
   }
   updateClock(false);
 }
 function changeView(next){
   if(next==='video'&&!movie.hasAttribute('src')){$('mediaSettings').hidden=false;flash('请先选择与制页时一致的本地视频。');return;}
   const p=position();audio.pause();movie.pause();
   mode=next;currentPage='';shownSheet='';
   drawPane();seek(p?.j===j?p.at:at??0);
 }
 function wireVideo(url){
   movie.pause();movieReady=false;
   pendingMovie=videoAt(cur(),at??0)??cur().sync?.anchors[0][0]??0;
   movie.setAttribute('src',url);movie.load();
 }
 async function useVideo(blob){
   const desc=d.video;
   C.requireIt(desc&&blob&&blob.size===desc.bytes,'视频与分析时的原始文件大小不符。');
   $('pickVideo').disabled=true;
   try{
     for(let i=0;i<desc.chunks.length;i++){
       txt('mediaHint','视频核对中 '+(i+1)+' / '+desc.chunks.length);
       const hash=await hexDigest(blob.slice(i*8388608,(i+1)*8388608));
       C.requireIt(hash===desc.chunks[i],'视频内容不匹配，未启用视频取点。');
     }
     if(videoFileURL)URL.revokeObjectURL(videoFileURL);
     videoFileURL=URL.createObjectURL(blob);
     wireVideo(videoFileURL);if(cur().sync)mode='video';drawPane();$('mediaSettings').hidden=true;
   }finally{$('pickVideo').disabled=false;txt('mediaHint','请使用创建入口时的同一份素材。');}
 }
 async function attachOriginal(){
   const f=$('playPack').files[0];$('playPack').value='';
   if(!f||!d.portable)return;
   const read=async offset=>{
     const bytes=new Uint8Array(await f.slice(offset,offset+12).arrayBuffer());
     C.requireIt(bytes.length===12,'文件不完整。');
     return [new TextDecoder().decode(bytes.slice(0,8)),new DataView(bytes.buffer).getUint32(8)];
   };
   let base=0,[tag,n]=await read(0);
   if(tag==='SSRS0001'&&n<=524288){base=12+n;[tag,n]=await read(base);}
   C.requireIt(tag==='SSRT0001'&&n>0&&n<=4194304&&f.size-base===d.portable.bytes,'请选择制作此页用的非加密自制包。');
   C.requireIt(await hexDigest(f.slice(base+12,base+12+n))===d.portable.manifest,'所选包与本页的课程清单不匹配。');
   packFile=f;packBase=base;txt('pickPackage','原包已连接');await loadSlice();
   const s=d.portable.video;
   if(s&&d.video)await useVideo(f.slice(base+s.start,base+s.start+s.length,s.ext==='webm'?'video/webm':'video/mp4'));
 }
 async function loadSlice(){
   const current=++seq,slot=j,t=cur();
   if(!packFile||sources.has(t.sha))return;
   const {start,length,ext}=d.portable.slices[slot];
   C.requireIt(length<=96*1048576,'单首音乐超过 96 MiB，请使用本地副本模式制页。');
   const type={mp3:'audio/mpeg',m4a:'audio/mp4',flac:'audio/flac',wav:'audio/wav',aac:'audio/aac'}[ext];
   const blob=packFile.slice(packBase+start,packBase+start+length,type||'audio/mpeg');
   C.requireIt(await hexDigest(blob)===t.sha,'此曲录音指纹不符，未载入。');
   if(current!==seq||slot!==j||sources.has(t.sha))return;
   sources.set(t.sha,URL.createObjectURL(blob));render();if(mode!=='video')seek(at);
 }
 async function selectAudio(){
   const chosen=[...$('musicFiles').files];$('musicFiles').value='';
   if(!chosen.length)return;
   $('attach').disabled=true;let added=0;
   try{
     for(const f of chosen){
       if(f.size>96*1048576||!f.size)continue;
       const digest=await hexDigest(f);
       if(!tracks.some(t=>t.sha===digest))continue;
       const last=sources.get(digest);if(last)URL.revokeObjectURL(last);
       sources.set(digest,URL.createObjectURL(f));added++;
     }
     render();flash('本地音乐匹配 '+added+' / '+chosen.length+'。');
     if(added){changeView('audio');$('mediaSettings').hidden=true;}
   }finally{$('attach').disabled=false;}
 }
 function mediaInit(){
   trigger('mediaBtn',()=>{$('mediaSettings').hidden=!$('mediaSettings').hidden;});
   $('pickPackage').hidden=!d.portable;$('pickVideo').hidden=!d.video;
   $('mediaSettings').hidden=d.mediaMode!=='ask';
   trigger('pickPackage',()=>$('playPack').click());$('playPack').onchange=attachOriginal;
   trigger('attach',()=>$('musicFiles').click());$('musicFiles').onchange=selectAudio;
   trigger('pickVideo',()=>$('videoFile').click());
   $('videoFile').onchange=async()=>{const f=$('videoFile').files[0];$('videoFile').value='';if(f)await useVideo(f);};
   trigger('viewAudio',()=>changeView('audio'));trigger('viewVideo',()=>changeView('video'));trigger('viewSheet',()=>changeView('sheet'));
   trigger('paperTabs',e=>{const b=e.target.closest('[data-page]');if(b){currentPage=b.dataset.page;sheetView();}});
   trigger('sheet',e=>{const b=e.target.closest('[data-at]');if(b)choose(j,Number(b.dataset.at),true);});
   audio.onloadedmetadata=()=>{
     if(!Number.isFinite(audio.duration)||Math.abs(audio.duration-cur().duration)>1.05){
       audio.pause();audio.removeAttribute('src');$('player').hidden=true;flash('音乐时长不符，已停用试听。');return;
     }
     if(pendingAudio!=null)audio.currentTime=Math.min(audio.duration,pendingAudio);
     pendingAudio=null;updateClock(false);
   };
   movie.onloadedmetadata=()=>{
     if(!Number.isFinite(movie.duration)||Math.abs(movie.duration-d.video.duration)>1){movie.onerror();return;}
     movieReady=true;movie.currentTime=Math.max(0,Math.min(movie.duration,pendingMovie??0));pendingMovie=null;
     updateClock(false);
   };
   movie.onerror=()=>{
     if(!movie.hasAttribute('src'))return;
     movieReady=false;movie.pause();movie.removeAttribute('src');mode='audio';
     $('mediaSettings').hidden=false;drawPane();txt('mediaHint','视频不可用，请重新选择原视频或使用支持其编码的浏览器。仍可用波形和原谱定位。');
   };
   audio.onerror=()=>{if(audio.hasAttribute('src')){$('mediaSettings').hidden=false;txt('mediaHint','音乐载入失败，请重新选择原始音乐，或直接点击波形。');}};
   for(const item of [audio,movie]){
     item.ontimeupdate=()=>updateClock();item.onseeked=()=>updateClock();
     item.onseeking=()=>updateClock(false);
     item.onplay=()=>{(item===movie?audio:movie).pause();document.body.classList.add('listening');};
     item.onpause=()=>document.body.classList.remove('listening');
   }
   function shift(n){
     if(mode==='video'&&movieReady){movie.currentTime=Math.max(0,Math.min(movie.duration,movie.currentTime+n));return;}
     const pos=position()?.at??at??0;
     if(!audio.readyState)choose(j,Math.min(cur().duration,Math.max(0,pos+n)));
     else seek(Math.max(0,Math.min(cur().duration,pos+n)));
   }
   trigger('minus',()=>shift(-1));trigger('plus',()=>shift(1));
   trigger('capture',()=>{
     const p=mode==='video'?C.captured(d,movie.currentTime):position();
     if(!p){flash('当前位置未对应唯一歌曲。');return;}
     audio.pause();movie.pause();choose(p.j,mode==='video'?p.at:Math.min(tracks[p.j].duration,Math.round(p.at*1000)/1000),true);
   });
   $('ruler').onkeydown=e=>{
     if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
       e.preventDefault();const v=e.key==='End'?cur().duration:e.key==='Home'?0:(at??0)+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?10:1);
       choose(j,Math.min(cur().duration,Math.max(0,v)));
     }
   };
   $('ruler').onmousemove=e=>{
     const bounds=$('ruler').getBoundingClientRect();const n=(e.clientX-bounds.left)/bounds.width*cur().duration;
     $('ruler').title=fmt(n)+' '+(nearest(cur(),n)?.action||'');
   };
   if(d.video?.src)wireVideo(d.video.src);
 }


 function info(){
   popup(d.name+' · 课程信息','<div class="notice">'+esc(d.source)+'</div>'+
    small(tracks.length+' 首歌，'+tracks.filter(t=>t.sync).length+' 首完成视频对齐，'+Object.keys(d.pages||{}).length+' 页可点击原谱。')+
    small('点波形、原谱时间或动作行即可选点。播放时点「记此刻」会暂停并锁定歌内时间。过场或不确定的位置不能自动绑定。')+
    small(d.warning||'导入时，App 按套路、小节和音乐指纹自动匹配。请先准备同一份音乐。')+
    (d.issues||[]).map(small).join('')+small('网页离线工作，不自动保存。离开前请导出笔记。按 / 搜索，按 ⌘ 或 Ctrl + Enter 写入。'));
 }
 function exportFile(){
   if(!canLeave())return;
   if(!num()){flash('先写一条笔记，再导出。');return;}
   if(!d.ready){
     popup('导出备课稿',small(d.warning)+small('下载的是明文 Markdown，可自行保存，不能作为 .ssnote 导入。')+'<div class="actions"><button class="solid" id="md">下载备课稿</button></div>');
     trigger('md',()=>{
       const lines=['# '+d.name+' · '+state.edition.name,''];
       state.books.forEach((b,k)=>{if(b.notes.length){lines.push('## '+title(tracks[k])+' '+b.title,'');
         for(const n of b.notes)lines.push('- '+fmt(n.time)+'  '+n.text.replace(/\n/g,'\n  '));lines.push('');}});
       download(d.name+'-备课稿.md',lines.join('\n'),'text/plain;charset=utf-8');hide();dirty=false;status();
     });return;
   }
   const pending=draft.trim()?'<div class="notice bad">批量框里还有未处理的文字，不会随笔记导出。<button class="line" id="returnDraft">回去整理</button></div>':'';
   const review=state.books.map((b,k)=>!b.notes.length?'':'<h3>'+esc(title(tracks[k]))+' · '+b.notes.length+' 条</h3>'+
     b.notes.slice().sort((a,b)=>(a.time??-1)-(b.time??-1)).map(n=>'<p><strong>'+fmt(n.time)+'</strong>　'+esc(n.text)+'</p>').join('')).join('');
   const general=state.books.flatMap(b=>b.notes).filter(n=>n.time==null).length;
   popup('导出加密笔记','<div class="notice">'+esc(d.name)+' · '+num()+' 条笔记　全局 '+general+'　时间点 '+(num()-general)+'</div>'+pending+
     '<details id="finalReview"><summary>按歌曲核对正文 · '+state.books.filter(b=>b.notes.length).length+' 首</summary>'+review+'</details>'+
     '<label for="name">版本署名</label><input class="box" id="name" maxlength="80" value="'+esc(state.edition.name)+'">'+
     '<label for="password">设置笔记密码</label><input type="password" class="box" id="password" autocomplete="new-password" placeholder="请妥善记住，导入时需要">'+
     '<label for="again">确认密码</label><input type="password" class="box" id="again" autocomplete="new-password">'+
     small('只包含笔记与歌曲匹配信息。请先将相同录音导入 App，再打开 .ssnote。页面不会记住密码。')+
     '<div class="actions"><button class="solid" id="confirmExport">下载 .ssnote</button></div>');
   if($('returnDraft'))trigger('returnDraft',batch);
   trigger('confirmExport',async()=>{
     const btn=$('confirmExport');btn.disabled=true;busy=true;
     try{
       const pass=$('password').value,name=$('name').value.trim();
       C.requireIt(pass===$('again').value,'两次密码不一致。');
       const next=structuredClone(state);
       if(name!==next.edition.name) next.edition={id:C.uuid(),name};
       const a=C.archive(d,next),payload=await C.seal(a,pass);
       const check=await C.openNote(payload,pass);
       C.match(d,check);C.requireIt(JSON.stringify(check)===JSON.stringify(a),'导出校验未通过。');
       download(d.name+'-'+name+'-notes.ssnote',payload);
       state=next;undoState=null;dirty=false;modal.close();render();flash('已请求下载，请保留文件与密码。');
     }catch(e){report(e);}finally{btn.disabled=false;busy=false;}
   });
 }
 function loadNote(){
   if(!canLeave())return;
   if(!d.ready){info();return;}
   if(num()){popup('保护当前草稿',small('读入笔记只在空白页面进行。请另开一份本文件，或先导出当前笔记再重新打开。'));return;}
   popup('读入已有笔记',small('从零开始无需读入。仅接受能与本套路完整匹配的 .ssnote，密码只在本地使用。')+
     '<input type="file" id="noteFile" aria-label="选择笔记文件" accept=".ssnote"><label for="password">文件密码</label>'+
     '<input type="password" class="box" id="password" autocomplete="off">'+
     '<label><input type="checkbox" id="fork" checked> 另建我的版本，保留原版</label>'+
     small('取消勾选可沿用原版身份。App 可能保留修改前后的版本，删除不会同步删除已导入的笔记。')+
     '<div class="actions"><button class="solid" id="confirmLoad">核对并读入</button></div>');
   trigger('confirmLoad',async()=>{
     const btn=$('confirmLoad');btn.disabled=true;busy=true;
     try{
       const file=$('noteFile').files[0],pass=$('password').value;
       C.requireIt(file&&file.size<=C.limit+56,'请选择有效的 .ssnote 文件。');
       const a=await C.openNote(new Uint8Array(await file.arrayBuffer()),pass),next=C.restore(d,a);
       const fork=$('fork').checked;
       if(fork)next.edition={id:C.uuid(),name:'我的教练笔记'};
       C.archive(d,next);
       state=next;undoState=null;dirty=fork;reset();modal.close();
       const first=state.books.findIndex(b=>b.notes.length);
       const times=state.books[first].notes.map(n=>n.time??-1);
       choose(first,times.includes(-1)?null:Math.min(...times));tab(true);render();if(mm())show('side');flash('已读入 '+num()+' 条笔记。');
     }catch(e){report(e);}finally{btn.disabled=false;busy=false;}
   });
 }
 const tones={light:'轻整理',cue:'上课口令',formal:'正式备课',original:'保留原话'};
 const toneSelect=id=>'<div class="tone"><label for="'+id+'">整理方式</label><select id="'+id+'">'+Object.entries(tones).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></div>';
 function requestFile(text,track,point,style){
   saveJSON(d.name+'-需求.json',{format:'ssplayer.coach-request.v1',courseID:d.id,course:d.name,track:track.key,time:point,style,request:text});
 }
 function polish(){
   const raw=input();
   if(!raw){flash('先写下想说的话，再点「整理口语」。');$('text').focus();return;}
   popup('整理口语',toneSelect('toneChoice')+
     '<div class="compare"><b>原话</b><p>'+esc(raw)+'</p></div>'+
     '<label for="polished">整理后 · 可继续改写</label><textarea id="polished" rows="4"></textarea>'+
     small('本地只做基础整理。请核对方向、节拍和次数。切换方式会按原话重新生成。')+
     '<div class="actions"><button id="takePolished" class="solid">放回编辑框</button></div>'+
     '<details id="toneHelp"><summary>请 Skill 结合动作润色</summary>'+
     small('需求单含原话、整理方式和当前位置，是明文文件。交给运行 Skill 的对话，拿到建议后可直接在这里载入。')+
     '<div class="actions"><button id="askForTone" class="line">导出需求单</button><button id="loadTone" class="line">载入润色建议</button></div>'+
     '<input type="file" accept=".json" id="toneFile" hidden></details>');
   const applyTone=()=>{$('polished').value=L.polish(raw,$('toneChoice').value);};
   $('toneChoice').onchange=applyTone;applyTone();
   trigger('takePolished',()=>{
     const text=$('polished').value;
     if(!text.trim())return report('整理后的内容不能为空。');
     $('text').value=text;$('text').oninput();hide();$('text').focus({preventScroll:true});
   });
   trigger('askForTone',()=>requestFile(raw,cur(),at,$('toneChoice').value));
   trigger('loadTone',()=>$('toneFile').click());
   $('toneFile').onchange=async e=>{
     const picker=e.target,preview=$('polished');
     try{
       const file=picker.files[0];C.requireIt(file&&file.size<=C.limit,'请选有效的建议单。');
       const rows=C.resolve(d,JSON.parse(await file.text()));
       if(!picker.isConnected)return;
       const r=rows[0];
       C.requireIt(rows.length===1&&r.j===j&&C.samePoint(r.at,at),'请核对歌曲和时间。多条建议请在批量写入中载入。');
       C.requireIt(!r.original||r.original.trim()===raw,'这份建议对应的原话不同，原输入已保留。');
       preview.value=r.text;$('formError').hidden=true;preview.focus();
     }catch(err){if(picker.isConnected)report(err);}finally{picker.value='';}
   };
 }
 function preview(rows,problems=[],lines=null){
   const container=$('reviewList');
   container.innerHTML=(problems.length?'<div class="notice bad">'+problems.map(({line,error})=>'<p>'+esc(line)+'<br>'+esc(error.message)+'</p>'+
       (error.candidates||[]).map(p=>'<button class="line candidate" data-j="'+p.j+'" data-at="'+p.at+'">定位 '+esc(p.label)+'</button>').join('')).join('')+'</div>':'')+
     (rows.length?'<div class="notice">核对下列位置和正文。可以改写或取消勾选，同位置同正文的重复项会跳过。</div>':'')+
     rows.map((r,i)=>{
       const t=tracks[r.j],c=t.cues.find(x=>x.time===r.at);
       return '<div class="review"><label><input type="checkbox" checked data-i="'+i+'"> '+esc(t.key)+' · '+fmt(r.at)+' '+esc(c?.action?.slice(0,48)||'')+'</label>'+
        (r.original&&r.original!==r.text?'<div class="compare"><b>原话</b><p>'+esc(r.original)+'</p><button class="flat revert" data-index="'+i+'">用原话</button></div>':'')+
        '<textarea id="r'+i+'" aria-label="建议 '+(i+1)+'" rows="2">'+esc(r.text)+'</textarea></div>';
     }).join('')+
     (rows.length?'<div class="actions"><button class="solid" id="apply">加入勾选的笔记</button></div>':'');
   for(const button of container.querySelectorAll('.revert'))button.onclick=()=>{
     const i=Number(button.dataset.index);$('r'+i).value=rows[i].original;
   };
   for(const button of container.querySelectorAll('.candidate'))button.onclick=()=>{
     hide();choose(Number(button.dataset.j),Number(button.dataset.at));show('workspace');
     flash('已定位到段落起点。试听后点「记此刻」，原需求仍在批量框中。');
   };
   if(rows.length)trigger('apply',()=>{
     try{
       const picks=[...container.querySelectorAll('input:checked')].map(el=>{
         const i=Number(el.dataset.i);return {...rows[i],text:$('r'+i).value};
       });
       C.requireIt(picks.length,'请至少勾选一条。');
       const {next,added}=C.apply(d,state,picks);C.requireIt(added,'所选内容已经写入，无需重复添加。');
       undoState=state;state=next;dirty=true;undoDraft=null;
       if(lines){
         const used=new Set(picks.map(x=>x.lineIndex)),after=lines.filter((_,i)=>!used.has(i)).join('\n');
         undoDraft={before:draft,after,track:draftTrack,time:draftTime};
         draft=after;
       }
       hide();tab(true);render();flash('已加入 '+added+' 条'+(draft.trim()?'，其余原文留在批量框内。':''),true);
     }catch(e){report(e);}
   });
   if(container.firstChild)container.firstChild.scrollIntoView({block:'nearest'});
 }
 function batch(){
   if(!canLeave())return;
   if(!draft.trim()){draftTrack=j;draftTime=at;}
   const t=tracks[draftTrack];
   popup('批量写笔记',small('每行一条，未写曲号的行按 '+t.key+' 定位。可写「视频 10:17 提醒收拳」或「第2首 00:26 提醒收拳」。请先预览。')+
     '<textarea id="raw" rows="5" aria-label="批量需求" placeholder="'+esc(t.key+' 全局：这首先教节奏，第二轮再加强度\n'+t.key+' 00:00：先和后排打个招呼'+(t.cues.length?'\n'+t.key+' '+fmt(t.cues[0].time)+'：给一个简短预告':''))+'"></textarea>'+
     toneSelect('batchTone')+
     '<div class="actions"><button id="parse" class="solid">定位并预览</button><button id="hand" class="line">导出给 Skill 的需求</button></div>'+
     '<details id="aiHelp"><summary>用自然语言请 Skill 帮我写</summary>'+
     small('例如“第 2 首第一次前踢之前给一句预告，第二次改成鼓励，像我平时上课说话。”把需求导出后发给运行此 Skill 的对话，也可直接在对话里说。网页不联网，复杂语义由对话中的模型理解。')+
     small('需求单为明文，只含你在本框输入的文字、套路标识和当前定位，不会附上个人笔记、密码、动作表或媒体。')+'</details>'+
     '<div class="actions"><button class="line" id="planBtn">载入 Skill 建议单</button>'+(plan?'<button class="line" id="builtIn">预览随附建议</button>':'')+'</div>'+
     '<input type="file" id="planFile" accept=".json" hidden><div id="reviewList"></div>');
   $('raw').value=draft;
   $('batchTone').onchange=()=>{html('reviewList','');$('formError').hidden=true;};
   $('raw').oninput=()=>{draft=$('raw').value;status();if(!$('overview').hidden)drawList();html('reviewList','');$('formError').hidden=true;};
   trigger('parse',()=>{
     $('formError').hidden=true;
     const lines=draft.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
     if(!lines.length||lines.length>500){report('请每行填写一条，每次最多 500 条。');return;}
     const rows=[],problems=[];
     lines.forEach((line,lineIndex)=>{try{
       const row=L.parseLine(d,line,draftTrack);
       rows.push({...row,lineIndex,original:row.text,text:L.polish(row.text,$('batchTone').value)});
     }catch(error){problems.push({line,error});}});
     preview(rows,problems,lines);
   });
   trigger('hand',()=>{
     if(!draft.trim())return report('请在上方写下你想要的内容。');
     requestFile(draft.trim(),t,draftTime,$('batchTone').value);
     $('aiHelp').open=true;
   });
   trigger('planBtn',()=>$('planFile').click());
   $('planFile').onchange=async e=>{
     html('reviewList','');
     try{const file=e.target.files[0];C.requireIt(file&&file.size<=C.limit,'建议单无效或太大。');$('formError').hidden=true;
       const rows=C.resolve(d,JSON.parse(await file.text()));preview(rows);
     }catch(err){report(err);}finally{e.target.value='';}
   };
   if(plan)trigger('builtIn',()=>preview(C.resolve(d,plan)));
 }
 function init(){
   if(!globalThis.crypto?.randomUUID||!crypto.subtle||typeof structuredClone!=='function')throw new Error('请使用新版 Safari、Chrome 或 Edge 打开下载到本地的 HTML 文件。');
   state=C.blank(d);mediaInit();document.title=d.name+' · 教练笔记 · SSplayer';
   if(d.warning){$('error').hidden=false;txt('error',d.warning);txt('exportBtn','导出备课稿');$('importBtn').hidden=true;}
   trigger('tracks',e=>{const b=e.target.closest('button[data-j]');if(b)choose(+b.dataset.j,null);});
   $('choose').onchange=e=>choose(Number(e.target.value),null);
   trigger('timeline',e=>{const b=e.target.closest('button[data-k]');if(b)choose(+b.dataset.k,b.hasAttribute('data-time')?+b.dataset.time:null,true,b.dataset.id);});
   trigger('ruler',e=>{const box=$('ruler').getBoundingClientRect();choose(j,Math.min(cur().duration,Math.max(0,Math.round((e.clientX-box.left)/box.width*cur().duration*1000)/1000)),true);});
   trigger('writeTab',()=>tab(false));trigger('allTab',()=>tab(true));
   trigger('goWrite',()=>{tab(false);show('side');});
   trigger('backBtn',back);trigger('infoBtn',info);
   trigger('global',()=>{at=null;focusCue=null;render();});
   trigger('timed',()=>{at=at??0;seek(at);render();$('time').focus();$('time').select();});
   trigger('hints',e=>{
     if(!e.target.dataset.hint)return;
     const a=$('text');a.setRangeText('【'+e.target.dataset.hint+'】',a.selectionStart,a.selectionEnd,'end');a.focus();a.oninput();
   });
   trigger('polish',polish);
   trigger('recent',noteAction);trigger('overview',noteAction);
   trigger('save',store);trigger('cancel',()=>{reset();render();});
   trigger('importBtn',()=>loadNote());trigger('exportBtn',exportFile);trigger('batchBtn',batch);
   $('search').oninput=()=>{timeline();$('timeline').scrollTop=0;};
   $('text').oninput=()=>{$('cancel').hidden=!input()&&!editing;status();};
   document.addEventListener('keydown',e=>{
     if(modal.open||e.isComposing)return;
     if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){e.preventDefault();$('search').focus();}
     if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&e.target===$('text')){e.preventDefault();store();}
     if(e.key==='Enter'&&e.target===$('search')&&$('timeline').querySelectorAll('button').length===1)$('timeline').querySelector('button').click();
   });
   render();
 }
 try{init();}catch(e){$('error').hidden=false;txt('error',e.message);}
})();
