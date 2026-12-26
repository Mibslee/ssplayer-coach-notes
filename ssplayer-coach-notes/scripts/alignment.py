"""Map local video time to verified, song-relative seconds. No media is written here."""
import json, math, subprocess
import numpy as np

RATE, HOP, FRAME = 4000, 200, 512
FORMATS="mp3,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,wav,flac,aac,aiff,ogg,asf,avi,mpeg,mpegts"

def probe(path):
    data=json.loads(subprocess.check_output(["ffprobe","-v","error","-protocol_whitelist","file,pipe",
        "-format_whitelist",FORMATS,"-show_entries","format=start_time,duration:format_tags=title,album,track:stream=codec_type,start_time,codec_name",
        "-of","json",str(path)],timeout=45))
    f=data["format"]
    duration=float(f["duration"])
    if not math.isfinite(duration) or duration<=0: raise ValueError("媒体时长异常")
    audio=next((s for s in data["streams"] if s["codec_type"]=="audio"),None)
    video=next((s for s in data["streams"] if s["codec_type"]=="video"),None)
    return dict(duration=duration,tags={k.lower():v for k,v in f.get('tags',{}).items()},audio=bool(audio),
                codec=(video or {}).get('codec_name'),offset=float((audio or {}).get('start_time',0))-float(f.get('start_time',0)))

def samples(path):
    # Keep only a low-rate mono analysis stream. The original recording stays untouched.
    cmd=["ffmpeg","-nostdin","-v","error","-threads","1","-protocol_whitelist","file,pipe","-format_whitelist",FORMATS,
         "-i",str(path),"-map","0:a:0","-vn","-ac","1","-ar",str(RATE),"-t","14400","-f","f32le","pipe:1"]
    buf=subprocess.check_output(cmd,timeout=600)
    a=np.frombuffer(buf,dtype="<f4")
    if not len(a): raise ValueError("没有可读取的音轨")
    return a

def waveform(a):
    # Four RMS values per second, for visual navigation only.
    n=RATE//4
    v=np.sqrt(np.mean(np.pad(a,(0,(-len(a))%n)).reshape(-1,n)**2,axis=1))
    return np.round(100*np.clip(v/max(1e-7,float(np.percentile(v,99.7))),0,1)).astype(int).tolist()

def features(y):
    if len(y)<FRAME:return np.empty((0,16),np.float32)
    frames=np.lib.stride_tricks.sliding_window_view(y,FRAME)[::HOP]
    window=np.hanning(FRAME).astype(np.float32)
    bands=np.round(np.geomspace(5,235,17)).astype(int)
    result=np.empty((len(frames),16),np.float32)
    for i in range(0,len(frames),1024):
        spectrum=np.abs(np.fft.rfft(frames[i:i+1024]*window,axis=1))
        band=np.add.reduceat(spectrum[:,:bands[-1]],bands[:-1],axis=1)
        m=np.log(np.maximum(band,1e-5))
        m-=m.mean(axis=1,keepdims=True)
        m-=m.mean(axis=0,keepdims=True)
        result[i:i+len(m)]=m/np.maximum(1e-6,np.linalg.norm(m,axis=1,keepdims=True))
    return result

def locate(video,music):
    # Spectral coarse search handles speech mixed with the music.
    size=1<<(len(video)+len(music)-2).bit_length()
    total=np.zeros(size//2+1,complex)
    for v,m in zip(video.T,music.T):
        total+=np.fft.rfft(v,n=size)*np.fft.rfft(m[::-1],n=size)
    score=np.fft.irfft(total,n=size)[len(music)-1:len(video)]/len(music)
    k=int(score.argmax());peak=float(score[k])
    score[max(0,k-20):k+21]=-1
    return k*HOP/RATE,peak,peak-float(score.max())

def refine(video,music,guess,t,length=10,radius=.16):
    center=int(round(t*RATE))
    start=max(0,center-round(length*RATE/2))
    x=music[start:start+length*RATE].astype('float64')
    ref=round(guess*RATE)+start
    radius=round(radius*RATE)
    pos=max(0,ref-radius)
    y=video[pos:ref+len(x)+radius].astype('float64')
    if len(y)<len(x) or len(x)<RATE or x.std()<1e-5:return None
    x-=x.mean()
    n=1<<(len(y)+len(x)-2).bit_length()
    corr=np.fft.irfft(np.fft.rfft(y,n)*np.fft.rfft(x[::-1],n),n)[len(x)-1:len(y)]
    sq=np.concatenate(([0.],np.cumsum(y*y)))
    norm=np.sqrt(np.maximum(1e-16,(sq[len(x):]-sq[:-len(x)])*np.sum(x*x)))
    matches=np.abs(corr/norm)
    i=int(matches.argmax())
    return ((start+len(x)/2)/RATE,(pos+i-start)/RATE,float(matches[i]))

def match(video,vf,music,duration,pts=0):
    mf=features(music)
    if len(mf)<100 or len(vf)<len(mf):return None
    guess,score,gap=locate(vf,mf)
    window=min(10,max(2,int(duration/10)))
    times=np.linspace(window*.6,duration-window*.6,max(5,min(40,int(duration/15)+5)))
    all_hits=[refine(video,music,guess,t,window) for t in times]
    hits=[h for h in all_hits if h and h[2]>=.14]
    # Reject edits, repeated lookalikes and unstable offsets instead of snapping to a neighboring song.
    if len(hits)<max(4,len(times)*.65) or score<.19 or gap<.04:return None
    x,b,strength=np.array(hits).T
    if x.min()>duration*.24 or x.max()<duration*.76 or np.diff(x).max()>duration*.4:return None
    slope,intercept=np.polyfit(x,b,1)
    if np.ptp(b)<.035:
        intercept=float(np.median(b));slope=0.
    residual=float(np.max(np.abs(b-intercept-x*slope)))
    if residual>.09 or abs(slope)>.004:return None
    start=intercept+pts;end=start+duration*(1+slope)
    if start<-.18 or end>len(video)/RATE+pts+.18:return None
    return {"anchors":[[max(0,round(start,6)),0],[round(end,6),duration]],"method":"recording",
            "checks":len(hits),"total":len(times),"maxError":round(residual,5),
            "score":round(score,4),"gap":round(gap,4),"weakest":round(float(strength.min()),3)}
