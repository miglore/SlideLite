import hashlib,html,base64,glob,re
from pathlib import Path as P
enc=lambda b:base64.b64encode(b).decode()
lib=P('pptxjs/dist/pptxjs.umd.js').read_text().split('//# sourceMappingURL')[0].replace('"New text"','"双击编辑文本"')
app=P('app.js').read_text().replace('@BLANK@',enc(P('blank.pptx').read_bytes())).replace('@SAMPLE@',enc(P('sample.pptx').read_bytes()))
for key in ('report','proposal'):
 app=app.replace('@'+key.upper()+'@',enc(P('assets/'+key+'.pptx').read_bytes()))
hashes=' '.join("'sha256-"+enc(hashlib.sha256(k.encode()).digest())+"'" for k in [lib,app])
notice=''
for title,path in [('PPTXjs 2.0.0 (Chinese interface adaptation)','pptxjs/LICENSE'),('fflate','fflate.license'),('ppt2pptx 0.4.2','ppt2/*dist-info/licenses/LICENSE'),('Microsoft WebView2 SDK','microsoft.web.webview2/LICENSE.txt'),('Microsoft WebView2 Notices','microsoft.web.webview2/NOTICE.txt'),('Python 3.13.12 embedded distribution','pywin/LICENSE.txt')]:
 notice+=title+'\n'+P(glob.glob(path)[0]).read_text(errors='replace')+'\n\n'
page=P('ui.html').read_text()
for key in ('sample','report','proposal'):
 page=page.replace('@'+key.upper()+'_IMG@','data:image/webp;base64,'+enc(P('assets/'+key+'.webp').read_bytes()))
style='\n'.join(P(f).read_text() for f in ('app.css','editor.css','print.css'))
page=page.replace('@STYLE@',style).replace('@LOGO@','data:image/png;base64,'+enc(P('assets/logo.png').read_bytes()))
page=page.replace('@GLYPHS@',P('assets/glyphs.svg').read_text()).replace('@SKY@',P('assets/sky.svg').read_text())
page=re.sub(r'@i-([a-z]+)@',r'<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-\1"/></svg>',page)
page=page.replace('@HASH@',hashes).replace('@NOTICE@',html.escape(notice)).replace('@LIB@',lib).replace('@APP@',app)
if len(page.encode())>=2_000_000:raise ValueError('Page too large for WebView2 NavigateToString')
P('page.html').write_text(page)
print(len(page.encode()))
