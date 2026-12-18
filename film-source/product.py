"""HAMMony product reveal. Procedural motion photography of an original 3D device.
Shared device geometry and light effects. Run hero30.py for the homepage cut.
"""
import cv2 as cv,numpy as np,math,random,subprocess,sys
from PIL import Image,ImageFont,ImageDraw
from functools import lru_cache
from math import sin,cos,pi
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
media=Path('dist/media')
W,H=1440,1260
FPS=24; duration=14
cv.setNumThreads(1)
def sat(x):return max(0,min(1,x))
def ease(x):
    u=sat(x);return u*u*u*(10+u*(-15+6*u))
def clip(x,a,b):return ease((x-a)/(b-a))
gold='#ff7943';white='#fafafa';dim='#bfc0c6';coal='#111216'
@lru_cache(None)
def font(size,weight):
    f=ImageFont.truetype(str(media/'manrope.ttf'),size);f.set_variation_by_axes([weight]);return f
def write(d,x,y,s,size=32,weight=620,col=white,anc='lm'):
    d.text((x,y),s,col,font=font(size,weight),anchor=anc)
def roundbox(d,x,y,w,h,r,c,outline=None,width=1):d.rounded_rectangle((x,y,x+w,y+h),r,c,outline,width)
def pin(d,x,y,r,color):
    d.ellipse((x-r,y-r,x+r,y+r),color)
def chrome(d):
    write(d,66,55,'9:41',29,750)
    roundbox(d,288,23,190,59,32,'#000000')
    pin(d,449,53,13,'#14151d');pin(d,449,53,8,'#020611');pin(d,445,49,3,'#363e5a')
    for k in range(4):roundbox(d,578+9*k,62-6*(k+1),5,6*(k+1),2,white)
    for k in range(3):d.arc((618-k*5,50-k*5,634+k*5,66+k*5),220,320,white,3)
    pin(d,626,57,3,white)
    roundbox(d,657,39,47,24,7,None,'#aaa',2);roundbox(d,661,43,39,16,5,white)
    roundbox(d,706,46,3,10,1,dim)
    roundbox(d,244,1540,280,9,6,white)
    x=48
    for ch in 'HAMMony':
        ft=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf' if ch.isupper() else 'C:/Windows/Fonts/arial.ttf',53)
        d.text((x,174),ch,white,font=ft,anchor='ls');x+=ft.getlength(ch)-4
    d.rectangle((x+5,164,x+15,174),fill=gold)
    pin(d,678,152,42,'#37393e');pin(d,678,140,11,white)
    d.arc((656,155,700,193),180,360,white,5)
def cube(d,x,y,s,c):
    def xy(a,b):return x+a*s,y+b*s
    d.line([xy(0,-1),xy(1,-.48),xy(1,.54),xy(0,1.08),xy(-1,.54),xy(-1,-.48),xy(0,-1)],c,4,joint='curve')
    d.line([xy(-1,-.48),xy(0,.08),xy(1,-.48)],c,4);d.line([xy(0,.08),xy(0,1.08)],c,4);d.line([xy(-.5,-.74),xy(.5,-.22)],c,4)
