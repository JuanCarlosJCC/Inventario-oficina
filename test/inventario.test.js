'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, PRODUCTOS } = require('./helpers');

let n = 0;
const nid = () => `rec${String(++n).padStart(14, '0')}`;

async function base() {
  const t = await setup();
  const put = (tabla, fields) => { const id = nid(); t.db[tabla].set(id, { id, fields }); return id; };
  await t.addUser('jefa', 'clave-larga-1', { hashed: true, nombre: 'Jefa', rol: 'ADMIN_PRINCIPAL' });
  await t.addUser('oper', 'clave-larga-2', { hashed: true, nombre: 'Oper', rol: 'OPERADOR', permisos: { asignar: true } });
  put('almacenes', { nombre: 'Armario' }); put('almacenes', { nombre: 'Almacén' });
  const ana = put('personal', { nombre: 'Ana', cargo: 'X' });
  const beto = put('personal', { nombre: 'Beto', cargo: 'X' });
  const L = { sku: 'PROD-001', producto: 'Laptop', categoria: 'Laptops', cantidad: 1, activo: true };
  const M = { sku: 'PROD-002', producto: 'Mouse', categoria: 'Mouse', activo: true };
  const l1 = put(PRODUCTOS, { ...L, serie: 'L1', almacen: 'Armario' });
  const l2 = put(PRODUCTOS, { ...L, serie: 'L2', personal_asignado: 'Ana' });
  const mo = put(PRODUCTOS, { ...M, cantidad: 5, almacen: 'Armario' });
  const jefa = (await t.login('jefa', 'clave-larga-1')).cookie;
  const oper = (await t.login('oper', 'clave-larga-2')).cookie;
  const op = (body, cookie = jefa) => t.call('POST', '/api/operar', { body, cookie });
  const filas = () => [...t.db[PRODUCTOS].values()].map((r) => r.fields);
  const total = (sku) => filas().filter((f) => f.sku === sku).reduce((s, f) => s + f.cantidad, 0);
  return { t, op, put, filas, total, jefa, oper, ids: { ana, beto, l1, l2, mo } };
}
const P = (nombre) => ({ tipo: 'persona', nombre });
const K = (nombre) => ({ tipo: 'almacen', nombre });

const caso = (nombre, fn) => test(nombre, async () => { const x = await base(); try { await fn(x); } finally { x.t.close(); } });

caso('datos: una petición trae todo; sin sesión no; sin tablas nuevas avisa', async ({ t, jefa }) => {
  assert.equal((await t.call('GET', '/api/datos')).status, 401);
  const r = await t.call('GET', '/api/datos', { cookie: jefa });
  assert.equal(r.status, 200);
  assert.equal(r.json.productos.length, 3); assert.equal(r.json.almacenes.length, 2);
  assert.ok(!r.text.includes('scrypt$'));
  delete t.db.almacenes; delete t.db.movimientos;
  const s = await t.call('GET', '/api/datos', { cookie: jefa });
  assert.equal(s.status, 200); assert.equal(s.json.avisos.length, 2);
});

caso('mover con serie: misma fila, cambia de sitio y queda en el historial', async ({ t, op, ids }) => {
  const r = await op({ op: 'mover', items: [{ id: ids.l1 }], destino: P('ana') });
  assert.equal(r.status, 200);
  const f = t.db[PRODUCTOS].get(ids.l1).fields;
  assert.equal(f.personal_asignado, 'Ana'); assert.equal(f.almacen, undefined);
  const m = [...t.db.movimientos.values()][0].fields;
  assert.equal(m.tipo, 'ENTREGA'); assert.equal(m.desde, 'Armario'); assert.equal(m.hacia, 'Ana'); assert.equal(m.usuario, 'Jefa');
  // y de vuelta
  await op({ op: 'mover', items: [{ id: ids.l1 }], destino: K('Almacén') });
  assert.deepEqual([...t.db.movimientos.values()].map((x) => x.fields.tipo), ['ENTREGA', 'DEVOLUCIÓN']);
});

