import os,shutil,json,subprocess
S='/tmp/sp/page';D='/tmp/sp/web' # D is new: only what the test needs is copied into it
assert not os.path.exists(D)
sky=json.load(open(S+'/live_beta/sky/index.json'));keep=sky['frames'][::16]+[sky['frames'][-1]];names={f['file'].split('/')[-1] for f in keep}
for r,_,fs in os.walk(S):
    for f in fs:
        p=os.path.relpath(os.path.join(r,f),S)
        if f.endswith(('.js','.html')) or p in('play/notes.json','lasercity/about.json'): continue
        if p.startswith('live_beta/sky/') and f not in names: continue
        os.makedirs(os.path.dirname(f'{D}/{p}'),exist_ok=True);shutil.copy(f'{S}/{p}',f'{D}/{p}')
sky['frames']=keep;os.makedirs(D+'/live_beta/sky',exist_ok=True);json.dump(sky,open(D+'/live_beta/sky/index.json','w'))
h=open(S+'/index.html').read();a='<script type="module" src="app.js"></script>';b='<script type="module" src="about.js"></script>';assert a in h and b in h
open(D+'/index.html','w').write(h.replace(a,'<script type="module" src="code/app.js"></script>').replace(b,''))
subprocess.run(['/tmp/sp/tool/node_modules/.bin/esbuild','app.js','--bundle','--format=esm','--external:three','--external:three/*','--log-level=error','--outfile='+D+'/code/app.js'],cwd=S,check=True)
