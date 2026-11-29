(async function(){
  const usuario = await protegerDashboard(['Administrador']);
  if (!usuario) return;
  const $ = id => document.getElementById(id);
  const modal = $('modal-usuario');
  let usuarios = [];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function mensaje(texto, error=false){const el=$('mensaje');el.textContent=texto;el.className='u-message'+(error?' error':'');el.style.display='block';window.scrollTo({top:0,behavior:'smooth'});}
  function cerrar(){modal.classList.remove('open');$('form-usuario').reset();$('usuario-id').value='';}
  function abrir(u=null){$('form-usuario').reset();$('usuario-id').value=u?.id||'';$('titulo-modal').textContent=u?'Editar usuario':'Nuevo usuario';$('nombre').value=u?.nombre||'';$('apellido').value=u?.apellido||'';$('correo').value=u?.correo||'';$('tipo').value=u?.tipo||'';$('contrasena').value='';$('contrasena').required=!u;$('label-password').firstChild.textContent=u?'Nueva contraseña (opcional)':'Contraseña *';$('ayuda-password').textContent=u?'Déjala vacía si no deseas cambiarla.':'Mínimo 8 caracteres.';modal.classList.add('open');$('nombre').focus();}
  async function cargar(){
    $('tabla-usuarios').innerHTML='<tr><td colspan="5" class="u-empty">Cargando...</td></tr>';
    const params=new URLSearchParams({q:$('buscar').value.trim(),tipo:$('filtro-tipo').value,estado:$('filtro-estado').value});
    try{usuarios=await llamarApi('/admin/usuarios?'+params.toString());render();}
    catch(e){$('tabla-usuarios').innerHTML=`<tr><td colspan="5" class="u-empty">${esc(e.message)}</td></tr>`;$('contador').textContent='No fue posible cargar los usuarios.';}
  }
  function render(){
    $('contador').textContent=`${usuarios.length} usuario(s) encontrado(s)`;
    if(!usuarios.length){$('tabla-usuarios').innerHTML='<tr><td colspan="5" class="u-empty">No hay usuarios que coincidan con los filtros.</td></tr>';return;}
    $('tabla-usuarios').innerHTML=usuarios.map(u=>`<tr><td><strong>${esc(u.nombre)} ${esc(u.apellido)}</strong></td><td>${esc(u.correo)}</td><td>${esc(u.tipo)}</td><td><span class="u-badge ${Number(u.estado)===1?'':'off'}">${Number(u.estado)===1?'Activo':'Inactivo'}</span></td><td><div class="u-row-actions"><button class="u-icon-btn" title="Editar" data-edit="${esc(u.id)}"><span class="material-icons">edit</span></button><button class="u-icon-btn ${Number(u.estado)===1?'danger':''}" title="${Number(u.estado)===1?'Desactivar':'Activar'}" data-toggle="${esc(u.id)}" data-active="${Number(u.estado)===1?'1':'0'}"><span class="material-icons">${Number(u.estado)===1?'person_off':'person_check'}</span></button><button class="u-icon-btn danger" title="Eliminar definitivamente" aria-label="Eliminar usuario" data-delete="${esc(u.id)}"><span class="material-icons">delete_forever</span></button></div></td></tr>`).join('');
    document.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>abrir(usuarios.find(u=>u.id===b.dataset.edit))));
    document.querySelectorAll('[data-toggle]').forEach(b=>b.addEventListener('click',()=>cambiarEstado(b.dataset.toggle,b.dataset.active!=='1')));
    document.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',()=>eliminarUsuario(b.dataset.delete)));
  }
  async function cambiarEstado(id,activo){const u=usuarios.find(x=>x.id===id);const accion=activo?'activar':'desactivar';if(!confirm(`¿Deseas ${accion} la cuenta de ${u?.nombre||'este usuario'}?`))return;try{const r=await llamarApi(`/admin/usuarios/${encodeURIComponent(id)}/estado`,{method:'PATCH',body:JSON.stringify({activo})});mensaje(r.mensaje);await cargar();}catch(e){mensaje(e.message,true);}}
  async function eliminarUsuario(id) {
    const u = usuarios.find(x => x.id === id);
    if (!u) return;
    const nombreCompleto = `${u.nombre} ${u.apellido || ''}`.trim();
    if (!confirm(`¿Eliminar DEFINITIVAMENTE a ${nombreCompleto}?\n\nEsta acción no se puede deshacer. Si tiene clases, asistencia u otros registros asociados, el sistema no permitirá borrarlo. Para conservar su historial, utiliza Desactivar.`)) return;
    const confirmacion = prompt(`Para confirmar la eliminación de ${nombreCompleto}, escribe ELIMINAR (en mayúsculas):`);
    if (confirmacion !== 'ELIMINAR') return;
    try {
      const r = await llamarApi(`/admin/usuarios/${encodeURIComponent(id)}`, { method:'DELETE' });
      await cargar();
      mensaje(r.mensaje);
    } catch (e) { mensaje(e.message, true); }
  }
  $('btn-nuevo').addEventListener('click',()=>abrir());$('btn-cancelar').addEventListener('click',cerrar);$('btn-recargar').addEventListener('click',cargar);$('btn-filtrar').addEventListener('click',cargar);$('buscar').addEventListener('keydown',e=>{if(e.key==='Enter')cargar();});
  modal.addEventListener('click',e=>{if(e.target===modal)cerrar();});
  $('form-usuario').addEventListener('submit',async e=>{e.preventDefault();const id=$('usuario-id').value;const datos={nombre:$('nombre').value.trim(),apellido:$('apellido').value.trim(),correo:$('correo').value.trim(),tipo:$('tipo').value,contrasena:$('contrasena').value};if(id&&!datos.contrasena)delete datos.contrasena;const boton=$('btn-guardar');boton.disabled=true;try{const r=await llamarApi(id?`/admin/usuarios/${encodeURIComponent(id)}`:'/admin/usuarios',{method:id?'PUT':'POST',body:JSON.stringify(datos)});cerrar();mensaje(r.mensaje);await cargar();}catch(err){mensaje(err.message,true);}finally{boton.disabled=false;}});
  await cargar();
})();