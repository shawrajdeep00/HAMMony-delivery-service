"""Looping HAMMony product macro. Run from the workspace:
python film-source/hero30.py path/to/ffmpeg.exe

The phone camera, light trails and reflections wrap at the 30-second seam.
The screen artwork is shared with the explainer. The loop has its own score.
"""
import math
import os
from pathlib import Path
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from collections import deque

import cv2 as cv
import numpy as np

from product import W, H, base, mask, project, rings, streaks
from screens import screen_at

FPS, DURATION = 24, 30
OUTPUT = Path('.review')
SCORE = Path('film-source/hero.wav')
TAU = math.tau
cv.setNumThreads(1)

# 0–4 dimensions, 4–8 rates, 8–12 address, 12–16 label, 16–20 group,
# 20–24 route, 24–28 handoff, 28–30 logo. Keep text in the camera safe area.
#                      yaw,   tilt,  roll, magnification, centre
POSES = np.array([
    ( 0,              -.217, .034,  .248,  .599, 719, 643),
    ( 2.7,            -.116, .099,  .145,  .664, 725, 630),
    ( 5.3,             .045, .045, -.027,  .705, 743, 623),
    ( 7.7,             .113,-.043, -.086,  .691, 751, 629),
    (10.4,             .185,-.081, -.131,  .649, 732, 642),
    (13.5,            -.033,-.026, -.022,  .696, 714, 632),
    (15.8,            -.158, .058,  .105,  .675, 694, 625),
    (18.2,            -.209, .108,  .167,  .636, 683, 624),
    (21.1,            -.041, .052,  .026,  .692, 710, 630),
    (23.3,             .091,-.021, -.073,  .709, 735, 636),
    (25.7,             .157,-.083, -.148,  .657, 750, 638),
    (27.8,            -.018,-.042,  .038,  .633, 738, 645),
    (29.0,            -.171, .005,  .201,  .599, 724, 646),
], dtype='float64')
def camera(t):
    """Periodic cubic Hermite spline with time-aware, shared tangents."""
    i = np.searchsorted(POSES[:,0], t % DURATION, side='right') - 1
    a,b,c,d = [POSES[j % len(POSES)] for j in range(i-1,i+3)]
    width = (c[0]-b[0]) % DURATION
    s = (t % DURATION - b[0])/width
    slope_b = (c[1:]-a[1:]) / ((c[0]-a[0]) % DURATION)
    slope_c = (d[1:]-b[1:]) / ((d[0]-b[0]) % DURATION)
    return (b[1:] + (c[1:]-b[1:]) * (3-2*s)*s*s
            + width*s*(s-1)*((s-1)*slope_b + s*slope_c))

# The diagonal glass reflection is soft. Compute its ramp at 1/5 resolution.
U = np.linspace(-1,1,154,dtype=np.float32)[None,:]
V = np.linspace(-1,1,316,dtype=np.float32)[:,None]
STRIPE = U + .67*V
SKY = 4*np.maximum(0,-V)
RINGBASE = [(27,23,21),(75,64,59),(26,26,26),(81,78,78),
            (178,174,174),(31,31,30),(8,7,8),(2,2,2)]
RELIEF = (0,93,190,66,208,122,53,17)
WARM = np.float32([-.48,-.17,.48])
SCREEN = np.float32([[0,0],[768,0],[768,1580],[0,1580]])

