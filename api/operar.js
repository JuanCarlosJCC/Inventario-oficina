'use strict';
// Una sola petición por acción: el servidor lee el estado real, valida las reglas,
// escribe en bloque y devuelve SOLO lo que cambió (la pantalla no recarga todo).

const { listar, crearVarios, editarVarios, borrarVarios, AirtableError } = require('./_lib/airtable');
const { Plan, Regla, texto, clave } = require('./_lib/inventario');
const A = require('./_lib/auth');
const S = require('./_lib/security');
const { handle, methodNotAllowed } = require('./_lib/http');

const MAX_ITEMS = 200;
const RETIRADO = 'RETIRADO';
const PRODUCTO_CAMPOS = ['sku', 'producto', 'categoria', 'serie', 'cantidad', 'observaciones', 'personal_asignado', 'almacen', 'activo', 'fecha_asignacion'];

const ids = (lista) => {
  if (!Array.isArray(lista) || !lista.length) throw new Regla('No hay nada seleccionado.');
  if (lista.length > MAX_ITEMS) throw new Regla(`Máximo ${MAX_ITEMS} registros por operación.`);
  lista.forEach((i) => { if (!i || !A.RECORD_ID.test(String(i.id || ''))) throw new Regla('Registro inválido.'); });
  return lista;
};

// Lee solo las tablas que la operación necesita.
async function contexto(user, { productos = true, personal = false, almacenes = false } = {}) {
  const [p, per, alm] = await Promise.all([
    productos ? listar(A.PRODUCTOS) : [],
    personal ? listar('personal') : [],
    almacenes ? listar('almacenes') : [],
  ]);
  return { plan: new Plan(p, { usuario: user.nombre || user.username }), personal: per, almacenes: alm };
}

function destino(ctx, d) {
  const nombre = texto(d && d.nombre);
  if (d && d.tipo === 'persona') {
    const p = nombre && ctx.personal.find((r) => clave(r.fields.nombre) === clave(nombre));
    if (!p) throw new Regla('Esa persona ya no existe.', 404);
    if (p.fields.estado === RETIRADO) throw new Regla(`${p.fields.nombre} ya no trabaja en la oficina.`);
    return { tipo: 'persona', nombre: p.fields.nombre };
  }
  if (d && d.tipo === 'almacen') {
    const a = nombre && ctx.almacenes.find((r) => clave(r.fields.nombre) === clave(nombre));
    if (!a) throw new Regla('Ese almacén no existe.', 404);
    return { tipo: 'almacen', nombre: a.fields.nombre };
  }
  if (d && d.tipo === 'nada') return { tipo: 'nada', nombre: '' };
  throw new Regla('Elija a dónde va.');
}

// Aplica el plan. Orden pensado para no perder unidades: crear -> editar -> borrar;
// si la edición falla, se deshace lo creado.
async function aplicar(plan) {
  const limpio = (f) => {
    const c = {};
    PRODUCTO_CAMPOS.forEach((k) => { if (f[k] !== undefined) c[k] = k === 'serie' && f[k] === '' ? null : f[k]; });
    return c;
  };
  const creadas = plan.nuevas.length ? await crearVarios(A.PRODUCTOS, plan.nuevas.map((r) => limpio(r.f))) : [];
  let editadas = [];
  try {
    const cambios = [...plan.cambios].map(([id, f]) => ({ id, fields: limpio(f) }));
    if (cambios.length) editadas = await editarVarios(A.PRODUCTOS, cambios);
  } catch (e) {
    if (creadas.length) {
      try { await borrarVarios(A.PRODUCTOS, creadas.map((r) => r.id)); } catch (e2) { S.audit('error_deshacer', { ids: creadas.map((r) => r.id) }); }
    }
    throw e;
  }
  if (plan.borradas.size) await borrarVarios(A.PRODUCTOS, [...plan.borradas]);

  const out = {
    productos: { filas: [...creadas, ...editadas].map(fila), borradas: [...plan.borradas] },
    movimientos: [], avisos: [],
  };
  if (plan.movs.length) {
    try {
      out.movimientos = (await crearVarios('movimientos', plan.movs)).map(fila);
    } catch (e) {
      S.audit('movimiento_no_guardado', { mensaje: e.message, detalle: e.detail, movimientos: plan.movs });
      out.avisos.push('El cambio se guardó, pero no se pudo anotar en el historial.');
    }
  }
  return out;
}

const fila = (r) => ({ ...r.fields, id: r.id });
const buscar = (lista, id, que) => {
  const r = lista.find((x) => x.id === id);
  if (!r) throw new Regla(`${que} ya no existe. Actualice la pantalla.`, 404);
  return r;
};
const nombreLibre = (lista, nombre, menosId, que) => {
  if (lista.some((r) => r.id !== menosId && clave(r.fields.nombre) === clave(nombre))) throw new Regla(`Ya existe ${que} con ese nombre.`, 409);
};