caso('mover por cantidad: parte, suma en destino y conserva el total', async ({ op, filas, total, ids }) => {
  assert.equal((await op({ op: 'mover', items: [{ id: ids.mo, cantidad: 2 }], destino: P('Ana') })).status, 200);
  assert.equal((await op({ op: 'mover', items: [{ id: ids.mo, cantidad: 1 }], destino: P('Ana') })).status, 200);
  assert.equal(total('PROD-002'), 5);
  assert.equal(filas().filter((f) => f.sku === 'PROD-002' && f.personal_asignado === 'Ana').length, 1);
  assert.equal(filas().find((f) => f.sku === 'PROD-002' && f.personal_asignado === 'Ana').cantidad, 3);
  // el resto completo se funde con la fila de Ana
  const r = await op({ op: 'mover', items: [{ id: ids.mo }], destino: P('Ana') });
  assert.deepEqual(r.json.productos.borradas, [ids.mo]);
  assert.equal(total('PROD-002'), 5); assert.equal(filas().filter((f) => f.sku === 'PROD-002').length, 1);
});

caso('mover rechaza cantidades imposibles, destinos inexistentes y filas viejas, sin tocar nada', async ({ op, total, ids }) => {
  for (const c of [0, -1, 6, 1.5, 'x', '', true, [1]]) {
    assert.equal((await op({ op: 'mover', items: [{ id: ids.mo, cantidad: c }], destino: P('Ana') })).status, 400, String(c));
  }
  assert.equal((await op({ op: 'mover', items: [{ id: ids.l1 }], destino: P('Nadie') })).status, 404);
  assert.equal((await op({ op: 'mover', items: [{ id: ids.l1 }], destino: K('Sótano') })).status, 404);
  assert.equal((await op({ op: 'mover', items: [{ id: ids.l1 }] })).status, 400);
  assert.equal((await op({ op: 'mover', items: [{ id: 'recZZZZZZZZZZZZZZ' }], destino: P('Ana') })).status, 409);
  assert.equal((await op({ op: 'mover', items: [{ id: ids.l1 }, { id: ids.mo, cantidad: 99 }], destino: P('Ana') })).status, 400);
  assert.equal(total('PROD-001'), 2); assert.equal(total('PROD-002'), 5);
});

caso('si Airtable rechaza la edición, se deshace lo creado (no se duplican unidades)', async ({ t, op, total, ids }) => {
  t.mock.fallar.si = (m, tabla) => m === 'PATCH' && tabla === PRODUCTOS;
  assert.equal((await op({ op: 'mover', items: [{ id: ids.mo, cantidad: 2 }], destino: P('Ana') })).status, 502);
  assert.equal(total('PROD-002'), 5);
});

caso('si falla solo el historial, el cambio se guarda y se avisa', async ({ t, op, ids }) => {
  t.mock.fallar.si = (m, tabla) => tabla === 'movimientos';
  const r = await op({ op: 'mover', items: [{ id: ids.l1 }], destino: P('Ana') });
  assert.equal(r.status, 200); assert.equal(r.json.avisos.length, 1);
  assert.equal(t.db[PRODUCTOS].get(ids.l1).fields.personal_asignado, 'Ana');
});

caso('alta: varias series de golpe, producto nuevo o existente, y cantidades que se suman', async ({ op, filas, total }) => {
  const r = await op({ op: 'alta', items: [
    { producto: 'laptop', series: ['l3', ' L4 '], destino: K('Armario') },
    { producto: 'Proyector', categoria: 'Otros', cantidad: 1, destino: K('Armario') },
    { producto: 'Mouse', cantidad: 3, destino: K('Armario') },
  ] });
  assert.equal(r.status, 200);
  assert.deepEqual(filas().filter((f) => f.sku === 'PROD-001').map((f) => f.serie).sort(), ['L1', 'L2', 'L3', 'L4']);
  assert.equal(filas().find((f) => f.producto === 'Proyector').sku, 'PROD-003');
  assert.equal(total('PROD-002'), 8); assert.equal(filas().filter((f) => f.sku === 'PROD-002').length, 1);
});

