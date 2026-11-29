const API = '/api';

function toggleAuth(section) {
  ['login', 'register', 'forgot'].forEach(s => {
    const el = document.getElementById(s + '-section');
    if (el) el.classList.toggle('hidden', s !== section);
  });
}

function mostrarMensaje(texto, error = false) {
  const anterior = document.querySelector('.toast');
  if (anterior) anterior.remove();
  const t = document.createElement('div');
  t.className = 'toast' + (error ? ' error' : '');
  t.textContent = texto;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

async function llamarApi(ruta, opciones = {}) {
  const r = await fetch(API + ruta, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opciones.headers || {}) },
    ...opciones
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.mensaje || 'Error del servidor');
  return datos;
}

function rutaDashboard(tipo) {
  const rutas = {
    Administrador: 'dashboard_admin.html',
    Maestro: 'dashboard_maestro.html',
    Maestra: 'dashboard_maestro.html',
    Estudiante: 'dashboard_estudiante.html',
    Padre: 'dashboard_padre.html'
  };
  return rutas[tipo] || 'index.html';
}

async function validarLogin() {
  const correo = document.getElementById('login-email').value.trim();
  const contrasena = document.getElementById('login-pass').value;
  if (!correo || !contrasena) return mostrarMensaje('Ingresa tu correo y contraseña.', true);
  try {
    const usuario = await llamarApi('/login', { method: 'POST', body: JSON.stringify({ correo, contrasena }) });
    // El servidor también establece una cookie HttpOnly: localStorage no guarda contraseñas ni tokens.
    localStorage.setItem('usuario', JSON.stringify(usuario));
    location.href = rutaDashboard(usuario.tipo);
  } catch (e) { mostrarMensaje(e.message, true); }
}

async function registrarUsuario() {
  const valor = id => document.getElementById(id).value.trim();
  const nombre = valor('reg-nombre');
  const correo = valor('reg-email');
  const contrasena = document.getElementById('reg-pass').value;
  const repetir = document.getElementById('reg-pass2').value;
  const tipo = valor('reg-tipo');
  if (!nombre || !correo || !contrasena || !repetir || !tipo)
    return mostrarMensaje('Completa todos los campos y selecciona tu rol.', true);
  if (contrasena !== repetir) return mostrarMensaje('Las contraseñas no coinciden.', true);
  if (contrasena.length < 8) return mostrarMensaje('La contraseña debe tener mínimo 8 caracteres.', true);
  try {
    const respuesta = await llamarApi('/registro', {
      method: 'POST', body: JSON.stringify({ nombre, correo, contrasena, tipo })
    });
    mostrarMensaje(respuesta.mensaje || 'Cuenta creada correctamente.');
    ['reg-nombre','reg-email','reg-pass','reg-pass2','reg-tipo'].forEach(id => document.getElementById(id).value = '');
    toggleAuth('login');
    document.getElementById('login-email').value = correo;
  } catch (e) { mostrarMensaje(e.message, true); }
}

async function obtenerUsuarioActual() {
  try {
    const usuario = await llamarApi('/me');
    localStorage.setItem('usuario', JSON.stringify(usuario));
    return usuario;
  } catch {
    localStorage.removeItem('usuario');
    location.replace('index.html');
    return null;
  }
}

async function protegerDashboard(rolesPermitidos = []) {
  const usuario = await obtenerUsuarioActual();
  if (!usuario) return null;
  if (rolesPermitidos.length && !rolesPermitidos.includes(usuario.tipo)) {
    location.replace(rutaDashboard(usuario.tipo));
    return null;
  }
  const saludo = document.getElementById('saludo');
  if (saludo) saludo.textContent = `¡Bienvenid${['Maestra','Estudiante'].includes(usuario.tipo) ? 'a' : 'o'}, ${usuario.nombre}!`;
  const rol = document.getElementById('rol-usuario');
  if (rol) rol.textContent = usuario.tipo === 'Padre' ? 'Padre de familia' : usuario.tipo;
  return usuario;
}

async function cerrarSesion() {
  try { await llamarApi('/logout', { method: 'POST', body: '{}' }); } catch (_) {}
  localStorage.removeItem('usuario');
  location.replace('index.html');
}

function construirNav(activo) {
  const items = [
    ['home', 'Inicio', 'dashboard.html', 'home'],
    ['clases', 'Mis Clases', 'grupos.html', 'menu_book'],
    ['asistencia', 'Asistencia', 'asistencia.html', 'fact_check']
  ];
  const nav = document.querySelector('.bottom-nav');
  if (nav) nav.innerHTML = items.map(([k,t,href,ic]) =>
    `<div class="nav-item ${k === activo ? 'active' : ''}" onclick="location.href='${href}'"><span class="material-icons">${ic}</span><span>${t}</span></div>`).join('');
}

function marcarCheck(el) { el.classList.toggle('on'); actualizarContadores(); }
function actualizarContadores() {
  const total = document.querySelectorAll('.check').length;
  const presentes = document.querySelectorAll('.check.on').length;
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('c-pres', presentes); set('c-aus', total - presentes); set('c-total', total);
}
