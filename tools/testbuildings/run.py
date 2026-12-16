"""Build one test building and check it on both export routes.

  python tools/testbuildings/run.py tools/testbuildings/bungalow.json [--skip-build]

Steps: build.py (Revit), native VIM export, IFC export, ifc2vim, vim_room_links.js, then check_vim.js on the
native VIM and on the IFC VIM. Needs Revit 2020 open with RevitBridge, the VIM exporter add-in, and the
.NET 8 SDK (ifc2vim is built from tools/ifc/ifc2vim on first use). Exit code is 1 if either check misses
something the spec expects.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
BRIDGE = os.path.join(os.path.expanduser('~'), 'Architecture', 'analysis', 'revit.py')
IFC2VIM = os.path.join(REPO, 'tools', 'ifc', 'ifc2vim')
DLL = os.path.join(IFC2VIM, 'bin', 'Release', 'net8.0', 'ifc2vim.dll')

def run(cmd, **kw):
    print('>', ' '.join(os.path.basename(c) if os.path.isabs(c) else c for c in cmd), flush=True)
    r = subprocess.run(cmd, **kw)
    return r.returncode

def bridge(header, script):
    src = header + open(os.path.join(HERE, script), encoding='utf-8').read()
    r = subprocess.run([sys.executable, BRIDGE, '-'], input=src.encode('utf-8'), capture_output=True)
    out = r.stdout.decode('utf-8', 'replace').strip()
    print(out[-600:])
    if r.returncode or 'Exception' in out or 'Error' in out.split('\n')[-1]:
        sys.stderr.write(r.stderr.decode('utf-8', 'replace'))
        sys.exit('%s failed' % script)

spec_path = sys.argv[1]
spec = json.load(open(spec_path, encoding='utf-8'))
rvt = spec['save_as']
folder, name = os.path.dirname(rvt), os.path.splitext(os.path.basename(rvt))[0]
vim = os.path.join(folder, name + '.vim')
ifc = os.path.join(folder, name + '.ifc')
ifc_vim = os.path.join(folder, name + '-ifc.vim')
ifc_rooms = os.path.join(folder, name + '-ifc-rooms.vim')

if '--skip-build' not in sys.argv:
    if run([sys.executable, os.path.join(HERE, 'build.py'), spec_path]): sys.exit('build failed')
bridge('SRC = %r\nDST = %r\n' % (rvt, vim), 'revit_export_vim.py')
bridge('SRC = %r\nDIR = %r\nNAME = %r\n' % (rvt, folder, name + '.ifc'), 'revit_export_ifc.py')
if not os.path.exists(DLL):
    if run(['dotnet', 'build', '-c', 'Release', IFC2VIM]): sys.exit('ifc2vim build failed')
if run(['dotnet', DLL, ifc, ifc_vim], env=dict(os.environ, OBC_CWD=folder)): sys.exit('ifc2vim failed')
if run(['node', os.path.join(REPO, 'tools', 'ifc', 'vim_room_links.js'), ifc, ifc_vim, ifc_rooms]): sys.exit('room links failed')

check = os.path.join(HERE, 'check_vim.js')
codes = [run(['node', check, spec_path, vim, '--route', 'native', '--all']),
         run(['node', check, spec_path, ifc_rooms, '--route', 'ifc', '--all'])]
sys.exit(1 if any(codes) else 0)