caso('alta: dos productos nuevos en la misma tanda no comparten SKU; series repetidas se rechazan enteras', async ({ t, op, filas }) => {
  await op({ op: 'alta', items: [
    { producto: 'A', categoria: 'C', cantidad: 1, destino: K('Armario') },
    { producto: 'B', categoria: 'C', cantidad: 1, destino: K('Armario') },
    { producto: 'a', categoria: 'C', cantidad: 2, destino: K('Armario') },
  ] });
  assert.deepEqual(filas().filter((f) => /^[AB]$/.test(f.producto)).map((f) => [f.sku, f.cantidad]), [['PROD-003', 3], ['PROD-004', 1]]);
  const antes = t.db[PRODUCTOS].size;
  assert.equal((await op({ op: 'alta', items: [{ producto: 'Laptop', series: ['N1', 'l1'], destino: K('Armario') }] })).status, 409);
  assert.equal((await op({ op: 'alta', items: [{ producto: 'Laptop', series: ['N1', 'n1'], destino: K('Armario') }] })).status, 409);
  assert.equal((await op({ op: 'alta', items: [{ producto: 'Nuevo', cantidad: 1, destino: K('Armario') }] })).status, 400);
  assert.equal(t.db[PRODUCTOS].size, antes);
});

caso('más de 10 filas: se reparte en bloques de 10', async ({ t, op }) => {
  const series = Array.from({ length: 23 }, (_, i) => `S${i}`);
  assert.equal((await op({ op: 'alta', items: [{ producto: 'Laptop', series, destino: K('Almacén') }] })).status, 200);
  const posts = t.mock.calls.filter((c) => c.method === 'POST' && c.table === PRODUCTOS);
  assert.deepEqual(posts.map((c) => c.body.records.length), [10, 10, 3]);
  assert.equal(t.db.movimientos.size, 23);
});

caso('serie: cambiar, rechazar repetida y quitar (se funde con las sin serie)', async ({ t, op, put, total, ids }) => {
  assert.equal((await op({ op: 'serie', id: ids.l2, serie: 'l1' })).status, 409);
  assert.equal((await op({ op: 'serie', id: ids.l2, serie: 'hp_x' })).status, 200);
  assert.equal(t.db[PRODUCTOS].get(ids.l2).fields.serie, 'HP_X');
  const ms = put(PRODUCTOS, { sku: 'PROD-002', producto: 'Mouse', categoria: 'Mouse', cantidad: 1, activo: true, serie: 'M1', almacen: 'Armario' });
  assert.equal((await op({ op: 'serie', id: ms, serie: '' })).status, 200);
  assert.equal(t.db[PRODUCTOS].has(ms), false); assert.equal(total('PROD-002'), 6);
  assert.equal((await op({ op: 'serie', id: ids.mo, serie: 'Z' })).status, 400);
});

caso('ajuste de conteo, baja parcial, reactivar y eliminar', async ({ t, op, total, filas, ids }) => {
  assert.equal((await op({ op: 'ajustar', id: ids.mo, cantidad: 7 })).status, 200);
  assert.equal((await op({ op: 'ajustar', id: ids.l1, cantidad: 3 })).status, 400);
  assert.equal((await op({ op: 'baja', items: [{ id: ids.mo, cantidad: 2 }], nota: 'malogrados' })).status, 200);
  assert.equal(total('PROD-002'), 7);
  const b = [...t.db[PRODUCTOS].values()].find((r) => r.fields.sku === 'PROD-002' && !r.fields.activo);
  assert.equal(b.fields.cantidad, 2); assert.equal(b.fields.almacen, undefined);
  assert.equal((await op({ op: 'mover', items: [{ id: b.id }], destino: P('Ana') })).status, 400);
  assert.equal((await op({ op: 'eliminar', items: [{ id: ids.mo }] })).status, 400); // activo: no
  assert.equal((await op({ op: 'reactivar', items: [{ id: b.id }], destino: K('Armario') })).status, 200);
  assert.equal(filas().filter((f) => f.sku === 'PROD-002').length, 1); assert.equal(total('PROD-002'), 7);
  await op({ op: 'baja', items: [{ id: ids.l1 }] });
  assert.equal((await op({ op: 'eliminar', items: [{ id: ids.l1 }] })).status, 200);
  assert.equal(t.db[PRODUCTOS].has(ids.l1), false);
});

