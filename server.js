const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const path = require('path');
const crypto = require('crypto');

// Carga el archivo .env desde la carpeta raíz de iDiscípulo.
require('dotenv').config({ path: path.join(__dirname, '.env') });

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const db = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  port: Number(process.env.DB_PORT || 3306),
  // DB_PASSWORD es el nombre recomendado; DB_PASS funciona por compatibilidad.
  password: process.env.DB_PASSWORD ?? process.env.DB_PASS ?? '',
  database: process.env.DB_NAME || 'idiscipulo_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// En producción define SESSION_SECRET como una clave larga y privada.
const SESSION_SECRET = process.env.SESSION_SECRET || 'CAMBIAR-ESTA-CLAVE-LOCAL-IDISCIPULO-2026';
if (!process.env.SESSION_SECRET) console.warn('ADVERTENCIA: define SESSION_SECRET privado en .env antes de publicar el sistema.');
const COOKIE_NAME = 'idiscipulo_session';
const ROLES_PUBLICOS = ['Maestro', 'Maestra', 'Estudiante', 'Padre'];

function crearToken(usuario) {
  const payload = Buffer.from(JSON.stringify({
    id: usuario.id_usuario,
    nombre: usuario.nombre,
    tipo: usuario.tipo,
    exp: Date.now() + 8 * 60 * 60 * 1000
  })).toString('base64url');
  const firma = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${firma}`;
}

function leerToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, firma] = token.split('.');
  const esperada = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(firma || '');
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const datos = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!datos.exp || datos.exp < Date.now()) return null;
    return datos;
  } catch { return null; }
}

async function autenticar(req, res, next) {
  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(p => {
    const i = p.indexOf('=');
    return [p.slice(0, i).trim(), decodeURIComponent(p.slice(i + 1).trim())];
  }));
  const usuario = leerToken(cookies[COOKIE_NAME]);
  if (!usuario) return res.status(401).json({ mensaje: 'Tu sesión no está activa. Ingresa nuevamente.' });
  try {
    const [[actual]] = await db.query('SELECT id_usuario, nombre, tipo FROM usuarios WHERE id_usuario=? AND estado=1', [usuario.id]);
    if (!actual || actual.tipo !== usuario.tipo) return res.status(401).json({ mensaje:'La sesión ha cambiado. Inicia sesión nuevamente.' });
    req.usuario = { id:actual.id_usuario, nombre:actual.nombre, tipo:actual.tipo };
    next();
  } catch (error) { console.error('Validación de sesión:',error); return res.status(500).json({mensaje:'No se pudo verificar tu sesión.'}); }
}

function permitir(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.usuario.tipo)) return res.status(403).json({ mensaje: 'No tienes permisos para realizar esta acción.' });
    next();
  };
}

function establecerSesion(res, usuario) {
  const token = crearToken(usuario);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${secure}`);
}

app.post('/api/registro', async (req, res) => {
  try {
    const { nombre, correo, contrasena, tipo } = req.body;
    if (!nombre?.trim() || !correo?.trim() || !contrasena || !tipo)
      return res.status(400).json({ mensaje: 'Completa todos los campos y selecciona un rol.' });
    if (!ROLES_PUBLICOS.includes(tipo))
      return res.status(400).json({ mensaje: 'El rol seleccionado no está permitido para el registro público.' });
    if (contrasena.length < 8)
      return res.status(400).json({ mensaje: 'La contraseña debe tener mínimo 8 caracteres.' });

    const email = correo.trim().toLowerCase();
    const [existentes] = await db.query('SELECT id_usuario FROM usuarios WHERE correo_electronico = ?', [email]);
    if (existentes.length) return res.status(409).json({ mensaje: 'Este correo electrónico ya está registrado.' });

    const partes = nombre.trim().replace(/\s+/g, ' ').split(' ');
    const primerNombre = partes.shift();
    const apellido = partes.join(' ') || '';
    const id = 'U' + crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
    const hash = await bcrypt.hash(contrasena, 10);
    await db.query(
      'INSERT INTO usuarios (id_usuario, nombre, apellido, correo_electronico, contrasena, tipo) VALUES (?, ?, ?, ?, ?, ?)',
      [id, primerNombre, apellido, email, hash, tipo]
    );
    res.status(201).json({ mensaje: 'Cuenta creada correctamente. Ahora puedes iniciar sesión.' });
  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).json({ mensaje: 'No fue posible crear la cuenta. Verifica la conexión con la base de datos.' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { correo, contrasena } = req.body;
    if (!correo || !contrasena) return res.status(400).json({ mensaje: 'Ingresa tu correo y contraseña.' });
    const [usuarios] = await db.query(
      'SELECT id_usuario, nombre, apellido, correo_electronico, contrasena, tipo, estado FROM usuarios WHERE correo_electronico = ?',
      [correo.trim().toLowerCase()]
    );
    const u = usuarios[0];
    if (!u || u.estado === 0 || !(await bcrypt.compare(contrasena, u.contrasena)))
      return res.status(401).json({ mensaje: 'Correo electrónico o contraseña incorrectos.' });
    establecerSesion(res, u);
    res.json({ id: u.id_usuario, nombre: u.nombre, apellido: u.apellido, correo: u.correo_electronico, tipo: u.tipo });
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ mensaje: 'Error al iniciar sesión. Intenta nuevamente.' });
  }
});

app.get('/api/me', autenticar, async (req, res) => {
  try {
    const [[u]] = await db.query('SELECT id_usuario AS id, nombre, apellido, correo_electronico AS correo, tipo FROM usuarios WHERE id_usuario = ? AND estado=1', [req.usuario.id]);
    if (!u) return res.status(401).json({ mensaje: 'Usuario no encontrado.' });
    res.json(u);
  } catch (error) { res.status(500).json({ mensaje: 'No fue posible consultar la sesión.' }); }
});

