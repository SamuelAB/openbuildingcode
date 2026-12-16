"""Build a test building in Revit from its JSON spec, through RevitBridge.

  python tools/testbuildings/build.py tools/testbuildings/calibrate.json              # Revit 2020 (port 48884)
  python tools/testbuildings/build.py tools/testbuildings/mtl_triplex.json --revit 2027  # Revit 2027 (port 48885)

--revit 2027 swaps in the 2027 metric template and saves to testbuildings/2027/, so the 2020 files stay as they are.

OpenBEP GUIDs come from data/openbep/reference.json, so 'openbep' in a spec means the right GUID.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
BRIDGE = os.path.join(os.path.expanduser('~'), 'Architecture', 'analysis', 'revit.py')

args = sys.argv[1:]
revit = args[args.index('--revit') + 1] if '--revit' in args else '2020'
spec = json.load(open(args[0], encoding='utf-8'))
env = dict(os.environ)
if revit == '2027':
    env['REVITBRIDGE_PORT'] = '48885'
    spec['template'] = 'C:/ProgramData/Autodesk/RVT 2027/Templates/Default_M_ENU.rte'
    def to2027(path):
        d, f = os.path.split(path.replace('\\', '/'))
        return path if d.endswith('/2027') else d + '/2027/' + f
    spec['save_as'] = to2027(spec['save_as'])
    if spec.get('open'): spec['open'] = to2027(spec['open'])
elif revit != '2020':
    sys.exit('--revit must be 2020 or 2027')
ref = json.load(open(os.path.join(REPO, 'data', 'openbep', 'reference.json'), encoding='utf-8'))['params']
guids = {p['name']: ref[p['name']]['guid'] for p in spec['parameters'] if p['guid'] == 'openbep'}
body = open(os.path.join(HERE, 'revit_build.py'), encoding='utf-8').read()
src = 'SPEC = %r\nGUIDS = %r\n' % (spec, guids) + body
r = subprocess.run([sys.executable, BRIDGE, '-'], input=src.encode('utf-8'), capture_output=True, env=env)
sys.stdout.write(r.stdout.decode('utf-8', 'replace')); sys.stderr.write(r.stderr.decode('utf-8', 'replace'))
sys.exit(r.returncode)
