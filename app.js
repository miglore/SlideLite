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
function update(){
 $('filename').textContent=(dirty?'●  ':'')+name;
 if(ed?.document)$('status').textContent='第 '+(ed.currentSlide+1)+' / '+ed.document.slideCount+' 页'+(dirty?'　·　未保存':'');
}
function mark(d){dirty=d;post(d?'dirty':'clean');update()}
function okay(){return !working&&!view&&(!dirty||confirm('当前修改尚未保存。确定放弃修改并切换文稿吗？'))}
function localize(e){
 e.thumbsEl.classList.add('pptxjs');e.thumbsEl.setAttribute('data-pptxjs-id',e.viewer.id);
 const c=e.controls;
 const names={undo:'撤销 Ctrl+Z',redo:'重做 Ctrl+Y',addText:'文本框',addImage:'图片',addShape:'插入形状',bold:'加粗',italic:'斜体',underline:'下划线',size:'字号',color:'文字颜色',align:'对齐',fill:'填充颜色',noFill:'无填充',front:'置顶',back:'置底',dupShape:'复制对象',delShape:'删除对象',addSlide:'新增一页',dupSlide:'复制本页',upSlide:'上移一页',downSlide:'下移一页',hideSlide:'隐藏或显示本页',delSlide:'删除本页'};
 for(let [k,s] of Object.entries(names))if(c[k]){c[k].title=s;c[k].setAttribute('aria-label',s)}
 for(let [k,s] of Object.entries({addText:'＋ 文本',addImage:'图片',front:'置顶',back:'置底',dupShape:'复制',delShape:'删除',addSlide:'＋ 新页',dupSlide:'复制页',upSlide:'↑',downSlide:'↓',delSlide:'删页',hideSlide:'◑'}))c[k].textContent=s;
 c.exportPptx.parentElement.remove();
 let labels=e.root.querySelectorAll('.pptxjs-tb-label');labels[0].textContent='填充';labels[1].textContent='页面';
 for(let [k,a] of [['addShape','形状 矩形 圆角矩形 椭圆 三角形 菱形 五边形 六边形 星形 右箭头 左箭头 上箭头 下箭头 心形 云朵'],['align','对齐 左对齐 居中 右对齐 两端对齐']])Array.from(c[k].options).forEach((o,i)=>o.textContent=a.split(' ')[i]);
 c.bold.style.fontWeight='bold';c.italic.style.fontStyle='italic';c.underline.style.textDecoration='underline';
 e.fileInput.accept='image/png,image/jpeg,image/gif,image/bmp';
 e.root.addEventListener('input',ev=>{if(ev.target.tagName==='TEXTAREA')mark(true)});
}
async function load(bytes,filename,legacy=false){
 busy('正在读取文稿…');let candidate,node=document.createElement('div');node.className='mount';node.style.visibility='hidden';$('work').hidden=false;$('home').hidden=true;$('work').append(node);
 try{
  if(bytes.length>limit)throw Error('size');
  candidate=new PPTXjs.PptxEditor(node,{scale:'contain',limits:{maxUncompressedSize:320*1024*1024,maxEntries:18000}});
  localize(candidate);await candidate.load(bytes);if(!candidate.document.slideCount)throw Error('empty');
  if(ed){ed.destroy();ed.container.remove()}
  ed=candidate;name=filename;
  ed.on('change',()=>mark(true));ed.on('slidechange',update);ed.on('error',()=>toast('此对象无法完整编辑，请尝试其他对象。'));
  $('save').hidden=$('play').hidden=false;$('legacy').hidden=!legacy;
  $('tip').textContent='双击改字　·　拖动调整　·　F5 放映';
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
 if(s.startsWith('start:')){parts=[];pendingName=s.slice(6);busy('正在打开…')}
 else if(s.startsWith('part:'))parts.push(decode(s.slice(5)));
 else if(s==='legacy'||s==='open'){let p=parts;parts=[];new Blob(p).arrayBuffer().then(b=>s==='legacy'?load(new Uint8Array(b),pendingName,true):read(new Uint8Array(b),pendingName))}
 else if(s==='cancel')busy();
 else if(s.startsWith('error:')){busy();parts=[];toast(s.slice(6),6500)}
 else if(s.startsWith('saved:')){busy();name=s.slice(6);mark(false);toast('已保存　'+name)}
});
$('open').onclick=$('choose').onclick=()=>{if(!working&&!view){$('pick').value='';$('pick').click()}};
$('pick').onchange=e=>openFile(e.target.files[0]);
$('fresh').onclick=$('create').onclick=()=>{if(okay())load(decode('@BLANK@'),'新建文稿.pptx')};
$('demo').onclick=()=>load(decode('@SAMPLE@'),'示例文稿.pptx');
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
 if(e.isComposing||$('about').open)return;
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
window.ondragover=e=>{e.preventDefault();if(!working&&!view)$('drop').hidden=false};
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true};
window.ondrop=e=>{e.preventDefault();$('drop').hidden=true;openFile(e.dataTransfer.files[0])};
post('ready');