app.post('/api/logout', (_req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  res.json({ mensaje: 'Sesión cerrada.' });
});

app.get('/api/grupos', autenticar, async (req, res) => {
  try {
    let sql = `SELECT g.id_grupo, g.nombre, g.rango_edades, CONCAT(u.nombre,' ',u.apellido) AS maestro
      FROM grupos g JOIN usuarios u ON u.id_usuario=g.docente_asig_id WHERE g.estado=TRUE`;
    const params = [];
    if (['Maestro', 'Maestra'].includes(req.usuario.tipo)) { sql += ' AND g.docente_asig_id=?'; params.push(req.usuario.id); }
    if (req.usuario.tipo === 'Estudiante') {
      sql += ' AND g.id_grupo IN (SELECT grupo_id FROM estudiante_grupo WHERE usuario_id=? AND estado=1)'; params.push(req.usuario.id);
    }
    if (req.usuario.tipo === 'Padre') {
      sql += ' AND g.id_grupo IN (SELECT eg.grupo_id FROM estudiante_grupo eg JOIN padre_estudiante pe ON pe.id_estudiante=eg.usuario_id WHERE pe.id_padre=? AND eg.estado=1)';
      params.push(req.usuario.id);
    }
    const [r] = await db.query(sql, params);
    res.json(r);
  } catch (error) {
    // Si la tabla padre_estudiante aún no existe, se informa un error claro.
    console.error('Error consultando grupos:', error);
    res.status(500).json({ mensaje: 'No fue posible consultar los grupos. Revisa la estructura de la base de datos.' });
  }
});

// Comprobar permisos sobre el grupo sin revelar clases de otros usuarios.
async function puedeConsultarGrupo(usuario, grupoId) {
  if (usuario.tipo === 'Administrador') return true;
  if (['Maestro', 'Maestra'].includes(usuario.tipo)) {
    const [[g]] = await db.query('SELECT id_grupo FROM grupos WHERE id_grupo=? AND docente_asig_id=? AND estado=1', [grupoId, usuario.id]);
    return Boolean(g);
  }
  if (usuario.tipo === 'Estudiante') {
    const [[g]] = await db.query('SELECT id_estudiante_grupo FROM estudiante_grupo WHERE grupo_id=? AND usuario_id=? AND estado=1', [grupoId, usuario.id]);
    return Boolean(g);
  }
  if (usuario.tipo === 'Padre') {
    const [[g]] = await db.query(`SELECT eg.id_estudiante_grupo FROM estudiante_grupo eg
      JOIN padre_estudiante pe ON pe.id_estudiante=eg.usuario_id
      WHERE eg.grupo_id=? AND pe.id_padre=? AND eg.estado=1`, [grupoId, usuario.id]);
    return Boolean(g);
  }
  return false;
}

