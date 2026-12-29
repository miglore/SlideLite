import hashlib,html,base64,glob
from pathlib import Path as P
enc=lambda b:base64.b64encode(b).decode()
lib=P('pptxjs/dist/pptxjs.umd.js').read_text().split('//# sourceMappingURL')[0].replace('"New text"','"双击编辑文本"')
app=P('app.js').read_text().replace('@BLANK@',enc(P('blank.pptx').read_bytes())).replace('@SAMPLE@',enc(P('sample.pptx').read_bytes()))
hashes=' '.join("'sha256-"+enc(hashlib.sha256(k.encode()).digest())+"'" for k in [lib,app])
notice=''
for title,path in [('PPTXjs 2.0.0 (Chinese interface adaptation)','pptxjs/LICENSE'),('fflate','fflate.license'),('ppt2pptx 0.4.2','ppt2/*dist-info/licenses/LICENSE'),('Microsoft WebView2 SDK','microsoft.web.webview2/LICENSE.txt'),('Microsoft WebView2 Notices','microsoft.web.webview2/NOTICE.txt'),('Python 3.13.12 embedded distribution','pywin/LICENSE.txt')]:
 notice+=title+'\n'+P(glob.glob(path)[0]).read_text(errors='replace')+'\n\n'
page=P('ui.html').read_text().replace('@HASH@',hashes).replace('@NOTICE@',html.escape(notice)).replace('@LIB@',lib).replace('@APP@',app)
P('page.html').write_text(page)
print(len(page.encode()))
