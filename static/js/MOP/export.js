// ─── static/js/MOP/export.js ─────────────────────────────────────────────────
// Botones "Exportar a: Excel / GeoJSON" del panel de filtros (vista "Tabla de
// proyectos"). Los dos exportan los proyectos que dejan los filtros
// (mopFilteredProjects, main.js), en el orden de la tabla:
// - Excel (SheetJS): hoja "Proyectos_MOP", un proyecto por código BIP, y hoja
//   "Notas" con la fuente, los filtros aplicados y qué es el costo de la etapa.
// - GeoJSON: las geometrías del mapa de esos proyectos (MOP_GEO_INDEX,
//   project-map.js), con los datos del proyecto en sus propiedades. Los
//   proyectos sin georreferenciación no tienen geometría y no salen.

// Datos de un proyecto para la planilla y para las propiedades del GeoJSON
function mopExportFila(p) {
    const geo = typeof mopProjectHasGeo === 'function' && mopProjectHasGeo(p.bip);
    const referencial = geo && typeof mopProjectGeoIsAerodromo === 'function' && mopProjectGeoIsAerodromo(p.bip);
    return {
        'Código BIP': p.bip || '',
        'Nombre del proyecto': p.nombre || '',
        'Servicio': p.servicio || '',
        'Etapa': p.etapa || '',
        'Región': p.region || '',
        'Ítem': p.item || '',
        'Costo etapa (M$ de 2026)': p.inversion != null ? p.inversion : '',
        'Georreferenciación': !geo ? 'Sin ubicación' : referencial ? 'Ubicación del aeródromo (referencial)' : 'Con ubicación'
    };
}

// Filtros activos en texto, para la hoja "Notas"
function mopExportFiltrosTexto() {
    const partes = [];
    const busqueda = (document.getElementById('mop-search-input') || {}).value || '';
    if (busqueda.trim()) partes.push(`Búsqueda: "${busqueda.trim()}"`);
    const grupo = (nombre, valores) => { if (valores && valores.length) partes.push(`${nombre}: ${valores.join(', ')}`); };
    grupo('Servicio', mopFilters.servicios);
    grupo('Región', mopFilters.regions);
    grupo('Etapa', mopFilters.etapas);
    grupo('Ítem', mopFilters.items);
    return partes.length ? partes.join(' · ') : 'Sin filtros (todos los proyectos)';
}

function exportMOPToExcel() {
    if (typeof XLSX === 'undefined') {
        alert('La librería SheetJS (XLSX) no se encuentra disponible.');
        return;
    }
    const proyectos = mopFilteredProjects || [];
    if (!proyectos.length) {
        alert('No hay proyectos para exportar con los filtros seleccionados.');
        return;
    }

    const filas = proyectos.map(mopExportFila);
    const ws = XLSX.utils.json_to_sheet(filas);
    const claves = Object.keys(filas[0]);
    ws['!cols'] = claves.map(k => {
        let largo = k.length;
        filas.slice(0, 80).forEach(f => { largo = Math.max(largo, String(f[k]).length); });
        return { wch: Math.min(Math.max(largo + 2, 12), 60) };
    });

    const fuente = (window.MOP_DATA && window.MOP_DATA.source) || {};
    const notas = XLSX.utils.aoa_to_sheet([
        ['Campo', 'Detalle'],
        ['Fuente', `Ministerio de Obras Públicas, "Iniciativas programadas y en ejecución" al cierre de ${fuente.label || ''} (planeamiento.mop.gob.cl). Se excluyen los contratos de Concesiones.`],
        ['Unidad', 'Un proyecto por código BIP (agrupa los contratos del Excel del MOP).'],
        ['Costo etapa', 'Costo de la etapa postulada según la ficha IDI del proyecto (BIP Consulta), en miles de pesos (M$) de 2026. En prefactibilidad, factibilidad o diseño es el costo del estudio, no el de la obra; con varias etapas, su suma.'],
        ['Georreferenciación', 'Si el proyecto tiene trazado o ubicación en el mapa del Observatorio. "Referencial": punto del aeródromo que nombra el proyecto.'],
        ['Filtros aplicados', mopExportFiltrosTexto()],
        ['Proyectos exportados', proyectos.length],
        ['Fecha de descarga', new Date().toISOString().slice(0, 10)],
        ['Elaborado por', 'Observatorio CATLEC, observatorioinfraestructuraylogistica.cl']
    ]);
    notas['!cols'] = [{ wch: 22 }, { wch: 110 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Proyectos_MOP');
    XLSX.utils.book_append_sheet(wb, notas, 'Notas');
    XLSX.writeFile(wb, `CATLEC_MOP_Proyectos_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function exportMOPToGeoJSON() {
    const proyectos = (mopFilteredProjects || []).filter(p => typeof mopProjectHasGeo === 'function' && mopProjectHasGeo(p.bip));
    if (!proyectos.length) {
        alert('Ninguno de los proyectos filtrados tiene georreferenciación para exportar.');
        return;
    }

    const features = [];
    proyectos.forEach(p => {
        const fila = mopExportFila(p);
        (MOP_GEO_INDEX[p.bip] || []).forEach(f => {
            features.push({
                type: 'Feature',
                geometry: f.geometry,
                properties: {
                    codigo_bip: fila['Código BIP'],
                    nombre: fila['Nombre del proyecto'],
                    servicio: fila['Servicio'],
                    etapa: fila['Etapa'],
                    region: fila['Región'],
                    item: fila['Ítem'],
                    costo_etapa_miles_pesos_2026: p.inversion != null ? p.inversion : null,
                    tipo: f.properties.kind === 'line' ? 'trazado' : 'ubicación',
                    ubicacion_referencial: f.properties.src === 'aerodromo'
                }
            });
        });
    });

    CatlecUtils.downloadGeoJSON({
        type: 'FeatureCollection',
        name: 'CATLEC_MOP_Proyectos',
        crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
        features
    }, 'CATLEC_MOP_Proyectos');
}

document.addEventListener('DOMContentLoaded', () => {
    const excel = document.getElementById('mop-btn-export-excel');
    const geojson = document.getElementById('mop-btn-export-geojson');
    if (excel) excel.addEventListener('click', exportMOPToExcel);
    if (geojson) geojson.addEventListener('click', exportMOPToGeoJSON);
});
