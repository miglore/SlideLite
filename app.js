"use strict";
const $=id=>document.getElementById(id), host=window.chrome?.webview, post=s=>host?.postMessage(s);
// Inherit paragraph defaults on a temporary render tree. The package stays untouched.
const fresh=PPTXjs.PptxPackage.prototype.xmlFresh;
PPTXjs.PptxPackage.prototype.xmlFresh=function(path){
 const tree=fresh.call(this,path);
 if(tree && /^ppt\/slides\/[^/]+\.xml$/i.test(path)){
  const stack=[tree];
  while(stack.length){
   const item=stack.pop();
   const def=item['a:pPr']?.['a:defRPr'];
   if(def && item['a:r'])for(const r of [].concat(item['a:r'])){
    const orig=r['a:rPr']||{};
    r['a:rPr']={...def,...orig,attrs:{...def.attrs,...orig.attrs}};
   }
   for(const val of Object.values(item))if(val&&typeof val==='object')stack.push(val)
  }
 }
 return tree
};
let ed,view,name='',dirty=false,working=false,toastTimer,navTimer,parts=[],pendingName;
const limit=80*1024*1024;
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function toast(s,ms=4400){clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,ms)}
function busy(t){working=!!t;$('mask').hidden=!t;$('mask').textContent=t||''}
function icon(id){
 return '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-'+id+'"/></svg>'
}
function theme(dark){
 document.documentElement.dataset.theme=dark?'dark':'light';
 const b=$('mode');b.innerHTML=icon(dark?'sun':'moon');
 b.title=dark?'切换至浅色模式':'切换至深色模式';b.setAttribute('aria-label',b.title)
}
$('mode').onclick=()=>{
 const dark=document.documentElement.dataset.theme!=='dark';
 theme(dark);post('theme:'+(dark?'dark':'light'))
};
function action(b,svg,label){
 b.innerHTML=icon(svg)+(label?'<span>'+label+'</span>':'')
}
function control(el,kind,caption,drop){
 const box=document.createElement('div');
 box.className='picker '+(drop?'select':'color');
 box.title=el.title;
 box.innerHTML=icon(kind)+(caption?'<span>'+caption+'</span>':'')+(drop?icon('chevron'):'');
 el.replaceWith(box);box.appendChild(el)
}
// Mirror the paragraph defaults used by the renderer on the format toolbar.
// Always prefer explicit run values, including false for disabled styles.
function inheritFormat(doc){
 const describe=doc.shapeInfo.bind(doc);
 doc.shapeInfo=(file,shape)=>{
  const info=describe(file,shape);
  const run=info.paragraphs?.[0]?.runs[0];
  if(!run)return info;
  const base=shape.path('p:txBody','a:p','a:pPr','a:defRPr');
  if(!base)return info;
  for(const [key,attr] of [['bold','b'],['italic','i'],['underline','u']]){
   const val=base.attr(attr);
   if(run[key]===undefined&&val!==undefined)
     run[key]=attr==='u'?val!=='none':val==='1'||val==='true'
  }
  const size=Number(base.attr('sz'))/100;
  if(!run.size&&size>0)run.size=size;
  const hex=base.path('a:solidFill','a:srgbClr')?.attr('val');
  if(!run.color&&/^[0-9a-f]{6}$/i.test(hex))run.color='#'+hex;
  return info
 }
}
function localize(e){
 e.thumbsEl.classList.add('pptxjs');e.thumbsEl.setAttribute('data-pptxjs-id',e.viewer.id);
 const c=e.controls;
 const names={undo:'撤销 · Ctrl+Z',redo:'重做 · Ctrl+Y',addText:'插入文本框',addImage:'插入图片',addShape:'插入形状',bold:'加粗 · Ctrl+B',italic:'斜体 · Ctrl+I',underline:'下划线 · Ctrl+U',size:'字号（磅）',color:'文字颜色',align:'文字对齐',fill:'填充颜色',noFill:'无填充',front:'置于顶层',back:'置于底层',dupShape:'复制对象 · Ctrl+D',delShape:'删除对象 · Del',addSlide:'新建幻灯片',dupSlide:'复制本页',upSlide:'本页上移',downSlide:'本页下移',hideSlide:'隐藏本页',delSlide:'删除本页'};
 for(const [k,s] of Object.entries(names)){
  c[k].title=s;c[k].setAttribute('aria-label',s);c[k].dataset.tool=k
 }
 e.toolbarEl.setAttribute('aria-label','编辑工具');
 e.thumbsEl.setAttribute('aria-label','幻灯片缩略图');
 c.exportPptx.parentElement.remove();
 e.root.querySelectorAll('.pptxjs-tb-label').forEach(v=>v.remove());
 for(const [k,s] of Object.entries({undo:'undo',redo:'redo',noFill:'none',front:'front',back:'back',dupShape:'duplicate',delShape:'delete',dupSlide:'duplicate',upSlide:'up',downSlide:'down',hideSlide:'hide',delSlide:'delete'}))action(c[k],s);
 action(c.addText,'text','文本');action(c.addImage,'photo','图片');action(c.addSlide,'add','新建');
 for(const [k,a] of [['addShape','形状 矩形 圆角矩形 椭圆 三角形 菱形 五边形 六边形 星形 右箭头 左箭头 上箭头 下箭头 心形 云朵'],['align','对齐 左对齐 居中 右对齐 两端对齐']]){
  Array.from(c[k].options).forEach((o,i)=>o.textContent=a.split(' ')[i])
 }
 c.size.placeholder='字号';
 c.bold.style.fontWeight='bold';c.italic.style.fontStyle='italic';c.underline.style.textDecoration='underline';
 c.bold.before(c.size);
 control(c.addShape,'shape','形状',true);control(c.align,'align','',true);
 control(c.fill,'fill','',false);control(c.color,'color','',false);
 // Keep the editor's own handlers while grouping page controls with the thumbnails.
 const rail=document.createElement('aside');
 rail.className='rail';
 const panel=document.createElement('div');panel.className='rail-head';
 panel.innerHTML='<strong>幻灯片</strong>';
 const row=c.addSlide.parentElement;row.classList.add('rail-controls');
 panel.append(c.addSlide);
 e.thumbsEl.before(rail);rail.append(panel,e.thumbsEl,row);
 e.thumbsEl.addEventListener('click',()=>e.root.focus({preventScroll:true}));
 e.fileInput.accept='image/png,image/jpeg,image/gif,image/bmp';
 e.root.addEventListener('input',ev=>{if(ev.target.tagName==='TEXTAREA')mark(true)});
 e.stageEl.addEventListener('wheel',ev=>{
  if(!ev.ctrlKey||ev.deltaY===0||ed!==e)return;
  ev.preventDefault();bumpZoom(ev.deltaY<0?1:-1)
 },{passive:false});
}
let canvasObserver;
function syncZoom(){
 if(!ed?.viewer.result)return;
 const scale=Math.round(ed.viewer.scale*100);
 $('zoom').value=scale;$('zoomValue').textContent=scale+'%';
 $('minus').disabled=scale<=10;$('plus').disabled=scale>=250;
}
function setZoom(percent){
 if(!ed||working||view)return;
 ed.commitText();
 const auto=percent==null;
 const scale=auto?'contain':Math.max(10,Math.min(250,percent))/100;
 const area=ed.stageEl;
 const fx=(area.scrollLeft+area.clientWidth/2)/area.scrollWidth;
 const fy=(area.scrollTop+area.clientHeight/2)/area.scrollHeight;
 area.classList.toggle('manual',!auto);
 ed.viewer.setOptions({scale});
 area.scrollLeft=area.scrollWidth*fx-area.clientWidth/2;
 area.scrollTop=area.scrollHeight*fy-area.clientHeight/2;
 ed.positionOverlay();syncZoom();
 $('fit').setAttribute('aria-pressed',String(auto))
}
function bumpZoom(step){if(ed)setZoom(Math.round(ed.viewer.scale*100)+step*10)}
$('zoom').oninput=()=>setZoom(+$('zoom').value);
$('plus').onclick=()=>bumpZoom(1);$('minus').onclick=()=>bumpZoom(-1);
$('fit').onclick=()=>setZoom(null);
function showRail(open){
 if(!ed)return;
 ed.thumbsEl.parentElement.hidden=!open;
 $('side').setAttribute('aria-pressed',String(open));
 $('side').title=open?'收起缩略图':'展开缩略图';
 $('side').setAttribute('aria-label',$('side').title);
 if(open)ed.updateThumbSelection()
}
$('side').onclick=()=>{showRail(ed.thumbsEl.parentElement.hidden);ed.root.focus()};
function stepEditor(delta){
 if(!ed)return;
 ed.goToSlide(ed.currentSlide+delta);ed.root.focus({preventScroll:true})
}
$('prevPage').onclick=()=>stepEditor(-1);$('nextPage').onclick=()=>stepEditor(1);
function syncPages(){
 if(!ed?.document)return;
 const c=ed.controls;const n=ed.document.slideCount,i=ed.currentSlide;
 $('status').textContent='第 '+(i+1)+' / '+n+' 页';
 $('prevPage').disabled=c.upSlide.disabled=i<=0;
 $('nextPage').disabled=c.downSlide.disabled=i>=n-1;
 c.delSlide.disabled=n===1;
 const hidden=ed.thumbsEl.children[i]?.classList.contains('pptxjs-thumb-hidden');
 action(c.hideSlide,hidden?'eye':'hide');
 c.hideSlide.title=hidden?'取消隐藏本页':'隐藏本页';
 c.hideSlide.setAttribute('aria-label',c.hideSlide.title);
 c.hideSlide.classList.toggle('pptxjs-on',!!hidden);
 $('tip').textContent=hidden?'本页已隐藏':dirty?'有修改尚未保存':'双击改字　·　拖动调整'
}
function update(){
 $('filename').textContent=name;$('filename').title=name;
 $('fileDot').hidden=!dirty;
 syncPages();syncZoom()
}
$('backHome').onclick=()=>{
 if(!ed||!okay())return;
 canvasObserver?.disconnect();
 ed.destroy();ed.container.remove();ed=null;name='';
 clearPrint();mark(false);
 $('work').hidden=true;$('home').hidden=false;document.body.classList.remove('editing');
 $('toast').hidden=true;$('choose').focus({preventScroll:true})
};
function mark(d){dirty=d;post(d?'dirty':'clean');update()}
function okay(){return !working&&!view&&(!dirty||confirm('当前修改尚未保存。确定放弃修改并切换文稿吗？'))}
async function load(bytes,filename,legacy=false){
 busy('正在读取文稿…');let candidate,node=document.createElement('div');node.className='mount';node.style.visibility='hidden';$('work').hidden=false;$('home').hidden=true;$('work').append(node);
 try{
  if(bytes.length>limit)throw Error('size');
  candidate=new PPTXjs.PptxEditor(node,{scale:'contain',limits:{maxUncompressedSize:320*1024*1024,maxEntries:18000}});
  localize(candidate);await candidate.load(bytes);if(!candidate.document.slideCount)throw Error('empty');
  inheritFormat(candidate.document);
  if(ed){ed.destroy();ed.container.remove()}
  clearPrint();ed=candidate;name=filename;
  document.body.classList.add('editing');
  canvasObserver?.disconnect();
  canvasObserver=new ResizeObserver(()=>{requestAnimationFrame(()=>{if(ed===candidate){syncZoom();ed.positionOverlay()}})});
  canvasObserver.observe(ed.stageEl);
  showRail(true);$('fit').setAttribute('aria-pressed','true');
  ed.on('selectionchange',syncPages);
  ed.on('change',()=>mark(true));ed.on('slidechange',update);ed.on('error',()=>toast('此对象无法完整编辑，请尝试其他对象。'));
  $('printBtn').hidden=$('save').hidden=$('play').hidden=false;$('legacy').hidden=!legacy;
  ed.viewer.setOptions({scale:'contain'});
  node.style.visibility='';ed.root.focus();mark(false);
  if(legacy)toast('已经转换成可编辑的 PPTX。请核对字体、图片和排版。');
 }catch(err){console.warn(err);candidate?.destroy();node.remove();if(!ed){$('home').hidden=false;$('work').hidden=true}
 toast(err.message==='size'?'文件超过 80 MiB。':'无法打开，请检查文件是否已损坏、加密或格式不受支持。')}
 finally{busy()}
}
function sendBytes(tag,bytes,filename){
 post(tag+':'+filename.replace(/[\/:*?"<>|\x00-\x1f]/g,'_').slice(0,135));
 for(let i=0;i<bytes.length;i+=196608){
  let s='';for(let j=i;j<Math.min(i+196608,bytes.length);j+=16384)s+=String.fromCharCode(...bytes.subarray(j,j+16384));
  post('part:'+btoa(s))
 }
 post('end')
}
async function read(bytes,n){
 if(bytes[0]===80&&bytes[1]===75)return load(bytes,n);
 if(bytes[0]===208&&bytes[1]===207&&host){busy('正在本机转换旧版 PPT…');sendBytes('convert',bytes,n);return}
 busy();toast('请选择未加密的 PPT 或 PPTX 文件。')
}
async function openFile(f){
 if(!f||!okay())return;
 if(!/\.pptx?$/i.test(f.name)||f.size>limit)return toast('请选择 80 MiB 以内的 PPT 或 PPTX 文件。');
 busy('正在打开…');try{await read(new Uint8Array(await f.arrayBuffer()),f.name)}catch{busy();toast('读取失败，请检查访问权限。')}
}
async function save(){
 if(!ed||working||view)return;
 try{let b=ed.exportPptx();if(b.size>limit)return toast('保存结果超过 80 MiB，请先减少图片或页面。');
  if(!host){ed.download('pptx',name.replace(/\.pptx?$/i,'')+'-副本');return}
  busy('正在准备副本…');sendBytes('save',new Uint8Array(await b.arrayBuffer()),name)
 }catch{busy();toast('无法导出，请撤销最近的操作后重试。')}
}
if(host)host.addEventListener('message',ev=>{
 let s=ev.data;
 if(s==='theme:dark'||s==='theme:light'){theme(s==='theme:dark');return}
 if(s==='loading'){busy('正在打开演示文稿…');return}
 if(s.startsWith('defaults:')){displayDefaults(s.slice(9));return}
 if(s.startsWith('start:')){parts=[];pendingName=s.slice(6);busy('正在打开…')}
 else if(s.startsWith('part:'))parts.push(decode(s.slice(5)));
 else if(s==='legacy'||s==='open'){let p=parts;parts=[];new Blob(p).arrayBuffer().then(b=>s==='legacy'?load(new Uint8Array(b),pendingName,true):read(new Uint8Array(b),pendingName))}
 else if(s==='cancel')busy();
 else if(s.startsWith('error:')){busy();parts=[];toast(s.slice(6),6500)}
 else if(s.startsWith('saved:')){busy();$('legacy').hidden=true;name=s.slice(6);mark(false);toast('已保存　'+name)}
});
$('open').onclick=$('choose').onclick=()=>{if(!working&&!view){$('pick').value='';$('pick').click()}};
$('pick').onchange=e=>openFile(e.target.files[0]);
$('fresh').onclick=$('create').onclick=()=>{if(okay())load(decode('@BLANK@'),'新建文稿.pptx')};
$('demo').onclick=()=>{if(okay())load(decode('@SAMPLE@'),'示例文稿.pptx')};
$('report').onclick=()=>{if(okay())load(decode('@REPORT@'),'工作汇报.pptx')};
$('proposal').onclick=()=>{if(okay())load(decode('@PROPOSAL@'),'项目提案.pptx')};
$('help').onclick=()=>$('about').showModal();$('close').onclick=()=>$('about').close();
$('save').onclick=save;
function wake(){clearTimeout(navTimer);$('nav').classList.remove('sleep');navTimer=setTimeout(()=>$('nav').classList.add('sleep'),2300)}
function advance(d){
 if(!view)return;
 const a=ed.document.slides();let i=view.currentIndex+d;
 while(a[i]?.hidden)i+=d;
 if(a[i])view.goTo(i);else if(d>0)stopShow()
}
function stopShow(){
 if(!view)return;
 let idx=view.currentIndex;view.destroy();view=null;$('show').hidden=true;post('exitshow');ed.goToSlide(idx);ed.root.focus();
}
async function show(){
 if(!ed||view||working)return;
 ed.commitText();ed.select(null);$('show').hidden=false;
 view=new PPTXjs.PptxViewer($('show'),{mode:'slideshow',keyboard:false,scale:'contain',slideshow:{nav:false,transition:'none',background:'#000'}});
 const v=view;function count(){$('count').textContent=(v.currentIndex+1)+' / '+ed.document.slideCount}
 v.on('slidechange',count);
 try{await v.renderPackage(ed.document.pkg,{startIndex:ed.currentSlide});if(view===v){count();post('show');wake()}}
 catch{stopShow();toast('放映加载失败，请检查文稿。')}
}
$('play').onclick=show;$('prev').onclick=()=>advance(-1);$('next').onclick=()=>advance(1);$('stop').onclick=stopShow;
$('show').onmousemove=wake;$('show').addEventListener('click',e=>{if(!e.target.closest('#nav'))advance(1)});
document.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 if(e.ctrlKey&&e.key.toLowerCase()==='p'){
  e.preventDefault();e.stopPropagation();
  if(!document.querySelector('dialog[open]')&&!working){if(view)stopShow();if(ed)printOptions();else toast('请先打开或新建一份文稿。')}
  return
 }
 if(document.querySelector('dialog[open]'))return;
 let k=e.key.toLowerCase();
 if(view){
  e.preventDefault();e.stopPropagation();
  if(k==='escape')stopShow();else if(['arrowdown','arrowright','pagedown',' ','enter'].includes(k))advance(1);
  else if(['arrowup','arrowleft','pageup','backspace'].includes(k))advance(-1);else if(k==='home')view.first();else if(k==='end')view.last();return;
 }
 if(k==='f5'||e.ctrlKey&&['s','o','n'].includes(k)){
  e.preventDefault();e.stopPropagation();if(working)return;
  if(k==='s')save();if(k==='o')$('open').click();if(k==='n')$('fresh').click();if(k==='f5')show()
 }
},true);
document.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault()},true);
window.ondragover=e=>{e.preventDefault();if(!working&&!view&&!document.querySelector('dialog[open]'))$('drop').hidden=false};
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true};
window.ondrop=e=>{e.preventDefault();$('drop').hidden=true;if(!document.querySelector('dialog[open]'))openFile(e.dataTransfer.files[0])};
function readDefaults(){
 if($('prefs').open&&host)post('defaults')
}
function displayDefaults(flags){
 ['isPpt','isPptx'].forEach((id,i)=>{
   const active=flags[i]==='1';
   $(id).textContent=active?'已设为轻映':'未检测到关联';
   $(id).classList.toggle('flag',active);
 })
}
$('assoc').onclick=$('settings').onclick=()=>{if(!working&&!view){$('prefs').showModal();readDefaults()}};
$('prefCancel').onclick=$('prefClose').onclick=()=>$('prefs').close();
$('register').onclick=()=>{
 if(host)post('register');else alert('请在 Windows 桌面版中设置默认应用。')
};
window.addEventListener('focus',readDefaults);
$('prefs').addEventListener('focusin',e=>{if(e.target.id==='prefClose')readDefaults()});

