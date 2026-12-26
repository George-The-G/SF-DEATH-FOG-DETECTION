import re,shutil,subprocess,os
S='/tmp/sp/src2';D='/tmp/sp/web'
shutil.copytree('/tmp/sp/page',S)
p=S+'/game/wire.js';s=open(p).read()
names=sorted(set(re.findall(r"'(\./(?:stubs|world|sim|traffic|npc|render|ui|audio|modes)/[\w]+\.js)'",s)))
s=s.replace('import(p.real)','LOAD[p.real]()').replace('import(p.stub)','LOAD[p.stub]()').replace('MODES.map((m) => import(m))','MODES.map((m) => LOAD[m]())')
s+='\nconst LOAD = {'+','.join(f"'{n}': () => import('{n}')" for n in names)+'};\n'
open(p,'w').write(s)
subprocess.run(['/tmp/sp/tool/node_modules/.bin/esbuild','app.js','--bundle','--format=esm','--external:three','--external:three/*','--log-level=error','--allow-overwrite','--outfile='+D+'/code/app.js'],cwd=S,check=True)
for a,b in (('ui/menus.css','code/ui/menus.css'),('beta_ui.css','code/beta_ui.css')):
    os.makedirs(os.path.dirname(f'{D}/{b}'),exist_ok=True);shutil.copy(f'{S}/{a}',f'{D}/{b}')
