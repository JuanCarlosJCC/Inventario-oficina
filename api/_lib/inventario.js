'use strict';
// Reglas del inventario, sin red: reciben las filas actuales y arman el plan de cambios.
// Cada fila de "productos" está en UN solo sitio: una persona o un almacén.
//   · con serie    -> 1 fila por unidad, cantidad 1, serie única; al moverse conserva su fila.
//   · por cantidad -> 1 fila por (SKU, sitio) con sus unidades.

class Regla extends Error {
  constructor(mensaje, status = 400) { super(mensaje); this.status = status; }
}

const texto = (v, max = 120) => String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const serieLimpia = (v) => texto(v, 60).toUpperCase();
const clave = (v) => texto(v, 200).toLocaleLowerCase('es');
const estaActivo = (f) => f.activo === true || f.activo === 'true' || f.activo === 't';
const unidades = (f) => Number(f.cantidad) || 0;
const sitio = (f) => texto(f.personal_asignado) || texto(f.almacen) || 'Sin ubicación';
const mismoSitio = (f, d) => (d.tipo === 'persona'
  ? clave(f.personal_asignado) === clave(d.nombre)
  : !texto(f.personal_asignado) && clave(f.almacen) === clave(d.nombre));
const camposSitio = (d, ahora) => ({
  personal_asignado: d.tipo === 'persona' ? d.nombre : '',
  almacen: d.tipo === 'almacen' ? d.nombre : '',
  fecha_asignacion: ahora,
});

function entero(v, min, max, que) {
  const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new Regla(`${que}: escriba un número entero entre ${min} y ${max}.`);
  return n;
}

class Plan {
  constructor(registros, { usuario, ahora = new Date().toISOString() }) {
    this.filas = new Map(registros.map((r) => [r.id, { id: r.id, f: { ...r.fields } }]));
    this.usuario = usuario; this.ahora = ahora;
    this.nuevas = []; this.cambios = new Map(); this.borradas = new Set(); this.movs = [];
  }

  vivas() { return [...this.filas.values(), ...this.nuevas].filter((r) => !r.id || !this.borradas.has(r.id)); }

  fila(id) {
    const r = this.filas.get(id);
    if (!r || this.borradas.has(id)) throw new Regla('Ese registro ya cambió o no existe. Actualice la pantalla.', 409);
    return r;
  }

  poner(r, campos) {
    Object.assign(r.f, campos);
    if (r.id) this.cambios.set(r.id, { ...(this.cambios.get(r.id) || {}), ...campos });
  }

  borrar(r) { this.borradas.add(r.id); this.cambios.delete(r.id); }

  mov(tipo, f, cantidad, desde, hacia, nota) {
    this.movs.push({
      fecha: this.ahora, tipo, sku: f.sku || '', producto: f.producto || '', serie: f.serie || '',
      cantidad, desde: desde || '', hacia: hacia || '', usuario: this.usuario, nota: texto(nota, 300),
    });
  }

  // Otra fila activa, sin serie, del mismo producto y en el mismo sitio: las unidades se suman ahí.
  gemela(f, destino, menos) {
    return this.vivas().find((r) => r !== menos && r.f.sku === f.sku && !texto(r.f.serie) && estaActivo(r.f) && mismoSitio(r.f, destino));
  }

  mover(id, cantidad, destino, nota) {
    const r = this.fila(id);
    if (!estaActivo(r.f)) throw new Regla('Ese producto está dado de baja: reactívelo primero.');
    const total = unidades(r.f);
    const c = cantidad === undefined || cantidad === null ? total : entero(cantidad, 1, total, r.f.producto || 'Cantidad');
    if (mismoSitio(r.f, destino)) return;
    const desde = sitio(r.f);
    const teniaPersona = !!texto(r.f.personal_asignado);
    const tipo = destino.tipo === 'persona' ? (teniaPersona ? 'TRASPASO' : 'ENTREGA') : (teniaPersona ? 'DEVOLUCIÓN' : 'TRASLADO');
    const pos = camposSitio(destino, this.ahora);

    if (texto(r.f.serie)) {
      if (c !== total) throw new Regla('Una serie identifica una sola unidad.');
      this.poner(r, pos);
    } else {
      const g = this.gemela(r.f, destino, r);
      if (c === total) {
        if (g) { this.poner(g, { cantidad: unidades(g.f) + c, fecha_asignacion: this.ahora }); this.borrar(r); } else this.poner(r, pos);
      } else {
        this.poner(r, { cantidad: total - c });
        if (g) this.poner(g, { cantidad: unidades(g.f) + c, fecha_asignacion: this.ahora });
        else this.nuevas.push({ f: { ...r.f, cantidad: c, serie: '', ...pos } });
      }
    }
    this.mov(tipo, r.f, c, desde, destino.nombre || 'Sin ubicación', nota);
  }