def screen(mode):
    base=Image.new('RGB',(768,1580),'#101114');d=ImageDraw.Draw(base)
    if mode==0:
        rng=random.Random(78)
        for j in range(14):
            for i in range(-2,14):
                x,y=i*81+j*8,180+j*68
                roundbox(d,x,y,rng.randint(55,74),rng.randint(48,60),6,rng.choice(['#202328','#252a30','#1e2025','#25292e']))
        for i in range(-10,900,168):
            d.line([(i+130,160),(i-58,1080)],'#32363c',11)
        for j in range(3):
            d.line([(-30,310+j*250),(824,470+j*254)],'#36383e',12)
        river=[(x,round(495+54*sin(x/147)+25*cos(x/87))) for x in range(-20,800,4)]
        d.line(river,'#1b2b35',103,joint='curve');d.line(river,'#223b47',76,joint='curve')
        write(d,490,465,'Lippe',23,650,'#6f94a7')
        d.line([(53,699),(756,620)],'#40444c',14)
        d.line([(46,892),(642,356)],'#40444c',16)
        write(d,412,677,'H A M M',33,740,'#80868e')
        write(d,512,767,'Mitte',23,650,'#858a96');write(d,50,879,'Sorting hub',22,590,'#858a96')
        route=[(92,782),(240,761),(269,638),(332,569),(395,560),(422,394),(651,347)]
        d.line(route,'#101114',26,joint='curve');d.line(route,gold,13,joint='curve')
        pin(d,92,782,20,white);pin(d,92,782,11,gold)
        pin(d,651,347,25,white);pin(d,651,347,13,'#17171a')
        roundbox(d,504,246,199,62,31,white);write(d,603,277,'Your home',26,740,coal,'mm')
        ar=np.array(base)
        a=np.clip((np.arange(1580)[:,None,None]-140)/180,0,1)
        ar[:320]=ar[:320]*a[:320]+np.array([16,17,20])*(1-a[:320])
        base=Image.fromarray(ar);d=ImageDraw.Draw(base)
        roundbox(d,16,964,736,605,75,'#17191d','#323539',2)
        roundbox(d,329,987,110,7,5,'#4e5056')
        write(d,61,1067,'On the way',61,740)
        pin(d,630,1067,49,'#36261e');cube(d,630,1067,24,gold)
        write(d,62,1151,'2 parcels  ·  1 visit',36,590,dim)
        d.line([(61,1210),(704,1210)],'#36373b',2)
        write(d,61,1280,'Today, 16:00–18:00',42,690)
        write(d,61,1341,'Home delivery by cargo bike',31,520,dim)
        roundbox(d,60,1411,649,93,47,gold);write(d,384,1456,'View delivery',32,760,coal,'mm')
    elif mode==1:
        write(d,53,307,'Your parcels',67,760)
        write(d,53,397,'Two carriers. One visit.',36,550,dim)
        for i,(parcel,c) in enumerate([('Small parcel','#7abbff'),('Standard parcel','#aed7ae')]):
            y=500+223*i;roundbox(d,45,y,678,199,45,'#212328','#363940',2)
            pin(d,133,y+98,52,'#101216');cube(d,133,y+97,25,c)
            write(d,221,y+67,parcel,40,710);write(d,221,y+131,'At the sorting hub',29,530,dim)
        write(d,53,1054,'Choose a time',40,690)
        for i,s in enumerate(['14–16','16–18','18–20']):
            x=49+i*228;roundbox(d,x,1126,210,110,34,'#37261f' if i==1 else '#1c1e22',gold if i==1 else '#393a3e',3)
            write(d,x+105,1181,s,39,710,gold if i==1 else white,'mm')
        write(d,52,1320,'Today  ·  Home delivery',33,550,dim)
        roundbox(d,51,1400,666,106,53,gold);write(d,384,1452,'Save delivery',35,740,coal,'mm')
    else:
        write(d,57,318,'Pickup ready',65,740)
        write(d,57,410,'Hamm-Mitte  ·  2 parcels',36,560,dim)
        roundbox(d,56,510,656,580,60,'#23252a')
        pin(d,385,693,111,'#493028')
        cube(d,385,691,56,gold)
        write(d,384,882,'Collection code',32,600,dim,'mm')
        write(d,384,970,'8 5 4  2 9 1',68,730,white,'mm')
        roundbox(d,53,1170,662,114,57,gold);write(d,384,1227,'Let family collect',35,730,coal,'mm')
        roundbox(d,53,1312,662,114,57,'#26282c');write(d,384,1369,'Book a cargo bike',35,730,white,'mm')
    chrome(d)
    return cv.cvtColor(np.array(base),cv.COLOR_RGB2BGR)
