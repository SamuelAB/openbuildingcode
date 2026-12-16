// Convert an IFC file to VIM with the installed VIM IFC converter's library (no GUI).
// Usage: ifc2vim <in.ifc> <out.vim>
// Needs the VIM IFC app installed (it uses that app's licence; nothing here contains one). Relative paths resolve against OBC_CWD if set.
// Build: dotnet build -c Release tools/ifc/ifc2vim   Run: dotnet tools/ifc/ifc2vim/bin/Release/net8.0/ifc2vim.dll in.ifc out.vim
// The converter drops IFC space boundaries; run tools/ifc/vim_room_links.js on its output to put window and door rooms back.
using System; using System.IO; using System.Linq; using System.Reflection; using System.Threading;
var dir = @"C:\Program Files\VIM\VIM IFC";
Environment.SetEnvironmentVariable("PATH", dir + ";" + Environment.GetEnvironmentVariable("PATH"));
Directory.SetCurrentDirectory(dir);
AppDomain.CurrentDomain.AssemblyResolve += (s,e)=>{ var p=Path.Combine(dir,new AssemblyName(e.Name).Name+".dll"); return File.Exists(p)?Assembly.LoadFrom(p):null; };
var lib = Assembly.LoadFrom(Path.Combine(dir,"Vim.Ifc.Oda.Lib.dll"));
var serilog = Assembly.LoadFrom(Path.Combine(dir,"Vim.Util.Logging.Serilog.dll"));
var logger = serilog.GetType("Vim.Util.Logging.Serilog.Log").GetProperty("Instance").GetValue(null);
var opts = Activator.CreateInstance(lib.GetType("Vim.Ifc.Oda.Lib.IfcConvertOptions"));
var export = lib.GetType("Vim.Ifc.Oda.Lib.IfcToVimStore").GetMethod("Export");
var inp = Path.GetFullPath(args[0], Environment.GetEnvironmentVariable("OBC_CWD") ?? "."); var outp = Path.GetFullPath(args[1], Environment.GetEnvironmentVariable("OBC_CWD") ?? ".");
try { export.Invoke(null, new object[]{ inp, outp, opts, logger, CancellationToken.None }); }
catch (TargetInvocationException ex) { Console.Error.WriteLine(ex.InnerException); return 1; }
Console.WriteLine(File.Exists(outp) ? $"wrote {outp} ({new FileInfo(outp).Length} bytes)" : "no output");
return 0;
