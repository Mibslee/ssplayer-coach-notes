"""Prepare an editor only from local, playable, unencrypted recordings."""
import base64, hashlib, json, os, re, shutil, sys, tempfile
from pathlib import Path
from urllib.parse import quote
from alignment import probe, samples, waveform, features, match

AUDIO={".mp3",".m4a",".wav",".flac",".aac",".aiff",".ogg"}
VIDEO={".mp4",".m4v",".mov",".webm",".mkv"}
ALIASES={"BODYCOMBAT":"BC","BODYPUMP":"BP","BODYJAM":"BJ","RPM":"RPM"}
def fail(text): raise ValueError(text)

def digest(path,blocks=False):
    h=hashlib.sha256(); pieces=[]
    with path.open('rb') as f:
        while True:
            x=f.read(8*1024*1024)
            if not x:break
            h.update(x)
            if blocks:pieces.append(hashlib.sha256(x).hexdigest())
    return h.hexdigest(),pieces

def load(path,limit=16*1024*1024):
    if path.stat().st_size>limit:fail("辅助文件过大")
    return json.loads(path.read_bytes())

def infer(value):
    s=re.sub(r"[\s_™®.-]+","",str(value).upper())
    m=re.fullmatch(r"(BODYCOMBAT|BODYJAM|BODYPUMP|RPM|[A-Z]{2,14})(\d{1,4}|UNITED|NINA)",s)
    if not m:return None
    code,r=m.groups()
    return ALIASES.get(code,code),str(int(r)) if r.isdigit() else r

def take_one(files,label):
    if len(files)>1:fail("有多份"+label+"，请指定本次使用的文件")
    return files[0] if files else None

def timeline(path):
    if not path:return {}
    data=load(path)
    if not isinstance(data.get("tracks"),list):fail("时间线结构不正确")
    return data

def folder(root,o):
    # Do not follow links from an untrusted source tree.
    files=[p for p in root.iterdir() if not p.is_symlink() and p.is_file() and not p.name.startswith('.')]
    if o.get('audio-dir'):
        folder=Path(o['audio-dir']).resolve()
        audio=[x for x in folder.iterdir() if not x.is_symlink() and x.is_file() and not x.name.startswith('.') and x.suffix.lower() in AUDIO]
    else:
        dirs=[p for p in root.iterdir() if p.is_dir() and not p.is_symlink() and not p.name.startswith('.')]
        audio=[x for x in files+ [p for d in dirs for p in d.iterdir() if p.is_file() and not p.is_symlink() and not p.name.startswith('.')] if x.suffix.lower() in AUDIO]
    if not audio or len(audio)>500:fail("请提供一套未加密课程的原始分曲音乐。只有视频、笔记或加密包不能建立录音身份。")
    video=Path(o['video']).resolve() if o.get('video') else take_one([p for p in files if p.suffix.lower() in VIDEO],"视频")
    pdf=Path(o['pdf']).resolve() if o.get('pdf') else take_one([p for p in files if p.suffix.lower()=='.pdf'],"原谱 PDF")
    tl=timeline(Path(o['timeline']) if o.get('timeline') else take_one([p for p in files if p.name.lower().endswith("timeline.json")],"动作表"))
    cover=Path(o['cover']) if o.get('cover') else next((x for x in files if x.name.lower() in ("cover.jpg","cover.jpeg","cover.png")),None)
    assigned=load(Path(o["mapping"])) if o.get('mapping') else {}
    if assigned and not isinstance(assigned,dict):fail("清单需为音频 SHA-256 到小节信息的映射")
    rows=[];releases=set();evidence=[]
    for file in sorted(audio):
        sha,_=digest(file);info=probe(file);tags=info["tags"]
        if not info["audio"]:fail("无法确认音乐音轨")
        hits=[x for x in tl.get("tracks",[]) if str(x.get('audioSHA256','')).lower()==sha]
        if len(hits)>1:fail("同一录音对应多条时间线，需核对变体")
        x=hits[0] if hits else {}; t=x.get('timeline') or {}
        for source_tag in (t.get("releaseName"), tags.get("album")):
            release=infer(source_tag)
            if release:
                releases.add(release);evidence.append((sha,release,file.name))
        if t and abs(float(t.get('duration',0))-info['duration'])>1:fail("时间线与音乐时长不符")
        number=x.get('number')
        title=str(tags.get('title') or re.sub(r"^\s*(?:T|Track)?\s*\d+[\s._-]+","",file.stem,flags=re.I))
        name_number=re.match(r'^(?:[Tt]|[Tt]rack\s*)?0*(\d{1,3})([a-zA-Z]?)(?=[\s._-]|$)',file.stem)
        tag_number=re.match(r'^0*(\d+)(?:/|$)',str(tags.get('track','')))
        config=assigned.get(sha,{})
        if not x and not config and tag_number and name_number and int(tag_number[1])!=int(name_number[1]):
            fail("曲号标签和文件名冲突，请用 --mapping 按音频指纹指定小节")
        number=number or (name_number and str(int(name_number[1]))+name_number[2].upper()) or (tag_number and int(tag_number[1]))
        section=str(config.get('section') or t.get('trackName') or '')
        if not re.fullmatch(r'(?:T\d{1,3}[A-Z]?|OUTRO|PRECLASS)',section.upper()):
            if not number:fail("有未定位的音乐，请按实际录音指定小节，不能按文件排序猜测")
            section="T"+str(number)
        track={"asset":{"sha256":sha},"section":section.upper(),"variant":config.get("variant") or x.get('variantType') or 'standard',
               "scorePages":config.get("scorePages",[]),"catalogTrackID":config.get('catalogTrackID'),"title":title,"duration":float(t.get('duration') or info["duration"]),"cues":t.get('cues',[])}
        rows.append((track,file))
    if tl and not any(x['cues'] for x,_ in rows):fail("动作表与音频不符，请核对原始音乐与动作表")
    if len(releases)>1 and not o.get('routine'):fail("音乐目录含多个套路，请指定同一套素材")
    source=infer(o.get("routine") or root.name) or next(iter(releases),None)
    if not source:fail("无法判定套路，请用 --routine 指定，例如 BC109")
    for sha,release,name in evidence:
        if release==source:continue
        fix=assigned.get(sha,{})
        if not (fix.get("section") and infer(fix.get("routine"))==source):
            fail(f"{name} 标为 {''.join(release)}，与 {''.join(source)} 不符。请移除混入的分曲。确属错标时，用 --mapping 按这首的指纹确认 routine 与 section。")
    def order(r):
        s=r[0]['section'];m=re.search(r'\d+',s)
        return (int(m[0]) if m else (0 if 'PRE' in s else 999),s,r[0]['variant']!='standard')
    rows.sort(key=order)
    p={"program":source[0],"routine":source[1],"music":[x for x,_ in rows],"timelineVerified":bool(tl),
       "source":"本地课程 · 原始音乐已核对"}
    if cover and cover.is_file() and cover.stat().st_size<4*1024*1024:
        p['art']=base64.b64encode(cover.read_bytes()).decode()
    if pdf and tl.get('pdfSHA256') and digest(pdf)[0]!=tl['pdfSHA256']:fail("PDF 指纹与动作表不符，请选同版谱页")
    return p,[f for _,f in rows],video,pdf

