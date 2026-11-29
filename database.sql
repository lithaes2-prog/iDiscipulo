CREATE DATABASE IF NOT EXISTS idiscipulo_db CHARACTER SET utf8mb4;
USE idiscipulo_db;
CREATE TABLE usuarios (id_usuario VARCHAR(20) PRIMARY KEY, nombre VARCHAR(50) NOT NULL, apellido VARCHAR(50) NOT NULL DEFAULT '',
  correo_electronico VARCHAR(100) NOT NULL UNIQUE, contrasena VARCHAR(255) NOT NULL,
  tipo ENUM('Administrador','Maestro','Maestra','Estudiante','Padre') NOT NULL DEFAULT 'Estudiante');
CREATE TABLE grupos (id_grupo VARCHAR(20) PRIMARY KEY, nombre VARCHAR(50) NOT NULL, descripcion TEXT, rango_edades VARCHAR(20),
  docente_asig_id VARCHAR(20) NOT NULL, fecha_creacion DATETIME NOT NULL DEFAULT NOW(), estado BOOLEAN DEFAULT TRUE,
  FOREIGN KEY (docente_asig_id) REFERENCES usuarios(id_usuario));
CREATE TABLE clases (id_clase VARCHAR(20) PRIMARY KEY, grupo_id VARCHAR(20) NOT NULL, titulo VARCHAR(100) NOT NULL, descripcion TEXT,
  fecha DATETIME NOT NULL, estado BOOLEAN DEFAULT TRUE, FOREIGN KEY (grupo_id) REFERENCES grupos(id_grupo));
CREATE TABLE estudiante_grupo (id_estudiante_grupo VARCHAR(20) PRIMARY KEY, usuario_id VARCHAR(20) NOT NULL, grupo_id VARCHAR(20) NOT NULL,
  fecha_inscripcion DATE NOT NULL, estado BOOLEAN DEFAULT TRUE, UNIQUE(usuario_id,grupo_id),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id_usuario), FOREIGN KEY (grupo_id) REFERENCES grupos(id_grupo));
CREATE TABLE asistencias (id_asistencia VARCHAR(20) PRIMARY KEY, clase_id VARCHAR(20) NOT NULL, usuario_id VARCHAR(20) NOT NULL,
  estado ENUM('Asistió','No asistió','Tarde','Justificado') NOT NULL, observaciones TEXT, UNIQUE(clase_id,usuario_id),
  FOREIGN KEY (clase_id) REFERENCES clases(id_clase), FOREIGN KEY (usuario_id) REFERENCES usuarios(id_usuario));
-- Datos de ejemplo (las contraseñas reales se guardan con bcrypt desde /api/registro)
INSERT INTO usuarios (id_usuario,nombre,apellido,correo_electronico,contrasena,tipo) VALUES
('U001','Paola','Caviedes','paola@idiscipulo.co','$2a$10$placeholderplaceholderplaceholderplaceholderplaceholde','Maestra'),
('U002','Juan','Pérez','juan@email.com','x','Estudiante'),('U003','María','González','maria@email.com','x','Estudiante');
INSERT INTO grupos (id_grupo,nombre,descripcion,rango_edades,docente_asig_id) VALUES ('G001','Soldaditos','Niños pequeños','5-7','U001');
INSERT INTO clases VALUES ('C001','G001','La mujer que tocó a Jesús','Lección sobre la fe',NOW(),TRUE);
INSERT INTO estudiante_grupo VALUES ('EG001','U002','G001',CURDATE(),TRUE),('EG002','U003','G001',CURDATE(),TRUE);