def phone(out, image, phase, pose):
    yaw,tilt,roll,size,x,y = pose
    p = project(yaw,tilt,roll,size,x,y)
    # Project all eight rings together, then illuminate each facet by its normal.
    surfaces = p(np.asarray(rings).reshape((-1,3))).reshape((8,-1,2))
    edges = np.roll(surfaces,-1,axis=1)-surfaces
    a = np.arctan2(-edges[:,:,0],edges[:,:,1])
    shine = .35+.33*np.cos(a+phase*3)**6+.60*np.maximum(0,np.sin(-2*a+.70+phase*3))**7
    colours = shine*np.float32(RELIEF)[:,None]
    light = colours[:,:,None]*(1+(.5-.5*np.cos(a-1.6))[:,:,None]*WARM)
    rgb = np.clip(np.rint(light),0,255).astype(np.int32).tolist()
    poly = np.rint(surfaces).astype(np.int32)
    nextpoly = np.roll(poly,-1,axis=1)
    quads = np.stack((poly[:-1],nextpoly[:-1],nextpoly[1:],poly[1:]),axis=2)
    for j,shape in enumerate(poly):
        cv.fillConvexPoly(out,shape,RINGBASE[j],cv.LINE_AA)
        if j:
            for quad,col in zip(quads[j-1],rgb[j]):
                cv.fillConvexPoly(out,quad,col,cv.LINE_AA)
    for side,cy,height in [(-1,-376,135),(-1,-167,135),(1,-205,234)]:
        if side*math.sin(yaw) < 0:
            continue
        for offset,shade in [(420,(10,9,8)),(423,(86,86,91))]:
            xx = offset*side
            lo,hi = cy-height/2,cy+height/2
            btn = p([[xx,lo,-13],[xx,hi,-13],[xx,hi,20],[xx,lo,20]])
            cv.fillConvexPoly(out,np.int32(btn),shade,cv.LINE_AA)

    corners = p([[-384,-790,44],[384,-790,44],[384,790,44],[-384,790,44]])
    xx,yy,ww,hh = cv.boundingRect(corners)
    x1,y1,x2,y2 = max(xx-2,0),max(yy-2,0),min(xx+ww+3,W),min(yy+hh+3,H)
    q = cv.getPerspectiveTransform(SCREEN,corners-np.float32([x1,y1]))
    pic = cv.cvtColor(np.asarray(image),cv.COLOR_RGB2BGR)
    refl = np.maximum(0,1-np.abs((STRIPE+1.94*math.sin(phase*3))*.83))**4
    gloss = cv.resize(np.uint8(20*refl+SKY),(768,1580))
    cv.add(pic,cv.cvtColor(gloss,cv.COLOR_GRAY2BGR),dst=pic)
    face = cv.warpPerspective(pic,q,(x2-x1,y2-y1),flags=cv.INTER_LINEAR)
    matte = cv.warpPerspective(mask,q,(x2-x1,y2-y1))
    cv.copyTo(face,matte,out[y1:y2,x1:x2])

ORBIT = np.linspace(-.9,3.98,156)
CO,SI = np.cos(ORBIT),np.sin(ORBIT)
def render(idx,image=None):
    t = (idx % (FPS*DURATION))/FPS
    u = t/DURATION
    phase = TAU*u
    rays = np.zeros_like(base)
    for a,b in streaks:
        r = 548+72*a+28*math.sin(phase*2+1.5*b)
        x = 708+r*CO
        y = 634+(128+64*a)*SI-(x-730)*(.44+.12*math.sin(phase*2))+a*110
        pts = np.int32(np.column_stack([x,y]))
        cv.polylines(rays,[pts],False,(int(8+9*b),int(18+29*b),int(44+54*b)),1,cv.LINE_AA)
        start = int((u*4+b)%1*186)-26
        track = pts[max(0,start):max(0,start+25)]
        if len(track)>1:
            cv.polylines(rays,[track],False,(int(60*b),int(118*b),int(249*b)),2,cv.LINE_AA)
    glow = cv.resize(cv.GaussianBlur(cv.resize(rays,(W//4,H//4)),(0,0),5),(W,H))
    out = cv.addWeighted(base,1,rays,.85,0)
    cv.addWeighted(out,1,glow,2.4,0,dst=out)
    phone(out,screen_at(t) if image is None else image,phase,camera(t))
    return out

def export(exe):
    if not SCORE.is_file():
        raise FileNotFoundError(SCORE)
    args = [exe,'-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24',
            '-s',f'{W}x{H}','-r',str(FPS),'-i','pipe:0','-i',str(SCORE),
            '-af','volume=-5dB','-c:a','aac','-b:a','192k','-c:v','libx264',
            '-threads','6','-preset','veryfast','-crf','17','-pix_fmt','yuv420p',
            '-movflags','+faststart',str(OUTPUT/'product30.mp4')]
    # Keep PIL screen generation ordered and avoid concurrent shared font state.
    pending = deque()
    with subprocess.Popen(args,stdin=subprocess.PIPE) as encoder, ThreadPoolExecutor(max_workers=3) as pool:
        for idx in range(DURATION*FPS):
            pending.append(pool.submit(render,idx,screen_at(idx/FPS)))
            if len(pending)>=5:
                encoder.stdin.write(pending.popleft().result().data)
            if idx % 120 == 0:
                print(f'Hero {idx}/{FPS*DURATION}',flush=True)
        for f in pending:
            encoder.stdin.write(f.result().data)
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError('Film encoding failed')

if __name__ == '__main__':
    OUTPUT.mkdir(exist_ok=True)
    if not cv.imwrite(str(OUTPUT/'product30.webp'),render(0),[cv.IMWRITE_WEBP_QUALITY,96]):
        raise RuntimeError('Poster encoding failed')
    if len(sys.argv)>1:
        export(sys.argv[1])