def stage_asset(file,base,spec,tmp,name):
    suffix='.'+str(spec['ext']).lower()
    if suffix not in AUDIO|VIDEO|{'.pdf'}:fail("不支持该素材类型")
    dest=tmp/(name+suffix)
    left=spec['length'];file.seek(base+spec['start']);h=hashlib.sha256()
    with dest.open('xb') as w:
        while left:
            block=file.read(min(4*1024*1024,left))
            if not block:fail("包内素材长度不符")
            left-=len(block);h.update(block);w.write(block)
    if h.hexdigest()!=spec['sha']:fail("包内素材和清单指纹不一致，已停止绑定")
    return dest

def portable(source,p,tmp):
    d=p['portable'];base=source.stat().st_size-d['bytes']
    with source.open('rb') as f:
        songs=[stage_asset(f,base,s,tmp,str(i)) for i,s in enumerate(d['slices'])]
        video=stage_asset(f,base,d['video'],tmp,'video') if d.get('video') else None
        pdf=stage_asset(f,base,d['pdf'],tmp,'score') if d.get('pdf') else None
    return songs,video,pdf

def page_maps(pdf,p):
    # Only cue pages. A clickable row must have an actual printed timestamp.
    if not pdf:return {}
    try: import fitz
    except ImportError:
        p['issues'].append("缺 PyMuPDF，使用动作时间线和音频波形。");return {}
    if any(not t.get('cues') for t in p['music']):
        from score import infer_rows
        with fitz.open(pdf) as doc:
            if doc.needs_pass:fail("不支持加密谱页")
            infer_rows(doc,p)
    requested={}
    for i,t in enumerate(p['music']):
        for c in t.get('cues') or []:
            n=c.get('provenance',{}).get('pageNumber') or c.get('page')
            tm=c.get('routineTime',c.get('time'))
            if isinstance(n,int) and isinstance(tm,(float,int)) and 0<=tm<=t['duration']:
                requested.setdefault(n,[]).append((i,float(tm)))
    result={};total=0
    with fitz.open(pdf) as doc:
        if doc.needs_pass:fail("不支持加密谱页")
        for n,items in sorted(requested.items()):
            if n<=0 or n>len(doc) or len(result)>=100:continue
            page=doc[n-1]
            if page.rotation:continue
            w,h=page.rect.width,page.rect.height
            words=page.get_text("words")
            times={}
            for x,y,x2,y2,word,*_ in words:
                m=re.fullmatch(r'(\d{1,3})[:：.]([0-5]\d)',word.strip())
                if not m or x>w*.4:continue
                tm=int(m[1])*60+int(m[2])
                times.setdefault(tm,[]).append((round(x/w,5),round(y/h,5),round((y2-y)/h,5)))
            anchors=[]
            for i,tm in sorted(set(items)):
                cells=times.get(round(tm),[])
                if abs(tm-round(tm))>.1 or len(cells)!=1:continue
                x,y,height=cells[0]
                anchors.append({"j":i,"at":tm,"x":x,"y":y,"height":height})
            if not anchors:continue
            scale=min(1150/w,2250/h)
            jpg=page.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False).tobytes("jpeg",jpg_quality=83)
            total+=len(jpg)
            if total>12*1024*1024:
                p['issues'].append("原谱预览较多，其他页保留动作表。");break
            result[str(n)]={"image":"data:image/jpeg;base64,"+base64.b64encode(jpg).decode(),"marks":anchors}
    return result

