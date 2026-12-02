import subprocess, os, time, json, shutil, sys
from playwright.sync_api import sync_playwright
D='/tmp/stui'; shutil.rmtree(D, ignore_errors=True); os.makedirs(D+'/data')
shutil.copy('/tmp/stmock/cartoon.png', D+'/cartoon.png')
open(D+'/fg','w').write('com.webos.app.home'); open(D+'/frame','w').write('cartoon')
env=dict(os.environ, ST_LUNA_SEND=os.path.abspath('test/mock-luna-send'), MOCK_DIR=D, ST_DATA_DIR=D+'/data', ST_PORT='47802', ST_TICK_MS='500', ST_CAPTURE_PATH=D+'/cap')
dm=subprocess.Popen(['node','app/daemon/daemon.js'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
time.sleep(1)
url='file://'+os.path.abspath('app/index.html')+'?api='+'http://127.0.0.1:47802/api'
errors=[]
def shot(p,n): p.wait_for_timeout(400); p.screenshot(path=f'test/shots/{n}.png')
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'), args=['--allow-file-access-from-files','--disable-web-security'])
    p=b.new_page(viewport={'width':1920,'height':1080})
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: m.type=='error' and errors.append(m.text))
    p.goto(url); p.wait_for_timeout(1200)
    shot(p,'01_welcome')
    p.keyboard.press('Enter'); p.wait_for_timeout(300)
    shot(p,'02_create_pin')
    for k in '246813': p.keyboard.press(k)   # the last digit moves on by itself
    p.wait_for_timeout(500)
    shot(p,'03_confirm_pin')
    txt=p.inner_text('#app'); print('after first pin:', txt.split('\n')[0])
    EOF_PIN = None
    # confirm the same 6-digit PIN
    for k in '246813': p.keyboard.press(k)
    p.wait_for_timeout(600)
    shot(p,'04_setup_form')
    # adjust age with arrows: move to Age row (down from name) and press right
    p.keyboard.press('ArrowDown'); p.keyboard.press('ArrowRight'); p.keyboard.press('ArrowRight')
    shot(p,'05_setup_adjusted')
    p.evaluate("Array.from(document.querySelectorAll('.btn')).find(b=>b.textContent.includes('Save & start')).click()")
    p.wait_for_timeout(800)
    shot(p,'06_settings')
    st=json.loads(subprocess.check_output(['curl','-s','http://127.0.0.1:47802/api/state']))
    print('setupDone', st['config']['setupDone'], 'age', st['config']['profiles'][0]['age'])
    # apps screen
    p.evaluate("Array.from(document.querySelectorAll('.btn')).find(b=>b.textContent.includes('Apps & cartoon')).click()")
    p.wait_for_timeout(500); shot(p,'07_apps')
    p.evaluate("Array.from(document.querySelectorAll('.btn')).find(b=>b.textContent.trim()=='Back').click()")
    p.wait_for_timeout(300)
    # trigger a real lock
    p.evaluate("Array.from(document.querySelectorAll('.btn')).find(b=>b.textContent.includes('Test the lock')).click()")
    p.wait_for_timeout(800); shot(p,'08_quiz')
    # answer wrong deliberately
    ci=p.evaluate("STApp.state.quiz.current.correctIndex"); n=p.evaluate("STApp.state.quiz.current.options.length")
    wrong=(ci+1)%n
    p.keyboard.press(str(wrong+1)); p.wait_for_timeout(500); shot(p,'09_wrong')
    p.keyboard.press('Enter'); p.wait_for_timeout(400)
    # answer remaining correctly, capturing a few
    for i in range(6):
        if p.evaluate("STApp.state.screen")!='quiz': break
        q=p.evaluate("STApp.state.quiz.current")
        if i==0: shot(p,'10_quiz2')
        p.keyboard.press(str(q['correctIndex']+1)); p.wait_for_timeout(350)
        if i==0: shot(p,'11_correct')
        p.wait_for_timeout(1300)
    shot(p,'12_done')
    st=json.loads(subprocess.check_output(['curl','-s','http://127.0.0.1:47802/api/state']))
    print('locked after quiz:', st['locked'], 'history:', len(st['history']))
    # sample several quiz screens with pictures for visual check
    p.evaluate("STApp.state.server.locked=false")
    pics=0
    for t in range(80):
        p.evaluate("""(function(){var e=QT.createQuiz({age:5,subjects:{maths:true,logic:true}});})()""")
        break
    b.close()
finally:
  dm.terminate()
print('JS errors:', errors)
