/* Classroom release smoke: only a loopback browser, fixed review and the real Rapier/Three workbench. */
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const ROOT=path.resolve(__dirname,'..');
const FIXED='搭建一个横向光滑实验台架：一条水平固定轨面长 6.00 m、宽 0.72 m、高 0.12 m，中心 (0,0.06,0) m；一块左固定箱形支座，长 0.16 m、宽 0.28 m、高 0.22 m，中心 (0,0.23,0) m；一只 1 kg 箱形小车，长 0.36 m、高 0.22 m、宽 0.27 m，中心 (0.62,0.23,0) m，从静止出发。用原长 0.48 m、劲度 30 N/m、阻尼 0 的普通弹簧连接支座和小车。车和轨面无摩擦，先完成装置。';
const BALL='搭建水平抛出小球的平抛实验。小球半径 0.10 m、质量 0.30 kg，球心初始坐标 (1.20,0.50,0) m，初速度沿 +X 为 2.80 m/s、竖直初速度为 0。接球板中心 (1.50,-0.04,0) m，长 3.0 m、厚 0.08 m、宽 1.25 m，顶面 y=0。球和板无摩擦不反弹，无空气阻力，g=9.81 m/s²。测第一次触地时的用时和落点。';
const STALE='搭建同类型小球平抛：本次球心高度取 0.80m，其他条件先按同一教学台架。';
const meta={model:'本机固定审题夹具（非线上模型）',elapsedMs:0};
const fixed={_fixture:true,_meta:meta,questionType:'光滑水平轨面固定支座与箱形小车',gravity:9.81,confidence:1,
  entities:[{type:'ground',name:'光滑水平轨面',given:{fixed:1,friction:0,restitution:0,length:6,width:.72,height:.12,position:[0,.06,0]}},
    {type:'box',name:'固定支座',given:{fixed:1,friction:0,restitution:0,length:.16,width:.28,height:.22,position:[0,.23,0]}},
    {type:'box',name:'箱形小车',given:{fixed:0,mass:1,friction:0,restitution:0,length:.36,width:.27,height:.22,position:[.62,.23,0],velocity:[0,0,0]}}],
  attaches:[{type:'spring',from:1,to:2,stiffness:30,restLength:.48,damping:0}]};
const projectile=y=>({_fixture:true,_meta:meta,motion:'projectile',questionType:'无阻力水平抛球首次着地',observations:['实际首次接触水平板'],gravity:9.81,confidence:1,
  entities:[{type:'ground',name:'接球板',given:{fixed:1,friction:0,restitution:0,length:3,width:1.25,height:.08,position:[1.5,-.04,0]}},
    {type:'sphere',name:'平抛球',given:{fixed:0,mass:.3,friction:0,restitution:0,radius:.1,velocity:[2.8,0,0],position:[1.2,y,0]}}]});
