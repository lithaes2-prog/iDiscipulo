-- Ejecuta este archivo en MySQL Workbench o phpMyAdmin sobre idiscipulo_db.
-- No elimina usuarios ni modifica sus contraseñas.
USE idiscipulo_db;

-- Asegura que el campo tipo permita los roles usados por iDiscípulo.
ALTER TABLE usuarios
  MODIFY tipo ENUM('Administrador','Maestro','Maestra','Estudiante','Padre')
  NOT NULL DEFAULT 'Estudiante';

-- Relación opcional para que un padre consulte los estudiantes a su cargo.
-- Si ya existe una tabla equivalente en tu base de datos, no dupliques esta relación:
-- adapta el endpoint /api/grupos en server.js a los nombres de tus columnas.
CREATE TABLE IF NOT EXISTS padre_estudiante (
  id_padre_estudiante VARCHAR(20) PRIMARY KEY,
  padre_id VARCHAR(20) NOT NULL,
  estudiante_id VARCHAR(20) NOT NULL,
  fecha_vinculacion DATE NOT NULL,
  estado BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY uq_padre_estudiante (padre_id, estudiante_id),
  CONSTRAINT fk_pe_padre FOREIGN KEY (padre_id) REFERENCES usuarios(id_usuario),
  CONSTRAINT fk_pe_estudiante FOREIGN KEY (estudiante_id) REFERENCES usuarios(id_usuario)
);

-- Para convertir una cuenta existente en administrador, ejecuta SOLO después
-- de confirmar el correo de la cuenta que debe administrar el sistema:
-- UPDATE usuarios SET tipo='Administrador' WHERE correo_electronico='tu-correo@dominio.com';