app.get('/api/clases/grupo/:id', autenticar, async (req, res) => {
  try {
    if (!(await puedeConsultarGrupo(req.usuario,req.params.id)))
      return res.status(403).json({ mensaje: 'No tienes acceso a las clases de este grupo.' });
    const [clases] = await db.query('SELECT id_clase, titulo, descripcion, fecha FROM clases WHERE grupo_id=? AND estado=1 ORDER BY fecha DESC', [req.params.id]);
    res.json(clases);
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible consultar las clases.' }); }
});

app.get('/api/grupos/:id/estudiantes', autenticar, permitir('Administrador', 'Maestro', 'Maestra'), async (req, res) => {
  try {
    if (['Maestro', 'Maestra'].includes(req.usuario.tipo)) {
      const [[g]] = await db.query('SELECT id_grupo FROM grupos WHERE id_grupo=? AND docente_asig_id=?', [req.params.id, req.usuario.id]);
      if (!g) return res.status(403).json({ mensaje: 'Este grupo no está asignado a tu usuario.' });
    }
    const [r] = await db.query(`SELECT u.id_usuario AS id, CONCAT(u.nombre,' ',u.apellido) AS nombre
      FROM estudiante_grupo eg JOIN usuarios u ON u.id_usuario=eg.usuario_id
      WHERE eg.grupo_id=? AND eg.estado=TRUE AND u.estado=1 AND u.tipo='Estudiante'`, [req.params.id]);
    res.json(r);
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible consultar los estudiantes.' }); }
});

app.post('/api/asistencia', autenticar, permitir('Administrador', 'Maestro', 'Maestra'), async (req, res) => {
  try {
    const { clase_id, registros } = req.body;
    if (!clase_id || !Array.isArray(registros) || !registros.length)
      return res.status(400).json({ mensaje: 'Selecciona una clase y registra la asistencia.' });
    if (['Maestro', 'Maestra'].includes(req.usuario.tipo)) {
      const [[clase]] = await db.query(`SELECT c.id_clase FROM clases c JOIN grupos g ON g.id_grupo=c.grupo_id
        WHERE c.id_clase=? AND g.docente_asig_id=?`, [clase_id, req.usuario.id]);
      if (!clase) return res.status(403).json({ mensaje: 'No tienes permiso para registrar asistencia en esta clase.' });
    }
    const [[claseActiva]] = await db.query(`SELECT c.id_clase FROM clases c JOIN grupos g ON g.id_grupo=c.grupo_id WHERE c.id_clase=? AND c.estado=1 AND g.estado=1`,[clase_id]);
    if (!claseActiva) return res.status(404).json({ mensaje: 'Clase o grupo no disponible.' });
    const ids = registros.map(r=>r.usuario_id);
    if (ids.some(id=>!id) || new Set(ids).size!==ids.length || registros.some(r=>!['Asistió','No asistió','Tarde','Justificado'].includes(r.estado)))
      return res.status(400).json({ mensaje: 'Hay registros de asistencia inválidos o duplicados.' });
    const [matriculados] = await db.query(`SELECT eg.usuario_id FROM estudiante_grupo eg JOIN clases c ON c.grupo_id=eg.grupo_id
      JOIN usuarios u ON u.id_usuario=eg.usuario_id WHERE c.id_clase=? AND eg.estado=1 AND u.tipo='Estudiante' AND u.estado=1`,[clase_id]);
    const validos = new Set(matriculados.map(r=>r.usuario_id));
    if (ids.some(id=>!validos.has(id))) return res.status(400).json({ mensaje: 'Uno o más estudiantes no están inscritos en el grupo de esta clase.' });
    for (const r of registros) {
      const id = 'A' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      await db.query(`INSERT INTO asistencias (id_asistencia,clase_id,usuario_id,estado) VALUES (?,?,?,?)
        ON DUPLICATE KEY UPDATE estado=VALUES(estado)`, [id, clase_id, r.usuario_id, r.estado]);
    }
    res.json({ mensaje: 'Asistencia guardada correctamente.' });
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible guardar la asistencia.' }); }
});


// ================= MÓDULO ADMINISTRATIVO DE USUARIOS =================
const ROLES_GESTIONABLES = ['Maestro', 'Maestra', 'Estudiante', 'Padre'];

app.get('/api/admin/usuarios', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const tipo = String(req.query.tipo || '').trim();
    const estado = String(req.query.estado || '').trim();
    const where = [];
    const params = [];
    if (q) {
      where.push('(nombre LIKE ? OR apellido LIKE ? OR correo_electronico LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (ROLES_GESTIONABLES.includes(tipo)) { where.push('tipo = ?'); params.push(tipo); }
    if (estado === 'activo' || estado === 'inactivo') { where.push('estado = ?'); params.push(estado === 'activo' ? 1 : 0); }
    // Las cuentas administrativas no se exponen en este módulo para evitar su modificación accidental.
    const sql = `SELECT id_usuario AS id, nombre, apellido, correo_electronico AS correo, tipo, estado, fecha_creacion
      FROM usuarios WHERE tipo <> 'Administrador' ${where.length ? 'AND ' + where.join(' AND ') : ''}
      ORDER BY nombre, apellido`;
    const [usuarios] = await db.query(sql, params);
    res.json(usuarios);
  } catch (error) {
    console.error('Error listando usuarios:', error);
    res.status(500).json({ mensaje: 'No fue posible consultar los usuarios. Verifica que ejecutaste MIGRACION_USUARIOS.sql.' });
  }
});

app.post('/api/admin/usuarios', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const { nombre, apellido = '', correo, contrasena, tipo } = req.body;
    if (!nombre?.trim() || !correo?.trim() || !contrasena || !tipo)
      return res.status(400).json({ mensaje: 'Nombre, correo, contraseña y rol son obligatorios.' });
    if (!ROLES_GESTIONABLES.includes(tipo)) return res.status(400).json({ mensaje: 'Rol no permitido.' });
    if (contrasena.length < 8) return res.status(400).json({ mensaje: 'La contraseña debe tener mínimo 8 caracteres.' });
    const email = correo.trim().toLowerCase();
    const [existe] = await db.query('SELECT id_usuario FROM usuarios WHERE correo_electronico = ?', [email]);
    if (existe.length) return res.status(409).json({ mensaje: 'Ya existe una cuenta con ese correo.' });
    const id = 'U' + crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
    const hash = await bcrypt.hash(contrasena, 10);
    await db.query(`INSERT INTO usuarios (id_usuario,nombre,apellido,correo_electronico,contrasena,tipo,estado)
      VALUES (?,?,?,?,?,?,1)`, [id, nombre.trim(), apellido.trim(), email, hash, tipo]);
    res.status(201).json({ mensaje: 'Usuario creado correctamente.', id });
  } catch (error) {
    console.error('Error creando usuario:', error);
    res.status(500).json({ mensaje: 'No fue posible crear el usuario.' });
  }
});

app.put('/api/admin/usuarios/:id', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const { nombre, apellido = '', correo, tipo, contrasena } = req.body;
    if (!nombre?.trim() || !correo?.trim() || !ROLES_GESTIONABLES.includes(tipo))
      return res.status(400).json({ mensaje: 'Verifica el nombre, correo y rol.' });
    const [actual] = await db.query("SELECT id_usuario FROM usuarios WHERE id_usuario=? AND tipo <> 'Administrador'", [req.params.id]);
    if (!actual.length) return res.status(404).json({ mensaje: 'Usuario no encontrado o no modificable.' });
    const email = correo.trim().toLowerCase();
    const [duplicado] = await db.query('SELECT id_usuario FROM usuarios WHERE correo_electronico=? AND id_usuario<>?', [email, req.params.id]);
    if (duplicado.length) return res.status(409).json({ mensaje: 'Ese correo ya pertenece a otra cuenta.' });
    if (contrasena && contrasena.length < 8) return res.status(400).json({ mensaje: 'La nueva contraseña debe tener mínimo 8 caracteres.' });
    if (contrasena) {
      const hash = await bcrypt.hash(contrasena, 10);
      await db.query('UPDATE usuarios SET nombre=?, apellido=?, correo_electronico=?, tipo=?, contrasena=? WHERE id_usuario=?',
        [nombre.trim(), apellido.trim(), email, tipo, hash, req.params.id]);
    } else {
      await db.query('UPDATE usuarios SET nombre=?, apellido=?, correo_electronico=?, tipo=? WHERE id_usuario=?',
        [nombre.trim(), apellido.trim(), email, tipo, req.params.id]);
    }
    res.json({ mensaje: 'Información del usuario actualizada.' });
  } catch (error) {
    console.error('Error actualizando usuario:', error);
    res.status(500).json({ mensaje: 'No fue posible actualizar el usuario.' });
  }
});

