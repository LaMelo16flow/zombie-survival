# Builds the Windows app:  python3 tools/build-windows.py   ->  dist/DeadGround-<version>-windows.zip
# Unzip it on Windows and run DeadGround.exe. Saves stay on that computer (%APPDATA%\Dead Ground).
# Needs Node.js. The first run downloads @electron/packager and Electron into dist/winbuild (about 100 MB).
import json, os, re, shutil, subprocess, zipfile

ELECTRON = '45.6.1'   # Electron release the app ships with

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
ver = re.search(r"VERSION = '([^']+)'", open('js/state.js').read()).group(1)
subprocess.run(['python3', 'tools-make-sw.py'], check=True)

work = 'dist/winbuild'
src = f'{work}/app'
shutil.rmtree(src, ignore_errors=True)
os.makedirs(src)
for f in ('main.js', 'package.json'):
    shutil.copy(f'tools/windows/{f}', src)
pkg = json.load(open(f'{src}/package.json'))
pkg['version'] = ver + '.0' * (2 - ver.count('.'))          # Electron wants x.y.z
json.dump(pkg, open(f'{src}/package.json', 'w'), indent=2)
os.makedirs(f'{src}/game')
for f in ('index.html', 'manifest.webmanifest'):
    shutil.copy(f, f'{src}/game')
for d in ('css', 'js', 'lib', 'icons', 'audio', 'assets'):
    if os.path.isdir(d): shutil.copytree(d, f'{src}/game/{d}')

if not os.path.exists(f'{work}/node_modules/.bin/electron-packager'):
    subprocess.run(['npm', 'install', '--prefix', work, '--no-save', '@electron/packager@18'], check=True)
out = f'{work}/out'
shutil.rmtree(out, ignore_errors=True)
subprocess.run([f'{work}/node_modules/.bin/electron-packager', src, 'DeadGround', '--platform=win32', '--arch=x64',
                f'--out={out}', f'--electron-version={ELECTRON}', '--asar', '--overwrite', '--app-copyright=LaMelo16flow'], check=True)
folder = f'{out}/DeadGround-win32-x64'
zipname = f'dist/DeadGround-{ver}-windows.zip'
with zipfile.ZipFile(zipname, 'w', zipfile.ZIP_DEFLATED) as z:
    for dp, _, fs in os.walk(folder):
        for f in fs:
            p = os.path.join(dp, f)
            z.write(p, os.path.join('DeadGround', os.path.relpath(p, folder)))
print(f'{zipname}: {os.path.getsize(zipname) / 1e6:.0f} MB')
