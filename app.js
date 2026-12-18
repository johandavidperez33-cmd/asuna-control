// 🌹 Asuna Control — app para administrar el bot (habla con la API del bot por internet).
// La API vive en el servidor del bot; aquí solo está la pantalla.
var API = 'https://panel.64-205-78-51.sslip.io';

var T = '';
localStorage.removeItem('panel_token');
let cicloAcceso = 0;
let panelEnPausa = false;
var LATENCIA = null; // ms que tarda el bot en responder (velocidad)
function vista(m,t,ok){var e=document.getElementById(m);e.className='msg '+(ok?'ok':'err');e.textContent=t;}
async function api(ruta,metodo,cuerpo){
  var tokenEnviado=T;
  const ciclo = cicloAcceso;
  const requiereSesion = ruta !== '/api/login';
  if (requiereSesion && (!T || panelEnPausa)) {
    return {ok:false,status:0,d:{error:'Desbloquea Asuna para continuar.'}};
  }
  var t0=Date.now();
  try{
    var r = await fetch(API+ruta,{method:metodo||'GET',headers:{'Content-Type':'application/json','Authorization':'Bearer '+T},body:cuerpo?JSON.stringify(cuerpo):undefined,signal:AbortSignal.timeout(ruta==='/api/ayudante/video'?180000:ruta==='/api/responderaudio'?30000:ruta==='/api/cambiarprincipal'?70000:ruta==='/api/anunciosubs'?120000:15000)});
    LATENCIA=Date.now()-t0;
    var d = {}; try{ d = await r.json(); }catch(e){}
    if (requiereSesion && ciclo !== cicloAcceso) return {ok:false,status:0,d:{}};
    if(r.status===401 && T===tokenEnviado && ruta!=='/api/login'){ salir(); }
    return {ok:r.ok,status:r.status,d:d};
  }catch(e){ return {ok:false,status:0,d:{error:'No pude conectar con el bot. ¿Está prendido y con internet?'}}; }
}
function accesoVigente(ciclo){
  return ciclo === cicloAcceso && !panelEnPausa && !document.hidden;
}
function iniciarSesion(token, ciclo){
  if (!accesoVigente(ciclo)) return;
  T = token;
  document.getElementById('clave').value = '';
  document.getElementById('mLogin').textContent = '';
  mostrarApp();
}
async function entrar(){
  if (panelEnPausa || document.hidden) return;
  const ciclo = ++cicloAcceso;
  var clave=document.getElementById('clave').value;
  var r=await api('/api/login','POST',{clave:clave});
  if (!accesoVigente(ciclo)) return;
  if(r.ok && r.d.token) iniciarSesion(r.d.token, ciclo);
  else vista('mLogin', r.d.error||'No se pudo entrar', false);
}
function mostrarApp(){ document.getElementById('login').classList.add('oculto'); document.getElementById('app').classList.remove('oculto'); cargar(); cargarChats(); cargarProgramados(); cargarOwners(); cargarSubcodigo(); cargarMaestra(); cargarApagado(); cargarVideosAyudante(); iniciarTimer();
  try{ if('Notification' in window && Notification.permission==='default') Notification.requestPermission(); }catch(e){} }
