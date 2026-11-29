-- EJECUTAR UNA SOLA VEZ (CREATE TABLE IF NOT EXISTS); respaldo recomendado.
USE idiscipulo_db;
CREATE TABLE IF NOT EXISTS padre_estudiante (
  id_rel VARCHAR(20) PRIMARY KEY,
  id_padre VARCHAR(20) NOT NULL,
  id_estudiante VARCHAR(20) NOT NULL,
  UNIQUE KEY uniq_padre_estudiante (id_padre,id_estudiante),
  FOREIGN KEY (id_padre) REFERENCES usuarios(id_usuario),
  FOREIGN KEY (id_estudiante) REFERENCES usuarios(id_usuario)
);
CREATE TABLE IF NOT EXISTS tareas (
  id_tarea VARCHAR(20) PRIMARY KEY,
  id_grupo VARCHAR(20) NOT NULL,
  titulo VARCHAR(120) NOT NULL,
  descripcion TEXT,
  fecha_entrega DATE NOT NULL,
  estado BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (id_grupo) REFERENCES grupos(id_grupo)
);
CREATE TABLE IF NOT EXISTS entrega_tareas (
  id_entrega VARCHAR(20) PRIMARY KEY,
  id_tarea VARCHAR(20) NOT NULL,
  id_usuario VARCHAR(20) NOT NULL,
  respuesta TEXT,
  fecha_entrega DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  calificacion DECIMAL(3,1) NULL,
  UNIQUE KEY uniq_entrega_estudiante (id_tarea,id_usuario),
  FOREIGN KEY (id_tarea) REFERENCES tareas(id_tarea),
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
);
