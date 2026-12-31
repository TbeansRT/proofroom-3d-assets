"""Verify the archive offline using Python 3.11+ and the standard library."""
import base64
import gzip
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RELEASES = {
    '样枪试制室-斯登与M3.html': '4a4d4fc7bbdd2c99ea7e2e89c0e409ce1c0ccf4517343fcf9dc2850194cbc175',
    '样枪试制室-通用引擎版.html': '5728a33adabbfd4b6a4a01c4466e1e93c6b0eebb7b0da142073e43372f52dbb6',
}

def check(path, expected):
    with path.open('rb') as src:
        if hashlib.file_digest(src, 'sha256').hexdigest() != expected:
            raise ValueError(f'Checksum mismatch: {path}')

def verify():
    manifest = (ROOT / 'SHA256SUMS').read_text('utf-8').splitlines()
    for line in manifest:
        sha, name = line.split('  ', 1)
        check(ROOT / name, sha)
    for name, sha in RELEASES.items():
        check(ROOT / 'outputs' / name, sha)
    html = (ROOT / 'outputs/样枪试制室-通用引擎版.html').read_bytes()
    marker = b'<script id="catalog" type="application/json">'
    catalog = json.loads(html.split(marker)[1].split(b'</script>')[0])
    index = json.loads((ROOT / 'assets/index.json').read_bytes())
    if len(index) != 8 or len(catalog) != 8:
        raise ValueError('Expected eight models')
    for part, record in zip(catalog, index, strict=True):
        code = part['id']
        data = gzip.decompress(base64.b64decode(part['data'], validate=True))
        file = ROOT / 'work/mechanics/migration/blueprints' / (code + '.json')
        if code != record['id'] or data != file.read_bytes():
            raise ValueError(f'Catalog mismatch: {code}')
        check(file, part['hash'])
        for texture in record['textures']:
            check(ROOT / texture['file'], texture['sha256'])
    print(f"OK: {len(manifest)} files, 2 original releases, 8 embedded models")

if __name__ == '__main__':
    verify()
