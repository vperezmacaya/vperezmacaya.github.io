"""DGC: tarifas de peaje del año → static/data/dgc_tarifas.js (sección "Tarifas de peaje" de la ficha).

Lee Bases de dato/DGC/Tarifas/<año>/tarifas_<año>.json, del año más reciente que tenga ese
archivo. Ese JSON se arma una vez al año desde los PDF "PEAJES TARIFAS <año>" de la DGC
(concesiones.mop.gob.cl/peajes-y-porticos/) y se revisa a mano contra la imagen de cada PDF; los
montos salen del texto del PDF con scripts/etl/dgc_tarifas_pdf.py. Ver "Tarifas de peaje" en
CLAUDE.md (sección 7, DGC).

Este paso no lee los PDF: valida el JSON (cada tabla con sus columnas, cada contrato en
contracts_data.js) y lo deja en el formato que usa la ficha, con el índice contrato → concesión.
Avisa si un contrato vial que opera no tiene tabla.
"""
from etl.comun_datos import *  # noqa: F401,F403  rutas y utilidades

TARIFAS_DIR = os.path.join(DATA_DIR, 'DGC', 'Tarifas')
CONTRACTS_JS = os.path.join(OUT_DIR, 'contracts_data.js')
OUT_JS = os.path.join(OUT_DIR, 'dgc_tarifas.js')


def _ultimo_anio():
    anios = []
    for nombre in os.listdir(TARIFAS_DIR):
        if nombre.isdigit() and os.path.exists(os.path.join(TARIFAS_DIR, nombre, f'tarifas_{nombre}.json')):
            anios.append(int(nombre))
    if not anios:
        raise FileNotFoundError(f'No hay Bases de dato/DGC/Tarifas/<año>/tarifas_<año>.json en {TARIFAS_DIR}')
    return max(anios)


def _contratos():
    text = open(CONTRACTS_JS, encoding='utf-8').read()
    rows = json.loads(text[text.index('{'):text.rindex('}') + 1])['data']
    out = {}
    for r in rows:
        k = {c.strip(): c for c in r}
        cod = r.get(k.get('Código proyecto', ''))
        if cod:
            out[cod] = {'sector': str(r.get(k.get('Sector del proyecto', '')) or ''),
                        'estado': str(r.get(k.get('ESTADO', '')) or '')}
    return out


def _validar_tabla(clave, t):
    n = len(t['columnas'])
    if t.get('grupos') and sum(g['n'] for g in t['grupos']) != n:
        raise ValueError(f'{clave}: los grupos de "{t.get("titulo")}" no suman {n} columnas')
    montos = 0
    for f in t['filas']:
        if 'seccion' in f:
            continue
        if len(f['valores']) != n or len(f['etiqueta']) != len(t['etiquetas']):
            raise ValueError(f'{clave}: fila {f["etiqueta"]} no calza con las columnas de "{t.get("titulo")}"')
        for v in f['valores']:
            if v is not None and not isinstance(v, (int, float)):
                raise ValueError(f'{clave}: monto no numérico {v!r} en {f["etiqueta"]}')
            montos += v is not None
    return montos


try:
    anio = _ultimo_anio()
    src = os.path.join(TARIFAS_DIR, str(anio), f'tarifas_{anio}.json')
    datos = json.load(open(src, encoding='utf-8'))
    contratos = _contratos()

    por_contrato, total = {}, 0
    for clave, c in datos['concesiones'].items():
        montos = sum(_validar_tabla(clave, t) for t in c['tablas'])
        if c.get('n_montos') is not None and montos != c['n_montos']:
            raise ValueError(f'{clave}: {montos} montos en las tablas y n_montos = {c["n_montos"]}')
        total += montos
        for cod in c['contratos']:
            if cod not in contratos:
                raise ValueError(f'{clave}: el contrato {cod} no está en contracts_data.js')
            if cod in por_contrato:
                raise ValueError(f'{cod} tiene dos tablas: {por_contrato[cod]} y {clave}')
            por_contrato[cod] = clave

    for cod, r in sorted(contratos.items()):
        if r['sector'].startswith('Vial') and 'Operación' in r['estado'] and cod not in por_contrato:
            print(f'[AVISO] Tarifas {anio}: el contrato vial {cod} ({r["estado"]}) no tiene tabla de tarifas')

    payload = {
        'anio': anio,
        'fuente': datos.get('fuente'),
        'fuente_url': datos.get('fuente_url'),
        'concesiones': {k: {campo: c[campo] for campo in ('nombre', 'tipo', 'pdf', 'publicado', 'tablas', 'notas')}
                        for k, c in datos['concesiones'].items()},
        'contratos': por_contrato,
    }
    with open(OUT_JS, 'w', encoding='utf-8') as f:
        f.write('window.DGC_TARIFAS = ' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(f'OK Tarifas {anio}: {len(datos["concesiones"])} tablas de peaje, {len(por_contrato)} contratos, '
          f'{total} montos → {os.path.relpath(OUT_JS, BASE_DIR)} ({os.path.getsize(OUT_JS) / 1024:.0f} KB)')
except Exception as e:
    print(f'[WARN] Error al exportar las tarifas de peaje de DGC: {e}')
    raise
