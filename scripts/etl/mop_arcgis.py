"""
Descarga los trazados (líneas) y ubicaciones (puntos) de los proyectos MOP desde
el servicio ArcGIS que dibuja el mapa de cada ficha de proyectos.mop.gob.cl, y
los guarda como GeoJSON en:

  Mapas vectoriales/MOP/MOP_line.json
  Mapas vectoriales/MOP/MOP_point.json

Se descargan los proyectos de la hoja 'Base MOP' y, además, los de los códigos
BIP del dashboard (static/data/mop_data.js) que no están en ella: la capa de
puntos de ArcGIS trae el BIP de cada proyecto (COD_BIP; la de líneas no), y con
su CODPROYECTO se piden también sus líneas.

Cada shape lleva en la propiedad COD el ID del proyecto MOP (CODPROYECTO; en Base
MOP, la columna CODIGO PROYECTO MOP) y en BIP su código BIP (de Base MOP o, si no
está ahí, de COD_BIP). mop_mapa.py cruza por BIP con el dashboard.
Al volver a correr solo se reemplazan los shapes con FUENTE = "ArcGIS MOP";
los dibujados a mano (otra FUENTE o sin ella) se conservan.

descargar_contratos() baja además las geometrías de los contratos del Excel del mes
(static/data/mop_contratos.js) desde el servicio de contratos SAFI del mismo ArcGIS
(INTEROP/SAFI_CONTRATO_VISION: lo que cada Dirección dibuja para sus contratos en SAFI;
la capa Contratos_MOP que publica la IDE cada mes es un subconjunto de este servicio).
Casi ningún registro trae COD_BIP, así que se piden por CODCONTRATO y el BIP lo pone
mop_mapa.py desde el Excel. Las guarda en Mapas vectoriales/MOP/Contratos_SAFI.json.

Lo corre scripts/actualizar_mop.py (salvo con --sin-descargas).
"""
import os
import re
import json
import time
from datetime import datetime, timezone

import pandas as pd
import requests

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Hoja 'Base MOP': CODIGO PROYECTO MOP → CODIGO BIP (también la usa mop_mapa.py)
EXCEL_PATH = os.path.join(BASE_DIR, 'Bases de dato', 'MOP', 'BASE MOP.xlsx')
ARCGIS_URL = 'https://rest-sit.mop.gob.cl/arcgis/rest/services/INTEROP/EXPLORATORIO_PROYECTOS_VISION/MapServer/{layer}/query'
# Mismo filtro que usa el mapa de la ficha (ide.mop.gob.cl/Framework/data/config.js)
ARCGIS_FILTER = "(ESTADO_EDIT LIKE '2' OR ESTADO_EDIT LIKE '3') AND TIPO LIKE '1'"
session = requests.Session()
session.headers.update({'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CATLEC-Observatorio'})


def _clean(s):
    return re.sub(r'\s+', ' ', str(s or '')).strip()


def mop_id(val):
    """ID de proyecto como texto: 38417, 38417.0 y '38417' → '38417'; 'M-001' se mantiene."""
    if val is None or (isinstance(val, float) and val != val):
        return ''
    if isinstance(val, float) and val.is_integer():
        val = int(val)
    s = str(val).strip()
    return s[:-2] if re.fullmatch(r'\d+\.0', s) else s


MOP_MAPS_DIR = os.path.join(BASE_DIR, 'Mapas vectoriales', 'MOP')
MOP_DATA_JS = os.path.join(BASE_DIR, 'static', 'data', 'mop_data.js')
MOP_CONTRATOS_JS = os.path.join(BASE_DIR, 'static', 'data', 'mop_contratos.js')
# Geometrías de contratos SAFI: 0 = líneas, 1 = multipuntos. Mismo filtro de edición
# que ARCGIS_FILTER (todas son TIPO 3, contrato)
SAFI_URL = 'https://rest-sit.mop.gob.cl/arcgis/rest/services/INTEROP/SAFI_CONTRATO_VISION/MapServer/{layer}/query'
SAFI_FILTER = 'ESTADO_EDIT IN (2, 3)'
# Las líneas SAFI vienen muy densificadas (~6 veces los vértices de la capa mensual
# Contratos_MOP; ~290 MB sin generalizar): el servidor las generaliza a ~1 m
# (0,00001°), la misma tolerancia con que mop_mapa.py simplifica las obras
SAFI_MAX_OFFSET_DEG = 0.00001
SAFI_JSON = os.path.join(MOP_MAPS_DIR, 'Contratos_SAFI.json')
# Avance de la descarga, por tanda de objectIds: si se corta, la corrida siguiente retoma desde
# ahí. Se borra al terminar
SAFI_PARCIAL = SAFI_JSON + '.parcial.jsonl'
LAYERS = {
    'line': (0, os.path.join(MOP_MAPS_DIR, 'MOP_line.json')),
    'point': (1, os.path.join(MOP_MAPS_DIR, 'MOP_point.json')),
}
ARCGIS_SOURCE = 'ArcGIS MOP'
CODES_PER_QUERY = 100
IDS_PER_QUERY = 100
RETRIES = 6          # intentos por consulta
RETRY_WAIT = 15      # segundos de espera entre intentos (se multiplica por el intento)


