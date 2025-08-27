const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcryptjs'); // también lo usas abajo, así evitas repetir

const app = express();

app.use(cors({
  origin: true, // o el puerto donde corres tu frontend
  credentials: true
}));

app.use(express.json());
app.use(express.static('public'));

app.use(session({
  secret: 'mi_secreto_super_seguro', // cámbialo por algo difícil
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false } // en producción true con HTTPS
}));

// Conexión a MySQL
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'congreso'
});

db.connect(err => {
  if (err) throw err;
  console.log('✅ Conectado a MySQL');
});

// Función para obtener el menor ID disponible (reutilizable)
function obtenerNuevoId(tabla, callback) {
  const sqlId = `
    SELECT COALESCE(
      (SELECT MIN(t1.id + 1)
      FROM ${tabla} t1
      LEFT JOIN ${tabla} t2 ON t2.id = t1.id + 1
      WHERE t2.id IS NULL), 1) AS nuevo_id
  `;
  db.query(sqlId, (err, result) => {
    if (err) return callback(err, null);
    callback(null, result[0].nuevo_id);
  });
}

// Middleware para verificar si hay sesión activa
function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Acceso no autorizado. Debe iniciar sesión.' });
  }
  next();
}

// Middleware para verificar rol
function requireRole(roles) {
  return (req, res, next) => {
    if (!req.session.user || !roles.includes(req.session.user.rol)) {
      return res.status(403).json({ error: 'No tiene permisos suficientes' });
    }
    next();
  };
}

// ========================
// SECCIÓN DE CONSULTAS (GET) con protección
// ========================

// Catálogo: tipos de usuario → solo Admin
app.get('/api/tipo_usuario', requireRole(['Administrador', 'Staff']), (req, res) => {
  db.query('SELECT id, descripcion FROM tipo_usuario ORDER BY id', (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener tipos de usuario' });
    res.json(resultados);
  });
});

// Usuarios → solo Admin
app.get('/api/usuario', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT u.id, u.nombre, u.correo, u.telefono, u.tipo_usuario_id, 
           t.descripcion AS tipo_usuario, u.fecha_registro
    FROM usuarios u
    LEFT JOIN tipo_usuario t ON u.tipo_usuario_id = t.id
    ORDER BY u.id;
  `;
  db.query(sql, (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener usuarios' });
    res.json(resultados);
  });
});


// Eventos → solo Admin
app.get('/api/evento', requireRole(['Administrador', 'Staff']), (req, res) => {
  db.query('SELECT id, descripcion, fecha_inicio, fecha_final, lugar, precio FROM evento ORDER BY id', (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener eventos' });
    res.json(resultados);
  });
});

// Salas → solo Admin
app.get('/api/sala', requireRole(['Administrador']), (req, res) => {
  const sql = `
    SELECT s.id, s.descripcion, s.capacidad, s.id_evento, 
           e.descripcion AS nombre_evento
    FROM sala s
    LEFT JOIN evento e ON s.id_evento = e.id
    ORDER BY s.id;
  `;
  db.query(sql, (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener salas' });
    res.json(resultados);
  });
});

// Conferencias → solo Admin
app.get('/api/conferencia', requireRole(['Administrador']), (req, res) => {
  const sql = `
    SELECT c.id, c.descripcion, c.fecha_inicio, c.fecha_final, 
           s.descripcion AS nombre_sala, c.id_sala
    FROM conferencias c
    LEFT JOIN sala s ON c.id_sala = s.id
    ORDER BY c.id;
  `;
  db.query(sql, (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener conferencias' });
    res.json(resultados);
  });
});

// Usuarios expositores → solo Admin
app.get('/api/usuarios/expositores', requireRole(['Administrador']), (req, res) => {
  const sql = `
    SELECT u.id, u.nombre, u.correo, u.telefono
    FROM usuarios u
    JOIN tipo_usuario t ON u.tipo_usuario_id = t.id
    WHERE t.descripcion LIKE '%Expositor%' OR t.descripcion LIKE '%expositor%'
    ORDER BY u.nombre;
  `;
  db.query(sql, (err, resultados) => {
    if (err) {
      console.error('Error al obtener usuarios expositores:', err);
      return res.status(500).json({ 
        error: 'Error al obtener usuarios expositores',
        detalle: err.message
      });
    }
    res.json(resultados);
  });
});

// Expositores → solo Admin
app.get('/api/expositores', requireRole(['Administrador']), (req, res) => {
  const sql = `
    SELECT e.id, e.descripcion, e.empresa, e.id_usuario,
           u.nombre AS nombre_usuario, u.correo, u.telefono
    FROM expositores e
    LEFT JOIN usuarios u ON e.id_usuario = u.id
    ORDER BY e.id;
  `;
  db.query(sql, (err, resultados) => {
    if (err) {
      console.error('Error al obtener expositores:', err);
      return res.status(500).json({ 
        error: 'Error al obtener expositores',
        detalle: err.message
      });
    }
    res.json(resultados);
  });
});

// Actividades → solo Admin
app.get('/api/actividad', requireRole(['Administrador']), (req, res) => {
  const sql = `
    SELECT a.id, a.nombre, a.descripcion, 
           a.fecha_inicio, a.fecha_final,
           u.nombre AS nombre_usuario, u.id AS id_usuario,
           s.descripcion AS nombre_sala, s.id AS id_sala
    FROM actividades a
    LEFT JOIN usuarios u ON a.id_usuario = u.id
    LEFT JOIN sala s ON a.id_sala = s.id
    ORDER BY a.fecha_inicio;
  `;
  db.query(sql, (err, resultados) => {
    if (err) {
      console.error('Error al obtener actividades:', err);
      return res.status(500).json({ 
        error: 'Error al obtener actividades',
        detalle: err.message
      });
    }
    res.json(resultados);
  });
});

// Usuarios staff → solo Admin
app.get('/api/usuarios/staff', requireRole(['Administrador']), (req, res) => {
  const sql = `
    SELECT u.id, CONCAT(u.nombre, ' ', COALESCE(u.apellido_paterno, '')) AS nombre_completo, 
           u.correo, u.telefono
    FROM usuarios u
    JOIN tipo_usuario t ON u.tipo_usuario_id = t.id
    WHERE t.descripcion LIKE '%Staff%' OR t.descripcion LIKE '%staff%'
    ORDER BY u.nombre;
  `;
  db.query(sql, (err, resultados) => {
    if (err) {
      console.error('Error al obtener usuarios staff:', err);
      return res.status(500).json({ 
        error: 'Error al obtener usuarios staff',
        detalle: err.message
      });
    }
    res.json(resultados);
  });
});



// Boletos → Admin y Staff
app.get('/api/boletos', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT b.id, b.folio, b.id_usuario, b.id_evento, b.fecha_registro,
           u.nombre AS nombre_usuario,
           e.descripcion AS nombre_evento
    FROM boletos b
    LEFT JOIN usuarios u ON b.id_usuario = u.id
    LEFT JOIN evento e ON b.id_evento = e.id
    ORDER BY b.fecha_registro DESC;
  `;
  db.query(sql, (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener boletos' });
    res.json(resultados);
  });
});

