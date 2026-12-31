"""Reopen the two saved drawings independently of their generating code."""
from collections import Counter
import copy,sys
import intersections as src
from intersections import out,sha,json,np,split
import surfaces as surf

raw=src.here.parent/'raw/C065.json'
dst=out/'C065-common.json'
read=lambda path:json.loads(path.read_text(encoding='utf8'))
original,result=read(raw),read(dst)
report=dict(source=sha(raw),copy=sha(dst),planeEps=surf.eps,topology={},contacts={})
proof=read(out/'C065-common-proof.json')
assert proof['raw']==report['source'] and proof['copy']==report['copy']
expected={r['owner'].rsplit('.',1)[0] for r in proof['items']}|{'E1.3'}
assert {k:v for k,v in original.items() if k!='parts'}=={k:v for k,v in result.items() if k!='parts'}

def without(obj,fields):
    return {k:v for k,v in obj.items() if k not in fields}

def check_topology(label,v,f):
    topology=[]
    for p,g,ids,delta in split(v,f,True):
        e=surf.boundaries((dict(id=label,count=len(g)),None,p,g,ids))
        assert not e['multiple'] and not e['reversed'],e
        euler=len(p)-(3*len(g)+e['open'])//2+len(g)
        loops=[]
        if e['open']:
            edges={(a,b) for tri in g.tolist() for a,b in zip(tri,tri[1:]+tri[:1])}
            border=[(a,b) for a,b in edges if (b,a) not in edges]
            next_edge=dict(border)
            assert len(border)==len(next_edge)
            while next_edge:
                i=j=next(iter(next_edge))
                loop=[]
                while j in next_edge:
                    loop.append(j)
                    j=next_edge.pop(j)
                assert i==j
                loops.append(len(loop))
            assert len(loops)==2 and euler==0
        else:
            m=src.M(src.Mesh64(p,g))
            assert not m.status().value and m.volume()>0
            assert euler==2-2*m.genus()
        topology.append(dict(euler=euler,loops=loops,faces=len(g)))
    assert sum(t['faces'] for t in topology)==len(f)
    return topology

def cross(t):
    return np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])

for x,y in zip(original['parts'],result['parts'],strict=True):
    assert without(x,['meshes'])==without(y,['meshes'])
    for j,(m,n) in enumerate(zip(x['meshes'],y['meshes'],strict=True)):
        if m==n:continue
        tag=y['id']+'.'+str(j)
        assert tag in expected
        assert without(m,['vertices','normals','uv','indices'])==without(n,['vertices','normals','uv','indices'])
        v=np.array(n['vertices']).reshape(-1,3)
        uv=np.array(n['uv']).reshape(-1,2)
        normals=np.array(n['normals']).reshape(-1,3)
        assert len(v)==len(uv)==len(normals) and all(np.isfinite(z).all() for z in [v,uv,normals])
        g=np.array(n['indices']).reshape(-1,3)
        all_modes={}
        for mode,offset in [('original',None),('local32',np.mean(x['bounds'],0)),('world32',0)]:
            p=v if offset is None else (v-offset).astype('f').astype('d')+offset
            a=cross(p[g])
            b=cross(v[g])
            assert np.all(np.sum(a*b,axis=1)>0)
            objects=check_topology(tag,p,g)
            all_modes[mode]=dict(components=objects,minArea=np.linalg.norm(a,axis=1).min()/2,
                maxPositionDelta=np.linalg.norm(v-p,axis=1).max())
            if mode!='original':assert objects==all_modes['original']['components']
        report['topology'][tag]=all_modes
assert set(report['topology'])==expected

target=['A1/B2','B1/B7','B3/E1']
for mode,asset in [('raw',original),('revised',result),('local32',copy.deepcopy(result))]:
    src.parts.clear()
    src.parts.update({p['id']:p for p in asset['parts']})
    if mode=='local32':
        for p in src.parts.values():
            offset=np.mean(p['bounds'],0)
            for m in p['meshes']:
                v=np.array(m['vertices']).reshape(-1,3)
                m['vertices']=((v-offset).astype('f').astype('d')+offset).ravel().tolist()
    items=src.catalog()
    summary={k:[] for k in target}
    for a,b in src.broad(items):
        k='/'.join(sorted([a[0]['part'],b[0]['part']]))
        if k not in summary:continue
        hits=list(surf.tri_pairs(surf.mesh(a),surf.mesh(b)))
        penetration=max([z[3] for z in hits if z[0]=='transverse']+[0])
        volume=(a[1]^b[1]).volume() if a[1] and b[1] else None
        inside=surf.inside(a,b) or surf.inside(b,a)
        summary[k].append(dict(a=a[0]['id'],b=b[0]['id'],counts=Counter(x[0]for x in hits),
            greatestCrossing=penetration,volume=volume,inside=inside))
    if mode=='revised':
        solids={item[0]['id']:item[1] for item in items}
        joints={}
        for layer in ['8','10']:
            for i,support in enumerate(['7','9']):
                key='A1.'+layer+'.'+str(i)
                amount=(solids[key]^solids['A1.'+support+'.0']).volume()
                assert amount>0
                joints[key]=dict(support='A1.'+support,volume=amount)
        report['retainedSupport']=joints
    for k,lst in summary.items():
        n=sum(r['counts'].get('transverse',0) for r in lst)
        peak=max(r['greatestCrossing'] for r in lst)
        volume=max(abs(r['volume'] or 0) for r in lst)
        print(mode,k,n,peak,volume)
        if mode=='revised':
            assert n==0 and volume<1e-18 and not any((r['inside'] or {}).get('stable')for r in lst)
    report['contacts'][mode]=summary

audit=read(src.here/sys.argv[1]/'audit.json')
assert audit['candidate']==report['copy'] and audit['asset']==report['source']
assert len(audit['views'])==40
report['projection']={k:sum(v[k] for v in audit['views']) for k in ['silhouette','owners','siSilhouette','siOwners']}
assert not any(report['projection'].values())
report['audit']=sys.argv[1]
src.write('C065-verified.json',report)
