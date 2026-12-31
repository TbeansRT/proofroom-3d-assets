"""Face intersections use the drawing endpoints, including open components."""
from intersections import catalog,broad,write,raw,sha,relation,np,defaultdict

eps=1.e-11
def dot(a,b):return np.einsum('...i,...i->...',a,b)
def norm(a):return np.sqrt(dot(a,a))
def unit(a):return a/np.maximum(norm(a),1e-32)[...,None]
def mesh(x):
    row,_,p,g,_=x
    t=p[g];n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
    return t,unit(n),t.min(1),t.max(1),norm(n)>1e-22

def directed(a,b,n):
    """Minimum signed side overlap along the three inward edge normals."""
    m=np.full(len(n),np.inf)
    for i in range(3):
        u=unit(np.cross(n,a[:,(i+1)%3]-a[:,i]))
        m=np.minimum(m,dot(b-a[:,i,None],u[:,None]).max(1))
    return m

def interval(pts,dist,axis):
    values=dot(pts,axis[:,None])
    lo=np.full(len(axis),np.inf);hi=-lo
    for i in range(3):
        j=(i+1)%3
        mask=(dist[:,i]*dist[:,j]<=0)&(dist[:,i]!=dist[:,j])
        t=dist[mask,i]/(dist[mask,i]-dist[mask,j])
        x=values[mask,i]+t*(values[mask,j]-values[mask,i])
        lo[mask]=np.minimum(lo[mask],x);hi[mask]=np.maximum(hi[mask],x)
    return lo,hi

def tri_pairs(A,B):
    a,na,lo,hi,ok=A;b,nb,bl,bh,good=B
    for k in range(0,len(a),128):
        low,high=lo[k:k+128],hi[k:k+128]
        box=ok[k:k+128,None]&good[None,:]
        for j in range(3):
            box&=(low[:,j,None]<=bh[:,j]+eps)&(high[:,j,None]>=bl[:,j]-eps)
        i,j=np.where(box)
        if not len(i):continue
        i+=k
        aa,bb=a[i],b[j];x,y=na[i],nb[j]
        da=dot(aa-bb[:,0,None],y[:,None]);db=dot(bb-aa[:,0,None],x[:,None])
        depth=np.minimum.reduce([-da.min(1),da.max(1),-db.min(1),db.max(1)])
        test=np.where(depth>eps)[0]
        if len(test):
            axis=unit(np.cross(x[test],y[test]))
            s,e=interval(aa[test],da[test],axis)
            t,f=interval(bb[test],db[test],axis)
            length=np.minimum(e,f)-np.maximum(s,t)
            for n in np.where(length>eps)[0]:
                z=test[n]
                yield 'transverse',i[z],j[z],min(depth[z],length[n]),length[n]
        plane=np.where((np.max(abs(da),axis=1)<eps)&(np.max(abs(db),axis=1)<eps))[0]
        if len(plane):
            pa,pb=aa[plane],bb[plane]
            span=np.minimum(directed(pa,pb,x[plane]),directed(pb,pa,y[plane]))
            for n in np.where(span>eps)[0]:
                z=plane[n]
                yield ('parallel' if x[z]@y[z]>0 else 'opposed'),i[z],j[z],span[n],None

def inside(opened,solid):
    x,m,p,g,_=opened;y,b,vertices,_,_=solid
    if m is not None or b is None:return None
    points=np.vstack([p,p[g].mean(1)])
    points=points[np.all((points>=y['low'])&(points<=y['high']),axis=1)]
    if not len(points):return None
    inside=np.array(b.winding_number(np.ascontiguousarray(points)))!=0
    n=int(inside.sum())
    if not n:return None
    points=points[inside]
    # Shared concave vertices can contain all six axis probes even though
    # they are on the boundary. Check exact vertex identity and corners too.
    stable=np.array([np.linalg.norm(vertices-q,axis=1).min()>eps for q in points])
    for d in np.indices((3,3,3)).reshape(3,-1).T-1:
        if np.any(d):stable&=np.array(b.winding_number(points+2e-8*d/np.linalg.norm(d)))!=0
    return {'surface':x['id'],'solid':y['id'],'samples':len(p)+len(g),'inside':n,'stable':int(stable.sum())}

def boundaries(x):
    r,m,p,g,_=x
    edges=defaultdict(list)
    for a,b,c in g.tolist():
        for u,v in [(a,b),(b,c),(c,a)]:edges[tuple(sorted([u,v]))].append(u>v)
    return dict(id=r['id'],count=r['count'],open=sum(len(w)==1 for w in edges.values()),
        multiple=sum(len(w)>2 for w in edges.values()),reversed=sum(len(w)==2 and w[0]==w[1] for w in edges.values()))

def survey():
    items=catalog()
    meshes={i[0]['id']:mesh(i) for i in items}
    problems=[boundaries(x) for x in items if x[1] is None]
    cross=[];hidden=[]
    for a,b in broad(items):
        x,y=a[0],b[0]
        for el in [inside(a,b),inside(b,a)]:
            if el:hidden.append(el)
        modes={}
        for tag,i,j,d,l in tri_pairs(meshes[x['id']],meshes[y['id']]):
            row=modes.setdefault(tag,dict(count=0,span=0.))
            row['count']+=1
            if d>row['span']:
                row.update(span=d,faceA=a[4][i],faceB=b[4][j],length=l)
        if modes:cross.append(dict(a=x['id'],b=y['id'],relation=relation(x['part'],y['part']),**modes))
    write('surfaces.json',dict(sha=sha(raw),planeEpsilon=eps,offset=2e-8,topology=problems,cross=cross,inside=hidden))
    print('pair groups',len(cross),'samples',len(hidden))
    for z in sorted(cross,key=lambda x:-x.get('transverse',{}).get('span',0)):
        if 'transverse' in z and z['transverse']['span']>1e-8:
            print(z['a'],z['b'],z['relation'],z['transverse']['count'],f"{z['transverse']['span']:.5e}")
    print('inside',[(q['surface'],q['solid'],q['stable'],q['samples'])for q in hidden if q['stable']])
if __name__=='__main__':survey()
