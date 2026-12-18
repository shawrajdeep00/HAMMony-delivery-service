"""HAMMony explainer, 30 seconds at 120 BPM. Based on the original score.py. Run from the bundle root with Python, NumPy and SciPy."""
from pathlib import Path
import math
import wave
import numpy as np
from scipy import signal

SR = 48000
TAU = math.tau
BEAT = .5
HERE = Path(__file__).resolve().parent

def seconds(n):
    return np.arange(round(n*SR), dtype=np.float64) / SR

def hz(key):
    return 440 * 2 ** ((key-69)/12)

def envelope(t, rise, decay, release=.01):
    return -np.expm1(-t/rise)*np.exp(-t/decay)*np.clip((t[-1]-t)/release,0,1)

def filter_band(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order,(lo,hi),btype='bandpass',fs=SR,output='sos'),x)

def score():
    # 15 bars: seven two-bar chapters, then a one-bar endmark.
    rng=np.random.default_rng(20261216)
    length=30
    n=SR*length
    t=seconds(length)
    drums,bass,keys,air=(np.zeros((n,2)) for _ in range(4))

    def put(bus,at,x,amp=1,pan=0):
        i=round(at*SR)
        stereo=x[:,None]*amp*np.sqrt(np.array([1-pan,1+pan]))
        if i<n and i+len(x)>0:
            s=max(0,-i)
            a=min(n-i,len(x))
            bus[i+s:i+a]+=stereo[s:a]

    def noise(z,l,h):
        x=filter_band(rng.normal(size=len(z)),l,h)
        return x/(x.std()+1e-10)

    def kick(at,amp):
        z=seconds(.405)
        # Exponential pitch fall, from a quick beater tick to A1.
        phase=TAU*(54*z+91*.026*(-np.expm1(-z/.026))+185*.003*(-np.expm1(-z/.003)))
        env=envelope(z,.00085,.098,.065)
        y=np.tanh(1.34*env*(np.sin(phase)+.16*np.sin(phase*2+.16)))
        y+=noise(z,1700,6900)*envelope(z,.00018,.0032)*.058
        put(drums,at,y,amp)

    def tick(at,amp,open_hat=False,pan=0):
        z=seconds(.22 if open_hat else .096)
        hiss=noise(z,6500,15800)
        metal=np.mean([np.sign(np.sin(TAU*f*z)) for f in [511,737,991,1223,1643,2107]],axis=0)
        sparkle=filter_band(metal,7200,14100)
        y=(.63*hiss+1.6*sparkle)*envelope(z,.00065,.046 if open_hat else .017,.02)
        put(drums,at,y,amp,pan)

    def clap(at,amp):
        z=seconds(.23)
        bursts=sum(np.exp(-np.maximum(z-u,0)/.007)*(z>=u) for u in [0,.010,.0195,.028])
        thin=noise(z,1250,8000)*bursts*.57
        body=noise(z,780,2050)*envelope(z,.0011,.041)
        tail=noise(z,2000,11000)*envelope(z,.017,.059)
        put(drums,at,(thin+body*.44+tail*.36)*np.minimum(z/.00045,1),amp,.04)
        put(air,at+.013,tail,amp*.29,-.48)

    def low(at,midi,amp,duration):
        z=seconds(duration)
        p=TAU*hz(midi)*(z+.00058*(-np.expm1(-z/.008)))
        x=np.sin(p)+.42*np.sin(2*p+.15)+np.exp(-z/.075)*(.28*np.sin(3*p)+.14*np.sin(4*p))
        put(bass,at,np.tanh(x*1.12)*envelope(z,.004,.161,.035),amp)

    def glass(at,midi,amp,pan,decay=.18):
        # A soft mallet with a rapidly closing FM envelope, followed by alternating taps.
        z=seconds(min(2.7,decay*8))
        p=TAU*hz(midi)*z
        y=np.sin(p+.71*np.sin(2.003*p)*np.exp(-z/.053))+.25*np.sin(2.001*p+.12)*np.exp(-z/.13)
        y+=.165*np.sin(p*3.004+.25)*np.exp(-z/.07)+.055*np.sin(p*5.012)*np.exp(-z/.025)
        y*=envelope(z,.0023,decay,.032)
        put(keys,at,y,amp,pan)
        for i in range(1,5):
            put(air,at+i*.375,y,amp*.32**i,(-1)**i*(.5+.32*pan))
        put(air,at+.023,y,amp*.17,-.65*pan)

    def chord(at,notes,gain,decay):
        z=seconds(min(decay*5.5,3.8))
        for k,midi in enumerate(notes):
            for side in (-1,1):
                p=TAU*hz(midi)*(1+side*.0021)*z
                y=np.sin(p)+np.exp(-z/.18)*(.42*np.sin(p*2)+.24*np.sin(3*p)+.1*np.sin(5*p))
                y*=envelope(z,.012 if decay<.4 else .06,decay,.115)
                put(keys,at+.004*k+.002*side,y,gain/(1+.075*k),side*.72)

    def lift(end,duration,amp):
        z=seconds(duration)
        k=z/duration
        for side in [-1,1]:
            x=noise(z,2200,9100)*k**3+noise(z,640,2800)*np.sin(k*np.pi)*.37
            put(air,end-duration,x*np.minimum((duration-z)/.055,1),amp,side*.73)
        z=seconds(.85)
        put(air,end,noise(z,3500,11800)*envelope(z,.004,.146),amp*1.25)

    def tap(at,key,pan):
        # A rounded pitched drop followed by a much shorter contact sound.
        z=seconds(.19)
        p=TAU*hz(key)*(z+.0048*(-np.expm1(-z/.009)))
        y=(np.sin(p)+.21*np.sin(p*1.996))*envelope(z,.0007,.031)
        y+=noise(z,1400,6000)*envelope(z,.00045,.0045)*.24
        put(air,at,y,.123,pan)
        put(air,at+.069,y,.024,-pan)

    def bell(at,midi,level,pan):
        z=seconds(1.8)
        phase=TAU*hz(midi)*z
        ring=sum(gain*np.sin(phase*ratio)*envelope(z,.001,decay,.14)
                 for ratio,gain,decay in [(1,.8,.44),(1.003,.32,.28),
                   (2.016,.26,.25),(3.86,.09,.13),(5.4,.04,.05)])
        put(keys,at,ring,level,pan)

    # F#m9, Dmaj9, Aadd9 and E6/9. Keep the low voice monophonic.
    harmony=[(30,[57,61,64,68]),(38,[57,61,64,66]),(33,[56,59,61,64]),(40,[56,59,61,66])]
    bars=[0,0,1,1,2,2,3,3,0,0,1,1,2,3,2]
    for bar,which in enumerate(bars):
        start=bar*2
        root,ch=harmony[which]
        if bar==14:
            kick(start,.45)
            break
        chord(start+.225,ch,.021 if bar<12 else .026,.64)
        if bar<12:
            chord(start+1.247,ch,.029,.167)
            if bar in (1,3,5,7,9,11):chord(start+1.74,ch,.019,.118)
        for j in range(4):
            beat=bar*4+j
            at=beat*BEAT
            # Thin out the groove for the doorbell; let the pickup to the logo breathe.
            if beat>=51:continue
            if not (bar in (3,7,11) and j==3):
                kick(at,.61*(1 if j==0 else .927))
                key=root+7 if j==3 and bar in [1,5,9] else root
                low(at+.216,key,.297 if j in (0,2) else .248,.252)
                if j==1 or (j==3 and bar%2==0):
                    low(at+.128,root+12,.098,.098)
            tick(at+.25,.093 if j%2==0 else .081,True,(-1)**j*.19)
            if j in (1,3) and beat not in (13,19):clap(at+.008,.079 if bar else .054)
            if bar>0 and (j!=2 or bar%2==1):
                tick(at+.134,.036 if j!=3 else .05,False,-.36)
            if bar in (1,3,4,5,6,7,9,10,11):
                tick(at+.384,.035 if j%2==0 else .028,False,.42)
        if bar in (1,3,5,7,9,11):
            for j in range(3):tick(start+1.632+j*.122,.043+j*.009,False,.32-j*.33)

    melody=[(.125,73,1),(.75,69,.72),(1.375,76,.87),(2.25,73,.87),(2.875,71,.52),
            (3.25,69,.89),(3.75,68,.49),(4.5,66,1.05),(5.25,69,.69),(5.875,73,.93),
            (6.75,69,.58),(7.125,76,.91),(7.5,73,.63),(8.25,71,.6),
            (9,73,1),(10.25,71,.79),(10.875,69,.64),(11.5,73,.8),
            (12.125,71,.74),(12.75,68,.91),(13.375,66,.66),
            (14,71,.91),(14.75,73,.64),(15.875,76,.73),
            (16.25,73,.92),(17.25,69,.55),(17.625,71,.54),(18.25,76,.89),
            (19,73,.78),(19.375,69,.56),(19.75,68,.47),
            (20.125,66,1),(20.75,69,.65),(21.375,73,.94),(22,76,.8),
            (22.75,78,.75),(23.125,76,.71),(23.5,73,.68),(24.125,71,.72),(24.75,69,.69)]
    for i,(at,key,level) in enumerate(melody):
        glass(at,key,.105*level,(-.27,.28,.05,.22,-.19)[i%5],.193 if i%3==0 else .125)
    for cue in [4,8,12,16,20,24,28]:
        lift(cue,.75 if cue!=28 else 1.12,.016 if cue in (8,16,24,28) else .011)

    # Select a rate, set the pin, then confirm postage with a short two-note answer.
    for at,key,pan in [(6.5,81,.12),(9.5,76,-.12),(15,83,.06)]:
        tap(at,key,pan)
    glass(15.125,80,.063,-.15,.12)
    glass(15.25,83,.054,.15,.19)
    bell(25.5,76,.129,-.14)
    bell(25.875,73,.119,.14)
    chord(27.994,[45,52,57,59,61,64],.054,.76)
    for at,key,gain,pan in [(28,69,.103,-.18),(28.25,73,.095,.21),(28.5,76,.102,.01)]:
        glass(at,key,gain,pan,.427)

    # A short room on the tonal layers only. Preserve the centre of the kick.
    for side in [0,1]:
        z=seconds(1.28)
        ir=filter_band(rng.normal(size=z.size),450,7100)*np.exp(-z/.217)*np.clip((z-.023)/.018,0,1)
        ir/=np.linalg.norm(ir)
        wet=signal.fftconvolve(keys[:,side],ir)*.245
        air[:,side]+=wet[:n]

    pump=1-.55*np.exp(-(t%BEAT)/.077)
    pump[t>=25.45]=1
    mix=drums+bass+(keys+air)*pump[:,None]
    mix=np.tanh(mix*1.28)
    mix*=np.minimum(1,t/.004)[:,None]*np.clip((length-.035-t)/.55,0,1)[:,None]
    mix*=.80/np.max(abs(mix))
    path=HERE/'explainer.wav'
    with wave.open(str(path),'wb') as f:
        f.setparams((2,2,SR,0,'NONE','NONE'))
        f.writeframes(np.rint(mix*32767).astype('<i2').tobytes())
    return path

if __name__=='__main__':
    print(score())
