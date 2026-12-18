let chartInvByRegionInstance = null;
let chartInvShareRegionInstance = null;
let chartInvIniciativaInstance = null;
let chartActiveInvYearInstance = null;

function showInvestmentView() {
    if (typeof leafletMap !== 'undefined' && leafletMap && leafletMap.getCenter) {
        appState.savedMapCenter = leafletMap.getCenter();
        appState.savedMapZoom = leafletMap.getZoom();
        appState.savedMapDefault = dgcAtDefaultView;
    }
    if (appState.timelineOpen) hideTimelineView();
    if (appState.contractsOpen) hideContractsView();
    if (appState.biddersOpen) hideBiddersView();
    appState.investmentOpen = true;
    const grid = document.querySelector('.dashboard-grid');
    const centerPanel = document.querySelector('.center-panel');
    const rightPanel = document.querySelector('.right-panel');
    const invPanel = document.getElementById('investment-full-panel');

    if (grid) grid.classList.add('dgc-grid--vista-completa');
    if (centerPanel) centerPanel.style.display = 'none';
    if (rightPanel) rightPanel.style.display = 'none';
    if (invPanel) invPanel.style.display = 'flex';

    if (typeof setActiveSubheaderTab === 'function') setActiveSubheaderTab('investment');

    // Renderizar gráficos siempre con la lista completa de contratos filtrados (todos los 127 al inicio)
    const currentList = (currentFilteredContractsList && currentFilteredContractsList.length > 0)
        ? currentFilteredContractsList
        : (window.STATIC_DATA && window.STATIC_DATA.data ? window.STATIC_DATA.data : []);
    renderInvestmentAnalytics(currentList);
}

function hideInvestmentView() {
    appState.investmentOpen = false;
    const grid = document.querySelector('.dashboard-grid');
    const centerPanel = document.querySelector('.center-panel');
    const rightPanel = document.querySelector('.right-panel');
    const invPanel = document.getElementById('investment-full-panel');

    if (grid) grid.classList.remove('dgc-grid--vista-completa');
    if (centerPanel) centerPanel.style.display = 'flex';
    if (rightPanel) rightPanel.style.display = 'flex';
    if (invPanel) invPanel.style.display = 'none';

    if (typeof setActiveSubheaderTab === 'function' && !appState.timelineOpen && !appState.contractsOpen && !appState.biddersOpen) setActiveSubheaderTab('map');

    if (typeof leafletMap !== 'undefined' && leafletMap) {
        leafletMap.resize();
        if (appState.savedMapCenter) {
            dgcRestoreMapView();
        }
        setTimeout(() => {
            leafletMap.resize();
            if (appState.savedMapCenter) {
                dgcRestoreMapView();
            }
        }, 0);
    }
}

// Plugin para dibujar la línea vertical de "Hoy" en los histogramas temporales (lo usa contracts_analysis.js)
const todayLineChartPlugin = {
    id: 'todayLineChartPlugin',
    afterDraw: (chart) => {
        const currentYear = new Date().getFullYear();
        const labels = chart.data.labels || [];
        const index = labels.indexOf(currentYear);
        if (index !== -1) {
            const xAxis = chart.scales.x;
            const yAxis = chart.scales.y;
            const x = xAxis.getPixelForValue(index);
            const ctx = chart.ctx;

            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([3, 3]);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#ef4444';
            ctx.moveTo(x, yAxis.top);
            ctx.lineTo(x, yAxis.bottom);
            ctx.stroke();

            // Etiqueta "Hoy" en la parte superior
            ctx.fillStyle = '#ef4444';
            ctx.font = "700 9px 'Plus Jakarta Sans', sans-serif";
            ctx.textAlign = 'center';
            ctx.fillText('Hoy', x, Math.max(10, yAxis.top - 3));
            ctx.restore();
        }
    }
};

// Shared external tooltip for all investment panel charts (ensures identical style across all)
const investmentExternalTooltip = CatlecTooltip.create({ domId: 'inv-shared-tooltip' });

