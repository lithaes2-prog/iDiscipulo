(() => {
  let grupos = [], grupoActual = null;
  const $ = id => document.getElementById(id);
  const api = (url, options={}) => llamarApi(url, { ...options, headers: { 'Content-Type':'application/json', ...(options.headers||{}) } });
  function mensaje(texto, error=false) { $('mensaje').innerHTML = `<div class="ag-message ${error?'error':''}">${escapar(texto)}</div>`; }
  function escapar(v='') { return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  async function iniciar(){
    const usuario = await protegerDashboard(['Administrador']); if(!usuario) return;
    document.querySelectorAll('[data-cerrar]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.cerrar).classList.remove('open')));
    $('nuevoGrupo').addEventListener('click', nuevoGrupo); $('formGrupo').addEventListener('submit', guardarGrupo); $('formEstudiante').addEventListener('submit', asignarEstudiante); $('formClase').addEventListener('submit',guardarClase);
    await Promise.all([cargarDocentes(),cargarGrupos()]);
  }
  async function cargarDocentes(){ const rows=await api('/api/admin/docentes'); $('docenteGrupo').innerHTML='<option value="">Selecciona un maestro</option>'+rows.map(x=>`<option value="${escapar(x.id)}">${escapar(x.nombre)} (${escapar(x.tipo)})</option>`).join(''); }
  async function cargarGrupos(){
    try { grupos=await api('/api/admin/grupos'); $('totalGrupos').textContent=grupos.length; $('gruposActivos').textContent=grupos.filter(g=>Number(g.estado)===1).length; $('totalAsignados').textContent=grupos.reduce((n,g)=>n+Number(g.total_estudiantes||0),0);
      $('listaGrupos').innerHTML=grupos.length?grupos.map(g=>`<article class="ag-row"><div><strong>${escapar(g.nombre)}</strong><small>${escapar(g.rango_edades||'Edades por definir')} · ${escapar(g.maestro||'Sin maestro')} · ${g.total_estudiantes} estudiante(s) <span class="ag-pill">${Number(g.estado)?'Activo':'Inactivo'}</span></small></div><div class="ag-actions"><button data-ver="${escapar(g.id_grupo)}" title="Ver estudiantes">Ver</button><button data-editar="${escapar(g.id_grupo)}" title="Editar">Editar</button><button class="${Number(g.estado)?'danger':''}" data-estado="${escapar(g.id_grupo)}" data-activo="${Number(g.estado)?'0':'1'}">${Number(g.estado)?'Desactivar':'Activar'}</button></div></article>`).join(''):'<p class="ag-muted">Todavía no hay grupos registrados.</p>';
      $('listaGrupos').querySelectorAll('[data-ver]').forEach(b=>b.onclick=()=>verGrupo(b.dataset.ver)); $('listaGrupos').querySelectorAll('[data-editar]').forEach(b=>b.onclick=()=>editarGrupo(b.dataset.editar)); $('listaGrupos').querySelectorAll('[data-estado]').forEach(b=>b.onclick=()=>cambiarEstado(b.dataset.estado,b.dataset.activo==='1'));
    } catch(e){mensaje(e.message,true);}
  }
  function nuevoGrupo(){ $('formGrupo').reset();$('grupoId').value='';$('tituloModal').textContent='Crear grupo';$('modalGrupo').classList.add('open'); }
  function editarGrupo(id){const g=grupos.find(x=>x.id_grupo===id);if(!g)return;$('formGrupo').reset();$('grupoId').value=id;$('nombreGrupo').value=g.nombre;$('edadesGrupo').value=g.rango_edades||'';$('descripcionGrupo').value=g.descripcion||'';$('docenteGrupo').value=g.docente_asig_id;$('tituloModal').textContent='Editar grupo';$('modalGrupo').classList.add('open');}
  async function guardarGrupo(e){e.preventDefault();const id=$('grupoId').value;const datos={nombre:$('nombreGrupo').value, rango_edades:$('edadesGrupo').value, descripcion:$('descripcionGrupo').value, docente_asig_id:$('docenteGrupo').value};try{const r=await api(id?`/api/admin/grupos/${encodeURIComponent(id)}`:'/api/admin/grupos',{method:id?'PUT':'POST',body:JSON.stringify(datos)});mensaje(r.mensaje);$('modalGrupo').classList.remove('open');await cargarGrupos();}catch(err){mensaje(err.message,true);}}
  async function cambiarEstado(id,activo){if(!confirm(activo?'¿Activar este grupo?':'¿Desactivar este grupo?'))return;try{const r=await api(`/api/admin/grupos/${encodeURIComponent(id)}/estado`,{method:'PATCH',body:JSON.stringify({activo})});mensaje(r.mensaje);await cargarGrupos();if(grupoActual===id&&!activo){grupoActual=null;$('detalleGrupo').innerHTML='';$('clasesGrupo').innerHTML='';$('tituloDetalle').textContent='Estudiantes del grupo';}}catch(e){mensaje(e.message,true);}}
  async function verGrupo(id){grupoActual=id;const g=grupos.find(x=>x.id_grupo===id);$('tituloDetalle').textContent=`Estudiantes · ${g?.nombre||''}`;$('ayudaDetalle').textContent='Administra la matrícula de estudiantes de este grupo.';try{const rows=await api(`/api/admin/grupos/${encodeURIComponent(id)}/estudiantes`);$('detalleGrupo').innerHTML=`<button class="ag-btn gold" id="agregarEstudiante">+ Asignar estudiante</button><div class="ag-students">${rows.length?rows.map(x=>`<div class="ag-student"><div><strong>${escapar(x.nombre)} ${escapar(x.apellido)}</strong><small>${escapar(x.correo)}</small></div><button class="ag-actions danger" data-retirar="${escapar(x.id)}">Retirar</button></div>`).join(''):'<p class="ag-muted">No hay estudiantes asignados todavía.</p>'}</div>`;$('agregarEstudiante').onclick=abrirAsignacion;$('detalleGrupo').querySelectorAll('[data-retirar]').forEach(b=>b.onclick=()=>retirarEstudiante(b.dataset.retirar));await cargarClases(id);}catch(e){mensaje(e.message,true);}}
  async function abrirAsignacion(){try{const rows=await api(`/api/admin/estudiantes-disponibles?grupo=${encodeURIComponent(grupoActual)}`);const disponibles=rows.filter(x=>!Number(x.asignado));$('estudianteSelect').innerHTML='<option value="">Selecciona un estudiante</option>'+disponibles.map(x=>`<option value="${escapar(x.id)}">${escapar(x.nombre)} · ${escapar(x.correo)}</option>`).join('');if(!disponibles.length){mensaje('No hay estudiantes activos disponibles para asignar.',true);return;}$('modalEstudiante').classList.add('open');}catch(e){mensaje(e.message,true);}}
  async function asignarEstudiante(e){e.preventDefault();try{const r=await api(`/api/admin/grupos/${encodeURIComponent(grupoActual)}/estudiantes`,{method:'POST',body:JSON.stringify({estudiante_id:$('estudianteSelect').value})});mensaje(r.mensaje);$('modalEstudiante').classList.remove('open');await cargarGrupos();await verGrupo(grupoActual);}catch(err){mensaje(err.message,true);}}
  async function retirarEstudiante(id){if(!confirm('¿Retirar este estudiante del grupo? Su historial se conservará.'))return;try{const r=await api(`/api/admin/grupos/${encodeURIComponent(grupoActual)}/estudiantes/${encodeURIComponent(id)}`,{method:'DELETE'});mensaje(r.mensaje);await cargarGrupos();await verGrupo(grupoActual);}catch(e){mensaje(e.message,true);}}
  async function cargarClases(id){
    try {
      const clases=await api(`/api/admin/grupos/${encodeURIComponent(id)}/clases`);
      $('clasesGrupo').innerHTML=`<button class="ag-btn gold" id="nuevaClase">+ Crear clase</button><div class="ag-students">${clases.length?clases.map(c=>`<div class="ag-student"><div><strong>${escapar(c.titulo)}</strong><small>${escapar(new Date(c.fecha).toLocaleString('es-CO'))} · ${Number(c.estado)?'Activa':'Inactiva'}</small></div></div>`).join(''):'<p class="ag-muted">Todavía no hay lecciones creadas.</p>'}</div>`;
      $('nuevaClase').onclick=()=>{ $('formClase').reset();$('modalClase').classList.add('open'); };
    }catch(e){mensaje(e.message,true);}
  }
  async function guardarClase(e){
    e.preventDefault();
    if(!grupoActual)return;
    try {
      const fecha=$('fechaClase').value.replace('T',' ')+':00';
      const r=await api(`/api/admin/grupos/${encodeURIComponent(grupoActual)}/clases`,{method:'POST',body:JSON.stringify({titulo:$('tituloClase').value,descripcion:$('descripcionClase').value,fecha})});
      mensaje(r.mensaje);$('modalClase').classList.remove('open');await cargarClases(grupoActual);
    }catch(e){mensaje(e.message,true);}
  }
  document.addEventListener('DOMContentLoaded',iniciar);
})();