const OPS = {
  mover: ['asignar', async (user, b) => {
    const items = ids(b.items);
    const ctx = await contexto(user, { personal: true, almacenes: true });
    const d = destino(ctx, b.destino);
    items.forEach((i) => ctx.plan.mover(i.id, i.cantidad, d, b.nota));
    return aplicar(ctx.plan);
  }],

  alta: ['productos', async (user, b) => {
    const items = Array.isArray(b.items) ? b.items : [];
    const series = (i) => (i && Array.isArray(i.series) ? i.series.length : 0);
    if (!items.length) throw new Regla('No hay nada que registrar.');
    if (items.length > MAX_ITEMS || items.reduce((n, i) => n + series(i), 0) > MAX_ITEMS) throw new Regla(`Máximo ${MAX_ITEMS} registros por operación.`);
    const ctx = await contexto(user, { personal: true, almacenes: true });
    items.forEach((i) => ctx.plan.alta({ ...i, destino: destino(ctx, i && i.destino) }));
    return aplicar(ctx.plan);
  }],

  ajustar: ['productos', async (user, b) => {
    ids([b]);
    const ctx = await contexto(user);
    ctx.plan.ajustar(b.id, b.cantidad, b.nota);
    return aplicar(ctx.plan);
  }],

  serie: ['productos', async (user, b) => {
    ids([b]);
    const ctx = await contexto(user);
    ctx.plan.cambiarSerie(b.id, b.serie);
    return aplicar(ctx.plan);
  }],

  producto: ['productos', async (user, b) => {
    const ctx = await contexto(user);
    ctx.plan.editarProducto(texto(b.sku, 40), b);
    return aplicar(ctx.plan);
  }],

  reclasificar: ['productos', async (user, b) => {
    const items = ids(b.items);
    const ctx = await contexto(user);
    items.forEach((i) => ctx.plan.reclasificar(i.id, i.cantidad, b));
    return aplicar(ctx.plan);
  }],

  baja: ['deshabilitados', async (user, b) => {
    const items = ids(b.items);
    const ctx = await contexto(user);
    items.forEach((i) => ctx.plan.baja(i.id, i.cantidad, b.nota));
    return aplicar(ctx.plan);
  }],

  reactivar: ['deshabilitados', async (user, b) => {
    const items = ids(b.items);
    const ctx = await contexto(user, { personal: true, almacenes: true });
    const d = destino(ctx, b.destino);
    items.forEach((i) => ctx.plan.reactivar(i.id, d));
    return aplicar(ctx.plan);
  }],

  eliminar: ['admin', async (user, b) => {
    const items = ids(b.items);
    const ctx = await contexto(user);
    items.forEach((i) => ctx.plan.eliminar(i.id));
    return aplicar(ctx.plan);
  }],

  // ── Personal ──────────────────────────────────────────────────────────
  persona: ['personal', async (user, b) => {
    const f = { nombre: texto(b.nombre, 80), cargo: texto(b.cargo, 60), area: texto(b.area, 60), tipo: texto(b.tipo, 30) };
    if (!f.nombre) throw new Regla('Escriba el nombre completo.');
    if (!f.cargo) throw new Regla('Elija el cargo.');
    if (b.id) ids([b]);
    const ctx = await contexto(user, { productos: !!b.id, personal: true });
    nombreLibre(ctx.personal, f.nombre, b.id, 'una persona');
    if (!b.id) {
      const [r] = await crearVarios('personal', [{ ...f, estado: 'ACTIVO' }]);
      return { personal: { filas: [fila(r)] } };
    }
    const antes = buscar(ctx.personal, b.id, 'Esa persona');
    const [r] = await editarVarios('personal', [{ id: b.id, fields: f }]);
    let out = {};
    if (antes.fields.nombre !== f.nombre) { ctx.plan.renombrarSitio('persona', antes.fields.nombre, f.nombre); out = await aplicar(ctx.plan); }
    return { ...out, personal: { filas: [fila(r)] } };
  }],

  // Dar de baja a personal: devuelve TODO lo que tenga al almacén elegido y la saca de las listas (no la borra).
  retirar: ['personal', async (user, b) => {
    const lista = ids(b.items);
    const ctx = await contexto(user, { personal: true, almacenes: true });
    const personas = lista.map((i) => buscar(ctx.personal, i.id, 'Esa persona'));
    const tienen = personas.flatMap((p) => ctx.plan.enSitio({ tipo: 'persona', nombre: p.fields.nombre }));
    if (tienen.length) {
      const d = destino(ctx, b.destino);
      if (d.tipo !== 'almacen') throw new Regla('Elija el almacén al que vuelven sus productos.');
      tienen.forEach((r) => ctx.plan.mover(r.id, undefined, d, b.nota || 'Baja de personal'));
    }
    personas.forEach((p) => ctx.plan.mov('BAJA PERSONAL', { producto: p.fields.nombre }, 0, p.fields.nombre, 'Ya no trabaja', b.nota));
    const out = await aplicar(ctx.plan);
    const recs = await editarVarios('personal', personas.map((p) => ({ id: p.id, fields: { estado: RETIRADO } })));
    return { ...out, personal: { filas: recs.map(fila) } };
  }],

  reingresar: ['personal', async (user, b) => {
    ids([b]);
    const ctx = await contexto(user, { productos: false, personal: true });
    const p = buscar(ctx.personal, b.id, 'Esa persona');
    const [r] = await editarVarios('personal', [{ id: b.id, fields: { estado: 'ACTIVO' } }]);
    ctx.plan.mov('REINGRESO', { producto: p.fields.nombre }, 0, 'Ya no trabajaba', p.fields.nombre, '');
    return { ...(await aplicar(ctx.plan)), personal: { filas: [fila(r)] } };
  }],

  eliminarPersona: ['admin', async (user, b) => {
    ids([b]);
    const ctx = await contexto(user, { personal: true });
    const p = buscar(ctx.personal, b.id, 'Esa persona');
    if (ctx.plan.enSitio({ tipo: 'persona', nombre: p.fields.nombre }).length) throw new Regla('Esa persona todavía tiene productos.');
    await borrarVarios('personal', [b.id]);
    return { personal: { filas: [], borradas: [b.id] } };
  }],

  // ── Almacenes ─────────────────────────────────────────────────────────
  almacen: ['productos', async (user, b) => {
    const f = { nombre: texto(b.nombre, 60), descripcion: texto(b.descripcion, 200) };
    if (!f.nombre) throw new Regla('Escriba el nombre del almacén.');
    if (b.id) ids([b]);
    const ctx = await contexto(user, { productos: !!b.id, almacenes: true });
    nombreLibre(ctx.almacenes, f.nombre, b.id, 'un almacén');
    if (!b.id) {
      const [r] = await crearVarios('almacenes', [f]);
      return { almacenes: { filas: [fila(r)] } };
    }
    const antes = buscar(ctx.almacenes, b.id, 'Ese almacén');
    const [r] = await editarVarios('almacenes', [{ id: b.id, fields: f }]);
    let out = {};
    if (antes.fields.nombre !== f.nombre) { ctx.plan.renombrarSitio('almacen', antes.fields.nombre, f.nombre); out = await aplicar(ctx.plan); }
    return { ...out, almacenes: { filas: [fila(r)] } };
  }],

  eliminarAlmacen: ['admin', async (user, b) => {
    ids([b]);
    const ctx = await contexto(user, { almacenes: true });
    const a = buscar(ctx.almacenes, b.id, 'Ese almacén');
    if (ctx.plan.vivas().some((r) => clave(r.f.almacen) === clave(a.fields.nombre))) throw new Regla('Ese almacén todavía tiene productos.');
    await borrarVarios('almacenes', [b.id]);
    return { almacenes: { filas: [], borradas: [b.id] } };
  }],
};

