"""Motion graphics and original instrumental score. Shared parcel artwork for screens.py."""
import math,sys,subprocess,random
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
from pathlib import Path
from math import sin,cos,pi
from concurrent.futures import ThreadPoolExecutor
W,H,FPS,D=1600,900,24,22
media=Path('dist/media')
orange='#ff7942'
white='#fbfafa'
blue='#85baff'
def clamp(t):return max(0,min(1,t))
def ease(t):
    x=clamp(t)
    return x*x*(3-2*x)
def curve(t):
    return 1-(1-clamp(t))**4
@lru_cache(None)
def font(size,wt):
    ft=ImageFont.truetype(str(media/'manrope.ttf'),size)
    ft.set_variation_by_axes([wt])
    return ft
def text(d,x,y,s,sz=60,c=white,w=730,anchor='mm',track=-2):
    f=font(sz,w); widths=[f.getlength(ch) for ch in s]
    if anchor=='mm':x-=sum(widths)*.5+(len(s)-1)*track*.5
    for ch,k in zip(s,widths):
        d.text((round(x),round(y)),ch,c,font=f,anchor='lm')
        x+=k+track
def makeBackdrop(x,y):
    v,u=np.ogrid[:H,:W]
    radial=np.exp(-((u-x)/520)**2-((v-y)/400)**2)
    soft=np.exp(-((u-1300)/940)**2-((v-370)/760)**2)
    noise=np.random.default_rng(16).normal(0,.7,(H,W))
    return Image.fromarray(np.uint8(np.dstack([6+radial*r+soft*s+noise for r,s in [(44,6),(26,8),(20,13)]])))
backgrounds=[makeBackdrop(800,440),makeBackdrop(1120,440)]
def parcel(d,x,y,size,rot,col):
    # Orthographic three-axis projection, including the tape and shipping label.
    def p(i,j,k):
        a,b=i-.5,j-.5
        return (round(x+size*(a*cos(rot)-b*sin(rot))),round(y+size*((a*sin(rot)+b*cos(rot))*.46-(k-.5)*.81)))
    def face(nodes,color):d.polygon([p(*v) for v in nodes],color)
    a=1 if sin(rot)>=0 else 0
    b=1 if cos(rot)>=0 else 0
    face([(a,0,0),(a,1,0),(a,1,1),(a,0,1)],'#895637' if a else '#9a6242')
    face([(0,b,0),(1,b,0),(1,b,1),(0,b,1)],'#c78953')
    face([(0,0,1),(0,1,1),(1,1,1),(1,0,1)],'#f1bb80')
    face([(.41,0,1),(.41,1,1),(.59,1,1),(.59,0,1)],col)
    face([(.41,b,1),(.59,b,1),(.59,b,0),(.41,b,0)],col)
    face([(.05,b,.84),(.33,b,.84),(.33,b,.48),(.05,b,.48)],'#ffeccd')
    for mask in range(10):
        w=.079+.023*mask
        face([(w,b,.62),(w+.009,b,.62),(w+.009,b,.52),(w,b,.52)],'#281d18')
    for yy,l in [(.79,.24),(.72,.18)]:
        face([(.08,b,yy),(l,b,yy),(l,b,yy-.024),(.08,b,yy-.024)],'#4a3e34')
    face([(.705,.27,1),(.932,.27,1),(.932,.75,1),(.705,.75,1)],'#f5eee4')
    for i in range(8):
        t=.72+i*.024
        face([(t,.35,1),(t+.011,.35,1),(t+.011,.53,1),(t,.53,1)],'#624637')
def dot(d,x,y,r,c):
    d.ellipse((x-r,y-r,x+r,y+r),fill=c)
def ring(d,x,y,r,c,width):
    d.ellipse((x-r,y-r,x+r,y+r),outline=c,width=width)
def trail(d,points,amount,col,width=7):
    points=np.array(points,float)
    seg=np.linalg.norm(np.diff(points,axis=0),axis=1)
    left=clamp(amount)*seg.sum()
    out=[tuple(points[0])]
    for i,l in enumerate(seg):
        pos=points[i]+(points[i+1]-points[i])*min(1,left/l)
        out.append(tuple(pos))
        left-=l
        if left<=0:break
    d.line(out,col,width,joint='curve');dot(d,*out[-1],width*1.35,col)
def bike(d,x,y,t):
    # Wheel angle, crank and spokes all follow the same travelled distance.
    def point(a,b):return round(x+a),round(y+b)
    def line(pts,c,w):d.line([point(*p) for p in pts],c,w,joint='curve')
    for xx in [-197,201]:
        r=96
        dot(d,*point(xx,0),r,'#13161c');ring(d,*point(xx,0),r,'#646771',10)
        ring(d,*point(xx,0),r-11,'#dadbde',3)
        for k in range(12):
            a=2*pi*k/12+t*7.5
            line([(xx,0),(xx+cos(a)*83,sin(a)*83)],'#424755',2)
        dot(d,*point(xx,0),10,'#b3b7c3')
    line([(-197,0),(-78,-136),(43,7),(151,7),(183,-88),(201,0)],orange,16)
    line([(-197,0),(-30,8),(19,-175),(27,-200),(4,-200)],orange,15)
    line([(-30,8),(-86,-163)],'#ccd2de',10);line([(-115,-159),(-59,-159)],'#f7f5ef',17)
    line([(19,-176),(53,-202),(78,-202)],'#d9dbdf',10)
    dot(d,*point(-30,8),25,'#4e555e');ring(d,*point(-30,8),26,white,3)
    a=t*3.1
    line([(-30-34*cos(a),8-34*sin(a)),(-30+34*cos(a),8+34*sin(a))],white,5)
    parcel(d,*point(103,-164),82,.41,blue);parcel(d,*point(175,-169),87,.34,orange)
    d.polygon([point(26,-145),point(233,-145),point(165,-24),point(42,-24)],'#fa7132')
    d.polygon([point(164,-143),point(230,-143),point(164,-25),point(123,-25)],'#c84517')
    text(d,*point(89,-91),'H.',55,'#1b1917',800)
    dot(d,*point(233,-134),9,'#fff3c7')