// Validación de folio → Admin y Staff
app.get('/api/boletos/folio/:folio', requireRole(['Administrador', 'Staff']), (req, res) => {
  const { folio } = req.params;
  db.query(
    'SELECT COUNT(*) AS count FROM boletos WHERE folio = ?', 
    [folio], 
    (err, resultados) => {
      if (err) return res.status(500).json({ error: 'Error al validar folio' });
      res.json({ existe: resultados[0].count > 0 });
    }
  );
});

// Validación de usuario en boletos → Admin y Staff
app.get('/api/boletos/usuario/:id_usuario', requireRole(['Administrador', 'Staff']), (req, res) => {
  const { id_usuario } = req.params;
  db.query(
    'SELECT COUNT(*) AS count FROM boletos WHERE id_usuario = ?', 
    [id_usuario], 
    (err, resultados) => {
      if (err) return res.status(500).json({ error: 'Error al validar usuario' });
      res.json({ existe: resultados[0].count > 0 });
    }
  );
});


/* ========================
   SECCIÓN DE REGISTROS (POST)
   ======================== */

/**
 * @route POST /api/tipo_usuario
 * @description Crea un nuevo tipo de usuario
 * @param {string} descripcion - Descripción del tipo de usuario (obligatorio)
 */
app.post('/api/tipo_usuario', (req, res) => {
  const { descripcion } = req.body;
  
  if (!descripcion || !descripcion.trim()) {
    return res.status(400).json({ error: 'La descripción es obligatoria' });
  }

  obtenerNuevoId('tipo_usuario', (err, nuevoId) => {
    if (err) return res.status(500).json({ error: 'Error al calcular nuevo ID' });

    const sqlInsert = 'INSERT INTO tipo_usuario (id, descripcion) VALUES (?, ?)';
    db.query(sqlInsert, [nuevoId, descripcion.trim()], (err2) => {
      if (err2) return res.status(500).json({ error: 'Error al insertar tipo de usuario' });
      res.json({ mensaje: 'Tipo de usuario agregado', id: nuevoId });
    });
  });
});

/**
 * @route POST /api/usuario
 * @description Crea un nuevo usuario
 * @param {string} nombre - Nombre completo (obligatorio)
 * @param {string} correo - Correo electrónico (obligatorio)
 * @param {string} telefono - Teléfono (obligatorio)
 * @param {number} tipo_usuario_id - ID del tipo de usuario (obligatorio)
 */
app.post('/api/usuario', (req, res) => {
  const { nombre, correo, telefono, tipo_usuario_id, contrasena } = req.body;
  
  if (!nombre || !correo || !telefono || !tipo_usuario_id || !contrasena) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios' });
  }

  obtenerNuevoId('usuarios', (err, nuevoId) => {
    if (err) return res.status(500).json({ error: 'Error al calcular nuevo ID' });

    const hashedPassword = bcrypt.hashSync(contrasena, 10);

const sqlInsert = `
  INSERT INTO usuarios 
    (id, nombre, correo, telefono, tipo_usuario_id, contrasena, fecha_registro)
  VALUES (?, ?, ?, ?, ?, ?, NOW())
`;

db.query(sqlInsert, 
  [nuevoId, nombre.trim(), correo.trim(), telefono.trim(), tipo_usuario_id, hashedPassword], 
  (err2) => {
    if (err2) return res.status(500).json({ error: 'Error al insertar usuario' });
    res.json({ mensaje: 'Usuario agregado', id: nuevoId });
});

  });
});

/**
 * @route POST /api/evento
 * @description Crea un nuevo evento
 * @param {string} descripcion - Descripción del evento (obligatorio)
 * @param {string} fecha_inicio - Fecha de inicio (obligatorio)
 * @param {string} fecha_final - Fecha de finalización (obligatorio)
 * @param {string} lugar - Lugar del evento (obligatorio)
 * @param {number} precio - Precio del evento (obligatorio)
 */
