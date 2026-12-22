"""Read only local inference listeners owned by the current user."""
import json, os, sys, subprocess, platform, re, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

def smi(query):
    try:
        p=subprocess.run(["nvidia-smi","--query-"+query,"--format=csv,noheader,nounits"],capture_output=True,text=True,timeout=3,check=True)
        return p.stdout.splitlines()
    except (OSError,subprocess.SubprocessError):
        return []

def machine():
    cpu=Path("/proc/cpuinfo").read_text()
    match=re.search(r"model name\s*:\s*(.+)",cpu)
    return dict(cpu=match[1] if match else platform.machine(),os=platform.freedesktop_os_release().get("PRETTY_NAME","Linux"),
        ram=os.sysconf('SC_PAGE_SIZE')*os.sysconf('SC_PHYS_PAGES'),
        cards=smi("gpu=index,uuid,name,memory.total,driver_version"),
        busy=smi("compute-apps=pid,gpu_uuid"),perf=dict(threads=os.cpu_count(),cores=len(set(re.findall(r'core id\s*:\s*(\d+)',cpu))) or None,
        links=smi("gpu=index,pcie.link.gen.current,pcie.link.width.current")))
ALLOWED = set("--model --model-path --model-dir --alias --served-model-name --gpu --device --main-gpu --ctx-size --max-context --max-model-len --context-length --kv --kv-cache-dtype --cache-type-k --cache-type-v --spec --spec-type --draft --drafter --draft-model --model-draft --mtp --draft-max --spec-draft-n-max --spec-draft-model -m -a -c -ctk -ctv -dev -mg -md".split())

def inventory():
    sockets={}
    for proto in ('tcp','tcp6'):
        try: lines=Path('/proc/net',proto).read_text().splitlines()[1:]
        except OSError: continue
        for line in lines:
            row=line.split()
            if row[3]!='0A' or int(row[7])!=os.getuid():continue
            host,port=row[1].split(':')
            if host not in ('0100007F','00000000','0'*32,'0'*24+'01000000'):continue
            sockets['socket:['+row[9]+']']=(int(port,16),'[::1]' if proto=='tcp6' else '127.0.0.1')
    apps={}
    for proc in Path('/proc').glob('[0-9]*'):
        try:
            if proc.stat().st_uid!=os.getuid():continue
            argv=proc.joinpath('cmdline').read_bytes().decode(errors='replace').strip(chr(0)).split(chr(0))
            exe=Path(argv[0]).name.lower()
            native=re.match(r'^(ogre|basalt|llama-server|llamafile|koboldcpp|ollama|lms|lm studio|llama-box|vllm|sglang|local-?ai|ik_llama-server|tabbyapi|unsloth)([-_.].*)?$',exe)
            if not native and not (exe.startswith('python') and re.search(r'vllm|sglang|basalt|llama_cpp|ogre|rit_server|mlx_lm|tabbyapi|unsloth|text-generation-webui',' '.join(argv),re.I)):continue
            flags={}
            for i,arg in enumerate(argv):
                k,sep,v=arg.partition('=')
                if k in ALLOWED:
                    value = v if sep else (argv[i+1] if i+1<len(argv) else '')
                    if value and not value.startswith('-'): flags[k]=value
                    elif k=='--mtp': flags[k]='on'
            for field in ('-m','--model','--model-path','--model-dir'):
                if field in flags and not Path(flags[field]).is_absolute():
                    candidate = (proc / 'cwd' / flags[field]).resolve()
                    if candidate.exists(): flags[field]=str(candidate)
            for fd in proc.joinpath('fd').iterdir():
                addr=sockets.get(os.readlink(fd))
                if addr:apps[addr]=dict(pid=int(proc.name),name=exe,flags=flags,bin=os.readlink(proc/'exe') if native else '',listener=True)
        except (OSError,ValueError):continue
    if not apps: return apps
    cards = {}
    for line in smi("gpu=uuid,index"):
        uuid, _, index = line.partition(',')
        if index.strip().isdigit(): cards[uuid.strip()]=int(index)
    by_pid = {}
    for line in smi("compute-apps=pid,gpu_uuid"):
        pid, _, uuid = line.partition(',')
        pid = pid.strip()
        if not pid.isdigit() or uuid.strip() not in cards: continue
        owners = [int(pid)]
        try:
            status = (Path("/proc") / pid / "status").read_text()
            owners.append(int(re.search(r"PPid:\s*(\d+)", status)[1]))
        except (OSError, TypeError, ValueError): pass
        for owner in owners: by_pid.setdefault(owner,set()).add(cards[uuid.strip()])
    for app in apps.values(): app["gpu"]=sorted(by_pid.get(app["pid"],()))
    return apps

class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):return None

def models(item):
    (port,host),app=item
    base=dict(app=app['name'],url=f'http://{host}:{port}/v1',auth=False,model='',gpu=app.get('gpu',[]))
    try:
        client=urllib.request.build_opener(Direct(),urllib.request.ProxyHandler({}))
        with client.open(base['url']+'/models',timeout=2) as res:
            data=json.loads(res.read(4194304))['data']
        if not isinstance(data,list):return []
        rows=[]
        for m in data:
            if not isinstance(m,dict) or not isinstance(m.get('id'),str) or not m['id'] or re.search(r'[\x00-\x1f]',m['id']):continue
            basalt=m.get('basalt') or {}
            gpu=set(base['gpu'])
            gpu.update(n for n in (basalt.get('gpu_ids') or []) if isinstance(n,int))
            rows.append(dict(base,model=m['id'],context=m.get('context_length'),gpu=sorted(gpu),
                             slots=basalt.get('slots'),vision='image' in ((m.get('architecture') or {}).get('input_modalities') or [])))
        return rows or [base]
    except urllib.error.HTTPError as e:
        if e.code in (401,403):return [dict(base,auth=True)]
    except (OSError,ValueError,KeyError,TypeError,AttributeError):pass
    return []

arg=sys.argv[1]
if arg=='models':
    with ThreadPoolExecutor(max_workers=8) as pool:
        print(json.dumps([row for result in pool.map(models,inventory().items()) for row in result]))
elif arg=='hardware':
    hw = machine()
    public = {k: hw[k] for k in ('cpu', 'os', 'ram')}
    public['gpu'] = smi("gpu=name,memory.total,driver_version,pcie.link.gen.current,pcie.link.width.current")
    print(json.dumps(public))
else:
    print(json.dumps(dict(machine(),apps=[v for (p,h),v in inventory().items() if p==int(arg)])))

