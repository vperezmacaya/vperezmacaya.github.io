// Sección "Tarifas de peaje" de la ficha de concesión (DGC.html).
// Datos: static/data/dgc_tarifas.js (window.DGC_TARIFAS), que escribe scripts/etl/dgc_tarifas.py
// desde la tabla revisada Bases de dato/DGC/Tarifas/<año>/tarifas_<año>.json. Cada contrato
// apunta a la tabla de su ruta (DGC_TARIFAS.contratos); los que no cobran peaje no tienen sección.

const DGC_TAR_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
    'septiembre', 'octubre', 'noviembre', 'diciembre'];

function dgcTarEsc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// "2026-03" -> "marzo de 2026"
function dgcTarMes(ym) {
    const m = /^(\d{4})-(\d{2})/.exec(ym || '');
    return m ? `${DGC_TAR_MESES[Number(m[2]) - 1]} de ${m[1]}` : '';
}

// Fecha del Excel ("2026-03-30 00:00:00") -> Date, o null
function dgcTarFecha(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function dgcTarFechaTxt(d) {
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

// Monto en pesos; con centavos si la tabla los trae (Ruta 78, autopistas urbanas)
function dgcTarMonto(v, decimales) {
    if (v == null) return '—';
    return v.toLocaleString('es-CL', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

function dgcTarTablaHTML(t) {
    const filas = t.filas.filter(f => f.valores);
    const decimales = filas.some(f => f.valores.some(v => v != null && !Number.isInteger(v))) ? 2 : 0;
    const nEt = t.etiquetas.length;
    const nCols = nEt + t.columnas.length;
    // Columnas que abren un grupo (ej. Normal de cada plaza): llevan una línea a la izquierda
    const inicio = new Set();
    if (t.grupos) {
        let i = 0;
        t.grupos.forEach(g => { if (i > 0) inicio.add(i); i += g.n; });
    }
    const cls = (i, extra = '') => {
        const c = [extra, inicio.has(i) ? 'dgc-tar-ini' : ''].filter(Boolean).join(' ');
        return c ? ` class="${c}"` : '';
    };

    let head = '';
    if (t.grupos && t.grupos.some(g => g.nombre)) {
        let i = 0;
        const grupos = t.grupos.map(g => {
            const th = `<th scope="colgroup" colspan="${g.n}"${cls(i, 'dgc-tar-grupo' + (g.nombre ? '' : ' dgc-tar-grupo--vacio'))}>${dgcTarEsc(g.nombre)}</th>`;
            i += g.n;
            return th;
        }).join('');
        head += `<tr><th colspan="${nEt}" class="dgc-tar-grupo dgc-tar-grupo--vacio"></th>${grupos}</tr>`;
    }
    head += '<tr>' + t.etiquetas.map(e => `<th scope="col" class="dgc-tar-et">${dgcTarEsc(e)}</th>`).join('')
        + t.columnas.map((c, i) => `<th scope="col"${cls(i)}>${dgcTarEsc(c)}</th>`).join('') + '</tr>';

    const cuerpo = t.filas.map(f => {
        if (f.seccion) {
            return `<tr class="dgc-tar-seccion"><th colspan="${nCols}" scope="rowgroup"><span>${dgcTarEsc(f.seccion)}</span></th></tr>`;
        }
        const et = f.etiqueta.map((e, i) => i === 0
            ? `<th scope="row" class="dgc-tar-et">${dgcTarEsc(e)}</th>`
            : `<td class="dgc-tar-et">${dgcTarEsc(e)}</td>`).join('');
        const vals = f.valores.map((v, i) => `<td${cls(i, v == null ? 'dgc-tar-nulo' : '')}>${dgcTarMonto(v, decimales)}</td>`).join('');
        return `<tr>${et}${vals}</tr>`;
    }).join('');

    return `
        ${t.titulo ? `<span class="dgc-section-caption">${dgcTarEsc(t.titulo)}</span>` : ''}
        <div class="dgc-tar-table-wrap">
            <table class="dgc-tar-table${nEt > 1 ? ' dgc-tar-table--varias' : ''}">
                <thead>${head}</thead>
                <tbody>${cuerpo}</tbody>
            </table>
        </div>
        ${t.nota ? `<p class="dgc-fin-note">${dgcTarEsc(t.nota)}</p>` : ''}`;
}

// Aviso si el contrato de la ficha terminó o empezó durante el año de la tabla
function dgcTarAvisoContrato(item, anio) {
    if (!item) return '';
    const ini = dgcTarFecha(item['Fecha inicio del contrato de concesión']);
    const fin = dgcTarFecha(item['Fecha término de la concesión']);
    const hoy = new Date();
    if (fin && fin.getFullYear() === anio && fin < hoy) {
        return `Este contrato terminó el ${dgcTarFechaTxt(fin)}: la tabla es la que la DGC publicó para esta ruta en ${anio} y rigió hasta esa fecha.`;
    }
    if (ini && ini.getFullYear() === anio && ini > new Date(anio, 0, 1)) {
        return `Este contrato comenzó el ${dgcTarFechaTxt(ini)}: la tabla es la que la DGC publicó para esta ruta en ${anio}.`;
    }
    return '';
}

function dgcTarifasHTML(code, item) {
    const data = window.DGC_TARIFAS;
    const clave = data && data.contratos && data.contratos[code];
    const c = clave && data.concesiones[clave];
    if (!c) return '';

    const aviso = dgcTarAvisoContrato(item, data.anio);
    const tablas = c.tablas.map(dgcTarTablaHTML).join('');
    const notas = (c.notas || []).map(n => `<p class="dgc-fin-note">${dgcTarEsc(n)}</p>`).join('');
    const publicado = dgcTarMes(c.publicado);

    return `
        <div class="detail-section dgc-tar">
            <h4 class="detail-title dgc-bidders-title">
                <span><i data-lucide="coins" class="icon-14 icon-color-primary"></i>Tarifas de peaje ${data.anio}</span>
            </h4>
            ${aviso ? `<div class="dgc-detail-notice dgc-detail-notice--empty"><i data-lucide="info"></i><span>${aviso}</span></div>` : ''}
            <p class="dgc-fin-meta">${dgcTarEsc(c.nombre)} · montos en pesos ($).</p>
            ${tablas}
            ${notas}
            <p class="dgc-fin-meta">
                Fuente: tabla "Peajes tarifas ${data.anio}" de la Dirección General de Concesiones${publicado ? `, publicada en ${publicado}` : ''}.
                <a href="${dgcTarEsc(c.pdf)}" target="_blank" rel="noopener noreferrer">Ver PDF</a>
            </p>
        </div>`;
}
