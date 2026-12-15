# Outside sources and their licences

Everything not listed here is ours, under the licences in [LICENSE](LICENSE).

## Building codes and standards

- **National Model Codes** (National Building Code and the other national codes, 2015, 2020, 2025): © His Majesty the King in Right of Canada, as represented by the National Research Council of Canada. We use article numbers, titles, word counts and the list of referenced standards to identify provisions, and link the free official PDFs. No code text is republished; the Clear Code rewrite is in our own words.
- **Provincial and city codes** (Alberta, British Columbia, Quebec, Ontario, Vancouver and the others in `data/diffs` and `data/amendments`): owned by their governments or by the National Research Council. We publish only article numbers, titles, counts and links. Ontario's Amendment Document is supplied for non-commercial use: only its provision numbers are listed, never its text.
- **Referenced standards** (CSA Group, ULC, ASTM, NFPA and others): only titles, designations and public prices are listed in `data/standards.json`.
- **Municipal by-laws** (`data/local-bylaws.json`, `data/local-rules`, `data/zoning/zones`): summarised in our own words with links to each town's official text, which governs.

## Data

- `data/municipalities.json`: place names and locations from [GeoNames](https://www.geonames.org), CC BY 4.0.
- `data/census/csd-population-2021.csv` and populations in `data/municipalities.json`: Statistics Canada, 2021 Census of Population, [Statistics Canada Open Licence](https://www.statcan.gc.ca/en/reference/licence).
- `data/boundaries.json`: Statistics Canada census subdivision boundaries 2016, Statistics Canada Open Licence, via [geoBoundaries](https://www.geoboundaries.org) (CC BY 4.0).
- `data/map-canada.json`: [Natural Earth](https://www.naturalearthdata.com), public domain.
- `data/openbep/openbep-parameters.csv` and `openbep-families.csv`: copied from [OpenBEP](https://github.com/SamuelAB/openbep).
- `assets/flags`: Wikimedia Commons files recorded as public domain.

## Software

- `assets/vendor/ifc-view.js`: [three.js](https://github.com/mrdoob/three.js) (MIT) and [web-ifc](https://github.com/ThatOpen/engine_web-ifc) (MPL-2.0, unmodified); `assets/vendor/web-ifc.wasm`: web-ifc (MPL-2.0).
- `assets/vendor/vim-web.js`: [vim-web](https://github.com/vimaec/vim-web) (MIT, VIMaec LLC) with three.js (MIT).
- `assets/vendor/vim-format.js`: [vim-format](https://github.com/vimaec/vim-format) (MIT, VIMBuild LLC) and [pako](https://github.com/nodeca/pako) (MIT and Zlib).
- `assets/fonts`: Archivo and IBM Plex, SIL Open Font License 1.1 (licence files beside the fonts).

## Sample building pictures

- `data/examples/thumbs/duplex.png`, `clinic.png`: renders of [buildingSMART community sample files](https://github.com/buildingsmart-community/Community-Sample-Test-Files), CC BY 4.0.
- `data/examples/thumbs/wolford.png`: render of Autodesk's Wolford Residence sample, as published in VIM's open source repository, [CC BY-NC-SA 3.0](https://www.autodesk.com/company/creative-commons) (non-commercial, credit Autodesk).
- The models themselves are not stored here: the house checker loads them from their owners. Canada Mortgage and Housing Corporation catalogue designs are fetched by the visitor's browser after the visitor accepts CMHC's terms; no CMHC file is stored.
