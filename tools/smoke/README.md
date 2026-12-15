# Smoke and escape simulation from a building model

Makes the recorded fires shown on `smoke.html`.

```
python3 tools/make_sample_house_openbep.py                                  # the sample house (IFC)
python3 tools/smoke/ifc2plan.py data/examples/sample-house-openbep.ifc data/smoke/sample-house/plan.json
python3 tools/smoke/run_cfast.py data/smoke/sample-house/plan.json data/smoke/sample-house --cfast /path/to/cfast8_linux
node tools/smoke/summarise.js data/smoke/sample-house
node tools/test_smoke.js
```

| File | What it does |
|---|---|
| `ifc2plan.py` | Reads an IFC model (needs `pip install ifcopenshell`) and writes the rooms, doors, open connections, windows, stairs, smoke alarms and people. Anything missing from the model is filled with a default and listed under `assumed`. |
| `run_cfast.py` | Writes one CFAST input per fire (every room, bedroom doors open and shut), runs CFAST four at a time, and writes `<room>-<open or shut>.json` plus `index.json`. `--redo` runs again only the fires that did not finish; `--only "Kitchen,Storage"` runs some rooms. |
| `summarise.js` | Runs the escape model (`assets/smoke-escape.js`, the same code as the page) on every fire and writes `summary.json`. |
| `make_validation.py` | Builds `data/smoke/validation.json`: a real NIST house fire test beside CFAST's prediction of it. |

## Building CFAST

CFAST is the fire model of the United States National Institute of Standards and Technology. It is in the public domain.

```
git clone --depth 1 https://github.com/firemodels/cfast.git
sudo apt-get install gfortran
# gfortran 13 does not know -std=f2023: in Build/CFAST/makefile change it to -std=f2018
# keep the gnu_linux build at -O0: built with -O1 or -O2 the solver fails to converge
cd cfast/Build/CFAST/gnu_linux && bash make_cfast.sh          # writes cfast8_linux
```

The fires on the site were run with the development version of 14 December 2026 (commit 15ec0f8).

## Why a run can crawl, and what the runner does about it

A fire in a closed room uses up the air. CFAST's solver then takes tiny time steps while the fire hovers at the
oxygen level where flames go out, and a run that should take a minute or two can take hours. Four things in
`run_cfast.py` keep that from happening:

1. Stairs are shafts joined to the halls by openings in walls, not holes in floors.
2. The house leaks to the outside through cracks at windows and under outside doors, as real houses do.
3. A window opens when its glass reaches 300 °C.
4. The fire burns until the oxygen falls to 10% (CFAST's default is 15%). A run that still has not finished after
   four minutes of computer time is run again at 5%, then at 0%, and the value used is written into its results
   and shown on the page.

A run that does not finish at any setting is kept as far as it got and marked `complete: false`. `node tools/test_smoke.js` fails if any published run is incomplete.

## Validation data

`make_validation.py` needs NIST's measurements (`git clone https://github.com/firemodels/exp`, folder
`NIST_Smoke_Alarms`) and the output of CFAST run on `cfast/Validation/NIST_Dunes_2000/NIST_Dunes_2000_SDC02.in`.

## Not done yet

- The VIM copy of the sample house (`sample-house-openbep.vim`) has not been rebuilt since the interior doors were added to the IFC; it needs the .NET 9 SDK (`tools/ifc2vim`).
- Only IFC is read. VIM gives doors with their rooms but no room outlines.
- One design fire for every room. Stairs are fully mixed. No sprinklers. People do not use windows.
