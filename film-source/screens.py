"""Motion art shared by the homepage phone and the full-width film."""
import math,random
from math import sin,cos,pi
from functools import lru_cache
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageFilter
import numpy as np
from film import parcel
MEDIA=Path("dist/media")
WHITE='#faf9f7';SOFT='#bbc0c6';INK='#101114';GOLD='#ff7844';GREEN='#92ebc2';BLUE='#92bfff'
CARD='#1b1d21';LINE='#36383e'
@lru_cache(None)
def face(size,weight=700):
    f=ImageFont.truetype(str(MEDIA/'manrope.ttf'),int(size));f.set_variation_by_axes([weight]);return f
def txt(d,x,y,s,size=40,color=WHITE,wt=680,anchor='lm'):
    d.text((round(x),round(y)),s,font=face(size,wt),fill=color,anchor=anchor)
def box(d,x,y,w,h,r=28,fill=CARD,border=None,bw=2):
    d.rounded_rectangle((x,y,x+w,y+h),radius=r,fill=fill,outline=border,width=bw)
def circ(d,x,y,r,fill,border=None,bw=3):d.ellipse((x-r,y-r,x+r,y+r),fill=fill,outline=border,width=bw)
def line(d,pts,c,w):d.line(pts,fill=c,width=w,joint='curve')
def sat(x):return max(0,min(1,x))
def go(x):
    v=sat(x);return v*v*(3-2*v)
def pop(x):return 1-(1-sat(x))**4
def check(d,x,y,r,fill=GREEN):
    circ(d,x,y,r,fill)
    line(d,[(x-r*.47,y),(x-r*.12,y+r*.34),(x+r*.5,y-r*.32)],INK,max(3,int(r*.2)))
def logo(d,x,y,size):
    for ch in 'HAMMony':
        f=arial(size,ch.isupper())
        d.text((x,y),ch,font=f,anchor="ls",fill=WHITE);x+=f.getlength(ch)-.07*size
    d.rectangle((x+.10*size,y-.18*size,x+.28*size,y),fill=GOLD)
@lru_cache(None)
def arial(size,bold):return ImageFont.truetype('C:/Windows/Fonts/arial'+('bd' if bold else '')+'.ttf',size)
def chip(d,x,y,w,label,selected=False):
    box(d,x,y,w,77,38,'#3b261e' if selected else '#282b30',GOLD if selected else LINE,3)
    txt(d,x+w/2,y+37,label,31,GOLD if selected else SOFT,760,'mm')
def radio(d,x,y,p):
    circ(d,x,y,22,INK,GOLD if p>.1 else '#626772',3)
    if p>0:circ(d,x,y,13*pop(p),GOLD)
def ripple(d,x,y,t):
    v=sat(t/.52)
    if 0<v<1:circ(d,x,y,25+48*go(v),None,tuple(round(a*(1-v)+b*v) for a,b in zip((255,154,93),(49,39,34))),3)
@lru_cache(None)
def mapbg():
    rng=random.Random(822)
    m=Image.new('RGB',(800,530),'#181c22');d=ImageDraw.Draw(m)
    for i in range(-1,15):
        for j in range(-1,12):
            x=i*68+j*7;y=j*56-i*6
            box(d,x,y,60,48,5,rng.choice(['#252a30','#272d34','#2b323a','#242a2e','#273431']))
    for i in (-70,120,350,540,705):
        line(d,[(i,0),(i+115,540)],'#41464d',9)
    for i in (0,160,343,488):
        line(d,[(-10,i+75),(392,i+11),(800,i-14)],'#454b52',11)
    river=[(x,round(144+39*sin(x/128)+13*cos(x/54))) for x in range(-10,820,5)]
    line(d,river,'#172a38',66);line(d,river,'#254960',49)
    for x,y in [(180,179),(500,106)]:line(d,[(x-9,y-47),(x+18,y+47)],'#525964',15)
    txt(d,259,155,'Lippe',23,'#afd6ea',620)
    txt(d,350,257,'H A M M',34,'#c7ccd1',770,'mm')
    return m
def pin(d,x,y):
    d.polygon([(x-26,y-28),(x+26,y-28),(x,y+5)],fill=GOLD)
    circ(d,x,y-46,32,GOLD);circ(d,x,y-46,13,WHITE)
def path(d,pts,f):
    distances=[math.dist(a,b) for a,b in zip(pts,pts[1:])];travel=sum(distances)*sat(f)
    line(d,pts,'#131517',20);line(d,pts,'#9b6953',9)
    for i,length in enumerate(distances):
        a,b=pts[i:i+2];p=sat(travel/length);end=tuple(round(u+(v-u)*p) for u,v in zip(a,b))
        line(d,[a,end],GOLD,12)
        if p<1:break
        travel-=length
    circ(d,*pts[0],14,WHITE);circ(d,*end,18,GOLD,WHITE,5)
