from pathlib import Path as P
from zipfile import ZipFile,ZIP_DEFLATED
with ZipFile('engine.zip','w',ZIP_DEFLATED) as z:
 for f in ['lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll']:
  z.write(P('microsoft.web.webview2')/f,P(f).name)
with ZipFile('legacy.zip','w',ZIP_DEFLATED) as z:
 for f in P('pywin').glob('*'):
  if f.name not in ['python.cat','pythonw.exe']:z.write(f,f.name)
 for f in P('ppt2/ppt2pptx').rglob('*.py'):z.write(f,f.relative_to('ppt2'))