app.post('/api/evento', (req, res) => {
  const { descripcion, fecha_inicio, fecha_final, lugar, precio } = req.body;
  
  if (!descripcion || !fecha_inicio || !fecha_final || !lugar || !precio) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios' });
  }

  obtenerNuevoId('evento', (err, nuevoId) => {
    if (err) return res.status(500).json({ error: 'Error al calcular nuevo ID' });

    const sqlInsert = `
      INSERT INTO evento (id, descripcion, fecha_inicio, fecha_final, lugar, precio)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    db.query(sqlInsert, [nuevoId, descripcion.trim(), fecha_inicio, fecha_final, lugar.trim(), precio], (err2) => {
      if (err2) return res.status(500).json({ error: 'Error al insertar evento' });
      res.json({ mensaje: 'Evento agregado', id: nuevoId });
    });
  });
});

/**
 * @route POST /api/sala
 * @description Crea una nueva sala
 * @param {string} descripcion - Descripción de la sala (obligatorio)
 * @param {number} capacidad - Capacidad de la sala (obligatorio)
 * @param {number} id_evento - ID del evento asociado (obligatorio)
 */
app.post('/api/sala', (req, res) => {
  const { descripcion, capacidad, id_evento } = req.body;
  
  if (!descripcion || !capacidad || !id_evento) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios' });
  }

  obtenerNuevoId('sala', (err, nuevoId) => {
    if (err) return res.status(500).json({ error: 'Error al calcular nuevo ID' });

    const sqlInsert = `
      INSERT INTO sala (id, descripcion, capacidad, id_evento)
      VALUES (?, ?, ?, ?)
    `;
    db.query(sqlInsert, [nuevoId, descripcion.trim(), capacidad, id_evento], (err2) => {
      if (err2) return res.status(500).json({ error: 'Error al insertar sala' });
      res.json({ mensaje: 'Sala agregada', id: nuevoId });
    });
  });
});

/**
 * @route POST /api/conferencia
 * @description Crea una nueva conferencia
 * @param {string} descripcion - Descripción de la conferencia (obligatorio)
 * @param {number} 
 * id_sala - ID de la sala asociada (obligatorio)
 * @param {string} fecha_inicio - Fecha de inicio (obligatorio)
 * @param {string} fecha_final - Fecha de finalización (obligatorio)
 */
app.post('/api/conferencia', (req, res) => {
  const { descripcion, 
    id_sala, fecha_inicio, fecha_final } = req.body;
  
  if (!descripcion || !
    id_sala || !fecha_inicio || !fecha_final) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios' });
  }

  // Validación adicional de fechas
  if (new Date(fecha_final) <= new Date(fecha_inicio)) {
    return res.status(400).json({ error: 'La fecha final debe ser posterior a la fecha de inicio' });
  }

  obtenerNuevoId('conferencias', (err, nuevoId) => {
    if (err) return res.status(500).json({ error: 'Error al calcular nuevo ID' });

    const sqlInsert = `
      INSERT INTO conferencias (id, descripcion, 
      id_sala, fecha_inicio, fecha_final)
      VALUES (?, ?, ?, ?, ?)
    `;
    db.query(sqlInsert, [nuevoId, descripcion.trim(), 
      id_sala, fecha_inicio, fecha_final], (err2) => {
      if (err2) return res.status(500).json({ error: 'Error al insertar conferencia' });
      res.json({ mensaje: 'Conferencia agregada', id: nuevoId });
    });
  });
});

/**
 * @route POST /api/expositor
 * @description Crea un nuevo expositor
 * @param {string} descripcion - Nombre/descripción del expositor (obligatorio)
 * @param {string} empresa - Empresa del expositor (obligatorio)
 * @param {number} id_usuario - ID del usuario asociado (obligatorio)
 */
// Registrar nuevo expositor
app.post('/api/expositor', (req, res) => {
  const { descripcion, empresa, id_usuario } = req.body;
  
  // Validaciones estrictas
  if (!descripcion?.trim()) {
    return res.status(400).json({ error: 'El nombre/descripción es obligatorio' });
  }
  if (!empresa?.trim()) {
    return res.status(400).json({ error: 'La empresa es obligatoria' });
  }
  if (!id_usuario) {
    return res.status(400).json({ error: 'Debe asociar un usuario' });
  }

  obtenerNuevoId('expositores', (err, nuevoId) => {
    if (err) {
      console.error('Error calculando ID:', err);
      return res.status(500).json({ error: 'Error al calcular nuevo ID' });
    }

    const sqlInsert = `
      INSERT INTO expositores (id, descripcion, empresa, id_usuario)
      VALUES (?, ?, ?, ?)
    `;
    
    db.query(sqlInsert, 
      [nuevoId, descripcion.trim(), empresa.trim(), id_usuario], 
      (err2, result) => {
        if (err2) {
          console.error('Error insertando expositor:', err2);
          return res.status(500).json({ 
            error: 'Error al registrar expositor',
            detalle: err2.sqlMessage 
          });
        }
        
        res.json({ 
          mensaje: 'Expositor registrado', 
          id: nuevoId,
          detalles: { descripcion, empresa, id_usuario }
        });
    });
  });
});

/**
 * @route POST /api/actividad
 * @description Crea una nueva actividad
 * @param {string} nombre - Nombre de la actividad (obligatorio)
 * @param {string} descripcion - Descripción de la actividad (obligatorio)
 * @param {number} id_usuario - ID del usuario staff responsable (obligatorio)
 * @param {number} 
 * id_sala - ID de la sala asignada (obligatorio)
 * @param {string} fecha_inicio - Fecha y hora de inicio (obligatorio)
 * @param {string} fecha_final - Fecha y hora de finalización (obligatorio)
 */
app.post('/api/actividad', (req, res) => {
  const { nombre, descripcion, id_usuario, 
    id_sala, fecha_inicio, fecha_final } = req.body;
  
  // Validaciones
  if (!nombre?.trim()) {
    return res.status(400).json({ error: 'El nombre de la actividad es obligatorio' });
  }
  if (!descripcion?.trim()) {
    return res.status(400).json({ error: 'La descripción es obligatoria' });
  }
  if (!id_usuario) {
    return res.status(400).json({ error: 'Debe asignar un usuario staff' });
  }
  if (!
    id_sala
  ) {
    return res.status(400).json({ error: 'Debe asignar una sala' });
  }
  if (!fecha_inicio || !fecha_final) {
    return res.status(400).json({ error: 'Las fechas son obligatorias' });
  }
  if (new Date(fecha_final) <= new Date(fecha_inicio)) {
    return res.status(400).json({ error: 'La fecha final debe ser posterior a la fecha de inicio' });
  }

  obtenerNuevoId('actividades', (err, nuevoId) => {
    if (err) {
      console.error('Error calculando ID:', err);
      return res.status(500).json({ error: 'Error al calcular nuevo ID' });
    }

    const sqlInsert = `
      INSERT INTO actividades 
        (id, nombre, descripcion, id_usuario, 
        id_sala, fecha_inicio, fecha_final)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    
    db.query(sqlInsert, 
      [nuevoId, nombre.trim(), descripcion.trim(), id_usuario, 
        id_sala, fecha_inicio, fecha_final], 
      (err2, result) => {
        if (err2) {
          console.error('Error insertando actividad:', err2);
          return res.status(500).json({ 
            error: 'Error al registrar actividad',
            detalle: err2.sqlMessage 
          });
        }
        
        res.json({ 
          mensaje: 'Actividad registrada', 
          id: nuevoId,
          detalles: { nombre, descripcion, id_usuario, 
            id_sala, fecha_inicio, fecha_final }
        });
    });
  });
});

