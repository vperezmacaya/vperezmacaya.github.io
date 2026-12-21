// ─── static/js/DGC/finanzas.js ────────────────────────────────────────────────
// Sección "Estados financieros (CMF)" de la ficha de concesión (project-detail.js).
// Datos: static/data/dgc_cmf.js (window.DGC_CMF), que escribe scripts/etl/dgc_cmf.py desde
// los XBRL anuales que cada sociedad concesionaria presenta a la CMF. Se cruza por el RUT
// de la sociedad que trae contracts_data.js.

// Tooltip de los gráficos de la vista "Estados Financieros de las Concesionarias" (finanzas-vista.js)
const dgcFinTooltip = CatlecTooltip.create({ domId: 'dgc-fin-tooltip' });

// Tres grupos: montos del año (estado de resultados), saldos al cierre (balance) y
// totales del estado de flujos de efectivo (caja que entró (+) o salió (−) en el año).
// saldo: true → en UF se divide por la UF del 31-dic; el resto, por la UF promedio del año.
const DGC_FIN_FILAS = [
    { grupo: 'Estado de Resultados' },
    { key: 'ingresos', label: 'Ingresos ordinarios' },
    { key: 'resultado_operacional', label: 'Resultado operacional' },
    { key: 'utilidad', label: 'Utilidad (pérdida)' },
    { grupo: 'Balance al 31 de dic.' },
    { key: 'activos', label: 'Activos', saldo: true },
    { key: 'pasivos', label: 'Pasivos', saldo: true },
    { key: 'patrimonio', label: 'Patrimonio', saldo: true },
    { grupo: 'Flujos de efectivo' },
    { key: 'flujo_operacional', label: 'Operación' },
    { key: 'flujo_inversion', label: 'Inversión' },
    { key: 'flujo_financiamiento', label: 'Financiamiento' },
    { key: 'flujo_total', label: 'Flujo total', total: true },
];

// '78.159.936-0' → '78159936' (mismo criterio que rut_cuerpo de dgc_cmf.py)
function dgcFinRutCuerpo(rut) {
    const s = String(rut || '').trim();
    const m = s.match(/^([\d.\s]+)\s*-\s*[\dkK]$/) || s.match(/^(\d{7,8})$/);
    if (!m) return null;
    const cuerpo = m[1].replace(/\D/g, '');
    return cuerpo.length >= 6 && cuerpo.length <= 8 ? cuerpo : null;
}

function dgcFinFormat(v) {
    if (v == null || isNaN(v)) return '–';
    return Math.round(v).toLocaleString('es-CL');
}

// Unidad de la tabla de la ficha: 'clp' (millones de pesos nominales, como vienen de la CMF) o 'uf' (UF enteras).
// Se mantiene al pasar de una ficha a otra.
let dgcFinUnidad = 'clp';

// Valor de una fila y año en la unidad pedida. En UF: MM$ × 1.000.000 / UF = UF enteras; UF del SII (DGC_CMF.uf):
// promedio del año para resultados y flujos, valor al 31-dic para el balance (mismo criterio que dgcFvEnUF).
function dgcFinValor(soc, anio, fila, unidad) {
    const v = soc.anios[anio] ? soc.anios[anio][fila.key] : null;
    if (v == null || unidad !== 'uf') return v;
    const uf = window.DGC_CMF.uf && window.DGC_CMF.uf[anio];
    const valor = uf && (fila.saldo ? uf.cierre : uf.promedio);
    return valor ? v * 1e6 / valor : null;
}

// Solo se ofrece UF si la sociedad informa en pesos y hay UF para todos sus años
function dgcFinAdmiteUF(soc, anios) {
    const uf = window.DGC_CMF.uf || {};
    return (!soc.moneda || soc.moneda === 'CLP') && anios.every(a => uf[a] && uf[a].promedio && uf[a].cierre);
}

