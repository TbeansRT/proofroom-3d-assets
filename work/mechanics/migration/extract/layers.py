"""Static drawing audit. No game geometry is replaced by this test."""
from adjust import *
from collections import Counter
import surfaces as surf

def front_plane(parts,box,n=384):
    # Orthographic pixel centres along the old drawing's +X view. The
    # region is the projection of old layer 7 and depth is nearest first.
    lo=box['low'][1:];span=box['high'][1:]-lo
    depth=np.full((n,n),-np.inf)
    owner=np.full((n,n),'',dtype='U24')
    for part in parts.values():
        for j,m in enumerate(part['meshes']):
            if not m['visible']:continue
            pos=np.array(m['vertices']).reshape(-1,3)
            if pos[:,0].max()<depth.min():continue
            t=pos[np.array(m['indices']).reshape(-1,3)]
            xy=(t[:,:,1:]-lo)*n/span-.5
            edges=xy[:,1:]-xy[:,:1]
            det=edges[:,0,0]*edges[:,1,1]-edges[:,0,1]*edges[:,1,0]
            low=np.maximum(0,np.ceil(xy.min(1))).astype(int)
            high=np.minimum(n-1,np.floor(xy.max(1))).astype(int)
            visible=(det>0 if m['side']==0 else det<0 if m['side']==1 else det!=0)
            selected=visible&(low<=high).all(1)&(t[:,:,0].max(1)>=depth.min())
            for i in np.where(selected)[0]:
                (x0,y0),(x1,y1)=low[i],high[i]+1
                a,b=edges[i]
                x,y=np.ogrid[x0:x1,y0:y1]
                x=x-xy[i,0,0];y=y-xy[i,0,1]
                u=(x*b[1]-y*b[0])/det[i]
                v=(a[0]*y-a[1]*x)/det[i]
                z=t[i,0,0]+u*(t[i,1,0]-t[i,0,0])+v*(t[i,2,0]-t[i,0,0])
                window=depth[x0:x1,y0:y1]
                mask=(u>=0)&(v>=0)&(u+v<=1)&(z>window)
                window[mask]=z[mask]
                owner[x0:x1,y0:y1][mask]=part['id']+'.'+str(j)
    return dict(n=n,counts=Counter(owner.ravel().tolist()),center=owner[n//2,n//2])

def run():
    layers=[v for k,v in idx.items() if k.startswith('A3.')]
    pairs=[]
    for a,b in combinations(layers,2):
        x,y=a[0],b[0]
        if np.any(x['low']>y['high']) or np.any(x['high']<y['low']):continue
        hits=list(surf.tri_pairs(surf.mesh(a),surf.mesh(b)))
        volume=(a[1]^b[1]).volume() if a[1] and b[1] else None
        pairs.append(dict(a=x['id'],b=y['id'],volume=volume,
            faces=Counter(i[0] for i in hits)))
    a=source('A3.0.0',2);b=source('A3.7.0',1);d=source('A3.3.0',3)
    core=b.hull()-b
    rem=a-b
    split=rem.decompose()
    assert len(split)==2
    control=dict(residue=[dict(genus=x.genus(),faces=x.num_tri(),volume=x.volume()) for x in split],
        lost=((a+b)-(rem+b)).volume(),gained=((rem+b)-(a+b)).volume(),
        after=(rem^b).volume(),inEnclosedSpace=(a^core).volume(),
        otherIntersection=(d^b).volume(),otherEnclosedFraction=(d^core).volume()/d.volume())
    assert control['otherIntersection']==0 and abs(control['otherEnclosedFraction']-1)<1e-10
    report={'sha':sha(raw),'layers':[dict(id=x[0]['id'],visible=x[0]['visible'],
        closed=x[0]['closed'],open=surf.boundaries(x)['open'],count=x[0]['count']) for x in layers],
        'pairs':pairs,'closedDifference':control,'orthographic':front_plane(parts,idx['A3.7.0'][0])}
    write('A3-layers.json',report)
    print(report['closedDifference'],report['orthographic'])
if __name__=='__main__':run()
