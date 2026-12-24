"""Deployment rehearsal on a disposable Linux VM with no external accounts."""
from pathlib import Path
import base64, json, secrets, subprocess, time, urllib.request, urllib.error, http.cookiejar

base = "http://localhost:3000"
client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(path, inp):
    rpc = not path.startswith("/")
    url = base + ("/api/trpc/" + path if rpc else path)
    data = json.dumps({"json":inp} if rpc else inp).encode()
    try:
        with client.open(urllib.request.Request(url, data, headers={"Content-Type":"application/json","Origin":base}), timeout=45) as res:
            obj=json.load(res)
    except urllib.error.HTTPError as ex:
        obj=json.loads(ex.read())
        message=obj.get("error",{}).get("json",{}).get("message") or obj.get("message","")
        print(path, ex.code, message[:250] if rpc else "Dokploy sign-up failed")
        raise SystemExit(1)
    print("OK",path,flush=True)
    return obj["result"]["data"]["json"] if rpc else obj

def docker(*args, data=None):
    return subprocess.check_output(["docker",*args],input=data,text=True).strip()

call("/api/auth/sign-up/email",{"name":"Trial","lastName":"Operator","email":"trial@example.org","password":secrets.token_urlsafe(28)})
project=call("project.create",{"name":"trial","description":"MASHINA template check"})
compose=call("compose.create",{"name":"mashina","appName":"mashina","description":"MASHINA template check","composeType":"docker-compose","sourceType":"raw","environmentId":project["environment"]["environmentId"]})
bp=Path("catalog/blueprints/mashina")
fields={"compose":(bp/"docker-compose.yml").read_text(),"config":(bp/"template.toml").read_text()}
request={"base64":base64.b64encode(json.dumps(fields,indent=2).encode()).decode(),"composeId":compose["composeId"]}
preview=call("compose.processTemplate",request)
assert preview["template"]["domains"][0]["port"]==8000
assert preview["template"]["domains"][0]["serviceName"]=="mashina"
call("compose.import",request)
call("compose.deploy",{"composeId":compose["composeId"]})
for _ in range(75):
    cid=docker("ps","-q","--filter","label=com.docker.compose.service=mashina","--filter","health=healthy")
    if cid: break
    time.sleep(2)
else:
    print(docker("ps","-a","--format","{{.Names}} {{.Status}}"))
    raise SystemExit("No healthy MASHINA container")
origin=docker("exec",cid,"printenv","MASHINA_ORIGIN")
assert origin.startswith("http://") and "$" not in origin
headers={"Host":origin[7:],"Origin":origin,"Content-Type":"application/json"}
for _ in range(20):
    try:
        with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1/api/v1/health",headers=headers),timeout=4) as res:
            assert res.status==200
            break
    except OSError:
        time.sleep(2)
else:
    raise SystemExit("Traefik did not serve health endpoint")
password=secrets.token_urlsafe(24)
docker("exec","-i",cid,"/app/.venv/bin/python","-m","backend.cli","create-admin",data=f"trial\n{password}\n{password}\n")
for i in range(2):
    if i: docker("restart",cid)
    for _ in range(30):
        try:
            with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1/api/v1/login",json.dumps({"username":"trial","password":password}).encode(),headers=headers),timeout=5) as r:
                assert r.status==200 and r.headers.get("Set-Cookie")
                break
        except OSError:
            time.sleep(2)
    else: raise SystemExit("Sign-in failed")
    print("Local Traefik sign-in verified",i+1,flush=True)
