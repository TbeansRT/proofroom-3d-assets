"""Offline, source-triangle-preserving adjustments to the private drawing copy."""
from intersections import *

idx={i[0]['id']:i for i in catalog()}
def mesh(key):
    part,index,*_=key.split('.')
    return parts[part]['meshes'][int(index)]

def source(key,ordinal):
    row,m,p,g,faces=idx[key]
    assert m is not None and row['closed']
    return M(Mesh64(p,g,face_id=np.asarray(faces,dtype=np.uint64),
        run_index=np.asarray([0,g.size],dtype=np.uint64),
        run_original_id=np.asarray([ordinal],dtype=np.uint32)))

def boundary(g):
    e=np.vstack([g[:,[i,(i+1)%3]] for i in range(3)])
    _,k,c=np.unique(np.sort(e,1),axis=0,return_index=True,return_counts=True)
    assert c.max()<=2
    return e[k[c==1]]

def split_seams(p,g,faces):
    # Resolve boundary T junctions in the integration domain only.
    # Every vertex is an existing source point.
    tris=g.tolist()
    ids=list(faces)
    tips=np.unique(boundary(g))
    shifts=[]
    i=0
    while i<len(tris):
        a,b,c=tris[i]
        for _ in range(3):
            d=p[b]-p[a];y=p[tips]-p[a]
            t=y@d/(d@d)
            dist=np.linalg.norm(y-t[:,None]*d,axis=1)
            cut=np.where((t>1e-10)&(t<1-1e-10)&(dist<1e-9))[0]
            if len(cut):
                k=cut[0];v=int(tips[k])
                shifts.append(dist[k])
                tris[i]=[a,v,c];tris.append([v,b,c]);ids.append(ids[i])
                break
            a,b,c=b,c,a
        else:i+=1
    return np.asarray(tris,dtype=np.uint64),ids,shifts

def domain(key,oid,plane):
    # Winding integration is local. The remote boundary term must be
    # separated by a plane from the entire other mesh. It can never be
    # emitted or provide a seat. Check this again by source face ID.
    _,_,p,g,faces=idx[key]
    g,ids,shifts=split_seams(p,g,faces)
    e=boundary(g)
    assert len(e)==len(np.unique(e[:,0])) and p[e,2].max()<plane
    edges=dict(e.tolist())
    pos=list(p);tri=list(g.tolist())
    while edges:
        i=a=next(iter(edges));h=len(pos);loop=[]
        while i in edges:
            loop.append(i)
            j=edges.pop(i)
            tri.append([j,i,h])
            ids.append(100000)
            i=j
        assert i==a
        pos.append(p[loop].mean(0))
    m=M(Mesh64(np.array(pos),np.array(tri,dtype=np.uint64),
        face_id=np.asarray(ids,dtype=np.uint64),run_index=np.array([0,len(tri)*3],np.uint64),
        run_original_id=np.array([oid],np.uint32)))
    assert not m.status().value and m.volume()>0
    return m,dict(boundaryEdges=len(e),boundaryHigh=p[e,2].max(),oppositeLow=plane,
        splitCount=len(shifts),maxSplitDistance=max(shifts,default=0))