def _query(layer, params, url=ARCGIS_URL):
    # POST: las listas de códigos u objectIds no caben en la URL de un GET. La conexión a veces
    # se corta (servidor o wifi; también a mitad de una respuesta): se reintenta con espera creciente
    for intento in range(1, RETRIES + 1):
        try:
            r = session.post(url.format(layer=layer), data={**params, 'f': 'json'}, timeout=180)
            r.raise_for_status()
            data = r.json()
            break
        except (requests.RequestException, ValueError) as e:
            if intento == RETRIES:
                raise
            print(f"   ! {type(e).__name__}; reintento {intento} de {RETRIES - 1} en {RETRY_WAIT * intento} s")
            time.sleep(RETRY_WAIT * intento)
    if 'error' in data:
        raise RuntimeError(data['error'])
    return data


def _round(coords):
    return [[round(x, 6), round(y, 6)] for x, y, *_ in coords]


def esri_to_geojson(geom):
    """paths → LineString/MultiLineString; points → Point/MultiPoint."""
    if not geom:
        return None
    if geom.get('paths'):
        paths = [_round(p) for p in geom['paths'] if len(p) >= 2]
        if not paths:
            return None
        return ({'type': 'LineString', 'coordinates': paths[0]} if len(paths) == 1
                else {'type': 'MultiLineString', 'coordinates': paths})
    pts = geom.get('points') or ([[geom['x'], geom['y']]] if 'x' in geom else [])
    if not pts:
        return None
    pts = _round(pts)
    return ({'type': 'Point', 'coordinates': pts[0]} if len(pts) == 1
            else {'type': 'MultiPoint', 'coordinates': pts})


def dashboard_projects():
    """BIP → nombre de los proyectos del dashboard (vacío si aún no hay mop_data.js)."""
    if not os.path.exists(MOP_DATA_JS):
        return {}
    text = open(MOP_DATA_JS, encoding='utf-8').read()
    data = json.loads(text[text.index('{'):text.rstrip().rstrip(';').rindex('}') + 1])
    return {p['bip']: p.get('nombre', '') for p in data.get('projects', [])}


def arcgis_cod_to_bip():
    """CODPROYECTO → COD_BIP de la capa de puntos (la única que trae el BIP)."""
    layer = LAYERS['point'][0]
    ids = _query(layer, {'where': ARCGIS_FILTER, 'returnIdsOnly': 'true'}).get('objectIds') or []
    out = {}
    for i in range(0, len(ids), IDS_PER_QUERY):
        data = _query(layer, {
            'objectIds': ','.join(map(str, ids[i:i + IDS_PER_QUERY])),
            'outFields': 'CODPROYECTO,COD_BIP', 'returnGeometry': 'false',
        })
        for f in data.get('features', []):
            a = f['attributes']
            bip = (a.get('COD_BIP') or '').strip()
            if bip:
                out.setdefault(mop_id(a.get('CODPROYECTO')), bip)
    return out


