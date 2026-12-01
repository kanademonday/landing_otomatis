"""Uji jalan BIG (uji coba): mati = jalan OSM saja; nyala = ruas BIG ditambahkan; pencocokan tetap jalan dengan bukti tambahan."""
import json, asyncio, os
from playwright.async_api import async_playwright
D=os.path.dirname(os.path.abspath(__file__))+'/'
exec(open(D+'run12.py').read().split('async def main')[0].split('MOCK=',1)[0])
MOCK=open(D+'run12.py').read().split('MOCK="""')[1].split('"""')[0]
async def main():
  sk=json.load(open(D+'sketch.json'))
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=await b.new_page(viewport={'width':1500,'height':900})
    errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
    async def route(r):
      u=r.request.url
      if 'leaflet' in u and u.endswith('.js'): await r.fulfill(body=MOCK,content_type='application/javascript')
      elif '/data/samarinda_' in u:
        f=D+'data/'+u.split('/data/')[1]
        if os.path.exists(f): await r.fulfill(body=open(f).read(),content_type='application/json')
        else: await r.fulfill(status=404,body='')
      else: await r.fulfill(status=404,body='')
    await pg.route('**/*',lambda r: route(r) if not r.request.url.startswith('file:') else r.continue_())
    await pg.goto('file://'+os.path.abspath(D+'../../index.html'))
    await pg.wait_for_function("SMD.status.jalan!=='memuat'",timeout=20000)
    await pg.select_option('#inKec','Sungai Pinang');await pg.select_option('#inKel','Temindung Permai')
    await pg.wait_for_function("S.osm!==null",timeout=20000)
    n0=await pg.evaluate("S.osm.ways.length")
    print('BIG mati: ruas',n0,'| ruas BIG',await pg.evaluate("S.osm.ways.filter(w=>w.big).length"))
    await pg.check('#inBig'); await pg.wait_for_function("S.osm.ways.some(w=>w.big)",timeout=20000)
    n1=await pg.evaluate("S.osm.ways.length"); nb=await pg.evaluate("S.osm.ways.filter(w=>w.big).length")
    print('BIG nyala: ruas',n1,'| ruas BIG',nb,'| sambung ke simpul OSM',await pg.evaluate("S.osm.ways.filter(w=>w.big).reduce((a,w)=>a+[w.nodes[0],w.nodes[w.nodes.length-1]].filter(i=>i<1e8).length,0)"))
    await pg.uncheck('#inBig'); await pg.wait_for_timeout(300)
    print('BIG dimatikan lagi: ruas',await pg.evaluate("S.osm.ways.length"),'(sama dengan awal:',await pg.evaluate("S.osm.ways.length")==n0,')')
    print('BUKTI di aplikasi:',await pg.evaluate("JSON.stringify(BUKTI)"))
    print('page errors:',errs)
    await b.close()
asyncio.run(main())