app.post('/api/boleto', (req, res) => {
  const { folio, id_usuario, id_evento } = req.body;
  
  if (!folio || !id_usuario || !id_evento) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios' });
  }

  obtenerNuevoId('boletos', (err, nuevoId) => {
    if (err) return res.status(500).json({ error: 'Error al calcular nuevo ID' });

    const sqlInsert = `
      INSERT INTO boletos (id, folio, id_usuario, id_evento, fecha_registro)
      VALUES (?, ?, ?, ?, NOW())
    `;
    db.query(sqlInsert, [nuevoId, folio, id_usuario, id_evento], (err2) => {
      if (err2) return res.status(500).json({ error: 'Error al insertar boleto' });
      res.json({ mensaje: 'Boleto agregado', id: nuevoId });
    });
  });
});

app.post('/api/login', (req, res) => {
  const { correo, contrasena } = req.body;

  if (!correo || !contrasena) {
    return res.status(400).json({ error: 'Correo y contraseña son obligatorios' });
  }

  const sql = `SELECT u.id, u.nombre, u.correo, u.contrasena, t.descripcion AS rol 
               FROM usuarios u
               JOIN tipo_usuario t ON u.tipo_usuario_id = t.id
               WHERE u.correo = ?`;

  db.query(sql, [correo], (err, results) => {
    if (err) return res.status(500).json({ error: 'Error en servidor' });
    if (results.length === 0) return res.status(401).json({ error: 'Usuario no encontrado' });

    const user = results[0];

    // Verificar contraseña
    const valido = bcrypt.compareSync(contrasena, user.contrasena);
    if (!valido) return res.status(401).json({ error: 'Contraseña incorrecta' });

    // Guardar datos en sesión
    req.session.user = {
      id: user.id,
      nombre: user.nombre,
      correo: user.correo,
      rol: user.rol
    };

    res.json({ mensaje: 'Login exitoso', user: req.session.user });
  });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) return res.status(500).json({ error: 'Error al cerrar sesión' });
    res.json({ mensaje: 'Sesión cerrada' });
  });
});

app.get('/api/session', (req, res) => {
  res.json({ user: req.session.user || null });
});

