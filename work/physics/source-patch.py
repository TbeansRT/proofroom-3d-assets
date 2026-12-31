"""Prepare a source patch and reproduce the inline web engine from local upstream sources."""
import pathlib, difflib, subprocess, sys
P=pathlib.Path
here=P(__file__).resolve().parent
eng=here.parent/'motion8-checks'/'engines'
reg=next((eng/'cargo'/'registry'/'src').glob('index.crates.io-*'))
patch=[]
def add(name,original,modified):
    patch.extend(difflib.unified_diff(original.splitlines(True),modified.splitlines(True),'a/'+name,'b/'+name))
for lib in ('parry3d-0.21.1','rapier3d-0.26.1'):
    for f in sorted((eng/lib/'src').rglob('*.rs')):
        rel=f.relative_to(eng)
        src=reg/rel
        if f.read_bytes()!=src.read_bytes():
            add(rel.as_posix(),src.read_text(encoding='utf8'),f.read_text(encoding='utf8'))
for f in ['Cargo.lock','Cargo.toml','src/geometry/narrow_phase.rs']:
    original=subprocess.check_output(['git','show','HEAD:'+f],cwd=eng/'rapierjs').decode('utf8').replace('\r\n','\n')
    add('rapierjs/'+f,original,(eng/'rapierjs'/f).read_text(encoding='utf8'))
(here/'solver.patch').write_text(''.join(patch),encoding='utf8',newline='\n')
subprocess.run([sys.argv[1] if len(sys.argv)>1 else "node",str(here/'pack.mjs'),str(eng/'raw'/'rapier_wasm3d_bg.wasm')],check=True)
print('files',sum(x.startswith('--- ') for x in patch),'patch',len(''.join(patch)))
