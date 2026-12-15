using Jint;
using Jint.Native;

namespace OpenBuildingCode;

/// <summary>
/// Loads the site's checks (assets/*.js) into a JavaScript engine running inside .NET (Jint), so a VIM plugin,
/// a Revit add-in or a server uses exactly the same rules and arithmetic as the web pages.
/// Modules are CommonJS-style (module.exports); require() resolves paths relative to the requiring file.
/// </summary>
public sealed class ObcScripts
{
    private readonly Engine _js;
    private readonly Dictionary<string, JsValue> _cache = new();

    public ObcScripts()
    {
        _js = new Engine(o => o.LimitRecursion(512).TimeoutInterval(TimeSpan.FromMinutes(2)));
        _js.SetValue("__log", new Action<string>(Console.WriteLine));
        _js.SetValue("__read", new Func<string, string>(File.ReadAllText));
        _js.SetValue("__resolve", new Func<string, string, string>((from, rel) =>
        {
            var baseDir = string.IsNullOrEmpty(from) ? Directory.GetCurrentDirectory() : Path.GetDirectoryName(from)!;
            var p = Path.GetFullPath(Path.Combine(baseDir, rel));
            return p.EndsWith(".js", StringComparison.OrdinalIgnoreCase) || File.Exists(p) ? p : p + ".js";
        }));
        _js.Execute(@"
          var self = globalThis, window = undefined;
          var console = { log: function () { __log(Array.prototype.map.call(arguments, String).join(' ')); }, error: function () { __log(Array.prototype.map.call(arguments, String).join(' ')); } };
          function __assert(c, m) { if (!c) throw new Error('Assertion failed: ' + (m || '')); }
          __assert.strictEqual = function (a, b, m) { if (a !== b) throw new Error((m || 'strictEqual') + ': got ' + a + ', expected ' + b); };
          __assert.deepStrictEqual = function (a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || 'deepStrictEqual') + ': got ' + JSON.stringify(a)); };
          __assert.ok = __assert;
        ");
    }

    /// <summary>Loads a module file and returns its exports.</summary>
    public JsValue Require(string path, string from = "")
    {
        if (path == "assert") return _js.GetValue("__assert");
        var full = _js.Invoke("__resolve", from, path).AsString();
        if (_cache.TryGetValue(full, out var hit)) return hit;
        var src = File.ReadAllText(full);
        if (src.StartsWith("#!")) src = "//" + src; // shebang line of a Node script
        var wrapper = _js.Evaluate("(function (module, exports, require, __filename) {\n" + src + "\n})");
        var module = _js.Evaluate("({ exports: {} })");
        var req = new Func<string, JsValue>(p => Require(p, full));
        _js.Invoke(wrapper, module, module.AsObject().Get("exports"), JsValue.FromObject(_js, req), full);
        var exports = module.AsObject().Get("exports");
        _cache[full] = exports;
        return exports;
    }

    /// <summary>Calls exports[fn](...args) where every argument is JSON; returns the result as JSON.</summary>
    public string CallJson(string modulePath, string fn, params string[] jsonArgs)
    {
        var m = Require(modulePath);
        var f = m.AsObject().Get(fn);
        var args = jsonArgs.Select(a => _js.Evaluate("(" + a + ")")).ToArray();
        var r = _js.Invoke(f, args);
        return _js.Invoke(_js.Evaluate("JSON.stringify"), r).AsString();
    }

    /// <summary>Runs a whole script file (for example the Node test suite) with require() available.</summary>
    public void RunFile(string path) => Require(path);
}
