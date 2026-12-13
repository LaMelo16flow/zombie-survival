# Regenerates sw.js with the list of every game file. Run after adding files:  python3 tools-make-sw.py
import os, re, hashlib
ver = re.search(r"VERSION = '([^']+)'", open('js/state.js').read()).group(1)
files = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css', 'css/ui-v3.css', 'audio/voice/manifest.json']   # voice clips are cached as they play
for d in ['js', 'lib', 'icons', 'assets/models', 'assets/fonts']:
    if os.path.isdir(d): files += sorted(f'{d}/{f}' for f in os.listdir(d))
# the cache name carries a hash of every file, so any change makes browsers drop the old copy (same version number or not)
h = hashlib.sha1()
for f in files[1:]:
    if os.path.isfile(f): h.update(open(f, 'rb').read())
ver = f'{ver}-{h.hexdigest()[:8]}'
tpl = open('sw.template.js').read()
open('sw.js', 'w').write(tpl.replace('__VERSION__', ver).replace('__FILES__', ',\n  '.join(repr(f) for f in files)))
print('sw.js written for', ver, len(files), 'files')