app.patch('/api/admin/usuarios/:id/estado', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const activo = req.body.activo;
    if (typeof activo !== 'boolean') return res.status(400).json({ mensaje: 'Indica si la cuenta debe quedar activa o inactiva.' });
    const [resultado] = await db.query("UPDATE usuarios SET estado=? WHERE id_usuario=? AND tipo <> 'Administrador'", [activo ? 1 : 0, req.params.id]);
    if (!resultado.affectedRows) return res.status(404).json({ mensaje: 'Usuario no encontrado o no modificable.' });
    res.json({ mensaje: activo ? 'Cuenta activada correctamente.' : 'Cuenta desactivada correctamente.' });
  } catch (error) {
    console.error('Error cambiando estado:', error);
    res.status(500).json({ mensaje: 'No fue posible cambiar el estado. Ejecuta primero MIGRACION_USUARIOS.sql.' });
  }
});
// Eliminar definitivamente solo cuentas sin registros relacionados.
// Las FK protegen asistencias, grupos, clases y otros datos vinculados.
app.delete('/api/admin/usuarios/:id', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id === req.usuario.id) {
      return res.status(400).json({ mensaje: 'No puedes eliminar tu propia cuenta.' });
    }
    const [resultado] = await db.query(
      "DELETE FROM usuarios WHERE id_usuario = ? AND tipo IN ('Maestro','Maestra','Estudiante','Padre')",
      [id]
    );
    if (!resultado.affectedRows) {
      return res.status(404).json({ mensaje: 'Usuario inexistente o protegido contra eliminación.' });
    }
    return res.json({ mensaje: 'Usuario eliminado definitivamente.' });
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
      return res.status(409).json({
        mensaje: 'Este usuario tiene registros vinculados (grupos, clases, asistencia, tareas o familia). No se puede eliminar sin afectar el historial. Utiliza Desactivar.'
      });
    }
    console.error('Error eliminando usuario:', error);
    return res.status(500).json({ mensaje: 'No fue posible eliminar el usuario.' });
  }
});
// =====================================================================

// ================= ASIGNACIÓN ADMINISTRATIVA DE GRUPOS =================
app.get('/api/admin/grupos', autenticar, permitir('Administrador'), async (_req, res) => {
  try {
    const [rows] = await db.query(`SELECT g.id_grupo, g.nombre, g.descripcion, g.rango_edades, g.docente_asig_id,
      g.estado, CONCAT(u.nombre,' ',u.apellido) AS maestro,
      (SELECT COUNT(*) FROM estudiante_grupo eg WHERE eg.grupo_id=g.id_grupo AND eg.estado=1) AS total_estudiantes
      FROM grupos g LEFT JOIN usuarios u ON u.id_usuario=g.docente_asig_id ORDER BY g.nombre`);
    res.json(rows);
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible consultar los grupos.' }); }
});

app.get('/api/admin/docentes', autenticar, permitir('Administrador'), async (_req, res) => {
  try {
    const [rows] = await db.query(`SELECT id_usuario AS id, CONCAT(nombre,' ',apellido) AS nombre, tipo
      FROM usuarios WHERE tipo IN ('Maestro','Maestra') AND estado=1 ORDER BY nombre`);
    res.json(rows);
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible consultar los maestros.' }); }
});

app.get('/api/admin/estudiantes-disponibles', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const grupoId = String(req.query.grupo || '');
    const [rows] = await db.query(`SELECT u.id_usuario AS id, CONCAT(u.nombre,' ',u.apellido) AS nombre,
      u.correo_electronico AS correo,
      EXISTS(SELECT 1 FROM estudiante_grupo eg WHERE eg.usuario_id=u.id_usuario AND eg.grupo_id=? AND eg.estado=1) AS asignado
      FROM usuarios u WHERE u.tipo='Estudiante' AND u.estado=1 ORDER BY u.nombre,u.apellido`, [grupoId]);
    res.json(rows);
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible consultar los estudiantes.' }); }
});

app.post('/api/admin/grupos', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const { nombre, descripcion='', rango_edades='', docente_asig_id } = req.body;
    if (!nombre?.trim() || !docente_asig_id) return res.status(400).json({ mensaje: 'El nombre del grupo y el maestro responsable son obligatorios.' });
    const [[docente]] = await db.query("SELECT id_usuario FROM usuarios WHERE id_usuario=? AND tipo IN ('Maestro','Maestra') AND estado=1", [docente_asig_id]);
    if (!docente) return res.status(400).json({ mensaje: 'Selecciona un maestro o maestra activo.' });
    const id = 'G' + crypto.randomUUID().replace(/-/g,'').slice(0,12).toUpperCase();
    await db.query(`INSERT INTO grupos (id_grupo,nombre,descripcion,rango_edades,docente_asig_id,estado)
      VALUES (?,?,?,?,?,1)`, [id,nombre.trim(),descripcion.trim(),rango_edades.trim(),docente_asig_id]);
    res.status(201).json({ mensaje: 'Grupo creado correctamente.', id });
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible crear el grupo.' }); }
});

