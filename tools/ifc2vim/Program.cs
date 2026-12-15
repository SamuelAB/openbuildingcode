// Builds a .vim from the JSON that ifc2json.py dumps out of an IFC (no Revit needed).
// Follows vimaec/vim-format's samples/Vim.Gltf.Converter/GltfToVimStore.cs.
using System.Globalization;
using System.Text.Json;
using Vim.Format;
using Vim.Format.ObjectModel;
using Vim.Math3d;
using Vim.G3d;

class IfcToVimStore : ObjectModelStore
{
    const float M2Ft = 3.280839895f;
    static readonly Dictionary<string, (long id, string bic, string name)> Cats = new()
    {
        ["IfcWall"] = (-2000011, "OST_Walls", "Walls"),
        ["IfcSlab"] = (-2000032, "OST_Floors", "Floors"),
        ["IfcSlab.ROOF"] = (-2000035, "OST_Roofs", "Roofs"),
        ["IfcWindow"] = (-2000014, "OST_Windows", "Windows"),
        ["IfcDoor"] = (-2000023, "OST_Doors", "Doors"),
        ["IfcStair"] = (-2000120, "OST_Stairs", "Stairs"),
        ["IfcStairFlight"] = (-2000120, "OST_Stairs", "Stairs"),
        ["IfcRailing"] = (-2000126, "OST_StairsRailing", "Railings"),
        ["IfcSensor"] = (-2008085, "OST_FireAlarmDevices", "Fire Alarm Devices"),
        ["IfcSpace"] = (-2000160, "OST_Rooms", "Rooms"),
    };

    readonly DisplayUnit _unit;
    readonly BimDocument _doc;
    readonly Dictionary<long, Category> _cats = new();
    readonly Dictionary<string, FamilyType> _types = new();
    readonly Dictionary<string, Level> _levels = new();
    readonly Dictionary<string, Room> _rooms = new();
    readonly Dictionary<string, int> _materials = new();
    long _nextId = 100000;

    public IfcToVimStore(JsonElement root, string sourcePath)
    {
        _unit = ObjectModelBuilder.DisplayUnitBuilder.Add(DisplayUnit.Empty).Entity;
        var projCat = Cat("IfcProject", (VimConstants.SyntheticCategoryId, "OST_ProjectInformation", "Project Information"));
        _doc = ObjectModelBuilder.BimDocumentBuilder.Add(new BimDocument
        {
            Title = Path.GetFileNameWithoutExtension(sourcePath),
            Name = Path.GetFileName(sourcePath),
            PathName = sourcePath,
        }).Entity;
        var docEl = ObjectModelBuilder.ElementBuilder.Add(_doc.CreateParameterHolderElement()).Entity;
        docEl._Category.Index = projCat.Index;
        docEl._BimDocument.Index = _doc.Index;
        _doc._Element.Index = docEl.Index;
        Param(docEl, "Source", "Source file", Path.GetFileName(sourcePath));
        Param(docEl, "Source", "Project", root.GetProperty("project").GetString());

        foreach (var s in root.GetProperty("storeys").EnumerateArray())
        {
            var elev = s.GetProperty("elevation").GetDouble() * M2Ft;
            var el = NewElement(s.GetProperty("name").GetString(), "IfcBuildingStorey", "", projCat, null, null);
            el.UniqueId = s.GetProperty("guid").GetString();
            _levels[el.UniqueId] = ObjectModelBuilder.LevelBuilder.Add(new Level
            {
                Elevation = elev, ProjectElevation = elev, _Element = { Index = el.Index },
            }).Entity;
        }

        var elements = root.GetProperty("elements").EnumerateArray().ToList();
        // Rooms first so other elements can point at the room they sit in.
        foreach (var e in elements.Where(e => e.GetProperty("ifc").GetString() == "IfcSpace"))
            AddElement(e, isRoom: true);
        foreach (var e in elements.Where(e => e.GetProperty("ifc").GetString() != "IfcSpace"))
            AddElement(e, isRoom: false);
    }

    Category Cat(string key, (long id, string bic, string name) c)
    {
        if (_cats.TryGetValue(c.id, out var cat)) return cat;
        return _cats[c.id] = ObjectModelBuilder.CategoryBuilder.Add(new Category
        {
            Id = c.id, BuiltInCategory = c.bic, Name = c.name, CategoryType = "Model",
        }).Entity;
    }

