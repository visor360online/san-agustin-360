'use strict';
const $=id=>document.getElementById(id), panel=$('panel'), aside=document.querySelector('aside');
const pid=new URLSearchParams(location.search).get('c');
const live=!document.documentElement.hasAttribute("data-static")&&/^[a-f0-9]{24}$/.test(pid),api='../../campo.php?c='+pid;
let data,doc,v,markers,current,busy=false,mode=null,marca;
const deg=180/Math.PI;
function el(tag,text){const n=document.createElement(tag);n.textContent=text??'';return n}
function button(text,fn){const b=el('button',text);b.onclick=fn;return b}
function field(title,value,type='text'){
 const l=el('label',title),n=el(type==='textarea'?'textarea':'input');
 if(type!=='textarea')n.type=type;n.value=value??'';l.append(n);panel.append(l);return n;
}
function choose(title,values,value){
 const l=el('label',title),n=el('select');
 for(const [k,t] of values)n.add(new Option(t,k));n.value=value;
 l.append(n);panel.append(l);return n;
}
function message(text){$('notice').textContent=text}
function show(title){aside.hidden=false;panel.replaceChildren(el('h2',title));mode=null;if(markers)draw()}
$('close').onclick=()=>{aside.hidden=true;mode=null;draw();message('')};
async function json(url,init){
 const r=await fetch(url,init),result=await r.json();
 if(!r.ok)throw Error(result.error||'No se completó la operación');return result;
}
// v1.0.2: los guardados se encolan (antes se descartaban si otro estaba en curso) y al terminar solo se aplican las claves
// que cambió quien guarda: un deshacer o rehacer hecho durante la petición ya no se pierde.
async function save(next){
 if(!live)return false;
 const changed=Object.keys(next).filter(k=>next[k]!==doc[k]);
 for(let i=0;busy&&i<600;i++)await new Promise(ok=>setTimeout(ok,50));
 if(busy){message('El guardado anterior no terminó. Vuelve a intentarlo.');return false}
 busy=true;
 try{
  const body={...doc};for(const k of changed)body[k]=next[k];
  const r=await json(api,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({doc:body,key:data.scenes[0].key,rev:data.rev})});
  for(const k of changed)doc[k]=next[k];data.rev=r.rev;message('Cambios guardados');return true;
 }catch(e){message(e.message);return false}finally{busy=false}
}
function url(key,file){return live?api+'&m='+key+'_'+file:'tiles/'+key+'/'+file+'.jpg'}
// Doble clic sobre index.html (file://): el navegador bloquea fetch y las teselas en WebGL, así que se usa la esfera 8K incrustada en tiles/<escena>/local.js.
const local=!live&&location.protocol==='file:';
function localScene(key){
 if(window.NC_LOCAL?.[key])return Promise.resolve(NC_LOCAL[key]);
 return new Promise((ok,fail)=>{const s=el('script');s.src='tiles/'+key+'/local.js';s.onload=()=>NC_LOCAL?.[key]?ok(NC_LOCAL[key]):fail(Error('Falta la esfera local'));s.onerror=fail;document.head.append(s)});
}
function panorama(){
 current=data.scenes[+$('scene').value];
 if(local)return NC_LOCAL[current.key];
 const {width,cols}=current.levels[+$('resolution').value];
 return {width,cols,rows:cols/2,baseUrl:url(current.key,'base'),tileUrl:(x,y)=>url(current.key,[width,x,y].join('_'))};
}
function levels(){
 if(local){$('resolution').replaceChildren(new Option('Local · 8K',0));$('resolution').disabled=true;return}
 const s=data.scenes[+$('scene').value];
 // Siempre la máxima resolución nativa.
 const i=s.levels.length-1;$('resolution').replaceChildren(new Option('Nativa · '+s.levels[i].width+' px',i));$('resolution').disabled=true;
}
// Inversa de la rotación de geocampo.py. La posición de PSV se expresa en radianes.
function headingAt(pos){
 const camera=doc.camera;
 // Mismo norte que los rótulos de calles (incluye el ajuste fino dNorth), para que brújula y rótulos coincidan.
 const north=doc.entorno&&typeof entornoNorth==='function'?entornoNorth():camera?.north??data.estimate?.heading??0;
 const pitch=(camera?.pitch||0)/deg,roll=(camera?.roll||0)/deg;
 const x=Math.sin(pos.longitude)*Math.cos(pos.latitude),y=Math.sin(pos.latitude);
 const z=Math.cos(pos.longitude)*Math.cos(pos.latitude);
 const right=x*Math.cos(roll)-y*Math.sin(roll),up=x*Math.sin(roll)+y*Math.cos(roll);
 const forward=z*Math.cos(pitch)-up*Math.sin(pitch);
 if(Math.hypot(right,forward)<1e-8)return null;
 return ((Math.atan2(right,forward)*deg+north)%360+360)%360;
}
// Flecha de norte (esquina superior derecha): gira con la vista y apunta siempre al norte estimado.
const NC_NORTE_SVG='<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true"><g stroke="#121517" stroke-width="1.6" stroke-linejoin="round">'+
 '<path d="M32 9 L42 46 L32 39 Z" fill="#ffffff"/><path d="M32 9 L22 46 L32 39 Z" fill="#00c3b7"/></g>'+
 '<text x="32" y="62" text-anchor="middle" font-family="Segoe UI,system-ui,sans-serif" font-weight="700" font-size="14" fill="#ffffff" stroke="#121517" stroke-width="3" paint-order="stroke">N</text></svg>';
