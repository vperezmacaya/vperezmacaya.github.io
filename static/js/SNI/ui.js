/**
 * static/js/SNI/ui.js
 * Coordinación de UI, Pestañas, KPIs y Exportación Excel para SNI
 */

document.addEventListener('DOMContentLoaded', () => {
    initSNIPlatform();
});

function initSNIPlatform() {
    if (!window.SNI_DATA) {
        console.error('SNI_DATA no encontrado. Verifica la carga de static/data/sni_data.js');
        return;
    }

    // 1. Inicializar Lucide Icons
    if (window.lucide) lucide.createIcons();

    // 2. Inicializar Tabs de Vistas
    setupViewTabs();

    // 3. Inicializar Filtros
    initSNIFilters();

    // 4. Inicializar Mapa Coroplético (D3.js)
    initSNIMap();

    // 5. Inicializar Gráficos Chart.js
    initSNICharts();

    // 6. Configurar Botón de Exportación Excel
    setupExportButton();

    // 7. Configurar Toggle de Tema (Claro/Oscuro)
    setupThemeListener();

    // 8. Primera sincronización de datos
    updateSNIDashboard();

    // 9. Tablet y celular (SNI/vista-movil.js), después de createIcons
    if (typeof sniSetupVistaMovil === 'function') sniSetupVistaMovil();
}

/**
 * Switcher de vistas (Mapa, Territorio, Ministerios, Evolución)
 */
function setupViewTabs() {
    const tabBtns = document.querySelectorAll('.view-tab-btn');
    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            const viewName = btn.dataset.view;
            sniState.currentView = viewName;
            switchViewContainer(viewName);
        });
    });

    // Soporte para links directos desde el submenú de SNI
    document.querySelectorAll('#nav-sni-submenu .nav-submenu-item').forEach(link => {
        link.addEventListener('click', (e) => {
            const href = link.getAttribute('href') || '';
            const hashIndex = href.indexOf('#');
            if (hashIndex !== -1) {
                const targetView = href.substring(hashIndex + 1) || 'map';
                const targetBtn = document.getElementById(`btn-view-${targetView}`);
                if (targetBtn) {
                    e.preventDefault();
                    targetBtn.click();
                    CatlecNav.close();
                }
            }
        });
    });

    // Soporte para cargar directamente por hash en URL (ej: SNI.html#territorial)
    const initialHash = (window.location.hash || '').replace('#', '');
    if (initialHash) {
        const targetBtn = document.getElementById(`btn-view-${initialHash}`);
        if (targetBtn) {
            targetBtn.click();
        }
    }

    window.addEventListener('hashchange', () => {
        const hash = (window.location.hash || '').replace('#', '');
        if (hash) {
            const targetBtn = document.getElementById(`btn-view-${hash}`);
            if (targetBtn && !targetBtn.classList.contains('active')) {
                targetBtn.click();
            }
        } else {
            const mapBtn = document.getElementById('btn-view-map');
            if (mapBtn && !mapBtn.classList.contains('active')) {
                mapBtn.click();
            }
        }
    });
}

function switchViewContainer(viewName) {
    document.querySelectorAll('.sni-view-container').forEach(c => {
        c.style.display = 'none';
    });

    const activeContainer = document.getElementById(`view-${viewName}`);
    if (activeContainer) {
        activeContainer.style.display = viewName === 'map' ? 'grid' : 'flex';
    }

    // Ocultar barra lateral en Análisis Territorial para que los gráficos ocupen toda la pantalla
    const layout = document.querySelector('.sni-layout');
    if (layout) {
        if (viewName === 'territorial') {
            layout.classList.add('no-sidebar');
        } else {
            layout.classList.remove('no-sidebar');
        }
    }

    if (viewName === 'map') {
        if (typeof drawOrResizeSNIMap === 'function') {
            setTimeout(() => {
                drawOrResizeSNIMap();
            }, 100);
        }
        if (typeof updateMapMetricRankingChart === 'function') {
            updateMapMetricRankingChart();
        }
    }

    // La vista abierta queda en el # de la URL, como en los demás módulos; el
    // mapa va sin # (#map también lo abre, por enlaces antiguos)
    const hash = viewName === 'map' ? '' : `#${viewName}`;
    if (window.location.hash !== hash) {
        history.replaceState(null, '', hash || window.location.pathname + window.location.search);
    }

    if (window.lucide) lucide.createIcons();

    // Redibujar gráficos para ajustar dimensiones al contenedor visible
    setTimeout(() => {
        updateSNICharts();
    }, 60);

    // Pantallas chicas: "Resumen" y pestaña de filtros según la vista (SNI/vista-movil.js)
    if (typeof sniActualizarMovil === 'function') sniActualizarMovil();
}

/**
 * Función Maestra: Se ejecuta cada vez que cambia un filtro
 */
function updateSNIDashboard() {
    // 1. Actualizar Tarjetas de KPIs
    updateSummaryKPIsUI();

    // 2. Actualizar Gráficos
    updateSNICharts();

    // 3. Actualizar Mapa
    updateSNIMapChoropleth();

    // 4. Pantallas chicas: barra de filtros y pestaña de tablet (SNI/vista-movil.js)
    if (typeof sniActualizarMovil === 'function') sniActualizarMovil();
}

/**
 * Actualiza los números del banner superior de KPIs
 */
