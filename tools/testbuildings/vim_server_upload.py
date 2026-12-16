"""Upload dated test-building versions to a VIM Server project, oldest first.

    python vim_server_upload.py <building> [--project NAME] [--dry-run]
    python vim_server_upload.py list <project name or id>
    python vim_server_upload.py get <project name or id> <n> [outfile]
    python vim_server_upload.py set-token     # hidden prompt; stores VIM_SERVER_TOKEN

See VIM_SERVER.md.

building: triplex | walkup. Uploads testbuildings/2027/mtl_<building>_V<n>_<date>.vim
in V order. Each upload becomes the project's next version (v1, v2, ...); the
file name and design date go with it. Then runs a merge so parquet is produced.

The personal access token comes from the VIM_SERVER_TOKEN user environment
variable (or ~/.vim-server-token). It is sent only to the VIM server host,
never to the storage upload URL, and never printed.
"""
import hashlib, json, os, re, sys, glob, time, urllib.request, urllib.error
from urllib.parse import urlparse

HOST = 'https://server-dev.vimaec.com'
OUTDIR = 'C:/Users/Sam-Beast/Architecture/testbuildings/2027'
PREFIX = 'OpenBEP '  # every project on the server starts with this (Sam, 2026-12-16)
NAMES = {'triplex': 'Montreal Triplex (test)', 'walkup': 'Montreal Walk-up (test)'}


def token():
    t = os.environ.get('VIM_SERVER_TOKEN')
    if not t and sys.platform == 'win32':
        import winreg
        try:
            t = winreg.QueryValueEx(winreg.OpenKey(winreg.HKEY_CURRENT_USER, 'Environment'), 'VIM_SERVER_TOKEN')[0]
        except OSError:
            t = None
    if not t:
        p = os.path.expanduser('~/.vim-server-token')
        if os.path.exists(p):
            t = open(p).read()
    if not t:
        sys.exit('No VIM_SERVER_TOKEN set')
    return t.strip()


TOK = None


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    # Never forward the bearer token to a redirect target (e.g. blob storage).
    def redirect_request(self, *a, **k):
        return None


_API = urllib.request.build_opener(_NoRedirect)


def api(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(HOST + path, data=data, method=method, headers={
        'Authorization': 'Bearer ' + TOK, 'Accept': 'application/json',
        **({'Content-Type': 'application/json'} if data else {})})
    try:
        with _API.open(req, timeout=120) as r:
            raw = r.read()
    except urllib.error.HTTPError as e:
        msg = e.read().decode('utf8', 'replace').replace(TOK, '<TOKEN>')[:500]
        raise SystemExit('%s %s -> %d %s' % (method, path, e.code, msg))
    return json.loads(raw) if raw else None


def put_blob(url, path):
    host = urlparse(url).hostname or ''
    if not host.endswith('.blob.core.windows.net') and not host.endswith('vimaec.com'):
        raise SystemExit('Unexpected upload host %s; stopping' % host)
    data = open(path, 'rb').read()
    req = urllib.request.Request(url, data=data, method='PUT', headers={
        'x-ms-blob-type': 'BlockBlob', 'Content-Type': 'application/octet-stream'})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.status


def files_for(b):
    fs = glob.glob('%s/mtl_%s_V*_*.vim' % (OUTDIR, b))
    out = []
    for f in fs:
        m = re.search(r'_V(\d+)_(\d{4}-\d\d-\d\d)\.vim$', f)
        if m:
            out.append((int(m.group(1)), m.group(2), f))
    return sorted(out)


def find_project(key):
    """Project id from an id or a name (with or without the OpenBEP prefix)."""
    if re.fullmatch(r'[0-9a-fA-F-]{36}', key):
        return key
    projs = [p for o in api('GET', '/api/v1/org') for p in api('GET', '/api/v1/org/%s/project' % o['id'])]
    # Exact name first, then with the prefix added, then without it.
    for name in (key, PREFIX + key, key[len(PREFIX):] if key.startswith(PREFIX) else None):
        for p in projs:
            if name and p['name'] == name:
                return p['id']
    raise SystemExit('No project named %r' % key)


def versions(pid):
    h = api('GET', '/api/v1/project/%s/vim' % pid) or {}
    vs = h.get('history') or ([h['latest']] if h.get('latest') else [])
    return sorted(vs, key=lambda x: int(re.sub(r'\D', '', x.get('versionTag') or '0') or 0))


def cmd_list(key):
    pid = find_project(key)
    print('project', pid, HOST + '/projects/' + pid)
    for x in versions(pid):
        print('  %-4s %10d bytes  uploaded %s  %s' % (x.get('versionTag'), x.get('sizeInBytes', 0), x.get('created'), x.get('id')))


def download(blob_id):
    # The API answers with a redirect to a signed storage URL. Read it without
    # following, then fetch that URL with no Authorization header.
    req = urllib.request.Request(HOST + '/api/v1/blob/%s/download' % blob_id,
                                 headers={'Authorization': 'Bearer ' + TOK})
    try:
        with _API.open(req, timeout=120) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        loc = e.headers.get('Location')
        if e.code not in (301, 302, 303, 307, 308) or not loc:
            raise SystemExit('download -> %d' % e.code)
        with urllib.request.urlopen(urllib.request.Request(loc), timeout=600) as r:
            return r.read()


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def server_hashes(pid, sizes):
    """sha256 of each version already on the server whose size matches a local
    file (others cannot match, so they are not downloaded)."""
    out = {}
    for x in versions(pid):
        if x.get('sizeInBytes') in sizes:
            out[sha256(download(x['id']))] = x.get('versionTag')
    return out


def cmd_get(key, n, out=None):
    pid = find_project(key)
    tag = 'v%d' % int(str(n).lstrip('vV'))
    hit = [x for x in versions(pid) if x.get('versionTag') == tag]
    if not hit:
        raise SystemExit('Project has no %s' % tag)
    data = download(hit[0]['id'])
    out = out or '%s_%s.vim' % (pid[:8], tag)
    open(out, 'wb').write(data)
    print(tag, len(data), 'bytes ->', out)


def cmd_set_token():
    """Read the token at a hidden prompt and store it as the user env var.
    It is never echoed, printed or written to a file."""
    import getpass, winreg
    t = getpass.getpass('Paste the VIM server token (hidden), then Enter: ').strip()
    if not t:
        raise SystemExit('Nothing entered; unchanged')
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, 'Environment', 0, winreg.KEY_SET_VALUE) as k:
        winreg.SetValueEx(k, 'VIM_SERVER_TOKEN', 0, winreg.REG_SZ, t)
    print('Saved as user variable VIM_SERVER_TOKEN (%d characters). New terminals will see it.' % len(t))