def interpolate(key,faces,triangles,flip=False):
    src=mesh(key)
    f=np.array(src['indices']).reshape(-1,3)[faces]
    q=np.array(src['vertices']).reshape(-1,3)[f]
    d=q[:,1:]-q[:,:1]
    inv=np.linalg.pinv(d)
    ab=(triangles-q[:,:1])@inv
    w=np.concatenate((1-ab.sum(2,keepdims=True),ab),2)
    err=np.linalg.norm(w@q-triangles,axis=2).max()
    assert err<1e-11,(key,err)
    normals=w@np.array(src['normals']).reshape(-1,3)[f]
    uv=w@np.array(src['uv']).reshape(-1,2)[f] if src['uv'] else None
    # The Boolean triangulator may flip an edge across adjacent coplanar
    # faces. For attached attributes use the actual containing triangle.
    changes=[]
    if w.min() < -1e-9:
        all_f=np.array(src['indices']).reshape(-1,3)
        all_q=np.array(src['vertices']).reshape(-1,3)[all_f]
        pinv=np.linalg.pinv(all_q[:,1:]-all_q[:,:1])
        for i,j in zip(*np.where(w.min(2)<-1e-9)):
            x=triangles[i,j]
            uvw=((x-all_q[:,:1])@pinv)[:,0,:]
            weights=np.column_stack([1-uvw.sum(1),uvw])
            distance=np.linalg.norm((weights[:,None]@all_q)[:,0]-x,axis=1)
            ok=np.where((weights.min(1)>=-1e-9)&(distance<1e-11))[0]
            assert len(ok),(key,i,j)
            h=ok[0]
            normals[i,j]=weights[h]@np.array(src['normals']).reshape(-1,3)[all_f[h]]
            if uv is not None:uv[i,j]=weights[h]@np.array(src['uv']).reshape(-1,2)[all_f[h]]
            changes.append([int(i),int(j),int(h)])
    normals/=np.linalg.norm(normals,axis=2,keepdims=True)
    assert not src['vertexColors']
    return (-normals if flip else normals),uv,err,changes