function updateSummaryKPIsUI() {
    const kpis = getSummaryKPIs();

    const elTotal = document.getElementById('kpi-total-usd');
    const elAvg = document.getElementById('kpi-avg-year');
    const elMin = document.getElementById('kpi-top-min');
    const elReg = document.getElementById('kpi-top-reg');
    const elSub = document.getElementById('kpi-sub-split');
    const elMinSub = document.getElementById('kpi-top-min-sub');
    const elRegSub = document.getElementById('kpi-top-reg-sub');

    // La unidad va en la etiqueta ("Inversión Total (MM US$)"); el valor, solo la cifra.
    // El ministerio y la región líderes llevan su participación en el subtexto:
    // porcentaje de la inversión filtrada (la región, incluida la no regionalizada).
    const fmt1 = (v) => Number(v || 0).toLocaleString('es-CL', { maximumFractionDigits: 1 });
    const hayInversion = kpis.totalUsd > 0;
    if (elTotal) elTotal.innerText = fmt1(kpis.totalUsd);
    if (elAvg) elAvg.innerText = fmt1(kpis.avgYearUsd);
    if (elMin) elMin.innerText = kpis.topMinisterio;
    if (elMinSub) elMinSub.innerText = hayInversion ? `${fmt1(kpis.topMinisterioPct)}% del total` : '';
    if (elReg) elReg.innerText = kpis.topRegion.replace(/^\d+_/, '');
    if (elRegSub) elRegSub.innerText = hayInversion ? `${fmt1(kpis.topRegionPct)}% del total` : '';
    if (elSub) elSub.innerText = `${kpis.sub31Pct}% Proy | ${kpis.sub33Pct}% FNDR`;
}

/**
 * Configura el botón de Exportación a Excel en el sidebar
 */
function setupExportButton() {
    const btnExport = document.getElementById('btn-export-excel');
    if (btnExport) {
        btnExport.addEventListener('click', exportSNIToExcel);
    }
}

// Variable de caché para la base de datos completa de exportación
let cachedSniRawData = null;

/**
 * Exportar datos granulares completos (+47.000 registros) a Excel (.xlsx) con SheetJS
 * Carga bajo demanda (Lazy Export) sin penalizar el rendimiento de la aplicación
 */
async function exportSNIToExcel() {
    if (!window.XLSX) {
        alert('SheetJS no está disponible.');
        return;
    }

    const toast = document.getElementById('sni-export-toast');
    const toastText = document.getElementById('sni-export-toast-text');
    if (toast) {
        toast.style.display = 'flex';
        if (toastText) toastText.innerText = 'Cargando base de datos completa (+47.000 registros)...';
    }

    try {
        // Cargar archivo JSON granular solo cuando el usuario lo solicita
        if (!cachedSniRawData) {
            const resp = await fetch('static/data/sni_raw_data.json');
            if (!resp.ok) throw new Error('No se pudo cargar static/data/sni_raw_data.json');
            cachedSniRawData = await resp.json();
        }

        if (toastText) toastText.innerText = 'Aplicando filtros activos a los registros...';
        await new Promise(resolve => setTimeout(resolve, 60)); // Permitir renderizado de UI

        const { selectedYears, selectedRegions, selectedMinistries, selectedSources } = sniState;

        // Filtrar los registros granulares respetando los filtros seleccionados
        const filteredRaw = cachedSniRawData.filter(row => {
            if (selectedYears && selectedYears.length > 0 && !selectedYears.includes(row.y)) return false;
            if (selectedRegions && selectedRegions.length > 0 && !selectedRegions.includes(row.r)) return false;
            if (selectedMinistries && selectedMinistries.length > 0 && !selectedMinistries.includes(row.m)) return false;
            if (selectedSources && selectedSources.length > 0 && !selectedSources.includes(row.f)) return false;
            return true;
        });

        if (toastText) toastText.innerText = `Generando Excel con ${filteredRaw.length.toLocaleString('es-CL')} registros...`;
        await new Promise(resolve => setTimeout(resolve, 60));

        const rows = filteredRaw.map(r => ({
            'ID': r.id || '',
            'Ejercicio (Año)': r.y,
            'Región Definitiva': r.r,
            'Provincia': r.prov || 'Sin Provincia',
            'Comuna': r.com || 'Sin Comuna',
            'Ministerio Destacado': r.m,
            'Servicio / Dirección': r.srv || 'Otros',
            'Fuente de Financiamiento': r.f,
            'Subtítulo Presupuestario': r.s,
            'Nombre Programa': r.prog || '',
            'Nombre Asignación': r.asig || '',
            'Inversión MM USD 2024': r.u,
            'Inversión Pesos 2024': r.p
        }));

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Inversion_Publica_SNI');

        const hasFilter = (selectedYears && selectedYears.length) ||
            (selectedRegions && selectedRegions.length) ||
            (selectedMinistries && selectedMinistries.length) ||
            (selectedSources && selectedSources.length);
        const suffix = hasFilter ? '_Filtrado' : '_Completo';
        XLSX.writeFile(wb, `SNI_Inversion_Publica_CATLEC${suffix}_${new Date().toISOString().slice(0, 10)}.xlsx`);

        if (toastText) toastText.innerText = '¡Descarga completada con éxito!';
        setTimeout(() => {
            if (toast) toast.style.display = 'none';
        }, 2200);
    } catch (err) {
        console.error('Error al exportar a Excel:', err);
        if (toastText) toastText.innerText = 'Error al generar el archivo Excel.';
        setTimeout(() => {
            if (toast) toast.style.display = 'none';
        }, 3000);
        alert('Ocurrió un error al preparar la exportación: ' + err.message);
    }
}

function setupThemeListener() {
    const btnTheme = document.getElementById('theme-toggle-btn');
    if (btnTheme) {
        btnTheme.addEventListener('click', () => {
            setTimeout(() => {
                if (typeof updateMapTileTheme === 'function') updateMapTileTheme();
                updateSNICharts();
            }, 100);
        });
    }
}
