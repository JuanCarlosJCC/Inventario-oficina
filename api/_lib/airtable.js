'use strict';
// Único lugar que habla con Airtable. La clave vive solo en variables de entorno
// del servidor; el navegador nunca la ve.

class AirtableError extends Error {
  constructor(status, detail) {
    super(`Airtable respondió ${status}`);
    this.status = status;
    this.detail = detail; // solo para los registros del servidor, nunca para el cliente
  }
}

function base() {
  const pat = process.env.AIRTABLE_PAT;
  const baseId = process.env.AIRTABLE_BASE_ID;
  if (!pat || !baseId) throw new Error('Faltan AIRTABLE_PAT o AIRTABLE_BASE_ID en el servidor.');
  return { pat, url: `${process.env.AIRTABLE_API_URL || 'https://api.airtable.com/v0'}/${baseId}` };
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function at(path, { method = 'GET', body } = {}) {
  const { pat, url } = base();
  for (let intento = 0; ; intento++) {
    const res = await fetch(`${url}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${pat}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    // 429 = demasiadas peticiones por segundo: Airtable NO aplicó nada, se puede repetir.
    if (res.status === 429 && intento < 3) { await espera(350 * 2 ** intento); continue; }
    if (!res.ok) throw new AirtableError(res.status, (await res.text()).slice(0, 300));
    return res.json();
  }
}

const enc = encodeURIComponent;

// Escapa un texto para usarlo dentro de comillas en filterByFormula.
const formulaText = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

// Lee una tabla completa (Airtable entrega 100 filas por página).
async function listar(table, params = '') {
  let records = []; let offset = null;
  do {
    const q = [params, offset ? `offset=${enc(offset)}` : ''].filter(Boolean).join('&');
    const page = await at(`${enc(table)}${q ? `?${q}` : ''}`);
    records = records.concat(page.records || []);
    offset = page.offset;
  } while (offset);
  return records;
}

const grupos = (lista, n = 10) => {
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
};

// Escrituras en bloque: hasta 10 registros por llamada en vez de uno por uno.
async function crearVarios(table, filas) {
  let out = [];
  for (const g of grupos(filas)) {
    const r = await at(enc(table), { method: 'POST', body: { records: g.map((fields) => ({ fields })) } });
    out = out.concat(r.records || []);
  }
  return out;
}

async function editarVarios(table, filas) {
  let out = [];
  for (const g of grupos(filas)) {
    const r = await at(enc(table), { method: 'PATCH', body: { records: g } });
    out = out.concat(r.records || []);
  }
  return out;
}

async function borrarVarios(table, ids) {
  for (const g of grupos(ids)) {
    await at(`${enc(table)}?${g.map((id) => `records[]=${enc(id)}`).join('&')}`, { method: 'DELETE' });
  }
}

module.exports = { at, AirtableError, formulaText, enc, listar, crearVarios, editarVarios, borrarVarios };