def download_layer(layer, cods, names, bips):
    numeric = sorted({int(c) for c in cods if c.isdigit()})
    object_ids = []
    for i in range(0, len(numeric), CODES_PER_QUERY):
        chunk = numeric[i:i + CODES_PER_QUERY]
        data = _query(layer, {
            'where': f"{ARCGIS_FILTER} AND CODPROYECTO IN ({','.join(map(str, chunk))})",
            'returnIdsOnly': 'true',
        })
        object_ids += data.get('objectIds') or []

    features = []
    for i in range(0, len(object_ids), IDS_PER_QUERY):
        data = _query(layer, {
            'objectIds': ','.join(map(str, object_ids[i:i + IDS_PER_QUERY])),
            'outFields': 'OBJECTID,ID_IDE,CODPROYECTO,FECHA_ACTUALIZACION',
            'returnGeometry': 'true', 'outSR': 4326,
        })
        for f in data.get('features', []):
            geom = esri_to_geojson(f.get('geometry'))
            if not geom:
                continue
            a = f['attributes']
            cod = mop_id(a.get('CODPROYECTO'))
            fecha = a.get('FECHA_ACTUALIZACION')
            features.append({
                'type': 'Feature',
                'geometry': geom,
                'properties': {
                    'COD': cod,
                    'BIP': bips.get(cod, ''),
                    'NOMBRE': names.get(cod, ''),
                    'FUENTE': ARCGIS_SOURCE,
                    'ID_IDE': _clean(a.get('ID_IDE')),
                    'FECHA_ACTUALIZACION': (datetime.fromtimestamp(fecha / 1000, tz=timezone.utc).date().isoformat()
                                            if fecha else ''),
                },
            })
    features.sort(key=lambda f: (f['properties']['COD'], f['properties']['ID_IDE']))
    return features


def descargar_contratos():
    """Geometrías SAFI de los contratos del Excel del mes → Contratos_SAFI.json
    (propiedades COD_CONTRATO y FECHA_EDICION; arriba, el mes del Excel con que se pidió)."""
    with open(MOP_CONTRATOS_JS, encoding='utf-8') as f:
        text = f.read()
    data = json.loads(text[text.index('{'):text.rstrip().rstrip(';').rindex('}') + 1])
    cods = sorted({c['cod'] for c in data['contratos'] if c.get('cod')})
    print(f"-> {len(cods)} contratos en el Excel de {data['label']}")
    parcial = {}
    if os.path.exists(SAFI_PARCIAL):
        with open(SAFI_PARCIAL, encoding='utf-8') as f:
            for line in f:
                try:
                    row = json.loads(line)
                    parcial[row['tanda']] = row['features']
                except ValueError:
                    pass        # última línea a medio escribir
        print(f"-> Se retoma una descarga cortada: {len(parcial)} tandas ya descargadas")
    log = open(SAFI_PARCIAL, 'a', encoding='utf-8')
    features, con_geo = [], {}
    for kind, layer in (('line', 0), ('point', 1)):
        object_ids = []
        for i in range(0, len(cods), 500):
            res = _query(layer, {'where': f"{SAFI_FILTER} AND CODCONTRATO IN ({','.join(map(str, cods[i:i + 500]))})",
                                 'returnIdsOnly': 'true'}, SAFI_URL)
            object_ids += res.get('objectIds') or []
        object_ids.sort()
        n = 0
        tandas = range(0, len(object_ids), IDS_PER_QUERY)
        for t, i in enumerate(tandas, 1):
            ids = ','.join(map(str, object_ids[i:i + IDS_PER_QUERY]))
            tanda = f'{layer}:{ids}'
            if tanda not in parcial:
                res = _query(layer, {'objectIds': ids, 'outFields': 'OBJECTID,CODCONTRATO,last_edited_date,created_date',
                                     'returnGeometry': 'true', 'outSR': 4326,
                                     'maxAllowableOffset': SAFI_MAX_OFFSET_DEG}, SAFI_URL)
                parcial[tanda] = res.get('features', [])
                log.write(json.dumps({'tanda': tanda, 'features': parcial[tanda]}, separators=(',', ':')) + '\n')
                log.flush()
            if t % 20 == 0 or t == len(tandas):
                print(f"   {kind}: tanda {t} de {len(tandas)}")
            for ft in parcial[tanda]:
                geom = esri_to_geojson(ft.get('geometry'))
                a = ft['attributes']
                if not geom or not a.get('CODCONTRATO'):
                    continue
                fecha = a.get('last_edited_date') or a.get('created_date')
                features.append({'type': 'Feature', 'geometry': geom, 'properties': {
                    'COD_CONTRATO': int(a['CODCONTRATO']), 'OBJECTID': a['OBJECTID'],
                    'FECHA_EDICION': datetime.fromtimestamp(fecha / 1000, tz=timezone.utc).date().isoformat() if fecha else '',
                }})
                con_geo.setdefault(kind, set()).add(int(a['CODCONTRATO']))
                n += 1
        print(f"-> {kind}: {n} geometrías de {len(con_geo.get(kind, ()))} contratos")
    log.close()
    features.sort(key=lambda ft: (ft['properties']['COD_CONTRATO'], ft['geometry']['type'], ft['properties']['OBJECTID']))
    with open(SAFI_JSON, 'w', encoding='utf-8') as f:
        f.write(json.dumps({'type': 'FeatureCollection', 'excel': {'anio': data['anio'], 'mes': data['mes'], 'label': data['label']}},
                           ensure_ascii=False)[:-1] + ', "features": [\n')
        f.write(',\n'.join(json.dumps(ft, ensure_ascii=False, separators=(',', ':')) for ft in features))
        f.write('\n]}\n')
    os.remove(SAFI_PARCIAL)
    todos = set().union(*con_geo.values()) if con_geo else set()
    print(f"OK {os.path.relpath(SAFI_JSON, BASE_DIR)}: {len(features)} geometrías de {len(todos)} de los {len(cods)} contratos "
          f"({os.path.getsize(SAFI_JSON) / 1024 / 1024:.1f} MB)")


