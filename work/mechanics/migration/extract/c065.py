"""Offline C065 drawing-only comparison. Work on an independent JSON copy."""
import intersections as src
from intersections import np, M, Mesh64, json, out, sha, split

raw=src.here.parent/'raw/C065.json'
data=json.loads(raw.read_text(encoding='utf8'))
# Bind the previous drawing helpers to this process's in-memory copy.
parts=src.parts
parts.clear()
parts.update({p['id']:p for p in data['parts']})
import adjust as a
import surfaces as surf
from manifold3d import triangulate

def common_profile():
    # range/sections.mjs uses coreRadius for both of these facing layers.
    # Only the concealed band that reaches B3 needs identical tessellation.
    key='E1.3.0'
    old=a.idx[key]
    u=a.idx['E1.0.0'][2]
    _,obj,v,g,ids=old
    ru=np.linalg.norm(u[:,1:],axis=1)
    rv=np.linalg.norm(v[:,1:],axis=1)
    radius=ru.max()
    eps=np.spacing(np.float32(radius))
    assert abs(radius-rv.min())<2*eps
    xs=np.unique(v[v[:,1]<-radius/2,0])
    assert len(xs)==4 and u[:,0].min()<xs[0]<xs[-1]<u[:,0].max()
    def arc(p,mask):
        q=p[mask&(p[:,1]<-radius/2),1:]
        return q[np.argsort(q[:,1])]
    core=arc(u,(ru>=radius-2*eps)&(u[:,0]<xs[0]))
    wall=arc(v,(rv<=radius+2*eps)&(v[:,0]==xs[0]))
    outer=arc(v,(rv>radius+2*eps)&(v[:,0]==xs[0]))
    direction=lambda path:path/np.linalg.norm(path,axis=1,keepdims=True)
    matching=np.linalg.norm(direction(wall)[:,None]-direction(outer),axis=2)
    assert matching.min(1).max()<np.finfo(np.float32).eps
    outer=outer[matching.argmin(1)]
    # Intersect the two old chord sequences. End the common patch at
    # their first crossings beyond the original lip, on both sides.
    y=lambda path,z:np.interp(z,path[:,1],path[:,0])
    z=np.unique(np.r_[core[:,1],wall[:,1]])
    z=z[(z>max(core[0,1],wall[0,1]))&(z<min(core[-1,1],wall[-1,1]))]
    gap=y(core,z)-y(wall,z)
    i=np.flatnonzero(gap[:-1]*gap[1:]<0)
    meet=z[i]-np.diff(z)[i]*gap[i]/np.diff(gap)[i]
    margin=meet[y(core,meet)>a.idx['B3.0.0'][2][:,1].max()]
    l,h=max(margin[margin<0]),min(margin[margin>0])
    start,stop=np.searchsorted(wall[:,1],[l,h])
    ring=wall[start-1:stop+1]
    ext=outer[start-1:stop+1]
    knots=np.r_[l,core[(core[:,1]>l)&(core[:,1]<h),1],h]
    profile=np.vstack([ring[0],np.column_stack([y(core,knots),knots]),ring[-1]])
    # Keep every original exterior vertex and face. Replace only the
    # common internal chords and the radial end triangles adjoining them.
    def member(path):
        return np.any((v[:,None,1:]==path).all(2),axis=1)[g]
    inner=member(ring)
    mask=inner.all(1)|((inner|member(ext)).all(1)&inner.any(1)&(np.ptp(v[g,0],axis=1)==0))
    assert mask.sum()==(len(ring)-1)*(2*(len(xs)-1)+4)
    m=a.mesh(key)
    faces=np.array(m['indices']).reshape(-1,3)[np.asarray(ids)[~mask]]
    t=[np.array(m['vertices']).reshape(-1,3)[faces]]
    n=[np.array(m['normals']).reshape(-1,3)[faces]]
    uv=[np.array(m['uv']).reshape(-1,2)[faces]]
    def band(tri,normals):
        cross=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        reverse=np.sum(cross*normals[:,0],axis=1)<0
        tri[reverse]=tri[reverse,::-1]
        normals[reverse]=normals[reverse,::-1]
        t.append(tri)
        n.append(normals)
        transform=np.array(m['originalLocalFromMetres']).reshape(4,4)
        uv.append(np.stack([tri[:,:,0]*transform[0,0]+transform[3,0],
            np.arctan2(tri[:,:,1],tri[:,:,2])],axis=-1))
    for left,right in zip(xs,xs[1:]):
        rows=np.array([[[x,*p] for p in profile] for x in [left,right]])
        quads=np.stack([rows[0,:-1],rows[0,1:],rows[1,1:],rows[1,:-1]],axis=1)
        tri=quads[:,[0,1,2,2,3,0]].reshape(-1,3,3)
        normals=-tri.copy()
        normals[:,:,0]=0
        band(tri,normals/np.linalg.norm(normals,axis=2,keepdims=True))
    poly=np.vstack([profile,ext[::-1]])
    ix=triangulate([poly])
    for x,side in [(xs[0],-1),(xs[-1],1)]:
        tri=np.column_stack([np.full(len(poly),x),poly])[ix]
        normals=np.zeros_like(tri)
        normals[:,:,0]=side
        band(tri,normals)
    a.replace_triangles(key,np.vstack(t),np.vstack(n),np.vstack(uv))
    catalog=src.catalog({'E1':parts['E1']})
    current=next(x for x in catalog if x[0]['id']==key)
    assert current[1] and current[1].genus()==obj.genus()
    a.idx[key]=current
    return dict(source='range/sections.mjs coreRadius',facesBefore=len(g),facesAfter=len(current[3]),
        retained=np.asarray(ids)[~mask],core=core,old=ring,new=profile,bounds=[l,h],
        commonRadiusDifference=radius-rv.min(),innerVolumeChange=current[1].volume()-obj.volume())

