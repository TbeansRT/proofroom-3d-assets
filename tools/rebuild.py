"""Rebuild both historical HTMLs in a new workspace. Does not edit releases."""
import hashlib, shutil, subprocess, tarfile, tempfile
from pathlib import Path

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def build(root, dest):
    work = dest / 'work'
    (dest / 'outputs').mkdir(parents=True)
    (work / 'build').mkdir(parents=True)
    shutil.copy2(root / 'work/build/Apache.txt', work / 'build')
    # The migration tools use the later range/ snapshot. The first release predates it.
    shutil.copytree(root / 'history/classic-release/range', work / 'range')
    shutil.copytree(root / 'work/mechanics', work / 'mechanics',
                    ignore=shutil.ignore_patterns('raw', 'extract', 'evidence', 'tests'))
    packages = {
        'esbuild': ('build', '88642e652cb7088b3e0c77646b7d000ca09b7d464a593de921493e7aca33d05f'),
        'rapier': ('node_modules/@dimforge/rapier3d-compat', '3e8a2e01294f7d0ea6095e1fb95e2f8ac27b54968d9b8e3f445ad0e57d95512b'),
        'three': ('node_modules/three', '4a608a355dcaba72e0e5383cdc814303f5b6060b43c238cdf6932dceb699238d')
    }
    for name, (folder, sha) in packages.items():
        file = root / 'vendor' / (name + '.tgz')
        if digest(file) != sha:
            raise ValueError(f'Package mismatch: {file}')
        with tarfile.open(file, 'r:gz') as archive:
            for item in archive:
                if not item.isfile():
                    continue
                target = work / folder / Path(item.name).relative_to('package')
                target.parent.mkdir(exist_ok=True, parents=True)
                with archive.extractfile(item) as src, target.open('wb') as dst:
                    shutil.copyfileobj(src, dst)
    subprocess.run(['node', 'build.cjs'], cwd=work / 'range', check=True)
    ids = ['C049','C065','C027','B055','B047','D074','D164','D181']
    subprocess.run(['node', 'build.cjs', '--publish', *ids], cwd=work / 'mechanics/studio', check=True)
    for name in ('样枪试制室-斯登与M3.html','样枪试制室-通用引擎版.html'):
        sha = digest(dest / 'outputs' / name)
        expected = digest(root / 'outputs' / name)
        print('MATCH' if sha == expected else 'DIFF', name, sha)
        if sha != expected:
            raise SystemExit(1)

if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    dest = Path(tempfile.mkdtemp(prefix='proofroom-build-'))
    print(dest, flush=True)
    build(root, dest)
