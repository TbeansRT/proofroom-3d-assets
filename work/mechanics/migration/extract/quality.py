"""Independent C049 original, re-extraction and adjusted-asset checks."""
from intersections import *
import surfaces as surf
from adjust import boundary,split_seams
from collections import Counter
import re

def read(p):
    return json.loads(p.read_text('utf8'))

def winding_diagnostic(items,invalid):
    # A diagnostic-only volume for a shell with reversed face orientations.
    # The original and adjusted game normals and winding remain unchanged.
    row,_,p,g,_=invalid
    edge=defaultdict(list);adj=defaultdict(list)
    for i,(a,b,c) in enumerate(g.tolist()):
        for l,u in ((a,b),(b,c),(c,a)):
            edge[tuple(sorted((l,u)))].append((i,l<u))
    for (i,x),(j,y) in edge.values():
        adj[i].append((j,x==y));adj[j].append((i,x==y))
    seen={0:False};todo=[0]
    while todo:
        i=todo.pop()
        for j,r in adj[i]:
            flip=seen[i]^r
            if j in seen:assert seen[j]==flip
            else:seen[j]=flip;todo.append(j)
    h=np.array([v[::-1] if seen[i] else v for i,v in enumerate(g)])
    m=M(Mesh64(p,h))
    if m.volume()<0:m=M(Mesh64(p,h[:,::-1].copy()))
    assert m.volume()>0 and not m.status().value
    tests={}
    for a,b in broad(items):
        if a is invalid or b is invalid:
            q=b if a is invalid else a
            tests[q[0]['id']]=(m^q[1]).volume() if q[1] is not None else None
    return dict(id=row['id'],faces=len(g),flips=sum(seen.values()),volume=m.volume(),tests=tests)

