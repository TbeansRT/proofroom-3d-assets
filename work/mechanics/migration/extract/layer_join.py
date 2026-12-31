"""Compare overlapping legacy artwork with the original section layer.
Only triangles from named game surfaces may reach the private drawing."""
from adjust import *
from layers import front_plane

base=raw.with_name('C049-adjusted.json')
keys=['A3.0.0','A3.1.0','A3.2.0','A3.7.0']
first=M.reserve_ids(5)
aux=100000

def face_group(pos,g,ids,ordinal):
    m=M(Mesh64(np.array(pos),np.array(g,dtype=np.uint64),face_id=np.asarray(ids,np.uint64),
        run_index=np.array([0,3*len(g)],np.uint64),run_original_id=np.array([ordinal],np.uint32)))
    assert not m.status().value and m.volume()>0,(ordinal,m.status(),m.volume())
    return m

def extent(p,g,faces,ordinal):
    # Winding terms are only valid where another layer already occupies
    # the boundary. Their marker must be absent from the final mesh.
    edges=dict(boundary(g).tolist())
    pos=p.tolist();t=g.tolist();ids=list(faces)
    while edges:
        i=start=next(iter(edges));loop=[];h=len(pos)
        while i in edges:
            j=edges.pop(i);t.append([j,i,h]);loop.append(i);ids.append(aux);i=j
        assert i==start and np.ptp(p[loop,0])==0
        pos.append(p[loop].mean(0))
    return face_group(pos,t,ids,ordinal)

def band(p,g,faces,ordinal):
    # The old overlaid lip has two open edges embedded in the parent skin.
    e=boundary(g)
    one=e[p[e[:,0],0]==p[e[:,0],0].min()]
    two=e[p[e[:,0],0]==p[e[:,0],0].max()]
    assert len(one)==len(two)
    yz=p[:,1:]/np.linalg.norm(p[:,1:],axis=1,keepdims=True)
    opposite=two[np.argmax(yz[one[:,0]]@yz[two[:,1]].T,axis=1)]
    assert np.max(np.linalg.norm(yz[one]-yz[opposite[:,::-1]],axis=2))<1e-6
    joins=[]
    for (i,j),(v,u) in zip(one,opposite):
        joins.extend([[j,i,u],[j,u,v]])
    return face_group(p,g.tolist()+joins,faces+[aux]*len(joins),ordinal)

def combine():
    a=source(keys[0],first)
    _,_,p,g,f=idx[keys[1]]
    b=extent(p,g,f,first+1)
    inside=p[:,0].min()
    _,_,p,g,f=idx[keys[2]]
    # The legacy overlay has inward winding, including the end-facing band.
    c=band(p,g[:,::-1],f,first+2)
    edge=p[:,0].max()
    _,_,p,g,f=idx[keys[3]]
    section=source(keys[3],first+3)
    # The integration boundary lies strictly inside visual layer 0.
    start=section.trim_by_plane((-1.,0.,0.),-inside)
    assert idx[keys[0]][0]['low'][0]<inside<idx[keys[0]][0]['high'][0]
    skin=(a+b+c)+start
    # Extract the inward source faces by orientation. Continue the same
    # finite polygon only as far as the drawn lip of layer 2.
    t=p[g];n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
    interior=(n[:,1:]*t[:,0,1:]).sum(1)<0
    assert np.all(np.ptp(t[interior,:,0],axis=1)==np.ptp(p[:,0]))
    inner=g[interior][:,::-1]
    u=p.copy()
    u[p[:,0]==p[:,0].max(),0]=edge
    mask=extent(u,inner,np.array(f)[interior],first+4)
    result=skin-mask
    assert not result.status().value
    report=dict(components=len(result.decompose()),genus=result.genus(),faces=result.num_tri(),
        lipExtension=edge-p[:,0].max(),sourceInnerFaces=int(interior.sum()),
        residual=(result^mask).volume(),retainedVolume=result.volume())
    r=result.to_mesh64()
    assert max(r.face_id)<aux
    return r,report

def save():
    r,record=combine()
    src=json.loads(base.read_text('utf8'))
    changed=next(q for q in src['parts'] if q['id']=='A3')
    p=r.vert_properties
    o=np.mean(changed['bounds'],axis=0)
    tag=np.column_stack([np.float32(p),np.float32(p-o)])
    _,keep,back=np.unique(tag,axis=0,return_index=True,return_inverse=True)
    tri=back[r.tri_verts]
    good=np.all(tri!=np.roll(tri,1,1),axis=1)
    q=p[keep]
    g=tri[good].astype(np.uint64)
    record.update(base=sha(base),source=sha(raw),floatCoincident=len(p)-len(q),
        maxDeviation=np.linalg.norm(p-q[back],axis=1).max(),facesWritten=len(g),
        representations={},sourceFaces=[])
    for key,v in [('si',q),('local32',np.float32(q-o).astype(float)+o),('world32',np.float32(q).astype(float))]:
        m=M(Mesh64(v,g))
        t=v[g]
        areas=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)/2
        assert not m.status().value and m.genus()==1 and len(m.decompose())==1
        assert not len(boundary(g)) and areas.min()>0
        record['representations'][key]=dict(volume=m.volume(),minArea=areas.min(),open=0,genus=m.genus(),
            components=len(m.decompose()),euler=len(v)-len(g)//2)
    batches=defaultdict(list)
    support=idx[keys[3]]
    st=support[2][support[3]]
    normal=np.cross(st[:,1]-st[:,0],st[:,2]-st[:,0])
    inner=(normal[:,1:]*st[:,0,1:]).sum(1)<0
    for i,mid in enumerate(r.run_original_id-first):
        run=slice(*(r.run_index[i:i+2]//3))
        ok=good[run]
        tr=p[r.tri_verts[run]][ok].copy()
        labels=r.face_id[run][ok]
        if mid==4:
            # Map attributes to the same source facet along its original generator.
            left=support[2][:,0].min()
            tr[:,:,0]=left+(tr[:,:,0]-left)*np.ptp(support[2][:,0])/np.ptp(p[:,0])
        sourceKey=keys[min(mid,3)]
        normals,uv,err,remap=interpolate(sourceKey,labels,tr,mid==2)
        assert not remap and uv is not None
        dst=np.full(len(tr),mid if mid<3 else 7 if mid==3 else 3)
        if mid==3:dst[inner[labels]]=3
        pos=q[tri[run][ok]]
        for slot in np.unique(dst):
            selected=dst==slot
            batches[slot].append((pos[selected],normals[selected],uv[selected]))
            record['sourceFaces'].append(dict(source=sourceKey,target=slot,
                triangles=labels[selected],planeError=err,turned=mid==2,extended=mid==4))
    assert set(batches)=={0,1,2,3,7}
    for slot,rows in batches.items():
        points,normals,uv=(np.vstack(x) for x in zip(*rows))
        m=changed['meshes'][slot]
        m.update(vertices=points.ravel().tolist(),indices=list(range(points.size//3)),
            normals=normals.ravel().tolist(),uv=uv.ravel().tolist())
    record.update(beforeFront=front_plane(parts,support[0]),
        afterFront=front_plane({part['id']:part for part in src['parts']},support[0]))
    dest=raw.with_name('C049-layer.json')
    dest.write_text(json.dumps(src,ensure_ascii=False,allow_nan=False,separators=(',',':')),encoding='utf8')
    record['candidate']=sha(dest)
    write('A3-layer-join.json',record)
    print(dest.name,record['candidate'],record['representations'],record['afterFront'])

if __name__=='__main__':
    save()
