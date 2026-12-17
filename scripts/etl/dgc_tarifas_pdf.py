"""Lee las tablas de tarifas de la DGC (PDF "PEAJES TARIFAS <año>" de una página,
con celdas dibujadas). No es un paso del ETL: es la herramienta que arma el
borrador de cada tabla (montos exactos del texto del PDF, con su fila, columna y
sección) para revisarlo y pasarlo a Bases de dato/DGC/Tarifas/<año>/tarifas_<año>.json,
que es lo que lee el paso dgc_tarifas.py. Ver "Tarifas de peaje" en CLAUDE.md
(sección 7, DGC).

Trabaja con líneas de texto y sus posiciones:
- monto: línea que es solo un número (con o sin $);
- franja de la fila: la figura rellena más chica que contiene al monto (celda o
  fila completa) o, si no hay, la línea misma con un margen;
- fila: textos a la izquierda del monto dentro de su franja;
- sección: título de la tabla sobre el monto (texto fuera de las filas y de las
  columnas de montos, o franja de título de ancho casi completo);
- encabezado: textos entre la sección y el monto que caen sobre su columna.
"""
import re
import fitz

MONTO_RE = re.compile(r'^\$?\d{1,3}(?:\.\d{3})+(?:,\d+)?$|^\$?\d+(?:,\d+)?$')
TITULO_RE = re.compile(r'PEAJES\s+TARIFAS\s*(\d{4})\s*/\s*(.+)', re.I)


def _lineas(page):
    out = []
    for b in page.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            txt = ' '.join(''.join(s['text'] for s in l['spans']).split())
            if txt:
                sp = [s for s in l['spans'] if s['text'].strip()]
                out.append({'bb': fitz.Rect(l['bbox']), 'txt': txt,
                            'monto': bool(MONTO_RE.match(txt.replace(' ', ''))),
                            'tam': round(max(s['size'] for s in sp), 1),
                            'negrita': any((s['flags'] & 16) or 'bold' in s['font'].lower() for s in sp)})
    return out


def _rects(page):
    out = []
    for d in page.get_drawings():
        r = d.get('rect')
        if r is not None and d.get('fill') and r.width > 8 and r.height > 6:
            out.append(fitz.Rect(r))
    return out


def _sol(a0, a1, b0, b1):
    return max(0.0, min(a1, b1) - max(a0, b0))


