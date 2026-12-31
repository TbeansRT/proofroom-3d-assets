"""Independent vertical swept-support proof for the original D1 drawing."""
from intersections import *

items={x[0]['id']:x for x in catalog()}
supports=['A1.0.1','A1.0.2','A4.3.0']
keys=supports+['D1.0.0','D1.1.0']
design=here.parent/'blueprints/C049.json'
directions=out.parent/'audit/directions-TUycEy/report.json'

def coordinates(key,mode):
    row,_,p,_,_=items[key]
    if mode=='raw':return p
    origin=np.mean(parts[row['part']]['bounds'],axis=0)
    add=origin if mode=='centred' else np.float32(origin).astype(float)
    return np.float32(p-origin).astype(float)+add

def crop(poly,d):
    q=[]
    for i,s in enumerate(d):
        if (s<0<d[i-1]) or (s>0>d[i-1]):
            q.append(poly[i-1]+(poly[i]-poly[i-1])*(d[i-1]/(d[i-1]-s)))
        if s>=0:q.append(poly[i])
    return np.array(q)

def area(poly):
    if len(poly)<3:return 0.
    x,z=(poly-poly[0]).T
    return abs(x@np.roll(z,-1)-z@np.roll(x,-1))/2

def overlap(a,b):
    poly=a
    for i,u in enumerate(b):
        edge=u-b[i-1]
        q=poly-u
        poly=crop(poly,edge[0]*q[:,1]-edge[1]*q[:,0])
        if len(poly)<3:return None
    return poly if area(poly)>0 else None

def planes(key,mode,sign):
    t=coordinates(key,mode)[items[key][3]]
    n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
    sel=n[:,1]*sign>0
    return t[sel],n[sel],np.array(items[key][4])[sel]

def support(key,mode):
    # Area, then piecewise-linear height extrema on each projected triangle
    # intersection. No samples or stepping are needed for this bound.
    a,na,ix=planes(key,mode,1)
    ax=a[:,:,[0,2]]
    low,high=ax.min(1),ax.max(1)
    rows=[]
    for other in keys[-2:]:
        b,nb,iy=planes(other,mode,-1)
        for j,t in enumerate(b[:,:,[0,2]]):
            sel=np.where(((low<t.max(0))&(high>t.min(0))).all(1))[0]
            for i in sel:
                poly=overlap(ax[i],t)
                if poly is None:continue
                top=a[i,0,1]-(poly-ax[i,0])@na[i,[0,2]]/na[i,1]
                bottom=b[j,0,1]-(poly-t[0])@nb[j,[0,2]]/nb[j,1]
                delta=top-bottom
                if delta.max()<=0:continue
                active=crop(poly,delta)
                if not area(active):continue
                rows.append(dict(fixedFace=ix[i],moving=other,movingFace=iy[j],
                    maxHeight=delta.max(),area=area(active),x0=active[:,0].min(),x1=active[:,0].max()))
    strongest=max(rows,key=lambda r:r['maxHeight'],default=None)
    return {'positive':len(rows),'strongest':strongest,'rows':rows}

def validate():
    current=json.loads(design.read_text('utf8'))
    byId={p['id']:p for p in current['parts']}
    adjusted=raw.with_name('C049-adjusted.json')
    after={p['id']:p for p in json.loads(adjusted.read_text('utf8'))['parts']}
    for key in keys:
        k,m,_=key.split('.')
        src=parts[k]['meshes'][int(m)]
        dst=after[k]['meshes'][int(m)]
        t=byId[k]['shape']['meshes'][int(m)]
        assert src['vertices']==dst['vertices'] and src['indices']==dst['indices']==t['indices']
        p=np.array(src['vertices']).reshape(-1,3)
        origin=np.mean(parts[k]['bounds'],0)
        assert np.array_equal(np.float32(p-origin).ravel(),t['vertices'])
        assert np.array_equal(origin,byId[k]['p'])
    report=json.loads(directions.read_text('utf8'))
    res={'raw':sha(raw),'adjusted':sha(adjusted),'design':sha(design),'relatedMeshesUnchanged':True,
        'oldDesign':report['design'],'oldCheck':next(x for x in report['items']['D1']['r'] if x['n']==[0,1,0]),
        'modes':{}}
    common=set.intersection(*(set(coordinates(key,'raw')[:,0]) for key in keys[:-1]))
    assert len(common)==1
    x=common.pop()
    for mode in ['raw','centred','floatOrigin']:
        sol={k:M(Mesh64(coordinates(k,mode),items[k][3])) for k in keys}
        seam={k:coordinates(k,mode)[coordinates(k,'raw')[:,0]==x,0][0] for k in keys[:-1]}
        rec=res['modes'][mode]={'seam':seam,'pairs':{}}
        for key in supports:
            sample=[0,1e-9,2e-9,2e-8,1e-6,1e-5,.0001,.0006,.0007,.001,.002,.003,.004,.00462,.0047,.0066,.02]
            volumes=[sum((sol[key]^sol[t].translate((0,h,0))).volume() for t in keys[-2:]) for h in sample]
            s=support(key,mode)
            rec['pairs'][key]={**s,'volumes':list(zip(sample,volumes))}
            print(mode,key,'n',s['positive'],'peak',s['strongest'],'volume max',max(volumes))
    write('D1-sweep.json',res)
if __name__=='__main__':validate()