def main():
    global TOK
    args = sys.argv[1:]
    if args and args[0] == 'set-token':
        return cmd_set_token()
    if args and args[0] in ('list', 'get'):
        TOK = token()
        return cmd_list(args[1]) if args[0] == 'list' else cmd_get(*args[1:4])
    b = args[0]
    name = args[args.index('--project') + 1] if '--project' in args else NAMES[b]
    if not name.startswith(PREFIX):
        name = PREFIX + name
    dry = '--dry-run' in args
    vs = files_for(b)
    for n, d, f in vs:
        print('V%d %s %s %d bytes' % (n, d, os.path.basename(f), os.path.getsize(f)))
    if dry:
        return
    TOK = token()
    orgs = api('GET', '/api/v1/org')
    if len(orgs) != 1:
        raise SystemExit('Expected one organisation, found %d' % len(orgs))
    org = orgs[0]['id']
    # Reuse the project only under its exact (prefixed) name. The unprefixed
    # walk-up pilot is retired, and uploads must never go into it.
    projs = [p for p in api('GET', '/api/v1/org/%s/project' % org) if p['name'] == name]
    if projs:
        pid = projs[0]['id']
        print('Using existing project', name, pid)
    else:
        p = api('POST', '/api/v1/org/%s/project' % org, {'name': name})
        pid = p['id']
        print('Created project', name, pid)
    # Skip any version whose exact file is already on the server, so a re-run
    # never adds duplicates.
    have = server_hashes(pid, {os.path.getsize(f) for _, _, f in vs})
    for n, d, f in vs:
        h = sha256(open(f, 'rb').read())
        if h in have:
            print('V%d already on the server as %s (same sha256); skipped' % (n, have[h]))
            continue
        t = api('POST', '/api/v1/project/%s/vim/upload' % pid)
        st = put_blob(t['uploadUrl'], f)
        s = api('POST', '/api/v1/project/%s/vim/upload/complete' % pid, {
            'blobId': t['blobId'], 'fileName': os.path.basename(f),
            'fileLastModified': d + 'T12:00:00Z'})
        print('V%d -> %s (%s, PUT %d, %d bytes)' % (n, s.get('versionTag'), s.get('name'), st, s.get('sizeInBytes', 0)))
        have[h] = s.get('versionTag')
        time.sleep(2)
    m = api('POST', '/api/v1/project/%s/merge' % pid)
    print('merge:', json.dumps(m)[:300] if m else 'accepted')
    h = api('GET', '/api/v1/project/%s/vim' % pid)
    print('history (newest first):')
    for x in h.get('history') or []:
        print('  ', x.get('versionTag'), x.get('name'), x.get('sizeInBytes'), x.get('created'))
    print('project id', pid)


if __name__ == '__main__':
    main()