def leer(path):
    page = fitz.open(path)[0]
    W = page.rect.width
    L = _lineas(page)
    R = _rects(page)
    anio = tipo = None
    tope = 0.0
    tit = next((l for l in L if TITULO_RE.search(l['txt'])), None)
    if tit:
        m = TITULO_RE.search(tit['txt'])
        anio, tipo = int(m.group(1)), m.group(2).strip()
        if tit['bb'].y1 < page.rect.height / 3:      # título arriba: lo de encima no es tabla
            tope = tit['bb'].y1
            # nombre de la concesión, justo bajo el título
            bajo = [l for l in L if not l['monto'] and 0 <= l['bb'].y0 - tit['bb'].y1 <= 30]
            if bajo:
                tope = max(l['bb'].y1 for l in bajo)
    excl = {id(tit)} if tit else set()
    # "$" suelto con el número en otra línea a su derecha (misma altura): se juntan
    for s in [l for l in L if l['txt'] == '$']:
        cy = (s['bb'].y0 + s['bb'].y1) / 2
        nums = [l for l in L if l is not s and MONTO_RE.match(l['txt'].replace(' ', ''))
                and abs((l['bb'].y0 + l['bb'].y1) / 2 - cy) < 4 and 0 <= l['bb'].x0 - s['bb'].x1 < 25]
        if nums:
            n = min(nums, key=lambda l: l['bb'].x0)
            n['txt'] = '$' + n['txt'].lstrip('$')
            n['bb'] = fitz.Rect(s['bb'].x0, min(s['bb'].y0, n['bb'].y0), n['bb'].x1, max(s['bb'].y1, n['bb'].y1))
            n['monto'] = True
            excl.add(id(s))
    L = [l for l in L if id(l) not in excl or l is tit]
    # Si la tabla escribe sus tarifas con "$", los números sin "$" (largo del
    # tramo en km, n.º de pórtico) no son tarifas: pasan a ser texto
    if sum(1 for l in L if l['monto'] and '$' in l['txt']) >= 5:
        for l in L:
            if l['monto'] and '$' not in l['txt']:
                l['monto'] = False
    M = [l for l in L if l['monto'] and l['bb'].y0 >= tope]
    # Un guion solo ("–") es una celda sin tarifa, no texto de la tabla
    T = [l for l in L if not l['monto'] and id(l) not in excl and l['bb'].y0 >= tope
         and l['txt'] not in ('-', '–', '—', '$')]   # "$" suelto: defecto del PDF (ej. Red Vial 2024)

    def franja(a):
        c = fitz.Point((a['bb'].x0 + a['bb'].x1) / 2, (a['bb'].y0 + a['bb'].y1) / 2)
        cand = [r for r in R if r.contains(c) and r.height < 6 * a['bb'].height and r.width < W * 0.99]
        if cand:
            r = min(cand, key=lambda r: r.height * r.width)
            return r.y0, r.y1
        return a['bb'].y0 - 4, a['bb'].y1 + 4

    for a in M:
        a['y0'], a['y1'] = franja(a)

    def en_fila(t):
        cy = (t['bb'].y0 + t['bb'].y1) / 2
        return any(a['y0'] - 1 <= cy <= a['y1'] + 1 and t['bb'].x1 <= a['bb'].x0 + 2 for a in M)

    def sobre_columna(t):
        return any(_sol(t['bb'].x0, t['bb'].x1, a['bb'].x0 - 12, a['bb'].x1 + 12) > 0 for a in M)

    def es_banda(t):
        """Línea sola en una franja de casi todo el ancho (título de tabla centrado)."""
        c = fitz.Point((t['bb'].x0 + t['bb'].x1) / 2, (t['bb'].y0 + t['bb'].y1) / 2)
        for r in R:
            if r.contains(c) and r.width > 0.6 * W and r.height < 4 * t['bb'].height:
                otras = [o for o in T if o is not t and r.contains(fitz.Point((o['bb'].x0 + o['bb'].x1) / 2,
                                                                                (o['bb'].y0 + o['bb'].y1) / 2))]
                if not otras:
                    return True
        return False

    for t in T:
        t['fila'] = en_fila(t)
        t['sigue'] = None
    # Etiquetas de varias líneas que se salen de la franja de su fila: una línea
    # pegada (a menos de 4 px), alineada a la izquierda y con la misma letra
    # (tamaño y negrita) que una etiqueta es su continuación; se une a la más
    # cercana (a la de abajo si empatan). Un título de tabla (otra letra) no.
    def hueco(t, f):
        if f['bb'].y0 >= t['bb'].y1:
            return f['bb'].y0 - t['bb'].y1, 0      # f abajo: preferida si empata
        return t['bb'].y0 - f['bb'].y1, 1

    cambio = True
    while cambio:
        cambio = False
        for t in T:
            if t['fila']:
                continue
            # Mayúscula inicial: comienzo de una etiqueta (va con la de abajo);
            # minúscula: continuación de la de arriba
            c0 = t['txt'][0]
            lado = 0 if c0.isupper() else 1 if c0.islower() else None
            cand = [f for f in T if f['fila'] and abs(t['bb'].x0 - f['bb'].x0) < 5
                    and abs(t['tam'] - f['tam']) < 0.6 and t['negrita'] == f['negrita']
                    and 0 <= hueco(t, f)[0] <= 4 and (lado is None or hueco(t, f)[1] == lado)]
            if cand:
                t['fila'], t['sigue'], cambio = True, min(cand, key=lambda f: hueco(t, f)), True
    for t in T:
        t['banda'] = (not t['fila']) and es_banda(t)
        t['seccion'] = (not t['fila']) and (t['banda'] or not sobre_columna(t))

    def raiz(t):
        while t['sigue'] is not None:
            t = t['sigue']
        return t

    filas = []
    for a in M:
        bb = a['bb']
        base = [t for t in T if t['fila'] and t['sigue'] is None and t['bb'].x1 <= bb.x0 + 2
                and a['y0'] - 1 <= (t['bb'].y0 + t['bb'].y1) / 2 <= a['y1'] + 1]
        ids = {id(t) for t in base}
        etiqueta = base + [t for t in T if t['sigue'] is not None and id(raiz(t)) in ids]
        fila = ' '.join(t['txt'] for t in sorted(etiqueta, key=lambda t: (round(t['bb'].x0 / 40), t['bb'].y0)))
        secs = [t for t in T if t['seccion'] and t['bb'].y1 <= a['y0'] + 2]
        sec = max(secs, key=lambda t: t['bb'].y1) if secs else None
        # Si la sección es de varias líneas (o banda + nombre), juntar las contiguas
        if sec:
            grupo = [t for t in secs if abs(t['bb'].y0 - sec['bb'].y0) < 3 or
                     (0 <= sec['bb'].y0 - t['bb'].y1 < 6)]
            seccion = ' '.join(t['txt'] for t in sorted(grupo, key=lambda t: (t['bb'].y0, t['bb'].x0)))
            desde = min(t['bb'].y0 for t in grupo) - 12
        else:
            seccion, desde = '', tope
        # Encabezado de la columna: debe quedar encima del monto (solape de al
        # menos 30% del más angosto), no solo cerca: en tablas de columnas
        # angostas, con margen se colaba el nombre de la columna vecina
        enc = [t for t in T if not t['fila'] and not t['seccion'] and t['bb'].y0 >= desde
               and t['bb'].y1 <= a['y0'] + 2
               and _sol(t['bb'].x0, t['bb'].x1, bb.x0, bb.x1) > 0.3 * min(t['bb'].width, bb.width)]
        encabezado = ' '.join(t['txt'] for t in sorted(enc, key=lambda t: (t['bb'].y0, t['bb'].x0)))
        filas.append({'anio_tabla': anio, 'tipo': tipo, 'seccion': seccion, 'encabezado': encabezado,
                      'fila': fila, 'valor_texto': a['txt'], 'x': bb.x0, 'y': bb.y0})
    filas.sort(key=lambda f: (f['y'], f['x']))
    return {'anio': anio, 'tipo': tipo, 'filas': filas}


def valor(txt):
    t = txt.replace('$', '').replace(' ', '')
    if ',' in t:
        return float(t.replace('.', '').replace(',', '.'))
    return int(t.replace('.', ''))
