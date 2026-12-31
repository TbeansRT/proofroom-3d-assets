"""Attribute existing game contact records to the old drawing layers.

The trace contains no world transform for A2 or native triangle ids.
Nearest triangles below are static reference evidence, not dynamic ids.
"""
from c065 import a,src,raw,out,np,json,sha,surf,parts

file=out/'C065-common.json'
trace=out.parent/'cop-test-M3-trial.json'
stock=raw.with_name('C065-stock.json')
read=lambda path:json.loads(path.read_text(encoding='utf8'))
old=parts['A2']
current=next(p for p in read(file)['parts'] if p['id']=='A2')
assert old==current
items=[a.idx['A2.'+str(i)+'.0'] for i in range(len(old['meshes']))]
assert len(items)==7
report=dict(asset=sha(file),drawing=sha(raw),inventory=sha(stock),trial=sha(trace),
    sameAsDrawing=True,source=['range/models.mjs:178-182,1172','range/sections.mjs:273-282'],
    perLayer=[],trials=[],referenceOnly=True)

def closest(q,t):
    # Orthogonal projections onto every finite triangle and every edge.
    e=t[:,1:]-t[:,:1]
    uv=((q-t[:,:1])@np.linalg.pinv(e))[:,0]
    bary=np.column_stack([1-uv.sum(1),uv])
    proj=(bary[:,None]@t)[:,0]
    dist=np.where(bary.min(1)>=0,np.linalg.norm(q-proj,axis=1),np.inf)
    delta=np.roll(t,-1,1)-t
    edge=t+delta*np.clip(surf.dot(q-t,delta)/surf.dot(delta,delta),0,1)[:,:,None]
    dist=np.minimum(dist,np.linalg.norm(edge-q,axis=2).min(1))
    j=dist.argmin()
    return int(j),dist[j]

section=items[6]
for i,layer in enumerate(items):
    r,m,p,g,ids=layer
    overlap=None
    if i<6:
        crossings=[t for t in surf.tri_pairs(surf.mesh(layer),surf.mesh(section)) if t[0]=='transverse']
        overlap=dict(transverse=len(crossings),maxCrossing=max([0]+[x[3] for x in crossings]),
            embedded=surf.inside(layer,section))
    report['perLayer'].append(dict(mesh=i,visible=r['visible'],inside=old['meshes'][i]['inside'],
        faces=len(g),closed=r['closed'],overlapSection=overlap))

trial=read(trace)
assert trial['asset']=='C065'
for row in trial['rows'][5:9]:
    hit,=[c for c in row['a'] if c['b']=='A2' and c['a']=='tip-01']
    point=np.asarray(hit['pointB'])
    near=[]
    for i,layer in enumerate(items):
        face,d=closest(point,surf.mesh(layer)[0])
        near.append(dict(mesh=i,index=layer[4][face],staticDistance=d))
    near.sort(key=lambda x:x['staticDistance'])
    assert near[0]['mesh']==6
    report['trials'].append(dict(n=row['n'],J=hit['normalImpulse'],
        penetration=hit['penetration'],nearestReferences=near))

# Check the empty drawing strictly at the section's near edge. The other
# displayed layers are elsewhere. Use the actual polygon vertices.
v=section[2]
assert all(c[2][:,0].min()>v[:,0].min() for c in items[:3])
r=np.linalg.norm(v[:,1:],axis=1)
inner=r[r<np.median(r)]
tip,=[p for p in read(stock)['parts'] if p['id']=='tip']
tipGeometry,=tip['meshes']
q=np.array(tipGeometry['vertices']).reshape(-1,3)
radial=np.linalg.norm(q[:,1:],axis=1)
ring=q[np.isclose(radial,radial.max(),rtol=1e-6,atol=0)]
span=np.linalg.norm(ring[:,None,1:]-ring[None,:,1:],axis=2).max()
offset=span/(2*inner.max())
assert offset>1
report.update(noDisplayedLayerAtNearEdge=True,originalCounterSpanOverEmptyDiameter=offset,
    retainedFarEndArt=True,containsVoidMat=old['meshes'][2]['color']=='#050504',
    copiedMotion=False,geometryChanges=0)
src.write('C065-A2.json',report)
print(report['perLayer'][:3])
print([r['nearestReferences'][0] for r in report['trials']],offset)