// Hay norte si lo da la cámara, el rumbo DJI del trabajo o el entorno guardado (proyecto reimportado sin trabajo).
const hasNorth=()=>!!(doc.camera||data.estimate||Number.isFinite(doc.entorno?.north));
let northEl;
let northTag;
function northArrow(az){
 if(!northEl){northEl=el('div');northEl.className='nc-norte';northEl.innerHTML=NC_NORTE_SVG;northTag=el('div');northTag.className='nc-norte-tipo';v.container.append(northEl,northTag)}
 const geo=az!=null&&hasNorth();
 northEl.hidden=northTag.hidden=!geo;if(!geo)return;
 northEl.style.transform='rotate('+(-az).toFixed(2)+'deg)';
 // Calibrado: azimut fijado con un punto de control. Si no, es el rumbo DJI estimado y se indica.
 const t=doc.camera?.control?'Norte calibrado':doc.entorno?.dNorth?'Norte ajustado':'Norte estimado';if(northTag.textContent!==t)northTag.textContent=t;
}
function compass(){
 const pos=v.getPosition(),az=headingAt(pos);
 northArrow(az);
 const label=doc.camera?'Azimut estimado':hasNorth()?'Rumbo DJI aprox.':'Rumbo relativo';
 const angle=az==null?'Rumbo indefinido':label+' '+(Math.round(az*10)%3600/10).toFixed(1)+'°'+
   (hasNorth()?' '+['Norte','Nororiente','Oriente','Suroriente','Sur','Surponiente','Poniente','Norponiente'][Math.round(az/45)%8]:'');
 $('bearing').textContent=(current.synthetic?'Cielo sintético  ·  ':'')+angle+'  ·  '+(pos.latitude*deg).toFixed(1)+'°  ·  FOV '+v.prop.vFov.toFixed(0)+'°';
}
function orientationInfo(){
 const est=data.estimate;
 if(doc.camera)panel.append(el('p','La orientación GIS guardada tiene prioridad sobre la estimación de vuelo.'));
 if(!est){
  if(!doc.camera)panel.append(el('p','Rumbo relativo al centro de la imagen.'));
  return;
 }
 panel.append(el('h3','Orientación DJI aproximada'),
  el('p','Centro a '+est.heading.toFixed(1)+'° según '+est.n+' fotos próximas al horizonte. Norte sin verificar en terreno.'),
  el('small','Dispersión RMS de las tomas horizontales '+est.rms.toFixed(2)+'°. Diferencia máxima con otros grupos '+est.bandDifference.toFixed(2)+'°. Son medidas internas, sin garantía de precisión geográfica.'));
 if(live&&est.center?.n){
  const c=est.center;
  panel.append(el('p','Centro GPS mediano · '+c.lat.toFixed(7)+', '+c.lon.toFixed(7)+' ('+c.n+' tomas)'),
   el('small','Altitud GPS '+(c.z??'sin dato')+' m · relativa al despegue '+(c.relative??'sin dato')+' m. Referencia vertical sin verificar.'));
 }
 if(!doc.camera)panel.append(button('Mirar al norte estimado',()=>v.rotate({longitude:-est.heading/deg,latitude:0})));
}
function home(){
 const p=doc.home||{longitude:0,latitude:-0.16,zoom:50};
 v.rotate(p);v.zoom(p.zoom);
}
function info(){
 show('Vista e información');
 panel.append(el('p',[data.nombre,data.device,data.date,current.levels.at(-1).width+' px de ancho',data.coverage!=null?data.coverage+' % fotografiado':''].filter(Boolean).join(' · ')),
 el('small','El modo Detalle consume más memoria.'));
 orientationInfo();
 const f=field('Campo vertical (30–90°)',v.prop.vFov.toFixed(1),'number');f.min=30;f.max=90;f.step='any';
 f.onchange=()=>{if(f.reportValidity())v.zoom((90-Number(f.value))*100/60)};
 if(live)panel.append(button('Guardar vista inicial',()=>save({...doc,home:{...v.getPosition(),zoom:v.getZoomLevel()}})));
 if(live&&marca)brandPanel();
}
// La marca BRAESS es obligatoria en las entregas: aquí solo se ajustan tamaño, opacidad y variante.
function brandPanel(){
 const c=marca.config();panel.append(el('h3','Marca de agua BRAESS'));
 const size=field('Tamaño (50–200 %)',Math.round(c.escala*100),'range'),alpha=field('Opacidad (20–100 %)',Math.round(c.opacidad*100),'range');
 size.min=50;size.max=200;size.step=5;alpha.min=20;alpha.max=100;alpha.step=5;
 const tone=choose('Variante',[['auto','Automática según el fondo'],['claro','Clara'],['oscuro','Oscura']],c.variante);
 const read=()=>({escala:size.value/100,opacidad:alpha.value/100,variante:tone.value});
 for(const f of [size,alpha,tone])f.oninput=()=>marca.apply(read());
 panel.append(button('Guardar marca',()=>save({...doc,marca:read()})),button('Valores corporativos',()=>{marca.apply({});size.value=100;alpha.value=70;tone.value='auto'}));
}
async function change(){
 const pos=v.getPosition(),zoom=v.getZoomLevel();
 $('scene').disabled=$('resolution').disabled=true;
 try{if(local)await localScene(data.scenes[+$('scene').value].key);await v.setPanorama(panorama(),{...pos,zoom,transition:false});compass();message('')}
 catch{message('No se pudo cargar la vista. Vuelve a cargar la página.')}
 finally{$('scene').disabled=false}
}
async function capture(){
 v.renderer.render();
 const canvas=v.renderer.renderer.domElement,copy=el('canvas');
 copy.width=canvas.width;copy.height=canvas.height;
 const c=copy.getContext('2d');c.drawImage(canvas,0,0);
 if(typeof entornoCapture==='function')await entornoCapture(c,copy.width/v.container.clientWidth);
 marca?.draw(c,copy.width/v.container.clientWidth);
 if(northEl&&!northEl.hidden)await new Promise(done=>{
  const k=copy.width/v.container.clientWidth,cr=v.container.getBoundingClientRect(),r=northEl.getBoundingClientRect(),img=new Image();
  const m=/rotate\((-?[\d.]+)deg\)/.exec(northEl.style.transform),a=(m?+m[1]:0)*Math.PI/180,size=northEl.offsetWidth*k;
  img.onload=()=>{c.save();c.globalAlpha=.9;c.translate((r.left-cr.left+r.width/2)*k,(r.top-cr.top+r.height/2)*k);c.rotate(a);c.drawImage(img,-size/2,-size/2,size,size);c.restore();done()};
  img.onerror=done;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(NC_NORTE_SVG.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" '));
 });
 c.fillStyle='#121517dc';c.fillRect(0,copy.height-36,copy.width,36);c.fillStyle='white';c.font='15px sans-serif';
 c.fillText($('bearing').textContent,12,copy.height-12);
 copy.toBlob(blob=>{const a=el('a');a.download='vista-360.png';a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)});
}
// Estilo de rótulos del visor público: Blanco (predeterminado) o Color por categoría.
function ncEstilo(){const c=document.documentElement.classList.toggle('nc-color');try{localStorage.setItem('nc.estiloRotulos',c?'color':'blanco')}catch{}}
try{if(localStorage.getItem('nc.estiloRotulos')==='color')document.documentElement.classList.add('nc-color')}catch{}
async function boot(){
 // Primera apertura de un proyecto: el servidor prepara las teselas aparte (202) y aquí se informa el tiempo.
 if(live&&!window.NC_DATOS){const t=Date.now();for(;;){const r=await fetch(api);if(r.status!==202){data=await r.json();if(!r.ok)throw Error(data.error||'No se pudo abrir la esfera');break}
  message('Preparando las teselas de alta resolución (solo la primera vez) · '+Math.round((Date.now()-t)/1000)+' s');await new Promise(f=>setTimeout(f,2000))}}
 else data=window.NC_DATOS||await json('datos.json');
 doc=data.doc;
 document.title='San Agustín · Vista 360';
 for(const p of data.projects)$('project').add(new Option(p.nombre,p.id));
 if(live)$('project').value=pid;else $('project').disabled=true;
 $('project').onchange=()=>location.search='?c='+$('project').value;
 data.scenes.forEach((s,i)=>$('scene').add(new Option(s.title,i)));
 levels();
 if(local)await localScene(data.scenes[0].key);
 v=new PhotoSphereViewer.Viewer({container:$('view'),...(local?{}:{adapter:PhotoSphereViewer.EquirectangularTilesAdapter}),
  panorama:panorama(),navbar:['autorotate','zoom',{id:'nc-estilo',className:'nc-estilo-btn',title:'Estilo de rótulos: Blanco / Color',content:'<svg viewBox="0 0 24 24" width="100%" height="100%"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/></svg>',onClick:ncEstilo},'fullscreen'],minFov:30,maxFov:90,
  lang:{autorotate:'Giro automático',zoom:'Zoom',zoomIn:'Acercar',zoomOut:'Alejar',fullscreen:'Pantalla completa',loadError:'No se pudo cargar la vista'},
  plugins:[PhotoSphereViewer.MarkersPlugin]});
 markers=v.getPlugin(PhotoSphereViewer.MarkersPlugin);
 if(live)document.querySelector('header').append(button('GIS',geospatial));
 // Panel y avisos dentro del contenedor del visor: siguen disponibles en pantalla completa. Sus eventos no deben girar la esfera.
 v.container.append(aside,$('notice'));
 for(const t of ['mousedown','mouseup','touchstart','touchend','click','wheel','dblclick','keydown'])aside.addEventListener(t,e=>e.stopPropagation());
 v.once('ready',()=>{if(typeof ncMarca==='function')marca=ncMarca(v,doc.marca,'marca/');home();compass();initEntorno();initLayers();if(typeof initHerramientas==='function')initHerramientas();const cr=el('div');cr.className='nc-credito';cr.innerHTML='<b>NeuralCore</b> - Software - Luis Riveros 2027 ®';v.container.append(cr);message('');document.body.dataset.lista='si'});
 v.on('position-updated',compass);v.on('zoom-updated',compass);
 $('reset').onclick=home;$('snap').onclick=capture;$('info').onclick=info;
 $('scene').onchange=()=>{levels();change()};$('resolution').onchange=change;
}
boot().catch(e=>message(e.message));
