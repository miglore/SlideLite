using System;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly: AssemblyTitle("轻映 SlideLite")]
[assembly: AssemblyDescription("离线演示文稿编辑器")]
[assembly: AssemblyProduct("SlideLite")]
[assembly: AssemblyVersion("1.2.0.0")]
static class Program {
    internal static string root;
    internal static byte[] Resource(string n) {
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(n))
        using(var ms=new MemoryStream()) { stream.CopyTo(ms);return ms.ToArray(); }
    }
    internal static void Unpack(string n,string dir) {
        using(var zip=new ZipArchive(new MemoryStream(Resource(n)),ZipArchiveMode.Read)) {
            foreach(var item in zip.Entries) {
                string path=Path.GetFullPath(Path.Combine(dir,item.FullName));
                if(!path.StartsWith(dir+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                using(var input=item.Open())using(var output=new FileStream(path,FileMode.CreateNew,FileAccess.Write))input.CopyTo(output);
            }
        }
    }
    [STAThread] static void Main(string[] args) {
        try {
            root=Path.Combine(Path.GetTempPath(),"SlideLite-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
            Unpack("engine",root);
            var dlls=new System.Collections.Generic.Dictionary<string,Assembly>();
            AppDomain.CurrentDomain.AssemblyResolve+=(s,e)=>{
                string n=new AssemblyName(e.Name).Name;
                if(n!="Microsoft.Web.WebView2.Core" && n!="Microsoft.Web.WebView2.WinForms")return null;
                lock(dlls){if(!dlls.ContainsKey(n))dlls[n]=Assembly.Load(File.ReadAllBytes(Path.Combine(root,n+".dll")));return dlls[n];}
            };
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Run(args.Length>0?args[0]:null);
        } catch(Exception ex){MessageBox.Show("启动失败。请确认系统具有 .NET Framework 4.8 和 Microsoft Edge WebView2 运行时。\n"+ex.Message,"轻映");}
        finally{try{if(root!=null)Directory.Delete(root,true);}catch{}}
    }
    [MethodImpl(MethodImplOptions.NoInlining)] static void Run(string file) {
        CoreWebView2Environment.SetLoaderDllFolderPath(root);
        Application.Run(new MainWindow(file));
    }
}
sealed class MainWindow:Form {
    WebView2 web=new WebView2();
    string initial,mode,filename;
    readonly string dataDir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SlideLite");
    string ThemePath { get {return Path.Combine(dataDir,"appearance.txt");} }
    MemoryStream incoming;
    bool unsaved,full,busy,ready;
    Rectangle normal;FormWindowState previous;
    const int Max=80*1024*1024;
    public MainWindow(string path) {
        initial=path;Text="轻映   ·   SlideLite";StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;
        var screen=Screen.PrimaryScreen.WorkingArea;
        Size=new Size(Math.Min(1280,screen.Width),Math.Min(830,screen.Height));MinimumSize=new Size(720,510);
        if(screen.Width<=1366)WindowState=FormWindowState.Maximized;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        web.Dock=DockStyle.Fill;Controls.Add(web);
        Shown+=Start;
        FormClosing+=(s,e)=>{
            if(busy||unsaved)e.Cancel=MessageBox.Show(this,busy?"仍在处理文稿，确定退出吗？":"有修改尚未保存，确定退出吗？","轻映",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes;
        };
    }
    async void Start(object sender,EventArgs args){
        try{
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(dataDir,"View"));
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.IsStatusBarEnabled=false;core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;core.Settings.IsGeneralAutofillEnabled=false;
            core.NewWindowRequested+=(s,e)=>e.Handled=true;
            core.DownloadStarting+=(s,e)=>e.Cancel=true;
            core.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
            core.NavigationStarting+=(s,e)=>{if(ready || (e.Uri!="about:blank" && !e.Uri.StartsWith("data:text/html")))e.Cancel=true;};
            core.FrameNavigationStarting+=(s,e)=>e.Cancel=true;
            core.WebMessageReceived+=(s,e)=>{
                string data;try{data=e.TryGetWebMessageAsString();}catch{return;}
                if(data!=null)BeginInvoke(new Action(()=>Message(data)));
            };
            string page=System.Text.Encoding.UTF8.GetString(Program.Resource("page"));
            try {
                if(File.Exists(ThemePath) && File.ReadAllText(ThemePath)=="dark")
                    page=page.Replace("<html lang=\"zh-CN\" data-theme=\"light\">","<html lang=\"zh-CN\" data-theme=\"dark\">");
            } catch { /* Fall back to the default when the preference is unavailable. */ }
            core.NavigateToString(page);
            await Task.Delay(12000);
            if(!IsDisposed&&!ready)MessageBox.Show(this,"界面未能载入。请检查 Edge WebView2 运行时是否可用。","轻映");
        }catch(Exception ex){if(!IsDisposed){MessageBox.Show(this,"无法启动界面。需要 Microsoft Edge WebView2 运行时。\n"+ex.Message,"轻映");Close();}}
    }
    void Post(string data){if(!IsDisposed&&!web.IsDisposed)web.CoreWebView2.PostWebMessageAsString(data);}
    void Send(byte[] bytes,string n,bool old){
        if(bytes.Length>Max)throw new InvalidDataException("文件超过 80 MiB。");
        Post("start:"+n);
        for(int i=0;i<bytes.Length;i+=196608)Post("part:"+Convert.ToBase64String(bytes,i,Math.Min(196608,bytes.Length-i)));
        Post(old?"legacy":"open");
    }
    void Fullscreen(bool on){
        if(full==on)return;
        full=on;
        if(on){previous=WindowState;var screen=Screen.FromControl(this);WindowState=FormWindowState.Normal;normal=Bounds;FormBorderStyle=FormBorderStyle.None;Bounds=screen.Bounds;BringToFront();}
        else{FormBorderStyle=FormBorderStyle.Sizable;Bounds=normal;WindowState=previous;}
        web.Focus();
    }
    // Register only this user's two application capabilities. Windows owns UserChoice.
    const string Caps = @"Software\SlideLite\Capabilities";
    [System.Runtime.InteropServices.DllImport("shell32.dll")]
    static extern void SHChangeNotify(uint evt, uint flags, IntPtr first, IntPtr second);
    [System.Runtime.InteropServices.DllImport("shlwapi.dll",ExactSpelling=true,CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
    static extern int AssocQueryStringW(uint flags,uint str,string ext,string verb,System.Text.StringBuilder buffer,ref uint size);
    static bool DefaultFor(string ext) {
        try {
            var buf=new System.Text.StringBuilder(32768);
            uint size=(uint)buf.Capacity;
            return AssocQueryStringW(0,2,ext,"open",buf,ref size)==0 &&
                String.Equals(buf.ToString(),Application.ExecutablePath,StringComparison.OrdinalIgnoreCase);
        } catch {return false;}
    }
    void ReportDefaults() {
        Post("defaults:"+(DefaultFor(".ppt")?"1":"0")+(DefaultFor(".pptx")?"1":"0"));
    }
    static void WriteUser(string path,string key,string value) {
        using(var k=Microsoft.Win32.Registry.CurrentUser.CreateSubKey(path))
            k.SetValue(key,value,Microsoft.Win32.RegistryValueKind.String);
    }
    void RegisterViewer() {
        string exe=Application.ExecutablePath;
        if(MessageBox.Show(this,"将轻映添加到当前用户的 PPT 和 PPTX 打开方式？\n\n"+exe+
           "\n\n请先将程序放在固定位置。接下来请在 Windows 默认应用中为两种格式选择轻映。","设置默认应用",
           MessageBoxButtons.OKCancel,MessageBoxIcon.Information)!=DialogResult.OK)return;
        string cmd="\""+exe+"\" \"%1\"";
        string icon="\""+exe+"\",0";
        WriteUser(Caps,"ApplicationName","轻映 SlideLite");
        WriteUser(Caps,"ApplicationDescription","打开、编辑和打印 PPT 与 PPTX 演示文稿");
        WriteUser(Caps,"ApplicationIcon",icon);
        foreach(string ext in new[]{".ppt",".pptx"}) {
            string id="SlideLite"+ext.ToUpperInvariant();
            string root=@"Software\Classes\"+id;
            WriteUser(root,"","轻映 "+ext.Substring(1).ToUpperInvariant()+" 演示文稿");
            WriteUser(root, "FriendlyAppName","轻映 SlideLite");
            WriteUser(root+@"\DefaultIcon","",icon);
            WriteUser(root+@"\shell\open\command","",cmd);
            WriteUser(Caps+@"\FileAssociations",ext,id);
            using(var key=Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Classes\"+ext+@"\OpenWithProgids"))
                key.SetValue(id,new byte[0],Microsoft.Win32.RegistryValueKind.None);
        }
        WriteUser(@"Software\RegisteredApplications","SlideLite",Caps);
        SHChangeNotify(0x08000000,0,IntPtr.Zero,IntPtr.Zero);
        try {
            var build=Microsoft.Win32.Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows NT\CurrentVersion","CurrentBuildNumber","0");
            int num; Int32.TryParse(Convert.ToString(build),out num);
            Process.Start(new ProcessStartInfo(num>=22000?"ms-settings:defaultapps?registeredAppUser=SlideLite":"ms-settings:defaultapps"){UseShellExecute=true});
        } catch {
            Process.Start(new ProcessStartInfo("ms-settings:defaultapps"){UseShellExecute=true});
        }
    }
    async void Message(string s){
        if(IsDisposed)return;
        try{
            if(s=="dirty"||s=="clean"){unsaved=s=="dirty";return;}
            if(s=="show"||s=="exitshow"){Fullscreen(s=="show");return;}
            if(s=="theme:dark"||s=="theme:light"){
                try { File.WriteAllText(ThemePath,s.Substring(6)); }
                catch { Post("error:主题已切换，但无法记住设置。"); }
                return;
            }
            if(busy)return;
            if(s=="print"){web.CoreWebView2.ShowPrintUI(CoreWebView2PrintDialogKind.Browser);return;}
            if(s=="defaults"){ReportDefaults();return;}
            if(s=="register"){RegisterViewer();ReportDefaults();return;}
            if(s=="ready"&&!ready){
                ready=true;
                if(!String.IsNullOrEmpty(initial)){
                    string ext=Path.GetExtension(initial).ToLowerInvariant();
                    if(ext!=".ppt"&&ext!=".pptx")throw new InvalidDataException("请选择 .ppt 或 .pptx 文件。");
                    if(new FileInfo(initial).Length>Max)throw new InvalidDataException("请选择 80 MiB 以内的文稿。");
                    busy=true;
                    try {
                        Post("loading");
                        string path=initial;
                        var file=await Task.Run(()=>File.ReadAllBytes(path));
                        bool legacy=file.Length>=2 && file[0]==0xd0 && file[1]==0xcf;
                        if(legacy)file=await Task.Run(()=>ConvertOld(file));
                        if(!IsDisposed)Send(file,Path.GetFileName(path),legacy);
                    }finally{busy=false;}
                }return;
            }
            if(s.StartsWith("save:")||s.StartsWith("convert:")){
                if(incoming!=null)incoming.Dispose();
                mode=s.Substring(0,s.IndexOf(':'));filename=Path.GetFileName(s.Substring(mode.Length+1));
                incoming=new MemoryStream();return;
            }
            if(incoming==null)return;
            if(s.StartsWith("part:")){
                var data=Convert.FromBase64String(s.Substring(5));
                if(incoming.Length+data.Length>Max)throw new InvalidDataException("文件过大。");
                incoming.Write(data,0,data.Length);return;
            }
            if(s!="end")return;
            var bytes=incoming.ToArray();incoming.Dispose();incoming=null;busy=true;
            try{
                if(mode=="save")Save(bytes);
                else{
                    var result=await Task.Run(()=>ConvertOld(bytes));
                    if(!IsDisposed)Send(result,filename,true);
                }
            }finally{busy=false;}
        }catch(Exception ex){
            if(incoming!=null)incoming.Dispose();incoming=null;
            if(s=="register")MessageBox.Show(this,"无法完成设置。请右键文稿，从打开方式中选择轻映。\n"+ex.Message,"轻映");
            else Post("error:操作未完成。"+ex.Message);
        }
    }
    byte[] ConvertOld(byte[] bytes){
        string dir=Path.Combine(Program.root,"old-"+Guid.NewGuid().ToString("N"));
        try{
            Directory.CreateDirectory(dir);Program.Unpack("legacy",dir);
            string src=Path.Combine(dir,"source.ppt"),dst=Path.Combine(dir,"result.pptx");
            File.WriteAllBytes(src,bytes);
            var info=new ProcessStartInfo(Path.Combine(dir,"python.exe"),"-I -B -X utf8 -m ppt2pptx source.ppt -o result.pptx"){
                WorkingDirectory=dir,CreateNoWindow=true,UseShellExecute=false
            };
            using(var p=Process.Start(info)){
                if(!p.WaitForExit(90000)){try{p.Kill();p.WaitForExit(2000);}catch{}throw new InvalidDataException("旧版转换超过 90 秒。");}
                if(p.ExitCode!=0||!File.Exists(dst))throw new InvalidDataException("旧版导入失败。请检查文稿是否已加密、损坏或早于 PowerPoint 97。");
            }
            if(new FileInfo(dst).Length>Max)throw new InvalidDataException("转换后文稿过大。");
            return File.ReadAllBytes(dst);
        }finally{try{Directory.Delete(dir,true);}catch{}}
    }
    void Save(byte[] bytes){
        using(var zip=new ZipArchive(new MemoryStream(bytes),ZipArchiveMode.Read)){
            if(zip.GetEntry("ppt/presentation.xml")==null||zip.GetEntry("[Content_Types].xml")==null)throw new InvalidDataException("文稿结构不完整，未写入文件。");
        }
        using(var d=new SaveFileDialog()){
            d.Title="另存一份演示文稿";d.Filter="PowerPoint 演示文稿 (*.pptx)|*.pptx";d.DefaultExt="pptx";
            d.FileName=Path.GetFileNameWithoutExtension(filename)+"-副本.pptx";
            d.AddExtension=true;d.OverwritePrompt=true;d.RestoreDirectory=true;
            if(d.ShowDialog(this)!=DialogResult.OK){Post("cancel");return;}
            if(!String.Equals(Path.GetExtension(d.FileName),".pptx",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("只能保存为 .pptx。");
            string tmp=Path.Combine(Path.GetDirectoryName(d.FileName),".sl-"+Guid.NewGuid().ToString("N")+".tmp");
            try{
                using(var f=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write)){f.Write(bytes,0,bytes.Length);f.Flush(true);}
                if(File.Exists(d.FileName))File.Replace(tmp,d.FileName,null);else File.Move(tmp,d.FileName);
                unsaved=false;Post("saved:"+Path.GetFileName(d.FileName));
            }finally{try{if(File.Exists(tmp))File.Delete(tmp);}catch{}}
        }
    }
}