caso('retirar personal: devuelve todo al almacén y ya no se le puede entregar; se puede reingresar', async ({ t, op, ids }) => {
  await op({ op: 'mover', items: [{ id: ids.mo, cantidad: 2 }], destino: P('Ana') });
  assert.equal((await op({ op: 'retirar', items: [{ id: ids.ana }, { id: ids.beto }] })).status, 400);
  assert.equal((await op({ op: 'retirar', items: [{ id: ids.ana }, { id: ids.beto }], destino: P('Beto') })).status, 400);
  assert.equal((await op({ op: 'retirar', items: [{ id: ids.ana }, { id: ids.beto }], destino: K('Armario') })).status, 200);
  assert.ok([...t.db[PRODUCTOS].values()].every((r) => r.fields.almacen === 'Armario' && !r.fields.personal_asignado));
  assert.equal(t.db[PRODUCTOS].get(ids.mo).fields.cantidad, 5);
  assert.equal((await op({ op: 'mover', items: [{ id: ids.l1 }], destino: P('Ana') })).status, 400);
  await op({ op: 'reingresar', id: ids.ana });
  assert.equal((await op({ op: 'mover', items: [{ id: ids.l1 }], destino: P('Ana') })).status, 200);
});

caso('sin ubicación: se puede registrar y mover ahí, pero no es destino al dar de baja a alguien', async ({ t, op, filas, ids }) => {
  assert.equal((await op({ op: 'alta', items: [{ producto: 'Cámara', categoria: 'Video', cantidad: 1, destino: { tipo: 'nada' } }] })).status, 200);
  const c = filas().find((f) => f.producto === 'Cámara'); assert.equal(c.almacen, undefined); assert.equal(c.personal_asignado, undefined);
  assert.equal((await op({ op: 'mover', items: [{ id: ids.mo, cantidad: 2 }], destino: { tipo: 'nada' } })).status, 200);
  assert.equal(filas().find((f) => f.sku === 'PROD-002' && !f.almacen && !f.personal_asignado).cantidad, 2);
  assert.equal((await op({ op: 'retirar', items: [{ id: ids.ana }], destino: { tipo: 'nada' } })).status, 400);
  assert.ok([...t.db.movimientos.values()].some((m) => m.fields.hacia === 'Sin ubicación'));
});

caso('baja y reingreso de personal quedan en el historial, aunque no tenga productos', async ({ t, op, ids }) => {
  assert.equal((await op({ op: 'retirar', items: [{ id: ids.beto }], nota: 'Fin de prácticas' })).status, 200);
  assert.equal(t.db.personal.get(ids.beto).fields.estado, 'RETIRADO');
  assert.equal((await op({ op: 'reingresar', id: ids.beto })).status, 200);
  assert.deepEqual([...t.db.movimientos.values()].map((m) => [m.fields.tipo, m.fields.producto]), [['BAJA PERSONAL', 'Beto'], ['REINGRESO', 'Beto']]);
});