  series() {
    const s = new Set();
    this.vivas().forEach((r) => { if (texto(r.f.serie)) s.add(serieLimpia(r.f.serie)); });
    return s;
  }

  siguienteSku() {
    let max = 0;
    this.vivas().forEach((r) => { const m = /^PROD-(\d+)$/.exec(r.f.sku || ''); if (m) max = Math.max(max, Number(m[1])); });
    return `PROD-${String(max + 1).padStart(3, '0')}`;
  }

  // item: { producto, categoria, sku?, series?: [], cantidad?, destino, nota? }
  alta(item) {
    const nombre = texto(item.producto);
    const pedido = texto(item.sku, 40).toUpperCase();
    const previo = this.vivas().find((r) => (pedido ? r.f.sku === pedido : clave(r.f.producto) === clave(nombre)));
    if (pedido && !previo) throw new Regla(`No existe el producto ${pedido}.`);
    if (!previo && !nombre) throw new Regla('Escriba el nombre del producto.');
    const categoria = previo ? previo.f.categoria : texto(item.categoria, 60);
    if (!categoria) throw new Regla('Elija la categoría.');
    const base = {
      sku: previo ? previo.f.sku : this.siguienteSku(),
      producto: previo ? previo.f.producto : nombre,
      categoria,
      observaciones: texto(item.nota, 300) || 'Ingreso manual',
      activo: true,
      ...camposSitio(item.destino, this.ahora),
    };
    const series = (Array.isArray(item.series) ? item.series : []).map(serieLimpia).filter(Boolean);
    if (series.length) {
      const usadas = this.series();
      series.forEach((s) => {
        if (usadas.has(s)) throw new Regla(`La serie ${s} ya está registrada o está repetida.`, 409);
        usadas.add(s);
        const f = { ...base, serie: s, cantidad: 1 };
        this.nuevas.push({ f });
        this.mov('INGRESO', f, 1, '', item.destino.nombre || 'Sin ubicación', item.nota);
      });
      return;
    }
    const c = entero(item.cantidad, 1, 100000, 'Cantidad');
    const g = this.gemela(base, item.destino);
    if (g) this.poner(g, { cantidad: unidades(g.f) + c });
    else this.nuevas.push({ f: { ...base, serie: '', cantidad: c } });
    this.mov('INGRESO', base, c, '', item.destino.nombre || 'Sin ubicación', item.nota);
  }

  // Conteo físico: corrige las unidades de una fila sin serie.
  ajustar(id, cantidad, nota) {
    const r = this.fila(id);
    if (texto(r.f.serie)) throw new Regla('Un equipo con serie siempre es 1 unidad.');
    const antes = unidades(r.f); const c = entero(cantidad, 0, 100000, 'Cantidad');
    if (c === antes) return;
    if (c === 0) this.borrar(r); else this.poner(r, { cantidad: c });
    this.mov('AJUSTE', r.f, Math.abs(c - antes), sitio(r.f), sitio(r.f), `De ${antes} a ${c}${texto(nota) ? `: ${texto(nota, 250)}` : ''}`);
  }

  // Cambia (o quita) la serie de una unidad.
  cambiarSerie(id, serie) {
    const r = this.fila(id);
    const nueva = serieLimpia(serie); const vieja = serieLimpia(r.f.serie);
    if (nueva === vieja) return;
    if (nueva && this.vivas().some((o) => o !== r && serieLimpia(o.f.serie) === nueva)) throw new Regla(`La serie ${nueva} ya está registrada.`, 409);
    if (nueva && unidades(r.f) !== 1) throw new Regla('Solo se puede poner serie a una fila de 1 unidad.');
    this.mov('EDICIÓN', r.f, unidades(r.f), sitio(r.f), sitio(r.f), `Serie: ${vieja || '(sin serie)'} → ${nueva || '(sin serie)'}`);
    if (!nueva && estaActivo(r.f)) {
      const persona = texto(r.f.personal_asignado);
      const destino = persona ? { tipo: 'persona', nombre: persona } : { tipo: 'almacen', nombre: texto(r.f.almacen) };
      const g = this.gemela(r.f, destino, r);
      if (g) { this.poner(g, { cantidad: unidades(g.f) + unidades(r.f) }); this.borrar(r); return; }
    }
    this.poner(r, { serie: nueva });
  }

