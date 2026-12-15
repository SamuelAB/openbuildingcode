// Proof that the site's JavaScript checks run unchanged inside .NET (the base for a VIM plugin and a Revit add-in).
//   dotnet run -- test                  runs tools/test_proof_tools.js, test_travel.js, test_smokealarm.js and test_moisture.js (the same hand checks Node runs) inside Jint
//   dotnet run -- rate assembly.json    Appendix D rating of one assembly (JSON in, JSON out)
//   dotnet run -- face face.json        spatial separation check of one exposing building face
using OpenBuildingCode;

var root = FindRoot(AppContext.BaseDirectory) ?? FindRoot(Directory.GetCurrentDirectory())
    ?? throw new Exception("Run from inside the building-code-canada repository.");
var js = new ObcScripts();
var cmd = args.Length > 0 ? args[0] : "test";
try
{
    switch (cmd)
    {
        case "test":
            js.RunFile(Path.Combine(root, "tools", "test_proof_tools.js"));
            js.RunFile(Path.Combine(root, "tools", "test_travel.js"));
            js.RunFile(Path.Combine(root, "tools", "test_smokealarm.js"));
            js.RunFile(Path.Combine(root, "tools", "test_moisture.js"));
            Console.WriteLine("Jint " + typeof(Jint.Engine).Assembly.GetName().Version + " on .NET " + Environment.Version + ": same checks, same results.");
            return 0;
        case "rate":
            Console.WriteLine(js.CallJson(Path.Combine(root, "assets", "firerating.js"), "rate", File.ReadAllText(args[1])));
            return 0;
        case "face":
            Console.WriteLine(js.CallJson(Path.Combine(root, "assets", "spatial.js"), "checkFace", File.ReadAllText(args[1]), args.Length > 2 ? args[2] : "{}"));
            return 0;
        default:
            Console.Error.WriteLine("Commands: test | rate assembly.json | face face.json [options-json]");
            return 2;
    }
}
catch (Exception e)
{
    Console.Error.WriteLine(e.Message);
    return 1;
}

static string? FindRoot(string dir)
{
    for (var d = new DirectoryInfo(dir); d != null; d = d.Parent)
        if (File.Exists(Path.Combine(d.FullName, "assets", "spatial.js"))) return d.FullName;
    return null;
}