// thead + tbody de la tabla en la unidad pedida
function dgcFinTablaHTML(soc, anios, unidad) {
    // "MM CLP" (millones de pesos chilenos); "MM USD" si informa en otra moneda
    const moneda = soc.moneda && soc.moneda !== 'CLP' ? soc.moneda : 'CLP';
    const esquina = unidad === 'uf'
        ? '<abbr title="Unidades de Fomento">UF</abbr>'
        : `<abbr title="${moneda === 'CLP' ? 'Millones de pesos chilenos, nominales' : `Millones de ${moneda}, nominales`}">MM ${moneda}</abbr>`;
    const rows = DGC_FIN_FILAS.map(f => {
        if (f.grupo) {
            return `<tr class="dgc-fin-grupo"><th scope="rowgroup" colspan="${anios.length + 1}"><span>${f.grupo}</span></th></tr>`;
        }
        const cells = anios.map(a => {
            const v = dgcFinValor(soc, a, f, unidad);
            return `<td class="${v != null && v < 0 ? 'dgc-fin-neg' : ''}">${dgcFinFormat(v)}</td>`;
        }).join('');
        return `<tr${f.total ? ' class="dgc-fin-total"' : ''}><th scope="row">${f.label}</th>${cells}</tr>`;
    }).join('');
    return `<thead><tr><th scope="col">${esquina}</th>${anios.map(a => `<th>${a}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>`;
}

// Primera frase del pie según la unidad (la fuente de la UF va al final del pie)
function dgcFinNotaUnidad(unidad, moneda) {
    if (unidad === 'uf') {
        return 'UF: cifras de los estados financieros anuales presentados a la CMF divididas por el valor de la UF de cada año (promedio del año para resultados y flujos; 31 de diciembre para el balance).';
    }
    const enMoneda = moneda && moneda !== 'CLP' ? `Millones de ${moneda}` : 'Millones de pesos chilenos (MM CLP)';
    return `${enMoneda}, nominales: cifras de los estados financieros anuales presentados a la CMF.`;
}

function dgcFinNotice(icon, text) {
    return `
        <div class="dgc-detail-notice dgc-detail-notice--empty">
            <i data-lucide="${icon}"></i>
            <span>${text}</span>
        </div>`;
}

// Sociedad de DGC_CMF de un contrato, o null.
function dgcFinSociedad(item) {
    const data = window.DGC_CMF;
    const cuerpo = item && dgcFinRutCuerpo(item['Rut sociedad Concesionaria']);
    return (data && cuerpo && data.sociedades[cuerpo]) || null;
}

// Años a mostrar: del primero con datos al último año cerrado.
function dgcFinAnios(soc) {
    const data = window.DGC_CMF;
    const conDato = Object.keys(soc.anios).map(Number);
    if (!conDato.length) return [];
    const out = [];
    for (let a = Math.min(...conDato); a <= data.anio_fin; a++) out.push(a);
    return out;
}

// ' Años 2016–2018 y 2021: estados consolidados (...).' si algún año viene de estados consolidados
// (dgc_cmf.py usa los individuales y, si no hay, los consolidados); '' si todos son individuales.
function dgcFinNotaConsolidados(soc) {
    const anios = Object.keys(soc.anios).map(Number).filter(a => soc.anios[a].tipo === 'C').sort((a, b) => a - b);
    if (!anios.length) return '';
    const tramos = [];
    anios.forEach(a => {
        const t = tramos[tramos.length - 1];
        if (t && a === t[1] + 1) t[1] = a; else tramos.push([a, a]);
    });
    const textos = tramos.map(([i, f]) => (i === f ? `${i}` : `${i}–${f}`));
    const lista = textos.length > 1 ? `${textos.slice(0, -1).join(', ')} y ${textos[textos.length - 1]}` : textos[0];
    return ` ${anios.length > 1 ? 'Años' : 'Año'} ${lista}: estados consolidados (incluyen a las filiales de la sociedad).`;
}

// 'A', 'A y B', 'A, B y C'
function dgcFinLista(items) {
    return items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}` : (items[0] || '');
}

// Origen de las cifras: cada año sale de los estados de ese año (dgc_cmf.py). Excepciones: años sin
// XBRL propio (archivo = año + 1) y cifras que el XBRL del año no trae (de_siguiente), tomadas de la
// columna comparativa de los estados del año siguiente. Solo se nombran las cifras que muestra la tabla.
function dgcFinNotaOrigen(soc) {
    const etiquetas = {
        ingresos: 'los ingresos ordinarios', resultado_operacional: 'el resultado operacional', utilidad: 'la utilidad',
        activos: 'los activos', pasivos: 'los pasivos', patrimonio: 'el patrimonio',
        flujo_operacional: 'el flujo de operación', flujo_inversion: 'el flujo de inversión',
        flujo_financiamiento: 'el flujo de financiamiento', flujo_total: 'el flujo total',
    };   // solo las cifras de DGC_FIN_FILAS (la caja no está en la tabla)
    const partes = [];
    Object.keys(soc.anios).map(Number).sort((a, b) => a - b).forEach(a => {
        const d = soc.anios[a];
        if (d.archivo !== a) { partes.push(`${a}`); return; }
        const campos = (d.de_siguiente || []).filter(k => etiquetas[k]).map(k => etiquetas[k]);
        if (campos.length) partes.push(`${dgcFinLista(campos)} de ${a}`);
    });
    const base = ' Las cifras de cada año provienen de los estados financieros de ese año';
    if (!partes.length) return `${base}.`;
    return `${base}, salvo ${dgcFinLista(partes)}, que ${partes.length > 1 ? 'vienen' : 'viene'} de la columna comparativa de los estados del año siguiente.`;
}

