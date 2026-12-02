# Captures every screen of the app for review. Usage: python3 test/shots_all.py <outdir>
import subprocess, os, time, json, shutil, sys
from playwright.sync_api import sync_playwright
OUT=sys.argv[1] if len(sys.argv)>1 else 'test/shots/review'; os.makedirs(OUT, exist_ok=True)
D='/tmp/stall'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D+'/data')
shutil.copy('/tmp/stmock/cartoon.png', D+'/cartoon.png')
open(D+'/fg','w').write('netflix'); open(D+'/frame','w').write('cartoon')
env=dict(os.environ, ST_LUNA_SEND=os.path.abspath('test/mock-luna-send'), MOCK_DIR=D, ST_DATA_DIR=D+'/data', ST_PORT='47805', ST_TICK_MS='1000', ST_CAPTURE_PATH=D+'/cap', ST_SAMPLE_SEC='2')
dm=subprocess.Popen(['node','app/daemon/daemon.js'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
time.sleep(1)
url='file://'+os.path.abspath('app/index.html')+'?api=http://127.0.0.1:47805/api'
errors=[]
def shot(p,n,wait=500): p.wait_for_timeout(wait); p.screenshot(path=f'{OUT}/{n}.png')
def click_text(p,t): p.evaluate("t=>Array.from(document.querySelectorAll('[data-focus]')).find(b=>b.textContent.includes(t)).click()", t)
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'), args=['--allow-file-access-from-files','--disable-web-security'])
    p=b.new_page(viewport={'width':1920,'height':1080})
    p.on('pageerror', lambda e: errors.append(str(e)))
    # offline first
    p.goto('file://'+os.path.abspath('app/index.html')+'?api=http://127.0.0.1:1/api'); shot(p,'00_offline',1500)
    p.goto(url); shot(p,'01_welcome',1200)
    p.keyboard.press('Enter'); shot(p,'02_pin_create',400)
    for k in '246813': p.keyboard.press(k)
    shot(p,'02b_pin_typed',200)
    p.keyboard.press('F2') if False else None
    p.wait_for_timeout(400); shot(p,'03_pin_confirm',300)
    for k in '246813': p.keyboard.press(k)
    p.wait_for_timeout(400); shot(p,'04_setup_form',500)
    click_text(p,'Save & start'); shot(p,'05_settings',900)
    click_text(p,'Apps & cartoon'); shot(p,'06_apps',700)
    click_text(p,'Back'); click_text(p,'Pause'); shot(p,'07_pause',400)
    click_text(p,'Back'); click_text(p,'Activity log'); shot(p,'08_log',400)
    click_text(p,'Back'); click_text(p,'Phone access'); shot(p,'08b_phone',700)
    click_text(p,'Back'); click_text(p,'Test the lock'); shot(p,'09_quiz',1000)
    q=p.evaluate("STApp.state.quiz.current"); p.keyboard.press(str(q['correctIndex']+1)); shot(p,'10_correct',350)
    p.wait_for_timeout(1400)
    q=p.evaluate("STApp.state.quiz.current"); shot(p,'11_quiz2',100)
    p.keyboard.press(str((q['correctIndex']+1)%len(q['options'])+1)); shot(p,'12_wrong',500)
    click_text(p,'Grown-ups'); shot(p,'13_pin_bypass',400)
    for k in '246813': p.keyboard.press(k)
    p.wait_for_timeout(400); shot(p,'14_bypass',500)
    click_text(p,'Back to the quiz'); shot(p,'15_quiz3',400)
    for i in range(6):
        if p.evaluate("STApp.state.screen")!='quiz': break
        q=p.evaluate("STApp.state.quiz.current")
        if q is None: break
        p.keyboard.press(str(q['correctIndex']+1)); p.wait_for_timeout(1700)
    shot(p,'16_done',100)
    b.close()
finally:
  dm.terminate()
print('JS errors:', errors)