def mapview(u,route=False):
    im=mapbg().copy();d=ImageDraw.Draw(im)
    if route:
        for i,(x,y) in enumerate([(180,344),(519,203),(595,349),(322,405)]):
            r=round((78+6*sin(3*u+i))*pop((u-i*.1)/.9))
            if r>0:
                layer=Image.new('RGBA',(2*r,2*r));ld=ImageDraw.Draw(layer)
                for k in range(r,0,-2):
                    a=1-k/r
                    circ(ld,r,r,k,(255,round(201-135*a),32,round(214*a**1.45)))
                im.paste(layer,(x-r,y-r),layer)
        path(d,[(119,398),(237,377),(269,314),(398,298),(476,222),(500,106),(628,86)],go((u-.35)/3.03))
        box(d,46,298,135,61,24,INK);txt(d,114,327,'Hub',32,WHITE,730,'mm')
        circ(d,628,86,17,WHITE);circ(d,628,86,10,GOLD)
    else:
        v=pop((u-.50)/.95)
        if v>0:
            circ(d,504,304,17,INK,WHITE,4)
            pin(d,504,302-210*(1-v)+11*sin(13*u)*(1-go((u-1)/.55)))
        if u>1.45:
            ripple(d,504,304,u-1.45)
            box(d,262,330,322,72,35,WHITE);txt(d,423,364,'Delivery address',31,INK,760,'mm')
    return im
def insertmap(im,u,route=False):
    m=mapview(u,route).resize((682,441),Image.Resampling.LANCZOS)
    mask=Image.new('L',m.size,0);box(ImageDraw.Draw(mask),0,0,681,440,35,255)
    im.paste(m,(43,117),mask)
def ticker(d,y,s,t,ok=False):
    box(d,45,y,678,124,27,'#1c302c' if ok else '#26282d')
    if ok:check(d,104,y+62,30)
    else:circ(d,104,y+62,24,None,GOLD,6);circ(d,104,y+62,9,GOLD)
    txt(d,164,y+41,s,29,SOFT,560);txt(d,164,y+85,t,35,GREEN if ok else WHITE,740)
def draw_parcel(d,x,y,size,rot,c):
    parcel(d,x,y,size,rot,c)
def box_art(d,u):
    rot=.6+.1*sin(1.3*u)
    y=342+7*sin(2*u)
    draw_parcel(d,384,y,277,rot,GOLD)
    for i,(x,z) in enumerate([(157,112),(611,112),(611,563),(157,563)]):
        a=1 if i in (0,3) else -1;b=1 if i in (0,1) else -1
        line(d,[(x+56*a,z),(x,z),(x,z+56*b)],GOLD,6)
    if u<2.1:
        yy=130+409*go(u/2.1)
        line(d,[(165,yy),(604,yy)],'#ffb899',3)
    for i,(label,v) in enumerate([('Length','30 cm'),('Width','20 cm'),('Height','10 cm'),('Weight','2 kg')]):
        x=45+i*172;box(d,x,617,161,155,27,'#26282d')
        txt(d,x+81,660,label,27,SOFT,600,'mm')
        txt(d,x+81,717,v if u>.34+i*.43 else '–',36,WHITE,780,'mm')
def rates(d,u):
    txt(d,48,152,'30 × 20 × 10 cm     /     2 kg',34,SOFT,580)
    for i,(name,price) in enumerate([('DPD','5.45'),('GLS','5.49'),('Hermes','5.79'),('DHL','6.19')]):
        k=pop((u-.07*i)/.52);y=222+141*i+48*(1-k);sel=i==0 and u>=2.44
        box(d,44,y,680,119,30,'#3b261e' if sel else '#25282d',GOLD if sel else LINE,3)
        radio(d,105,y+59,(u-2.44)*6 if i==0 else 0)
        txt(d,164,y+58,name,45,WHITE,750)
        txt(d,668,y+58,'€'+price,47,GOLD if sel else WHITE,760,'rm')
    ripple(d,105,281,u-2.44)
def delivery(im,d,u):
    insertmap(im,u)
    chip(d,44,602,311,'Home delivery',u>1.6);chip(d,370,602,355,'Hub collection',False)
    txt(d,51,746,'Preferred time',33,SOFT,570)
    txt(d,713,746,'16:00–18:00' if u>=2.12 else 'Any time',42,GOLD if u>=2.12 else WHITE,740,'rm')
def postage(d,u):
    box(d,46,144,676,443,32,'#f3f1e9')
    txt(d,88,212,'DPD',62,INK,800)
    txt(d,675,214,'2 kg',44,INK,710,'rm')
    line(d,[(90,278),(675,278)],'#a5a6a4',3)
    txt(d,90,338,'To: HAMMony sorting hub',40,INK,740)
    txt(d,90,394,'Sorting and local delivery',32,'#4e5053',580)
    rng=random.Random(43)
    x=91
    while x<672:
        w=rng.choice([2,4,7,9]);d.rectangle((x,445,x+w,535),fill=INK);x+=w+rng.choice([3,5,8])
    if .6<u<3:
        y=440+88*(.5+.5*sin(u*6));line(d,[(82,y),(685,y)],GOLD,5)
    ticker(d,644,'My parcels','Tracking number added' if u>=2.95 else 'Add tracking number',u>=2.95)