// Obtener conferencias disponibles (futuras o en curso)
app.get('/api/conferencias/disponibles', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT c.id, c.descripcion, c.fecha_inicio, c.fecha_final, 
           s.descripcion AS nombre_sala
    FROM conferencias c
    LEFT JOIN sala s ON c.id_sala = s.id
    WHERE c.fecha_final >= NOW()
    ORDER BY c.fecha_inicio;
  `;
  db.query(sql, (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener conferencias disponibles' });
    res.json(resultados);
  });
});

// Obtener id_usuario desde folio de boleto
app.get('/api/boletos/usuarioPorFolio/:folio', requireRole(['Administrador', 'Staff']), (req, res) => {
  const { folio } = req.params;
  const sql = `
    SELECT u.id as id_usuario, u.nombre 
    FROM boletos b
    JOIN usuarios u ON b.id_usuario = u.id
    WHERE b.folio = ?
  `;
  
  db.query(sql, [folio], (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al buscar usuario por folio' });
    
    if (resultados.length === 0) {
      return res.status(404).json({ error: 'Folio no encontrado' });
    }
    
    res.json(resultados[0]);
  });
});

// Verificar estado de asistencia
app.get('/api/asistencia/estado/:id_usuario/:id_conferencia', requireRole(['Administrador', 'Staff']), (req, res) => {
  const { id_usuario, id_conferencia } = req.params;
  
  const sql = `
    SELECT id, estado, fecha_entrada, fecha_salida 
    FROM asistencia 
    WHERE id_usuario = ? AND id_conferencia = ?
    ORDER BY fecha_entrada DESC 
    LIMIT 1
  `;
  
  db.query(sql, [id_usuario, id_conferencia], (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al verificar asistencia' });
    
    if (resultados.length === 0) {
      return res.json({ estado: 'libre' });
    }
    
    const asistencia = resultados[0];
    res.json({
      estado: asistencia.estado === 'entrada' && !asistencia.fecha_salida ? 'ocupado' : 'libre',
      registro: asistencia
    });
  });
});

// Registrar entrada
app.post('/api/asistencia/entrada', requireRole(['Administrador', 'Staff']), (req, res) => {
  const { id_usuario, id_conferencia } = req.body;

  // 0) Verificar si el usuario ya tiene CUALQUIER registro en esta conferencia
  const checkExistente = `
    SELECT id 
    FROM asistencia 
    WHERE id_usuario = ? 
      AND id_conferencia = ?
  `;
  db.query(checkExistente, [id_usuario, id_conferencia], (err, registros) => {
    if (err) return res.status(500).json({ error: 'Error al verificar asistencias previas' });

    if (registros.length > 0) {
      return res.status(400).json({ error: 'El usuario ya tiene un registro en esta conferencia y no puede registrarse de nuevo' });
    }

    // 1) Verificar si el usuario ya tiene una ENTRADA en otra conferencia sin salida
    const checkOtrasSql = `
      SELECT a.id, c.descripcion AS conferencia
      FROM asistencia a
      JOIN conferencias c ON a.id_conferencia = c.id
      WHERE a.id_usuario = ? 
        AND a.fecha_salida IS NULL
    `;
    db.query(checkOtrasSql, [id_usuario], (err2, abiertos) => {
      if (err2) return res.status(500).json({ error: 'Error al verificar otras asistencias abiertas' });

      if (abiertos.length > 0) {
        return res.status(400).json({ 
          error: `El usuario ya tiene una entrada sin salida en la conferencia "${abiertos[0].conferencia}". Debe registrarse salida primero.`
        });
      }

      // 2) Si pasa las validaciones, registrar nueva entrada
      obtenerNuevoId('asistencia', (err3, nuevoId) => {
        if (err3) return res.status(500).json({ error: 'Error al calcular nuevo ID' });

        const insertSql = `
          INSERT INTO asistencia (id, id_usuario, id_conferencia, fecha_entrada, estado) 
          VALUES (?, ?, ?, NOW(), 'entrada')
        `;
        
        db.query(insertSql, [nuevoId, id_usuario, id_conferencia], (err4) => {
          if (err4) return res.status(500).json({ error: 'Error al registrar entrada' });

          res.json({ 
            mensaje: 'Entrada registrada correctamente',
            id: nuevoId
          });
        });
      });
    });
  });
});


// Registrar salida
app.post('/api/asistencia/salida', requireRole(['Administrador', 'Staff']), (req, res) => {
  const { id_usuario, id_conferencia } = req.body;
  
  // Buscar el último registro de entrada sin salida
  const findSql = `
    SELECT id 
    FROM asistencia 
    WHERE id_usuario = ? AND id_conferencia = ? AND fecha_salida IS NULL 
    ORDER BY fecha_entrada DESC 
    LIMIT 1
  `;
  
  db.query(findSql, [id_usuario, id_conferencia], (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al buscar registro de entrada' });
    
    if (resultados.length === 0) {
      return res.status(400).json({ error: 'No se encontró una entrada registrada para este usuario' });
    }
    
    const idAsistencia = resultados[0].id;
    
    // Actualizar con la salida
    const updateSql = `
      UPDATE asistencia 
      SET fecha_salida = NOW(), estado = 'salida' 
      WHERE id = ?
    `;
    
    db.query(updateSql, [idAsistencia], (err, result) => {
      if (err) return res.status(500).json({ error: 'Error al registrar salida' });
      
      res.json({ mensaje: 'Salida registrada correctamente' });
    });
  });
});

// Obtener historial de asistencias
app.get('/api/asistencia/historial', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT a.id, a.fecha_entrada, a.fecha_salida, a.estado,
           u.nombre as nombre_usuario, b.folio,
           c.descripcion as conferencia
    FROM asistencia a
    JOIN usuarios u ON a.id_usuario = u.id
    JOIN boletos b ON u.id = b.id_usuario
    JOIN conferencias c ON a.id_conferencia = c.id
    ORDER BY a.fecha_entrada DESC
    LIMIT 50
  `;
  
  db.query(sql, (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al obtener historial' });
    res.json(resultados);
  });
});