function parsePages(raw,total){
 const selected=new Set();
 const text=raw.trim().replace(/[，、；;]/g,',').replace(/[–—－~～]/g,'-');
 for(const part of text.split(',')){
   const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
   if(!m)throw Error('请输入页码或范围，例如 2 或 1,3-5。');
   const lo=Number(m[1]),hi=Number(m[2]||m[1]);
   if(lo<1||hi>total||lo>total||hi<1)throw Error('页码应在 1 至 '+total+' 之间。');
   if(lo>hi)throw Error('开始页不能大于结束页。');
   for(let n=lo;n<=hi;n++)selected.add(n-1);
 }
 return [...selected]
}
function printOptions(){
 if(!ed||working||view||document.querySelector('dialog[open]'))return;
 ed.commitText();ed.select(null);
 $('sheetTitle').textContent=name;
 $('allCount').textContent='共 '+ed.document.slideCount+' 页';
 $('thisPage').textContent='第 '+(ed.currentSlide+1)+' 页';
 $('pages').value='';$('pageErr').textContent='';
 document.querySelector('input[name=scope][value=all]').checked=true;
 $('sheetTitle').title=name;
 $('printDlg').showModal()
}
$('printBtn').onclick=printOptions;
$('printClose').onclick=$('cancelPrint').onclick=()=>$('printDlg').close();
$('pages').onfocus=$('pages').oninput=()=>{$('custom').checked=true;$('pageErr').textContent=''};
$('printDlg').onchange=()=>{$('pageErr').textContent=''};
function clearPrint(){
 $('paper').replaceChildren();
 $('paper').removeAttribute('data-pptxjs-id');
}
window.addEventListener('afterprint',clearPrint);
async function makePrint(){
 const scope=document.querySelector('input[name=scope]:checked').value;
 const total=ed.document.slideCount;
 let ids;
 try{
  ids=scope==='all'?Array.from({length:total},(_,i)=>i):scope==='current'?[ed.currentSlide]:parsePages($('pages').value,total)
 }catch(e){$('pages').focus();$('pageErr').textContent=e.message;return}
 $('printDlg').close();busy('正在准备打印预览…');
 try{
  await ed.rendering;
  clearPrint();
  const paper=$('paper'),v=ed.viewer,sz=v.result;
  paper.setAttribute('data-pptxjs-id',v.id);
  paper.style.setProperty('--paper-scale',Math.min(276/sz.width,188/sz.height)*96/25.4);
  const frag=document.createDocumentFragment();
  for(const i of ids){
   const sheet=document.createElement('section');sheet.className='sheet';sheet.dataset.page=i+1;
   const slide=v.getSlideElement(i).cloneNode(true);
   slide.classList.remove('slide-hidden');slide.removeAttribute('hidden');slide.removeAttribute('id');
   slide.querySelectorAll('iframe,script,audio,.pptxjs-editor-overlay,.pptxjs-editor-text').forEach(el=>el.remove());
   // Keep SVG references local to the print copy, even for slides with gradients.
   const remap=new Map();
   slide.querySelectorAll('[id]').forEach(el=>{const old=el.id;el.id='print-'+i+'-'+old;remap.set(old,el.id)});
   if(remap.size)slide.querySelectorAll('*').forEach(el=>{
    for(const a of [...el.attributes]){
     if(!a.value.includes('#'))continue;
     let value=a.value.replace(/url\(["']?#([^"')]+)["']?\)/g,(s,id)=>remap.has(id)?'url(#'+remap.get(id)+')':s);
     if(value[0]==='#'&&remap.has(value.slice(1))&&a.name.endsWith('href'))value='#'+remap.get(value.slice(1));
     if(a.value!==value)el.setAttribute(a.name,value)
    }
   });
   sheet.append(slide);frag.append(sheet)
  }
  paper.append(frag);
  await Promise.all([...paper.querySelectorAll('img')].map(img=>{img.loading='eager';return img.decode().catch(()=>{})}));
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  busy();
  if(host)post('print');else window.print()
 }catch(err){clearPrint();busy();toast('打印预览准备失败，请重新选择页码。')}
}
$('preview').onclick=makePrint;
$('pages').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();makePrint()}};

theme(document.documentElement.dataset.theme==='dark');
post('ready');