// Categorías y cargos: crear y (si nadie los usa) eliminar.
[['categoria', 'categorias', 'productos', A.PRODUCTOS], ['cargo', 'cargos', 'personal', 'personal']].forEach(([campo, tabla, permiso, usadaEn]) => {
  OPS[campo] = [permiso, async (user, b) => {
    const nombre = campo === 'cargo' ? texto(b.nombre, 60).toUpperCase() : texto(b.nombre, 60);
    if (!nombre) throw new Regla('Escriba el nombre.');
    nombreLibre(await listar(tabla), nombre, null, 'un registro');
    const [r] = await crearVarios(tabla, [{ nombre }]);
    return { [tabla]: { filas: [fila(r)] } };
  }];
  OPS[`${campo}Eliminar`] = [permiso, async (user, b) => {
    ids([b]);
    const [lista, uso] = await Promise.all([listar(tabla), listar(usadaEn)]);
    const c = buscar(lista, b.id, 'Ese registro');
    if (uso.some((r) => clave(r.fields[campo]) === clave(c.fields.nombre))) throw new Regla('Todavía está en uso.');
    await borrarVarios(tabla, [b.id]);
    return { [tabla]: { filas: [], borradas: [b.id] } };
  }];
});

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
  if (!A.guardMutation(req, res)) return;
  const user = await A.requireUser(req, res);
  if (!user) return;

  const b = (await S.readJson(req)) || {};
  const op = Object.prototype.hasOwnProperty.call(OPS, b.op) ? OPS[b.op] : null;
  if (!op) return S.sendJson(res, 400, { error: 'Operación no permitida.' });
  const [permiso, fn] = op;
  if (permiso === 'admin' ? user.rol !== A.ADMIN : !A.can(user, permiso)) {
    S.audit('operacion_denegada', { usuario: user.username, op: b.op });
    return S.sendJson(res, 403, { error: 'No tiene permiso para esta acción.' });
  }

  try {
    const out = await fn(user, b);
    S.audit('operacion', { usuario: user.username, op: b.op, movimientos: (out.movimientos || []).length });
    return S.sendJson(res, 200, out);
  } catch (e) {
    if (e instanceof Regla) return S.sendJson(res, e.status, { error: e.message });
    if (e instanceof AirtableError && [403, 404, 422].includes(e.status)) {
      S.audit('airtable_estructura', { op: b.op, estado: e.status, detalle: e.detail });
      return S.sendJson(res, 502, { error: 'Airtable rechazó el cambio. Revise que existan las tablas almacenes y movimientos, y los campos almacen, tipo y estado.' });
    }
    throw e;
  }
});
