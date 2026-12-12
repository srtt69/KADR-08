"""Original instrumental demo EP. Build dependencies: numpy, lameenc and vendor/mutagen."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent/'KADR'/'vendor'))
import numpy as np
import lameenc
from mutagen.id3 import ID3, TIT2, TPE1, TALB, TRCK, TCON, TBPM

SR=44100
TAU=2*np.pi
def seconds(length):
    return np.arange(round(length*SR))/SR

def hz(note):
    return 440*2**((note-69)/12)

def synth(song,title,genre,bpm,roots,scale,motif):
    rand=np.random.default_rng(2027+song)
    beat=60/bpm
    bars=48
    duration=bars*4*beat+3
    shape=(round(SR*duration),2)
    drums=np.zeros(shape,np.float32)
    music=np.zeros_like(drums)
    space=np.zeros_like(drums)
    duck=np.ones(shape[0],np.float32)
    def place(bus,at,v,level,pan=0):
        i=round(at*beat*SR)
        count=min(len(bus)-i,len(v))
        if count<=0:return
        x=v[:count]*level
        bus[i:i+count,0]+=x*np.sqrt(1-pan)
        bus[i:i+count,1]+=x*np.sqrt(1+pan)
    def fade(v,t,end,attack=.005,release=.02):
        return v*np.minimum(1,t/attack)*np.clip((end-t)/release,0,1)
    def noise(t):
        return rand.normal(0,.42,len(t))
    def note(i):
        return scale[i%7]+12*(i//7)
    t=seconds(.55)
    kick=np.sin(TAU*((48+song*3)*t+2.7*(1-np.exp(-53*t))+.24*(1-np.exp(-300*t))))
    kick=np.tanh(1.45*(kick*np.exp(-9*t)+.21*noise(t)*np.exp(-410*t)))
    t=seconds(.32)
    n=noise(t)
    clap=0
    for hit in [0,.009,.021]:
        clap+=np.where(t>hit,np.exp(-(t-hit)*64),0)
    snare=fade(.38*np.sin(TAU*(185*t+.7*(1-np.exp(-42*t))))*np.exp(-26*t)+(n-.8*np.roll(n,1))*(clap+.5*np.exp(-14*t)),t,.32,.0005)
    t=seconds(.27)
    n=noise(t)
    hat=n-2*np.roll(n,1)+np.roll(n,2)
    hh=hat*np.exp(-97*t);oh=hat*np.exp(-18*t)
    t=seconds(.48)
    shoulder=1-(.39+.12*song)*np.exp(-8*t)
    for bar in range(bars):
        start=4*bar
        root=roots[bar%len(roots)]
        section=bar//8
        fill=bar%8==7
        drop=section in (1,2,4)
        brk=section==3
        cutoff=3.12 if fill else 4
        def swing(q):
            return start+q+(.045 if round(4*q)%2 and song!=1 else 0)
        # Layered minor ninth chords, inversions kept within one octave.
        for j,k in enumerate([root,root+2,root+4,root+6,root+8]):
            m=note(k)
            while m>71:m-=12
            dur=beat*4.85
            t=seconds(dur);w=TAU*hz(m)*t
            chord=(np.sin(w+.4*np.sin(.27*TAU*t+j))+.62*np.sin(w*1.004)+.27*np.sin(w*1.997))
            place(music,start,fade(chord,t,dur,.16+.08*j,beat*1.1),[.055,.031,.047][song],(-1)**j*.57)
        if bar in (0,8,16,24,32,40):
            t=seconds(beat*4)
            wash=np.convolve(noise(t),np.ones(13)/6,mode='same')
            place(space,start,wash*np.exp(-2.2*t),.088,-.48)
        if fill and bar!=47:
            t=seconds(beat*3)
            sweep=(t/(3*beat))**2
            rise=np.sin(TAU*((255+song*113)*t+45*t**3))
            place(space,start+1,fade(sweep*(noise(t)+.25*rise),t,beat*3,release=.05),.13,.53)
        if drop or 4<=bar<8 or 40<=bar<44:
            pattern=([0,1.75,2.5,3.25] if bar%2 else [0,1.5,2.75]) if song==0 else ([0,1,2,3] if song==1 else [0,.75,1.5,2.75,3.5])
            for q in pattern:
                if q>=cutoff:continue
                place(drums,swing(q),kick,.73)
                a=round(swing(q)*beat*SR)
                np.minimum(duck[a:a+len(shoulder)],shoulder,out=duck[a:a+len(shoulder)])
            for q in ([2] if song==2 else [1,3]):
                place(drums,start+q,snare,.43)
                place(space,start+q+.012,snare,.095,.35)
            if fill:
                for j,q in enumerate([3.25,3.5,3.625,3.75]):
                    place(drums,start+q,snare,.09+.045*j,.35*(-1)**j)
        if 2<=bar<46 and (not brk or bar>=28):
            for j in range(16):
                if j%2 and (not drop or rand.random()<.54):continue
                vel=.116 if j%4==2 else (.049 if j%2 else .072)
                hit=oh if j%4==2 and (song==1 or j==14) else hh
                place(drums,swing(j/4),hit,vel*(.76+.32*rand.random()),.32*(-1)**(j//2))
        if 4<=bar<44 and not brk:
            patterns=[[(0,1.24,0),(1.5,.4,4),(2,.63,0),(2.75,.41,7),(3.5,.42,4)],
                      [(0,.46,0),(.5,.4,0),(1.5,.36,7),(2,.45,0),(2.5,.46,0),(3.25,.2,4),(3.5,.47,0)],
                      [(0,.7,0),(.75,.61,0),(1.5,.51,7),(2.25,.45,4),(2.75,.71,0),(3.5,.4,7)]]
            for q,d,shift in patterns[song]:
                if q>=cutoff:continue
                m=note(root+shift)-24
                while m<29:m+=12
                t=seconds(d*beat);w=TAU*hz(m)*t
                b=np.sin(w+.17*np.sin(2*w))+(.26+.34*song*np.exp(-12*t))*np.sin(2*w)+.12*np.sin(3*w)
                place(music,swing(q),fade(np.tanh(b*1.25),t,d*beat,.005,.046),.39)
        if bar<46:
            for j in range(16):
                if j%2 and (song!=1 or not drop):continue
                if brk and j%4:continue
                k=[0,2,4,6,8,4,2,4][(j//(1 if song==1 else 2)+bar%2)%8]
                f=hz(note(root+k)+12)
                t=seconds(.51);w=TAU*f*t
                tone=np.sin(w+.72*np.sin(2*w)*np.exp(-19*t))+.33*np.sin(w*1.004)
                place(space,swing(j/4),fade(tone*np.exp(-11*t),t,.51,.002),(.062 if drop else .045)*(1+.5*(j%4==0)),.59*(-1)**(j//2))
        if section in (1,2,3,4) and (bar<24 or bar>=26):
            for q,k,d in motif[bar%2]:
                if bar%8==7 and q>2.5:continue
                f=hz(note(k+(2 if section==4 and bar%4==3 else 0)))
                length=d*beat+.25;t=seconds(length)
                w=TAU*f*(t+.00034*np.sin(TAU*5*t)*np.minimum(.45,t))
                v=(np.sin(w+.56*np.sin(2*w)*np.exp(-7*t))+.4*np.sin(1.002*w)+.24*np.sin(2*w))
                v=fade(v*np.exp(-1.9*t),t,length,.013,.26)
                place(space,swing(q),v,.168 if not brk else .11,.09)
                if section==4:place(space,swing(q),v[::2],.053,-.47)
    # Alternating stereo delays with a diffuse short tail.
    for n in range(1,6):
        offset=round(.75*beat*n*SR)
        music[offset:]+=space[:-offset,::(-1 if n%2 else 1)]*(.44**n)
    for i in range(19):
        offset=round((.027+i*.016+rand.random()*.011)*SR)
        music[offset:,i%2]+=space[:-offset,(i+1)%2]*(.113*.902**i)
    music+=space;music*=duck[:,None];music+=drums
    music[-SR*4:]*=np.linspace(1,0,SR*4)[:,None]
    music[:500]*=np.linspace(0,1,500)[:,None]
    pcm=np.rint(np.tanh(music*1.22)*29100).astype('<i2')
    enc=lameenc.Encoder();enc.set_bit_rate(192);enc.set_in_sample_rate(SR);enc.set_channels(2);enc.set_quality(2)
    path=Path('.tests/ep')/(title+'.mp3')
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(enc.encode(pcm.tobytes())+enc.flush())
    tags=ID3()
    for cls,text in [(TIT2,title),(TPE1,'Волна'),(TALB,'После полуночи'),(TRCK,str(song+1)),(TBPM,str(bpm)),(TCON,genre)]:
        tags.add(cls(encoding=3,text=[text]))
    tags.save(path,v2_version=3)
    print(path,round(duration,1),'sec, peak',np.max(abs(pcm)), 'rms',round(np.sqrt(np.mean((pcm/32768)**2)),3),flush=True)

if __name__=='__main__':
    synth(0,'Свет в окнах','UK Garage',128,[0,-2,-5,-1],[62,64,65,67,69,71,72],
          [[(0,9,.65),(.75,11,.46),(1.5,8,1),(2.75,7,.5),(3.5,4,.4)],[(.25,6,.45),(1,7,.9),(2.5,4,1.28)]])
    synth(1,'Магнитное поле','Techno',136,[0,0,-2,-1],[66,68,69,71,73,74,76],
          [[(.5,4,.24),(.875,7,.35),(1.75,6,.46),(2.5,4,.25),(3.25,2,.52)],[(0,0,.7),(1.5,7,.35),(2.25,8,.35),(3,6,.78)]])
    synth(2,'Нулевая фаза','Future Garage',146,[0,-2,-4,-1],[60,62,63,65,67,68,70],
          [[(0,4,.7),(.75,9,.68),(1.5,8,.35),(2,7,1.15),(3.5,4,.3)],[(0,6,.42),(.5,7,1.17),(2.25,11,.39),(2.75,9,.95)]])

