#!/usr/bin/env python3
"""Assemble site/index.html : modèle + sites + prévision + module soaring.js + CSS Leaflet."""
import json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
js = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
css = re.sub(r'url\([^)]*\)', 'none', (root / 'site/leaflet.css').read_text())
tpl = (root / 'site/tpl.html').read_text(encoding='utf8')
html = (tpl.replace('/*LEAFLET_CSS*/', css)
           .replace('/*SOARING_JS*/', (root / 'src/soaring.js').read_text(encoding='utf8'))
           .replace('/*DATA*/', js(json.loads((root / 'data/sites.json').read_text(encoding='utf8'))))
           .replace('/*FORECAST*/', js(json.loads((root / 'data/forecast.json').read_text()))))
(root / 'site/index.html').write_text(html, encoding='utf8')
print('site/index.html', len(html) // 1024, 'Ko')