    Element NewElement(string name, string family, string type, Category cat, Level level, Room room)
        => ObjectModelBuilder.ElementBuilder.Add(new Element
        {
            Id = _nextId++, Name = name, FamilyName = family, Type = type,
            _BimDocument = { Index = _doc.Index }, _Category = { Index = cat.Index },
            _Level = { Index = level?.Index ?? EntityRelation.None },
            _Room = { Index = room?.Index ?? EntityRelation.None },
        }).Entity;

    void Param(Element el, string group, string name, string value)
    {
        var pd = ObjectModelBuilder.ParameterDescriptorBuilder.GetOrAdd(group + "\u001f" + name, _ => new ParameterDescriptor
        {
            Name = name, Group = group, ParameterType = "Text", IsInstance = true,
            _DisplayUnit = { Index = _unit.Index },
        }).Entity;
        ObjectModelBuilder.ParameterBuilder.AddUntracked(new Parameter
        {
            Values = (value ?? "", value ?? ""),
            _ParameterDescriptor = { Index = pd.Index },
            _Element = { Index = el.Index },
        });
    }

    static string Str(JsonElement v) => v.ValueKind switch
    {
        JsonValueKind.String => v.GetString(),
        JsonValueKind.True => "True",
        JsonValueKind.False => "False",
        JsonValueKind.Null => "",
        JsonValueKind.Number => v.GetDouble().ToString("G", CultureInfo.InvariantCulture),
        _ => v.ToString(),
    };

    FamilyType TypeFor(string family, string type, Category cat)
    {
        var key = family + "\u001f" + type;
        if (_types.TryGetValue(key, out var ft)) return ft;
        var famEl = NewElement(family, family, "", cat, null, null);
        famEl.Id = VimConstants.SyntheticElementId;
        var fam = ObjectModelBuilder.FamilyBuilder.Add(new Family { _Element = { Index = famEl.Index } }).Entity;
        var typeEl = NewElement(string.IsNullOrEmpty(type) ? family : type, family, type, cat, null, null);
        typeEl.Id = VimConstants.SyntheticElementId;
        return _types[key] = ObjectModelBuilder.FamilyTypeBuilder.Add(new FamilyType
        {
            _Element = { Index = typeEl.Index }, _Family = { Index = fam.Index },
        }).Entity;
    }

    int MaterialFor(string name, JsonElement color)
    {
        if (_materials.TryGetValue(name, out var idx)) return idx;
        var c = color.EnumerateArray().Select(x => x.GetDouble()).ToArray();
        var cat = Cat("Materials", (-2000700, "OST_Materials", "Materials"));
        var matEl = NewElement(name, "Material", "", cat, null, null);
        matEl.Id = VimConstants.SyntheticElementId;
        var mat = ObjectModelBuilder.MaterialBuilder.Add(new Material
        {
            Name = name, Color_X = c[0], Color_Y = c[1], Color_Z = c[2], Transparency = c[3],
            _Element = { Index = matEl.Index },
        }).Entity;
        return _materials[name] = mat.Index;
    }

