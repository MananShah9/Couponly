#!/usr/bin/env python3
import argparse
import base64
import contextlib
import ipaddress
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sqlite3
import ssl
import subprocess
import threading
from urllib.parse import urlsplit
import router_ai

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / 'public'
LIMIT = 4_000_000
AI_SLOTS = threading.BoundedSemaphore(2)


def release_info(root):
    # git archive expands public/release.txt before the Pi extracts the release.
    version_file=root/'VERSION'
    deployed=version_file.read_text().strip() if version_file.is_file() else ''
    stamp=root/'public'/'release.txt'
    info=stamp.read_text().strip() if stamp.is_file() else ''
    if not deployed and (root/'.git').exists():
        try:
            info=subprocess.check_output(
                ['git','show','-s','--format=%H %cI','HEAD'],cwd=root,
                text=True,stderr=subprocess.DEVNULL,timeout=2).strip()
        except (OSError,subprocess.SubprocessError):
            pass
    match=re.fullmatch(r'([a-f0-9]{40}) (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d)',info)
    if match and (not deployed or deployed==match[1]):
        return match[1],match[2]
    # A missing or mismatched timestamp must never be attributed to a release.
    return (deployed if re.fullmatch('[a-f0-9]{40}',deployed) else 'local'),''


VERSION,COMMITTED_AT=release_info(ROOT)


def bundle():
    html=(PUBLIC/'index.html').read_text()
    html=html.replace('@@version@@',VERSION).replace('@@committed-at@@',COMMITTED_AT)
    font=base64.b64encode((PUBLIC/'dm.woff2').read_bytes()).decode()
    for filename in ('style.css','wallet.svg','logo.svg','icons.js','parser.js','app.js'):
        html=html.replace('<!--'+filename+'-->',(PUBLIC/filename).read_text())
    return html.replace('@@font@@',font).encode()


def initialize(folder):
    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
    db=folder/'wallet.sqlite'
    with contextlib.closing(sqlite3.connect(db)) as con, con:
        con.execute('CREATE TABLE IF NOT EXISTS wallet (id INTEGER PRIMARY KEY, rev INTEGER, payload TEXT)')
        if not con.execute('SELECT 1 FROM wallet').fetchone():
            drafts=folder/'preview.json'
            data=json.loads(drafts.read_text()) if drafts.exists() else dict(coupons=[],brands=[],tags=[])
            con.execute('INSERT INTO wallet VALUES (1,1,?)',(json.dumps(data),))
    return db