// ================== VISITA STAND ==================
app.post('/api/visita-stand', requireRole(['Expositor']), (req, res) => {
  const { folio } = req.body;
  const expositorId = req.session.user.id_expositor; // ⚡ de la sesión

  if (!folio) return res.status(400).json({ error: "Folio requerido" });

  // 1) Verificar que el folio existe
  const sqlFolio = `
    SELECT b.id AS id_boleto, u.id AS id_usuario, u.nombre, u.correo, u.telefono
    FROM boletos b
    JOIN usuarios u ON b.id_usuario = u.id
    WHERE b.folio = ?
  `;

  db.query(sqlFolio, [folio], (err, result) => {
    if (err) return res.status(500).json({ error: "Error al buscar folio" });
    if (result.length === 0) return res.status(404).json({ error: "Folio no encontrado" });

    const { id_boleto, id_usuario } = result[0];

    // 2) Restricción: no permitir duplicados con mismo expositor y mismo folio
    const sqlCheck = `
      SELECT id FROM visita_stand 
      WHERE id_boleto = ? AND id_expositor = ?
    `;
    db.query(sqlCheck, [id_boleto, expositorId], (err2, existe) => {
      if (err2) return res.status(500).json({ error: "Error al verificar duplicados" });
      if (existe.length > 0) {
        return res.status(400).json({ error: "Este folio ya fue registrado con este expositor" });
      }

      // 3) Insertar visita
      obtenerNuevoId('visita_stand', (err3, nuevoId) => {
        if (err3) return res.status(500).json({ error: "Error al calcular ID" });

        const sqlInsert = `
          INSERT INTO visita_stand (id, id_boleto, id_expositor, fecha) 
          VALUES (?, ?, ?, NOW())
        `;
        db.query(sqlInsert, [nuevoId, id_boleto, expositorId], (err4) => {
          if (err4) return res.status(500).json({ error: "Error al registrar visita" });

          res.json({ mensaje: "Visita registrada correctamente", id: nuevoId });
        });
      });
    });
  });
});

// Consultar visitas de un expositor (solo ve sus propias visitas)
app.get('/api/visita-stand', requireRole(['Expositor']), (req, res) => {
  const expositorId = req.session.user.id_expositor;

  const sql = `
    SELECT v.id, b.folio, u.nombre AS usuario, u.correo, u.telefono, v.fecha
    FROM visita_stand v
    JOIN boletos b ON v.id_boleto = b.id
    JOIN usuarios u ON b.id_usuario = u.id
    WHERE v.id_expositor = ?
    ORDER BY v.fecha DESC
  `;

  db.query(sql, [expositorId], (err, results) => {
    if (err) return res.status(500).json({ error: "Error al cargar visitas" });
    res.json(results);
  });
});

/*----------------PAGINACIONES---------------------*/


// ====================== CONSULTAS CON PAGINACIÓN ======================

// Endpoint para obtener usuarios con paginación
app.get('/api/usuarios/paginacion', requireRole(['Administrador']), (req, res) => {
    const page = parseInt(req.query.page) || 1; // Página actual, por defecto es 1
    const limit = parseInt(req.query.limit) || 10; // Límite de registros por página, por defecto es 10
    const offset = (page - 1) * limit;

    // Consulta para obtener el total de usuarios
    const countSql = 'SELECT COUNT(*) AS total FROM usuarios';
    
    // Consulta para obtener los usuarios de la página actual
    const usuariosSql = `
        SELECT u.id, u.nombre, u.correo, u.telefono, u.fecha_registro, tu.descripcion AS tipo_usuario
        FROM usuarios u
        JOIN tipo_usuario tu ON u.tipo_usuario_id = tu.id
        ORDER BY u.id
        LIMIT ? OFFSET ?
    `;

    db.query(countSql, (err, countResult) => {
        if (err) {
            console.error('Error al obtener el total de usuarios:', err);
            return res.status(500).json({ error: 'Error al obtener el total de usuarios.' });
        }
        const totalUsuarios = countResult[0].total;

        db.query(usuariosSql, [limit, offset], (err, usuarios) => {
            if (err) {
                console.error('Error al consultar usuarios:', err);
                return res.status(500).json({ error: 'Error al cargar usuarios.' });
            }

            res.json({
                data: usuarios,
                total: totalUsuarios,
                page: page,
                limit: limit
            });
        });
    });
});

// ====================== CONSULTAS CON PAGINACIÓN PARA CONFERENCIAS ======================

app.get('/api/conferencias/paginacion', requireRole(['Administrador']), (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const offset = (page - 1) * limit;

    const countSql = 'SELECT COUNT(*) AS total FROM conferencias';

    const conferenciasSql = `
        SELECT c.id, c.descripcion, c.fecha_inicio, c.fecha_final, 
               s.descripcion AS nombre_sala
        FROM conferencias c
        JOIN sala s ON c.id_sala = s.id
        ORDER BY c.id
        LIMIT ? OFFSET ?
    `;

    db.query(countSql, (err, countResult) => {
        if (err) {
            console.error('Error al obtener el total de conferencias:', err);
            return res.status(500).json({ error: 'Error al obtener el total de conferencias.' });
        }
        const totalConferencias = countResult[0].total;

        db.query(conferenciasSql, [limit, offset], (err, conferencias) => {
            if (err) {
                console.error('Error al consultar conferencias:', err);
                return res.status(500).json({ error: 'Error al cargar conferencias.' });
            }

            res.json({
                data: conferencias,
                total: totalConferencias,
                page: page,
                limit: limit
            });
        });
    });
});

// ====================== CONSULTAS CON PAGINACIÓN PARA EXPOSITORES ======================

