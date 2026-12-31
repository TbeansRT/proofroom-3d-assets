"""Read the exported SI drawing. Analysis never writes the input or closes open boundaries."""
from pathlib import Path
import hashlib,json,sys
from itertools import combinations
from collections import defaultdict
import numpy as np

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[2]/'motion8-checks/audit/c2deps'))
from manifold3d import Manifold as M,Mesh64,ManifoldError
raw=here.parent/'raw/C049.json'
out=here.parents[1]/'evidence/migration/geometry'
out.mkdir(parents=True,exist_ok=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
data=json.loads(raw.read_text('utf8'))
parts={p['id']:p for p in data['parts']}
def root(k):
    while parts[k]['kind']=='F':k=parts[k]['ends'][0]
    return k
def relation(a,b):
    u,v=root(a),root(b)
    if u==v:return 'fixed'
    for i,j in [(u,v),(v,u)]:
        if j in [root(k) for k in parts[i]['ends']]:return 'direct-'+parts[i]['kind']
    return 'cross'
def write(name,payload):
    (out/name).write_text(json.dumps(payload,ensure_ascii=False,indent=2,default=lambda x:x.tolist()),encoding='utf8')

def split(v,f,exact=False):
    # Geometrically identical UV copies share an edge. Only join across
    # two-sided edges so touching independent shells stay independent.
    _,ix,reverse=np.unique(v if exact else np.round(v,12),axis=0,return_index=True,return_inverse=True)
    delta=np.linalg.norm(v-v[ix[reverse]],axis=1).max()
    p,g=v[ix],reverse[f]
    parent=list(range(len(g)))
    def find(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i
    edges=defaultdict(list)
    for i,(a,b,c) in enumerate(g.tolist()):
        if a==b or a==c or b==c:
            parent[i]=-1
            continue
        for u,w in [(a,b),(b,c),(c,a)]:edges[(u,w) if u<w else (w,u)].append(i)
    for pair in edges.values():
        if len(pair)==2:parent[find(pair[0])]=find(pair[1])
    islands=defaultdict(list)
    for i,x in enumerate(parent):
        if x!=-1:islands[find(i)].append(i)
    for group in islands.values():
        indices,fi=np.unique(g[group],return_inverse=True)
        yield p[indices],fi.astype(np.uint64),group,delta

def catalog(owners=parts):
    items=[]
    for k,part in owners.items():
        for i,mesh in enumerate(part['meshes']):
            if mesh['nonSolid']:continue
            v=np.array(mesh['vertices']).reshape(-1,3)
            f=np.array(mesh['indices']).reshape(-1,3)
            for j,(p,g,faces,delta) in enumerate(split(v,f)):
                try:m=M(Mesh64(p,g))
                except ManifoldError:m=None
                valid=m is not None and m.status().value==0 and m.volume()>0
                row={'id':f'{k}.{i}.{j}','part':k,'root':root(k),'visible':mesh['visible'],'guide':mesh['guide'],
                    'count':len(g),'low':p.min(0),'high':p.max(0),'weldDelta':delta,'status':m.status().name if m is not None else 'NotManifold',
                    'volume':m.volume() if m is not None and not m.status().value else None,'closed':valid}
                items.append((row,m if valid else None,p,g,faces))
    return items

def broad(items):
    for a,b in combinations(items,2):
        x,y=a[0],b[0]
        if x['part']==y['part']:continue
        if np.all(np.minimum(x['high'],y['high'])-np.maximum(x['low'],y['low'])>=-1e-12):yield a,b

def survey():
    items=catalog()
    write('islands.json',{'sha':sha(raw),'islands':[x[0] for x in items]})
    print('Total',len(items),'open or invalid',sum(x[1] is None for x in items),flush=True)
    pairs=[];failures=[]
    for (x,a,*_),(y,b,*_) in broad(items):
        if a is None or b is None:continue
        try:c=a^b
        except ManifoldError as e:
            failures.append([x['id'],y['id'],str(e)]);continue
        if c.status().value:
            failures.append([x['id'],y['id'],c.status().name]);continue
        z=c.volume()
        if z<=0:continue
        ratio=z/min(a.volume(),b.volume())
        pairs.append(dict(a=x['id'],b=y['id'],volume=z,fractionOfSmaller=ratio,
            containsSmaller=abs(ratio-1)<1e-7,relation=relation(x['part'],y['part'])))
    pairs.sort(key=lambda e:-e['volume'])
    write('volume.json',{'source':sha(raw),'failed':failures,'contacts':pairs})
    maxima={}
    for p in pairs:
        key=(p['a'].split('.')[0],p['b'].split('.')[0])
        if key not in maxima:maxima[key]=p
    for (a,b),v in maxima.items():print(a,b,v['relation'],f"{v['volume']:.6g}",v['containsSmaller'])
    print('pairs',len(pairs),'owners',len(maxima),'errors',len(failures))
if __name__=='__main__':survey()