def replace_triangles(key,tri,n,uv):
    m=mesh(key)
    m.update(vertices=tri.ravel().tolist(),indices=list(range(tri.size//3)),
        normals=n.ravel().tolist(),uv=uv.ravel().tolist() if m['uv'] else [])

def cut(fixed,target):
    notes={}
    def solid(key,other,oid):
        if idx[key][1] is not None:
            return source(key,oid)
        m,notes[key]=domain(key,oid,idx[other][0]['low'][2])
        return m
    a,b=solid(fixed,target,1),solid(target,fixed,2)
    c=b-a
    inter=(a^b).to_mesh64()
    assert not c.status().value and len(inter.face_id) and max(inter.face_id)<100000
    assert sum(i.genus() for i in c.decompose())==b.genus()
    u=a+b;v=a+c
    record={'fixed':fixed,'target':target,'before':(a^b).volume(),'after':(a^c).volume(),
        'lost':(u-v).volume(),'gained':(v-u).volume(),'islands':[i.genus() for i in c.decompose()],
        'beforeFaces':len(idx[target][4]),'domain':notes,'sources':[]}
    r=c.to_mesh64()
    rows=[]
    for i,oid in enumerate(r.run_original_id):
        key=(fixed,target)[oid-1]
        sl=slice(*(r.run_index[i:i+2]//3))
        face=r.face_id[sl]
        tri=r.vert_properties[r.tri_verts[sl]]
        if key==target and key in notes:
            # Only replace original triangles that actually intersect the opposing mesh.
            j=list(inter.run_original_id).index(oid)
            used=inter.face_id[slice(*(inter.run_index[j:j+2]//3))]
            keep=np.setdiff1d(idx[key][4],used)
            orig=mesh(key)
            old=np.array(orig['vertices']).reshape(-1,3)[np.array(orig['indices']).reshape(-1,3)[keep]]
            hit=np.isin(face,used)
            face=np.concatenate([keep,face[hit].astype(np.int64)])
            tri=np.vstack([old,tri[hit]])
        assert max(face)<100000
        n,uv,err,changes=interpolate(key,face,tri,key==fixed)
        assert np.isfinite(n).all() and (not mesh(target)['uv'] or np.isfinite(uv).all())
        rows.append((tri,n,uv))
        record['sources'].append(dict(key=key,faces=face,inverted=key==fixed,planeError=err,adjacent=changes))
    t,n,q=zip(*rows)
    replace_triangles(target,np.vstack(t),np.vstack(n),np.vstack(q) if mesh(target)['uv'] else None)
    record['afterFaces']=sum(map(len,t))
    return record

def shaders():
    audit=json.loads((here/'run-jdcPRj/audit.json').read_text('utf8'))
    assert audit['asset']==sha(raw) and not audit['failures']
    for p in audit['parts']:
        for src,m in zip(p['meshes'],parts[p['id']]['meshes'],strict=True):
            m.update({k:src[k] for k in ['shader','originalLocalFromMetres']})

def planar_seat(fixed,target):
    import surfaces
    from manifold3d import triangulate
    a,b=idx[fixed],idx[target]
    hits=[x for x in surfaces.tri_pairs(surfaces.mesh(a),surfaces.mesh(b)) if x[0]=='transverse']
    refs=np.unique([i for _,i,*_ in hits])
    support=a[2][a[3][refs]]
    # All contact points lie on one planar patch of two adjoining source faces.
    assert len(refs)==2 and np.ptp(support[:,:,2])==0
    z=support[0,0,2]
    p,g=b[2:4]
    inside=np.asarray(a[1].winding_number(p))!=0
    assert np.max(inside[g].sum(1))==1 and np.all(p[inside,2]>z)
    assert set(np.where(inside[g].any(1))[0])=={j for _,_,j,*_ in hits}
    faces=[];rows=[];contacts=[];segments=defaultdict(dict)
    for i,f in enumerate(g):
        hot=np.flatnonzero(inside[f])
        if not len(hot):
            faces.append(b[4][i]);rows.append(p[f])
            continue
        v,j,k=np.roll(f,-hot[0])
        def meet(w):
            return p[v]+(p[w]-p[v])*((z-p[v,2])/(p[w,2]-p[v,2]))
        u,w=meet(j),meet(k)
        faces.extend([b[4][i]]*2)
        rows.extend([[u,p[j],p[k]],[u,p[k],w]])
        segments[v][j]=(k,u,w)
    for links in segments.values():
        # Follow the source adjacency. Do not connect unrelated loops.
        s=next(iter(set(links)-{x[0] for x in links.values()}),next(iter(links)))
        k=s;contour=[]
        while k in links:
            k,u,w=links.pop(k)
            contour.append(u)
        assert not links
        if k!=s:contour.append(w)
        q=np.asarray(contour)
        assert np.cross(q-q[0],np.roll(q,-1,0)-q[0])[:,2].sum()>0
        contacts.extend(q[triangulate([np.ascontiguousarray(q[:,:2])])])
    tri=np.array(rows)
    patch=np.array(contacts)
    # Only accept the original finite support, verified at every new vertex.
    # The exterior half-planes bound a subset of the union even at its reflex corner.
    ids=a[3][refs]
    edge=boundary(ids)
    for i,j in edge:
        assert np.max(np.cross(a[2][j]-a[2][i],patch-a[2][i])[:,:,2])<1e-16
    n,uv,err,_=interpolate(target,faces,tri)
    labels=np.full(len(patch),a[4][refs[0]])
    nn,uu,err2,adjacent=interpolate(fixed,labels,patch,True)
    replace_triangles(target,np.vstack([tri,patch]),np.vstack([n,nn]),np.vstack([uv,uu]))
    return dict(fixed=fixed,target=target,inside=np.flatnonzero(inside),crossBefore=len(hits),
        supportFaces=[a[4][i] for i in refs],retainedSourceFaces=faces,
        patchFaces=len(patch),adjacent=adjacent,planeError=max(err,err2),
        beforeFaces=len(g),afterFaces=len(tri)+len(patch))

if __name__=='__main__':
    output=out/'seats.json'
    shaders()
    report={'source':sha(raw),'closed':[cut('A1.0.1',h) for h in ['A4.5.0','A4.6.0','A4.0.0']]}
    report['closed']+=[cut('A4.2.0',h) for h in ['A1.9.0','A1.11.0']]
    report['seat']=planar_seat('A7.0.1','E9.0.0')
    output.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')),encoding='utf8')
    report['adjusted']=sha(output)
    write('adjust-seats.json',report)
    print(output.name,report['adjusted'])