app.get('/api/expositores/paginacion', requireRole(['Administrador']), (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const offset = (page - 1) * limit;

    const countSql = 'SELECT COUNT(*) AS total FROM expositores';

    const expositoresSql = `
        SELECT e.id, u.nombre AS nombre_usuario, e.empresa, e.descripcion, u.telefono, u.correo
        FROM expositores e
        JOIN usuarios u ON e.id_usuario = u.id
        ORDER BY e.id ASC
        LIMIT ? OFFSET ?
    `;

    db.query(countSql, (err, countResult) => {
        if (err) {
            console.error('Error al obtener el total de expositores:', err);
            return res.status(500).json({ error: 'Error al obtener el total de expositores.' });
        }
        const totalExpositores = countResult[0].total;

        db.query(expositoresSql, [limit, offset], (err, expositores) => {
            if (err) {
                console.error('Error al consultar expositores:', err);
                return res.status(500).json({ error: 'Error al cargar expositores.' });
            }

            res.json({
                data: expositores,
                total: totalExpositores,
                page: page,
                limit: limit
            });
        });
    });
});

// ====================== CONSULTAS CON PAGINACIÓN PARA ACTIVIDADES ======================

app.get('/api/actividades/paginacion', requireRole(['Administrador']), (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const offset = (page - 1) * limit;

    // Consulta para obtener el total de actividades
    const countSql = 'SELECT COUNT(*) AS total FROM actividades';

    // Consulta para obtener las actividades con sus nombres de sala y usuario
    const actividadesSql = `
        SELECT a.id, a.nombre, a.descripcion, a.fecha_inicio, a.fecha_final, 
               u.nombre AS nombre_usuario, s.descripcion AS nombre_sala
        FROM actividades a
        JOIN usuarios u ON a.id_usuario = u.id
        JOIN sala s ON a.id_sala = s.id
        ORDER BY a.fecha_inicio ASC
        LIMIT ? OFFSET ?
    `;

    db.query(countSql, (err, countResult) => {
        if (err) {
            console.error('Error al obtener el total de actividades:', err);
            return res.status(500).json({ error: 'Error al obtener el total de actividades.' });
        }
        const totalActividades = countResult[0].total;

        db.query(actividadesSql, [limit, offset], (err, actividades) => {
            if (err) {
                console.error('Error al consultar actividades:', err);
                return res.status(500).json({ error: 'Error al cargar actividades.' });
            }

            res.json({
                data: actividades,
                total: totalActividades,
                page: page,
                limit: limit
            });
        });
    });
});

// ======================== VISITAS STAND ========================

//MODIFIQUE ESTO YA FUNCIONA OKAY

// Obtener visitas a stands
app.get('/api/visitas_stand', requireRole(['Administrador', 'Staff', 'Expositor']), (req, res) => {
  const usuarioSesion = req.session.user;

  let sql;
  let params = [];

  if (usuarioSesion.rol === 'Expositor') {
    // Filtrar solo las visitas del expositor logeado
    sql = `
      SELECT vs.id, b.folio, vs.fecha,
             u.nombre AS nombre_usuario,
             e.descripcion AS nombre_expositor
            
      FROM visita_stand vs
      JOIN boletos b ON vs.id_boleto = b.id
      JOIN usuarios u ON b.id_usuario = u.id
      JOIN expositores e ON vs.id_expositor = e.id
      
      WHERE e.id_usuario = ?             -- 👈 solo visitas del expositor logeado
      ORDER BY vs.fecha DESC
    `;
    params = [usuarioSesion.id];
  } else {
    // Admin o Staff ven todas
    sql = `
      SELECT vs.id, b.folio, vs.fecha,
             u.nombre AS nombre_usuario,
             e.descripcion AS nombre_expositor
            
      FROM visita_stand vs
      JOIN boletos b ON vs.id_boleto = b.id
      JOIN usuarios u ON b.id_usuario = u.id
      JOIN expositores e ON vs.id_expositor = e.id
      
      ORDER BY vs.fecha DESC
    `;
  }

  db.query(sql, params, (err, resultados) => {
    if (err) {
      console.error('Error al obtener visitas a stand:', err);
      return res.status(500).json({ error: 'Error al obtener visitas' });
    }
    res.json(resultados);
  });
});



// Obtener información completa del boleto por folio
app.get('/api/boletos/completo/:folio', requireRole(['Administrador', 'Staff','Expositor']), (req, res) => {
  const { folio } = req.params;
  
  // Se ha quitado la selección y el JOIN relacionados con 'conferencias'
  const sql = `
    SELECT b.id, b.folio, u.id as id_usuario, u.nombre as nombre_usuario,
           e.id as id_expositor, e.descripcion as nombre_expositor
    FROM boletos b
    JOIN usuarios u ON b.id_usuario = u.id
    JOIN expositores e ON b.id_evento = e.id_evento
    WHERE b.folio = ?
    LIMIT 1
  `;
  
  db.query(sql, [folio], (err, resultados) => {
    if (err) {
      console.error('Error al obtener información del boleto:', err);
      return res.status(500).json({ error: 'Error al obtener información del boleto' });
    }
    if (resultados.length === 0) return res.status(404).json({ error: 'Folio no encontrado' });
    
    res.json(resultados[0]);
  });
});