    void AddElement(JsonElement e, bool isRoom)
    {
        var ifc = e.GetProperty("ifc").GetString();
        var pre = e.GetProperty("predefined").GetString();
        (long id, string bic, string name) catInfo = Cats.TryGetValue(ifc + "." + pre, out var ci) ? ci
            : Cats.TryGetValue(ifc, out ci) ? ci : (id: -2000151L, bic: "OST_GenericModel", name: "Generic Models");
        var cat = Cat(ifc, catInfo);
        var storey = e.GetProperty("storey");
        var level = storey.ValueKind == JsonValueKind.String && _levels.TryGetValue(storey.GetString(), out var lv) ? lv : null;
        var space = e.GetProperty("space");
        var room = space.ValueKind == JsonValueKind.String && _rooms.TryGetValue(space.GetString(), out var rm) ? rm : null;

        var name = e.GetProperty("name").GetString();
        var longName = e.GetProperty("longName").GetString();
        var type = e.GetProperty("type").GetString();
        var el = NewElement(isRoom && longName != "" ? longName : name, ifc, type, cat, level, room);
        el.UniqueId = e.GetProperty("guid").GetString();

        Param(el, "IFC", "IfcGUID", el.UniqueId);
        Param(el, "IFC", "IFC Class", ifc);
        if (pre != "") Param(el, "IFC", "PredefinedType", pre);
        if (longName != "") Param(el, "IFC", "LongName", longName);
        Param(el, "IFC", "Name", name);
        foreach (var p in e.GetProperty("props").EnumerateObject())
        {
            var dot = p.Name.IndexOf('.');
            Param(el, p.Name[..dot], p.Name[(dot + 1)..], Str(p.Value));
        }

        if (isRoom)
            _rooms[el.UniqueId] = ObjectModelBuilder.RoomBuilder.Add(new Room
            {
                Number = name, _Element = { Index = el.Index },
                _UpperLimit = { Index = level?.Index ?? EntityRelation.None },
            }).Entity;
        else
            ObjectModelBuilder.FamilyInstanceBuilder.Add(new FamilyInstance
            {
                _Element = { Index = el.Index }, _FamilyType = { Index = TypeFor(ifc, type, cat).Index },
            });

        var verts = e.GetProperty("verts").EnumerateArray().Select(v => (float)v.GetDouble() * M2Ft).ToArray();
        var faces = e.GetProperty("faces").EnumerateArray().Select(v => v.GetInt32()).ToList();
        if (faces.Count == 0) return;

        var vs = new List<Vector3>();
        var min = new Vector3(float.MaxValue); var max = new Vector3(float.MinValue);
        for (var i = 0; i < verts.Length; i += 3)
        {
            var v = new Vector3(verts[i], verts[i + 1], verts[i + 2]);
            vs.Add(v); min = min.Min(v); max = max.Max(v);
        }
        var c = (min + max) * 0.5f;
        el.Location_X = c.X; el.Location_Y = c.Y; el.Location_Z = c.Z;

        var mat = MaterialFor(catInfo.name, e.GetProperty("color"));
        var meshIndex = Meshes.Count;
        Meshes.Add(new DocumentBuilder.Mesh(vs, faces, Enumerable.Repeat(mat, faces.Count / 3).ToList()));
        Instances.Add(new DocumentBuilder.Instance
        {
            Transform = Matrix4x4.Identity, MeshIndex = meshIndex, ParentIndex = -1,
            InstanceFlags = isRoom ? InstanceFlags.Hidden : InstanceFlags.None,
        });
        ObjectModelBuilder.NodeBuilder.Add(new Node { _Element = { Index = el.Index } });
    }

    static void Main(string[] args)
    {
        if (args[0] == "--verify")
        {
            var scene = Vim.VimScene.LoadVim(args[1]);
            var dm = scene.DocumentModel;
            try { dm.Validate(); Console.WriteLine("Validate(): OK"); }
            catch (Exception ex) { Console.WriteLine("Validate(): " + ex.Message); }
            Console.WriteLine($"nodes {scene.Nodes.Count} meshes {scene.Meshes.Count} elements {dm.NumElement} " +
                              $"levels {dm.NumLevel} rooms {dm.NumRoom} params {dm.NumParameter} categories {dm.NumCategory}");
            for (var i = 0; i < dm.NumElement; i++)
            {
                var el = dm.GetElement(i);
                if (el.Name == "Smoke alarm" || el.Name?.StartsWith("Bedroom 1") == true || el.Name == "Main stair")
                    Console.WriteLine($"  {el.Name} | {el.Category?.Name} | level {el.Level?.Element?.Name} | room {el.Room?.Element?.Name}");
            }
            var pds = Enumerable.Range(0, dm.NumParameterDescriptor).Select(dm.GetParameterDescriptor)
                .Select(p => p.Group).Distinct();
            Console.WriteLine("param groups: " + string.Join(", ", pds));
            return;
        }
        using var json = JsonDocument.Parse(File.ReadAllText(args[0]));
        var store = new IfcToVimStore(json.RootElement, args[2]);
        store.ToDocumentBuilder("SampleHouse IFC to VIM (vim-format 1.8.5)", "v1.0.0").Write(args[1]);
        Console.WriteLine($"Wrote {args[1]}: {store.Instances.Count} instances, {store.Meshes.Count} meshes, " +
                          $"{store.ObjectModelBuilder.ElementBuilder.Entities.Count()} elements");
    }
}