def scene(idx):
    t=idx/FPS
    start,stop=next((a,b) for a,b in [(0,4.6),(4.6,9.3),(9.3,14),(14,18.3),(18.3,22)] if a<=t<b)
    u=t-start
    im=backgrounds[int(4.6<=t<18.3)].copy();d=ImageDraw.Draw(im)
    if t<4.6:
        text(d,800,102,'H A M M - M I T T E',23,'#fca779',700,track=1)
        for k,(dest,color) in enumerate([(576,blue),(1024,orange)]):
            f=curve((u-k*.19)/1.6)
            x=dest+(1-f)*(-580 if k==0 else 580)
            y=387+(1-f)*160+12*sin(u*1.6+k)
            d.ellipse((x-169,592,x+169,614),'#090a0d')
            parcel(d,x,y,259,.30+f*.23+.14*u if k==0 else 1.16-.155*u,color)
        text(d,800,733+50*(1-curve(u)), 'Two parcels. Two carriers.',78,track=-4)
    elif t<9.3:
        for i in range(-10,11):
            a=1100+i*88+(u*12)%88
            d.line([(a-300,0),(a+300,H)],'#29282a',2)
            d.line([(a+640,0),(a-640,H)],'#29282a',2)
        for i in range(635):
            c=int(7+5*i/635)
            d.line([(i,0),(i,H)],(c,c+1,c+4))
        for pts,c in [([(760,0),(865,155),(1070,155),(1070,305),(1180,455)],blue), ([(1600,820),(1374,820),(1254,642),(1254,528),(1180,455)],orange)]:
            trail(d,pts, ease((u-.1)/2.45),c,9)
        for k in range(3):
            s=clamp((u-2.1-.33*k)/1.25)
            if 0<s<1:ring(d,1180,455,65+170*s,(int(176*(1-s))+42,int(86*(1-s))+43,44),3)
        dot(d,1180,455,74,'#181b22');ring(d,1180,455,75,white,4)
        d.line([(1143,487),(1143,442),(1180,419),(1217,442),(1217,487),(1143,487)],white,6,joint='curve')
        for q in range(3):d.line([(1161,458+12*q),(1199,458+12*q)],orange,6)
        shift=77*(1-curve(u))
        text(d,108,360+shift,'One local',95,white,760,'lm',-6)
        text(d,108,463+shift,'hub.',95,orange,760,'lm',-6)
        text(d,110,584+shift,'Parcels sorted by destination',32,'#d7d6d4',550,'lm',-1)
    elif t<14:
        x=1110-1390*(1-curve(u/1.65))+1050*ease((u-3.74)/1.03)
        rng=random.Random(101)
        for i in range(22):
            y=rng.randint(185,743);pos=(rng.randint(0,2000)-u*740)%2000-200
            d.line([(pos,y),(pos+rng.randint(35,180),y)],'#4d342a' if i%2 else '#29282a',rng.randint(1,3))
        d.line([(0,661),(1600,661)],'#6a5246',3)
        bike(d,x,557,u)
        if u>1.1:
            shift=60*(1-curve((u-1.1)/.9))
            text(d,107,355+shift,'One bike.',92,white,760,'lm',-5)
            text(d,107,454+shift,'One visit.',92,orange,760,'lm',-5)
    elif t<18.3:
        for pts in [[(908,679),(908,280),(1260,280),(1260,679)],[(796,680),(1410,680)]]:
            trail(d,pts,curve(u/1.8),'#746558',7)
        dot(d,1210,457,17,orange)
        for k in [0,1]:
            f=curve((u-.6-k*.28)/1.4)
            parcel(d,1065+145*k+600*(1-f),600-3*k,128,.45+.25*k+.1*sin(u),[orange,blue][k])
        for k in range(3):
            v=clamp((u-1.8-k*.25)/1.2)
            if 0<v<1:ring(d,1210,457,22+v*121,(int(190*(1-v)+39),int(95*(1-v)+32),27),3)
        text(d,107,352,'Your door.',92,white,760,'lm',-5)
        text(d,107,460,'Your time.',92,orange,760,'lm',-5)
        text(d,111,575,'Home delivery   /   16:00–18:00',31,'#dee0e4',550,'lm',-1)
    else:
        t0=curve(u/1.2)
        x0=799
        fb=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',164);fr=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',164)
        x=800-(fb.getlength('HAMM')+fr.getlength('ony')-45)/2
        for c in 'HAMMony':
            ft=fb if c.isupper() else fr
            d.text((x,465+38*(1-t0)),c,font=ft,anchor='ls',fill=white)
            x+=ft.getlength(c)-12
        d.rectangle((x+15,435+38*(1-t0),x+45,465+38*(1-t0)),fill=orange)
        text(d,800,565,'DELIVERY, TOGETHER.',24,'#f3d9ce',600,track=9)
    alpha=min(ease(u/.39),ease((stop-t)/.41))
    if alpha<1:im=Image.blend(Image.new('RGB',(W,H),(6,7,9)),im,alpha)
    return im

from score import score
