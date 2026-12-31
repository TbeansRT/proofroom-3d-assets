"""Read-only tests for exact closed convex islands in the submitted drawing.
The full half-space check is integer-exact for binary floating point input."""
from intersections import *
from collections import Counter

def dyadic(points):
    ratios=[float(x).as_integer_ratio() for x in points.ravel()]
    scale=max(q for _,q in ratios)
    values=[n*(scale//q) for n,q in ratios]
    return list(zip(values[::3],values[1::3],values[2::3]))

def witness(vertices,g,faces):
    p=dyadic(vertices)
    for fi,(i,j,k) in enumerate(g.tolist()):
        x,y,z=p[i]
        a,b,c=p[j];a-=x;b-=y;c-=z
        d,e,f=p[k];d-=x;e-=y;f-=z
        nx,ny,nz=b*f-c*e,c*d-a*f,a*e-b*d
        if not (nx or ny or nz):return dict(reason='degenerate',face=faces[fi])
        w=nx*x+ny*y+nz*z
        for h,(a,b,c) in enumerate(p):
            if nx*a+ny*b+nz*c>w:
                return dict(reason='outside',face=faces[fi],vertex=h)
    return None

def inspect(v,f):
    rows=[];convex=[]
    for p,g,faces,delta in split(v,f,exact=True):
        assert not delta
        row={'triangles':len(g),'vertices':len(p)}
        rows.append(row)
        e=np.vstack([g[:,[i,(i+1)%3]] for i in range(3)])
        _,count=np.unique(np.sort(e,axis=1),axis=0,return_counts=True)
        if np.any(count!=2):
            row.update(kind='open',edges=int(np.sum(count==1)),multiple=int(np.sum(count>2)))
            continue
        try:m=M(Mesh64(p,g))
        except ManifoldError:m=None
        if m is None or m.status().value or m.volume()<=0:
            row.update(kind='invalid')
            continue
        failure=witness(p,g,faces)
        row.update(volume=m.volume(),genus=m.genus(),hullExtra=m.hull().volume()-m.volume())
        if failure:
            row.update(kind=failure['reason'],witness=failure)
            continue
        assert m.genus()==0
        row.update(kind='convex')
        convex.append(m)
    status='original'
    if len(rows)==len(convex) and rows:
        status='one' if len(rows)==1 else 'disjoint'
        for a,b in combinations(convex,2):
            inter=a^b
            if inter.status().value or not inter.is_empty():
                status='possible overlap'
                break
    return dict(mode=status,source=len(f),effective=sum(x['triangles'] for x in rows),islands=rows)

def check(asset):
    data=json.loads(asset.read_text('utf8'))
    info={'asset':sha(asset),'meshes':{},'compound':{}}
    for part in data['parts']:
        name=part['id']
        o=np.mean(part['bounds'],axis=0)
        active=[]
        for j,m in enumerate(part['meshes']):
            k=f'{name}.{j}'
            if m['nonSolid']:
                info['meshes'][k]=dict(mode='art')
                continue
            xyz=np.array(m['vertices']).reshape(-1,3)
            v=np.float32(xyz-o).astype(float)
            f=np.asarray(m['indices']).reshape(-1,3)
            report=inspect(v,f)
            report['drawing']=inspect(xyz,f)
            info['meshes'][k]=report
            if name=='A3' and j in (0,1,2,3,7):active.append((v,f))
        if active:
            offsets=np.cumsum([0]+[len(v) for v,f in active])
            info['compound'][name]=inspect(np.vstack([v for v,f in active]),
                np.vstack([f+offsets[i] for i,(v,f) in enumerate(active)]))
    info['modes']=Counter(r['mode'] for r in info['meshes'].values())
    info['shapes']=Counter(s['kind'] for r in info['meshes'].values() for s in r.get('islands',[]))
    write(asset.stem+'-convex.json',info)
    print(asset.stem,info['modes'],info['shapes'])
    for k,r in info['meshes'].items():
        if k.split('.')[0] in ['A1','A3','A4','B4','B6','B7','E8'] and 'islands' in r:
            print(k,r['mode'],[s['kind'] for s in r['islands']])
if __name__=='__main__':
    for k in ['C049','C049-adjusted','C049-layer','C049-layer2']:check(raw.with_name(k+'.json'))
