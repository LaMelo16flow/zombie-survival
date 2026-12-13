#!/usr/bin/env python3
"""Cut the frames from tools/cinefilm.mjs into one film with its sound.
   python3 tools/cinefilm-mix.py <out.mp4> <film folder> [more film folders]
Several folders: runs that each filmed some of the scenes (in parallel); each scene is taken from the run that has its frames.
Each scene becomes its own H.264 file (short fade in/out to black inside it), the files are joined with the concat
demuxer, and the sound is laid under: the narration lines on the frames they started, the score cues (each plays until
the next cue), an ambience bed per scene, and a blade hit for every Burned that falls in a cut-scene."""
import json, os, subprocess, sys, random

out, srcs = sys.argv[1], sys.argv[2:]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
runs = [json.load(open(os.path.join(d, 'cues.json'))) for d in srcs]
FPS = runs[0].get('fps', 30)
AMB = {'prologue': 'amb_ruins_night_1', 'wake': 'amb_bunker_1', 'elias': 'amb_ruins_day_1', 'courtyard': 'amb_ruins_day_1', 'wreck': 'amb_ruins_day_1', 'glass': 'amb_ruins_day_1'}
run = lambda a: subprocess.run(a, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

scenes = []
for s0 in max(runs, key=lambda r: len(r['scenes']))['scenes']:   # film order; each scene from the run that filmed it, with that run's cues
    for r in runs:
        s = next((x for x in r['scenes'] if x['name'] == s0['name'] and x.get('dir')), None)
        if s: scenes.append(dict(s, cues=[c for c in r['cues'] if s['f0'] <= c['f'] < s['f0'] + s['frames']])); break
tmp = os.path.join(srcs[0], '_cut'); os.makedirs(tmp, exist_ok=True)
parts, t = [], 0.0
for s in scenes:
    n = len([f for f in os.listdir(s['dir']) if f.endswith('.jpg')]); d = n / FPS
    s['t'], s['dur'] = t, d; t += d
    part = os.path.join(tmp, s['name'] + '.mp4')
    if not os.path.exists(part):
        work = part[:-4] + '.tmp.mp4'
        run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-pattern_type', 'glob', '-i', os.path.join(s['dir'], '*.jpg'),
             '-vf', f'fade=in:st=0:d=0.35,fade=out:st={max(0, d - 0.4):.3f}:d=0.4,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-r', str(FPS), work])
        os.rename(work, part)
    parts.append(part)
total = t
with open(os.path.join(tmp, 'list.txt'), 'w') as f:
    for p in parts: f.write(f"file '{p}'\n")
video = os.path.join(tmp, 'video.mp4')
run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', os.path.join(tmp, 'list.txt'), '-c', 'copy', video])

# every cue at its time in the film (frames inside a filmed scene only)
cues = sorted(((s['t'] + (c['f'] - s['f0']) / FPS, c, s) for s in scenes for c in s['cues']), key=lambda x: x[0])
ins, mix = [], []
def add(path, start, vol=1.0, dur=None, fin=0.0, fout=0.0, loop=False):
    i = len(mix) + 1   # input 0 is the video
    ins.extend((['-stream_loop', '-1'] if loop else []) + ['-i', path])
    f = f'[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo'
    if dur is not None: f += f',atrim=0:{dur:.3f}'
    if fin: f += f',afade=in:st=0:d={fin}'
    if fout and dur: f += f',afade=out:st={max(0, dur - fout):.3f}:d={fout}'
    f += f',volume={vol},adelay={int(start * 1000)}|{int(start * 1000)}[a{i}]'
    mix.append(f)
music = [(0.0, 'theme')] + [(t, c['name']) for t, c, s in cues if c['kind'] == 'music']   # the title theme under the prologue
ded = []   # a cue the next one overrides at once, or the same piece again, changes nothing
for i, (st, name) in enumerate(music):
    if i + 1 < len(music) and music[i + 1][0] - st < 0.5: continue
    if ded and ded[-1][1] == name: continue
    ded.append((st, name))
music = ded
for i, (st, name) in enumerate(music):
    if not name: continue
    end = music[i + 1][0] if i + 1 < len(music) else total
    add(os.path.join(root, 'audio/music', name + '.ogg'), st, 0.42, max(0.5, end - st + 1.5), 2.0, 2.0)
for st, c, s in cues:
    if c['kind'] == 'voice': add(os.path.join(root, c['file']), st, 1.0)
    if c['kind'] == 'kill' and s['name'] == 'elias' and c['f'] > s['f0'] + 3: add(os.path.join(root, 'audio/sfx', f'hit_blade_{random.randint(1, 5)}.ogg'), st, 0.55)
for s in scenes:   # the ambience bed; the prologue's film runs on into the shelter, where the bunker takes over
    segs = [(s['t'], AMB.get(s['name'], 'amb_camp_1'))]
    wake = next((t for t, c, x in cues if x is s and c['kind'] == 'voice' and c['text'].startswith('Shelter 9')), None)
    if wake: segs.append((wake, 'amb_bunker_1'))
    for i, (st, a) in enumerate(segs):
        end = segs[i + 1][0] if i + 1 < len(segs) else s['t'] + s['dur']
        add(os.path.join(root, 'audio/sfx', a + '.ogg'), st, 0.32, max(0.1, end - st), 0.4, 0.5, loop=True)
graph = ';'.join(mix) + ';' + ''.join(f'[a{i + 1}]' for i in range(len(mix))) + f'amix=inputs={len(mix)}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,atrim=0:{total:.3f}[out]'
run(['ffmpeg', '-y', '-v', 'error', '-i', video] + ins + ['-filter_complex', graph, '-map', '0:v', '-map', '[out]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', out + '.tmp.mp4'])
os.rename(out + '.tmp.mp4', out)
print(f'{out}: {total:.1f} s, {len(scenes)} scenes')
