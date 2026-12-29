$ErrorActionPreference='Stop'
Add-Type -Path "$PSHOME/Microsoft.CodeAnalysis.dll"
Add-Type -Path "$PSHOME/Microsoft.CodeAnalysis.CSharp.dll"
$framework="$pwd/microsoft.netframework.referenceassemblies.net48/build/.NETFramework/v4.8"
$wv="$pwd/microsoft.web.webview2/lib/net462"
$refs=[System.Collections.Generic.List[Microsoft.CodeAnalysis.MetadataReference]]::new()
foreach($lib in @('mscorlib','System','System.Core','System.IO.Compression','System.Drawing','System.Windows.Forms','System.Xml')){
 $refs.Add([Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile("$framework/$lib.dll"))
}
foreach($lib in @('Core','WinForms')){
 $refs.Add([Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile("$wv/Microsoft.Web.WebView2.$lib.dll"))
}
$src=[Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText([IO.File]::ReadAllText("$pwd/Shell.cs"))
$opt=[Microsoft.CodeAnalysis.CSharp.CSharpCompilationOptions]::new([Microsoft.CodeAnalysis.OutputKind]::WindowsApplication).WithOptimizationLevel([Microsoft.CodeAnalysis.OptimizationLevel]::Release).WithPlatform([Microsoft.CodeAnalysis.Platform]::X64)
$c=[Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create('SlideLite',[Microsoft.CodeAnalysis.SyntaxTree[]]@($src),$refs,$opt)
$res=[System.Collections.Generic.List[Microsoft.CodeAnalysis.ResourceDescription]]::new()
$res.Add([Microsoft.CodeAnalysis.ResourceDescription]::new('page',[Func[IO.Stream]]{return [IO.File]::OpenRead("$pwd/page.html")},$false))
$res.Add([Microsoft.CodeAnalysis.ResourceDescription]::new('engine',[Func[IO.Stream]]{return [IO.File]::OpenRead("$pwd/engine.zip")},$false))
$res.Add([Microsoft.CodeAnalysis.ResourceDescription]::new('legacy',[Func[IO.Stream]]{return [IO.File]::OpenRead("$pwd/legacy.zip")},$false))
$out=[IO.File]::Create("$pwd/SlideLite.exe")
$ico=[IO.File]::OpenRead("$pwd/icon.ico")
$manifest=[IO.File]::OpenRead("$pwd/manifest.xml")
$win=$c.CreateDefaultWin32Resources($true,$false,$manifest,$ico)
$result=$c.Emit($out,$null,$null,$win,$res)
$out.Dispose()
$result.Diagnostics|% { $_.ToString() }
if(!$result.Success){exit 1}
