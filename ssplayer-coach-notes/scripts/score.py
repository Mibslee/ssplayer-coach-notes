"""Find timestamped movement tables from page geometry, preserving the original page."""
import re

def words_in_line(words,y,xmin,xmax):
    return " ".join(w[4] for w in sorted(words,key=lambda w:w[0])
                    if xmin<=w[0]<xmax and abs(w[1]-y)<max(4,(w[3]-w[1])*.46)).strip()

def section_number(page,words):
    # A page header may say "01B." or "05A / 05B." while music is a continuous T1/T5.
    candidates=[]
    for w in words:
        if w[0]>.26*page.rect.width or w[1]>.18*page.rect.height:continue
        token=re.fullmatch(r'(\d{1,3})([A-Za-z]?)[.．、:]?',w[4])
        if token and 0<int(token[1])<=500:
            candidates.append((w[3]-w[1],int(token[1]),token[2].upper()))
    if not candidates:return None
    _,no,suffix=max(candidates)
    return 'T'+str(no)+suffix

def rows(page,words):
    width=page.rect.width
    def column(names):
        return next((w for w in words if w[4].strip().upper() in names and w[1]<page.rect.height*.60),None)
    action=column({'EXERCISE','CHOREOGRAPHY','MOVEMENT','MOVE','动作','動作','编排','編排'})
    song=column({'MUSIC','MUSIC/CUE','音乐','音樂','乐段','樂段'})
    if not action or not song or abs(song[1]-action[1])>15 or action[0]<=song[0]:return []
    counts=column({'CTS','COUNTS','拍数','拍數'})
    reps=column({'REPS','重复','重複','次数','次數'})
    cx=counts[0] if counts and counts[0]>action[0] else width*.83
    rx=reps[0] if reps and reps[0]>cx else width*.91
    printed=[]
    for x,y,_,_,label,*_ in words:
        m=re.fullmatch(r'(\d{1,3})[:：]([0-5]\d)',label)
        if not m or x>=song[0] or y<=song[1]:continue
        tm=int(m[1])*60+int(m[2])
        text=words_in_line(words,y,action[0]-15,cx-9)
        printed.append((y,{"time":tm,"action":text or "原谱动作","music":words_in_line(words,y,song[0]-6,action[0]-16),
            "counts":words_in_line(words,y,cx-9,rx-9),"repetitions":words_in_line(words,y,rx-9,width),
            "page":page.number+1}))
    printed.sort(key=lambda k:k[0])
    if len(printed)<2 or any(a[1]['time']>=b[1]['time'] for a,b in zip(printed,printed[1:])):return []
    return [v for _,v in printed]

def infer_rows(doc,p):
    target=[t for t in p['music'] if not t.get('cues')]
    if not target:return
    claimed={t['section'] for t in p['music'] if t.get('cues')}
    detected=0
    for page in doc:
        if page.rotation:continue
        words=page.get_text('words')
        table=rows(page,words)
        if not table:continue
        key=section_number(page,words)
        explicit=[t for t in target if page.number+1 in t.get('scorePages',[])]
        if explicit:candidates=explicit
        elif key and key not in claimed:
            candidates=[t for t in target if t['section']==key and not t.get('scorePages')]
            if not candidates:
                short=re.sub('[A-Z]$','',key)
                if short in claimed:continue
                candidates=[t for t in target if t['section']==short and not t.get('scorePages')]
        else:continue
        if len(candidates)!=1:continue
        t=candidates[0]
        previous=t.get('cues') or []
        if table[-1]['time']>t['duration'] or (previous and table[0]['time']<=previous[-1]['time']):
            p['issues'].append('第 '+str(page.number+1)+' 页时钟重复或超出歌曲，未猜测偏移。')
            continue
        t['cues']=previous+table
        detected+=len(table)
    if detected:
        p['scoreDetected']=detected
        p['issues'].append('已从原谱识别 '+str(detected)+' 个时间行，建议核对组合与换边。')
