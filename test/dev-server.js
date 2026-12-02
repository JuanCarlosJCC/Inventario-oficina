'use strict';
// Servidor LOCAL de pruebas: sirve la página y /api/* con un Airtable simulado.
// Aplica las mismas cabeceras que vercel.json. No se despliega ni toca datos reales.
//   node test/dev-server.js                 (puerto 4173)
//   SEED_FILE=ruta.json  -> datos de partida { productos, personal, almacenes, categorias, cargos, roles }
//   DEMO=1                -> entra solo, sin pedir clave (solo en esta copia local)
//   LATENCIA=250         -> milisegundos por llamada, para parecerse a Airtable

const http = require('http');
const fs = require('fs');
const path = require('path');
const { setup, PRODUCTOS } = require('./helpers');

const root = path.join(__dirname, '..');
const globalHeaders = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers[0].headers;
const ESTATICOS = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/app.css': ['app.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'] };

const EJEMPLO = {
  personal: [{ nombre: 'Persona Uno', cargo: 'ANALISTA' }, { nombre: 'Persona Dos', cargo: 'ANALISTA' }],
  almacenes: [{ nombre: 'Armario' }, { nombre: 'Almacén' }],
  categorias: [{ nombre: 'Laptops' }, { nombre: 'Mouse' }],
  cargos: [{ nombre: 'ANALISTA' }],
  roles: [{ nombre: 'OPERADOR' }, { nombre: 'ADMINISTRADOR' }],
  productos: [
    { sku: 'PROD-001', categoria: 'Laptops', producto: 'Laptop', serie: 'L-1', cantidad: 1, activo: true, almacen: 'Armario' },
    { sku: 'PROD-002', categoria: 'Mouse', producto: 'Mouse', cantidad: 5, activo: true, almacen: 'Almacén' },
  ],
};

(async () => {
  const t = await setup({ latencia: Number(process.env.LATENCIA || 0) });
  const andy = await t.addUser('andy', 'andy-clave-123', { hashed: true, nombre: 'Andy Vilca', rol: 'ADMIN_PRINCIPAL' });
  await t.addUser('operador', 'operador-123', { hashed: true, nombre: 'Operador Prueba', rol: 'OPERADOR', permisos: { asignar: true } });
  const datos = process.env.SEED_FILE ? JSON.parse(fs.readFileSync(process.env.SEED_FILE, 'utf8')) : EJEMPLO;
  let n = 0;
  Object.entries(datos).forEach(([tabla, filas]) => filas.forEach((fields) => {
    const id = `rec${String(++n).padStart(14, '0')}`;
    t.db[tabla === 'productos' ? PRODUCTOS : tabla].set(id, { id, fields });
  }));

  const port = Number(process.env.PORT || 4173);
  http.createServer((req, res) => {
    const ruta = new URL(req.url, 'http://x').pathname;
    if (ruta.startsWith('/api/')) {
      const name = ruta.replace(/^\/api\//, '');
      if (!/^[a-z]+$/.test(name) || !fs.existsSync(path.join(root, 'api', `${name}.js`))) { res.statusCode = 404; return res.end('{}'); }
      return require(path.join(root, 'api', `${name}.js`))(req, res);
    }
    const e = ESTATICOS[ruta];
    if (!e) { res.statusCode = 404; return res.end(); }
    for (const h of globalHeaders) res.setHeader(h.key, h.value);
    if (process.env.DEMO && e[0] === 'index.html') res.setHeader('Set-Cookie', t.S.sessionCookie(t.S.signSession(andy.id)));
    res.setHeader('Content-Type', `${e[1]}; charset=utf-8`);
    res.setHeader('Cache-Control', 'no-store');
    return res.end(fs.readFileSync(path.join(root, e[0])));
  }).listen(port, '127.0.0.1', () => console.log(`LISTO http://127.0.0.1:${port}`));
})();
