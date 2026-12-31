"""Repartition only original planar end regions. Preserve the source side facets."""
from layer_join import *
from manifold3d import triangulate

def source_faces(key):
    _,_,p,g,f=idx[key]
    t=p[g]
    n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
    n/=np.linalg.norm(n,axis=1,keepdims=True)
    if key==keys[2]:n=-n
    return t,n,np.array(f)

def clip_x(t,x):
    points=[]
    for i,p in enumerate(t):
        q=t[i-1]
        if min(p[0],q[0])<x<max(p[0],q[0]):
            a,b=(p,q) if p[0]<q[0] else (q,p)
            u=a+(b-a)*((x-a[0])/(b[0]-a[0]))
            u[0]=x
            points.append(u)
        if p[0]>=x:points.append(p)
    return [[points[0],points[i-1],points[i]] for i in range(2,len(points))]

def edge(t,end):
    x=t[:,:,0]
    a=x.min() if end=='left' else x.max()
    v=np.unique(t[x==a],axis=0)
    return v[np.argsort(np.arctan2(v[:,2],v[:,1]))]

def strip(key,x):
    t,n,fi=source_faces(key)
    chosen=(abs(n[:,0])<1)&((n[:,1:]*t[:,0,1:]).sum(1)>0)
    tris=[];faces=[]
    for q,f in zip(t[chosen],fi[chosen]):
        for tri in clip_x(q,x):
            tris.append(tri[::-1] if key==keys[2] else tri)
            faces.append(f)
    return np.array(tris),np.array(faces)

def cap(key,a,b,sign):
    # Restrict the retessellation to the old coplanar area. Every corner
    # is interpolated in one of the finite source triangles.
    x=a[0,0]
    assert np.all(a[:,0]==x) and np.all(b[:,0]==x)
    loops=[a,b[::-1]]
    q=np.vstack(loops)
    g=triangulate([np.ascontiguousarray(l[:,1:]) for l in loops],allow_convex=False)
    if sign<0:g=g[:,::-1]
    t,n,fi=source_faces(key)
    match=np.all(t[:,:,0]==x,axis=1)&(n[:,0]==sign)
    original=t[match]
    fi=fi[match]
    d=original[:,1:]-original[:,:1]
    uv=(q[None]-original[:,:1])@np.linalg.pinv(d)
    w=np.concatenate([1-uv.sum(2,keepdims=True),uv],axis=2)
    i=w.min(2).argmax(0)
    assert np.min(w[i,np.arange(len(q))])>-1e-8
    perVertex=fi[i]
    src=mesh(key)
    parent=np.array(src['indices']).reshape(-1,3)[perVertex]
    def values(label,width):
        vals=np.array(src[label]).reshape(-1,width)[parent]
        return (w[i,np.arange(len(q)),None]@vals)[:,0]
    normal=values('normals',3)
    normal/=np.linalg.norm(normal,axis=1,keepdims=True)
    if key==keys[2]:normal=-normal
    return q[g],normal[g],values('uv',2)[g],dict(originalVertexFaces=perVertex[g])

def body():
    t,n,ids=source_faces(keys[3])
    side=abs(n[:,0])<1
    inner=side&((n[:,1:]*t[:,0,1:]).sum(1)<0)
    body=t[~inner&(n[:,0]!=1)].copy()
    inside=t[inner].copy()
    begin=idx[keys[0]][0]['low'][0]
    lip=idx[keys[2]][0]['high'][0]
    old=t[:,:,0].max()
    body[body[:,:,0]==old,0]=begin
    inside[inside[:,:,0]==old,0]=lip
    nf=ids[~inner&(n[:,0]!=1)]
    return body,nf,inside,ids[inner],t[inner]

def generate():
    src=json.loads(base.read_text('utf8'))
    changed=next(p for p in src['parts'] if p['id']=='A3')
    saved=defaultdict(list)
    sources=[]
    def append(slot,key,tri,f,fromPoints=None):
        n,u,e,extra=interpolate(key,f,tri if fromPoints is None else fromPoints,key==keys[2])
        sources.append(dict(slot=slot,key=key,faces=f,additional=extra,error=e))
        saved[slot].append((tri,n,u))
    def planar(slot,a,b,sign):
        tri,n,u,refs=cap(keys[slot],a,b,sign)
        saved[slot].append((tri,n,u))
        sources.append(dict(slot=slot,key=keys[slot],**refs))
    outer,ofs,inner,ifs,actual=body()
    append(7,keys[3],outer,ofs)
    append(3,keys[3],inner,ifs,actual)
    skins=[]
    for i,k in enumerate(keys[:3]):
        low=idx[keys[i-1]][0]['high'][0] if i else idx[k][0]['low'][0]
        t,f=strip(k,low)
        append(i,k,t,f)
        skins.append(t)
    planar(0,edge(skins[0],'left'),edge(outer,'right'),-1)
    planar(0,edge(skins[0],'right'),edge(skins[1],'left'),1)
    planar(1,edge(skins[1],'right'),edge(skins[2],'left'),1)
    planar(2,edge(skins[2],'right'),edge(inner,'right'),1)
    for slot,blocks in saved.items():
        t,n,u=(np.vstack(a) for a in zip(*blocks))
        changed['meshes'][slot].update(vertices=t.ravel().tolist(),indices=list(range(t.size//3)),
            normals=n.ravel().tolist(),uv=u.ravel().tolist())
    return src,changed,sources

def solid(t):
    p,g=np.unique(t.reshape(-1,3),axis=0,return_inverse=True)
    g=g.reshape(-1,3).astype(np.uint64)
    assert not len(boundary(g))
    m=M(Mesh64(p,g))
    assert not m.status().value and m.genus()==1 and len(m.decompose())==1
    return m

def directions(t):
    n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
    a=np.linalg.norm(n,axis=1)
    assert a.min()>0
    return n/a[:,None],a/2

def run():
    src,changed,sources=generate()
    rec=dict(source=sha(raw),base=sha(base),sources=sources,
        prior=sha(raw.with_name('C049-layer.json')),precision={})
    o=np.mean(changed['bounds'],axis=0)
    clips=[]
    for slot in [0,1,2,3,7]:
        m=changed['meshes'][slot]
        t=np.array(m['vertices']).reshape(-1,3,3)
        n,a=directions(t)
        normal=np.array(m['normals']).reshape(-1,3,3)
        assert np.isfinite(normal).all()
        clips.append(t)
    t=np.vstack(clips)
    old=combine()[0]
    reference=M(Mesh64(old.vert_properties,old.tri_verts))
    n,area=directions(t)
    for key,q in [('raw',t),('local32',np.float32(t-o).astype(float)+o),('world32',np.float32(t).astype(float))]:
        m=solid(q)
        v,a=directions(q)
        rec['precision'][key]=dict(volume=m.volume(),genus=m.genus(),islands=len(m.decompose()),
            triangles=len(t),minArea=a.min(),maxNormalChange=np.linalg.norm(v-n,axis=1).max())
        if key=='raw':
            rec.update(symmetricVolume=(m-reference).volume()+(reference-m).volume())
    rec['afterFront']=front_plane({p['id']:p for p in src['parts']},idx[keys[3]][0])
    dest=raw.with_name('C049-layer2.json')
    dest.write_text(json.dumps(src,ensure_ascii=False,allow_nan=False,separators=(',',':')),encoding='utf8')
    rec['candidate']=sha(dest)
    write('A3-layer-stable.json',rec)
    print(rec['candidate'],rec['precision'],rec['symmetricVolume'],rec['afterFront'])
if __name__=='__main__':run()
