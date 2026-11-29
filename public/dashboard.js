const configuraciones = {
  Administrador: {
    titulo: 'Panel de administración',
    descripcion: 'Administra y acompaña el funcionamiento de iDiscípulo.',
    modulos: [
      ['manage_accounts','Usuarios','Administrar cuentas y perfiles','dashboard.html','#0D3B66','#fff'],
      ['groups','Grupos y clases','Gestionar grupos, edades y maestros','grupos.html','#D0E1FD','#0D3B66'],
      ['fact_check','Asistencia','Consultar y gestionar asistencia','asistencia.html','#A8D5BA','#0D3B66'],
      ['bar_chart','Reportes','Consultar indicadores y progreso','clases.html','#FCE8A6','#0D3B66'],
      ['calendar_month','Agenda','Actividades y eventos de la congregación','tareas.html','#fcd5ce','#0D3B66']
    ]
  },
  Maestro: {
    titulo: 'Panel del maestro', descripcion: 'Prepara tus clases y acompaña el aprendizaje de tus estudiantes.',
    modulos: [
      ['menu_book','Mis grupos y clases','Consulta los grupos que tienes asignados','clases.html','#D0E1FD','#0D3B66'],
      ['fact_check','Toma de asistencia','Registra la asistencia de tus estudiantes','asistencia.html','#A8D5BA','#0D3B66'],
      ['library_books','Material educativo','Consulta y organiza recursos de las lecciones','clases.html','#FCE8A6','#0D3B66'],
      ['assignment','Actividades y tareas','Gestiona actividades de tus clases','tareas.html','#fcd5ce','#0D3B66'],
      ['bar_chart','Progreso de estudiantes','Consulta el avance de tu grupo','tareas.html','#D0E1FD','#0D3B66']
    ]
  },
  Maestra: null,
  Estudiante: {
    titulo: 'Mi espacio de aprendizaje', descripcion: 'Aquí encontrarás tus clases y recursos de formación bíblica.',
    modulos: [
      ['menu_book','Mis clases','Consulta tus grupos y lecciones','grupos.html','#D0E1FD','#0D3B66'],
      ['library_books','Material de estudio','Explora los recursos de tus clases','clases.html','#A8D5BA','#0D3B66'],
      ['assignment','Mis actividades','Consulta las tareas asignadas','clases.html','#FCE8A6','#0D3B66'],
      ['trending_up','Mi progreso','Revisa tu avance de aprendizaje','tareas.html','#fcd5ce','#0D3B66']
    ]
  },
  Padre: {
    titulo: 'Panel del padre de familia', descripcion: 'Acompaña el proceso de formación de tus hijos.',
    modulos: [
      ['family_restroom','Mis hijos','Consulta los perfiles vinculados','tareas.html','#D0E1FD','#0D3B66'],
      ['fact_check','Asistencia','Consulta la asistencia de tus hijos','clases.html','#A8D5BA','#0D3B66'],
      ['trending_up','Progreso','Conoce sus avances en la escuela dominical','clases.html','#FCE8A6','#0D3B66'],
      ['event','Agenda','Fechas y actividades próximas','tareas.html','#fcd5ce','#0D3B66']
    ]
  }
};
configuraciones.Maestra = configuraciones.Maestro;

(async function iniciarPanel() {
  const usuario = await protegerDashboard(['Administrador','Maestro','Maestra','Estudiante','Padre']);
  if (!usuario) return;
  const config = configuraciones[usuario.tipo] || configuraciones.Maestro;
  document.getElementById('titulo-panel').textContent = config.titulo;
  document.getElementById('descripcion-panel').textContent = config.descripcion;
  document.getElementById('menu').innerHTML = config.modulos.map(m => `
    <div class="section-card click" onclick="location.href='${m[3]}'">
      <div class="card-row"><div class="icon-dot" style="background:${m[4]}"><span class="material-icons" style="color:${m[5]}">${m[0]}</span></div>
      <div><strong>${m[1]}</strong><span class="sub">${m[2]}</span></div></div>
    </div>`).join('');
  construirNav('home');
})();

(async()=>{const box=document.getElementById('datos-rol');if(!box)return;try{const usuario=await llamarApi('/me');if(usuario.tipo==='Padre'){const hijos=await llamarApi('/api/padre/hijos'.replace('/api',''));box.innerHTML='<div class="aula-card"><h3>Hijos vinculados: '+hijos.length+'</h3>'+ (hijos.length?hijos.map(h=>'<p>'+h.nombre.replace(/</g,'&lt;')+' · '+(h.grupo||'Sin grupo').replace(/</g,'&lt;')+'</p>').join(''):'<p>El administrador aún no ha asociado estudiantes a tu cuenta.</p>')+'</div>';return;}const resumen=await llamarApi('/mi/resumen');box.innerHTML='<div class="aula-grid"><div class="aula-card"><div class="aula-stat">'+resumen.grupos.length+'</div><b>Mis grupos</b></div><div class="aula-card"><div class="aula-stat">'+resumen.clases.length+'</div><b>Clases recientes</b></div></div><div class="aula-card"><h3>Lecciones recientes</h3>'+(resumen.clases.length?resumen.clases.map(c=>'<p>📖 '+String(c.titulo).replace(/</g,'&lt;')+' · '+String(c.grupo).replace(/</g,'&lt;')+'</p>').join(''):'<p>No hay clases asignadas todavía.</p>')+'</div>';}catch(e){box.textContent='No se pudo cargar el resumen: '+e.message;}})();
