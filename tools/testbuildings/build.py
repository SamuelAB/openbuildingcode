"""Build a test building in Revit 2020 from its JSON spec, through RevitBridge.

  python tools/testbuildings/build.py tools/testbuildings/calibrate.json

OpenBEP GUIDs come from data/openbep/reference.json, so 'openbep' in a spec means the right GUID.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
BRIDGE = os.path.join(os.path.expanduser('~'), 'Architecture', 'analysis', 'revit.py')

spec = json.load(open(sys.argv[1], encoding='utf-8'))
ref = json.load(open(os.path.join(REPO, 'data', 'openbep', 'reference.json'), encoding='utf-8'))['params']
guids = {p['name']: ref[p['name']]['guid'] for p in spec['parameters'] if p['guid'] == 'openbep'}
body = open(os.path.join(HERE, 'revit_build.py'), encoding='utf-8').read()
src = 'SPEC = %r\nGUIDS = %r\n' % (spec, guids) + body
r = subprocess.run([sys.executable, BRIDGE, '-'], input=src.encode('utf-8'), capture_output=True)
sys.stdout.write(r.stdout.decode('utf-8', 'replace')); sys.stderr.write(r.stderr.decode('utf-8', 'replace'))
sys.exit(r.returncode)
