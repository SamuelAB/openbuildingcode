# IFC to VIM without Revit

Converts an IFC file to a `.vim` file using the open-source
[vim-format](https://github.com/vimaec/vim-format) library (NuGet `Vim.Format` 1.8.5).
No Revit is needed.

Requires Python with IfcOpenShell 0.9 and the .NET 9 SDK.

```
python tools/make_sample_house_openbep.py              # writes data/examples/sample-house-openbep.ifc
python tools/ifc2vim/ifc2json.py data/examples/sample-house-openbep.ifc house.json
dotnet build -c Release tools/ifc2vim/json2vim.csproj
dotnet tools/ifc2vim/bin/Release/net9.0/json2vim.dll house.json data/examples/sample-house-openbep.vim data/examples/sample-house-openbep.ifc
dotnet tools/ifc2vim/bin/Release/net9.0/json2vim.dll --verify data/examples/sample-house-openbep.vim
python tools/ifc2vim/render.py preview.png house.json   # optional matplotlib preview
```

- `ifc2json.py` triangulates every product in world coordinates (metres) and flattens its property sets.
- `json2vim` writes one VIM element per IFC product with Revit-style categories, a Level per storey,
  a Room per IfcSpace, and every property set as a parameter group (OpenBEP, OpenBuildingCode, Pset_*).
  VIM units are feet, Z up.
- `--verify` reloads the file and runs the library's own validation.

The sample house (`sample-house-openbep.ifc`) is a two-storey house with a basement, two stairs with
guards, four bedrooms with egress windows and eight smoke alarms. Every element has an `OpenBEP` pset,
and the elements the checker reads carry `OpenBuildingCode` properties. In check.html it gives
38 pass, 0 fail, 21 not automated, so the decision is "refer".
