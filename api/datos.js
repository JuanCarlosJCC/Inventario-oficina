'use strict';
// Todo lo que la pantalla necesita, en UNA sola petición.

const { listar, AirtableError } = require('./_lib/airtable');
const A = require('./_lib/auth');
const S = require('./_lib/security');
const { handle, methodNotAllowed } = require('./_lib/http');

const MAX_MOVIMIENTOS = 300;

// Si una tabla nueva todavía no existe en Airtable, la pantalla sigue funcionando y avisa.
async function opcional(promesa) {
  try { return await promesa; } catch (e) {
    if (e instanceof AirtableError && (e.status === 403 || e.status === 404 || e.status === 422)) return null;
    throw e;
  }
}

const plano = (recs) => recs.map((r) => ({ ...r.fields, id: r.id }));

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
  const user = await A.requireUser(req, res);
  if (!user) return;

  // Airtable admite 5 peticiones por segundo: van en dos tandas.
  const [productos, personal, almacenes, movimientos] = await Promise.all([
    listar(A.PRODUCTOS),
    listar('personal'),
    opcional(listar('almacenes')),
    opcional(listar('movimientos', `sort[0][field]=fecha&sort[0][direction]=desc&maxRecords=${MAX_MOVIMIENTOS}&pageSize=100`)),
  ]);
  const [categorias, cargos, roles] = await Promise.all([
    listar('categorias'), listar('cargos'), listar('roles'),
  ]);

  const avisos = [];
  if (!almacenes) avisos.push('Falta crear la tabla "almacenes" en Airtable.');
  if (!movimientos) avisos.push('Falta crear la tabla "movimientos" en Airtable: los cambios no quedarán en el historial.');

  return S.sendJson(res, 200, {
    user,
    productos: plano(productos),
    personal: plano(personal),
    almacenes: plano(almacenes || []),
    movimientos: plano(movimientos || []),
    categorias: plano(categorias),
    cargos: plano(cargos),
    roles: plano(roles),
    avisos,
  });
});