faces=[screen(i) for i in range(3)]
U,V=np.meshgrid(np.linspace(-1,1,768,dtype=np.float32),np.linspace(-1,1,1580,dtype=np.float32))
mask=Image.new('L',(768,1580));roundbox(ImageDraw.Draw(mask),0,0,767,1579,108,255)
mask=np.array(mask)
def contour(w,h,r,z):
    a=[]
    for i,(x,y) in enumerate(((w-r,h-r),(-w+r,h-r),(-w+r,-h+r),(w-r,-h+r))):
        for v in np.linspace(i*pi/2,(i+1)*pi/2,24):a.append((x+r*cos(v),y+r*sin(v),z))
    return np.array(a)
# Rounded aluminium chassis. The sidewall, bevels and glass are independent surfaces.
rings=[contour(*args) for args in [(399,805,121,-46),(414,819,133,-31),(415,820,134,-27),(415,820,134,30),(413,818,132,34),(407,812,126,40),(405,810,124,41),(401,806,119,44)]]
def project(yaw,tilt,roll,size,x,y):
    a,b,c=yaw,tilt,roll
    R=np.array([[cos(c),-sin(c),0],[sin(c),cos(c),0],[0,0,1]])@np.array([[1,0,0],[0,cos(b),-sin(b)],[0,sin(b),cos(b)]])@np.array([[cos(a),0,sin(a)],[0,1,0],[-sin(a),0,cos(a)]])
    def p(vertices):
        v=np.asarray(vertices)@R.T
        return np.float32(v[:,:2]*(size*3400/(3400-v[:,2:]))+[x,y])
    return p
def phone(out,mode,t,yaw,tilt,roll,sz,x,y,progress):
    p=project(yaw,tilt,roll,sz,x,y)
    ringpts=[p(r) for r in rings]
    for j,pts in enumerate(ringpts):
        poly=np.round(pts).astype('int32')
        cv.fillConvexPoly(out,poly,[(27,23,21),(75,64,59),(26,26,26),(81,78,78),(178,174,174),(31,31,30),(8,7,8),(2,2,2)][j],cv.LINE_AA)
        if j==0:continue
        prev=ringpts[j-1]
        for k in range(len(pts)):
            l=(k+1)%len(pts)
            dx,dy=pts[l]-pts[k]
            a=math.atan2(-dx,dy)
            intensity=.35+.33*cos(a+t*.7)**6+.6*max(0,sin(-a*2+.7+t*.65))**7
            side= [0,93,190,66,208,122,53,17][j]*intensity
            warm=(1-cos(a-1.6))*.5
            color=tuple(min(255,round(side*(1+warm*v))) for v in [-.48,-.17,.48])
            corners=np.rint([prev[k],prev[l],pts[l],pts[k]]).astype('int32')
            cv.fillConvexPoly(out,corners,color,cv.LINE_AA)
    for s,dy,l in [(-1,-376,135),(-1,-167,135),(1,-205,234)]:
        if s*sin(yaw)<0:continue
        def button(x):return [[x*s,dy-l/2,-13],[x*s,dy+l/2,-13],[x*s,dy+l/2,20],[x*s,dy-l/2,20]]
        cv.fillConvexPoly(out,np.int32(p(button(420))),(10,9,8),cv.LINE_AA)
        cv.fillConvexPoly(out,np.int32(p(button(423))),(86,86,91),cv.LINE_AA)
    corners=p([[-384,-790,44],[384,-790,44],[384,790,44],[-384,790,44]])
    xx,yy,ww,hh=cv.boundingRect(corners);x1=max(xx-2,0);y1=max(yy-2,0);x2=min(xx+ww+3,W);y2=min(yy+hh+3,H)
    if x2-x1<1 or y2-y1<1:return
    q=cv.getPerspectiveTransform(np.float32([[0,0],[768,0],[768,1580],[0,1580]]),corners-[np.float32(x1),np.float32(y1)])
    pic=faces[mode].copy()
    if mode==0:
        pts=[(92,782),(240,761),(269,638),(332,569),(395,560),(422,394),(651,347)]
        m=progress*5.96;idx=int(m);r=m-idx
        pos=tuple(round(a*(1-r)+b*r) for a,b in zip(pts[idx],pts[idx+1]))
        cv.circle(pic,pos,50,(53,80,123),-1,cv.LINE_AA);cv.circle(pic,pos,32,(60,120,255),-1,cv.LINE_AA);cv.circle(pic,pos,31,(250,250,255),5,cv.LINE_AA)
        cv.circle(pic,pos,9,(255,255,255),-1,cv.LINE_AA)
    # A strip light moving across the glass.
    stripe=np.maximum(0,1-np.abs((U+.67*V+1.94*sin(t*.63))*.83))**4
    gloss=np.uint8(stripe*29+6*np.maximum(0,-V))
    pic=cv.add(pic,cv.merge([gloss,gloss,gloss]))
    face=cv.warpPerspective(pic,q,(x2-x1,y2-y1),flags=cv.INTER_LINEAR)
    alpha=cv.warpPerspective(mask,q,(x2-x1,y2-y1))
    canvas=out[y1:y2,x1:x2];cv.copyTo(face,alpha,canvas)
