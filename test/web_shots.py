# Screenshots of the phone/browser page (phone 390x844 and desktop 1440x900) against a mock TV.
import subprocess, os, time, shutil, json, sys, urllib.request
from playwright.sync_api import sync_playwright
OUT=sys.argv[1] if len(sys.argv)>1 else 'test/shots/web'; os.makedirs(OUT, exist_ok=True)
D='/tmp/stweb'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D+'/data')
for f in ['cartoon.png','live.png']: shutil.copy('/tmp/stmock/'+f, D+'/'+f)
open(D+'/fg','w').write('netflix'); open(D+'/frame','w').write('cartoon')
env=dict(os.environ, ST_LUNA_SEND=os.path.abspath('test/mock-luna-send'), MOCK_DIR=D, ST_DATA_DIR=D+'/data', ST_PORT='47811', ST_WEB_PORT='47911',
         ST_TICK_MS='500', ST_CAPTURE_PATH=D+'/cap', ST_SAMPLE_SEC='1.5', ST_TIME_SCALE='20')
dm=subprocess.Popen(['node','app/daemon/daemon.js'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
time.sleep(1)
def post(path, body, port=47811, tok=None):
    req=urllib.request.Request(f'http://127.0.0.1:{port}/api{path}', data=json.dumps(body).encode(), headers={'Content-Type':'application/json', **({'X-Token':tok} if tok else {})})
    return json.loads(urllib.request.urlopen(req).read())
r=post('/setup', {'pin':'2468','config':{'intervalMin':30,'questionCount':3,'profiles':[{'id':'p1','name':'Mia','age':7,'level':0}]}})
post('/applog', {'entries':[{'t':int(time.time()*1000),'level':'info','msg':'route(start) -> pin'},{'t':int(time.time()*1000),'level':'warn','msg':'PalmSystem.activate not available (relaunch)'}]})
time.sleep(4)
errors=[]
BASE='http://127.0.0.1:47911/'
def shoot(p,name,full=False): p.wait_for_timeout(500); p.screenshot(path=f'{OUT}/{name}.png', full_page=full)
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'))
    for label,vp,mobile in [('phone',{'width':390,'height':844},True),('desktop',{'width':1440,'height':900},False)]:
        ctx=b.new_context(viewport=vp, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile)
        p=ctx.new_page(); p.on('pageerror', lambda e: errors.append(str(e))); p.on('console', lambda m: m.type=='error' and errors.append(m.text))
        p.goto(BASE); p.wait_for_timeout(800); shoot(p,f'{label}_01_login')
        for k in '24': p.keyboard.press(k)
        shoot(p,f'{label}_02_login_typing')
        for k in '68': p.keyboard.press(k)
        p.wait_for_timeout(1500); shoot(p,f'{label}_03_home', full=mobile)
        p.click('[data-tab=settings] >> visible=true'); shoot(p,f'{label}_04_settings', full=mobile)
        p.click('[data-tab=detect] >> visible=true'); shoot(p,f'{label}_05_detect', full=mobile)
        p.click('[data-tab=logs] >> visible=true'); p.wait_for_timeout(2500); shoot(p,f'{label}_06_logs')
        p.click('[data-tab=home] >> visible=true'); p.wait_for_timeout(300)
        p.click('button:has-text("Kids show")'); p.wait_for_timeout(3500); shoot(p,f'{label}_07_teaching')
        if mobile:
            p.click('[data-tab=settings] >> visible=true'); p.click('button:has-text("Change")'); p.wait_for_timeout(500); shoot(p,f'{label}_08_pin_sheet')
            p.click('.sheet button:has-text("Cancel")'); p.wait_for_timeout(300)
            p.click('button:has-text("Test the lock")'); p.click('[data-tab=home] >> visible=true'); p.wait_for_timeout(3500); shoot(p,f'{label}_09_locked')
            # unlock again for the desktop pass
            p.click('button:has-text("Unlock the TV now")'); p.wait_for_timeout(800)
            # monitoring: schedule sheet
            p.click('[data-tab=settings] >> visible=true'); p.wait_for_timeout(300)
            p.click('.seg-opt:has-text("On a schedule")'); p.wait_for_timeout(800)
            p.click('button:has-text("Add schedule")'); p.wait_for_timeout(600); shoot(p,f'{label}_10_schedule_sheet')
            p.click('.sheet button:has-text("Save schedule")'); p.wait_for_timeout(800)
            p.click('button:has-text("Add schedule")'); p.wait_for_timeout(400)
            p.click('.chip:has-text("School days")'); p.fill('input[aria-label="Start time"]', '20:00'); p.fill('input[aria-label="End time"]', '07:00'); p.wait_for_timeout(300)
            shoot(p,f'{label}_11_schedule_overnight')
            p.click('.sheet button:has-text("Save schedule")'); p.wait_for_timeout(900)
            p.evaluate('window.scrollTo(0,0)'); shoot(p,f'{label}_12_monitoring')
            p.click('[data-tab=home] >> visible=true'); p.wait_for_timeout(600); shoot(p,f'{label}_13_home_sched')
        ctx.close()
    b.close()
finally:
  dm.terminate()
print('JS errors:', errors)