def layer(key,oid):
    row,m,p,g,ids=a.idx[key]
    if m is not None:return a.source(key,oid)
    if key=='A1.4.0':
        # Project only to give the isolated surface triangles a finite
        # integration domain. All facets except the source are excluded.
        end=p.copy()
        end[:,0]=p[:,0].min()-np.ptp(p[:,0])
        sides=[]
        n=len(p)
        for i,j in a.boundary(g):
            sides.extend([[j,i,i+n],[j,i+n,j+n]])
        tri=np.vstack([g,g[:,::-1]+n,sides]).astype(np.uint64)
        labels=np.r_[ids,np.full(len(tri)-len(ids),100000)].astype(np.uint64)
        shell=M(Mesh64(np.vstack([p,end]),tri,face_id=labels,
            run_index=np.array([0,len(tri)*3],np.uint64),run_original_id=np.array([oid],np.uint32)))
        assert not shell.status().value
        return shell
    # Integrate over a finite domain. The artificial boundary triangles
    # are labelled, never emitted, and may never provide a new surface.
    assert key in ['A1.0.3','B3.0.0']
    edges=dict(a.boundary(g).tolist())
    verts=p.tolist()
    tris=g.tolist()
    labels=list(ids)
    while edges:
        i=next(iter(edges))
        loop=[]
        h=len(verts)
        while i in edges:
            loop.append(i)
            j=edges.pop(i)
            tris.append([j,i,h])
            labels.append(100000)
            i=j
        assert i==loop[0]
        if key=='A1.0.3':
            assert p[loop,1].max()<parts['B2']['bounds'][0][1]
        verts.append(p[loop].mean(0))
    solid=M(Mesh64(np.array(verts),np.array(tris,np.uint64),face_id=np.array(labels,np.uint64),
        run_index=np.array([0,3*len(tris)],np.uint64),run_original_id=np.array([oid],np.uint32)))
    assert not solid.status().value
    return solid

def topology(t):
    p=t.reshape(-1,3)
    g=np.arange(len(p)).reshape(-1,3)
    items=[]
    for v,f,_,w in split(p,g):
        tri=v[f]
        area=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)/2
        e=a.boundary(f)
        items.append(dict(vertices=len(v),faces=len(f),area=area.sum(),weld=w,minimum=area.min(),
            edges=len(e),euler=len(v)-(3*len(f)+len(e))//2+len(f)))
    return items

def stable(key,t,n,uv):
    # The offline adapter sends Float32 coordinates relative to the drawing
    # origin. Merge only aliases in that exact representation. Move no other
    # points. Thin triangular subdivisions can reverse after conversion;
    # retriangulate the adjacent pair across its other diagonal.
    offset=np.mean(parts[key.split('.')[0]]['bounds'],axis=0)
    p=t.reshape(-1,3)
    _,idx,rev=np.unique((p-offset).astype('f'),axis=0,return_index=True,return_inverse=True)
    vertices=p[idx]
    if key=='B1.0.0':
        # Preserve the opposing drawing's exact XY edge when a new
        # intersection point and that edge map to the same Float32 point.
        xy=a.idx['B7.2.0'][2][:,:2]
        for k in np.unique(rev[np.any(vertices[rev]!=p,axis=1)]):
            aliases=p[rev==k]
            err=np.linalg.norm(aliases[:,None,:2]-xy,axis=2).min(1)
            assert err.min()<1e-15
            vertices[k]=aliases[err.argmin()]
    delta=np.linalg.norm(vertices[rev]-p,axis=1)
    faces=rev.reshape(-1,3)
    keep=~np.any(faces==np.roll(faces,1,1),axis=1)
    faces,n,uv=faces[keep],n[keep],uv[keep]
    log=dict(collapsed=np.flatnonzero(~keep),aliasError=delta.max(),flips=[])
    cross=lambda q:np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0])
    def bad(f):
        exact=cross(vertices[f])
        dots=[]
        for shift in [offset,np.zeros(3)]:
            q=(vertices[f]-shift).astype('f').astype('d')
            dots.append(np.sum(cross(q)*exact,axis=1))
        return np.minimum(*dots)<=0
    while True:
        failures=np.flatnonzero(bad(faces))
        if not len(failures):break
        i=failures[0]
        f=faces[i]
        lengths=np.linalg.norm(vertices[f]-vertices[np.roll(f,-1)],axis=1)
        j=lengths.argmax()
        left,right,tip=np.roll(f,-j)
        neighbors=np.argwhere((faces==right)&(np.roll(faces,-1,axis=1)==left))
        assert len(neighbors)==1
        k,l=neighbors[0]
        other=faces[k,(l+2)%3]
        news=np.array([[left,other,tip],[tip,other,right]])
        assert not bad(news).any(),(key,i,k)
        d=vertices[right]-vertices[left]
        ratio=(vertices[tip]-vertices[left])@d/(d@d)
        err=np.linalg.norm(vertices[tip]-vertices[left]-ratio*d)
        bound=np.linalg.norm(np.spacing((vertices[tip]-offset).astype('f')))
        assert 0<=ratio<=1 and err<bound,(key,i,k,ratio,err,bound)
        for attr in [n,uv]:
            b0,a0,d0=np.roll(attr[k],-l,axis=0).copy()
            c0=a0+(b0-a0)*ratio
            if attr is n:c0/=np.linalg.norm(c0)
            attr[i]=[a0,d0,c0]
            attr[k]=[c0,d0,b0]
        faces[[i,k]]=news
        log['flips'].append(dict(faces=[i,k],lineDistance=err,spacing=float(bound)))
    return (vertices[faces],n,uv),log

