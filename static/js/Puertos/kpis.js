// Inicialización de las tarjetas KPI de las 4 vistas de Puertos.
// Regla de la skill catlec-kpi-card: el valor lleva solo la cifra (con su
// multiplicador M o K, que cambia con el dato) y la unidad base va entre
// paréntesis al final del título: "Carga Total 2026 (t)". Los conteos llevan
// el sustantivo en el título (TEUs, contenedores, pasadas) y no repiten unidad.

function initKPIs() {
    if (!window.PUERTOS_DATA || !window.PUERTOS_DATA.kpis) return;
    const k = window.PUERTOS_DATA.kpis;
    const u = getUltimoRegistro() || {};
    const anio = u.anio || '';

    // Cifra abreviada sin unidad ("20,43 M", "550,1 K")
    const cifra = (v) => formatMillion(v, '').trim();

    // Escribe el valor y, si se indican, el título ("<título> <año> (<unidad>)")
    // y el subtexto (#<id>-sub)
    const setKpi = (id, value, label, unidad, sub) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
        const lbl = label && document.getElementById(`${id}-label`);
        if (lbl) lbl.textContent = [label, anio, unidad ? `(${unidad})` : ''].filter(Boolean).join(' ');
        const subEl = sub && document.getElementById(`${id}-sub`);
        if (subEl) subEl.textContent = sub;
    };

    // Vista 1: Resumen de Carga
    setKpi('kpi-total-carga', cifra(u.carga_total), 'Carga Total', 't');
    setKpi('kpi-avg-carga', cifra(k.avg_carga_anual_ton));
    setKpi('kpi-embarque-exterior', cifra(u.carga_embarcada_ext), 'Embarque Exterior', 't');
    setKpi('kpi-desembarque-exterior', cifra(u.carga_desembarcada_ext), 'Desembarque Exterior', 't');
    setKpi('kpi-cabotaje-transito', cifra((u.carga_cabotaje || 0) + (u.carga_transito || 0)), 'Cabotaje y Tránsito', 't');

    // Vista 2: Contenedores y TEUs
    setKpi('kpi-total-teus', cifra(u.teus_total), 'Total TEUs');
    setKpi('kpi-avg-teus', cifra(k.avg_teus_anual));
    setKpi('kpi-c40-unidades', cifra(u.contenedores_40_unidades), 'Contenedores 40 pies');
    setKpi('kpi-c20-unidades', cifra(u.contenedores_20_unidades), 'Contenedores 20 pies');
    const ratio = k.total_c20_unidades > 0 ? formatNumber(k.total_c40_unidades / k.total_c20_unidades, 1) : '0';
    setKpi('kpi-ratio-c40-c20', ratio);

    // Vista 3: Tipología de Carga (embarque + desembarque)
    setKpi('kpi-carga-contenedores', cifra((u.emb_contenedores || 0) + (u.des_contenedores || 0)), 'Carga en Contenedores', 't');
    setKpi('kpi-granel-liquido', cifra((u.emb_granel_liquido || 0) + (u.des_granel_liquido || 0)), 'Granel Líquido/Gaseoso', 't');
    setKpi('kpi-granel-solido', cifra((u.emb_granel_solido || 0) + (u.des_granel_solido || 0)), 'Granel Sólido', 't');
    setKpi('kpi-carga-suelta', cifra((u.emb_suelta || 0) + (u.des_suelta || 0)), 'Carga Suelta / General', 't');

    // Vista 4: Conectividad Terrestre
    const p3 = u.peaje_camiones_3mas_ejes || 0;
    const p2 = u.peaje_camiones_2ejes || 0;
    const pTot = p3 + p2;
    const pct = (v) => `${formatNumber(pTot > 0 ? (v / pTot) * 100 : 0, 1)}% del total`;
    setKpi('kpi-total-pasadas-peaje', cifra(pTot), 'Pasadas de Camiones');
    setKpi('kpi-camiones-3mas-ejes', cifra(p3), 'Camiones 3 y más ejes', 'pasadas', pct(p3));
    setKpi('kpi-camiones-2ejes', cifra(p2), 'Camiones de 2 ejes', 'pasadas', pct(p2));
    setKpi('kpi-reestibas-transbordos', cifra((u.reestibas_ton || 0) + (u.transbordos_ton || 0)), 'Re-estibas y Transbordos', 't');
    setKpi('kpi-transito-internacional', cifra(u.carga_transito), 'Tránsito Internacional', 't');

    fillYearTags();
}