caso('cambiar de producto: separa series y cantidades, conserva sitio y total', async ({ t, op, filas, total, ids }) => {
  assert.equal((await op({ op: 'reclasificar', items: [{ id: ids.l1 }, { id: ids.l2 }], producto: 'Laptop B', categoria: 'Laptops' })).status, 200);
  assert.deepEqual(filas().filter((f) => f.producto === 'Laptop B').map((f) => [f.sku, f.serie, f.personal_asignado || f.almacen]), [['PROD-003', 'L1', 'Armario'], ['PROD-003', 'L2', 'Ana']]);
  assert.equal((await op({ op: 'reclasificar', items: [{ id: ids.mo, cantidad: 2 }], producto: 'Mouse B' })).status, 200);
  assert.equal(total('PROD-002'), 3); assert.equal(total('PROD-004'), 2);
  assert.equal((await op({ op: 'reclasificar', items: [{ id: ids.mo, cantidad: 1 }], producto: 'mouse b' })).status, 200);
  assert.equal(total('PROD-004'), 3); assert.equal(filas().filter((f) => f.sku === 'PROD-004').length, 1);
  assert.equal((await op({ op: 'reclasificar', items: [{ id: ids.mo, cantidad: 9 }], producto: 'X' })).status, 400);
  assert.equal((await op({ op: 'reclasificar', items: [{ id: ids.mo }], producto: '' })).status, 400);
  void t;
});

caso('renombrar persona o almacén arrastra sus productos; no hay nombres repetidos', async ({ t, op, ids }) => {
  assert.equal((await op({ op: 'persona', id: ids.ana, nombre: 'Ana María', cargo: 'X' })).status, 200);
  assert.equal(t.db[PRODUCTOS].get(ids.l2).fields.personal_asignado, 'Ana María');
  assert.equal((await op({ op: 'persona', nombre: 'BETO', cargo: 'X' })).status, 409);
  const arm = [...t.db.almacenes.values()].find((r) => r.fields.nombre === 'Armario').id;
  await op({ op: 'almacen', id: arm, nombre: 'Armario 1' });
  assert.equal(t.db[PRODUCTOS].get(ids.mo).fields.almacen, 'Armario 1');
  assert.equal((await op({ op: 'almacen', nombre: 'almacén' })).status, 409);
  assert.equal((await op({ op: 'eliminarAlmacen', id: arm })).status, 400); // con productos: no
  assert.equal((await op({ op: 'eliminarPersona', id: ids.ana })).status, 400);
});

caso('permisos: cada acción exige el suyo; eliminar solo administrador; historial no editable', async ({ t, op, oper, ids }) => {
  assert.equal((await t.call('POST', '/api/operar', { body: { op: 'mover' } })).status, 401);
  assert.equal((await op({ op: 'mover', items: [{ id: ids.l1 }], destino: P('Ana') }, oper)).status, 200);
  for (const o of ['alta', 'ajustar', 'serie', 'producto', 'reclasificar', 'baja', 'reactivar', 'eliminar', 'persona', 'retirar', 'reingresar', 'eliminarPersona', 'almacen', 'eliminarAlmacen', 'categoria', 'cargo', 'categoriaEliminar', 'cargoEliminar']) {
    assert.equal((await op({ op: o, id: ids.l1, items: [{ id: ids.l1 }] }, oper)).status, 403, o);
  }
  assert.equal((await op({ op: 'constructor' })).status, 400);
  const r = await t.call('POST', '/api/records', { cookie: oper, body: { table: 'movimientos', fields: { tipo: 'X' } } });
  assert.equal(r.status, 403);
});

caso('categorías y cargos: crear, no repetir, no borrar en uso', async ({ op, ids, t }) => {
  assert.equal((await op({ op: 'categoria', nombre: 'Audio' })).status, 200);
  assert.equal((await op({ op: 'categoria', nombre: 'audio' })).status, 409);
  const c = [...t.db.categorias.values()][0].id;
  assert.equal((await op({ op: 'categoriaEliminar', id: c })).status, 200);
  await op({ op: 'cargo', nombre: 'x' });
  assert.equal((await op({ op: 'cargoEliminar', id: [...t.db.cargos.values()][0].id })).status, 400);
  void ids;
});