app.put('/api/admin/grupos/:id', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const { nombre, descripcion='', rango_edades='', docente_asig_id } = req.body;
    if (!nombre?.trim() || !docente_asig_id) return res.status(400).json({ mensaje: 'Completa el nombre y el maestro responsable.' });
    const [[docente]] = await db.query("SELECT id_usuario FROM usuarios WHERE id_usuario=? AND tipo IN ('Maestro','Maestra') AND estado=1", [docente_asig_id]);
    if (!docente) return res.status(400).json({ mensaje: 'El maestro seleccionado no está activo o no existe.' });
    const [result] = await db.query(`UPDATE grupos SET nombre=?,descripcion=?,rango_edades=?,docente_asig_id=? WHERE id_grupo=?`,
      [nombre.trim(),descripcion.trim(),rango_edades.trim(),docente_asig_id,req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ mensaje: 'Grupo no encontrado.' });
    res.json({ mensaje: 'Grupo actualizado correctamente.' });
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible actualizar el grupo.' }); }
});

app.patch('/api/admin/grupos/:id/estado', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    if (typeof req.body.activo !== 'boolean') return res.status(400).json({ mensaje: 'Indica el estado del grupo.' });
    const [result] = await db.query('UPDATE grupos SET estado=? WHERE id_grupo=?', [req.body.activo ? 1 : 0, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ mensaje: 'Grupo no encontrado.' });
    res.json({ mensaje: req.body.activo ? 'Grupo activado.' : 'Grupo desactivado.' });
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible cambiar el estado del grupo.' }); }
});

app.post('/api/admin/grupos/:id/estudiantes', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const { estudiante_id } = req.body;
    if (!estudiante_id) return res.status(400).json({ mensaje: 'Selecciona un estudiante.' });
    const [[grupo]] = await db.query('SELECT id_grupo FROM grupos WHERE id_grupo=? AND estado=1', [req.params.id]);
    const [[estudiante]] = await db.query("SELECT id_usuario FROM usuarios WHERE id_usuario=? AND tipo='Estudiante' AND estado=1", [estudiante_id]);
    if (!grupo || !estudiante) return res.status(400).json({ mensaje: 'El grupo o el estudiante no está activo.' });
    const [[actual]] = await db.query('SELECT id_estudiante_grupo,estado FROM estudiante_grupo WHERE usuario_id=? AND grupo_id=?', [estudiante_id,req.params.id]);
    if (actual) {
      if (actual.estado) return res.status(409).json({ mensaje: 'El estudiante ya pertenece a este grupo.' });
      await db.query('UPDATE estudiante_grupo SET estado=1,fecha_inscripcion=CURDATE() WHERE id_estudiante_grupo=?', [actual.id_estudiante_grupo]);
    } else {
      const id = 'EG' + crypto.randomUUID().replace(/-/g,'').slice(0,12).toUpperCase();
      await db.query('INSERT INTO estudiante_grupo (id_estudiante_grupo,usuario_id,grupo_id,fecha_inscripcion,estado) VALUES (?,?,?,CURDATE(),1)', [id,estudiante_id,req.params.id]);
    }
    res.status(201).json({ mensaje: 'Estudiante asignado al grupo correctamente.' });
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible asignar el estudiante.' }); }
});

app.delete('/api/admin/grupos/:id/estudiantes/:estudianteId', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const [result] = await db.query('UPDATE estudiante_grupo SET estado=0 WHERE grupo_id=? AND usuario_id=? AND estado=1', [req.params.id,req.params.estudianteId]);
    if (!result.affectedRows) return res.status(404).json({ mensaje: 'La asignación no existe o ya está inactiva.' });
    res.json({ mensaje: 'Estudiante retirado del grupo. Se conserva su historial.' });
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible retirar al estudiante.' }); }
});

app.get('/api/admin/grupos/:id/estudiantes', autenticar, permitir('Administrador'), async (req, res) => {
  try {
    const [rows] = await db.query(`SELECT u.id_usuario AS id, u.nombre, u.apellido, u.correo_electronico AS correo,
      eg.fecha_inscripcion FROM estudiante_grupo eg JOIN usuarios u ON u.id_usuario=eg.usuario_id
      WHERE eg.grupo_id=? AND eg.estado=1 ORDER BY u.nombre,u.apellido`, [req.params.id]);
    res.json(rows);
  } catch (error) { console.error(error); res.status(500).json({ mensaje: 'No fue posible consultar los estudiantes del grupo.' }); }
});
// Clases que pertenecen al grupo y nuevo registro de lecciones.
app.get('/api/admin/grupos/:id/clases', autenticar, permitir('Administrador'), async (req,res)=>{
  try {
    const [rows]=await db.query('SELECT id_clase,titulo,descripcion,fecha,estado FROM clases WHERE grupo_id=? ORDER BY fecha DESC',[req.params.id]);
    res.json(rows);
  } catch(error) { console.error(error); res.status(500).json({mensaje:'No fue posible consultar las clases del grupo.'}); }
});

app.post('/api/admin/grupos/:id/clases', autenticar, permitir('Administrador'), async (req,res)=>{
  try {
    const {titulo,descripcion='',fecha}=req.body;
    if(typeof titulo!=='string'||!titulo.trim()||titulo.length>100||typeof descripcion!=='string'||!fecha||isNaN(Date.parse(fecha)))
      return res.status(400).json({mensaje:'Completa el título y una fecha válida.'});
    const [[grupo]]=await db.query('SELECT id_grupo FROM grupos WHERE id_grupo=? AND estado=1',[req.params.id]);
    if(!grupo) return res.status(404).json({mensaje:'El grupo no existe o no está activo.'});
    const id='C'+crypto.randomUUID().replace(/-/g,'').slice(0,12).toUpperCase();
    await db.query('INSERT INTO clases (id_clase,grupo_id,titulo,descripcion,fecha,estado) VALUES (?,?,?,?,?,1)',[id,req.params.id,titulo.trim(),descripcion.trim(),fecha]);
    res.status(201).json({mensaje:'Clase vinculada al grupo correctamente.',id});
  } catch(error) { console.error(error); res.status(500).json({mensaje:'No fue posible crear la clase.'}); }
});