def subtract(key,tools):
    skin=key in ['B3.0.0','A1.4.0']
    owner=layer(key,1)
    clip=[layer(k,i+2) for i,k in enumerate(tools)]
    result=owner
    for m in clip:result=result-m
    assert not result.status().value
    r=result.to_mesh64()
    stats={'owner':key,'tools':tools,'before':[(owner^m).volume() for m in clip],
        'after':[(result^m).volume() for m in clip],'source':[]}
    grouped=[]
    for i,oid in enumerate(r.run_original_id):
        source=([key]+tools)[oid-1]
        if skin and source!=key:continue
        sl=slice(*(r.run_index[i:i+2]//3))
        tris=r.vert_properties[r.tri_verts[sl]]
        faces=r.face_id[sl]
        if skin:
            keep=faces<100000
            tris,faces=tris[keep],faces[keep]
        assert len(faces) and max(faces)<100000
        n,uv,err,remap=a.interpolate(source,faces,tris,source!=key)
        assert np.isfinite(n).all() and np.isfinite(uv).all()
        grouped.append((tris,n,uv))
        stats['source'].append(dict(id=source,faces=faces,inverted=source!=key,error=err,remap=remap))
    t,n,uv=[np.vstack(x) for x in zip(*grouped)]
    (t,n,uv),stats['representation']=stable(key,t,n,uv)
    stats['topology']=topology(t)
    stats['oldTopology']=topology(a.idx[key][2][a.idx[key][3]])
    if not skin:
        union=owner
        after=result
        for c in clip:
            union=union+c
            after=after+c
        stats['lost']=(union-after).volume()
        stats['extra']=(after-union).volume()
    return stats,(t,n,uv)

groups={
    'B1.0.0':['B7.0.0','B7.1.0','B7.2.0'],
    'B1.1.0':['B7.1.0'],
    'B2.0.0':['A1.0.3'],
    'B2.1.0':['A1.0.3'],
    'B2.2.0':['A1.0.3','A1.0.10','A1.1.2'],
    'B2.3.0':['A1.0.3','A1.0.10'],
    'B2.5.0':['A1.0.3','A1.1.2'],
    'B2.7.0':['A1.0.3','A1.1.2'],
    'B2.8.0':['A1.0.3','A1.1.2'],
    'B3.0.0':['E1.0.0','E1.3.0'],
    'A1.4.0':['B2.2.0','B2.3.0','B2.5.0'],
    'A1.8.0':['B2.0.0'],
    'A1.10.0':['B2.1.0']}

if __name__=='__main__':
    profile=common_profile()
    items=[]
    for key,tools in groups.items():
        stats,buffer=subtract(key,tools)
        print(key,[(x['faces'],x['edges'],x['euler'],float(x['area'])) for x in stats['topology']],flush=True)
        items.append(stats)
        a.replace_triangles(key,*buffer)
        if key.startswith('B2.'):
            part=src.catalog({'B2':parts['B2']})
            a.idx[key]=next(x for x in part if x[0]['id']==key)
    output=out/'C065-common.json'
    output.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')),encoding='utf8')
    src.write('C065-common-proof.json',{'raw':sha(raw),'copy':sha(output),'items':items,'profile':profile})