function salir(){
  cicloAcceso++;
  T = '';
  document.getElementById('app').classList.add('oculto');
  document.getElementById('login').classList.remove('oculto');
  document.getElementById('clave').value = '';
  cerrarSub();
  volverChats(false);
  CHATS = [];
  pintarChats();
}
var ESTADO=null, SRV=null;
function salPill(e){ return '<span class="pill">'+(e==='ok'?'🟢':e==='warn'?'🟡':'🔴')+'</span>'; }
function salRow(ic,txt,e,det){ return '<div class="salrow">'+salPill(e)+'<div class="sl"><div class="slt">'+ic+' '+esc(txt)+'</div>'+(det?'<div class="sld">'+esc(det)+'</div>':'')+'</div></div>'; }
function pintarSalud(){
  var cont=document.getElementById('salud'); if(!cont)return;
  if(!ESTADO){ return; }
  var filas=[], peor='ok';
  function marcar(e){ if(e==='bad')peor='bad'; else if(e==='warn'&&peor!=='bad')peor='warn'; }
  var ses=ESTADO.sesiones||[];
  var prin=ses.filter(function(s){return !s.id;})[0];
  var pe=(prin&&prin.conectado)?'ok':'bad'; marcar(pe);
  filas.push(salRow('🤖','Asuna principal',pe, pe==='ok'?'Conectada a WhatsApp':'❗ Desconectada'));
  var subs=ses.filter(function(s){return s.id;});
  if(subs.length){ var okc=subs.filter(function(s){return s.conectado;}).length; var se=okc===subs.length?'ok':(okc===0?'bad':'warn'); marcar(se);
    filas.push(salRow('🧩','Sub-bots',se, okc+' de '+subs.length+' conectados')); }
  if(typeof LATENCIA==='number'){ var ve=LATENCIA<1200?'ok':(LATENCIA<3000?'warn':'bad'); marcar(ve);
    filas.push(salRow('⚡','Velocidad',ve, LATENCIA+' ms de respuesta')); }
  if(SRV&&SRV.ram){ var ramP=Math.round((SRV.ram.total-SRV.ram.libre)/SRV.ram.total*100); var re=ramP<85?'ok':(ramP<95?'warn':'bad'); marcar(re);
    filas.push(salRow('🧠','Memoria (RAM)',re, ramP+'% usada')); }
  if(SRV&&SRV.disco){ var dP=Math.round((SRV.disco.total-SRV.disco.libre)/SRV.disco.total*100); var de=dP<90?'ok':(dP<97?'warn':'bad'); marcar(de);
    filas.push(salRow('💾','Disco',de, gb(SRV.disco.libre)+' GB libres')); }
  var ban= peor==='ok'?'<div class="salban ok">✅ Todo funciona bien</div>':(peor==='warn'?'<div class="salban warn">🟡 Casi todo bien — revisa lo amarillo</div>':'<div class="salban bad">🔴 Hay algo que revisar</div>');
  cont.innerHTML=ban+filas.join('');
}
// 📋 Lista de conexiones: Asuna arriba y los sub-bots por grupos (de a 3) que se abren al tocarlos
function pintarSesionesGuardadas(){
  var d=ESTADO; if(!d)return;
  var CARRO={}; (d.carros||[]).forEach(function(c){ CARRO[c.grupo]=c; });
  function fila(s,i){
    var click=s.id?(' style="cursor:pointer" onclick="abrirSub('+i+')"'):'';
    var nom=esc(s.nombre)+(s.nombreWA?' <span style="color:var(--suave);font-weight:400">· '+esc(s.nombreWA)+'</span>':'');
    return '<div class="ses"'+click+'><div style="min-width:0"><div class="n"><span class="dot '+(s.conectado?'on':'off')+'"></span>'+nom+(s.id?' ›':'')+'</div><div class="d">'+esc(s.app)+' · '+esc(s.numeroVer||s.numero)+'</div></div><div style="text-align:right"><div class="d">📤 '+s.minuto+'/min · '+s.hora+'/h'+(s.pausaSeg?' · ⏸️'+s.pausaSeg+'s':'')+'</div>'+(s.id?'<button class="mini" onclick="event.stopPropagation();desconectar('+i+')">🔌 Desconectar</button>':'')+'</div></div>';
  }
  // 🚗 Asuna (y los sub-bots que se están vinculando en ella) arriba; después, un grupo por cada carro con sus sub-bots
  var sueltos='', porCarro={}, orden=[];
  SES.forEach(function(s,i){
    if(!s.carro){ sueltos+=fila(s,i); return; }
    if(!porCarro[s.carro]){ porCarro[s.carro]=[]; orden.push(s.carro); }
    porCarro[s.carro].push(fila(s,i));
  });
  (d.carros||[]).forEach(function(c){ if(!porCarro[c.grupo]){ porCarro[c.grupo]=[]; orden.push(c.grupo); } });
  orden.sort(function(a,b){ return (parseInt(a.slice(1),10)||0)-(parseInt(b.slice(1),10)||0); });
  var grupos=orden.map(function(g){
    var c=CARRO[g]||{}, filas=porCarro[g], n=filas.length, abierto=!!GRUPO_ABIERTO[g];
    var con=SES.filter(function(s){return s.carro===g&&s.conectado;}).length;
    var est=c.vivo===false?'🔴 apagado':(con===n?'🟢':'🟡')+' '+con+'/'+n+' conectados';
    var cab='<div class="n" style="display:flex;justify-content:space-between;align-items:center;gap:6px;cursor:pointer" onclick="abrirGrupo(\''+g+'\')">'+
      '<span style="white-space:nowrap">'+(abierto?'▾':'▸')+' 👥 '+nombreGrupo(g)+'</span><span class="d" style="text-align:right">'+est+(c.pendiente?' · ⚠️ cambios':'')+'</span></div>';
    return '<div style="border:1px solid var(--borde,#4a2030);border-radius:12px;padding:10px;margin-top:10px">'+cab+(abierto?'<div style="margin-top:6px">'+(filas.join('')||'<div class="d">Sin sub-bots.</div>')+'</div>':'')+'</div>';
  }).join('');
  document.getElementById('sesiones').innerHTML=(sueltos+grupos)||'<div class="d">Sin conexiones.</div>';
}
async function cargar(){
  var r=await api('/api/estado');
  if(!r.ok) return;
  var d=r.d; ESTADO=d;
  document.getElementById('chips').innerHTML='<span class="chip">👥 '+d.usuarios+' usuarios</span><span class="chip">🤖 '+d.sesiones.length+' conexiones</span><span class="chip">💰 ¥'+Number(d.dineroTotal||0).toLocaleString("es-CO")+'</span><span class="chip">⏱️ '+dur(d.encendido)+'</span><span class="chip">📈 '+(d.comandosHoy||0)+' cmds hoy · '+(d.personasHoy||0)+' pers.</span><span class="chip">📅 '+(d.comandosSemana||0)+' esta semana</span>';
  SES=d.sesiones;
  pintarCarros(d.carros);
  pintarSesionesGuardadas();

  cargarServidor();
  document.getElementById('top').innerHTML=d.top.map(function(u,i){
    return '<div class="ses"><div class="'+(i===0?'top1':'')+'">'+(i+1)+'. '+u.nombre+'</div><div class="pts">¥'+Number(u.monedas).toLocaleString('es-CO')+'</div></div>';
  }).join('')||'<div class="d">Sin datos.</div>';
  pintarSalud();
}
async function dinero(){
  var r=await api('/api/dinero','POST',{numero:document.getElementById('dNum').value,cantidad:document.getElementById('dCant').value});
  if(r.ok) { vista('mDinero','✅ Listo. Nuevo saldo: ¥'+r.d.saldo,true); cargar(); }
  else vista('mDinero', r.d.error||'No se pudo', false);
}
async function mensaje(){
  var r=await api('/api/mensaje','POST',{numero:document.getElementById('mNum').value,texto:document.getElementById('mTxt').value});
  if(r.ok){ vista('mMsg','✅ Mensaje enviado',true); document.getElementById('mTxt').value=''; }
  else vista('mMsg', r.d.error||'No se pudo', false);
}
async function reiniciar(){
  if(!confirm('¿Reiniciar el bot? Se desconecta unos segundos.')) return;
  var r=await api('/api/reiniciar','POST',{});
  vista('mBot', r.ok?'🔁 Reiniciando… vuelve en un minuto.':(r.d.error||'No se pudo'), r.ok);
}
function dur(ms){ms=Math.max(0,ms||0);var s=Math.floor(ms/1000),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return d?d+'d '+h+'h':(h?h+'h '+m+'m':m+'m');}
async function verSaldo(){
  var r=await api('/api/saldo','POST',{numero:document.getElementById('sNum').value});
  if(r.ok) vista('mSaldo','💰 Saldo: ¥'+(typeof r.d.saldo==='number'?Number(r.d.saldo).toLocaleString('es-CO'):r.d.saldo),true);
  else vista('mSaldo', r.d.error||'No se pudo', false);
}
async function cambiarClave(){
  var actual=document.getElementById('cActual').value, nueva=document.getElementById('cNueva').value;
  var r=await api('/api/clave','POST',{actual:actual,nueva:nueva});
  if(r.ok){ vista('mClave','✅ Contraseña cambiada. Vuelve a entrar.',true); document.getElementById('cActual').value='';document.getElementById('cNueva').value=''; setTimeout(salir,1500); }
  else vista('mClave', r.d.error||'No se pudo', false);
}
async function bloquear(accion){
  var num=document.getElementById('bNum').value;
  if(!num.trim())return;
  if(!confirm((accion==='block'?'¿Bloquear':'¿Desbloquear')+' a '+num+'?'))return;
  var r=await api('/api/bloquear','POST',{numero:num,accion:accion});
  if(r.ok) vista('mBloq', accion==='block'?'🚫 Bloqueado':'✅ Desbloqueado', true);
  else vista('mBloq', r.d.error||'No se pudo', false);
}
async function verGrupos(){
  var cont = document.getElementById('grupos');
  cont.textContent = 'Cargando grupos…';
  var [lista, estado] = await Promise.all([api('/api/grupos'), api('/api/grupos-subbotoff')]);
  var nombres = {};
  try { nombres = JSON.parse(sessionStorage.getItem('nombresGrupos') || '{}') || {}; } catch {}
  if (lista.ok) {
    nombres = {};
    lista.d.grupos.forEach(function(g){
      if (g.nombre && !String(g.nombre).includes('@g.us') && g.nombre !== g.jid.split('@')[0]) nombres[g.jid] = g.nombre;
    });
    try { sessionStorage.setItem('nombresGrupos', JSON.stringify(nombres)); } catch {}
  }
  var grupos = new Map();
  var bloqueados = new Set();
  if (estado.ok) estado.d.grupos.forEach(function(g){
    if (!lista.ok) grupos.set(g.jid, g);
    bloqueados.add(g.jid);
  });
  if (lista.ok) lista.d.grupos.forEach(function(g){
    if (g.jid) grupos.set(g.jid, g);
  });
  cont.textContent = '';
  if (!lista.ok) cont.textContent = 'Asuna está desconectada. Se muestran los bloqueos guardados para recuperación.';
  if (!estado.ok) cont.textContent = estado.d.error || 'No se pudo consultar el estado de los sub-bots.';
  if (!grupos.size && estado.ok) cont.textContent = lista.ok ? 'Sin grupos para mostrar.' : 'Ningún grupo tiene #subbotoff activo.';
  var visibles = 0;
  grupos.forEach(function(g){
    var nombre = nombres[g.jid] || g.nombre;
    if (!nombre || String(nombre).includes('@g.us') || nombre === g.jid.split('@')[0]) return;
    visibles++;
    var fila = document.createElement('details');
    fila.name = 'grupo-asuna';
    fila.style.cssText = 'padding:12px;border-bottom:1px solid currentColor;overflow-wrap:anywhere';
    var resumen = document.createElement('summary');
    resumen.style.cursor = 'pointer';
    resumen.textContent = nombre;
    fila.appendChild(resumen);
    if (bloqueados.has(g.jid)){
      var boton = document.createElement('button');
      boton.textContent = 'Reactivar sub-bots';
      boton.onclick = async function(){
        if (!confirm('¿Reactivar los sub-bots en ' + nombre + '?')) return;
        boton.disabled = true;
        var r = await api('/api/grupos-subbotoff/reactivar', 'POST', {jid:g.jid});
        if (!r.ok) { boton.disabled = false; alert(r.d.error || 'No se pudo reactivar.'); return; }
        boton.replaceWith(document.createTextNode('Sub-bots reactivados.'));
      };
      fila.appendChild(boton);
    } else {
      var info = document.createElement('p');
      info.textContent = estado.ok ? 'Sub-bots activos' : 'Estado desconocido';
      fila.appendChild(info);
    }
    // 👋 Bienvenida y despedida de ESTE grupo (texto, prender/apagar e imagen propia): se carga al abrirlo
    var zonaSaludo = document.createElement('div');
    fila.appendChild(zonaSaludo);
    fila.addEventListener('toggle', function(){ if (fila.open && !zonaSaludo.dataset.listo) editorSaludo(zonaSaludo, g.jid); });
    cont.appendChild(fila);
  });
  if (!visibles && grupos.size && estado.ok) cont.textContent = 'No hay grupos con nombre disponible.';
}
// 👋 Editor de bienvenida/despedida por grupo (con imagen personalizada)
function achicarFoto(archivo){
  return new Promise(function(ok, mal){
    var lector = new FileReader();
    lector.onerror = function(){ mal(new Error('No se pudo leer la imagen.')); };
    lector.onload = function(){
      var img = new Image();
      img.onerror = function(){ mal(new Error('Esa imagen no sirve. Usa una foto JPG o PNG.')); };
      img.onload = function(){
        var lado = Math.min(1, 900 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * lado); c.height = Math.round(img.height * lado);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(archivo);
  });
}
async function editorSaludo(zona, jid){
  zona.dataset.listo = '1';
  zona.textContent = 'Cargando bienvenida…';
  var r = await api('/api/saludo', 'POST', {jid:jid});
  if (!r.ok) { zona.dataset.listo = ''; zona.textContent = r.d.error || 'No se pudo cargar la bienvenida.'; return; }
  zona.textContent = '';
  [['bienvenida','👋 Bienvenida','👋 ¡Bienvenido/a @user a @group! 🎉'],['despedida','😢 Despedida','😢 @user ha abandonado el grupo. ¡Hasta pronto! 👋']].forEach(function(t){
    var tipo = t[0], d = r.d[tipo];
    var caja = document.createElement('div');
    caja.style.cssText = 'margin-top:10px;padding:10px;border:1px solid currentColor;border-radius:10px';
    var tit = document.createElement('label');
    tit.style.cssText = 'display:flex;align-items:center;gap:8px;font-weight:bold';
    var sw = document.createElement('input'); sw.type = 'checkbox'; sw.checked = d.activa; sw.style.cssText = 'width:22px;height:22px;flex:none;margin:0';
    var nom = document.createElement('span'); nom.textContent = t[1] + ' prendida'; nom.style.flex = '1';
    tit.appendChild(sw); tit.appendChild(nom);
    var txt = document.createElement('textarea');
    txt.rows = 3; txt.maxLength = 700; txt.value = d.texto; txt.placeholder = t[2];
    txt.style.cssText = 'width:100%;box-sizing:border-box;margin-top:8px';
    var ayuda = document.createElement('small');
    ayuda.textContent = '@user = la persona · @group = el grupo · vacío = texto normal';
    var foto = document.createElement('img');
    foto.style.cssText = 'display:none;max-width:100%;max-height:180px;margin-top:8px;border-radius:8px';
    var botones = document.createElement('div');
    botones.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px';
    var archivo = document.createElement('input'); archivo.type = 'file'; archivo.accept = 'image/*'; archivo.style.display = 'none';
    var bElegir = document.createElement('button'); bElegir.textContent = '🖼️ Poner imagen';
    var bQuitar = document.createElement('button'); bQuitar.textContent = '🗑️ Quitar imagen';
    var bGuardar = document.createElement('button'); bGuardar.textContent = '💾 Guardar';
    function verFoto(src){ foto.src = src || ''; foto.style.display = src ? 'block' : 'none'; bQuitar.style.display = src ? '' : 'none'; bElegir.textContent = src ? '🖼️ Cambiar imagen' : '🖼️ Poner imagen'; }
    verFoto('');
    if (d.foto) api('/api/saludo/foto', 'POST', {jid:jid, tipo:tipo, ver:true}).then(function(f){ if (f.ok) verFoto(f.d.imagen); });
    bElegir.onclick = function(){ archivo.click(); };
    archivo.onchange = async function(){
      var a = archivo.files && archivo.files[0]; archivo.value = '';
      if (!a) return;
      bElegir.disabled = true;
      try {
        var dataUrl = await achicarFoto(a);
        var f = await api('/api/saludo/foto', 'POST', {jid:jid, tipo:tipo, imagen:dataUrl});
        if (!f.ok) throw new Error(f.d.error || 'No se pudo guardar la imagen.');
        verFoto(f.d.imagen);
      } catch (e) { alert(e.message); }
      bElegir.disabled = false;
    };
    bQuitar.onclick = async function(){
      if (!confirm('¿Quitar la imagen de la ' + tipo + '?')) return;
      var f = await api('/api/saludo/foto', 'POST', {jid:jid, tipo:tipo, imagen:''});
      if (!f.ok) { alert(f.d.error || 'No se pudo quitar.'); return; }
      verFoto('');
    };
    bGuardar.onclick = async function(){
      bGuardar.disabled = true;
      var g2 = await api('/api/saludo', 'POST', {jid:jid, tipo:tipo, activa:sw.checked, texto:txt.value});
      bGuardar.disabled = false;
      if (!g2.ok) { alert(g2.d.error || 'No se pudo guardar.'); return; }
      bGuardar.textContent = '✅ Guardado'; setTimeout(function(){ bGuardar.textContent = '💾 Guardar'; }, 1500);
    };
    [bElegir, bQuitar, bGuardar].forEach(function(x){ x.style.cssText += ';flex:1 1 45%;width:auto;margin:0'; botones.appendChild(x); });
    caja.appendChild(tit); caja.appendChild(txt); caja.appendChild(ayuda); caja.appendChild(foto); caja.appendChild(botones); caja.appendChild(archivo);
    zona.appendChild(caja);
  });
}
// 🖥️ Info del servidor
function gb(n){ return (n/1073741824).toFixed(1); }
function med(nombre,val,pct){ var alto=pct>=85?' alto':''; return '<div class="med"><div class="lab"><span>'+nombre+'</span><span>'+val+'</span></div><div class="barra"><i class="'+alto.trim()+'" style="width:'+Math.max(2,Math.min(100,pct))+'%"></i></div></div>'; }
async function cargarServidor(){
  var r=await api('/api/servidor'); var cont=document.getElementById('srv');
  if(!r.ok){ cont.innerHTML='<div class="d" style="color:var(--suave)">No disponible.</div>'; return; }
  var d=r.d, html=''; SRV=d;
  var ramUsa=d.ram.total-d.ram.libre, ramP=Math.round(ramUsa/d.ram.total*100);
  html+=med('🧠 RAM', gb(ramUsa)+' / '+gb(d.ram.total)+' GB', ramP);
  if(d.disco){ var dUsa=d.disco.total-d.disco.libre, dP=Math.round(dUsa/d.disco.total*100); html+=med('💾 Disco', gb(d.disco.libre)+' GB libres', dP); }
  html+='<div class="med"><div class="lab"><span>⚙️ CPU</span><span>carga '+(d.carga||0).toFixed(2)+' · '+d.nucleos+' núcleos</span></div></div>';
  if(typeof LATENCIA==='number') html+='<div class="med"><div class="lab"><span>⚡ Velocidad</span><span>'+LATENCIA+' ms de respuesta</span></div></div>';
  html+='<div style="margin-top:8px">'+d.bots.map(function(b){
    return '<div class="srvbot"><div style="min-width:0"><div>'+esc(b.nombre)+(b.conectado?'':' <span class="s">(off)</span>')+'</div><div class="s">📥 '+b.recibidos+' recibidos · ⚙️ '+b.comandos+' comandos</div></div><div class="s" style="text-align:right">📤 '+b.enviadosMin+'/min<br>'+b.enviadosHora+'/hora</div></div>';
  }).join('')+'</div>';
  cont.innerHTML=html;
  pintarSalud();
}
// 👥 Grupos de sub-bots plegables: tocas el grupo y se ven sus sub-bots (se recuerda cuáles están abiertos)
var GRUPO_ABIERTO={};
function nombreGrupo(g){ var n=parseInt(String(g).slice(1),10); return 'Grupo '+(n||g); }
function abrirGrupo(g){ GRUPO_ABIERTO[g]=!GRUPO_ABIERTO[g]; if(ESTADO) pintarSesionesGuardadas(); }
// 🚗 Sub-bots en programas aparte: si Asuna se reinicia, ellos siguen conectados. Para darles los cambios
// del núcleo: "Reiniciar todos" (se acomodan otra vez de a 3) o "Reiniciar" en uno (pasa a un programa solo para él).
function pintarCarros(carros){
  var box=document.getElementById('carrosBox'); if(!box)return;
  if(!carros){ box.innerHTML=''; return; }
  var pend=carros.filter(function(c){return c.pendiente;}).length, n=carros.reduce(function(a,c){return a+c.subbots.length;},0);
  box.innerHTML='<div class="d" style="margin:10px 0 6px">🚗 '+n+' sub-bots en '+carros.length+' grupo(s)'+(pend?' · <b>⚠️ '+pend+' con cambios pendientes</b>':' · ✅ todos al día')+'</div>'+
    '<button class="sec" style="margin:0;font-size:13px" onclick="reiniciarTodosSub()">🔄 Reiniciar todos los sub-bots (aplica los cambios)</button><div id="mCarros" class="msg"></div>';
}
async function reiniciarTodosSub(){
  if(!confirm('¿Reiniciar TODOS los sub-bots? Se desconectan unos segundos y vuelven con los cambios nuevos. Asuna no se toca.'))return;
  var r=await api('/api/subbotsreiniciar','POST',{});
  vista('mCarros', r.ok?'🔄 Reiniciando… vuelven de a uno en 1 o 2 minutos.':((r.d&&r.d.error)||'No se pudo'), r.ok);
  if(r.ok) setTimeout(cargar, 15000);
}
async function reiniciarSub(){
  if(!SUBACT)return;
  if(!confirm('¿Reiniciar este sub-bot con los cambios nuevos? Pasa a un grupo solo para él (los demás sub-bots no se tocan).'))return;
  var info=document.getElementById('subPrograma'); if(info) info.textContent='🔄 Reiniciando… (unos 20 segundos)';
  var r=await api('/api/subbotreiniciar','POST',{id:SUBACT});
  if(info) info.textContent=r.ok?('✅ Listo: ahora está solo en el '+nombreGrupo(r.d.grupo)+', con los cambios nuevos.'):('❌ '+((r.d&&r.d.error)||'No se pudo'));
  if(r.ok) setTimeout(cargar, 5000);
}
// 🤖 Sub-bot: grupos y apagar/encender por grupo
var SUBACT=null, SUBNUM='', GRUPOSSUB=[];
async function abrirSub(i){
  var s=SES[i]; if(!s||!s.id)return; SUBACT=s.id; SUBNUM=(s.numero||'').replace(/[^0-9]/g,'');
  document.getElementById('subTit').textContent='🤖 '+s.nombre;
  var sp0=document.getElementById('subPrograma'); if(sp0) sp0.textContent='';
  document.getElementById('subGrupos').innerHTML='<div class="d" style="color:var(--suave)">Cargando grupos…</div>';
  document.getElementById('modalSub').classList.add('on');
  var r=await api('/api/subbot?id='+encodeURIComponent(s.id));
  if(!r.ok){ document.getElementById('subGrupos').innerHTML='<div class="d" style="color:#ff9aa5">'+esc(r.d.error||'No se pudo')+'</div>'; return; }
  GRUPOSSUB=r.d.grupos||[]; pintarGruposSub(); pintarHoraSub(r.d.horario);
  var pr=document.getElementById('subPrograma'), p=r.d.programa;
  if(pr) pr.textContent=p?('👥 '+nombreGrupo(p.grupo)+(p.companeros?' (con '+p.companeros+' sub-bot'+(p.companeros>1?'s':'')+' más)':' (solo)')+(p.pendiente?' · ⚠️ le faltan los cambios nuevos':' · ✅ al día')):'';
}
// ⏰ Apagado programado de ESTE sub-bot (se apaga y se prende solo a las horas que elijas)
var HORASUB={activo:false,desde:'23:00',hasta:'06:00'};
function pintarHoraSub(h){
  HORASUB={activo:!!(h&&h.activo),desde:(h&&h.desde)||'23:00',hasta:(h&&h.hasta)||'06:00'};
  var sw=document.getElementById('swHoraSub'); if(sw)sw.classList.toggle('on',HORASUB.activo);
  var d=document.getElementById('hsDesde'); if(d)d.value=HORASUB.desde.length===4?'0'+HORASUB.desde:HORASUB.desde;
  var a=document.getElementById('hsHasta'); if(a)a.value=HORASUB.hasta.length===4?'0'+HORASUB.hasta:HORASUB.hasta;
  var m=document.getElementById('mHoraSub'); if(m){ m.textContent=''; m.className='msg'; }
  if(h&&h.activo) vista('mHoraSub', h.apagadoAhora?'😴 Ahora está apagado por horario.':'🔔 Ahora está prendido.', true);
}
function toggleHoraSub(){ HORASUB.activo=!HORASUB.activo; var sw=document.getElementById('swHoraSub'); if(sw)sw.classList.toggle('on',HORASUB.activo); guardarHoraSub(); }
async function guardarHoraSub(){
  if(!SUBACT)return;
  var desde=(document.getElementById('hsDesde')||{}).value||'23:00', hasta=(document.getElementById('hsHasta')||{}).value||'06:00';
  var r=await api('/api/subbothorario','POST',{id:SUBACT,activo:HORASUB.activo,desde:desde,hasta:hasta});
  if(r.ok){ HORASUB={activo:!!r.d.activo,desde:r.d.desde,hasta:r.d.hasta};
    var sw=document.getElementById('swHoraSub'); if(sw)sw.classList.toggle('on',HORASUB.activo);
    vista('mHoraSub', HORASUB.activo?('⏰ Se apaga a las '+HORASUB.desde+' y se enciende a las '+HORASUB.hasta+(r.d.apagadoAhora?' · ahora está apagado':' · ahora está prendido')):'⏰ Apagado programado desactivado', true); }
  else vista('mHoraSub', (r.d&&r.d.error)||'No se pudo', false);
}
function pintarGruposSub(){
  var cont=document.getElementById('subGrupos'), info=document.getElementById('subInfo');
  var apag=GRUPOSSUB.filter(function(g){return g.apagado;}).length;
  if(info) info.innerHTML='📊 '+GRUPOSSUB.length+' grupos · 🔔 '+(GRUPOSSUB.length-apag)+' activos · 🔕 '+apag+' apagados';
  if(!GRUPOSSUB.length){ cont.innerHTML='<div class="d" style="color:var(--suave)">Este sub-bot no está en ningún grupo.</div>'; return; }
  cont.innerHTML=GRUPOSSUB.map(function(g,i){
    return '<div class="gitem"><div style="min-width:0"><div class="gn">'+esc(g.nombre)+'</div><div class="gs">'+g.miembros+' miembros · '+(g.apagado?'🔕 apagado aquí':'🔔 activo')+'</div></div><div class="sw'+(g.apagado?' on':'')+'" onclick="toggleSub('+i+')"><b></b></div></div>';
  }).join('');
}
async function apagarTodosSub(apagar){
  if(!SUBACT)return;
  if(!confirm((apagar?'¿Apagar':'¿Encender')+' este sub-bot en TODOS sus grupos?'))return;
  var r=await api('/api/subbotapagartodos','POST',{id:SUBACT,apagar:apagar});
  if(r.ok){ GRUPOSSUB.forEach(function(g){g.apagado=apagar;}); pintarGruposSub(); }
  else alert(r.d.error||'No se pudo');
}
async function toggleSub(i){
  var g=GRUPOSSUB[i]; if(!g||!SUBACT)return;
  var nuevo=!g.apagado;
  var r=await api('/api/subbotapagar','POST',{id:SUBACT,grupo:g.jid,apagar:nuevo});
  if(r.ok){ g.apagado=nuevo; pintarGruposSub(); }
  else alert(r.d.error||'No se pudo');
}
function cerrarSub(){ document.getElementById('modalSub').classList.remove('on'); SUBACT=null; }
// 🚫 Vetar el número de este sub-bot: ya no podrá pedir código (ni con #code ni en la página). No lo desconecta.
async function vetarSub(){
  if(!SUBNUM){ alert('Este sub-bot no tiene número visible.'); return; }
  if(!confirm('¿Vetar a +'+SUBNUM+'? Ya no podrá pedir código de sub-bot. (Si quieres sacarlo ya, usa también Desconectar.)')) return;
  var motivo=prompt('Motivo (opcional):','Usa otro bot')||'';
  var r=await api('/api/subbotvetar','POST',{numero:SUBNUM,vetar:true,motivo:motivo});
  alert(r.ok?'🚫 +'+r.d.numero+' quedó vetado.':(r.d.error||'No se pudo vetar.'));
}
function darOwnerSub(){ if(!SUBNUM){ alert('Este sub-bot no tiene número visible.'); return; } ownerAccion(SUBNUM, true); cerrarSub(); }
// 👑 Owners
async function darOwner(){ ownerAccion((document.getElementById('oNum')||{}).value||'', true); }
async function quitarOwner(){ ownerAccion((document.getElementById('oNum')||{}).value||'', false); }
async function ownerAccion(num, dar){
  num=String(num||'').replace(/[^0-9]/g,''); if(num.length<7){ vista('mOwner','Número no válido.',false); return; }
  if(!confirm((dar?'¿Hacer OWNER':'¿Quitar owner')+' a +'+num+'? '+(dar?'Tendrá control TOTAL del bot.':''))) return;
  var r=await api(dar?'/api/darowner':'/api/quitarowner','POST',{numero:num});
  if(r.ok){ vista('mOwner', dar?'👑 Ahora es owner: +'+r.d.numero:'✅ Quitado: +'+r.d.numero, true); cargarOwners(); }
  else vista('mOwner', r.d.error||'No se pudo', false);
}
async function cargarOwners(){
  var r=await api('/api/owners'); if(!r.ok)return;
  var o=r.d.owners||[], cont=document.getElementById('ownersLista'); if(!cont)return;
  cont.innerHTML=o.length?('<div class="d" style="margin-bottom:4px">Owners agregados ('+o.length+'):</div>'+o.map(function(x){
    var n=String(x.numero||'').replace(/[^0-9]/g,'');
    return '<div class="ses"><div class="n" style="font-size:13px">👑 '+esc(x.numero)+'</div><button class="mini" style="margin-top:0" onclick="ownerAccion(\''+n+'\',false)">Quitar</button></div>';
  }).join('')):'<div class="d" style="color:var(--suave)">Solo el owner principal. Agrega uno arriba.</div>';
}
// 🔑 Código de vinculación (recuperar si banean el número)
// 📋 Copia el código (solo letras/números, sin guiones) al portapapeles
function copiarCodigo(id, btn){
  var el=document.getElementById(id); if(!el) return;
  var txt=(el.textContent||'').replace(/[^0-9A-Za-z]/g,'');
  var ok=function(){ if(btn){ var o=btn.textContent; btn.textContent='✅ ¡Copiado!'; setTimeout(function(){ btn.textContent=o; },1600); } };
  var fallback=function(){ try{ var t=document.createElement('textarea'); t.value=txt; t.style.position='fixed'; t.style.opacity='0'; document.body.appendChild(t); t.focus(); t.select(); document.execCommand('copy'); document.body.removeChild(t); ok(); }catch(e){} };
  try{ if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(ok,fallback); } else fallback(); }catch(e){ fallback(); }
}
async function vincularPrincipal(){
  var cod=document.getElementById('pCodigo'); if(cod)cod.style.display='none';
  if(!confirm('Esto genera un código NUEVO para vincular a Asuna (el número principal). ¿Continuar?')) return;
  vista('mPrinc','⏳ Generando el código de Asuna… (puede tardar ~20s). Ten listo el WhatsApp del número principal.',true);
  var r=await api('/api/codigoprincipal','POST',{});
  if(r.ok && r.d.codigo){
    if(cod){ cod.style.display='block';
      cod.innerHTML='<div class="d">Código (válido 3 minutos) para el número PRINCIPAL:</div><div id="pCodTxt" style="font-family:Monoton,monospace;font-size:30px;color:var(--rojosoft);letter-spacing:3px;margin:8px 0;text-shadow:0 0 12px rgba(228,19,60,.5)">'+esc(r.d.codigo)+'</div><button class="sec" onclick="copiarCodigo(\'pCodTxt\',this)">📋 Copiar código</button><div class="d" style="margin-top:6px">En el WhatsApp de Asuna: ⋮ → Dispositivos vinculados → Vincular con número de teléfono → pégalo.</div>'; }
    vista('mPrinc','✅ Código generado. Vincula a Asuna.',true);
  } else vista('mPrinc', r.d.error||'No se pudo generar el código', false);
}
async function generarCodigo(){
  var num=String((document.getElementById('vNum')||{}).value||'').replace(/[^0-9]/g,'');
  var cod=document.getElementById('vCodigo'); if(cod)cod.style.display='none';
  if(num.length<10){ vista('mVinc','Escribe el número con código de país (ej: 573001234567).',false); return; }
  vista('mVinc','⏳ Generando código… (puede tardar ~20s). Ten listo el otro WhatsApp.',true);
  var r=await api('/api/codigo','POST',{numero:num});
  if(r.ok && r.d.codigo){
    if(cod){ cod.style.display='block';
      cod.innerHTML='<div class="d">Código (válido 3 minutos):</div><div id="vCodTxt" style="font-family:Monoton,monospace;font-size:30px;color:var(--rojosoft);letter-spacing:3px;margin:8px 0;text-shadow:0 0 12px rgba(228,19,60,.5)">'+esc(r.d.codigo)+'</div><button class="sec" onclick="copiarCodigo(\'vCodTxt\',this)">📋 Copiar código</button><div class="d" style="margin-top:6px">En el otro WhatsApp: ⋮ → Dispositivos vinculados → Vincular con número de teléfono → pégalo.</div>'; }
    vista('mVinc','✅ Código generado',true);
  } else vista('mVinc', r.d.error||'No se pudo generar el código', false);
}
// 🤖 Interruptor: sub-bots pueden dar código
var SUBCOD=false;
async function cargarSubcodigo(){ var r=await api('/api/subcodigo'); if(!r.ok)return; SUBCOD=!!r.d.activo; var sw=document.getElementById('swSubcod'); if(sw)sw.classList.toggle('on',SUBCOD); }
async function toggleSubcodigo(){ var nuevo=!SUBCOD; var r=await api('/api/subcodigo','POST',{activar:nuevo}); if(r.ok){ SUBCOD=!!r.d.activo; var sw=document.getElementById('swSubcod'); if(sw)sw.classList.toggle('on',SUBCOD); } else { vista('mVinc', r.d.error||'No se pudo', false); } }
// 🔴 Clave maestra + cambiar número principal (sección bloqueada)
var MAESTRA_SET=false, CP_MAESTRA='';
async function cargarMaestra(){ var r=await api('/api/maestra'); if(!r.ok)return; MAESTRA_SET=!!r.d.configurada;
  bloquearCambio();
  var h=document.getElementById('cpLockHint'); if(h)h.textContent=MAESTRA_SET?'Escribe tu clave maestra para entrar.':'Aún no tienes clave maestra. Escribe la que quieras (mín. 4): quedará guardada y solo tú la sabrás.'; }
function bloquearCambio(){ CP_MAESTRA='';
  var l=document.getElementById('cpLock'), o=document.getElementById('cpOpen'); if(l)l.classList.remove('oculto'); if(o)o.classList.add('oculto');
  var c=document.getElementById('cpClaveEntrar'); if(c)c.value=''; vista('mCpLock','',true); }
async function desbloquearCambio(){
  var clave=(document.getElementById('cpClaveEntrar')||{}).value||'';
  if(clave.length<4){ vista('mCpLock','La clave maestra debe tener al menos 4 caracteres.',false); return; }
  if(!MAESTRA_SET){ var g=await api('/api/maestra','POST',{nueva:clave}); if(!g.ok){ vista('mCpLock', g.d.error||'No se pudo guardar la clave', false); return; } MAESTRA_SET=true; }
  else { var v=await api('/api/maestra/verificar','POST',{maestra:clave}); if(!v.ok||!v.d.ok){ vista('mCpLock','Clave maestra incorrecta.',false); return; } }
  CP_MAESTRA=clave;
  var l=document.getElementById('cpLock'), o=document.getElementById('cpOpen'); if(l)l.classList.add('oculto'); if(o)o.classList.remove('oculto'); }
async function cambiarPrincipal(){
  var num=String((document.getElementById('cpNum')||{}).value||'').replace(/[^0-9]/g,''), maestra=CP_MAESTRA;
  var cod=document.getElementById('cpCodigo'); if(cod)cod.style.display='none';
  if(!maestra){ vista('mCambiar','Sesión bloqueada: vuelve a entrar con tu clave.',false); bloquearCambio(); return; }
  if(num.length<10){ vista('mCambiar','Escribe el número NUEVO con código de país.',false); return; }
  if(!confirm('⚠️ Esto DESVINCULA el número principal actual y vincula el NUEVO. Úsalo solo si estás seguro. ¿Continuar?')) return;
  vista('mCambiar','⏳ Cambiando… genera el código (puede tardar ~20s). Ten listo el WhatsApp del número nuevo.',true);
  var r=await api('/api/cambiarprincipal','POST',{numero:num,maestra:maestra});
  if(r.ok && r.d.codigo){ if(cod){ cod.style.display='block';
      cod.innerHTML='<div class="d">Código (3 min) para el número NUEVO:</div><div id="cpCodTxt" style="font-family:Monoton,monospace;font-size:28px;color:var(--rojosoft);letter-spacing:3px;margin:8px 0;text-shadow:0 0 12px rgba(228,19,60,.5)">'+esc(r.d.codigo)+'</div><button class="sec" onclick="copiarCodigo(\'cpCodTxt\',this)">📋 Copiar código</button><div class="d" style="margin-top:6px">En el WhatsApp del número nuevo: ⋮ → Dispositivos vinculados → Vincular con número de teléfono → pégalo.</div>'; }
    vista('mCambiar','✅ Código generado. Vincula el número nuevo.',true); }
  else vista('mCambiar', r.d.error||'No se pudo', false);
}
// 🌙 Apagado nocturno
var APAGADO={activo:false,desde:'23:00',hasta:'06:00'};
async function cargarApagado(){ var r=await api('/api/apagado'); if(!r.ok)return; APAGADO={activo:!!r.d.activo,desde:r.d.desde||'23:00',hasta:r.d.hasta||'06:00'};
  var sw=document.getElementById('swApagado'); if(sw)sw.classList.toggle('on',APAGADO.activo);
  var d=document.getElementById('apDesde'); if(d)d.value=APAGADO.desde; var h=document.getElementById('apHasta'); if(h)h.value=APAGADO.hasta; }
function toggleApagado(){ APAGADO.activo=!APAGADO.activo; var sw=document.getElementById('swApagado'); if(sw)sw.classList.toggle('on',APAGADO.activo); guardarApagado(); }
async function guardarApagado(){
  var desde=(document.getElementById('apDesde')||{}).value||'23:00', hasta=(document.getElementById('apHasta')||{}).value||'06:00';
  var r=await api('/api/apagado','POST',{activo:APAGADO.activo,desde:desde,hasta:hasta});
  if(r.ok){ APAGADO={activo:!!r.d.activo,desde:r.d.desde,hasta:r.d.hasta};
    vista('mApagado', APAGADO.activo?('🌙 Activado: duerme de '+APAGADO.desde+' a '+APAGADO.hasta):'☀️ Apagado nocturno desactivado', true);
    var sw=document.getElementById('swApagado'); if(sw)sw.classList.toggle('on',APAGADO.activo); }
  else vista('mApagado', r.d.error||'No se pudo', false);
}
// 📅 Anuncios programados
var PROG=[];
async function programar(){
  var txt=document.getElementById('pTxt').value, cuando=document.getElementById('pCuando').value;
  if(!txt.trim()){vista('mProg','Escribe el anuncio.',false);return;}
  if(!cuando){vista('mProg','Elige la fecha y la hora.',false);return;}
  var r=await api('/api/programar','POST',{texto:txt,cuando:new Date(cuando).getTime()});
  if(r.ok){ vista('mProg','✅ Anuncio programado.',true); document.getElementById('pTxt').value=''; cargarProgramados(); }
  else vista('mProg', r.d.error||'No se pudo', false);
}
async function cargarProgramados(){
  var r=await api('/api/programados'); if(!r.ok)return;
  PROG=r.d.programados||[];
  document.getElementById('progLista').innerHTML=PROG.length?PROG.map(function(p,i){
    return '<div class="ses"><div style="min-width:0"><div style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(p.texto)+'</div><div class="d">🕒 '+new Date(p.cuando).toLocaleString('es-CO')+'</div></div><button class="mini" style="margin-top:0" onclick="cancelarProg('+i+')">✖</button></div>';
  }).join(''):'<div class="d" style="color:var(--suave)">No hay anuncios programados.</div>';
}
function cancelarProg(i){ var p=PROG[i]; if(!p)return; if(!confirm('¿Cancelar este anuncio programado?'))return; api('/api/cancelarprog','POST',{id:p.id}).then(function(r){ if(r.ok)cargarProgramados(); }); }
// 🗑️ Borrar chat (del historial del panel, no de WhatsApp)
async function borrarChat(){
  if(!chatActual)return;
  if(!confirm('¿Borrar este chat del historial del panel? (no lo borra en WhatsApp)'))return;
  await api('/api/borrarchat','POST',{jid:chatActual});
  volverChats();
}
// 🔔 Notificaciones (avisa cuando llega un mensaje nuevo, con la app abierta)
var ULTIMOS={}, primeraCargaChats=true;
function notificar(c){
  if(!('Notification' in window) || Notification.permission!=='granted')return;
  try{ new Notification('💬 '+c.nombre,{body:c.ultimo,icon:'icono.png',tag:c.jid}); }catch(e){}
}
// 🔌 Sub-bots y 📢 anuncio
var SES=[];
function desconectar(i){
  var s=SES[i]; if(!s||!s.id)return;
  if(!confirm('¿Desconectar '+s.nombre+'? Tendrá que volver a vincularse con #code.'))return;
  api('/api/desconectar','POST',{sesion:s.id}).then(function(r){ if(r.ok){cargar();} else alert(r.d.error||'No se pudo'); });
}
async function anuncio(){
  var t=document.getElementById('anTxt').value; if(!t.trim())return;
  if(!confirm('¿Mandar este anuncio a TODOS los grupos del bot? Esto no se puede deshacer.'))return;
  vista('mAnuncio','⏳ Enviando a los grupos…',true);
  var r=await api('/api/anuncio','POST',{texto:t});
  if(r.ok){ vista('mAnuncio','✅ Enviado a '+r.d.enviados+' de '+r.d.total+' grupos',true); document.getElementById('anTxt').value=''; }
  else vista('mAnuncio', r.d.error||'No se pudo', false);
}
// 🤖 Anuncio al privado de todos los sub-bots conectados (lo manda Asuna)
async function anuncioSubs(){
  var t=document.getElementById('anSubTxt').value; if(!t.trim())return;
  if(!confirm('¿Mandar este aviso al privado de TODOS los sub-bots conectados? Esto no se puede deshacer.'))return;
  vista('mAnuncioSubs','⏳ Enviando a los sub-bots…',true);
  var r=await api('/api/anunciosubs','POST',{texto:t});
  if(r.ok){ vista('mAnuncioSubs','✅ Enviado a '+r.d.enviados+' de '+r.d.total+' sub-bots',true); document.getElementById('anSubTxt').value=''; }
  else vista('mAnuncioSubs', r.d.error||'No se pudo', false);
}
// 💬 Chats en vivo
var chatActual=null, chatNombre='', timer=null;
function esc(s){var d=document.createElement('div');d.textContent=s==null?'':String(s);return d.innerHTML;}
function hora(ts){try{return new Date(ts).toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'});}catch(e){return '';}}
function iniciarTimer(){ if(timer)return; timer=setInterval(function(){
  if(document.getElementById('app').classList.contains('oculto'))return;
  if(chatActual) abrirChat(chatActual,chatNombre,true); else cargarChats();
},4000); }
var CHATS=[];
function inicial(n){ var s=String(n||'').replace(/[^\p{L}\p{N}]/gu,'').trim(); return (s[0]||'?').toUpperCase(); }
function colorAva(s){ var h=0; s=String(s||''); for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%360; return 'linear-gradient(135deg,hsl('+h+',68%,62%),hsl('+((h+42)%360)+',68%,54%))'; }
function fecha(ts){ try{ var d=new Date(ts),h=new Date(),ayer=new Date(h.getTime()-86400000);
  if(d.toDateString()===h.toDateString()) return d.toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'});
  if(d.toDateString()===ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-CO',{day:'2-digit',month:'2-digit'}); }catch(e){return '';} }
function fechaSep(ts){ try{ var d=new Date(ts),h=new Date(),ayer=new Date(h.getTime()-86400000);
  if(d.toDateString()===h.toDateString()) return 'Hoy';
  if(d.toDateString()===ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-CO',{day:'2-digit',month:'2-digit',year:'numeric'}); }catch(e){return '';} }
var FOTOS={}; // jid -> url de la foto (o null si no tiene)
function avatar(c,grande){
  var f=FOTOS[c.jid];
  var img=f?'<img src="'+esc(f)+'" onerror="this.remove()">':'';
  return '<div class="ava'+(grande?' big':'')+'" style="background:'+colorAva(c.jid)+'">'+(c.esGrupo?'👥':esc(inicial(c.nombre)))+img+'</div>';
}
let consultaGruposChats;
function gruposActualesChats(){
  const ciclo = cicloAcceso;
  if (!consultaGruposChats || consultaGruposChats.ciclo !== ciclo
      || Date.now() >= consultaGruposChats.vence) {
    const consulta = {ciclo, vence:Infinity};
    consulta.resultado = api('/api/grupos').then(r => {
      const grupos = r.ok && Array.isArray(r.d.grupos) ? r.d.grupos : null;
      consulta.vence = Date.now() + (grupos ? 30000 : 4000);
      return new Set((grupos || []).map(g => g.jid).filter(esJidGrupo));
    });
    consultaGruposChats = consulta;
  }
  return consultaGruposChats.resultado;
}
function esJidGrupo(jid){
  return typeof jid === 'string' && jid.endsWith('@g.us');
}
async function cargarChats(){
  const ciclo = cicloAcceso;
  const [r, miembros] = await Promise.all([api('/api/chats'), gruposActualesChats()]);
  if (!accesoVigente(ciclo)) return;
  const chats = r.ok && Array.isArray(r.d.chats) ? r.d.chats : CHATS;
  CHATS = chats.filter(c => miembros.has(c.jid));
  if(!primeraCargaChats){ CHATS.forEach(function(c){ if(ULTIMOS[c.jid] && c.ultimoTs>ULTIMOS[c.jid] && c.ultimo.indexOf('Tú: ')!==0) notificar(c); }); }
  CHATS.forEach(function(c){ ULTIMOS[c.jid]=c.ultimoTs; }); primeraCargaChats=false;
  pintarChats();
  cargarFotos();
}
async function cargarFotos(){
  var faltan=CHATS.map(function(c){return c.jid;}).filter(function(j){ return !(j in FOTOS); });
  if(!faltan.length)return;
  var r=await api('/api/fotos','POST',{jids:faltan});
  if(!r.ok||!r.d.fotos)return;
  var cambio=false;
  for(var j in r.d.fotos){ FOTOS[j]=r.d.fotos[j]; cambio=true; }
  if(cambio) pintarChats();
}
var verArchivados=false;
function toggleArchivados(){ verArchivados=!verArchivados; pintarChats(); }
function itemChat(c,i){ return '<div class="chatit" onclick="abrirChatIdx('+i+')">'+avatar(c)+'<div class="ci"><div class="cn">'+esc(c.nombre)+'</div><div class="cu">'+esc(c.ultimo)+'</div></div><div class="cmeta"><div class="ch">'+fecha(c.ultimoTs)+'</div></div></div>'; }
function pintarChats(){
  var q=((document.getElementById('chatBuscar')||{}).value||'').toLowerCase().trim();
  var cont=document.getElementById('chatLista');
  if(!CHATS.length){ cont.innerHTML='<div class="d" style="color:var(--suave);font-size:13px">Todavía no hay mensajes de tus grupos.</div>'; return; }
  var activos='', archivados='', nArch=0;
  for(var i=0;i<CHATS.length;i++){ var c=CHATS[i];
    if(q && (String(c.nombre)+' '+(c.numero||'')).toLowerCase().indexOf(q)<0) continue;
    if(c.archivado){ nArch++; archivados+=itemChat(c,i); } else { activos+=itemChat(c,i); }
  }
  var html=activos;
  if(nArch){ var abierto=verArchivados||!!q;
    html+='<div class="archhdr" onclick="toggleArchivados()">📂 Archivados ('+nArch+') <span>'+(abierto?'▲':'▼')+'</span></div>'+(abierto?archivados:''); }
  cont.innerHTML=html||'<div class="d" style="color:var(--suave)">Sin resultados.</div>';
}
function abrirChatIdx(i){ var c=CHATS[i]; if(c) abrirChat(c.jid,c.nombre); }
async function abrirChat(jid,nombre,silencio){
  if (!esJidGrupo(jid) || !T) return;
  const ciclo = cicloAcceso;
  chatActual=jid; chatNombre=nombre||'';
  const miembros = await gruposActualesChats();
  if (chatActual !== jid || !accesoVigente(ciclo)) return;
  if (!miembros.has(jid)) { volverChats(); return; }
  if(!silencio){ var ep=document.getElementById('emojiPanel'); if(ep)ep.classList.add('oculto'); cancelarAudio(); actualizarBotonEnvio(); }
  var bus=document.getElementById('chatBuscar'); if(bus) bus.style.display='none';
  document.getElementById('chatLista').classList.add('oculto');
  document.getElementById('chatConv').classList.remove('oculto');
  var r=await api('/api/chat?jid='+encodeURIComponent(jid));
  if (chatActual !== jid || !accesoVigente(ciclo)) return;
  if (r.d.restringido || r.status === 403 || r.status === 404) {
    document.getElementById('chatMsgs').textContent='';
    document.getElementById('chatTitulo').textContent='';
    volverChats(); return;
  }
  if(!r.ok)return;
  var cc={jid:jid,nombre:r.d.nombre||nombre||'Chat',esGrupo:r.d.esGrupo};
  document.getElementById('chatTitulo').innerHTML='<div style="display:flex;align-items:center;gap:10px">'+avatar(cc,true)+'<div style="min-width:0"><div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(cc.nombre)+'</div>'+(r.d.numero?'<div class="d" style="font-size:12px;color:var(--suave)">'+esc(r.d.numero)+'</div>':'')+'</div></div>';
  var cont=document.getElementById('chatMsgs');
  var abajo = cont.scrollHeight-cont.scrollTop-cont.clientHeight < 60;
  var buf='', ult='';
  (r.d.mensajes||[]).forEach(function(m){
    var dd=new Date(m.ts).toDateString();
    if(dd!==ult){ ult=dd; buf+='<div class="fsep"><span>'+esc(fechaSep(m.ts))+'</span></div>'; }
    buf+='<div class="burbuja '+(m.fromMe?'mia':'suya')+'">'+((!m.fromMe&&r.d.esGrupo)?'<span class="q">'+esc(m.deNombre)+'</span>':'')+esc(m.texto)+'<span class="h">'+hora(m.ts)+(m.fromMe?'<span class="tick">✓✓</span>':'')+'</span></div>';
  });
  cont.innerHTML=buf||'<div class="d" style="color:var(--suave)">Sin mensajes todavía.</div>';
  if(abajo||!silencio) cont.scrollTop=cont.scrollHeight;
}
function volverChats(recargar = true){
  chatActual = null;
  document.getElementById('chatConv').classList.add('oculto');
  document.getElementById('chatLista').classList.remove('oculto');
  document.getElementById('chatMsgs').textContent = '';
  document.getElementById('chatTitulo').textContent = '';
  const bus = document.getElementById('chatBuscar');
  if (bus) bus.style.display = '';
  if (recargar) cargarChats();
}
async function responder(){
  var txt=document.getElementById('chatTxt').value;
  if(!txt.trim()){return;}
  var r=await api('/api/responder','POST',{jid:chatActual,texto:txt});
  if(r.ok){ var ct=document.getElementById('chatTxt'); ct.value=''; ct.style.height=''; actualizarBotonEnvio(); vista('mChat','✅ Enviado',true); setTimeout(function(){document.getElementById('mChat').className='msg';},1500); abrirChat(chatActual,chatNombre,true); }
  else vista('mChat', r.d.error||'No se pudo', false);
}
document.getElementById('clave').addEventListener('keydown',function(e){if(e.key==='Enter')entrar();});
// ✍️ Enter envía (Shift+Enter = salto de línea); la cajita crece sola; cambia 🎤/➤
function actualizarBotonEnvio(){ var ct=document.getElementById('chatTxt'); if(!ct)return; var hay=ct.value.trim().length>0;
  var m=document.getElementById('btnMic'), s=document.getElementById('btnEnviar');
  if(m)m.classList.toggle('oculto',hay); if(s)s.classList.toggle('oculto',!hay); }
(function(){ var ct=document.getElementById('chatTxt'); if(!ct)return;
  ct.addEventListener('keydown',function(e){ if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); responder(); } });
  ct.addEventListener('input',function(){ ct.style.height='auto'; ct.style.height=Math.min(130,ct.scrollHeight)+'px'; actualizarBotonEnvio(); });
})();
// 😊 Emojis
var EMOJIS='😀 😁 😂 🤣 😊 😍 😘 😎 🤩 🥳 😇 🙂 😉 😌 😋 😜 🤗 🤔 😐 😴 😭 😢 😤 😡 🤬 😏 👍 👎 👏 🙏 💪 🙌 👌 ✌️ 🤝 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💕 ✨ 🔥 🎉 🎁 💯 ✅ ❌ ⚠️ ⭐ 🌹 🥀 💰 🤖 📢 🎵 🥺 😅'.split(' ');
function toggleEmojis(){ var p=document.getElementById('emojiPanel'); if(!p)return;
  if(!p.innerHTML) p.innerHTML=EMOJIS.map(function(e){return '<button type="button" onclick="ponerEmoji(\''+e+'\')">'+e+'</button>';}).join('');
  p.classList.toggle('oculto'); }
function ponerEmoji(e){ var t=document.getElementById('chatTxt'); if(!t)return; t.value+=e; t.focus(); actualizarBotonEnvio(); }
// 🎤 Notas de voz
var mediaRec=null, audioChunks=[], recTimer=null, recStart=0, recStream=null;
function limpiarRec(){ clearInterval(recTimer); recTimer=null; if(recStream){try{recStream.getTracks().forEach(function(t){t.stop();});}catch(e){} recStream=null;} var g=document.getElementById('grabando'); if(g)g.classList.add('oculto'); }
async function grabarAudio(){
  if(mediaRec)return;
  if(!navigator.mediaDevices||!window.MediaRecorder){ alert('Este navegador no permite grabar audio aquí.'); return; }
  try{ recStream=await navigator.mediaDevices.getUserMedia({audio:true}); }
  catch(e){ alert('Para mandar notas de voz, dale permiso al micrófono.'); return; }
  audioChunks=[];
  try{ mediaRec=new MediaRecorder(recStream); }catch(e){ try{mediaRec=new MediaRecorder(recStream,{mimeType:'audio/webm'});}catch(e2){ alert('No pude grabar en este dispositivo.'); limpiarRec(); return; } }
  mediaRec.ondataavailable=function(e){ if(e.data&&e.data.size>0)audioChunks.push(e.data); };
  mediaRec.start(); recStart=Date.now();
  var g=document.getElementById('grabando'); if(g)g.classList.remove('oculto');
  recTimer=setInterval(function(){ var s=Math.floor((Date.now()-recStart)/1000); var el=document.getElementById('recTime'); if(el)el.textContent=Math.floor(s/60)+':'+('0'+(s%60)).slice(-2); if(s>=120)enviarAudio(); },300);
}
function cancelarAudio(){ if(mediaRec){ try{mediaRec.stop();}catch(e){} } mediaRec=null; audioChunks=[]; limpiarRec(); }
function enviarAudio(){
  if(!mediaRec){ limpiarRec(); return; }
  var dur=Date.now()-recStart, mime=mediaRec.mimeType||'audio/webm', mr=mediaRec; mediaRec=null;
  mr.addEventListener('stop',function(){
    limpiarRec();
    if(dur<400||!audioChunks.length) return;
    var blob=new Blob(audioChunks,{type:mime});
    var reader=new FileReader(); reader.onloadend=function(){ subirAudio(reader.result, blob.type); }; reader.readAsDataURL(blob);
  },{once:true});
  try{ mr.stop(); }catch(e){ limpiarRec(); }
}
async function subirAudio(dataUrl, mime){
  vista('mChat','⏳ Enviando nota de voz…',true);
  var r=await api('/api/responderaudio','POST',{jid:chatActual,audio:dataUrl,mime:mime});
  if(r.ok){ vista('mChat','✅ Nota de voz enviada',true); setTimeout(function(){var m=document.getElementById('mChat');if(m)m.className='msg';},1500); abrirChat(chatActual,chatNombre,true); }
  else vista('mChat', r.d.error||'No se pudo enviar el audio', false);
}
// 📥 Botón "Instalar app": aparece cuando el navegador deja instalar (HTTPS + no instalada aún)
var promptInstalar=null;
window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();promptInstalar=e;document.getElementById('btnInstalar').classList.remove('oculto');});
window.addEventListener('appinstalled',function(){promptInstalar=null;document.getElementById('btnInstalar').classList.add('oculto');});
async function instalar(){
  if(!promptInstalar){ alert('Para instalarla, abre el menú del navegador (⋮) y toca "Instalar app" o "Agregar a pantalla de inicio".'); return; }
  promptInstalar.prompt();
  try{ await promptInstalar.userChoice; }catch(e){}
  promptInstalar=null; document.getElementById('btnInstalar').classList.add('oculto');
}
// ⬆️ Aviso "Actualizar app" — SOLO para cambios del APK en sí (el contenido ya se actualiza solo).
// 👉 Sube APK_VERSION cada vez que cambie algo NATIVO del APK (apk.yml), NO por cambios de la página.
var APK_VERSION=7, URL_APK='https://github.com/johandavidperez33-cmd/asuna-control/releases/download/apk/AsunaControl.apk';
// La versión del APK instalado viene en la dirección (?apk=N), que pone el propio APK. Si no hay, es viejo/navegador.
function apkInstalado(){ try{ return Number(new URLSearchParams(location.search).get('apk'))||0; }catch(e){ return 0; } }
function revisarActualizacion(){
  if(apkInstalado()>=APK_VERSION) return;              // ya tiene el APK más nuevo
  var dis=0; try{ dis=Number(localStorage.getItem('apk_dismiss'))||0; }catch(e){}
  if(dis>=APK_VERSION) return;                          // lo cerró para esta versión
  var b=document.getElementById('updBanner'); if(b) b.classList.remove('oculto');
}
function actualizarApp(){
  if(apkInstalado()<5){
    var b=document.getElementById('updBanner'); if(b)b.classList.add('oculto');
  }
  location.href=URL_APK;
}
function cerrarUpd(){ try{localStorage.setItem('apk_dismiss',String(APK_VERSION));}catch(e){} var b=document.getElementById('updBanner'); if(b)b.classList.add('oculto'); }
revisarActualizacion();
// 📱 Modo app: registra el service worker (con HTTPS). GitHub Pages es HTTPS, así que funciona.
if('serviceWorker' in navigator && location.protocol==='https:'){ navigator.serviceWorker.register('sw.js').catch(function(){}); }

(function vigilarVersionWeb(){
  const script = document.currentScript;
  const aviso = document.getElementById('actualizacionWeb');
  if (!script || !aviso) return;
  const version = new URL(script.src).search;
  const boton = aviso.querySelector('button');
  let destino, temporizador, consultando = false;
  function actualizar(){
    if (!destino) return;
    const url = new URL(location.href);
    url.searchParams.set('versionWeb', destino);
    location.replace(url.href);
  }
  function programar(){
    clearTimeout(temporizador);
    if (!destino || document.hidden) return;
    temporizador = setTimeout(function(){
      if (!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')) actualizar();
    }, 30000);
  }
  boton.onclick = actualizar;
  const manual = document.getElementById('buscarVersion');
  const estado = document.getElementById('estadoVersion');
  if (manual) manual.onclick = () => destino ? actualizar() : comprobar(true);
  async function comprobar(pedido){
    if (consultando || document.hidden || destino) return;
    consultando = true;
    if (manual) manual.disabled = true;
    if (pedido === true) estado.textContent = 'Buscando actualización…';
    try {
      const url = new URL('index.html', location.href);
      url.searchParams.set('comprobar', Date.now());
      const r = await fetch(url, {cache:'no-store', signal:AbortSignal.timeout(12000)});
      if (!r.ok) throw new Error();
      const pagina = new DOMParser().parseFromString(await r.text(), 'text/html');
      const src = pagina.querySelector('script[src^="app.js?"]')?.getAttribute('src');
      if (!src) throw new Error();
      const nueva = new URL(src, url);
      if (nueva.search === version) { if (pedido === true) estado.textContent = 'Ya tienes la última versión.'; return; }
      destino = nueva.searchParams.get('v');
      if (!destino) return;
      aviso.hidden = false;
      programar();
    } catch { if (pedido === true) estado.textContent = 'No se pudo comprobar la versión. Intenta de nuevo.'; } finally { consultando = false; if (manual) manual.disabled = false; }
  }
  for (const evento of ['pointerdown','keydown','focusout']) document.addEventListener(evento, programar, {passive:true});
  document.addEventListener('visibilitychange', function(){ programar(); comprobar(); });
  setInterval(comprobar, 60000);
  comprobar();
})();

const accesoDispositivo = 'asuna_acceso_dispositivo_v1';
const azar = n => crypto.getRandomValues(new Uint8Array(n));
const codificar = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decodificar = texto => Uint8Array.from(atob(texto), c => c.charCodeAt(0));

async function claveDispositivo(id, sal){
  const cred = await navigator.credentials.get({publicKey:{
    challenge:azar(32), allowCredentials:[{type:'public-key',id:decodificar(id)}],
    userVerification:'required', extensions:{prf:{eval:{first:sal}}}
  }});
  const bytes = cred?.getClientExtensionResults().prf?.results?.first;
  if (!bytes) throw new Error('sin-prf');
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt','decrypt']);
}

const biometriaAndroid = window.AsunaBiometria;
let solicitudAndroid;
if (biometriaAndroid) {
  biometriaAndroid.onmessage = evento => {
    if (!solicitudAndroid) return;
    const resolver = solicitudAndroid;
    solicitudAndroid = null;
    resolver(JSON.parse(evento.data));
  };
}
async function pedirBiometria(accion, clave){
  if (solicitudAndroid) return {error:'La verificación anterior sigue en curso.'};
  return new Promise((resolver, rechazar) => {
    solicitudAndroid = resolver;
    try { biometriaAndroid.postMessage(JSON.stringify({accion, clave})); }
    catch(e) { solicitudAndroid = null; rechazar(e); }
  });
}
let huellaAndroidGuardada = false;

async function accesoConHuella(){
  const boton = document.getElementById('huella');
  if (boton.disabled || panelEnPausa || document.hidden || T) return;
  const registro = biometriaAndroid ? huellaAndroidGuardada : localStorage.getItem(accesoDispositivo);
  const campo = document.getElementById('clave');
  if (!registro && !campo.value) { vista('mLogin','Para activar la huella escribe la clave del panel una vez.',false); campo.focus(); return; }
  const ciclo = ++cicloAcceso;
  boton.disabled = true;
  try {
    let respuesta;
    if (biometriaAndroid) {
      if (registro) {
        const huella = await pedirBiometria('entrar');
        if (!accesoVigente(ciclo)) return;
        if (huella.estado === 401) await olvidarHuella();
        if (!huella.token) { vista('mLogin',huella.error,false); return; }
        respuesta = {ok:true,d:{token:huella.token}};
      } else {
        const clave = campo.value;
        respuesta = await api('/api/login','POST',{clave});
        if (!accesoVigente(ciclo)) return;
        if (respuesta.ok && respuesta.d.token) {
          const huella = await pedirBiometria('activar', clave);
          if (!huella.ok) { vista('mLogin',huella.error,false); return; }
        }
      }
    } else if (registro) {
      const datos = JSON.parse(registro);
      const llave = await claveDispositivo(datos.id, decodificar(datos.sal));
      const claro = await crypto.subtle.decrypt({name:'AES-GCM',iv:decodificar(datos.iv)}, llave, decodificar(datos.cifrado));
      respuesta = await api('/api/login','POST',{clave:new TextDecoder().decode(claro)});
      if (respuesta.status === 401) olvidarHuella();
    } else {
      const clave = campo.value;
      respuesta = await api('/api/login','POST',{clave});
      if (respuesta.ok && respuesta.d.token) {
        const cred = await navigator.credentials.create({publicKey:{
          rp:{name:'Asuna Control'},user:{id:azar(32),name:'panel-asuna',displayName:'Asuna Control'},
          challenge:azar(32),pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
          authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required'},
          extensions:{prf:{}}
        }});
        if (!cred?.getClientExtensionResults().prf?.enabled) throw new Error('sin-prf');
        const id = codificar(cred.rawId), sal = azar(32), iv = azar(12);
        const llave = await claveDispositivo(id,sal);
        const cifrado = await crypto.subtle.encrypt({name:'AES-GCM',iv},llave,new TextEncoder().encode(clave));
        localStorage.setItem(accesoDispositivo,JSON.stringify({id,sal:codificar(sal),iv:codificar(iv),cifrado:codificar(cifrado)}));
        prepararHuella();
      }
    }
    if (!accesoVigente(ciclo)) return;
    if (!respuesta.ok || !respuesta.d.token) { vista('mLogin',respuesta.d.error || 'No se pudo entrar.',false); return; }
    iniciarSesion(respuesta.d.token, ciclo);
  } catch(e) {
    if (accesoVigente(ciclo)) vista('mLogin',e.name==='NotAllowedError'?'Confirmación cancelada o no disponible. Puedes entrar con tu clave.':'Este acceso no está disponible aquí. Puedes entrar con tu clave o configurarlo en Chrome.',false);
  } finally {
    await prepararHuella();
    boton.disabled = false;
    pedirHuellaAlAbrir();
  }
}
async function olvidarHuella(){
  if (biometriaAndroid) {
    const resultado = await pedirBiometria('quitar');
    if (!resultado.ok) { vista('mLogin',resultado.error,false); return; }
  } else {
    localStorage.removeItem(accesoDispositivo);
  }
  await prepararHuella();
}
async function prepararHuella(){
  const boton = document.getElementById('huella');
  if (!boton) return;
  if (biometriaAndroid) {
    const estado = await pedirBiometria('estado');
    if (estado.error) return;
    huellaAndroidGuardada = !!estado.guardado;
    boton.hidden = !estado.disponible;
    boton.textContent = huellaAndroidGuardada ? 'Entrar con huella' : 'Activar huella en este dispositivo';
    document.getElementById('olvidarHuella').hidden = !huellaAndroidGuardada;
    return;
  }
  const guardado = !!localStorage.getItem(accesoDispositivo);
  document.getElementById('olvidarHuella').hidden = !guardado;
  boton.textContent = guardado ? 'Entrar con huella' : 'Activar huella en este dispositivo';
  try { boton.hidden = !(window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { boton.hidden = true; }
}
let huellaAlAbrir = true;
function pedirHuellaAlAbrir(){
  const boton = document.getElementById('huella');
  if (!huellaAlAbrir || !biometriaAndroid || !huellaAndroidGuardada || T
      || panelEnPausa || document.hidden || boton.hidden || boton.disabled || solicitudAndroid) return;
  huellaAlAbrir = false;
  accesoConHuella();
}
function bloquearPanel(){
  if (panelEnPausa) return;
  panelEnPausa = true;
  huellaAlAbrir = true;
  salir();
}
function reanudarPanel(){
  if (document.hidden) return;
  panelEnPausa = false;
  pedirHuellaAlAbrir();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) bloquearPanel();
  else reanudarPanel();
});
window.addEventListener('pagehide', bloquearPanel);
window.addEventListener('pageshow', reanudarPanel);
prepararHuella().then(reanudarPanel);

// 🎓 Videos del ayudante (#ayudante): ver, subir y borrar
var AYV=[];
function mb(n){ return (n/1048576).toFixed(1)+' MB'; }
async function cargarVideosAyudante(){
  var r=await api('/api/ayudante/videos'); var box=document.getElementById('ayLista'); if(!box)return;
  if(!r.ok){ box.innerHTML='<div class="d">No pude cargar los videos.</div>'; return; }
  AYV=r.d.videos||[];
  box.innerHTML=AYV.length?AYV.map(function(v,i){
    return '<div class="gitem"><div style="min-width:0"><div class="gn" style="font-size:13px">🎬 '+esc(v.tema)+(v.fabrica?' <span class="gs">(de fábrica)</span>':'')+'</div><div class="gs">'+esc(v.para||'')+(v.para?' · ':'')+mb(v.peso||0)+'</div></div>'+
      '<button class="sec" style="width:auto;padding:6px 10px" onclick="borrarVideoAyudante('+i+')">🗑️</button></div>';
  }).join(''):'<div class="d">No hay videos.</div>';
}
async function subirVideoAyudante(){
  var tema=(document.getElementById('ayTema').value||'').trim(); var f=(document.getElementById('ayArchivo').files||[])[0];
  // El APK viejo (versión 6 o menos) no abre el selector de archivos: hay que actualizar la app.
  var apk=apkInstalado(); if(apk>0 && apk<7 && !f){ vista('mAy','📲 Actualiza la app (botón "Actualizar app") para poder elegir videos.',false); return; }
  if(!tema){ vista('mAy','Escribe el tema del video.',false); return; }
  if(!f){ vista('mAy','Elige un video.',false); return; }
  if(f.size>30*1048576){ vista('mAy','El video pesa más de 30 MB.',false); return; }
  vista('mAy','⏳ Subiendo '+mb(f.size)+'…',true);
  var b64=await new Promise(function(ok,no){ var rd=new FileReader(); rd.onload=function(){ ok(String(rd.result).replace(/^data:[^,]*,/,'')); }; rd.onerror=no; rd.readAsDataURL(f); });
  var r=await api('/api/ayudante/video','POST',{tema:tema,video:b64});
  if(r.ok){ vista('mAy','✅ Video guardado para el tema '+r.d.tema,true); document.getElementById('ayTema').value=''; document.getElementById('ayArchivo').value=''; cargarVideosAyudante(); }
  else vista('mAy',r.d.error||'No se pudo subir',false);
}
async function borrarVideoAyudante(i){
  var v=AYV[i]; if(!v||!confirm('¿Borrar el video "'+v.tema+'"?'))return;
  var r=await api('/api/ayudante/borrar','POST',{tema:v.tema});
  if(r.ok){ vista('mAy','🗑️ Video borrado',true); cargarVideosAyudante(); } else vista('mAy',r.d.error||'No se pudo borrar',false);
}

// ⋮ Categorías: el menú de tres puntos muestra solo las tarjetas de la categoría elegida.
var CATS={inicio:'🏠 Inicio',chats:'💬 Chats',dinero:'💰 Dinero',grupos:'🏷️ Grupos',vincular:'🔗 Vincular',ayudante:'🎓 Ayudante',ajustes:'⚙️ Ajustes',todo:'📋 Todo'};
function menuCat(abrir){
  var m=document.getElementById('catMenu'), b=document.getElementById('catBtn');
  var ver=abrir===undefined?m.classList.contains('oculto'):abrir;
  m.classList.toggle('oculto',!ver); b.setAttribute('aria-expanded',ver?'true':'false');
}
function verCat(c){
  if(!CATS[c])c='inicio';
  document.querySelectorAll('#app .card[data-cat]').forEach(function(el){ el.classList.toggle('oculto',c!=='todo'&&el.dataset.cat!==c); });
  document.querySelectorAll('#catMenu button').forEach(function(el){ el.classList.toggle('act',el.dataset.ir===c); });
  document.getElementById('catTitulo').textContent=CATS[c];
  try{ localStorage.setItem('asunaCat',c); }catch(e){}
  menuCat(false); window.scrollTo(0,0);
}
document.addEventListener('click',function(e){ if(!e.target.closest('.catbar'))menuCat(false); });
document.addEventListener('keydown',function(e){ if(e.key==='Escape')menuCat(false); });
(function(){ var c='inicio'; try{ c=localStorage.getItem('asunaCat')||'inicio'; }catch(e){} verCat(c); })();