def backdrop():
    Y,X=np.ogrid[:H,:W]
    radial=np.exp(-((X-730)/380)**2-((Y-644)/368)**2)
    soft=np.exp(-((X-896)/522)**2-((Y-660)/536)**2)
    return np.uint8(np.dstack([9+24*radial+7*soft,8+38*radial+11*soft,7+85*radial+20*soft]))
base=backdrop()
noise=np.random.default_rng(411).normal(0,1.12,(H,W)).astype(np.int16)
streaks=[(random.Random(i).random()-.5,random.Random(i+34).random()) for i in range(20)]
def render(idx):
    t=idx/FPS;u=t/duration;theta=2*pi*u
    out=base.copy()
    rays=np.zeros_like(out)
    # Curved light paths spiral through the studio, behind the phone.
    for i,(a,b) in enumerate(streaks):
        v=np.linspace(-.9,3.98,156)
        r=548+72*a+28*sin(theta+1.5*b)
        x=708+r*np.cos(v);y=634+(128+64*a)*np.sin(v)-(x-730)*(.44+.12*sin(theta)) + a*110
        pts=np.int32(np.column_stack([x,y]))
        cv.polylines(rays,[pts],False,(int(8+9*b),int(18+29*b),int(44+54*b)),1,cv.LINE_AA)
        start=int((u*2+b)%1*186)-26
        track=pts[max(0,start):max(0,start+25)]
        if len(track)>1:cv.polylines(rays,[track],False,(int(60*b),int(118*b),int(249*b)),2,cv.LINE_AA)
    glow=cv.resize(cv.GaussianBlur(cv.resize(rays,(W//4,H//4)),(0,0),5),(W,H))
    out=cv.addWeighted(out,1,rays,.85,0);out=cv.addWeighted(out,1,glow,2.4,0)
    # Smooth, continuous loop with three product states and two close passes.
    zoom1=clip(t,2.9,4.52)-clip(t,4.52,6.25)
    zoom2=clip(t,7.63,9.05)-clip(t,9.05,10.36)
    zoom3=clip(t,11.86,12.85)-clip(t,12.85,13.97)
    mode=0 if t<4.52 or t>=12.85 else (1 if t<9.05 else 2)
    yaw=-.30+.42*sin(theta+.2)-.33*zoom1+.31*zoom2
    roll=.162+.09*cos(theta+.3)-.35*clip(t,2.7,6.4)+.35*clip(t,8,11.7)
    tilt=.15+.17*sin(theta-.75)+.2*zoom1
    x=719+40*sin(theta)-60*zoom1+48*zoom2
    y=621+22*cos(theta)+275*zoom1-135*zoom2-45*zoom3
    scale=.583+.016*cos(theta)+.57*zoom1+.36*zoom2+.19*zoom3
    phone(out,mode,t,yaw,tilt,roll,scale,x,y,(.48+t/7)%1)
    if zoom1+zoom2+zoom3>.89:
        strength=max(0,(max(zoom1,zoom2,zoom3)-.89)/.11)
        out=cv.GaussianBlur(out,(0,0),1+strength*9)
    return out