def valid(data):
    if not isinstance(data,dict) or set(data)!=set(('brands','tags','coupons')):
        return False
    for name,group in data.items():
        if not isinstance(group,list) or not all(isinstance(o,dict) and isinstance(o.get('id'),str) for o in group):
            return False
        if len({o['id'] for o in group})!=len(group):
            return False
        for o in group:
            if name!='coupons' and not isinstance(o.get('name'),str):
                return False
            if name!='tags' and not isinstance(o.get('tags'),list):
                return False
    brands={o['id'] for o in data['brands']}
    return all(c.get('brand') in brands and isinstance(c.get('code'),str) and isinstance(c.get('value'),str) for c in data['coupons'])


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def respond(self,status,data,mime='application/json',cache='no-store',extra=None):
        if isinstance(data,dict):
            data=json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control',cache)
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline'; font-src data:; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        for k,v in (extra or {}).items():
            self.send_header(k,v)
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def handle_request(self):
        if ipaddress.ip_address(self.client_address[0]) not in self.server.lan:
            return self.respond(403,{})
        # Accept the configured LAN address and local names only. No cross-site API calls.
        if self.headers.get('Host','').split(':')[0].lower() not in self.server.hosts:
            return self.respond(403,{})
        path=urlsplit(self.path).path
        if self.command=='GET':
            if path=='/':
                return self.respond(200,bundle(),'text/html; charset=utf-8','private, no-cache, stale-if-error=2592000')
            if path in ('/sw.js','/logo.svg','/icon-192.png','/icon-512.png','/apple-touch-icon.png','/manifest.webmanifest','/font-license.txt','/icons-license.txt'):
                typ={'.png':'image/png','.js':'application/javascript','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'}
                file=PUBLIC/path[1:]
                return self.respond(200,file.read_bytes(),typ.get(file.suffix,'text/plain'),'no-cache')
            if path=='/health':
                return self.respond(200,dict(ok=True,version=VERSION,committedAt=COMMITTED_AT))
        if path not in ('/api/wallet','/api/analyse'):
            return self.respond(404,{})
        origin=self.headers.get('Origin')
        if origin and urlsplit(origin).netloc!=self.headers.get('Host'):
            return self.respond(403,{})
        if self.command=='GET' and path=='/api/wallet':
            with contextlib.closing(sqlite3.connect(self.server.db)) as con:
                rev,payload=con.execute('SELECT rev,payload FROM wallet WHERE id=1').fetchone()
            cfg=router_ai.config()
            return self.respond(200,dict(rev=rev,wallet=json.loads(payload),ai=cfg['model'] if cfg['key'] else '',version=VERSION))
        if self.headers.get_content_type()!='application/json':
            return self.respond(415,{})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<LIMIT:
                return self.respond(413,{})
            obj=json.loads(self.rfile.read(size))
            if not isinstance(obj,dict):
                raise ValueError()
        except (ValueError,RecursionError):
            return self.respond(400,{})
        if self.command=='PUT' and path=='/api/wallet':
            rev=obj.get('rev')
            if not isinstance(rev,int) or not valid(obj.get('wallet')):
                return self.respond(400,{})
            with contextlib.closing(sqlite3.connect(self.server.db)) as con,con:
                changed=con.execute('UPDATE wallet SET rev=rev+1,payload=? WHERE id=1 AND rev=?',(json.dumps(obj['wallet']),rev)).rowcount
            return self.respond(200,dict(rev=rev+1)) if changed else self.respond(409,{})
        if self.command=='POST' and path=='/api/analyse':
            message=obj.get('message')
            if not isinstance(message,str) or not 1<=len(message)<=30000:
                return self.respond(400,{})
            cfg=router_ai.config()
            if not cfg['key'] or not AI_SLOTS.acquire(False):
                return self.respond(503,{})
            try:
                rows=router_ai.analyse(cfg,message)
            except Exception:
                return self.respond(502,{})
            finally:
                AI_SLOTS.release()
            return self.respond(200,dict(rows=rows))
        self.respond(405,{})

    do_GET=do_PUT=do_POST=handle_request


class WalletServer(ThreadingHTTPServer):
    def __init__(self, host, port, lan, db, hostname=None):
        self.db = db
        self.lan = ipaddress.ip_network(lan, strict=False)
        self.hosts = {host, 'localhost' if host == '127.0.0.1' else 'dietpi.local'}
        if hostname:
            self.hosts.add(hostname.lower())
        super().__init__((host, port), Handler)


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--host',default='127.0.0.1')
    args.add_argument('--port',type=int,default=8737)
    args.add_argument('--data',type=Path,default=ROOT/'data')
    args.add_argument('--lan',default='127.0.0.0/8',help='Only allow clients on this IPv4 subnet')
    opts=args.parse_args()
    db=initialize(opts.data)
    with contextlib.ExitStack() as servers:
        http = servers.enter_context(WalletServer(opts.host, opts.port, opts.lan, db))
        certificate = os.environ.get('COUPONLY_TLS_CERT')
        if certificate:
            key = os.environ['COUPONLY_TLS_KEY']
            port = int(os.environ.get('COUPONLY_TLS_PORT', '8743'))
            hostname = os.environ.get('COUPONLY_TLS_HOST')
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            tls.load_cert_chain(certificate, key)
            https = servers.enter_context(WalletServer(opts.host, port, opts.lan, db, hostname))
            https.socket = tls.wrap_socket(https.socket, server_side=True, do_handshake_on_connect=False)
            threading.Thread(target=https.serve_forever, daemon=True).start()
            print('Couponly HTTPS listening on', https.server_address, flush=True)
        print('Couponly HTTP listening on', http.server_address, flush=True)
        http.serve_forever()
