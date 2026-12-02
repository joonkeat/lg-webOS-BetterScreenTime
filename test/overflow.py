# Fails if any visible element on a screen extends past the 1920x1080 TV frame.
import subprocess, os, time, shutil
from playwright.sync_api import sync_playwright
D='/tmp/stov'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D+'/data'); shutil.copy('/tmp/stmock/cartoon.png', D+'/cartoon.png')
open(D+'/fg','w').write('netflix'); open(D+'/frame','w').write('cartoon')
env=dict(os.environ, ST_LUNA_SEND=os.path.abspath('test/mock-luna-send'), MOCK_DIR=D, ST_DATA_DIR=D+'/data', ST_PORT='47806', ST_CAPTURE_PATH=D+'/cap', ST_SAMPLE_SEC='2')
dm=subprocess.Popen(['node','app/daemon/daemon.js'], env=env, stdout=subprocess.DEVNULL)
time.sleep(1)
CHECK="""()=>{var bad=[];document.querySelectorAll('#app *').forEach(function(e){var r=e.getBoundingClientRect();if(!r.width||!r.height)return;if(e.parentElement&&e.parentElement.closest('.form.scrolls'))return;
 if(r.bottom>1081||r.right>1921||r.top<-1||r.left<-1)bad.push((e.className||e.tagName)+' '+Math.round(r.top)+'-'+Math.round(r.bottom)+' '+(e.textContent||'').slice(0,30));});return bad.slice(0,5);}"""
def click(p,t): p.evaluate("t=>Array.from(document.querySelectorAll('[data-focus]')).find(b=>b.textContent.includes(t)).click()", t); p.wait_for_timeout(700)
fails=0
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome')); p=b.new_page(viewport={'width':1920,'height':1080})
    p.goto('file://'+os.path.abspath('app/index.html')+'?api=http://127.0.0.1:47806/api'); p.wait_for_timeout(1200)
    def chk(name):
        global fails
        r=p.evaluate(CHECK); print(('OK  ' if not r else 'OVERFLOW ')+name, r if r else ''); fails+=bool(r)
    chk('welcome'); p.keyboard.press('Enter'); p.wait_for_timeout(500); chk('pin'); p.screenshot(path='/tmp/tv_pin6.png')
    for k in '246813': p.keyboard.press(k)
    p.wait_for_timeout(400); p.wait_for_timeout(300)
    for k in '246813': p.keyboard.press(k)
    p.wait_for_timeout(400); p.wait_for_timeout(700); chk('setup')
    click(p,'Save & start'); p.wait_for_timeout(500); chk('settings'); p.screenshot(path='/tmp/tv_set.png')
    p.evaluate("document.querySelector('.form').scrollTop=9999"); p.wait_for_timeout(300); p.screenshot(path='/tmp/tv_set_end.png')
    click(p,'Apps & cartoon'); chk('apps'); click(p,'Back')
    click(p,'Pause'); chk('pause'); click(p,'Back')
    click(p,'Monitoring'); chk('monitor'); p.screenshot(path='/tmp/tv_mon1.png')
    p.evaluate("document.querySelectorAll('.setting')[1].click()"); p.wait_for_timeout(900)
    for i in range(3):
        click(p,'Add schedule'); chk('schedule'); p.screenshot(path='/tmp/tv_sched.png')
        click(p,'Weekends' if i==0 else 'School days'); click(p,'Save schedule'); p.wait_for_timeout(900)
    chk('monitor with schedules'); p.screenshot(path='/tmp/tv_mon2.png')
    p.evaluate("document.querySelectorAll('.setting')[0].click()"); p.wait_for_timeout(900)
    click(p,'Back')
    click(p,'Activity log'); chk('log'); click(p,'Back')
    click(p,'Phone access'); chk('phone'); click(p,'Back')
    click(p,'Test the lock'); chk('quiz')
    b.close()
finally: dm.terminate()
exit(1 if fails else 0)
