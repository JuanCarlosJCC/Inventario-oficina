'use strict';
/* SICI · interfaz. Sin librerías: carga al instante. Los datos viven en Airtable y todo
   pasa por /api (el servidor guarda la clave, valida la sesión, los permisos y las reglas). */
(() => {
  // ── utilidades ─────────────────────────────────────────────────────────
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const txt = (v) => String(v || '').trim();
  const cmp = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const activo = (p) => p.activo === true || p.activo === 'true' || p.activo === 't';
  const cant = (p) => Number(p.cantidad) || 0;
  const guardado = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } } };

  const ICONOS = {
    caja: '<path d="m3 8 9-5 9 5v8l-9 5-9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    mapa: '<path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/>',
    gente: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4A6.5 6.5 0 0 1 21.5 20"/>',
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    baja: '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>',
    llave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>',
    ajustes: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    mano: '<circle cx="15.5" cy="8" r="3.5"/><path d="M9.5 20a6 6 0 0 1 12 0M2 12h7M6 9l3 3-3 3"/>',
    mas: '<path d="M12 5v14M5 12h14"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>', lupa: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    lapiz: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>', luna: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
    salir: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    laptop: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M2.5 19h19"/>', mouse: '<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 7v3"/>',
    rayo: '<path d="M13 3 5 13.5h6L11 21l8-10.5h-6z"/>', audio: '<path d="M4 15v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
    camara: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', disco: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 14h.01M11 14h6"/>',
    pc: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/>', usuario: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    basura: '<path d="M5 7h14M10 4h4M7 7l1 13h8l1-13"/>', volver: '<path d="M9 14 4 9l5-5"/><path d="M4 9h9a6 6 0 0 1 0 12h-2"/>', refrescar: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>',
    bajar: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14"/>', subir: '<path d="M12 16V5M7.5 9 12 4.5 16.5 9M5 20h14"/>',
  };
  const ic = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ICONOS.caja}</svg>`;
  const iconoDe = (p) => {
    const t = norm(`${p.producto} ${p.categoria}`);
    if (/cargador|regulador|estabiliz|bateria|ups/.test(t)) return 'rayo';
    if (/laptop|notebook/.test(t)) return 'laptop';
    if (/mouse|raton/.test(t)) return 'mouse';
    if (/audifono|parlante|microfono/.test(t)) return 'audio';
    if (/camara|webcam/.test(t)) return 'camara';
    if (/disco|memoria|usb/.test(t)) return 'disco';
    if (/computadora|monitor|pc|proyector|pantalla/.test(t)) return 'pc';
    return 'caja';
  };
  const COLORES = ['#2F5BFF', '#0F9D8A', '#7B4FD6', '#0891B2', '#B83280', '#1E3CB4', '#4F6B2E', '#8A3FA0'];
  const avatar = (nombre, cls = '') => {
    const p = txt(nombre).split(/\s+/); const ini = ((p[0] || '?')[0] + ((p[1] || '')[0] || '')).toUpperCase();
    let h = 0; for (const c of txt(nombre)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return `<span class="av ${cls}" style="background:${COLORES[h % COLORES.length]}" aria-hidden="true">${esc(ini)}</span>`;
  };
  const corto = (nombre) => { const p = txt(nombre).split(/\s+/); return p.length >= 4 ? `${p[0]} ${p[2]}` : p.slice(0, 2).join(' '); };
  const fecha = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }); };
  const hora = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }); };

  // ── estado ─────────────────────────────────────────────────────────────
  const E = {
    user: null, datos: null, vista: 'inventario', q: '', lugar: 'todos', cat: '', tipo: '',
    sel: new Map(), // id de fila -> cantidad
    per: new Set(), // personas marcadas
    asig: { per: '', marca: new Map(), cat: '' }, // pantalla Asignar
    usuarios: null, pendientes: 0,
  };
  const puede = (p) => !!E.user && (E.user.rol === 'ADMIN_PRINCIPAL' || !!(E.user.permisos || {})[p]);
  const admin = () => !!E.user && E.user.rol === 'ADMIN_PRINCIPAL';

  // ── red ────────────────────────────────────────────────────────────────
  async function api(url, opciones = {}) {
    let res;
    try { res = await fetch(url, { credentials: 'same-origin', ...opciones, headers: opciones.body ? { 'Content-Type': 'application/json' } : {} }); }
    catch (e) { throw new Error('Sin conexión. Revise su internet e intente de nuevo.'); }
    let data = null; try { data = await res.json(); } catch (e) { /* vacío */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'No se pudo completar. Intente de nuevo.'); err.status = res.status;
      if (res.status === 401 && E.user && !url.startsWith('/api/login')) { E.user = null; E.datos = null; E.sel.clear(); E.asig.marca.clear(); E.asig.per = ''; cerrarDialogo(); pintar(); errorLogin('Su sesión terminó. Ingrese de nuevo.'); }
      throw err;
    }
    return data;
  }
  function espera(d) { E.pendientes += d; $('#prog').classList.toggle('on', E.pendientes > 0); }

  async function cargar() {
    espera(1);
    try {
      const d = await api('/api/datos');
      E.user = d.user; E.datos = d; depurarSeleccion();
    } finally { espera(-1); }
  }

  // Las operaciones van en fila: nunca se pisan dos cambios.
  let cola = Promise.resolve();
  function operar(body) {
    const tarea = cola.then(async () => {
      espera(1);
      try { const r = await api('/api/operar', { method: 'POST', body: JSON.stringify(body) }); fundir(r); return r; } finally { espera(-1); }
    });
    cola = tarea.catch(() => {});
    return tarea;
  }
  function fundir(r) {
    if (!E.datos) return;
    ['productos', 'personal', 'almacenes', 'categorias', 'cargos'].forEach((t) => {
      if (!r[t]) return;
      const fuera = new Set(r[t].borradas || []);
      const porId = new Map((r[t].filas || []).map((f) => [f.id, f]));
      const lista = E.datos[t].filter((f) => !f._tmp && !fuera.has(f.id)).map((f) => { const n = porId.get(f.id); porId.delete(f.id); return n || f; });
      E.datos[t] = lista.concat([...porId.values()]);
    });
    if (r.movimientos) E.datos.movimientos = r.movimientos.concat(E.datos.movimientos);
    (r.avisos || []).forEach((a) => toast(a, { mal: true }));
    depurarSeleccion();
  }
  function depurarSeleccion() {
    const filas = new Map(E.datos.productos.map((p) => [p.id, p]));
    [...E.sel].forEach(([id, n]) => {
      const p = filas.get(id);
      if (!p || !activo(p)) E.sel.delete(id); else if (n > cant(p)) E.sel.set(id, cant(p));
    });
    [...E.asig.marca].forEach(([id, n]) => {
      const p = filas.get(id);
      if (!p || !activo(p) || lugarDe(p).tipo === 'persona') E.asig.marca.delete(id); else if (n > cant(p)) E.asig.marca.set(id, cant(p));
    });
    const vivos = new Set(E.datos.personal.map((p) => p.id));
    [...E.per].forEach((id) => { if (!vivos.has(id)) E.per.delete(id); });
  }

  // ── consultas ──────────────────────────────────────────────────────────
  const personas = () => E.datos.personal.filter((p) => p.estado !== 'RETIRADO').sort((a, b) => cmp(a.nombre, b.nombre));
  const retirados = () => E.datos.personal.filter((p) => p.estado === 'RETIRADO').sort((a, b) => cmp(a.nombre, b.nombre));
  const almacenes = () => [...E.datos.almacenes].sort((a, b) => cmp(a.nombre, b.nombre));
  const activos = () => E.datos.productos.filter(activo);
  const lugarDe = (p) => {
    if (txt(p.personal_asignado)) return { tipo: 'persona', nombre: txt(p.personal_asignado) };
    if (txt(p.almacen)) return { tipo: 'almacen', nombre: txt(p.almacen) };
    return { tipo: 'nada', nombre: 'Sin ubicación' };
  };
  const enLugar = (l) => activos().filter((p) => { const x = lugarDe(p); return x.tipo === l.tipo && norm(x.nombre) === norm(l.nombre); });
  const suma = (filas) => filas.reduce((n, p) => n + cant(p), 0);
  const porProducto = (filas) => {
    const m = new Map();
    filas.forEach((p) => { if (!m.has(p.sku)) m.set(p.sku, { sku: p.sku, producto: p.producto, categoria: p.categoria, filas: [] }); m.get(p.sku).filas.push(p); });
    const orden = { almacen: 0, nada: 1, persona: 2 };
    m.forEach((g) => g.filas.sort((a, b) => orden[lugarDe(a).tipo] - orden[lugarDe(b).tipo] || cmp(a.serie || '', b.serie || '') || cmp(lugarDe(a).nombre, lugarDe(b).nombre)));
    return [...m.values()].sort((a, b) => cmp(a.sku, b.sku));
  };
  const coincide = (p, q) => !q || norm([p.sku, p.producto, p.categoria, p.serie, lugarDe(p).nombre, p.observaciones].join(' ')).includes(q);

  // ── piezas ─────────────────────────────────────────────────────────────
  function unidad(p, { donde = true, nombre = false, arrastra = false } = {}) {
    const l = lugarDe(p); const sel = E.sel.has(p.id); const serie = txt(p.serie);
    const arriba = nombre ? p.producto : (serie || (l.tipo === 'persona' ? corto(l.nombre) : l.nombre));
    const abajo = nombre ? (serie || '') : (serie && donde ? (l.tipo === 'persona' ? corto(l.nombre) : l.nombre) : '');
    const marca = l.tipo === 'persona' && donde ? avatar(l.nombre) : `<span class="ub">${ic(nombre ? iconoDe(p) : l.tipo === 'persona' ? 'usuario' : 'caja')}</span>`;
    const lectura = `${p.producto}${serie ? `, serie ${serie}` : `, ${pl(cant(p), 'unidad', 'unidades')}`}, en ${l.nombre}`;
    return `<button type="button" class="uni ${l.tipo === 'nada' ? 'nada' : ''} ${p._tmp ? 'tmp' : ''}" data-act="sel" data-id="${esc(p.id)}" aria-pressed="${sel}" aria-label="${esc(lectura)}" ${arrastra && puede('asignar') ? 'draggable="true"' : ''}>${sel ? `<span class="ub">${ic('check')}</span>` : marca}<span class="tx"><b class="${!nombre && serie ? 'mono' : ''}">${esc(arriba)}</b>${abajo ? `<small>${esc(abajo)}</small>` : ''}</span>${serie ? '' : `<span class="x">×${cant(p)}</span>`}</button>`;
  }
  const vacio = (icono, texto, extra = '', s = '') => `<div class="vacio ${s}">${s ? '' : ic(icono)}<span>${texto}</span>${extra}</div>`;
  function destinos(act, { almac = true, pers = true, nada = false, marcado = '' } = {}) {
    const b = (tipo, nombre) => `<button type="button" class="dest ${tipo === 'persona' ? 'per' : tipo === 'nada' ? 'nada' : ''}" data-act="${act}" data-tipo="${tipo}" data-nombre="${esc(nombre)}" ${marcado !== null && act === 'marcarDestino' ? `role="radio" aria-checked="${marcado === `${tipo}|${nombre}`}"` : ''} title="${esc(nombre)}">${tipo === 'persona' ? avatar(nombre) : `<span class="ub">${ic(tipo === 'nada' ? 'baja' : 'caja')}</span>`}${esc(tipo === 'persona' ? corto(nombre) : nombre)}</button>`;
    return (almac ? almacenes().map((a) => b('almacen', a.nombre)).join('') : '') + (pers ? personas().map((p) => b('persona', p.nombre)).join('') : '') + (nada ? b('nada', 'Sin ubicación') : '');
  }

  // ── vistas ─────────────────────────────────────────────────────────────
  const VISTAS = {
    inventario: ['Inventario', 'caja'], asignar: ['Asignar productos', 'mano'], ubicaciones: ['Almacenes y personas', 'mapa'], personal: ['Trabajadores', 'gente'],
    historial: ['Historial', 'reloj'], bajas: ['Dar de baja', 'baja'], usuarios: ['Usuarios', 'llave'], ajustes: ['Ajustes', 'ajustes'],
  };
  function menu() {
    const n = { inventario: suma(activos()), personal: personas().length, bajas: E.datos.productos.filter((p) => !activo(p)).length + retirados().length };
    const item = (k) => `<button type="button" class="mod ${E.vista === k ? 'on' : ''}" data-act="ir" data-v="${k}" ${E.vista === k ? 'aria-current="page"' : ''}>${ic(VISTAS[k][1])}<span>${VISTAS[k][0]}</span>${n[k] ? `<span class="cnt">${n[k]}</span>` : ''}</button>`;
    return `<div class="grp">Inventario</div>${['inventario', ...(puede('asignar') ? ['asignar'] : []), 'ubicaciones', 'historial', 'bajas'].map(item).join('')}<div class="grp">Oficina</div>${item('personal')}${admin() ? item('usuarios') : ''}${puede('productos') || puede('personal') ? item('ajustes') : ''}`;
  }
  function armazon() {
    return `<div class="app" id="app">
      <aside class="side"><div class="brand"><div class="logo">${ic('caja')}</div><div><b>SICI</b><small>Inventario de oficina</small></div></div>
        <nav class="nav" id="nav" aria-label="Secciones"></nav>
        <div class="who">${avatar(E.user.nombre || E.user.username)}<div><b>${esc(E.user.nombre || E.user.username)}</b><small>${esc((E.user.rol || 'Solo lectura').replace('_', ' '))}</small></div>
          <button type="button" class="ibtn s" data-act="salir" aria-label="Cerrar sesión" title="Cerrar sesión">${ic('salir')}</button></div></aside>
      <header class="head"><button type="button" class="ibtn burger" data-act="menu" aria-label="Abrir menú">${ic('menu')}</button>
        <h1 class="crumb" id="titulo"></h1>
        <div class="buscar">${ic('lupa')}<input id="q" type="search" placeholder="Buscar producto, serie o persona" aria-label="Buscar" autocomplete="off" value="${esc(E.q)}"><kbd>/</kbd></div>
        <button type="button" class="ibtn" data-act="recargar" aria-label="Actualizar" title="Actualizar">${ic('refrescar')}</button>
        <button type="button" class="ibtn" data-act="tema" aria-label="Cambiar tema claro u oscuro" title="Tema">${ic('luna')}</button>
        ${puede('productos') ? `<button type="button" class="btn" data-act="alta" title="Ingresar productos a un almacén">${ic('mas')}<span>Registrar</span></button>` : ''}${puede('asignar') ? `<button type="button" class="btn pri" data-act="entregar" title="Dar productos disponibles a una persona">${ic('mano')}<span>Asignar productos</span></button>` : ''}</header>
      <main class="main" id="main" tabindex="-1"></main></div><div id="dock"></div>`;
  }

  function vInventario() {
    const q = norm(E.q); const todos = activos();
    const enUso = todos.filter((p) => lugarDe(p).tipo === 'persona'); const enAlm = todos.filter((p) => lugarDe(p).tipo === 'almacen'); const sin = todos.filter((p) => lugarDe(p).tipo === 'nada');
    const filtro = (p) => {
      const l = lugarDe(p);
      if (E.lugar === 'uso' && l.tipo !== 'persona') return false;
      if (E.lugar === 'alm' && l.tipo !== 'almacen') return false;
      if (E.lugar === 'sin' && l.tipo !== 'nada') return false;
      if (E.lugar.startsWith('a:') && !(l.tipo === 'almacen' && norm(l.nombre) === norm(E.lugar.slice(2)))) return false;
      if (E.cat && p.categoria !== E.cat) return false;
      if (E.tipo === 'serie' && !txt(p.serie)) return false;
      if (E.tipo === 'cant' && txt(p.serie)) return false;
      return coincide(p, q);
    };
    const grupos = porProducto(todos.filter(filtro));
    const kpi = (cls, icono, v, l, f) => `<button type="button" class="card kpi ${cls}" data-act="lugar" data-v="${f}"><span class="ki">${ic(icono)}</span><span><span class="v">${v}</span><br><span class="l">${l}</span></span></button>`;
    const chip = (v, t, n) => `<button type="button" class="fchip" data-act="lugar" data-v="${esc(v)}" aria-pressed="${E.lugar === v}">${esc(t)}${n === undefined ? '' : `<b>${n}</b>`}</button>`;
    const cats = [...new Set(todos.map((p) => p.categoria).filter(Boolean))].sort(cmp);
    return `${avisos()}
      <div class="kpis">${kpi('', 'caja', suma(todos), `unidades · ${porProducto(todos).length} productos`, 'todos')}${kpi('ok', 'mapa', suma(enAlm), 'disponibles en almacenes', 'alm')}${kpi('', 'gente', suma(enUso), 'en manos del personal', 'uso')}${sin.length ? kpi('auto', 'baja', suma(sin), 'sin ubicación', 'sin') : ''}</div>
      <div class="filtros">${chip('todos', 'Todo', suma(todos))}${almacenes().map((a) => chip(`a:${a.nombre}`, a.nombre, suma(enLugar({ tipo: 'almacen', nombre: a.nombre })))).join('')}${chip('alm', 'Disponibles', suma(enAlm))}${chip('uso', 'En uso', suma(enUso))}
        <select class="inp" data-cambio="cat" aria-label="Categoría"><option value="">Todas las categorías</option>${cats.map((c) => `<option ${E.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select class="inp" data-cambio="tipo" aria-label="Tipo de control"><option value="">Con y sin serie</option><option value="serie" ${E.tipo === 'serie' ? 'selected' : ''}>Con serie</option><option value="cant" ${E.tipo === 'cant' ? 'selected' : ''}>Por cantidad</option></select></div>
      <section class="card" aria-label="Productos">${grupos.length ? grupos.map(producto).join('') : vacio('lupa', q || E.cat || E.tipo || E.lugar !== 'todos' ? 'Nada coincide con el filtro.' : 'Todavía no hay productos.', '<button type="button" class="btn s" data-act="limpiar">Quitar filtros</button>')}</section>`;
  }
  function producto(g) {
    const libres = suma(g.filas.filter((p) => lugarDe(p).tipo !== 'persona')); const conSerie = g.filas.some((p) => txt(p.serie)); const sinSerie = g.filas.some((p) => !txt(p.serie));
    return `<article class="prod"><div class="prod-t"><div class="prod-i">${ic(iconoDe(g))}</div><div><h3>${esc(g.producto)}</h3>
      <div class="sub"><span class="n">${suma(g.filas)}</span><span>${esc(g.categoria)}</span><span class="pill ${conSerie ? '' : 'gris'}">${conSerie && sinSerie ? 'Mixto' : conSerie ? 'Con serie' : 'Por cantidad'}</span>${libres ? `<span class="pill ok">${pl(libres, 'disponible', 'disponibles')}</span>` : ''}</div></div>
      ${puede('productos') ? `<button type="button" class="ibtn s" data-act="editarProducto" data-sku="${esc(g.sku)}" aria-label="Editar ${esc(g.producto)}" title="Editar">${ic('lapiz')}</button>` : ''}</div>
      <div class="unis">${g.filas.map((p) => unidad(p)).join('')}</div></article>`;
  }
  function avisos() { return (E.datos.avisos || []).map((a) => `<div class="note bad">${esc(a)}</div>`).join(''); }

  // Asignar: a la izquierda quién, a la derecha SOLO lo que está disponible.
  function vAsignar() {
    const q = norm(E.q); const libresTodo = activos().filter((p) => lugarDe(p).tipo !== 'persona' && !p._tmp);
    const cats = [...new Set(libresTodo.map((p) => p.categoria).filter(Boolean))].sort(cmp);
    if (E.asig.cat && !cats.includes(E.asig.cat)) E.asig.cat = '';
    const grupos = porProducto(libresTodo.filter((p) => (!E.asig.cat || p.categoria === E.asig.cat) && coincide(p, q)));
    const fila = (p) => {
      const tiene = enLugar({ tipo: 'persona', nombre: p.nombre }); const on = E.asig.per === p.id;
      return `<button type="button" class="quien" role="radio" aria-checked="${on}" data-act="quien" data-id="${esc(p.id)}">${avatar(p.nombre)}<span class="t"><b>${esc(p.nombre)}</b><small>${tiene.length ? `Ya tiene: ${esc(tiene.map((x) => x.serie || `${x.producto}${cant(x) > 1 ? ` ×${cant(x)}` : ''}`).join(', '))}` : 'No tiene nada asignado'}</small></span>${on ? ic('check') : ''}</button>`;
    };
    const libre = (p) => {
      const on = E.asig.marca.has(p.id); const serie = txt(p.serie); const l = lugarDe(p);
      return `<button type="button" class="uni ${l.tipo === 'nada' ? 'nada' : ''}" data-act="marcarLibre" data-id="${esc(p.id)}" aria-pressed="${on}" aria-label="${esc(`${p.producto} ${serie || `${cant(p)} disponibles`}, en ${l.nombre}`)}"><span class="ub">${ic(on ? 'check' : 'caja')}</span><span class="tx"><b class="${serie ? 'mono' : ''}">${esc(serie || l.nombre)}</b>${serie ? `<small>${esc(l.nombre)}</small>` : ''}</span>${serie ? '' : `<span class="x">×${cant(p)}</span>`}</button>`;
    };
    const chip = (v, t) => `<button type="button" class="fchip" data-act="catAsig" data-v="${esc(v)}" aria-pressed="${E.asig.cat === v}">${esc(t)}</button>`;
    return `${avisos()}<div class="asig"><section class="card" aria-label="A quién"><div class="card-h"><h2><span class="paso">1</span>¿A quién?</h2></div><div class="quienes" role="radiogroup" aria-label="Persona">${personas().map(fila).join('') || vacio('', 'Agregue personal primero.', '', 's')}</div></section>
      <section class="card" aria-label="Disponible"><div class="card-h"><div><h2><span class="paso">2</span>¿Qué se lleva?</h2><p>Solo aparece lo que está disponible: ${pl(suma(libresTodo), 'unidad', 'unidades')}</p></div></div>
        <div class="filtros" style="padding:14px 20px 4px">${chip('', 'Todo')}${cats.map((c) => chip(c, c)).join('')}</div>
        ${grupos.length ? grupos.map((g) => `<article class="prod"><div class="prod-t"><div class="prod-i">${ic(iconoDe(g))}</div><div><h3>${esc(g.producto)}</h3><div class="sub"><span class="pill ok">${pl(suma(g.filas), 'disponible', 'disponibles')}</span></div></div></div><div class="unis">${g.filas.map(libre).join('')}</div></article>`).join('') : vacio('lupa', q || E.asig.cat ? 'Nada disponible con ese filtro.' : 'No hay nada disponible.')}</section></div>`;
  }
  function dockAsignar(d) {
    const m = [...E.asig.marca].map(([id, n]) => [prod(id), n]).filter(([p]) => p); const per = E.datos.personal.find((p) => p.id === E.asig.per);
    document.body.classList.toggle('con-dock', m.length > 0);
    if (!m.length) { d.innerHTML = ''; return; }
    const total = m.reduce((a, [, n]) => a + n, 0); const nota = $('#dnota') ? $('#dnota').value : '';
    d.innerHTML = `<div class="dock" role="region" aria-label="Por asignar"><div class="sels">${m.map(([p, n]) => pildora(p, n, 'asig')).join('')}</div>
      <div class="dests"><input class="inp nota" id="dnota" placeholder="Nota (opcional)" aria-label="Nota" maxlength="300" value="${esc(nota)}"><span class="acts" style="flex-wrap:nowrap"><button type="button" class="btn ghost" data-act="nadaAsig">Limpiar</button><button type="button" class="btn pri" data-act="asignarYa" ${per ? '' : 'disabled'}>${per ? `Asignar ${total === 1 ? '1 producto' : `${total} productos`} a ${esc(corto(per.nombre))}` : 'Elija a quién'}</button></span></div></div>`;
  }
  // Píldora de algo marcado, con cantidad si no lleva serie.
  function pildora(p, n, de) {
    const c = `data-id="${esc(p.id)}" data-de="${de}"`;
    return `<span class="sel">${esc(p.producto)}${txt(p.serie) ? ` <span class="mono">${esc(p.serie)}</span>` : ` <span class="step"><button type="button" data-act="menos" ${c} ${n <= 1 ? 'disabled' : ''} aria-label="Menos">−</button><input inputmode="numeric" data-cambio="cantSel" ${c} value="${n}" aria-label="Cantidad de ${esc(p.producto)}"><button type="button" data-act="masUno" ${c} ${n >= cant(p) ? 'disabled' : ''} aria-label="Más">+</button><button type="button" class="todas" data-act="todas" ${c} title="Todas" aria-label="Marcar las ${cant(p)}">/${cant(p)}</button></span>`}<button type="button" class="ibtn" data-act="${de === 'asig' ? 'marcarLibre' : 'sel'}" data-id="${esc(p.id)}" aria-label="Quitar ${esc(p.producto)}">${ic('x')}</button></span>`;
  }

  function vUbicaciones() {
    const q = norm(E.q);
    const tarjeta = (l, sub, icono, id) => {
      const filas = enLugar(l).filter((p) => coincide(p, q) || norm(l.nombre).includes(q)).sort((a, b) => cmp(a.sku, b.sku) || cmp(a.serie || '', b.serie || ''));
      if (q && !filas.length && !norm(l.nombre).includes(q)) return '';
      return `<section class="card sitio" data-soltar="${l.tipo}" data-nombre="${esc(l.nombre)}" aria-label="${esc(l.nombre)}"><div class="sitio-h">${icono}<div class="t"><b>${esc(l.nombre)}</b><small>${esc(sub)}${sub ? ' · ' : ''}${pl(suma(filas), 'unidad', 'unidades')}</small></div>
        ${l.tipo === 'persona' && puede('asignar') ? `<button type="button" class="btn s" data-act="entregar" data-id="${esc(id)}">${ic('mano')}Asignar productos</button>` : ''}${l.tipo === 'persona' && puede('personal') ? `<button type="button" class="ibtn s" data-act="retirar" data-id="${esc(id)}" aria-label="Dar de baja a ${esc(l.nombre)}" title="Dar de baja al trabajador">${ic('baja')}</button>` : ''}${l.tipo === 'almacen' && puede('productos') ? `<button type="button" class="btn s" data-act="alta" data-almacen="${esc(l.nombre)}">${ic('mas')}Registrar</button>` : ''}</div>
        ${filas.length ? `<div class="unis">${filas.map((p) => unidad(p, { donde: false, nombre: true, arrastra: true })).join('')}</div>` : vacio('', l.tipo === 'persona' ? 'No tiene nada asignado.' : 'Vacío.', '', 's')}</section>`;
    };
    const sin = activos().filter((p) => lugarDe(p).tipo === 'nada');
    const alm = almacenes().map((a) => tarjeta({ tipo: 'almacen', nombre: a.nombre }, a.descripcion || '', `<span class="ki">${ic('mapa')}</span>`, a.id)).join('');
    const per = personas().map((p) => tarjeta({ tipo: 'persona', nombre: p.nombre }, [p.cargo, p.area].filter(Boolean).join(' · '), avatar(p.nombre), p.id)).join('');
    return `${avisos()}${sin.length ? tarjeta({ tipo: 'nada', nombre: 'Sin ubicación' }, 'Elija un almacén para estas unidades', `<span class="ki nada">${ic('baja')}</span>`) : ''}
      <div class="sec">Almacenes</div><div class="sitios">${alm || (q ? vacio('', 'Nada coincide.', '', 's') : vacio('', 'Todavía no hay almacenes.', puede('productos') ? '<button type="button" class="btn s" data-act="almacen">Crear almacén</button>' : '', 's'))}</div>
      <div class="sec">Trabajadores</div><div class="sitios">${per || vacio('', 'Nada coincide.', '', 's')}</div>`;
  }

  function vPersonal() {
    const q = norm(E.q); const ok = (p) => !q || norm([p.nombre, p.cargo, p.area, p.tipo].join(' ')).includes(q); const edita = puede('personal');
    const filas = personas().filter(ok); const ret = retirados().filter(ok); const marcadas = filas.filter((p) => E.per.has(p.id));
    const marcable = edita && filas.length > 1;
    return `<section class="card"><div class="card-h"><div><h2>Trabajan en la oficina</h2><p>${pl(filas.length, 'persona', 'personas')}</p></div><div class="acts">${marcadas.length ? `<button type="button" class="btn danger" data-act="retirar">Dar de baja a ${marcadas.length}</button>` : ''}${edita ? `<button type="button" class="btn" data-act="persona">${ic('mas')}Agregar trabajador</button>` : ''}</div></div>${filas.length ? filas.map((p) => filaPersona(p, false, marcable)).join('') : vacio('gente', 'Nadie coincide.')}</section>
      ${cajaRetirados(ret)}`;
  }
  function filaPersona(p, retirado, marcable) {
    const tiene = enLugar({ tipo: 'persona', nombre: p.nombre }); const edita = puede('personal'); const n = esc(p.nombre);
    return `<div class="fp ${E.per.has(p.id) ? 'marcada' : ''}">${marcable ? `<input type="checkbox" data-cambio="per" data-id="${esc(p.id)}" ${E.per.has(p.id) ? 'checked' : ''} aria-label="Marcar a ${n}">` : ''}${avatar(p.nombre)}
      <div class="t"><b>${n}</b><small>${esc([p.tipo, p.cargo, p.area].filter(Boolean).join(' · '))}</small>${retirado ? '' : `<div class="tags">${tiene.length ? tiene.map((x) => `<span class="pill gris" title="${esc(x.producto)}">${esc(x.serie || (cant(x) > 1 ? `${x.producto} ×${cant(x)}` : x.producto))}</span>`).join(' ') : '<span class="hint">Nada asignado</span>'}</div>`}</div>
      <div class="acts">${retirado ? (edita ? `<button type="button" class="btn s" data-act="reingresar" data-id="${esc(p.id)}" aria-label="Volver a activar a ${n}">${ic('volver')}Volver a activar</button>${admin() ? `<button type="button" class="ibtn s" data-act="eliminarPersona" data-id="${esc(p.id)}" aria-label="Eliminar a ${n}" title="Eliminar para siempre">${ic('basura')}</button>` : ''}` : '') : `${puede('asignar') ? `<button type="button" class="btn s" data-act="entregar" data-id="${esc(p.id)}">${ic('mano')}Asignar productos</button>` : ''}${edita ? `<button type="button" class="btn s ghost" data-act="persona" data-id="${esc(p.id)}" aria-label="Editar a ${n}">Editar</button><button type="button" class="btn s danger" data-act="retirar" data-id="${esc(p.id)}" aria-label="Dar de baja a ${n}">Dar de baja</button>` : ''}`}</div></div>`;
  }
  const cajaRetirados = (l) => `<section class="card"><div class="card-h"><div><h2>Trabajadores dados de baja</h2><p>${l.length ? 'Ya no trabajan; se pueden volver a activar' : 'Nadie está de baja'}</p></div><div class="acts">${puede('personal') && E.vista === 'bajas' ? '<button type="button" class="btn danger" data-act="elegirBaja">' + ic('baja') + 'Dar de baja a un trabajador</button>' : ''}</div></div>${l.map((p) => filaPersona(p, true, false)).join('')}</section>`;

  function movimientos() {
    const m = E.datos.movimientos.map((x) => ({ ...x }));
    const primera = m.reduce((a, x) => (a && a < x.fecha ? a : x.fecha), '');
    // Lo anterior a este historial: la última asignación conocida de cada fila.
    E.datos.productos.forEach((p) => { if (p.fecha_asignacion && txt(p.personal_asignado) && (!primera || p.fecha_asignacion < primera)) m.push({ fecha: p.fecha_asignacion, tipo: 'ANTERIOR', producto: p.producto, sku: p.sku, serie: p.serie, cantidad: p.cantidad, desde: '', hacia: p.personal_asignado, usuario: '', nota: '' }); });
    return m.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
  }
  function vHistorial() {
    const q = norm(E.q); const l = movimientos().filter((m) => !q || norm(Object.values(m).join(' ')).includes(q));
    const cls = { ENTREGA: '', TRASPASO: '', 'DEVOLUCIÓN': 'ok', TRASLADO: 'ok', INGRESO: 'ok', 'REACTIVACIÓN': 'ok', BAJA: 'bad', ELIMINADO: 'bad', 'BAJA PERSONAL': 'bad', REINGRESO: 'ok', AJUSTE: 'auto', 'EDICIÓN': 'auto', ANTERIOR: 'gris' };
    return `<section class="card"><div class="card-h"><div><h2>Movimientos</h2><p>Quién movió qué, cuándo y hacia dónde</p></div></div>${l.length ? `<div class="tw"><table class="g"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Producto</th><th>Cant.</th><th>De</th><th>A</th><th>Hecho por</th><th>Nota</th></tr></thead><tbody>${l.slice(0, 300).map((m) => `<tr><td class="nw">${esc(fecha(m.fecha))}<br><small class="muted mono">${esc(hora(m.fecha))}</small></td><td><span class="pill ${cls[m.tipo] || ''}">${esc(m.tipo === 'ANTERIOR' ? 'Registro anterior' : txt(m.tipo).charAt(0) + txt(m.tipo).slice(1).toLowerCase())}</span></td><td><b>${esc(m.producto)}</b>${m.serie ? ` <span class="code">${esc(m.serie)}</span>` : ''}</td><td class="mono">${esc(m.cantidad || '—')}</td><td>${esc(m.desde || '—')}</td><td>${esc(m.hacia || '—')}</td><td>${esc(m.usuario || '—')}</td><td class="muted">${esc(m.nota)}</td></tr>`).join('')}</tbody></table></div>` : vacio('reloj', 'Sin movimientos.')}</section>`;
  }

  function vBajas() {
    const q = norm(E.q); const ret = retirados().filter((p) => !q || norm([p.nombre, p.cargo, p.area].join(' ')).includes(q)); const l = E.datos.productos.filter((p) => !activo(p) && coincide(p, q)).sort((a, b) => cmp(a.sku, b.sku));
    return `<section class="card"><div class="card-h"><div><h2>Productos dados de baja</h2><p>${l.length ? 'Ya no cuentan en el inventario; se pueden reactivar' : 'Malogrados, perdidos o vendidos: salen del inventario'}</p></div><div class="acts">${puede('deshabilitados') ? `<button type="button" class="btn danger" data-act="bajaProductos">${ic('baja')}Dar de baja un producto</button>` : ''}</div></div>${l.length ? `<div class="tw"><table class="g"><thead><tr><th>Producto</th><th>Serie</th><th>Cant.</th><th>Motivo</th><th></th></tr></thead><tbody>${l.map((p) => `<tr><td><b>${esc(p.producto)}</b> <small class="muted">${esc(p.sku)}</small></td><td class="mono">${esc(p.serie || '—')}</td><td class="mono">${cant(p)}</td><td class="muted">${esc(txt(p.observaciones).replace(/\(?LOTE-\d+\)?/g, ''))}</td><td class="fin">${puede('deshabilitados') ? `<button type="button" class="btn s" data-act="reactivar" data-id="${esc(p.id)}">${ic('volver')}Reactivar</button>` : ''}${admin() ? ` <button type="button" class="ibtn s" data-act="eliminar" data-id="${esc(p.id)}" aria-label="Eliminar definitivamente" title="Eliminar">${ic('basura')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : vacio('', 'Ningún producto está dado de baja.', '', 's')}</section>${cajaRetirados(ret)}`;
  }

  function vAjustes() {
    const lista = (tabla, campo, titulo, sub, permiso) => (puede(permiso) ? `<section class="card"><div class="card-h"><div><h2>${titulo}</h2><p>${sub}</p></div><div class="acts"><button type="button" class="btn s" data-act="nuevoSimple" data-op="${campo}" data-t="${titulo}">${ic('mas')}Agregar</button></div></div><div class="card-b"><div class="lista">${[...E.datos[tabla]].sort((a, b) => cmp(a.nombre, b.nombre)).map((c) => `<div><b>${esc(c.nombre)}</b><span class="acts"><button type="button" class="ibtn s" data-act="quitarSimple" data-op="${campo}Eliminar" data-id="${esc(c.id)}" data-n="${esc(c.nombre)}" aria-label="Eliminar ${esc(c.nombre)}">${ic('basura')}</button></span></div>`).join('') || '<div class="muted">Vacío</div>'}</div></div></section>` : '');
    return `<div class="grid2">${puede('productos') ? `<section class="card"><div class="card-h"><div><h2>Almacenes</h2><p>Dónde se guarda lo que nadie usa</p></div><div class="acts"><button type="button" class="btn s" data-act="almacen">${ic('mas')}Agregar</button></div></div><div class="card-b"><div class="lista">${almacenes().map((a) => `<div>${ic('mapa')}<span><b>${esc(a.nombre)}</b> <small class="muted">${esc(a.descripcion)}</small></span><span class="acts"><span class="pill gris">${suma(enLugar({ tipo: 'almacen', nombre: a.nombre }))}</span><button type="button" class="ibtn s" data-act="almacen" data-id="${esc(a.id)}" aria-label="Editar ${esc(a.nombre)}">${ic('lapiz')}</button>${admin() ? `<button type="button" class="ibtn s" data-act="quitarAlmacen" data-id="${esc(a.id)}" aria-label="Eliminar ${esc(a.nombre)}">${ic('basura')}</button>` : ''}</span></div>`).join('') || '<div class="muted">Todavía no hay almacenes</div>'}</div></div></section>` : ''}
      ${lista('categorias', 'categoria', 'Categorías', 'Para agrupar productos', 'productos')}${lista('cargos', 'cargo', 'Cargos', 'Del personal', 'personal')}
      <section class="card"><div class="card-h"><div><h2>Excel (CSV)</h2><p>Descargar todo o registrar muchos de una vez</p></div></div><div class="card-b"><button type="button" class="btn" data-act="exportar">${ic('bajar')}Descargar inventario</button>${puede('productos') ? `<button type="button" class="btn ghost" data-act="importar">${ic('subir')}Importar y revisar</button><input type="file" id="csv" accept=".csv,text/csv" hidden><p class="hint">Columnas: Producto; Categoría; Serie; Cantidad; Ubicación. Antes de guardar verá la lista.</p>` : ''}</div></section></div>`;
  }

  const PERMISOS = [['asignar', 'Entregar y devolver'], ['productos', 'Registrar productos'], ['deshabilitados', 'Dar de baja'], ['personal', 'Gestionar personal']];
  function vUsuarios() {
    if (!E.usuarios) return '<div class="sk"></div><div class="sk"></div>';
    const q = norm(E.q); const l = E.usuarios.filter((u) => !q || norm(`${u.nombre} ${u.username} ${u.rol}`).includes(q));
    return `<section class="card"><div class="card-h"><div><h2>Usuarios del sistema</h2><p>Quién entra y qué puede hacer</p></div><div class="acts"><button type="button" class="btn" data-act="usuario">${ic('mas')}Agregar usuario</button></div></div><div class="tw"><table class="g"><thead><tr><th>Usuario</th><th>Rol</th><th>Permisos</th><th></th></tr></thead><tbody>${l.map((u) => `<tr><td><div class="celda">${avatar(u.nombre)}<div><b>${esc(u.nombre)}</b><small class="mono">${esc(u.username)}</small></div></div></td><td>${esc((u.rol || '—').replace('_', ' '))}</td><td>${u.rol === 'ADMIN_PRINCIPAL' ? '<span class="pill">Todo</span>' : PERMISOS.filter(([k]) => u.permisos[k]).map(([, t]) => `<span class="pill gris">${t}</span>`).join(' ') || '<span class="muted">Solo lectura</span>'}</td><td class="fin"><button type="button" class="ibtn s" data-act="usuario" data-id="${esc(u.id)}" aria-label="Editar a ${esc(u.nombre)}">${ic('lapiz')}</button>${u.id === E.user.id ? '' : `<button type="button" class="ibtn s" data-act="quitarUsuario" data-id="${esc(u.id)}" aria-label="Eliminar a ${esc(u.nombre)}">${ic('basura')}</button>`}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  async function cargarUsuarios() {
    try {
      const r = await api('/api/usuarios');
      E.usuarios = r.records.map((x) => { let p = {}; try { p = JSON.parse(x.fields.permisos || '{}') || {}; } catch (e) { /* vacío */ } return { ...x.fields, id: x.id, permisos: p }; }).sort((a, b) => cmp(a.nombre, b.nombre));
    } catch (e) { toast(e.message, { mal: true }); E.usuarios = []; }
    if (E.vista === 'usuarios') pintarMain();
  }

  // ── barra de selección: un clic en el destino y listo ──────────────────
  function pintarDock() {
    const d = $('#dock'); if (!d) return;
    if (E.vista === 'asignar') { dockAsignar(d); return; }
    const sel = [...E.sel].map(([id, n]) => [E.datos.productos.find((p) => p.id === id), n]).filter(([p]) => p);
    document.body.classList.toggle('con-dock', sel.length > 0);
    if (!sel.length) { d.innerHTML = ''; return; }
    const uno = sel.length === 1 ? sel[0][0] : null; const nota = $('#dnota') ? $('#dnota').value : '';
    d.innerHTML = `<div class="dock" role="region" aria-label="Selección"><div class="dock-a"><b>${pl(sel.reduce((n, [, c]) => n + c, 0), 'unidad marcada', 'unidades marcadas')}</b><div class="acts">
      ${uno && puede('productos') ? (txt(uno.serie) ? `<button type="button" class="btn s ghost" data-act="serie" data-id="${esc(uno.id)}">Cambiar serie</button>` : `<button type="button" class="btn s ghost" data-act="ajustar" data-id="${esc(uno.id)}">Corregir conteo</button>${cant(uno) === 1 ? `<button type="button" class="btn s ghost" data-act="serie" data-id="${esc(uno.id)}">Poner serie</button>` : ''}`) : ''}
      ${puede('productos') ? '<button type="button" class="btn s ghost" data-act="reclasificar">Cambiar de producto</button>' : ''}${puede('deshabilitados') ? '<button type="button" class="btn s danger" data-act="baja">Dar de baja</button>' : ''}<button type="button" class="ibtn s" data-act="nada" aria-label="Quitar selección" title="Quitar selección (Esc)">${ic('x')}</button></div></div>
      <div class="sels">${sel.map(([p, n]) => pildora(p, n, 'sel')).join('')}</div>
      ${puede('asignar') ? `<div class="dests"><span>Enviar a</span>${destinos('enviar')}<input class="inp nota" id="dnota" placeholder="Nota (opcional)" aria-label="Nota" maxlength="300" value="${esc(nota)}"></div>` : '<p class="hint">No tiene permiso para entregar o devolver.</p>'}</div>`;
  }

  // ── pintar ─────────────────────────────────────────────────────────────
  function pintarMain(entra) {
    const m = $('#main'); if (!m) return;
    const y = m.scrollTop;
    $('#nav').innerHTML = menu(); $('#titulo').textContent = VISTAS[E.vista][0];
    m.innerHTML = { inventario: vInventario, asignar: vAsignar, ubicaciones: vUbicaciones, personal: vPersonal, historial: vHistorial, bajas: vBajas, usuarios: vUsuarios, ajustes: vAjustes }[E.vista]();
    m.classList.toggle('enter', !!entra); m.scrollTop = entra ? 0 : y;
    pintarDock();
  }
  function pintar() {
    document.body.classList.remove('con-dock');
    if (!E.user || !E.datos) { $('#raiz').innerHTML = login(); const u = $('#u'); if (u) u.focus(); return; }
    $('#raiz').innerHTML = armazon(); pintarMain(true);
  }
  function login() {
    const punto = (icono, t, d) => `<li><span>${ic(icono)}</span><div><b>${t}</b><small>${d}</small></div></li>`;
    return `<div class="login"><div class="login-a"><div class="lmarca"><div class="logo">${ic('caja')}</div><div><b>SICI</b><small>Inventario de oficina</small></div></div>
        <div><h1>Cada equipo, en su sitio.</h1><ul>${punto('mapa', 'Almacenes', 'Qué hay y dónde está guardado')}${punto('mano', 'Asignaciones', 'Quién tiene cada equipo')}${punto('reloj', 'Historial', 'Quién lo movió y cuándo')}</ul></div><small class="lpie">Cordero y Asociados</small></div>
      <div class="login-b"><form id="flogin"><div class="lmarca chica"><div class="logo">${ic('caja')}</div><div><b>SICI</b><small>Inventario de oficina</small></div></div>
        <div><h2>Ingresar</h2><p class="muted">Use su usuario de la oficina</p></div>
        <div class="f"><label for="u">Usuario</label><input class="inp" id="u" name="u" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required></div>
        <div class="f"><label for="p">Contraseña</label><div class="cb"><input class="inp" id="p" name="p" type="password" autocomplete="current-password" maxlength="200" required><button type="button" class="ojo" data-act="verClave" aria-pressed="false" aria-controls="p">Ver</button></div><span class="hint" id="mayus" hidden>Bloq Mayús está activado</span></div>
        <div class="note bad" id="elogin" role="alert" hidden></div><button class="btn pri" type="submit">Ingresar</button>
        <p class="hint">¿No puede entrar? Pida al administrador que revise su usuario.</p></form></div></div>`;
  }
  function errorLogin(t) { const e = $('#elogin'); if (e) { e.textContent = t; e.hidden = !t; } }
  function toast(t, { mal = false, accion = null, texto = 'Deshacer' } = {}) {
    const d = document.createElement('div'); d.className = `toast ${mal ? 'bad' : ''}`; const s = document.createElement('span'); s.textContent = t; d.append(s);
    if (accion) { const b = document.createElement('button'); b.type = 'button'; b.textContent = texto; b.onclick = () => { d.remove(); accion(); }; d.append(b); }
    $('#toasts').append(d); while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
    setTimeout(() => d.remove(), accion ? 8000 : mal ? 6000 : 3200);
  }

  // ── diálogos ───────────────────────────────────────────────────────────
  let D = null; let volverA = null;
  function dialogo({ titulo, sub = '', cuerpo, pie = '', ok = 'Guardar', cls = '', peligro = false, enviar, alAbrir }) {
    volverA = volverA || document.activeElement; D = { enviar };
    $('#dialogo').innerHTML = `<div class="veil" data-act="velo"><div class="modal ${cls}" role="dialog" aria-modal="true" aria-labelledby="dt"><form id="fd" novalidate><div class="modal-h"><div><h2 id="dt">${titulo}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button type="button" class="ibtn" data-act="cerrar" aria-label="Cerrar">${ic('x')}</button></div><div class="modal-b">${cuerpo}</div><div class="modal-f"><span class="hint bad" id="de" role="alert"></span>${pie}<button type="button" class="btn ghost" data-act="cerrar">Cancelar</button><button type="submit" class="btn ${peligro ? 'danger' : 'pri'}" id="dok">${ok}</button></div></form></div></div>`;
    activarCombos(); if (alAbrir) alAbrir();
    const f = $('#fd .modal-b input:not([type=hidden]):not([type=checkbox]),#fd .modal-b textarea,#fd .modal-b select'); (f || $('#dok')).focus(); cerrarLista();
  }
  function cerrarDialogo() { cerrarLista(); cerrarLista = () => {}; $('#dialogo').innerHTML = ''; D = null; if (volverA && volverA.isConnected) volverA.focus(); volverA = null; }
  const errorDialogo = (t) => { const e = $('#de'); if (e) e.textContent = t; };
  async function enviarDialogo() {
    if (!D || D.ocupado) return; const yo = D; const b = $('#dok');
    try {
      errorDialogo(''); yo.ocupado = true; b.disabled = true;
      const datos = Object.fromEntries(new FormData($('#fd')));
      const cerrar = await yo.enviar(datos);
      if (D === yo && cerrar !== false) cerrarDialogo();
      if (E.datos) pintarMain();
    } catch (e) { if (D === yo) errorDialogo(e.message); else toast(e.message, { mal: true }); }
    finally { yo.ocupado = false; if (b.isConnected) b.disabled = false; }
  }
  const campo = (n, l, v = '', extra = '', cls = '') => `<div class="f ${cls}"><label for="c_${n}">${l}</label><input class="inp" id="c_${n}" name="${n}" value="${esc(v)}" autocomplete="off" ${extra}></div>`;
  // Desplegable propio: al hacer clic muestra TODO; se puede escribir para filtrar o crear uno nuevo.
  const COMBO = {}; let cerrarLista = () => {};
  const combo = (n, l, opciones, { ph = 'Elija o escriba', max = 120, cls = '', nuevo = true } = {}) => {
    COMBO[n] = { opciones, nuevo };
    return `<div class="f ${cls}" id="b_${n}"><label for="c_${n}">${l}</label><div class="cb"><input class="inp" id="c_${n}" name="${n}" data-combo="${n}" role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" maxlength="${max}" placeholder="${ph}"><button type="button" class="cbb" data-abre="${n}" tabindex="-1" aria-label="Ver opciones de ${l}"></button></div>`;
  };
  function activarCombos() {
    $$('#fd [data-combo]').forEach((inp) => {
      let pos = -1; let lista = null; const { opciones, nuevo } = COMBO[inp.dataset.combo];
      const cierra = () => { if (lista) lista.remove(); lista = null; pos = -1; inp.setAttribute('aria-expanded', 'false'); };
      const elige = (v) => { inp.value = v; cierra(); inp.dispatchEvent(new Event('input')); inp.focus(); cierra(); };
      const abre = (filtra) => {
        if (inp.disabled) return;
        cerrarLista(); cerrarLista = cierra;
        const q = filtra ? norm(inp.value) : ''; const l = opciones.filter((o) => !q || norm(`${o.v} ${o.d || ''}`).includes(q));
        lista = document.createElement('div'); lista.className = 'cbl'; lista.setAttribute('role', 'listbox');
        lista.innerHTML = l.map((o, i) => `<div role="option" id="o${i}" class="${norm(o.v) === norm(inp.value) ? 'on' : ''}" data-v="${esc(o.v)}"><b>${esc(o.v)}</b>${o.d ? `<small>${esc(o.d)}</small>` : ''}</div>`).join('') + (q && nuevo && !l.some((o) => norm(o.v) === q) ? `<p>Se creará «${esc(txt(inp.value))}»</p>` : !l.length ? '<p>Sin opciones</p>' : '');
        const r = inp.getBoundingClientRect(); const abajo = innerHeight - r.bottom - 12; const arriba = r.top - 12; const sube = abajo < 180 && arriba > abajo;
        Object.assign(lista.style, { left: `${r.left}px`, width: `${r.width}px`, maxHeight: `${Math.min(280, sube ? arriba : abajo)}px` });
        if (sube) lista.style.bottom = `${innerHeight - r.top + 4}px`; else lista.style.top = `${r.bottom + 4}px`;
        lista.onmousedown = (e) => { e.preventDefault(); const o = e.target.closest('[data-v]'); if (o) elige(o.dataset.v); };
        $('#dialogo').append(lista); inp.setAttribute('aria-expanded', 'true'); pos = -1;
      };
      const mueve = (d) => { const o = $$('[data-v]', lista); if (!o.length) return; pos = (pos + d + o.length) % o.length; o.forEach((x, i) => x.classList.toggle('foco', i === pos)); o[pos].scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', o[pos].id); };
      inp.addEventListener('focus', () => { if (!lista) abre(false); });
      inp.addEventListener('click', () => { if (!lista) abre(false); });
      inp.addEventListener('input', (e) => { if (e.isTrusted) abre(true); });
      inp.addEventListener('blur', cierra);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!lista) abre(false); mueve(e.key === 'ArrowDown' ? 1 : -1); }
        else if (e.key === 'Enter' && lista && pos >= 0) { e.preventDefault(); elige($$('[data-v]', lista)[pos].dataset.v); }
        else if (e.key === 'Escape' && lista) { e.stopPropagation(); cierra(); }
      });
      $(`[data-abre="${inp.dataset.combo}"]`).onmousedown = (e) => { e.preventDefault(); if (lista) cierra(); else { inp.focus(); if (!lista) abre(false); } };
      $('#fd .modal-b').addEventListener('scroll', cierra, { passive: true });
    });
  }
  const opProductos = () => porProducto(E.datos.productos).map((g) => ({ v: g.producto, d: `${g.categoria} · hay ${suma(g.filas.filter(activo))}` }));
  const opCategorias = () => [...new Set([...E.datos.categorias.map((x) => x.nombre), ...E.datos.productos.map((p) => p.categoria)].filter(Boolean))].sort(cmp).map((v) => ({ v }));

  const confirmar = (titulo, cuerpo, ok, fn) => dialogo({ titulo, cuerpo: `<p>${cuerpo}</p>`, ok, cls: 'xs', peligro: true, enviar: fn });

  // Destino elegido en un diálogo (grupo de botones).
  let destinoD = '';
  const leerDestino = () => { if (!destinoD) throw new Error('Elija la ubicación.'); const i = destinoD.indexOf('|'); return { tipo: destinoD.slice(0, i), nombre: destinoD.slice(i + 1) }; };
  const grupoDestinos = (o = {}) => `<div class="f ${o.cls === undefined ? 'w2' : o.cls}"><span class="lab" id="ld">${o.t || 'Ubicación'}</span><div class="dests" id="gd" role="radiogroup" aria-labelledby="ld" style="flex-wrap:wrap">${destinos('marcarDestino', { ...o, marcado: destinoD })}</div></div>`;

  // Registrar: con serie (muchas de una vez) o por cantidad.
  function abrirAlta({ almacen = '' } = {}) {
    let modo = 'serie';
    const existentes = porProducto(E.datos.productos);
    const primero = almacen || (almacenes()[0] || {}).nombre; destinoD = primero ? `almacen|${primero}` : '';
    const series = () => ($('#c_series') ? $('#c_series').value.split(/[\n,;\t]+/).map((s) => s.trim().toUpperCase()).filter(Boolean) : []);
    const revisar = () => {
      const g = existentes.find((x) => norm(x.producto) === norm($('#c_producto').value));
      const ca = $('#c_categoria'); if (g) { ca.value = g.categoria; ca.disabled = true; } else if (ca.disabled) { ca.disabled = false; ca.value = ''; } $('#hprod').textContent = g ? `Ya existe: se suma a ${g.sku}` : '';
      const ya = g ? g.filas.filter((p) => txt(p.serie)).sort((a, b) => cmp(a.serie, b.serie)) : [];
      $('#yahay').hidden = !ya.length; $('#yahay').innerHTML = `<span class="hint">Ya registradas (${ya.length}):</span> ${ya.map((p) => `<span class="pill gris mono" title="${esc(activo(p) ? lugarDe(p).nombre : 'De baja')}">${esc(p.serie)}</span>`).join(' ')}`;
      $('#hcan').textContent = g ? `Ahora hay ${suma(g.filas.filter(activo))}` : '';
      if (modo !== 'serie') return true;
      const s = series(); const usadas = new Set(E.datos.productos.map((p) => txt(p.serie).toUpperCase()).filter(Boolean)); const vistas = new Set(); const mal = [];
      s.forEach((x) => { if (usadas.has(x) || vistas.has(x)) mal.push(x); vistas.add(x); });
      const h = $('#hser'); h.className = `hint ${mal.length ? 'bad' : s.length ? 'ok' : ''}`; h.textContent = mal.length ? `Repetidas: ${[...new Set(mal)].join(', ')}` : s.length ? pl(s.length, 'equipo listo', 'equipos listos') : 'Puede pegar varias de golpe.';
      return !mal.length;
    };
    const pone = (m) => { modo = m; $$('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modo === m)); $('#bser').hidden = m !== 'serie'; $('#bcan').hidden = m === 'serie'; revisar(); };
    dialogo({
      titulo: 'Registrar en almacén', sub: 'Ingresa productos. Para dárselos a alguien use «Asignar productos».', cls: 'w', ok: 'Registrar',
      cuerpo: `<div class="seg" role="group" aria-label="Cómo se controla"><button type="button" data-modo="serie" aria-pressed="true">Con serie · uno por uno</button><button type="button" data-modo="cant" aria-pressed="false">Por cantidad · sin serie</button></div>
        <div class="fields">${combo('producto', 'Producto', opProductos())}<span class="hint ok" id="hprod"></span></div>
        ${combo('categoria', 'Categoría', opCategorias(), { ph: 'Elija o escriba una nueva', max: 60 })}</div>
        ${grupoDestinos({ pers: false, nada: true, t: 'Entra a' })}
        <div class="f w2" id="bser"><label for="c_series">Series nuevas</label><div class="yahay" id="yahay" hidden></div><textarea class="inp" id="c_series" name="series" rows="2" placeholder="Una por línea"></textarea><span class="hint" id="hser"></span></div>
        <div class="f" id="bcan" hidden><label for="c_cantidad">Cantidad que entra</label><input class="inp mono" id="c_cantidad" name="cantidad" type="number" min="1" step="1" value="1"><span class="hint" id="hcan"></span></div>
        ${campo('nota', 'Observación (opcional)', '', 'maxlength="300"', 'w2')}</div>`,
      alAbrir() { $$('[data-modo]').forEach((b) => { b.onclick = () => pone(b.dataset.modo); }); $('#c_producto').addEventListener('input', revisar); $('#c_series').oninput = revisar; },
      async enviar(d) {
        if (!txt(d.producto)) throw new Error('Escriba el producto.');
        const s = modo === 'serie' ? series() : [];
        if (modo === 'serie' && !s.length) throw new Error('Escriba al menos una serie, o elija «Por cantidad».');
        if (!revisar()) throw new Error('Corrija las series repetidas.');
        const nueva = !existentes.some((x) => norm(x.producto) === norm(d.producto));
        if (nueva && !txt(d.categoria)) throw new Error('Elija la categoría.');
        const destino = leerDestino();
        if (nueva && !E.datos.categorias.some((c) => norm(c.nombre) === norm(d.categoria))) await operar({ op: 'categoria', nombre: d.categoria });
        const cat = (E.datos.categorias.find((x) => norm(x.nombre) === norm(d.categoria)) || {}).nombre;
        await operar({ op: 'alta', items: [{ producto: d.producto, categoria: cat, series: s, cantidad: modo === 'serie' ? undefined : d.cantidad, nota: d.nota, destino }] });
        toast(`Registrado en ${destino.nombre}.`);
      },
    });
  }

  // Mover: se ve al instante y se confirma con el servidor detrás.
  let tmp = 0;
  function mover(items, destino, nota = '') {
    const origen = items.map((i) => { const p = E.datos.productos.find((x) => x.id === i.id); return { p: { ...p }, n: i.cantidad, l: lugarDe(p) }; }).filter((o) => !(o.l.tipo === destino.tipo && norm(o.l.nombre) === norm(destino.nombre)));
    if (!origen.length) { toast(`Ya está en ${destino.nombre}.`); E.sel.clear(); pintarMain(); return; }
    const sitio = destino.tipo === 'nada' ? { personal_asignado: '', almacen: '' } : destino.tipo === 'persona' ? { personal_asignado: destino.nombre, almacen: '' } : { personal_asignado: '', almacen: destino.nombre };
    origen.forEach(({ p, n }) => {
      const fila = E.datos.productos.find((x) => x.id === p.id);
      if (n >= cant(fila)) Object.assign(fila, sitio);
      else { fila.cantidad = cant(fila) - n; E.datos.productos.push({ ...fila, ...sitio, cantidad: n, id: `tmp${++tmp}`, _tmp: true }); }
    });
    E.sel.clear(); pintarMain();
    const total = origen.reduce((a, o) => a + o.n, 0);
    operar({ op: 'mover', items: origen.map((o) => ({ id: o.p.id, cantidad: o.n })), destino, nota }).then(() => {
      pintarMain();
      toast(`${pl(total, 'unidad enviada', 'unidades enviadas')} a ${destino.tipo === 'persona' ? corto(destino.nombre) : destino.nombre}.`, { accion: () => deshacer(origen, destino) });
    }).catch(async (e) => { toast(e.message, { mal: true }); await recargar(); });
  }
  async function deshacer(origen, destino) {
    try {
      const grupos = new Map();
      origen.forEach((o) => { const k = `${o.l.tipo}|${o.l.nombre}`; if (!grupos.has(k)) grupos.set(k, { l: o.l, os: [] }); grupos.get(k).os.push(o); });
      for (const { l, os } of grupos.values()) {
        const items = os.map((o) => {
          const f = enLugar(destino).find((x) => x.sku === o.p.sku && txt(x.serie).toUpperCase() === txt(o.p.serie).toUpperCase() && cant(x) >= o.n);
          if (!f) throw new Error('Ya no se puede deshacer: los productos cambiaron.');
          return { id: f.id, cantidad: o.n };
        });
        await operar({ op: 'mover', items, destino: l, nota: 'Deshacer' });
      }
      pintarMain(); toast('Deshecho.');
    } catch (e) { toast(e.message, { mal: true }); pintarMain(); }
  }
  async function recargar() { try { await cargar(); pintarMain(); } catch (e) { toast(e.message, { mal: true }); } }

  function abrirPersona(id) {
    const p = E.datos.personal.find((x) => x.id === id) || {};
    dialogo({
      titulo: id ? 'Editar trabajador' : 'Agregar trabajador',
      cuerpo: `<div class="fields">${campo('nombre', 'Nombre completo', p.nombre, 'maxlength="80"', 'w2')}<div class="f"><label for="c_cargo">Cargo</label><select class="inp" id="c_cargo" name="cargo"><option value="">Elija</option>${[...new Set([...E.datos.cargos.map((c) => c.nombre), p.cargo].filter(Boolean))].sort(cmp).map((c) => `<option ${p.cargo === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>${campo('area', 'Área (opcional)', p.area, 'maxlength="60"')}<div class="f"><label for="c_tipo">Tipo</label><select class="inp" id="c_tipo" name="tipo"><option value="">Sin indicar</option>${['Trabajador', 'Pasante'].map((t) => `<option ${norm(p.tipo) === norm(t) ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>`,
      async enviar(d) { await operar({ op: 'persona', id: id || undefined, ...d }); toast(id ? 'Cambios guardados.' : 'Trabajador agregado.'); },
    });
  }
  function abrirRetiro(id) {
    const l = personas().filter((p) => (id ? p.id === id : E.per.has(p.id))); if (!l.length) return; const n = l.reduce((a, p) => a + suma(enLugar({ tipo: 'persona', nombre: p.nombre })), 0);
    destinoD = almacenes()[0] ? `almacen|${almacenes()[0].nombre}` : '';
    dialogo({
      titulo: l.length === 1 ? `Dar de baja a ${esc(corto(l[0].nombre))}` : `Dar de baja a ${l.length} personas`, sub: 'Su historial se conserva y lo puede volver a activar cuando quiera.', ok: 'Dar de baja', peligro: true,
      cuerpo: `<div class="lista">${l.map((p) => `<div>${avatar(p.nombre, 's')}<b>${esc(p.nombre)}</b><span class="acts"><span class="pill gris">${pl(suma(enLugar({ tipo: 'persona', nombre: p.nombre })), 'unidad', 'unidades')}</span></span></div>`).join('')}</div>${n ? grupoDestinos({ pers: false, t: `Sus ${pl(n, 'unidad vuelve', 'unidades vuelven')} a` }) : '<div class="note info">No tiene nada asignado.</div>'}${campo('nota', 'Motivo (opcional)', '', 'maxlength="300"')}`,
      async enviar(d) { await operar({ op: 'retirar', items: l.map((p) => ({ id: p.id })), destino: n ? leerDestino() : undefined, nota: d.nota }); l.forEach((p) => { E.per.delete(p.id); if (E.asig.per === p.id) E.asig.per = ''; }); toast(l.length === 1 ? `${corto(l[0].nombre)} quedó de baja.` : 'Quedaron de baja.'); },
    });
  }
  // Dar de baja productos desde su apartado: se eligen de todo lo activo, con cantidad si no llevan serie.
  const MOTIVOS = ['Malogrado', 'Perdido', 'Vendido', 'Obsoleto', 'Robado', 'Donado'];
  function bajaProductos() {
    const marca = new Map(); let q = '';
    const pinta = () => {
      const gs = porProducto(activos().filter((p) => !p._tmp && coincide(p, norm(q))));
      $('#lib').innerHTML = gs.map((g) => `<div class="prod" style="padding:12px 4px"><div class="prod-t"><div class="prod-i">${ic(iconoDe(g))}</div><div><h3>${esc(g.producto)}</h3><div class="sub">${pl(suma(g.filas), 'unidad', 'unidades')}</div></div></div><div class="unis">${g.filas.map((p) => {
        const on = marca.has(p.id); const serie = txt(p.serie); const l = lugarDe(p); const donde = l.tipo === 'persona' ? corto(l.nombre) : l.nombre;
        return `<button type="button" class="uni ${l.tipo === 'nada' ? 'nada' : ''}" data-libre="${esc(p.id)}" aria-pressed="${on}" aria-label="${esc(`${p.producto} ${serie || `${cant(p)} unidades`}, ${l.nombre}`)}">${on ? `<span class="ub">${ic('check')}</span>` : l.tipo === 'persona' ? avatar(l.nombre) : `<span class="ub">${ic('caja')}</span>`}<span class="tx"><b class="${serie ? 'mono' : ''}">${esc(serie || donde)}</b>${serie ? `<small>${esc(donde)}</small>` : ''}</span>${serie ? '' : `<span class="x">×${cant(p)}</span>`}</button>${on && !serie && cant(p) > 1 ? `<span class="step"><button type="button" data-paso="-1" data-id="${esc(p.id)}" aria-label="Menos" ${marca.get(p.id) <= 1 ? 'disabled' : ''}>−</button><input readonly value="${marca.get(p.id)}" aria-label="Cantidad"><button type="button" data-paso="1" data-id="${esc(p.id)}" aria-label="Más" ${marca.get(p.id) >= cant(p) ? 'disabled' : ''}>+</button><button type="button" class="todas" data-paso="${cant(p)}" data-id="${esc(p.id)}" aria-label="Todas">/${cant(p)}</button></span>` : ''}`;
      }).join('')}</div></div>`).join('') || vacio('', 'Nada coincide.', '', 's');
      const n = [...marca.values()].reduce((a, b) => a + b, 0); $('#dok').disabled = !n; $('#dok').textContent = n ? `Dar de baja ${n}` : 'Dar de baja';
    };
    dialogo({
      titulo: 'Dar de baja un producto', sub: 'Marque lo que sale del inventario. Después se puede reactivar.', cls: 'w', ok: 'Dar de baja', peligro: true,
      cuerpo: `<div class="buscar" style="max-width:none;margin:0">${ic('lupa')}<input id="ql" placeholder="Buscar producto, serie o persona" aria-label="Buscar producto" autocomplete="off"></div><div id="lib" style="max-height:44vh;overflow:auto"></div>${combo('nota', 'Motivo', MOTIVOS.map((v) => ({ v })), { ph: 'Elija o escriba el motivo', max: 300, nuevo: false })}</div>`,
      alAbrir() {
        pinta(); $('#ql').oninput = (e) => { q = e.target.value; pinta(); };
        $('#lib').onclick = (e) => {
          const b = e.target.closest('[data-libre]'); const k = e.target.closest('[data-paso]');
          if (b) { if (marca.has(b.dataset.libre)) marca.delete(b.dataset.libre); else marca.set(b.dataset.libre, 1); pinta(); }
          if (k) { const p = prod(k.dataset.id); marca.set(p.id, Math.min(cant(p), Math.max(1, marca.get(p.id) + Number(k.dataset.paso)))); pinta(); }
        };
      },
      async enviar(d) {
        const items = [...marca].map(([id, cantidad]) => ({ id, cantidad })); if (!items.length) throw new Error('Marque al menos un producto.');
        if (!txt(d.nota)) throw new Error('Elija o escriba el motivo.');
        await operar({ op: 'baja', items, nota: d.nota }); const n = items.reduce((a, x) => a + x.cantidad, 0); toast(pl(n, 'unidad dada de baja.', 'unidades dadas de baja.'));
      },
    });
  }
  function elegirBaja() {
    dialogo({
      titulo: '¿A quién da de baja?', cls: 'xs', ok: 'Continuar',
      cuerpo: `<div class="lista">${personas().map((p) => `<div><label class="celda" style="flex:1;cursor:pointer"><input type="checkbox" name="b_${esc(p.id)}" value="${esc(p.id)}">${avatar(p.nombre, 's')}<b>${esc(p.nombre)}</b></label></div>`).join('') || '<div class="muted">No hay trabajadores activos</div>'}</div>`,
      enviar(d) { const ids = Object.values(d); if (!ids.length) throw new Error('Marque al menos uno.'); E.per = new Set(ids); abrirRetiro(); return false; },
    });
  }
  function abrirUsuario(id) {
    const u = (E.usuarios || []).find((x) => x.id === id) || { permisos: { asignar: true } };
    const roles = [...new Set([...E.datos.roles.map((r) => r.nombre), u.rol, 'ADMIN_PRINCIPAL'].filter(Boolean))];
    dialogo({
      titulo: id ? 'Editar usuario' : 'Agregar usuario',
      cuerpo: `<div class="fields">${campo('nombre', 'Nombre', u.nombre, 'maxlength="80"')}${campo('username', 'Usuario', u.username, 'maxlength="60"')}${campo('password', id ? 'Nueva contraseña (vacío = no cambiar)' : 'Contraseña (mínimo 8)', '', 'type="password" autocomplete="new-password"')}<div class="f"><label for="c_rol">Rol</label><select class="inp" id="c_rol" name="rol">${roles.map((r) => `<option ${u.rol === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div></div><div class="permisos">${PERMISOS.map(([k, t]) => `<label><input type="checkbox" name="p_${k}" ${u.permisos[k] ? 'checked' : ''}>${t}</label>`).join('')}</div><p class="hint">ADMIN PRINCIPAL puede todo, sin importar estas casillas.</p>`,
      async enviar(d) {
        const fields = { nombre: d.nombre, username: d.username, rol: d.rol, permisos: Object.fromEntries(PERMISOS.map(([k]) => [k, !!d[`p_${k}`]])) };
        if (d.password) fields.password = d.password;
        espera(1); try { await api('/api/usuarios', { method: id ? 'PATCH' : 'POST', body: JSON.stringify({ id, fields }) }); } finally { espera(-1); }
        await cargarUsuarios(); toast('Usuario guardado.'); if (id === E.user.id) await recargar();
      },
    });
  }

  // ── CSV ────────────────────────────────────────────────────────────────
  function exportar() {
    const celda = (v) => { let s = String(v === undefined || v === null ? '' : v); if (/^[=+\-@\t]/.test(s)) s = `'${s}`; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const filas = [['SKU', 'Producto', 'Categoría', 'Serie', 'Cantidad', 'Ubicación', 'Estado']];
    [...E.datos.productos].sort((a, b) => cmp(a.sku, b.sku) || cmp(a.serie || '', b.serie || '')).forEach((p) => filas.push([p.sku, p.producto, p.categoria, p.serie, cant(p), activo(p) ? lugarDe(p).nombre : 'Baja', activo(p) ? 'ACTIVO' : 'BAJA']));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`﻿${filas.map((f) => f.map(celda).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
    const hoy = new Date(); a.download = `inventario_${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function leerCSV(t) {
    t = t.replace(/^﻿/, ''); const sep = (t.split(/\r?\n/)[0].match(/;/g) || []).length ? ';' : ','; const filas = []; let f = []; let c = ''; let en = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (en) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else en = false; } else c += ch; }
      else if (ch === '"') en = true; else if (ch === sep) { f.push(c); c = ''; } else if (ch === '\n') { f.push(c); filas.push(f); f = []; c = ''; } else if (ch !== '\r') c += ch;
    }
    f.push(c); filas.push(f); return filas.map((x) => x.map((y) => y.trim())).filter((x) => x.some(Boolean));
  }
  async function importar(archivo) {
    const filas = leerCSV(await archivo.text()); const cab = (filas.shift() || []).map(norm); const col = (n) => cab.findIndex((c) => n.includes(c));
    const ix = { producto: col(['producto', 'nombre']), categoria: col(['categoria']), serie: col(['serie', 'serie_clasificacion']), cantidad: col(['cantidad', 'cantidad_total_stock']), lugar: col(['ubicacion', 'almacen']) };
    if (ix.producto < 0 || ix.lugar < 0) { toast('El archivo necesita las columnas Producto y Ubicación.', { mal: true }); return; }
    const usadas = new Set(E.datos.productos.map((p) => txt(p.serie).toUpperCase()).filter(Boolean)); const nombres = new Set(porProducto(E.datos.productos).map((g) => norm(g.producto)));
    const vista = filas.map((f) => {
      const g = (k) => (ix[k] < 0 ? '' : f[ix[k]] || ''); const serie = g('serie').toUpperCase(); const n = serie ? 1 : Number(g('cantidad')); let error = '';
      const a = almacenes().find((x) => norm(x.nombre) === norm(g('lugar'))); const p = personas().find((x) => norm(x.nombre) === norm(g('lugar'))); const sin = !g('lugar') || norm(g('lugar')) === 'sin ubicacion';
      const cat = E.datos.categorias.find((c) => norm(c.nombre) === norm(g('categoria')));
      if (!g('producto')) error = 'Falta el producto'; else if (!a && !p && !sin) error = 'Ubicación no existe'; else if (serie && usadas.has(serie)) error = 'Serie ya registrada'; else if (!Number.isInteger(n) || n < 1) error = 'Cantidad inválida'; else if (!cat && !nombres.has(norm(g('producto')))) error = 'Categoría no existe';
      if (!error) { if (serie) usadas.add(serie); nombres.add(norm(g('producto'))); }
      return { error, producto: g('producto'), categoria: cat ? cat.nombre : g('categoria'), serie, n, lugar: g('lugar'), item: { producto: g('producto'), categoria: cat ? cat.nombre : '', series: serie ? [serie] : [], cantidad: n, destino: a ? { tipo: 'almacen', nombre: a.nombre } : p ? { tipo: 'persona', nombre: p.nombre } : sin ? { tipo: 'nada' } : null } };
    });
    const ok = vista.filter((v) => !v.error);
    dialogo({
      titulo: 'Revisar antes de guardar', sub: `${ok.length} se agregarán · ${vista.length - ok.length} se omiten`, cls: 'w', ok: `Agregar ${ok.length}`,
      cuerpo: `<div class="note info">Solo agrega: no cambia ni reemplaza lo que ya existe.</div><div class="tw"><table class="g"><thead><tr><th>Producto</th><th>Serie</th><th>Cant.</th><th>Ubicación</th><th></th></tr></thead><tbody>${vista.map((v) => `<tr><td>${esc(v.producto)}</td><td class="mono">${esc(v.serie || '—')}</td><td class="mono">${esc(v.n)}</td><td>${esc(v.lugar)}</td><td>${v.error ? `<span class="pill bad">${esc(v.error)}</span>` : '<span class="pill ok">Listo</span>'}</td></tr>`).join('')}</tbody></table></div>`,
      async enviar() { if (!ok.length) throw new Error('No hay filas válidas.'); await operar({ op: 'alta', items: ok.map((v) => v.item) }); toast(`${ok.length} registros agregados.`); },
    });
  }

  // ── acciones ───────────────────────────────────────────────────────────
  const ir = (v) => { E.vista = v; E.per.clear(); E.sel.clear(); if (v === 'usuarios') { E.usuarios = null; cargarUsuarios(); } $('#app').classList.remove('menu'); history.replaceState(null, '', `#${v}`); pintarMain(true); };
  function prod(id) { return E.datos.productos.find((p) => p.id === id); }
  const mapaDe = (b) => (b.dataset.de === 'asig' ? E.asig.marca : E.sel);
  const enfoca = (act, id) => { const n = $(`#main [data-act="${act}"][data-id="${CSS.escape(id)}"]`); if (n) n.focus({ preventScroll: true }); };
  const ACC = {
    ir: (b) => ir(b.dataset.v),
    verClave: (b) => { const p = $('#p'); const ver = p.type === 'password'; p.type = ver ? 'text' : 'password'; b.textContent = ver ? 'Ocultar' : 'Ver'; b.setAttribute('aria-pressed', ver); p.focus(); },
    menu: () => $('#app').classList.toggle('menu'),
    tema: () => { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; guardado.set('sici_tema', n); },
    recargar: async () => { await recargar(); toast('Actualizado.'); },
    salir: async () => { try { await api('/api/logout', { method: 'POST', body: '{}' }); } catch (e) { toast(e.message, { mal: true }); return; } E.user = null; E.datos = null; E.sel.clear(); E.asig.marca.clear(); E.asig.per = ''; pintar(); },
    lugar: (b) => { E.lugar = E.lugar === b.dataset.v ? 'todos' : b.dataset.v; pintarMain(); },
    limpiar: () => { E.lugar = 'todos'; E.cat = ''; E.tipo = ''; E.q = ''; $('#q').value = ''; pintarMain(); },
    sel: (b) => { const p = prod(b.dataset.id); if (!p || p._tmp) return; if (E.sel.has(p.id)) E.sel.delete(p.id); else E.sel.set(p.id, 1); const id = p.id; const enDock = b.closest('#dock'); pintarMain(); const n = !enDock && $(`#main [data-act="sel"][data-id="${CSS.escape(id)}"]`); if (n) n.focus({ preventScroll: true }); },
    nada: () => { E.sel.clear(); pintarMain(); },
    menos: (b) => { const m = mapaDe(b); const n = m.get(b.dataset.id); if (n > 1) m.set(b.dataset.id, n - 1); pintarDock(); },
    masUno: (b) => { const m = mapaDe(b); const n = m.get(b.dataset.id); if (n < cant(prod(b.dataset.id))) m.set(b.dataset.id, n + 1); pintarDock(); },
    todas: (b) => { mapaDe(b).set(b.dataset.id, cant(prod(b.dataset.id))); pintarDock(); },
    enviar: (b) => mover([...E.sel].map(([id, cantidad]) => ({ id, cantidad })), { tipo: b.dataset.tipo, nombre: b.dataset.nombre }, txt(($('#dnota') || {}).value)),
    marcarDestino: (b) => { destinoD = `${b.dataset.tipo}|${b.dataset.nombre}`; $$('#gd .dest').forEach((x) => x.setAttribute('aria-checked', x === b)); },
    alta: (b) => abrirAlta({ almacen: b.dataset.almacen }),
    entregar: (b) => { if (b.dataset.id) E.asig.per = b.dataset.id; E.q = ''; $('#q').value = ''; ir('asignar'); },
    quien: (b) => { E.asig.per = E.asig.per === b.dataset.id ? '' : b.dataset.id; pintarMain(); enfoca('quien', b.dataset.id); },
    marcarLibre: (b) => { const { id } = b.dataset; const enDock = b.closest('#dock'); if (E.asig.marca.has(id)) E.asig.marca.delete(id); else E.asig.marca.set(id, 1); pintarMain(); if (!enDock) enfoca('marcarLibre', id); },
    catAsig: (b) => { E.asig.cat = b.dataset.v; pintarMain(); },
    nadaAsig: () => { E.asig.marca.clear(); pintarMain(); },
    asignarYa: () => {
      const per = E.datos.personal.find((p) => p.id === E.asig.per); const items = [...E.asig.marca].map(([id, cantidad]) => ({ id, cantidad })); const nota = txt(($('#dnota') || {}).value);
      if (!per || !items.length) return;
      E.asig.marca.clear(); mover(items, { tipo: 'persona', nombre: per.nombre }, nota);
    },
    persona: (b) => abrirPersona(b.dataset.id),
    retirar: (b) => abrirRetiro(b.dataset.id),
    elegirBaja, bajaProductos,
    reingresar: (b) => hacer({ op: 'reingresar', id: b.dataset.id }, 'Volvió a estar activo.'),
    eliminarPersona: (b) => { const p = E.datos.personal.find((x) => x.id === b.dataset.id); confirmar('Eliminar persona', `Se borra a <b>${esc(p.nombre)}</b> de la lista. No se puede deshacer.`, 'Eliminar', async () => { await operar({ op: 'eliminarPersona', id: p.id }); toast('Eliminada.'); }); },
    serie: (b) => { const p = prod(b.dataset.id); dialogo({ titulo: 'Serie del equipo', sub: esc(p.producto), cls: 'xs', cuerpo: `${campo('serie', 'Serie', p.serie, 'maxlength="60"')}<p class="hint">Vacía = pasa a controlarse por cantidad.</p>`, async enviar(d) { await operar({ op: 'serie', id: p.id, serie: d.serie }); E.sel.clear(); toast('Serie guardada.'); } }); },
    ajustar: (b) => { const p = prod(b.dataset.id); dialogo({ titulo: 'Corregir conteo', sub: `${esc(p.producto)} · ${esc(lugarDe(p).nombre)}`, cls: 'xs', cuerpo: `<div class="fields">${campo('cantidad', 'Unidades reales', cant(p), 'type="number" min="0" step="1"')}${campo('nota', 'Motivo (opcional)', '', 'maxlength="300"')}</div><p class="hint">Con 0 la fila desaparece.</p>`, async enviar(d) { await operar({ op: 'ajustar', id: p.id, cantidad: d.cantidad, nota: d.nota }); E.sel.clear(); toast('Conteo corregido.'); } }); },
    editarProducto: (b) => { const g = porProducto(E.datos.productos).find((x) => x.sku === b.dataset.sku); dialogo({ titulo: 'Editar producto', sub: esc(g.sku), cls: 'xs', cuerpo: `${campo('producto', 'Nombre', g.producto, 'maxlength="120"')}<div class="f"><label for="c_categoria">Categoría</label><select class="inp" id="c_categoria" name="categoria">${[...new Set([...E.datos.categorias.map((c) => c.nombre), g.categoria].filter(Boolean))].sort(cmp).map((c) => `<option ${c === g.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>`, async enviar(d) { await operar({ op: 'producto', sku: g.sku, ...d }); toast('Producto actualizado.'); } }); },
    reclasificar: () => {
      const s = [...E.sel].map(([id, n]) => [prod(id), n]); const gs = porProducto(E.datos.productos);
      dialogo({
        titulo: 'Cambiar de producto', sub: 'Conserva su serie y quién lo tiene.', cls: 'xs', ok: 'Cambiar',
        cuerpo: `<div class="lista">${s.map(([p, n]) => `<div><b>${esc(p.producto)}</b><span class="acts mono">${esc(p.serie || `×${n}`)}</span></div>`).join('')}</div>
          ${combo('producto', 'Ahora es', opProductos(), { ph: 'Elija o escriba uno nuevo' })}</div>
          ${combo('categoria', 'Categoría', opCategorias(), { max: 60 })}<span class="hint">Si el producto ya existe, se usa su categoría.</span></div>`,
        alAbrir() { $('#c_categoria').value = s[0][0].categoria || ''; },
        async enviar(d) { if (!txt(d.producto)) throw new Error('Escriba el producto.'); if (!gs.some((g) => norm(g.producto) === norm(d.producto)) && txt(d.categoria) && !E.datos.categorias.some((x) => norm(x.nombre) === norm(d.categoria))) await operar({ op: 'categoria', nombre: d.categoria }); await operar({ op: 'reclasificar', items: s.map(([p, n]) => ({ id: p.id, cantidad: n })), producto: d.producto, categoria: d.categoria }); E.sel.clear(); toast('Producto cambiado.'); },
      });
    },
    baja: () => { const s = [...E.sel].map(([id, n]) => [prod(id), n]); dialogo({ titulo: 'Dar de baja', sub: 'Sale del inventario; se puede reactivar después.', cls: 'xs', ok: 'Dar de baja', peligro: true, cuerpo: `<div class="lista">${s.map(([p, n]) => `<div><b>${esc(p.producto)}</b><span class="acts mono">${esc(p.serie || `×${n}`)}</span></div>`).join('')}</div>${combo('nota', 'Motivo', MOTIVOS.map((v) => ({ v })), { ph: 'Elija o escriba el motivo', max: 300, nuevo: false })}</div>`, async enviar(d) { await operar({ op: 'baja', items: s.map(([p, n]) => ({ id: p.id, cantidad: n })), nota: d.nota }); E.sel.clear(); toast('Dado de baja.'); } }); },
    reactivar: (b) => { const p = prod(b.dataset.id); destinoD = almacenes()[0] ? `almacen|${almacenes()[0].nombre}` : ''; dialogo({ titulo: 'Reactivar', sub: `${esc(p.producto)} ${esc(p.serie || '')}`, cls: 'xs', ok: 'Reactivar', cuerpo: grupoDestinos({ pers: false, t: 'Vuelve a' }), async enviar() { await operar({ op: 'reactivar', items: [{ id: p.id }], destino: leerDestino() }); toast('Reactivado.'); } }); },
    eliminar: (b) => { const p = prod(b.dataset.id); confirmar('Eliminar para siempre', `Se borra <b>${esc(p.producto)} ${esc(p.serie || '')}</b>. No se puede deshacer.`, 'Eliminar', async () => { await operar({ op: 'eliminar', items: [{ id: p.id }] }); toast('Eliminado.'); }); },
    almacen: (b) => { const a = E.datos.almacenes.find((x) => x.id === b.dataset.id) || {}; dialogo({ titulo: a.id ? 'Editar almacén' : 'Nuevo almacén', cls: 'xs', cuerpo: `${campo('nombre', 'Nombre', a.nombre, 'maxlength="60"')}${campo('descripcion', 'Descripción (opcional)', a.descripcion, 'maxlength="200"')}`, async enviar(d) { await operar({ op: 'almacen', id: a.id, ...d }); toast('Almacén guardado.'); } }); },
    quitarAlmacen: (b) => { const a = E.datos.almacenes.find((x) => x.id === b.dataset.id); confirmar('Eliminar almacén', `Se elimina <b>${esc(a.nombre)}</b>. Solo se puede si está vacío.`, 'Eliminar', async () => { await operar({ op: 'eliminarAlmacen', id: a.id }); toast('Almacén eliminado.'); }); },
    nuevoSimple: (b) => dialogo({ titulo: `Agregar a ${esc(b.dataset.t)}`, cls: 'xs', cuerpo: campo('nombre', 'Nombre', '', 'maxlength="60"'), async enviar(d) { await operar({ op: b.dataset.op, nombre: d.nombre }); toast('Agregado.'); } }),
    quitarSimple: (b) => { const { op, id, n } = b.dataset; confirmar('Eliminar', `Se elimina <b>${esc(n)}</b>. Solo se puede si nadie lo usa.`, 'Eliminar', async () => { await operar({ op, id }); toast('Eliminado.'); }); },
    usuario: (b) => abrirUsuario(b.dataset.id),
    quitarUsuario: (b) => { const u = E.usuarios.find((x) => x.id === b.dataset.id); confirmar('Eliminar usuario', `<b>${esc(u.nombre)}</b> ya no podrá entrar.`, 'Eliminar', async () => { await api(`/api/usuarios?id=${encodeURIComponent(u.id)}`, { method: 'DELETE' }); await cargarUsuarios(); toast('Usuario eliminado.'); }); },
    exportar, importar: () => $('#csv').click(),
    cerrar: cerrarDialogo,
    velo: (b, e) => { if (e.target === b) cerrarDialogo(); },
  };
  async function hacer(body, ok) { try { await operar(body); toast(ok); } catch (e) { toast(e.message, { mal: true }); } pintarMain(); }

  document.addEventListener('click', (e) => {
    if (e.target.id === 'app' && e.target.classList.contains('menu')) { e.target.classList.remove('menu'); return; }
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    if (ACC[b.dataset.act]) Promise.resolve(ACC[b.dataset.act](b, e)).catch((x) => toast(x.message, { mal: true }));
  });
  document.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.id === 'fd') { enviarDialogo(); return; }
    if (e.target.id === 'flogin') {
      const b = $('[type=submit]', e.target); const f = new FormData(e.target); b.disabled = true; b.textContent = 'Ingresando…'; errorLogin('');
      try { await api('/api/login', { method: 'POST', body: JSON.stringify({ username: f.get('u'), password: f.get('p') }) }); await cargar(); pintar(); }
      catch (x) { errorLogin(x.message); if ($('#p')) $('#p').select(); if (b.isConnected) { b.disabled = false; b.textContent = 'Ingresar'; } }
    }
  });
  let reloj;
  document.addEventListener('input', (e) => { if (e.target.id === 'q') { clearTimeout(reloj); reloj = setTimeout(() => { E.q = e.target.value; pintarMain(); }, 90); } });
  document.addEventListener('change', (e) => {
    const c = e.target.dataset.cambio;
    if (c === 'cat' || c === 'tipo') { E[c] = e.target.value; pintarMain(); }
    if (c === 'per') { if (e.target.checked) E.per.add(e.target.dataset.id); else E.per.delete(e.target.dataset.id); pintarMain(); }
    if (c === 'cantSel') { const p = prod(e.target.dataset.id); const n = Math.trunc(Number(e.target.value)); mapaDe(e.target).set(p.id, Math.min(cant(p), Math.max(1, Number.isFinite(n) ? n : 1))); pintarDock(); }
    if (e.target.id === 'csv' && e.target.files[0]) { importar(e.target.files[0]).catch((x) => toast(x.message, { mal: true })); e.target.value = ''; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'p' && $('#mayus') && e.getModifierState) $('#mayus').hidden = !e.getModifierState('CapsLock');
    const escribe = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName);
    if (e.key === 'Escape') { if (D) cerrarDialogo(); else if (E.sel.size || E.asig.marca.size) { E.sel.clear(); E.asig.marca.clear(); pintarMain(); } return; }
    if (D) {
      if (e.key === 'Tab') { const f = $$('#dialogo button:not(:disabled),#dialogo input:not([type=hidden]),#dialogo select,#dialogo textarea').filter((x) => x.offsetParent); const a = f[0]; const z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
      return;
    }
    if (!escribe && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/' && $('#q')) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
  });
  // Arrastrar y soltar (atajo opcional; todo se puede hacer también con clics).
  let arr = null;
  document.addEventListener('dragstart', (e) => { const u = e.target.closest && e.target.closest('.uni[draggable]'); if (!u) return; arr = u.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arr); });
  document.addEventListener('dragend', () => { arr = null; $$('.sitio.drop').forEach((x) => x.classList.remove('drop')); });
  document.addEventListener('dragover', (e) => { const s = e.target.closest && e.target.closest('.sitio'); if (!arr || !s || s.dataset.soltar === 'nada') return; e.preventDefault(); $$('.sitio.drop').forEach((x) => x !== s && x.classList.remove('drop')); s.classList.add('drop'); });
  document.addEventListener('drop', (e) => {
    const s = e.target.closest && e.target.closest('.sitio'); if (!arr || !s || s.dataset.soltar === 'nada') return; e.preventDefault();
    const ids = E.sel.has(arr) ? [...E.sel] : [[arr, cant(prod(arr))]]; arr = null;
    mover(ids.map(([id, cantidad]) => ({ id, cantidad })), { tipo: s.dataset.soltar, nombre: s.dataset.nombre });
  });

  // ── inicio ─────────────────────────────────────────────────────────────
  document.documentElement.dataset.theme = guardado.get('sici_tema') || 'light';
  const h = location.hash.slice(1); if (VISTAS[h] && h !== 'usuarios') E.vista = h;
  $('#raiz').innerHTML = '<div class="main" style="max-width:1100px;margin:40px auto"><div class="sk"></div><div class="sk"></div><div class="sk"></div></div>';
  cargar().then(pintar).catch((e) => { pintar(); if (e.status !== 401) errorLogin(e.message); });
})();