function renderInvestmentAnalytics(contractsList) {
    if (!contractsList) return;

    const textColor = '#374151';
    const gridColor = 'rgba(0,0,0,0.06)';

    if (typeof Chart !== 'undefined') {
        Chart.defaults.devicePixelRatio = Math.max(2.5, window.devicePixelRatio || 1);
    }

    // 1. REPARTO PROPORCIONAL POR REGIÓN
    const invByRegion = {};
    const contractsByRegion = {};
    let totalSampleInv = 0;

    contractsList.forEach(item => {
        const regs = _parseRegionsFromVal(item['Región geográfica']);
        const inv = parseFloat(item['Inversión Materializada estimada'] || 0) || 0;
        totalSampleInv += inv;
        const n = regs.length;

        if (n > 0) {
            const invPart = inv / n;
            const cntPart = 1.0 / n;
            regs.forEach(r => {
                invByRegion[r] = (invByRegion[r] || 0) + invPart;
                contractsByRegion[r] = (contractsByRegion[r] || 0) + cntPart;
            });
        } else {
            invByRegion['Sin región'] = (invByRegion['Sin región'] || 0) + inv;
            contractsByRegion['Sin región'] = (contractsByRegion['Sin región'] || 0) + 1;
        }
    });

    // Determinar si hay un filtro de región activo
    const hasRegionFilter = appState.selectedRegions && appState.selectedRegions.length > 0;
    const selectedRegionsSet = new Set(hasRegionFilter ? appState.selectedRegions : []);

    let displayTotalInv = totalSampleInv;
    if (hasRegionFilter) {
        let attributableInv = 0;
        appState.selectedRegions.forEach(r => {
            attributableInv += (invByRegion[r] || 0);
        });
        displayTotalInv = attributableInv;
    }

    // Actualizar KPI Header Principal
    const kpiTotalEl = document.getElementById('kpi-panel-total-inv');
    const kpiTotalLabelEl = document.getElementById('kpi-panel-total-inv-label');
    const kpiAvgEl = document.getElementById('kpi-panel-avg-inv');
    const badgeEl = document.getElementById('investment-panel-badge');
    const kpiAvgSubEl = document.getElementById('kpi-panel-avg-sub');

    // Promedio por contrato: solo contratos en operación o finalizados con inversión informada. La
    // inversión materializada es la acumulada a la fecha, así que en los contratos en construcción
    // todavía es parcial y bajaría el promedio. Con filtro de región, numerador y denominador usan
    // la misma fracción atribuible (1/N regiones del contrato).
    const ESTADOS_PROMEDIO = ['Operación', 'Finalizado'];
    const fraccionRegion = (item) => {
        if (!hasRegionFilter) return 1;
        const regs = _parseRegionsFromVal(item['Región geográfica']);
        return regs.length ? regs.filter(r => selectedRegionsSet.has(r)).length / regs.length : 1;
    };
    let invPromedio = 0, pesoPromedio = 0, reportedInvCount = 0;
    contractsList.forEach(item => {
        const inv = parseFloat(item['Inversión Materializada estimada'] || 0) || 0;
        if (inv <= 0 || !ESTADOS_PROMEDIO.includes(item['ESTADO'])) return;
        const f = fraccionRegion(item);
        if (f <= 0) return;
        invPromedio += inv * f;
        pesoPromedio += f;
        reportedInvCount += 1;
    });
    const avgInv = pesoPromedio > 0 ? (invPromedio / pesoPromedio) : 0;

    if (kpiTotalLabelEl) {
        kpiTotalLabelEl.textContent = hasRegionFilter ? 'Inversión atribuible a region/es seleccionadas' : 'Inversión Materializada Estimada (UF)';
    }
    if (kpiTotalEl) kpiTotalEl.textContent = formatUFComplete(displayTotalInv);   // la unidad va en la etiqueta
    if (kpiAvgEl) kpiAvgEl.textContent = formatUF(avgInv).replace(/ UF$/, '');   // unidad en la etiqueta
    if (badgeEl) badgeEl.textContent = contractsList.length.toLocaleString('es-CL');
    if (kpiAvgSubEl) {
        kpiAvgSubEl.textContent = reportedInvCount > 0
            ? `*${reportedInvCount} contrato${reportedInvCount === 1 ? '' : 's'} en operación o finalizado${reportedInvCount === 1 ? '' : 's'}`
            : '*Sin contratos en operación o finalizados';
    }

    // 1) Gráfico 1: Inversión por Región (Barras Horizontales a toda la altura)
    // Si hay filtro de región activo, solo mostrar la/s región/es seleccionadas
    let regionEntries = Object.entries(invByRegion);
    if (hasRegionFilter) {
        regionEntries = regionEntries.filter(([reg]) => selectedRegionsSet.has(reg));
    }
    const sortedInvRegions = regionEntries.sort((a, b) => b[1] - a[1]);
    const invLabels = sortedInvRegions.map(e => e[0]);
    const invValues = sortedInvRegions.map(e => e[1]);

    chartInvByRegionInstance = createOrUpdateChart('chartInvByRegion', chartInvByRegionInstance, {
        type: 'bar',
        plugins: [CatlecUtils.horizontalBarDataLabelsPlugin],
        data: {
            labels: invLabels,
            datasets: [{
                label: 'Inversión (UF)',
                data: invValues,
                backgroundColor: 'rgba(37,99,235,0.8)',
                borderColor: '#2563eb',
                borderWidth: 1,
                borderRadius: 3,
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: { top: 0, bottom: 0, left: 0, right: 0 }
            },
            plugins: {
                legend: { display: false },
                horizontalBarDataLabelsPlugin: {
                    formatter: (val) => formatUF(val).replace(' UF', '')
                },
                tooltip: {
                    enabled: false,
                    external: investmentExternalTooltip,
                    callbacks: {
                        label: (ctx) => ` Inversión: ${formatUFComplete(ctx.raw)} UF (${((ctx.raw / (displayTotalInv || 1)) * 100).toFixed(1)}%)`
                    }
                }
            },
            scales: {
                x: {
                    title: {
                        display: true,
                        text: 'Inversión (UF)',
                        color: textColor,
                        font: { size: 9.5, weight: '600' }
                    },
                    grid: { color: gridColor },
                    ticks: {
                        color: textColor,
                        font: { size: 10, weight: '600' },
                        callback: (val) => {
                            if (val === 0) return '0';
                            if (val >= 1000000) return `${(val / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
                            if (val >= 1000) return `${(val / 1000).toFixed(1).replace(/\.0$/, '')}k`;
                            return val.toLocaleString('es-CL');
                        }
                    }
                },
                y: {
                    grid: { display: false },
                    ticks: {
                        color: textColor,
                        font: { size: 10, weight: '600' },
                        autoSkip: false
                    }
                }
            }
        }
    });

    // Función auxiliar para obtener la fracción de inversión atribuible a la(s) región(es) seleccionada(s)
    const getContractAttributableFraction = (item) => {
        if (!hasRegionFilter) return 1.0;
        const regs = _parseRegionsFromVal(item['Región geográfica']);
        if (regs.length === 0) return 1.0;
        const matchedCount = regs.filter(r => selectedRegionsSet.has(r)).length;
        return matchedCount / regs.length;
    };

    // 2) Gráfico 2: Pie / Donut Chart (% Inversión por Sector del Proyecto)
    const invBySector = {};
    contractsList.forEach(item => {
        const sec = item['Sector del proyecto'] || 'Sin sector';
        const rawInv = parseFloat(item['Inversión Materializada estimada'] || 0) || 0;
        const frac = getContractAttributableFraction(item);
        const inv = rawInv * frac;
        if (inv > 0) {
            invBySector[sec] = (invBySector[sec] || 0) + inv;
        }
    });

    const sortedSec = Object.entries(invBySector).sort((a, b) => b[1] - a[1]);
    const secLabels = sortedSec.map(e => e[0]);
    const secValues = sortedSec.map(e => e[1]);
    const secColors = secLabels.map(s => getSectorConfig(s).color);
    const totalSecInv = secValues.reduce((s, v) => s + v, 0) || displayTotalInv || 1;

    chartInvShareRegionInstance = renderDgcDoughnutChart({
        canvasId: 'chartInvShareRegion',
        instance: chartInvShareRegionInstance,
        labels: secLabels,
        data: secValues,
        colors: secColors,
        cutout: '65%',
        borderWidth: 1.5,
        externalTooltip: investmentExternalTooltip,
        tooltipLabelCallback: (ctx) => ` ${((ctx.raw / totalSecInv) * 100).toFixed(1)}% (${formatUF(ctx.raw)})`,
        legendContainerId: 'chartInvShareRegionLegend',
        legendTotal: totalSecInv,
        legendFontSize: '0.75rem'
    });

    // 3) Gráfico 3: Pie / Donut Chart (% Inversión por Tipo de Iniciativa)
    const invByIniciativa = { 'Iniciativa Pública': 0, 'Iniciativa Privada': 0 };
    contractsList.forEach(item => {
        const rawOrig = (item['Origen'] || '').trim().toLowerCase();
        const origKey = (rawOrig.includes('privad')) ? 'Iniciativa Privada' : 'Iniciativa Pública';
        const rawInv = parseFloat(item['Inversión Materializada estimada'] || 0) || 0;
        const frac = getContractAttributableFraction(item);
        const inv = rawInv * frac;
        invByIniciativa[origKey] = (invByIniciativa[origKey] || 0) + inv;
    });

    const initLabels = ['Iniciativa Pública', 'Iniciativa Privada'];
    const initValues = [invByIniciativa['Iniciativa Pública'] || 0, invByIniciativa['Iniciativa Privada'] || 0];
    const initColors = ['#2563eb', '#10b981'];
    const totalInitInv = (initValues[0] + initValues[1]) || displayTotalInv || 1;

    chartInvIniciativaInstance = renderDgcDoughnutChart({
        canvasId: 'chartInvIniciativa',
        instance: chartInvIniciativaInstance,
        labels: initLabels,
        data: initValues,
        colors: initColors,
        cutout: '65%',
        borderWidth: 1.5,
        externalTooltip: investmentExternalTooltip,
        tooltipLabelCallback: (ctx) => ` ${((ctx.raw / totalInitInv) * 100).toFixed(1)}% (${formatUF(ctx.raw)})`,
        legendContainerId: 'chartInvIniciativaLegend',
        legendTotal: totalInitInv,
        legendFontSize: '0.78rem',
        legendItemPadding: '0.06rem 0'
    });

    // 4) Inversión materializada acumulada por período de adjudicación (área).
    // La DGC solo publica la inversión materializada a la fecha de cada contrato (no cuánto se invirtió
    // cada año), así que no se reparte entre años: cada contrato suma una vez, en el quinquenio de su
    // decreto de adjudicación, y el área acumula hasta el total materializado del sistema. Los períodos
    // recientes subirán a medida que avancen sus obras.
    const anioDe = (dStr) => {
        const m = dStr ? String(dStr).match(/(\d{4})/) : null;
        return m ? parseInt(m[1], 10) : null;
    };
    const PRIMER_ANIO = 1991;
    const anioActual = new Date().getFullYear();
    const periodos = [];
    for (let ini = PRIMER_ANIO; ini <= anioActual; ini += 5) {
        const fin = Math.min(ini + 4, anioActual);
        periodos.push({ ini, fin, etiqueta: fin > ini ? `${ini}-${String(fin).slice(2)}` : String(ini), inversion: 0, contratos: 0 });
    }
    contractsList.forEach(c => {
        const anio = anioDe(c['Fecha decreto adjudicación']);
        if (!anio) return;   // en licitación: aún sin adjudicar
        const p = periodos.find(q => anio >= q.ini && anio <= q.fin) || (anio < PRIMER_ANIO ? periodos[0] : null);
        if (!p) return;
        p.inversion += (parseFloat(c['Inversión Materializada estimada'] || 0) || 0) * getContractAttributableFraction(c);
        p.contratos += 1;
    });
    let acumulado = 0, contratosAcum = 0;
    const invAcumulada = periodos.map(p => (acumulado += p.inversion));
    const contratosAcumulados = periodos.map(p => (contratosAcum += p.contratos));
    const colorArea = '#8b5cf6';

    chartActiveInvYearInstance = createOrUpdateChart('chartActiveInvYear', chartActiveInvYearInstance, {
        type: 'line',
        plugins: [CatlecUtils.lineDataLabelsPlugin],
        data: {
            labels: periodos.map(p => p.etiqueta),
            datasets: [{
                label: 'Inversión acumulada',
                data: invAcumulada,
                borderColor: colorArea,
                backgroundColor: 'rgba(139, 92, 246, 0.18)',
                borderWidth: 2.2,
                tension: 0.2,
                pointRadius: 3.5,
                pointHoverRadius: 5.5,
                pointBackgroundColor: colorArea,
                fill: 'origin'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            devicePixelRatio: Math.max(2.5, window.devicePixelRatio || 1),
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: false,
                    external: investmentExternalTooltip,
                    callbacks: {
                        title: (items) => `Adjudicados hasta ${periodos[items[0].dataIndex].fin}`,
                        label: (ctx) => [
                            ` Inversión acumulada: ${formatUFComplete(ctx.raw)} UF`,
                            ` Contratos adjudicados: ${contratosAcumulados[ctx.dataIndex]}`
                        ]
                    }
                },
                lineDataLabelsPlugin: {
                    formatter: (v) => formatUF(v).replace(' UF', ''),
                    color: colorArea,
                    offset: 8
                }
            },
            scales: {
                x: { offset: true, grid: { display: false }, ticks: { color: textColor, font: { size: 10, weight: '600' } } },
                y: {
                    beginAtZero: true,
                    suggestedMax: acumulado * 1.15,
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10, weight: '600' }, callback: (val) => formatUF(val) }
                }
            }
        }
    });

    lucide.createIcons();
}

function initInvestmentEvents() {
    const btnClose = document.getElementById('btn-close-investment');
    if (btnClose) {
        btnClose.addEventListener('click', () => hideInvestmentView());
    }
}

