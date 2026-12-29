import hashlib,zipfile,urllib.request
from pathlib import Path
sources = [('python.zip', 'https://www.python.org/ftp/python/3.13.12/python-3.13.12-embed-amd64.zip', '76f238f606250c87c6beac75dccd35ee99070a13490555936abb6cb64ecce3d0'), ('microsoft.netframework.referenceassemblies.net48.zip', 'https://api.nuget.org/v3-flatcontainer/microsoft.netframework.referenceassemblies.net48/1.0.3/microsoft.netframework.referenceassemblies.net48.1.0.3.nupkg', '8a7e348538e7eb91351696911689f49e3d4f63f8bab517432bbe159b8b1104a2'), ('microsoft.web.webview2.zip', 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg', 'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74')]
for name,url,sha in sources:
 p=Path(name)
 if not p.exists():
  print('Download',name)
  urllib.request.urlretrieve(url,p)
 if hashlib.sha256(p.read_bytes()).hexdigest()!=sha:raise ValueError('checksum mismatch: '+name)
 with zipfile.ZipFile(p) as z:z.extractall('pywin' if name=='python.zip' else name[:-4])