def sorting(d,u):
    for i,(carrier,tint,status) in enumerate([('DPD',GOLD,.68),('GLS',BLUE,1.57)]):
        y=128+i*223
        box(d,46,y,676,198,33,'#22252a')
        draw_parcel(d,169+85*(1-pop((u-i*.3)/1.04)),y+99,107,.49+.07*sin(u*1.6+i),tint)
        txt(d,285,y+66,carrier,46,WHITE,750)
        txt(d,285,y+135,'At the hub' if u<status else 'Sorted',36,SOFT if u<status else GREEN,630)
        if u>status:check(d,642,y+99,30*pop((u-status)/.24))
    ticker(d,638,'Shared destination','2 parcels for one stop' if u>=2.2 else 'Matching addresses',u>=2.2)
def route(im,d,u):
    insertmap(im,u,True)
    ticker(d,634,'Courier map','2 parcels  ·  1 stop',True)
def delivered(d,u):
    for i,c in enumerate([BLUE,GOLD]):
        x=261+i*246+(1-pop((u-i*.15)/1.04))*(235 if i else -235)
        draw_parcel(d,x,358+10*sin(1.7*u+i),192,.58+.09*sin(u+i),c)
    ticker(d,622,'My parcels','Both parcels delivered' if u>=1.48 else 'Out for delivery',u>=1.48)
def panel(t):
    i=min(7,int(t//4));u=t-4*i;im=Image.new('RGB',(768,868),CARD);d=ImageDraw.Draw(im)
    if i==0:box_art(d,u)
    elif i==1:rates(d,u)
    elif i==2:delivery(im,d,u)
    elif i==3:postage(d,u)
    elif i==4:sorting(d,u)
    elif i==5:route(im,d,u)
    elif i==6:delivered(d,u)
    return im
def tinychrome(d):
    txt(d,66,55,'9:41',29,WHITE,750)
    box(d,288,23,190,59,32,'#000000');circ(d,449,53,13,'#14151d');circ(d,449,53,8,'#020611');circ(d,445,49,3,'#363e5a')
    for k in range(4):box(d,578+9*k,62-6*(k+1),5,6*(k+1),2,WHITE)
    for k in range(3):d.arc((618-k*5,50-k*5,634+k*5,66+k*5),220,320,WHITE,3)
    circ(d,626,57,3,WHITE);box(d,657,39,47,24,7,None,'#aaa',2);box(d,661,43,39,16,5,WHITE);box(d,706,46,3,10,1,SOFT)
    box(d,244,1540,280,9,6,WHITE)
def raw_screen(t):
    im=Image.new('RGB',(768,1580),INK);d=ImageDraw.Draw(im);tinychrome(d)
    if t>=28:
        draw_parcel(d,384,611+9*sin(t*4),244,.62+.24*sin(t*3),GOLD)
        logo(d,121,987,116)
        txt(d,384,1081,'Delivery, together.',43,WHITE,640,'mm')
        return im
    i=int(t//4);u=t%4
    logo(d,49,191,55)
    for k in range(7):box(d,474+36*k,167,25,9,4,GOLD if k<=i else '#42464b')
    title=['Your parcel','Compare prices','Delivery details','Carrier label','Sorting hub','Courier route','Delivered' if u>1.5 else 'On the way'][i]
    desc=['Enter size and weight','Tracked delivery to the hub','Pin the recipient’s address','Buy postage with DPD','Sort by destination','Home delivery in Hamm','One visit, two parcels'][i]
    txt(d,45,311,title,72,WHITE,750);txt(d,47,408,desc,37,SOFT,580)
    section=panel(t);mask=Image.new('L',section.size);box(ImageDraw.Draw(mask),0,0,767,867,52,255)
    im.paste(section,(0,467),mask)
    cta=['Compare prices','Choose DPD' if u<2.44 else 'DPD selected','Save delivery details','Add tracking number' if u<2.95 else 'Parcel registered','View parcel group','Out for delivery','Delivery history'][i]
    box(d,43,1375,682,109,54,GOLD)
    txt(d,384,1429,cta,39,INK,790,'mm')
    return im
@lru_cache(10)
def still(t):return raw_screen(t)
def screen_at(t):
    t%=30;im=raw_screen(t)
    for end in (4,8,12,16,20,24,28,30):
        if end-.29<t<end:
            k=go((t-end+.29)/.29)
            dest=still(end%30);shift=round(k*768)
            im.paste(im.crop((shift,100,768,1510)),(0,100))
            im.paste(dest.crop((0,100,shift,1510)),(768-shift,100));break
    return im
if __name__=='__main__':
    proof=Image.new('RGB',(1280,1318))
    for j,t in enumerate([2.6,6.8,11,15.4,19,23.1,26.6,28.5]):proof.paste(screen_at(t).resize((320,659)),(j%4*320,j//4*659))
    proof.save('.review/screens.jpg',quality=93)
