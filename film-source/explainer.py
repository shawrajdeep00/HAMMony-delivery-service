"""Run from the HAMMony workspace: python film-source/explainer.py <ffmpeg>"""
from screens import *
import subprocess,sys,cv2 as cv
from pathlib import Path
from math import sin,pi,cos
cv.setNumThreads(1)
W,H,FPS=1920,1080,24
out=Path('.review')
out.mkdir(exist_ok=True)
# Each cut spans two bars. The same orange tape identifies the sender's parcel.
chapters=[
 ('Measure','your parcel.','Enter its size and weight, or use','a photo to estimate the size.'),
 ('Compare','four carriers.','Choose a tracked service to the hub.','Here, DPD has the lowest price.'),
 ('Pin the','destination.','Choose home delivery and a time,','or collect at the hub in Hamm.'),
 ('Send it','to the hub.','Buy a label from the carrier. Add the','tracking number in My parcels.'),
 ('Two carriers.','One address.','At the hub, the team matches your','parcel with another for the same door.'),
 ('One courier.','One stop.','The courier follows the map and','brings both parcels by cargo bike.'),
 ('One ring.','Two parcels.','Confirm the handoff with your code.','My parcels shows both as delivered.')]
def grade():
    Y,X=np.ogrid[:H,:W]
    radial=np.exp(-((X-1410)/516)**2-((Y-572)/537)**2)
    soft=np.exp(-((X-404)/821)**2-((Y-186)/570)**2)
    grain=np.random.default_rng(411).normal(0,.88,(H,W))
    return np.uint8(np.dstack([6+radial*r+soft*s+grain for r,s in [(66,10),(33,11),(19,14)]]))
base=grade()
def mask_at(x):
    y,u=np.ogrid[:H,:W]
    a=np.clip((u-x)/380,0,1)
    return np.uint8(255*np.repeat((a*a*(3-2*a))*(.99-.20*(y/H)**3),1,0))
grad=mask_at(735)
photos={k:cv.cvtColor(np.array(Image.open(MEDIA/(k+'.webp')).convert('RGB')),cv.COLOR_RGB2BGR) for k in ['carrier','courier','recipient','city']}
def photo_frame(k,u):
    src=photos[k];h,w=src.shape[:2];z=(1+.09*go(u/4))*(.99 if k!='courier' else 1.01)
    x=w*.5+(u/4-.5)*23;y=h*{'carrier':.46,'courier':.398,'recipient':.456,'city':.53}[k]
    scale=1230/w*z
    mat=np.float32([[scale,0,1346-x*scale],[0,scale,H*.5-y*scale]])
    return Image.fromarray(cv.cvtColor(cv.warpAffine(src,mat,(W,H),borderMode=cv.BORDER_REFLECT_101),cv.COLOR_BGR2RGB))
def letters(d,x,y,s,size=99,color=WHITE,weight=760):
    f=face(size,weight);step=size*.042
    pieces=[]
    for c in s:
        pieces.append((x,c));x+=f.getlength(c)-step
    for px,c in pieces:d.text((round(px),round(y)),c,font=f,fill=color,anchor='ls')
def icon(d,x,y,mode):
    if mode=='parcel':
        line(d,[(x-24,y-12),(x,y-25),(x+24,y-12),(x+24,y+15),(x,y+27),(x-24,y+15),(x-24,y-12),(x,y),(x+24,y-12)],GOLD,4)
        line(d,[(x,y),(x,y+27)],GOLD,4)
    if mode=='bike':
        for q in (-25,25):circ(d,x+q,y+12,14,None,GOLD,4)
        line(d,[(x-25,y+12),(x-12,y-11),(x+2,y+12),(x-25,y+12)],GOLD,4)
        line(d,[(x+2,y+12),(x+17,y-11),(x+25,y+12),(x+14,y-20),(x+26,y-20)],GOLD,4)
        line(d,[(x-18,y-11),(x+17,y-11)],GOLD,4)
def progress(d,t):
    for i in range(7):
        x=126+i*94
        box(d,x,938,79,6,3,'#36383e')
        k=sat((t-4*i)/4)
        if k>.04:box(d,x,938,79*k,6,3,GOLD)
def copy(d,i,u):
    logo(d,123,128,56)
    a,b,c,e=chapters[i];dy=round((1-pop(u/.61))*45)
    letters(d,120,437+dy,a,106)
    letters(d,120,556+dy,b,106,GOLD)
    txt(d,126,684+dy,c,42,'#e1e2e4',550)
    txt(d,126,749+dy,e,42,'#e1e2e4',550)
    progress(d,4*i+u)