// =====================================================================

// Resumen del panel administrativo: cifras reales de MySQL.
app.get('/api/admin/resumen', autenticar, permitir('Administrador'), async (_req, res) => {
  try {
    const [[usuarios]] = await db.query(`SELECT COUNT(*) AS total,
      SUM(tipo IN ('Maestro','Maestra')) AS maestros,
      SUM(tipo='Estudiante') AS estudiantes,
      SUM(tipo='Padre') AS padres
      FROM usuarios`);
    const [[grupos]] = await db.query('SELECT COUNT(*) AS total FROM grupos WHERE estado=TRUE');
    const [[clases]] = await db.query('SELECT COUNT(*) AS total FROM clases WHERE estado=TRUE');
    const [[asistencia]] = await db.query(`SELECT COUNT(*) AS total,
      SUM(estado='Asistió') AS presentes, SUM(estado='No asistió') AS ausentes
      FROM asistencias`);
    const [proximas] = await db.query(`SELECT c.titulo, c.fecha, g.nombre AS grupo
      FROM clases c JOIN grupos g ON g.id_grupo=c.grupo_id
      WHERE c.estado=TRUE AND c.fecha >= NOW()
      ORDER BY c.fecha ASC LIMIT 5`);
    res.json({ usuarios, grupos: grupos.total || 0, clases: clases.total || 0,
      asistencia, proximas });
  } catch (error) {
    console.error('Error en resumen administrativo:', error);
    res.status(500).json({ mensaje: 'No fue posible cargar el resumen. Verifica que las tablas de iDiscípulo estén creadas.' });
  }
});


// ====================== MÓDULOS ACADÉMICOS POR ROL ======================
const esDocente = u => ['Maestro','Maestra'].includes(u.tipo);
const idNuevo = prefijo => prefijo + crypto.randomUUID().replace(/-/g,'').slice(0, 16 - prefijo.length).toUpperCase();
const fechaISO = valor => /^\d{4}-\d{2}-\d{2}$/.test(String(valor||'')) && !Number.isNaN(Date.parse(valor));