def chapter_map(s,duration):
    c=s.get('chapter') or {}
    anchors=c.get('clockAnchors') or c.get('partialClockAnchors')
    if anchors and c.get('evidence')=='visuallyConfirmed':
        points=[[float(a['videoTime']),float(a['trackTime'])] for a in anchors]
    elif c.get('evidence')=='audioMatched' and abs(c['end']-c['start']-s['duration'])<=.25:
        points=[[c['start'],0],[c['end'],s['duration']]]
    else:return None
    if not 2<=len(points)<=64 or not all(0<=x<=duration+.05 and 0<=y<=s['duration'] for x,y in points):return None
    if not all(a<c and b<d for (a,b),(c,d) in zip(points,points[1:])):return None
    return {'anchors':points,'method':'reviewed' if anchors else 'chapter'}

def prepare(r,tmp):
    path=Path(r['source']).resolve();opts=r['opts']
    if path.is_dir():p,music,video,pdf=folder(path,opts)
    else:
        p=r['portable'];music,video,pdf=portable(path,p,tmp)
    p['issues']=[];p['pages']=page_maps(pdf,p)
    files=[];vf=None
    if video:
        if video.suffix.lower() not in VIDEO:fail("视频格式无效")
        vi=probe(video)
        if not vi['codec']:fail("没有可读的视频画面")
        sha,chunks=digest(video,True)
        p['video']={'duration':vi['duration'],'sha':sha,'bytes':video.stat().st_size,'chunks':chunks,'codec':vi['codec']}
        if vi['audio'] and vi['duration']<=14400:
            v=samples(video);vf=features(v)
        files.append((video,'video',sha,p['video']))
    for i,(t,audio) in enumerate(zip(p['music'],music)):
        ai=probe(audio);a=samples(audio)
        duration=t['duration']
        if not ai['audio'] or abs(ai['duration']-duration)>1 or abs(len(a)/4000-duration)>1.05:fail("曲目时长与音乐不符，未建立定位")
        t['wave']=waveform(a)
        files.append((audio,'track-%03d'%(i+1),t['asset']['sha256'],t))
        if not video:continue
        reviewed=chapter_map(t,vi['duration'])
        measured=match(v,vf,a,duration,vi['offset']-ai['offset']) if vf is not None else None
        if reviewed and reviewed['method']=='reviewed':t['sync']=reviewed
        elif measured:
            if reviewed and abs(measured['anchors'][0][0]-reviewed['anchors'][0][0])>.4:
                p['issues'].append(t['section']+' 视频章节与实测冲突，仅启用歌内取点。')
            else:t['sync']=measured
        elif reviewed and reviewed['method']=='chapter' and r.get("approved"): t['sync']=reviewed
        else:p['issues'].append(t['section']+' 画面未可靠对齐，可按音乐或原谱取点。')
    if video and not any(t.get('sync') for t in p['music']):
        p.pop('video',None);files=files[1:]
    mode=opts.get('media','copy')
    if mode not in ['copy','link','ask']:fail("请选 copy、link 或 ask")
    if opts.get('out') and mode!='ask':
        if mode=='link' and not path.is_dir():fail("原包不能链接临时文件，请使用 copy 或 ask")
        directory=Path(opts['out']).resolve().with_suffix('.media')
        directory.mkdir(mode=0o700,exist_ok=False)
        try:
            for f,key,sha,obj in files:
                dest=directory/(key+f.suffix.lower())
                if mode=='link':dest.symlink_to(f.resolve())
                else:
                    shutil.copyfile(f,dest)
                    if digest(dest)[0]!=sha:fail("复制媒体后指纹不符")
                obj["src"]=quote(directory.name+'/'+dest.name)
        except Exception:
            shutil.rmtree(directory);raise
    p['mediaMode']=mode
    return p

if __name__=="__main__":
    try:
        os.umask(0o077)
        with tempfile.TemporaryDirectory(prefix="sscoach-") as work:
            result=prepare(json.load(sys.stdin),Path(work))
            print(json.dumps(result,ensure_ascii=False,separators=(',',':'),allow_nan=False))
    except Exception as e:
        print("课程处理失败。"+str(e)[:400],file=sys.stderr)
        sys.exit(1)