// Modificado y listo para usarses
// Registrar nueva visita a stand (solo con folio)
app.post('/api/visitas_stand', requireRole(['Administrador', 'Staff', 'Expositor']), (req, res) => {
  const { folio } = req.body;
  const usuarioSesion = req.session.user;

  console.log('Intentando registrar visita para folio:', folio);

  if (!folio) {
    return res.status(400).json({ error: 'El folio es obligatorio' });
  }

  // Verificar si el folio existe
  const checkFolioSql = 'SELECT id AS id_boleto, id_usuario, id_evento FROM boletos WHERE folio = ?';

  db.query(checkFolioSql, [folio], (err, resultados) => {
    if (err) return res.status(500).json({ error: 'Error al verificar folio', detalle: err.message });
    if (resultados.length === 0) return res.status(404).json({ error: 'Folio no encontrado' });

    const boleto = resultados[0];
    console.log('Boleto encontrado:', boleto);

    // Buscar el expositor que corresponde al usuario logeado
    const expositorSql = 'SELECT id FROM expositores WHERE id_usuario = ? LIMIT 1';
    db.query(expositorSql, [usuarioSesion.id], (err, expositorRes) => {
      if (err) return res.status(500).json({ error: 'Error al buscar expositor', detalle: err.message });
      if (expositorRes.length === 0) return res.status(404).json({ error: 'No se encontró expositor para este usuario logeado' });

      const idExpositor = expositorRes[0].id;

      // Se ha eliminado la lógica para buscar 'idConferencia'
      // Ahora solo se inserta 'id_boleto' y 'id_expositor'

      // Registrar visita
      obtenerNuevoId('visita_stand', (err, nuevoId) => {
        if (err) return res.status(500).json({ error: 'Error al calcular nuevo ID', detalle: err.message });

        const insertSql = `
          INSERT INTO visita_stand (id, id_boleto, id_expositor, fecha) 
          VALUES (?, ?, ?, NOW())
        `;

        // Se ha quitado 'idConferencia' de los valores a insertar
        db.query(insertSql, [nuevoId, boleto.id_boleto, idExpositor], (err) => {
          if (err) return res.status(500).json({ error: 'Error al registrar visita', detalle: err.message });

          res.json({ mensaje: 'Visita registrada correctamente', id: nuevoId });
        });
      });
    });
  });
});

//-----------------------REPORTES-------//

// Asistencia → solo Admin y Staff
app.get('/api/asistencia', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT 
      DATE(c.fecha_inicio) AS fecha,
      s.descripcion AS sala,
      COUNT(a.id_usuario) AS asistencia
    FROM asistencia a
    LEFT JOIN conferencias c ON a.id_conferencia = c.id
    LEFT JOIN sala s ON c.id_sala = s.id
    GROUP BY DATE(c.fecha_inicio), s.descripcion
    ORDER BY fecha, sala;
  `;

  db.query(sql, (err, resultados) => {
    if (err) {
      return res.status(500).json({ error: 'Error al obtener asistencia' });
    }
    res.json(resultados);
  });
});

// Ranking de expositores → solo Admin y Staff
app.get('/api/ranking_expositor', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT u.nombre AS expositor, COUNT(v.id) AS total_visitas
    FROM visita_stand v
    JOIN expositores e ON v.id_expositor = e.id
    JOIN usuarios u ON e.id_usuario = u.id
    GROUP BY u.nombre
    ORDER BY total_visitas DESC;
  `;

  db.query(sql, (err, resultados) => {
    if (err) {
      console.error("Error al obtener ranking:", err);
      return res.status(500).json({ error: 'Error al obtener ranking de expositores' });
    }
    res.json(resultados);
  });
});

// Tiempo promedio en conferencias → solo Admin y Staff
app.get('/api/tiempo_conferencia', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT 
      c.descripcion AS conferencia,
      COUNT(a.id_usuario) AS asistencia,
      AVG(TIMESTAMPDIFF(MINUTE, a.fecha_entrada, a.fecha_salida)) AS tiempo_promedio_minutos
    FROM asistencia a
    LEFT JOIN conferencias c ON a.id_conferencia = c.id
    GROUP BY c.descripcion
    ORDER BY asistencia DESC;
  `;

  db.query(sql, (err, resultados) => {
    if (err) {
      console.error("Error al obtener tiempo promedio por conferencia:", err);
      return res.status(500).json({ error: 'Error al obtener tiempo promedio por conferencia' });
    }
    res.json(resultados);
  });
});

// Conteo de asistentes por conferencia → solo Admin y Staff
app.get('/api/asistencia_conferencia', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT 
      c.id AS conferencia_id,
      c.descripcion AS conferencia,
      COUNT(a.id_usuario) AS asistencia
    FROM conferencias c
    LEFT JOIN asistencia a ON a.id_conferencia = c.id
    GROUP BY c.id, c.descripcion
    ORDER BY asistencia DESC, c.descripcion;
  `;

  db.query(sql, (err, resultados) => {
    if (err) {
      console.error("Error al obtener asistencia por conferencia:", err);
      return res.status(500).json({ error: 'Error al obtener asistencia por conferencia' });
    }
    res.json(resultados);
  });
});

// Boletos por año → Admin y Staff
app.get('/api/boletos_anio', requireRole(['Administrador', 'Staff']), (req, res) => {
  const sql = `
    SELECT 
      YEAR(b.fecha_registro) AS anio,
      COUNT(*) AS total_boletos
    FROM boletos b
    GROUP BY YEAR(b.fecha_registro)
    ORDER BY anio DESC;
  `;
  db.query(sql, (err, resultados) => {
    if (err) {
      console.error("Error al obtener boletos por año:", err);
      return res.status(500).json({ error: 'Error al obtener boletos por año' });
    }
    res.json(resultados);
  });
});

// Iniciar servidor
app.listen(3000, () => {
  console.log('🚀 Servidor corriendo en puerto 3000');
});