// Consultar lecciones del grupo, comprobando el rol también en la base de datos.
app.get('/api/aula/grupos/:grupo/clases', autenticar, async (req,res)=>{
 try {
  if (req.usuario.tipo==='Padre' || !(await puedeConsultarGrupo(req.usuario,req.params.grupo))) return res.status(403).json({mensaje:'No tienes acceso a este grupo.'});
  const [rows]=await db.query('SELECT id_clase,titulo,descripcion,fecha,estado FROM clases WHERE grupo_id=? AND estado=1 ORDER BY fecha DESC',[req.params.grupo]);
  res.json(rows);
 }catch(e){console.error(e);res.status(500).json({mensaje:'No se pudieron consultar las clases.'});}
});
app.post('/api/aula/grupos/:grupo/clases', autenticar, permitir('Administrador','Maestro','Maestra'), async (req,res)=>{
 try{
  if (req.usuario.tipo==='Padre' || !(await puedeConsultarGrupo(req.usuario,req.params.grupo))) return res.status(403).json({mensaje:'No tienes permiso sobre este grupo.'});
  const {titulo,descripcion='',fecha}=req.body||{};
  if(typeof titulo!=='string'||!titulo.trim()||titulo.length>100||typeof descripcion!=='string'||descripcion.length>5000||!fechaISO(fecha))
    return res.status(400).json({mensaje:'Indica título y fecha válida (AAAA-MM-DD).'});
  const [[g]]=await db.query('SELECT id_grupo FROM grupos WHERE id_grupo=? AND estado=1',[req.params.grupo]);
  if(!g) return res.status(404).json({mensaje:'El grupo está inactivo o no existe.'});
  const id=idNuevo('C');
  await db.query('INSERT INTO clases(id_clase,grupo_id,titulo,descripcion,fecha,estado) VALUES(?,?,?,?,?,1)',[id,req.params.grupo,titulo.trim(),descripcion.trim(),fecha+' 09:00:00']);
  res.status(201).json({mensaje:'Clase creada y asignada al grupo.',id});
 }catch(e){console.error(e);res.status(500).json({mensaje:'No se pudo crear la clase.'});}
});
app.get('/api/aula/clases/:clase/asistencia',autenticar,permitir('Administrador','Maestro','Maestra'),async(req,res)=>{
 try{
  const [[c]]=await db.query('SELECT grupo_id FROM clases WHERE id_clase=?',[req.params.clase]);
  if(!c) return res.status(404).json({mensaje:'Clase no encontrada.'});
  if(!(await puedeConsultarGrupo(req.usuario,c.grupo_id))) return res.status(403).json({mensaje:'Sin permiso para ver la asistencia.'});
  const [rows]=await db.query(`SELECT u.id_usuario AS id, CONCAT(u.nombre,' ',u.apellido) AS nombre, a.estado AS asistencia
   FROM estudiante_grupo eg JOIN usuarios u ON u.id_usuario=eg.usuario_id
   LEFT JOIN asistencias a ON a.usuario_id=u.id_usuario AND a.clase_id=?
   WHERE eg.grupo_id=? AND eg.estado=1 AND u.tipo='Estudiante' AND u.estado=1
   ORDER BY u.nombre,u.apellido`,[req.params.clase,c.grupo_id]);
  res.json(rows);
 }catch(e){console.error(e);res.status(500).json({mensaje:'No se pudo cargar la asistencia.'});}
});
// Tareas: requiere MIGRACION_MODULOS_2026.sql (crear tabla si aún no existe).
app.get('/api/aula/grupos/:grupo/tareas',autenticar,async(req,res)=>{
 try{
  if(!(await puedeConsultarGrupo(req.usuario,req.params.grupo))) return res.status(403).json({mensaje:'Sin acceso a este grupo.'});
  const [rows]=await db.query('SELECT id_tarea,titulo,descripcion,fecha_entrega,estado FROM tareas WHERE id_grupo=? AND estado=1 ORDER BY fecha_entrega',[req.params.grupo]);
  res.json(rows);
 }catch(e){console.error(e);res.status(500).json({mensaje:'No fue posible cargar tareas. Verifica la migración de módulos.'});}
});
app.post('/api/aula/grupos/:grupo/tareas',autenticar,permitir('Administrador','Maestro','Maestra'),async(req,res)=>{
 try{
  if(!(await puedeConsultarGrupo(req.usuario,req.params.grupo))) return res.status(403).json({mensaje:'Sin permiso para este grupo.'});
  const {titulo,descripcion='',fecha_entrega}=req.body||{};
  if(typeof titulo!=='string'||!titulo.trim()||titulo.length>120||typeof descripcion!=='string'||descripcion.length>5000||!fechaISO(fecha_entrega))
   return res.status(400).json({mensaje:'Completa título y fecha de entrega válida.'});
  const id=idNuevo('T');
  await db.query('INSERT INTO tareas(id_tarea,id_grupo,titulo,descripcion,fecha_entrega,estado) VALUES(?,?,?,?,?,1)',[id,req.params.grupo,titulo.trim(),descripcion.trim(),fecha_entrega]);
  res.status(201).json({mensaje:'Tarea asignada.',id});
 }catch(e){console.error(e);res.status(500).json({mensaje:'No se pudo crear la tarea. Revisa la migración.'});}
});
app.post('/api/aula/tareas/:tarea/entregas',autenticar,permitir('Estudiante'),async(req,res)=>{
 try{
  const respuesta=String(req.body?.respuesta||'').trim();
  if(!respuesta||respuesta.length>5000) return res.status(400).json({mensaje:'Escribe una respuesta de máximo 5000 caracteres.'});
  const [[t]]=await db.query(`SELECT t.id_grupo FROM tareas t JOIN estudiante_grupo eg ON eg.grupo_id=t.id_grupo
    WHERE t.id_tarea=? AND t.estado=1 AND eg.usuario_id=? AND eg.estado=1`,[req.params.tarea,req.usuario.id]);
  if(!t) return res.status(403).json({mensaje:'No tienes asignada esta tarea.'});
  const id=idNuevo('ET');
  await db.query(`INSERT INTO entrega_tareas(id_entrega,id_tarea,id_usuario,respuesta,fecha_entrega)
    VALUES(?,?,?,?,NOW()) ON DUPLICATE KEY UPDATE respuesta=VALUES(respuesta),fecha_entrega=NOW()`,[id,req.params.tarea,req.usuario.id,respuesta]);
  res.json({mensaje:'Respuesta guardada correctamente.'});
 }catch(e){console.error(e);res.status(500).json({mensaje:'No fue posible guardar la entrega.'});}
});
app.get('/api/aula/tareas/:tarea/entregas',autenticar,async(req,res)=>{
 try{
  const [[t]]=await db.query('SELECT id_grupo FROM tareas WHERE id_tarea=?',[req.params.tarea]);
  if(!t) return res.status(404).json({mensaje:'Tarea no encontrada.'});
  if(!(await puedeConsultarGrupo(req.usuario,t.id_grupo))) return res.status(403).json({mensaje:'Sin permisos.'});
  if(req.usuario.tipo==='Estudiante'){
    const [r]=await db.query('SELECT respuesta,fecha_entrega,calificacion FROM entrega_tareas WHERE id_tarea=? AND id_usuario=?',[req.params.tarea,req.usuario.id]);return res.json(r);
  }
  if(req.usuario.tipo==='Padre') return res.status(403).json({mensaje:'La entrega es privada del estudiante.'});
  const [r]=await db.query(`SELECT e.id_entrega,e.id_usuario,CONCAT(u.nombre,' ',u.apellido) AS estudiante,e.respuesta,e.fecha_entrega,e.calificacion
    FROM entrega_tareas e JOIN usuarios u ON u.id_usuario=e.id_usuario WHERE e.id_tarea=? ORDER BY e.fecha_entrega DESC`,[req.params.tarea]);
  res.json(r);
 }catch(e){console.error(e);res.status(500).json({mensaje:'No fue posible consultar las entregas.'});}
});
app.patch('/api/aula/entregas/:id/calificacion',autenticar,permitir('Administrador','Maestro','Maestra'),async(req,res)=>{
 try{
  const nota=Number(req.body?.calificacion);
  if(!Number.isFinite(nota)||nota<0||nota>5) return res.status(400).json({mensaje:'La calificación debe estar entre 0 y 5.'});
  const [[e]]=await db.query(`SELECT t.id_grupo FROM entrega_tareas e JOIN tareas t ON t.id_tarea=e.id_tarea WHERE e.id_entrega=?`,[req.params.id]);
  if(!e) return res.status(404).json({mensaje:'Entrega no encontrada.'});
  if(!(await puedeConsultarGrupo(req.usuario,e.id_grupo))) return res.status(403).json({mensaje:'Sin permisos.'});
  await db.query('UPDATE entrega_tareas SET calificacion=? WHERE id_entrega=?',[nota,req.params.id]);
  res.json({mensaje:'Calificación guardada.'});
 }catch(e){console.error(e);res.status(500).json({mensaje:'No se pudo guardar la calificación.'});}
});
// Vinculación familiar únicamente desde la administración.
app.get('/api/admin/familias',autenticar,permitir('Administrador'),async(_req,res)=>{
 try{
  const [padres]=await db.query("SELECT id_usuario AS id,CONCAT(nombre,' ',apellido) AS nombre FROM usuarios WHERE tipo='Padre' AND estado=1 ORDER BY nombre");
  const [estudiantes]=await db.query("SELECT id_usuario AS id,CONCAT(nombre,' ',apellido) AS nombre FROM usuarios WHERE tipo='Estudiante' AND estado=1 ORDER BY nombre");
  const [vinculos]=await db.query('SELECT id_padre,id_estudiante FROM padre_estudiante');
  res.json({padres,estudiantes,vinculos});
 }catch(e){console.error(e);res.status(500).json({mensaje:'No fue posible leer vínculos. Ejecuta la migración de módulos.'});}
});
app.post('/api/admin/familias',autenticar,permitir('Administrador'),async(req,res)=>{
 try{
  const {id_padre,id_estudiante}=req.body||{};
  const [r]=await db.query("SELECT id_usuario,tipo FROM usuarios WHERE id_usuario IN (?,?) AND estado=1",[id_padre,id_estudiante]);
  if(!r.some(u=>u.id_usuario===id_padre&&u.tipo==='Padre')||!r.some(u=>u.id_usuario===id_estudiante&&u.tipo==='Estudiante'))
   return res.status(400).json({mensaje:'Selecciona un padre y un estudiante activos.'});
  await db.query('INSERT IGNORE INTO padre_estudiante(id_rel,id_padre,id_estudiante) VALUES(?,?,?)',[idNuevo('PE'),id_padre,id_estudiante]);
  res.status(201).json({mensaje:'Vínculo familiar registrado.'});
 }catch(e){console.error(e);res.status(500).json({mensaje:'No se pudo vincular la familia.'});}
});
app.delete('/api/admin/familias/:padre/:estudiante',autenticar,permitir('Administrador'),async(req,res)=>{
 try{await db.query('DELETE FROM padre_estudiante WHERE id_padre=? AND id_estudiante=?',[req.params.padre,req.params.estudiante]);res.json({mensaje:'Vínculo familiar retirado.'});}
 catch(e){console.error(e);res.status(500).json({mensaje:'No fue posible retirar el vínculo.'});}
});
app.get('/api/padre/hijos',autenticar,permitir('Padre'),async(req,res)=>{
 try{
  const [r]=await db.query(`SELECT u.id_usuario AS id,CONCAT(u.nombre,' ',u.apellido) AS nombre,
   g.nombre AS grupo,g.id_grupo,
   (SELECT COUNT(*) FROM asistencias a JOIN clases c ON c.id_clase=a.clase_id WHERE a.usuario_id=u.id_usuario AND a.estado='Asistió' AND c.grupo_id=g.id_grupo) AS asistencias
   FROM padre_estudiante p JOIN usuarios u ON u.id_usuario=p.id_estudiante
   LEFT JOIN estudiante_grupo eg ON eg.usuario_id=u.id_usuario AND eg.estado=1
   LEFT JOIN grupos g ON g.id_grupo=eg.grupo_id AND g.estado=1
   WHERE p.id_padre=? AND u.estado=1 ORDER BY nombre,grupo`,[req.usuario.id]);res.json(r);
 }catch(e){console.error(e);res.status(500).json({mensaje:'No fue posible consultar tus hijos. Revisa la migración.'});}
});
app.get('/api/mi/resumen',autenticar,async(req,res)=>{
 try{
  const grupos=await (async()=>{
    if(req.usuario.tipo==='Padre') return [];
    let sql='SELECT g.id_grupo,g.nombre,g.rango_edades,CONCAT(u.nombre," ",u.apellido) AS maestro FROM grupos g JOIN usuarios u ON u.id_usuario=g.docente_asig_id WHERE g.estado=1';
    let args=[];
    if(esDocente(req.usuario)){sql+=' AND g.docente_asig_id=?';args=[req.usuario.id];}
    if(req.usuario.tipo==='Estudiante'){sql+=' AND EXISTS(SELECT 1 FROM estudiante_grupo eg WHERE eg.grupo_id=g.id_grupo AND eg.usuario_id=? AND eg.estado=1)';args=[req.usuario.id];}
    const [rows]=await db.query(sql,args);return rows;
  })();
  const clases=[];
  for(const g of grupos){const [rows]=await db.query('SELECT id_clase,titulo,fecha FROM clases WHERE grupo_id=? AND estado=1 ORDER BY fecha DESC LIMIT 8',[g.id_grupo]);rows.forEach(r=>clases.push({...r,grupo:g.nombre}));}
  res.json({grupos,clases:clases.sort((a,b)=>new Date(b.fecha)-new Date(a.fecha)).slice(0,8)});
 }catch(e){console.error(e);res.status(500).json({mensaje:'No fue posible cargar tu panel.'});}
});

app.get('/api/health', (_req, res) => res.json({ estado: 'ok', aplicacion: 'iDiscípulo' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`iDiscípulo en http://localhost:${PORT}`));
