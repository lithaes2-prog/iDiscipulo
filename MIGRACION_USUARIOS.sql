-- iDiscípulo: migración segura para instalaciones existentes.
-- Se puede ejecutar más de una vez: primero verifica la existencia de cada elemento.
-- Haga una copia de seguridad de idiscipulo_db antes de aplicar cambios.
USE idiscipulo_db;

SET @col_estado = (SELECT COUNT(*) FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'estado');
SET @sql = IF(@col_estado = 0,
 'ALTER TABLE usuarios ADD COLUMN estado TINYINT(1) NOT NULL DEFAULT 1',
 'SELECT ''usuarios.estado ya existe; no se modifica'' AS aviso');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_fecha = (SELECT COUNT(*) FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'fecha_creacion');
SET @sql = IF(@col_fecha = 0,
 'ALTER TABLE usuarios ADD COLUMN fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
 'SELECT ''usuarios.fecha_creacion ya existe; no se modifica'' AS aviso');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @indice = (SELECT COUNT(*) FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND INDEX_NAME = 'idx_usuarios_tipo_estado');
SET @sql = IF(@indice = 0,
 'CREATE INDEX idx_usuarios_tipo_estado ON usuarios(tipo, estado)',
 'SELECT ''idx_usuarios_tipo_estado ya existe; no se modifica'' AS aviso');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Para consultar el estado actual:
SHOW COLUMNS FROM usuarios;
SHOW INDEX FROM usuarios;
