// Subheader view switcher (Mapa / Líneas de Tiempo / Inversión / Contratos / Oferentes)

function setActiveSubheaderTab(activeId) {
    const btnMap = document.getElementById('btn-view-map');
    const btnTl  = document.getElementById('btn-view-timeline');
    const btnInv = document.getElementById('btn-view-investment');
    const btnCnt = document.getElementById('btn-view-contracts');
    const btnBid = document.getElementById('btn-view-bidders');
    if (btnMap) btnMap.classList.toggle('active', activeId === 'map');
    if (btnTl)  btnTl.classList.toggle('active', activeId === 'timeline');
    if (btnInv) btnInv.classList.toggle('active', activeId === 'investment');
    if (btnCnt) btnCnt.classList.toggle('active', activeId === 'contracts');
    if (btnBid) btnBid.classList.toggle('active', activeId === 'bidders');
    const btnFin = document.getElementById('btn-view-finanzas');
    if (btnFin) btnFin.classList.toggle('active', activeId === 'finanzas');

    // Otra visualización (ej. "Línea de tiempo" desde la ficha): la ficha vuelve a su tamaño
    if (activeId !== 'map' && typeof dgcFichaCompleta === 'function') dgcFichaCompleta(false);

    // Otra pestaña activa con Estados Financieros abierta: se cierra (todas las
    // show*View y las rutas al mapa pasan por aquí); al ir al mapa, restaura mapa y tabla.
    if (activeId !== 'finanzas' && appState.finanzasOpen && typeof hideFinanzasView === 'function') {
        hideFinanzasView(activeId === 'map');
    }

    // Botón Mapa / Lista de celular: solo en la visualización Mapa (DGC/vista-movil.js)
    if (typeof dgcActualizarBotonVista === 'function') dgcActualizarBotonVista();

    // La vista abierta queda en el # de la URL (recargar o compartir el enlace
    // vuelve a ella), como en Metro y EFE; el mapa va sin #. replaceState no
    // dispara hashchange ni agrega entradas al historial.
    const hash = activeId === 'map' ? '' : '#' + activeId;
    if (window.location.hash !== hash) {
        history.replaceState(null, '', hash || window.location.pathname + window.location.search);
    }
}

function initSubheaderViewSwitcher() {
    const btnMap = document.getElementById('btn-view-map');
    const btnTl  = document.getElementById('btn-view-timeline');
    const btnInv = document.getElementById('btn-view-investment');
    const btnCnt = document.getElementById('btn-view-contracts');
    const btnBid = document.getElementById('btn-view-bidders');

    if (btnMap) {
        btnMap.addEventListener('click', () => {
            if (typeof hideTimelineView === 'function') hideTimelineView();
            if (typeof hideInvestmentView === 'function') hideInvestmentView();
            if (typeof hideContractsView === 'function') hideContractsView();
            if (typeof hideBiddersView === 'function') hideBiddersView();
            setActiveSubheaderTab('map');
        });
    }

    if (btnTl) {
        btnTl.addEventListener('click', () => {
            if (typeof hideInvestmentView === 'function') hideInvestmentView();
            if (typeof hideContractsView === 'function') hideContractsView();
            if (typeof hideBiddersView === 'function') hideBiddersView();
            if (typeof showTimelineView === 'function') showTimelineView();
            setActiveSubheaderTab('timeline');
        });
    }

    if (btnInv) {
        btnInv.addEventListener('click', () => {
            if (typeof hideTimelineView === 'function') hideTimelineView();
            if (typeof hideContractsView === 'function') hideContractsView();
            if (typeof hideBiddersView === 'function') hideBiddersView();
            if (typeof showInvestmentView === 'function') showInvestmentView();
            setActiveSubheaderTab('investment');
        });
    }

    if (btnCnt) {
        btnCnt.addEventListener('click', () => {
            if (typeof hideTimelineView === 'function') hideTimelineView();
            if (typeof hideInvestmentView === 'function') hideInvestmentView();
            if (typeof hideBiddersView === 'function') hideBiddersView();
            if (typeof showContractsView === 'function') showContractsView();
            setActiveSubheaderTab('contracts');
        });
    }

    if (btnBid) {
        btnBid.addEventListener('click', () => {
            if (typeof hideTimelineView === 'function') hideTimelineView();
            if (typeof hideInvestmentView === 'function') hideInvestmentView();
            if (typeof hideContractsView === 'function') hideContractsView();
            if (typeof showBiddersView === 'function') showBiddersView();
            setActiveSubheaderTab('bidders');
        });
    }

    // Estados Financieros de las Concesionarias (finanzas-vista.js): showFinanzasView
    // cierra la vista que esté abierta y marca la pestaña
    const btnFin = document.getElementById('btn-view-finanzas');
    if (btnFin) {
        btnFin.addEventListener('click', () => {
            if (typeof showFinanzasView === 'function') showFinanzasView();
        });
    }
}