function dgcFinanzasHTML(item, status) {
    const data = window.DGC_CMF;
    const title = `
        <h4 class="detail-title dgc-bidders-title">
            <span><i data-lucide="landmark" class="icon-14 icon-color-primary"></i>Estados financieros (CMF)</span>
        </h4>`;
    // dgc_cmf.js se carga aparte (dgcCargarDatos): si no llegó, se avisa en vez de dejar la pestaña vacía
    if (!data) {
        return `<div class="detail-section dgc-fin">${title}${dgcFinNotice('wifi-off', 'No se pudieron cargar los estados financieros. Vuelve a abrir la ficha o recarga la página para intentarlo de nuevo.')}</div>`;
    }

    const rut = item && item['Rut sociedad Concesionaria'];
    const cuerpo = dgcFinRutCuerpo(rut);
    const soc = dgcFinSociedad(item);
    const rango = `${data.anio_ini}–${data.anio_fin}`;
    let body;

    if (!cuerpo) {
        body = getStatusKey(status) === 'licitacion'
            ? dgcFinNotice('hourglass', 'Concesión en licitación: aún no hay sociedad concesionaria con estados financieros.')
            : dgcFinNotice('info', 'La base de datos no registra el RUT de la sociedad concesionaria de este contrato, así que no se pueden buscar sus estados financieros en la CMF.');
    } else if (!soc) {
        body = dgcFinNotice('info', `La sociedad concesionaria (RUT ${rut}) no figura en los registros de la CMF.`);
    } else if (!Object.keys(soc.anios).length) {
        body = dgcFinNotice('info', `La sociedad figura en la CMF (${soc.registro}${soc.vigente ? '' : ', inscripción cancelada'}), pero no tiene estados financieros anuales en formato XBRL entre ${rango}. <a href="${soc.url}" target="_blank" rel="noopener noreferrer">Ver en la CMF</a>.`);
    } else {
        const anios = dgcFinAnios(soc);
        const admiteUF = dgcFinAdmiteUF(soc, anios);
        const unidad = admiteUF ? dgcFinUnidad : 'clp';
        const boton = (u, texto) =>
            `<button type="button" class="dgc-seg-btn${u === unidad ? ' active' : ''}" data-fin-unidad="${u}" aria-pressed="${u === unidad}">${texto}</button>`;
        const selector = admiteUF ? `
            <div class="dgc-fin-unidad">
                <span class="dgc-fin-unidad-rotulo" aria-hidden="true">Moneda</span>
                <div class="dgc-seg" role="group" aria-label="Moneda de las cifras">
                    ${boton('clp', 'Millones de pesos nominales')}${boton('uf', 'UF')}
                </div>
            </div>` : '';
        body = `${selector}
            <div class="dgc-fin-table-wrap">
                <table class="dgc-fin-table">${dgcFinTablaHTML(soc, anios, unidad)}</table>
            </div>
            <p class="dgc-fin-meta">
                ${soc.nombre} · RUT ${soc.rut} · ${soc.registro}${soc.vigente ? '' : ' (inscripción cancelada)'}.
                <a href="${soc.url}" target="_blank" rel="noopener noreferrer">Ver en la CMF</a>
            </p>
            <p class="dgc-fin-note">
                <span class="dgc-fin-nota-unidad">${dgcFinNotaUnidad(unidad, soc.moneda)}</span>${dgcFinNotaOrigen(soc)}${dgcFinNotaConsolidados(soc)}${admiteUF ? ' Valores de la UF: Servicio de Impuestos Internos (SII).' : ''}
            </p>`;
    }
    return `<div class="detail-section dgc-fin">${title}${body}</div>`;
}

// Si los años no caben, la tabla parte mostrando los más recientes (se desliza hacia los anteriores).
function dgcFinScrollRecientes() {
    const wrap = document.querySelector('.dgc-fin-table-wrap');
    if (wrap) wrap.scrollLeft = wrap.scrollWidth;
}

// Al abrir la pestaña "Estados Financieros" de la ficha: con el panel oculto la tabla no tenía ancho
// para desplazarse a los años recientes.
function dgcFinanzasAlMostrar() {
    dgcFinScrollRecientes();
}

// Después de insertar el HTML de dgcFinanzasHTML en la ficha: desplaza a los años recientes y
// conecta el selector millones de pesos / UF (redibuja la tabla y la primera frase del pie).
function dgcFinanzasSetup(item) {
    dgcFinScrollRecientes();
    const sec = document.querySelector('#detail-view-body .dgc-fin');
    const soc = dgcFinSociedad(item);
    const selector = sec && sec.querySelector('.dgc-fin-unidad');
    if (!selector || !soc) return;
    selector.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-fin-unidad]');
        if (!btn || btn.dataset.finUnidad === dgcFinUnidad) return;
        dgcFinUnidad = btn.dataset.finUnidad;
        selector.querySelectorAll('[data-fin-unidad]').forEach(b => {
            const on = b.dataset.finUnidad === dgcFinUnidad;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on);
        });
        const wrap = sec.querySelector('.dgc-fin-table-wrap');
        const scroll = wrap.scrollLeft;
        sec.querySelector('.dgc-fin-table').innerHTML = dgcFinTablaHTML(soc, dgcFinAnios(soc), dgcFinUnidad);
        wrap.scrollLeft = scroll;
        sec.querySelector('.dgc-fin-nota-unidad').textContent = dgcFinNotaUnidad(dgcFinUnidad);
    });
}