def seams(items):
    result={}
    for key in ['A4.0.0','E9.0.0']:
        row,_,p,g,f=next(x for x in items if x[0]['id']==key)
        g,_,_=split_seams(p,g,f)
        edges=boundary(g)
        links=dict(edges.tolist())
        assert len(links)==len(edges)
        loops=0
        while links:
            loops+=1
            i=start=next(iter(links))
            while i in links:i=links.pop(i)
            assert i==start
        result[key]=dict(loops=loops,edges=sorted(p[edges].reshape(-1,6).tolist()),
            euler=int(len(p)-(len(g)+len(edges))//2))
    return result

def pairs(owners):
    items=catalog(owners)
    tris={i[0]['id']:surf.mesh(i) for i in items}
    reports=[]
    byPart={}
    candidates=0
    for a,b in broad(items):
        x,y=a[0],b[0]
        candidates+=1
        hits=list(surf.tri_pairs(tris[x['id']],tris[y['id']]))
        mode=Counter(v[0] for v in hits)
        v=0
        if a[1] is not None and b[1] is not None:
            c=a[1]^b[1]
            assert not c.status().value
            v=max(0,c.volume())
        stable=sum(entry['stable'] for entry in [surf.inside(a,b),surf.inside(b,a)] if entry)
        if not (v>0 or hits or stable):continue
        span=max((d for k,i,j,d,l in hits if k=='transverse'),default=0)
        k,l=x['part'],y['part']
        row=byPart.setdefault(k+'/'+l,dict(relation=relation(k,l),roots=[x['root'],y['root']],
            transverse=0,parallel=0,opposed=0,stableInside=0,positivePairs=0,maxVolume=0,maxSpan=0))
        row['stableInside']+=stable
        for t,n in mode.items():row[t]+=n
        row['positivePairs']+=int(v>0)
        row['maxVolume']=max(row['maxVolume'],v)
        row['maxSpan']=max(row['maxSpan'],span)
        reports.append(dict(a=x['id'],b=y['id'],positiveVolume=v,stableInside=stable,**mode))
    return dict(islands=len(items),closed=sum(i[1] is not None for i in items),seams=seams(items),
        diagnostic=[winding_diagnostic(items,x) for x in items if x[1] is None and not len(boundary(x[3]))],
        openOrInvalid=[surf.boundaries(x) for x in items if x[1] is None],
        broadPhase=candidates,owners=byPart,details=reports)

def area(m,local=False):
    v=np.array(m['vertices']).reshape(-1,3)
    if local:
        basis=np.array(local).reshape(4,4).T[:3,:3]
        v=v@basis.T*data['metresPerSourceUnit']
    a,b,c=v[np.array(m['indices']).reshape(-1,3)].transpose(1,0,2)
    return float(np.linalg.norm(np.cross(b-a,c-a),axis=1).sum()/2)

def check(staged,views):
    adjusted=raw.with_name('C049-adjusted.json')
    counters=raw.with_name('C049-stock.json')
    after=read(adjusted)
    rerun=read(staged/'C049.json')
    stage=read(staged/'audit.json')
    view=read(views/'audit.json')
    assert sha(counters)==sha(staged/counters.name)==view['stock']
    assert sha(raw)==view['asset'] and sha(adjusted)==view['candidate']
    assert not stage['failures'] and not view['failures'] and not view['unowned']
    assert len(view['views'])==40 and not any(v['siSilhouette'] for v in view['views'])
    assert not any(v['owners'] for v in view['views'][:4])
    library=here.parents[2]/'range/island.mjs'
    values=re.search(r'export const sheetDensity=([\d.]+)/([\d.]+)',library.read_text('utf8'))
    density=float(values[1])/float(values[2])
    rows=[];changed=[];programs=Counter()
    arrays={'vertices','normals','uv','indices'}
    baked={'shader','originalLocalFromMetres'}
    for p,r,c in zip(data['parts'],rerun['parts'],after['parts'],strict=True):
        assert p['mass']>0 and p['p']==[0]*3 and p['q']==[0,0,0,1]
        assert {**c,'meshes':None}=={**p,'meshes':None}
        measured=drawn=new=0
        for i,(m,n,g) in enumerate(zip(p['meshes'],r['meshes'],c['meshes'],strict=True)):
            key=p['id']+'.'+str(i)
            assert all(n[k]==g[k] for k in baked)
            programs[g['shader'] or 'uv']+=1
            for k in baked:n.pop(k)
            assert n==m
            assert {k:v for k,v in g.items() if k not in arrays|baked}=={k:v for k,v in m.items() if k not in arrays}
            if any(m[t]!=g[t] for t in arrays):changed.append(key)
            vertices=len(g['vertices'])//3
            assert len(g['indices'])%3==0 and min(g['indices'])>=0 and max(g['indices'])<vertices
            assert len(g['normals'])==3*vertices and len(g['uv']) in [0,2*vertices]
            assert all(np.isfinite(g[t]).all() for t in arrays)
            if m['nonSolid']:continue
            drawn+=area(m)*density
            # The register weighs the undeformed support before stockPartPose.
            measured+=area(m,g['originalLocalFromMetres'] if p['id']=='E5' else False)*density
            new+=area(g)*density
        rows.append(dict(id=p['id'],mass=p['mass'],drawn=drawn,reference=measured,
            absoluteError=abs(measured-p['mass']),adjustedAreaEquivalent=new))
    assert rerun==data and data['textures']==after['textures']
    assert set(changed)=={'A4.5','A4.6','A4.0','A1.9','A1.11','E9.0'}
    assert max(r['absoluteError'] for r in rows)<3e-9
    result={'asset':sha(raw),'adjusted':sha(adjusted),'stock':sha(counters),'library':sha(library),
        'staged':staged.name,'views':views.name,'changedMeshes':changed,'programs':programs,
        'density':density,'parts':rows,'sumMass':sum(r['mass'] for r in rows),
        'totalFaces':sum(len(m['indices'])//3 for p in after['parts'] for m in p['meshes']),
        'viewsDiff':[x for x in view['views'] if x['owners'] or x['siOwners']],
        'before':pairs(parts),'after':pairs({p['id']:p for p in after['parts']})}
    pre=result['before']['seams'];post=result['after']['seams']
    assert pre['A4.0.0']==post['A4.0.0']
    target='E9.0.0'
    assert (pre[target]['loops'],post[target]['loops'])==(2,2)
    assert pre[target]['euler']==post[target]['euler']==0
    for name in ['A1/A4','A7/E9']:
        row=result['after']['owners'][name]
        assert not row['transverse'] and not row['stableInside'] and row['opposed']
    write('quality.json',result)
    for side in ['before','after']:
        d=result[side]
        print(side,d['islands'],d['closed'],len(d['owners']),Counter(r['relation'] for r in d['owners'].values()))
        for k in ['A1/A4','A7/E9','A1/B2']:print(k,d['owners'][k])
    print('changed',changed,'faces',result['totalFaces'],'mass',result['sumMass'])
if __name__=='__main__':
    check(here/sys.argv[1],here/sys.argv[2])
