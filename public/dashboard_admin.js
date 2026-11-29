(async function iniciarDashboardAdministrador() {
  const usuario = await protegerDashboard(['Administrador']);
  if (!usuario) return;

  const saludo = document.getElementById('saludo-admin');
  if (saludo) saludo.textContent = `¡Bienvenido${usuario.nombre ? ', ' + usuario.nombre : ''}!`;
  const lateral = document.getElementById('nombre-admin-lateral');
  if (lateral) lateral.textContent = `${usuario.nombre || ''} ${usuario.apellido || ''}`.trim() || 'Administrador';
  const fecha = document.getElementById('fecha-actual');
  if (fecha) fecha.textContent = new Intl.DateTimeFormat('es-CO', { dateStyle: 'full' }).format(new Date());

  const numero = valor => Number(valor || 0).toLocaleString('es-CO');
  const mostrarAviso = (titulo, detalle, icono = 'info') => `
    <div class="admin-notice"><span class="material-icons">${icono}</span><div><b>${titulo}</b><small>${detalle}</small></div></div>`;
  const formatoFecha = valor => {
    const fechaClase = new Date(valor);
    if (Number.isNaN(fechaClase.getTime())) return 'Fecha por confirmar';
    return new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' }).format(fechaClase);
  };

  async function cargarResumen() {
    const boton = document.getElementById('btn-actualizar');
    if (boton) boton.disabled = true;
    try {
      const datos = await llamarApi('/admin/resumen');
      const set = (id, valor) => { const el = document.getElementById(id); if (el) el.textContent = numero(valor); };
      set('stat-usuarios', datos.usuarios?.total);
      set('stat-maestros', datos.usuarios?.maestros);
      set('stat-estudiantes', datos.usuarios?.estudiantes);
      set('stat-padres', datos.usuarios?.padres);
      set('stat-grupos', datos.grupos);
      set('stat-clases', datos.clases);

      const avisos = [];
      if (!Number(datos.grupos)) avisos.push(mostrarAviso('Aún no hay grupos activos', 'Crea el primer grupo para organizar las clases.', 'groups'));
      if (!Number(datos.clases)) avisos.push(mostrarAviso('No hay clases registradas', 'Puedes crear clases desde el módulo de grupos.', 'menu_book'));
      if (Number(datos.usuarios?.total) === 0) avisos.push(mostrarAviso('Registra los usuarios de tu congregación', 'Agrega maestros, estudiantes y padres de familia.', 'person_add'));
      if (Number(datos.usuarios?.total) > 0 && Number(datos.grupos) > 0) avisos.push(mostrarAviso('La información está actualizada', 'Los indicadores se consultaron directamente desde MySQL.', 'check_circle'));
      document.getElementById('lista-notificaciones').innerHTML = avisos.length ? avisos.join('') : mostrarAviso('Todo está al día', 'No hay avisos administrativos por ahora.', 'task_alt');

      const lista = document.getElementById('lista-proximas');
      if (!datos.proximas?.length) {
        lista.innerHTML = '<div class="admin-empty"><span class="material-icons">event_busy</span><p>No hay clases futuras registradas.</p><small>Cuando programes nuevas clases aparecerán aquí.</small></div>';
      } else {
        lista.innerHTML = datos.proximas.map(clase => `<article class="admin-class-row"><span class="material-icons">event</span><div><b>${escapar(clase.titulo)}</b><small>${escapar(clase.grupo)} · ${formatoFecha(clase.fecha)}</small></div></article>`).join('');
      }
      document.getElementById('estado-carga').textContent = 'Información actualizada desde la base de datos.';
    } catch (error) {
      document.getElementById('lista-notificaciones').innerHTML = mostrarAviso('No fue posible cargar los indicadores', error.message, 'error');
      document.getElementById('lista-proximas').innerHTML = '<p class="admin-muted">No se pudo consultar la agenda.</p>';
      document.getElementById('estado-carga').textContent = 'Revisa la conexión con MySQL y vuelve a actualizar.';
    } finally {
      if (boton) boton.disabled = false;
    }
  }

  function escapar(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, caracter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caracter]);
  }

  document.getElementById('btn-actualizar')?.addEventListener('click', cargarResumen);
  await cargarResumen();
})();