def load_manual(path):
    """Shapes que no vienen de ArcGIS (dibujados a mano): se conservan."""
    if not os.path.exists(path):
        return []
    with open(path, encoding='utf-8') as f:
        fc = json.load(f)
    return [ft for ft in fc.get('features', [])
            if (ft.get('properties') or {}).get('FUENTE') != ARCGIS_SOURCE]


def descargar():
    os.makedirs(MOP_MAPS_DIR, exist_ok=True)
    df = pd.read_excel(EXCEL_PATH, sheet_name='Base MOP')
    base_cods = [mop_id(v) for v in df['CODIGO PROYECTO MOP']]
    names = dict(zip(base_cods, df['NOMBRE'].fillna('').astype(str)))
    bips = {c: str(b).strip() for c, b in zip(base_cods, df['CODIGO BIP']) if pd.notna(b) and str(b).strip()}
    print(f"-> {len(base_cods)} proyectos en Base MOP")

    # Proyectos del dashboard que no están en Base MOP: su CODPROYECTO sale del COD_BIP de ArcGIS
    dashboard = dashboard_projects()
    # (también otros CODPROYECTO de un BIP que sí está en Base MOP: el ETL junta las geometrías por BIP)
    extra = {cod: bip for cod, bip in arcgis_cod_to_bip().items() if bip in dashboard and cod not in bips}
    for cod, bip in extra.items():
        bips[cod] = bip
        names[cod] = dashboard[bip]
    cods = base_cods + sorted(extra)
    print(f"-> {len(extra)} proyectos más del dashboard (mop_data.js) por el COD_BIP de ArcGIS")

    with_geo = {}
    for kind, (layer, path) in LAYERS.items():
        manual = load_manual(path)
        arcgis = download_layer(layer, cods, names, bips)
        fc = {'type': 'FeatureCollection', 'features': arcgis + manual}
        with open(path, 'w', encoding='utf-8') as f:
            f.write('{"type":"FeatureCollection", "features": [\n')
            f.write(',\n'.join(json.dumps(ft, ensure_ascii=False, separators=(',', ':')) for ft in fc['features']))
            f.write('\n]}\n')
        layer_cods = {mop_id((ft.get('properties') or {}).get('COD')) for ft in fc['features']}
        with_geo[kind] = layer_cods
        size_mb = os.path.getsize(path) / 1024 / 1024
        print(f"OK {os.path.relpath(path, BASE_DIR)}: {len(arcgis)} shapes de ArcGIS + {len(manual)} manuales, "
              f"{len(layer_cods)} proyectos ({size_mb:.1f} MB)")

    known = set(cods)
    all_geo = with_geo['line'] | with_geo['point']
    print(f"Proyectos con geometría: {len(all_geo & known)} (línea {len(with_geo['line'] & known)}, "
          f"punto {len(with_geo['point'] & known)}); sin geometría: {len(known - all_geo)}")
    orphan = sorted(all_geo - known)
    print(f"Shapes con COD sin fila en Base MOP ni BIP del dashboard: {len(orphan)} {orphan[:20]}")

