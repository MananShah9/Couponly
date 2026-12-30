"""Pull public main without credentials. Only this manually installed helper runs as root."""
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import time
import urllib.request

APP = Path('/opt/couponly')
RELEASES = APP/'releases'
REPO = Path('/var/cache/couponly-update/repo.git')
SOURCE = 'https://github.com/MananShah9/Coupon-Manager.git'
REF = 'refs/remotes/origin/main'
LINK = APP/'current'


def worker(*command, cwd='/', quiet=False):
    return subprocess.run(['/usr/sbin/runuser', '-u', 'couponly-build', '--', *command],
                          check=True, cwd=cwd, stdout=subprocess.PIPE if quiet else None,
                          timeout=45).stdout


def git(*args):
    return worker('/usr/bin/git', '--git-dir='+str(REPO), *args, quiet=True)


def extract(revision, directory):
    # Only regular application and test files. No repository install scripts,
    # service definitions, symlinks, local settings or databases enter a release.
    archive=git('archive','--format=tar',revision,'server.py','router_ai.py','public','tests')
    with tarfile.open(fileobj=io.BytesIO(archive),mode='r:') as files:
        for entry in files:
            if entry.isdir():
                continue
            if not entry.isfile() or not re.fullmatch(
                    r'(?:server\.py|router_ai\.py|(?:tests|public)/[a-zA-Z0-9_][a-zA-Z0-9._-]*)',
                    entry.name):
                raise ValueError('Unexpected release path or file type')
            target=directory/entry.name
            target.parent.mkdir(exist_ok=True)
            with target.open('xb') as output:
                shutil.copyfileobj(files.extractfile(entry),output)
    (directory/'VERSION').write_text(revision)
    worker('/usr/bin/python3','-B','-m','unittest','discover','-s','tests',cwd=directory)
    worker('/usr/local/bin/node','--test','tests/parse.cjs',cwd=directory)
    for script in ['app.js','parser.js','icons.js','sw.js']:
        worker('/usr/local/bin/node','--check','public/'+script,cwd=directory)
    worker('/usr/bin/python3','-B','-c',
           "import server,json; assert b'<!--app.js-->' not in server.bundle(); "
           "json.load(open('public/manifest.webmanifest'))",cwd=directory)


def activate(target):
    pending=APP/'.next'
    pending.unlink(missing_ok=True)
    pending.symlink_to(target)
    pending.replace(LINK)
    subprocess.run(['/usr/bin/systemctl','restart','couponly.service'],check=True)


def healthy(revision):
    host=os.environ['HOST']
    for _ in range(20):
        try:
            with urllib.request.urlopen(f'http://{host}:8737/health',timeout=1) as response:
                if json.load(response).get('version') == revision:
                    return True
        except (OSError,ValueError):
            pass
        time.sleep(.5)
    return False


def main():
    if not REPO.exists():
        worker('/usr/bin/git','init','--bare','--quiet',str(REPO))
    git('fetch','--quiet','--no-tags','--depth=1',SOURCE,'+refs/heads/main:'+REF)
    revision=git('rev-parse','--verify',REF+'^{commit}').decode().strip()
    if not re.fullmatch('[a-f0-9]{40}',revision):
        raise ValueError('Invalid revision')
    previous=LINK.resolve(strict=True)
    target=RELEASES/revision
    if previous==target:
        return
    staging=RELEASES/'.building'
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir()
    extract(revision,staging)
    if target.exists():
        shutil.rmtree(target)
    staging.rename(target)
    try:
        activate(target)
        if not healthy(revision):
            raise RuntimeError('Release health check failed')
    except Exception:
        activate(previous)
        raise
    print('Deployed main',revision)
    for old in RELEASES.iterdir():
        if old not in (target,previous) and re.fullmatch('[a-f0-9]{40}',old.name):
            shutil.rmtree(old)


if __name__=='__main__':
    main()