  editarProducto(sku, { producto, categoria }) {
    const filas = this.vivas().filter((r) => sku && r.f.sku === sku);
    if (!filas.length) throw new Regla('Ese producto ya no existe.', 404);
    const nombre = texto(producto); const cat = texto(categoria, 60);
    if (!nombre) throw new Regla('Escriba el nombre del producto.');
    if (!cat) throw new Regla('Elija la categoría.');
    if (this.vivas().some((r) => r.f.sku !== sku && clave(r.f.producto) === clave(nombre))) throw new Regla('Ya hay otro producto con ese nombre.', 409);
    filas.forEach((r) => {
      const c = {};
      if (r.f.producto !== nombre) c.producto = nombre;
      if (r.f.categoria !== cat) c.categoria = cat;
      if (Object.keys(c).length) this.poner(r, c);
    });
  }

  // Pasa una unidad (o parte de una fila sin serie) a otro producto, nuevo o existente.
  reclasificar(id, cantidad, { producto, categoria }) {
    const r = this.fila(id);
    if (!estaActivo(r.f)) throw new Regla('Ese producto está dado de baja: reactívelo primero.');
    const nombre = texto(producto);
    if (!nombre) throw new Regla('Escriba el nombre del producto.');
    const previo = this.vivas().find((x) => clave(x.f.producto) === clave(nombre));
    if (previo && previo.f.sku === r.f.sku) return;
    const cat = previo ? previo.f.categoria : (texto(categoria, 60) || r.f.categoria);
    const nuevo = { sku: previo ? previo.f.sku : this.siguienteSku(), producto: previo ? previo.f.producto : nombre, categoria: cat };
    const total = unidades(r.f);
    const c = cantidad === undefined || cantidad === null ? total : entero(cantidad, 1, total, r.f.producto || 'Cantidad');
    this.mov('EDICIÓN', { ...r.f, ...nuevo }, c, sitio(r.f), sitio(r.f), `Producto: ${r.f.producto} → ${nuevo.producto}`);
    if (texto(r.f.serie)) { if (c !== total) throw new Regla('Una serie identifica una sola unidad.'); this.poner(r, nuevo); return; }
    const persona = texto(r.f.personal_asignado);
    const g = this.gemela({ ...r.f, ...nuevo }, persona ? { tipo: 'persona', nombre: persona } : { tipo: 'almacen', nombre: texto(r.f.almacen) }, r);
    if (c === total) {
      if (g) { this.poner(g, { cantidad: unidades(g.f) + c }); this.borrar(r); } else this.poner(r, nuevo);
    } else {
      this.poner(r, { cantidad: total - c });
      if (g) this.poner(g, { cantidad: unidades(g.f) + c });
      else this.nuevas.push({ f: { ...r.f, ...nuevo, cantidad: c } });
    }
  }

  baja(id, cantidad, nota) {
    const r = this.fila(id);
    if (!estaActivo(r.f)) return;
    const total = unidades(r.f);
    const c = cantidad === undefined || cantidad === null ? total : entero(cantidad, 1, total, r.f.producto || 'Cantidad');
    const desde = sitio(r.f);
    // Lo dado de baja deja de estar en manos de alguien: se conserva de dónde salió en el historial.
    const campos = { activo: false, observaciones: texto(nota, 300) || 'Dado de baja', personal_asignado: '', almacen: '', fecha_asignacion: this.ahora };
    if (c === total) this.poner(r, campos);
    else { this.poner(r, { cantidad: total - c }); this.nuevas.push({ f: { ...r.f, cantidad: c, ...campos } }); }
    this.mov('BAJA', r.f, c, desde, 'Baja', nota);
  }

  reactivar(id, destino) {
    const r = this.fila(id);
    if (estaActivo(r.f)) return;
    const g = texto(r.f.serie) ? null : this.gemela(r.f, destino, r);
    this.mov('REACTIVACIÓN', r.f, unidades(r.f), 'Baja', destino.nombre, '');
    if (g) { this.poner(g, { cantidad: unidades(g.f) + unidades(r.f) }); this.borrar(r); } else this.poner(r, { activo: true, ...camposSitio(destino, this.ahora) });
  }

  eliminar(id) {
    const r = this.fila(id);
    if (estaActivo(r.f)) throw new Regla('Primero dé de baja el producto; después se puede eliminar.');
    this.mov('ELIMINADO', r.f, unidades(r.f), sitio(r.f), '', '');
    this.borrar(r);
  }

  renombrarSitio(tipo, antes, despues) {
    const campo = tipo === 'persona' ? 'personal_asignado' : 'almacen';
    this.vivas().forEach((r) => { if (clave(r.f[campo]) === clave(antes)) this.poner(r, { [campo]: despues }); });
  }

  enSitio(destino) { return this.vivas().filter((r) => r.id && estaActivo(r.f) && mismoSitio(r.f, destino)); }
}

module.exports = { Plan, Regla, texto, clave, entero, estaActivo, sitio };