const server=String.raw`
import functools, importlib.util, json, sys, threading, urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
root=Path(sys.argv[1]).resolve()
fixtures=json.loads(sys.argv[2])
fixed,new,old=list(fixtures)
fallback=sys.argv[3]=='1'
sys.path.insert(0,str(root/'tools'))
spec=importlib.util.spec_from_file_location('local_classroom_smoke',root/'tools'/'serve.py')
app=importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)
state={'external':0,'stub':[],'held':False,'released':False,'asset_ok':[],'asset_missing':[]}
gate=threading.Event()
def reject(*args,**kwargs):
    state['external']+=1
    raise RuntimeError('The classroom smoke test never contacts an upstream.')
urllib.request.AbstractHTTPHandler.do_open=reject
app.load_key=lambda:'FIXTURE-NOT-A-CREDENTIAL'
def parse(text):
    state['stub'].append(list(fixtures).index(text))
    if text==old:
        state['held']=True
        if not gate.wait(45): raise TimeoutError('Fixture hold not released.')
        state['released']=True
    return json.loads(json.dumps(fixtures[text]))
app.call_step_text=parse
class H(app.H):
    def log_message(self,*a):pass
    def do_GET(self):
        p=urlsplit(self.path).path
        if p=='/__classroom_state':return self._json(200,state)
        if p=='/__classroom_release':
            gate.set()
            return self._json(200,{'ok':True})
        if p=='/api/status':return super().do_GET()
        n='index.html' if p=='/' else p.lstrip('/')
        asset=n.startswith('assets/') and n.endswith(('.jpg','.png','.hdr','.webp'))
        allowed=asset or (n in ('index.html','classic.html')) or (n.startswith(('src/','vendor/')) and n.endswith(('.js','.mjs','.wasm','.css')))
        file=(root/n).resolve()
        if not allowed or not file.is_relative_to(root):return self.send_error(404)
        if not file.is_file() or (asset and fallback):
            if asset and n not in state['asset_missing']:state['asset_missing'].append(n)
            return self.send_error(404)
        if asset and n not in state['asset_ok']:state['asset_ok'].append(n)
        return super().do_GET()
    def do_POST(self):
        if urlsplit(self.path).path!='/api/parse-text':return self._json(404,{'ok':False,'retryable':False})
        try:return super().do_POST()
        except (BrokenPipeError,ConnectionResetError):return
class Server(ThreadingHTTPServer):
    request_queue_size=64
    daemon_threads=True
s=Server(('127.0.0.1',0),functools.partial(H,directory=str(root)))
threading.Thread(target=lambda:(sys.stdin.read(),s.shutdown()),daemon=True).start()
print(s.server_port,flush=True)
s.serve_forever()
s.server_close()
`;
const within=(a,b,d)=>assert(Math.abs(a-b)<d,JSON.stringify({actual:a,expected:b,tolerance:d}));
(async()=>{
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'mechanica-classroom-release-'));
 const environment={PATH:process.env.PATH,LANG:'C.UTF-8',HOME:scratch,PYTHONDONTWRITEBYTECODE:'1'};
 const fixtures={[FIXED]:fixed,[BALL]:projectile(.5),[STALE]:projectile(.8)};
 const py=spawn(process.env.PYTHON||'python3',['-B','-u','-c',server,ROOT,JSON.stringify(fixtures),process.env.FALLBACK_MATERIALS==='1'?'1':'0'],{cwd:scratch,env:environment,stdio:['pipe','pipe','inherit']});
 const died=once(py,'exit');let browser;
 try{
 const rd=createInterface({input:py.stdout});
 const [port]=await Promise.race([once(rd,'line'),died.then(([c])=>{throw Error('Local classroom server exited '+c);})]);
 const origin='http://127.0.0.1:'+port;
 browser=await chromium.launch({args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--host-resolver-rules=EXCLUDE 127.0.0.1, EXCLUDE localhost, MAP * ~NOTFOUND']});
 const ctx=await browser.newContext({viewport:{width:960,height:700},deviceScaleFactor:1,acceptDownloads:true,serviceWorkers:'block'});
 const outside=[],errors=[],posts=[],failed=[];
 await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){outside.push(r.request().url());return r.abort();}return r.continue();});
 const page=await ctx.newPage();page.setDefaultTimeout(35000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.method()==='POST')posts.push(new URL(r.url()).pathname);});
 page.on('requestfailed',r=>{if(r.method()==='POST')failed.push(r.failure()?.errorText);});
 const nav=performance.now();await page.goto(origin+'/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.MECH?.ready(),null,{timeout:65000});
 const cold=Math.round(performance.now()-nav);
 const dom=(id)=>page.locator('#'+id);
 const click=async id=>{await dom(id).waitFor({state:'visible'});await dom(id).evaluate(e=>{if(e.disabled)throw Error(e.id+' disabled');e.click();});};
 const send=async text=>{await dom('agentTextReq').fill(text);await dom('agentTextReq').press('Control+Enter');};
 const preview=()=>page.waitForFunction(()=>!document.getElementById('btnParseText').disabled&&!!document.getElementById('btnApplyParse').offsetHeight,null,{timeout:30000,polling:100});
 const verified=n=>page.waitForFunction(n=>!MECH.agentBusy()&&MECH.doc().entities.length===n&&MECH.agentVerifyState()!=null,n,{timeout:55000,polling:100});
 const buildPanel=async()=>{if(!await dom('catalogSearch').isVisible())await click('btnToggleBuild');await click('tabInspector');};
 const select=async name=>{const el=page.locator('#outline .ol-row').filter({has:page.getByText(name,{exact:true})}).locator('.nm');assert.equal(await el.count(),1);await el.evaluate(e=>e.click());};
 const edit=async(label,i,val)=>{const el=page.locator('#inspBody .frow').filter({has:page.getByText(label,{exact:true})}).locator('input[type=number]').nth(i);await el.fill(String(val));await el.press('Tab');};
 const serverState=()=>page.evaluate(()=>fetch('/__classroom_state').then(r=>r.json()));
 const goMode=async id=>{const e=dom(id);await e.waitFor({state:'visible'});const rect=await e.boundingBox();assert(rect);assert(await e.evaluate(o=>{const b=o.getBoundingClientRect();return !o.disabled&&o.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));}));await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);};
 const runSteps=steps=>page.evaluate(steps=>{for(let i=0;i<steps;i++)document.getElementById('btnStep').click();window.__stepFrame(50,4);},steps);
 const recorder=()=>page.evaluate(()=>{
   const d=MECH.doc(),r=MECH.__rt;
   const timer=d.entities.find(e=>e.type==='timer'),spring=d.entities.find(e=>e.type==='spring'),cart=d.entities.find(e=>e.name==='箱形小车');
   const t=timer&&r.sensorReadings.get(timer.id),s=spring&&r.binds.get(spring.id)?.recoilSpring;
   const anchor=d.entities.find(e=>e.name==='固定支座'),a=anchor&&r.binds.get(anchor.id),c=cart&&r.binds.get(cart.id);
   return {ids:d.entities.map(x=>x.id),epoch:r.epoch,t:r.simT,paused:MECH.state().paused,cart:cart?.id,gate:timer?.id,
      hull:c?2*c.collider.halfExtents().x:null,beam:t?.beam,spring:s?{fixed:!!s.fixedEnd,preload:s.fixedEnd?.preload,release:s.releasedAt}:null,
      support:a?{fixed:a.body.isFixed(),x:a.body.translation().x,e:a.collider.restitution()}:null,
      current:MECH.agentVerifyState()?.summary};
 });

 const CSV=async suffix=>{
   if(!await dom('curveTabMotion').isVisible())await goMode('btnCurves');
   await goMode('curveTabMotion');
   await page.evaluate(()=>window.__stepFrame(50,4));
   const [d]=await Promise.all([page.waitForEvent('download'),goMode('btnPhotogateCSV')]);
   const local=path.join(scratch,'fixed-'+suffix+'.csv');await d.saveAs(local);
   const text=fs.readFileSync(local,'utf8');
   if(await dom('curveTabMotion').isVisible())await goMode('btnCurves');
   return {text,local};
 };
 const noOldCSV=async()=>{
   if(!await dom('curveTabMotion').isVisible())await goMode('btnCurves');
   await goMode('curveTabMotion');
   await page.evaluate(()=>window.__stepFrame(50,4));
   const s=await recorder();
   assert.equal(s.t,0);assert.equal(s.beam.last,null);
   assert(await dom('btnPhotogateCSV').isDisabled());
   if(await dom('curveTabMotion').isVisible())await goMode('btnCurves');
 };
 await click('btnNew');await send(FIXED);await preview();await click('btnApplyParse');await verified(4);
 const support=await recorder();assert.equal(support.current.error,0);assert.equal(support.support.e,0);
 await buildPanel();await select('箱形小车');await edit('线性阻尼',0,0);
 const springName=await page.evaluate(()=>MECH.doc().entities.find(e=>e.type==='spring').name);
 await select(springName);await dom('fixedEndSpringMode').check();
 await select('箱形小车');await dom('catalogSearch').fill('计时器');
 await page.locator('#catalogList .comp-item').filter({has:page.getByText('计时器',{exact:true})}).evaluate(e=>e.click());
 const gateName=await page.evaluate(()=>MECH.doc().entities.find(e=>e.type==='timer').name);
 await select(gateName);await edit('坐标',0,1);
 await dom('photogateTimingMode').selectOption('beam');
 if(await dom('catalogSearch').isVisible())await click('btnToggleBuild');
 await page.evaluate(()=>window.__enableManualTick());
 await runSteps(120);
 const a=await recorder(),csvA=await CSV('12');
 assert(a.paused&&a.spring.fixed&&a.support.fixed&&a.support.x===0);
 within(a.spring.preload,.12,1e-7);within(a.beam.last.durationS,.548801138346,1e-7);
 assert.equal(a.beam.last.kind,'through');assert(a.spring.release<a.beam.last.startT);
 assert(csvA.text.includes('beam_blockage,recorded')&&csvA.text.includes('548.801138')&&csvA.text.includes(a.gate)&&csvA.text.includes(a.cart));
 await click('btnReset');await noOldCSV();
 await buildPanel();await select('箱形小车');await edit('坐标',0,.54);
 if(await dom('catalogSearch').isVisible())await click('btnToggleBuild');
 await runSteps(120);
 const b=await recorder(),csvB=await CSV('20');
 assert.deepEqual(a.ids,b.ids);assert.notEqual(a.epoch,b.epoch);
 assert(b.paused&&b.spring.fixed&&b.support.fixed&&b.support.x===0);
 within(b.spring.preload,.20,1e-7);within(b.beam.last.durationS,.329266304370,1e-7);
 assert(b.spring.release<b.beam.last.startT);assert.equal(b.beam.last.kind,'through');
 assert(csvB.text.includes('beam_blockage,recorded')&&csvB.text.includes('329.266304')&&csvB.text.includes(b.gate)&&csvB.text.includes(b.cart));
 assert.equal(fs.readFileSync(csvA.local,'utf8'),csvA.text);
 console.log('FIXED-END',JSON.stringify({epochs:[a.epoch,b.epoch],preload:[a.spring.preload,b.spring.preload],
   gateMs:[1000*a.beam.last.durationS,1000*b.beam.last.durationS],sameGateCar:a.gate===b.gate&&a.cart===b.cart,
   CSV:[Buffer.byteLength(csvA.text),Buffer.byteLength(csvB.text)],noOldCSVAfterReset:true}));
 const physical=({current,...run})=>run;
 await click('segBuild');if(await dom('inputGrp').evaluate(e=>e.classList.contains('compact-locked')))await click('btnToggleInputFold');
 await send(STALE);
 await page.waitForFunction(async()=>!!(await fetch('/__classroom_state').then(r=>r.json())).held,null,{timeout:23000,polling:110});
 await dom('agentTextReq').fill(BALL);
 assert(!await dom('btnApplyParse').isVisible());
 await dom('agentTextReq').press('Control+Enter');await preview();
 assert(!(await serverState()).released);const pending=await recorder();assert.deepEqual(physical(pending),physical(b));assert.equal(pending.current,undefined);
 await page.evaluate(()=>fetch('/__classroom_release').then(r=>r.json()));
 await page.waitForFunction(async()=>!!(await fetch('/__classroom_state').then(r=>r.json())).released,null,{timeout:16000,polling:110});
 assert.deepEqual(physical(await recorder()),physical(b));assert.equal(await dom('agentTextReq').inputValue(),BALL);
 await click('btnApplyParse');
 assert(await dom('btnConfirmPlayingQuestionSwitch').isVisible());assert.deepEqual(physical(await recorder()),physical(b));
 await click('btnConfirmPlayingQuestionSwitch');await verified(2);
 const built=await recorder();assert.equal(built.t,0);assert.equal(built.current.error,0);assert(built.ids.every(i=>!b.ids.includes(i)));
 assert(await dom('btnPhotogateCSV').isDisabled());
 await click('segDirect');
 await click('btnRunExplain');
 const witness=await page.evaluate(()=>{
   const r=MECH.__rt,d=MECH.doc(),e=d.entities.find(q=>q.type==='sphere'),g=d.entities.find(q=>q.type==='ground'),
     ball=r.binds.get(e.id),floor=r.binds.get(g.id),step=document.getElementById('btnStep'),x0=ball.collider.translation().x;
   for(let i=0;i<190;i++){
     step.click();let j=0;
     r.world.contactPair(ball.collider,floor.collider,m=>{for(let k=0;k<m.numContacts();k++)j+=Math.max(0,m.contactImpulse(k));});
     const p=ball.collider.translation(),top=floor.collider.translation().y+floor.collider.halfExtents().y;
     if(j>1e-5&&p.y-ball.collider.radius()-top<=.002)return {t:r.simT,x:p.x,dx:p.x-x0,j};
   }
   return null;
 });
 assert(witness);
 await page.waitForFunction(()=>!document.getElementById('btnRunExplain').disabled&&!!MECH.explainState()?.measured?.impulse,null,{timeout:22000,polling:100});
 await page.evaluate(()=>window.__stepFrame(50,4));
 const visual=await page.evaluate(()=>{
   const e=document.querySelector('#podium .pd-cmp-primary'), v=e?.querySelector('.v'), col=e?.parentElement;
   if(!e||!v||!col)return null;
   const a=v.getBoundingClientRect(),b=col.getBoundingClientRect(),hit=document.elementFromPoint((a.left+a.right)/2,(a.top+a.bottom)/2);
   return {measured:MECH.explainState().measured,text:v.innerText.replace(/\s+/g,' '),fullyVisible:a.top>=b.top&&a.bottom<=b.bottom+.5&&!!hit&&e.contains(hit),
     open:document.body.classList.contains('podium-open'),csvDisabled:document.getElementById('btnPhotogateCSV').disabled};
 });
 assert(visual?.fullyVisible&&visual.open&&visual.csvDisabled);
 within(visual.measured.flightTime,witness.t,1e-9);within(visual.measured.range,witness.dx,1e-9);within(visual.measured.landingX,witness.x,1e-9);
 assert(visual.text.includes('0.292')&&visual.text.includes('0.817'));
 if(process.env.CHECK_CLASSIC==='1'){
   const legacy=await ctx.newPage(),legacyErrors=[];
   legacy.on('pageerror',e=>legacyErrors.push(e.message));
   await legacy.goto(origin+'/classic.html',{waitUntil:'domcontentloaded'});
   await legacy.waitForFunction(()=>document.querySelector('#veil.gone')&&document.querySelector('#stage canvas'),null,{timeout:55000,polling:110});
   await legacy.locator('#btnRelease').click();
   await legacy.waitForFunction(()=>Number(document.getElementById('roT').innerText)>.04,null,{timeout:30000,polling:100});
   assert.deepEqual(legacyErrors,[]);
   console.log('CLASSIC COMPATIBILITY',JSON.stringify({clock:Number(await legacy.locator('#roT').innerText()),errors:legacyErrors.length}));
   await legacy.close();
 }
 const result=await serverState();
 assert.equal(result.external,0);assert.deepEqual(result.stub,[0,2,1]);assert.equal(posts.length,3);assert(failed.some(x=>/ABORT/.test(x)));assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 console.log('CLASSROOM PASS',JSON.stringify({origin:'loopback',chromium:browser.version(),coldMs:cold,reviewRequests:posts.length,oldReviewCancelled:true,
   projectile:witness,compactExpanded:visual.fullyVisible,modeledOpticalOnly:true,assetMode:process.env.FALLBACK_MATERIALS==='1'?'forced-fallback':'checked-out-assets',
   assetOK:result.asset_ok.length,assetFallbacks:result.asset_missing.length,upstream:result.external}));
 }finally{
  await browser?.close();py.stdin.end();if(py.exitCode==null&&py.signalCode==null)await died;
  fs.rmSync(scratch,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
