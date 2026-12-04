#!/usr/bin/env python3
"""Reproducible release of committed static assets. Uses only Python's standard library."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile


ROOTS = ('app/', 'site/', 'workers/', 'guarded-line/', 'spec/', 'disclosures/')
CONFIGS = ('LICENSE', 'package.json', 'package-lock.json', 'wrangler.app.toml',
           'wrangler.site.toml', 'wrangler.redirect.toml')
ARCHIVE = 'p2pmfa-release.tar'


def git(*args):
    return subprocess.check_output(['git', *args])


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build(commit='HEAD'):
    """Read Git objects, never working files, including in a dirty checkout."""
    commit = git('rev-parse', '--verify', '--end-of-options', commit + '^{commit}').decode().strip()
    entries = {}
    for entry in git('ls-tree', '-rz', commit).split(b'\0'):
        if not entry:
            continue
        metadata, path = entry.split(b'\t', 1)
        path = path.decode('utf-8')
        if path not in CONFIGS and not path.startswith(ROOTS):
            continue
        mode, kind, oid = metadata.decode().split()
        if path.endswith('.test.js'):
            continue
        if kind != 'blob' or mode not in ('100644', '100755'):
            raise ValueError('Release input is not a regular file: ' + path)
        entries[path] = git('cat-file', 'blob', oid)
    for root in ('app', 'site'):
        # Match the current Wrangler exclusion policy; fail if it changes rather than
        # silently claiming that a different set of files represents a deployment.
        ignore = entries.pop(root + '/.assetsignore').decode().splitlines()
        rules = [line.strip() for line in ignore if line.strip() and not line.lstrip().startswith('#')]
        if rules != ['*.test.js']:
            raise ValueError('Review changed asset exclusions for ' + root)
    for path in (*CONFIGS, 'app/index.html', 'app/sw.js', 'site/index.html', 'workers/redirect/index.js'):
        if path not in entries:
            raise ValueError('Missing release input: ' + path)
    manifest = {
        'format': 'p2pmfa-release-v1',
        'source': {
            'commit': commit,
            'tree': git('rev-parse', commit + '^{tree}').decode().strip(),
            'object_format': git('rev-parse', '--show-object-format').decode().strip(),
        },
        'files': [{'path': path, 'bytes': len(data), 'sha256': digest(data)}
                  for path, data in sorted(entries.items())],
    }
    manifest_bytes = (json.dumps(manifest, indent=2, sort_keys=True) + '\n').encode()
    entries['manifest.json'] = manifest_bytes
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode='w', format=tarfile.USTAR_FORMAT) as archive:
        for path, data in sorted(entries.items()):
            info = tarfile.TarInfo(path)
            info.size = len(data)
            info.mode = 0o644
            info.mtime = info.uid = info.gid = 0
            archive.addfile(info, io.BytesIO(data))
    return output.getvalue(), manifest_bytes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', default='HEAD', help='Expected source commit (default HEAD)')
    parser.add_argument('--out', type=Path, default=Path('dist/release'))
    parser.add_argument('--verify', type=Path, help='Compare an archive against an independent rebuild; no extraction')
    args = parser.parse_args()
    archive, manifest = build(args.commit)
    if args.verify:
        if args.verify.read_bytes() != archive:
            raise ValueError('Archive differs from the committed source. Do not use it.')
        print('Verified every archive byte against the committed source: ' + digest(archive))
        return
    args.out.mkdir(parents=True, exist_ok=True)
    for name, data in ((ARCHIVE, archive), ('manifest.json', manifest)):
        (args.out / name).write_bytes(data)
    checksums = ''.join(digest(data) + '  ' + name + '\n'
                        for name, data in ((ARCHIVE, archive), ('manifest.json', manifest)))
    (args.out / 'SHA256SUMS').write_text(checksums, encoding='utf-8')
    print('Packaged committed source in ' + str(args.out / ARCHIVE))
    print(checksums, end='')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error)) from error