def ui(im,i,u):
    art=panel(4*i+u)
    art=art.crop((0,48,768,835))
    m=Image.new('L',art.size,0);box(ImageDraw.Draw(m),0,0,767,786,54,255)
    w=round(785+23*go(u/4));h=round(w*787/768);x=round(1405-w/2+74*(1-pop(u/.7)));y=round((H-h)*.5+7*sin(u*1.1))
    d=ImageDraw.Draw(im);box(d,x-2,y-2,w+3,h+3,57,'#464346')
    im.paste(art.resize((w,h),Image.Resampling.BICUBIC),(x,y),m.resize((w,h)))
def overlay(im,i,u):
    d=ImageDraw.Draw(im)
    if i==4:
        k1=pop((u-.12)/.74);k2=pop((u-.82)/.72)
        for j,(k,s,color) in enumerate([(k1,'DPD',GOLD),(k2,'GLS',BLUE)]):
            x=1070+j*343;y=round(761+380*(1-k))
            box(d,x,y,320,135,32,'#16191d',LINE,2)
            draw_parcel(d,x+80,y+67,80,.48,color)
            txt(d,x+147,y+67,s,42,WHITE,750)
        if u>2:
            y=round(872+230*(1-pop((u-2)/.52)))
            box(d,1137,y,529,97,48,WHITE);check(d,1197,y+49,25,GOLD)
            txt(d,1242,y+48,'Same destination',39,INK,760)
    if i==5:
        # The map slips down to reveal the bike, without an extra cut.
        k=go((u-2.37)/1.04)
        w=round(730-104*k);h=round(w*.59);x=round(1407-w/2);y=round(332+327*k+210*(1-pop(u/.56)))
        thumb=mapview(u*1.35,True).resize((w,h))
        m=Image.new('L',thumb.size,0);box(ImageDraw.Draw(m),0,0,w-1,h-1,39,255)
        box(d,x-3,y-3,w+5,h+5,41,'#494949')
        im.paste(thumb,(x,y),m)
        box(d,x+24,y+h-89,354,68,33,INK);icon(d,x+75,y+h-55,'bike');txt(d,x+132,y+h-56,'2 parcels',34,WHITE,710)
    if i==6:
        x=1086;y=round(799+66*(1-pop(u/.46)))
        box(d,x,y,676,147,37,'#17191d',LINE)
        if u>1.5:check(d,x+79,y+74,39)
        else:icon(d,x+79,y+74,'parcel')
        txt(d,x+154,y+44,'My parcels',31,SOFT,600)
        txt(d,x+154,y+99,'2 parcels delivered' if u>=1.5 else 'Confirm handoff',44,GREEN if u>=1.5 else WHITE,770)
def endcard(u):
    im=Image.fromarray(base.copy());d=ImageDraw.Draw(im)
    s=round(183+4*go(u/2));width=sum(arial(s,c.isupper()).getlength(c)-.07*s for c in 'HAMMony')+.28*s
    logo(d,(W-width)/2,558+42*(1-pop(u/.54)),s)
    txt(d,960,679,'Delivery, together.',54,WHITE,620,'mm')
    return im
def frame(t):
    if t>=28:return endcard(t-28)
    i=int(t/4);u=t%4
    im=Image.fromarray(base.copy())
    if i<4:ui(im,i,u)
    else:
        pic=photo_frame(['carrier','courier','recipient'][i-4],u)
        im.paste(pic,mask=Image.fromarray(grad));overlay(im,i,u)
    copy(ImageDraw.Draw(im),i,u)
    return im
def scene(t):
    im=frame(t);remaining=(4-t%4)
    if t<28 and remaining<.208:
        im=Image.blend(im,frame(t+remaining),go(1-remaining/.208))
    if t>29.7:im=Image.blend(im,Image.new('RGB',(W,H),(6,7,9)),go((t-29.7)/.3))
    return im
if __name__=='__main__':
    proof=Image.new('RGB',(1440,1620))
    for j,t in enumerate([2.6,6.8,11,15.4,19,23.5,26.6,28.5]):proof.paste(scene(t).resize((720,405)),(j%2*720,j//2*405))
    proof.save(out/'storyboard.jpg',quality=95)
    scene(2.56).save(out/'story30.webp',quality=91)
    if len(sys.argv)>1:
        args=[sys.argv[1],'-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','pipe:0','-i','film-source/explainer.wav','-c:v','libx264','-preset','veryfast','-threads','6','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart','-af','volume=-2dB','-c:a','aac','-b:a','224k',str(out/'film30.mp4')]
        with subprocess.Popen(args,stdin=subprocess.PIPE) as p:
            for n in range(30*FPS):
                p.stdin.write(scene(n/FPS).tobytes())
                if n%96==0:print(n,flush=True)
            p.stdin.close()
            if p.wait():raise RuntimeError('Film encoding failed')
