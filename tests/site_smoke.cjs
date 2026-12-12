/* Headless smoke QA. External form POSTs intercepted and simulated locally; never send to external services. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

const BASE = 'http://127.0.0.1:8765';
const SAVE = 'artifacts/site-smoke';
fs.mkdirSync(SAVE, {recursive: true});

async function checkPage(browser, pathname, mobile=false, deviceWidth=390) {
  const page = await browser.newPage({
    viewport: mobile ? {width: deviceWidth, height: 844} : {width: 1366, height: 820},
    deviceScaleFactor: 1,
    isMobile: mobile
  });
  // Never deliver real mail or transmit test data outside localhost.
  await page.route(/https?:\/\/(?:www\.)?formsubmit\.co\/.*/, route => route.abort());
  await page.route(/https?:\/\/www\.googletagmanager\.com\/.*/, route => route.abort());
  // Real Turnstile rejects localhost (110200). Stub external JavaScript for
  // local rendering QA only; the live hostname enforces actual CAPTCHA.
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js',
    route=>route.fulfill({status:200,contentType:'text/javascript',body:'/* local QA; no real Turnstile token */'}));
  await page.route('https://script.google.com/macros/s/**',route=>route.abort());
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const response = await page.goto(BASE + pathname, {waitUntil: 'networkidle'});
  assert.equal(response.status(), 200, pathname + ' should load');
  const maxWidth = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
    body: document.body.scrollWidth
  }));
  assert.ok(maxWidth.scroll <= maxWidth.width + 4,
    pathname + (mobile ? ' mobile' : ' desktop') + ' horizontal overflow: ' + JSON.stringify(maxWidth));
  await page.screenshot({path: SAVE + '/' + pathname.replaceAll('/','_').replace(/_$/,'home').replace(/[^a-zA-Z0-9_\-]/g,'_') + (mobile?'-mobile':'-desktop') + '.png',fullPage:true});
  assert.deepEqual(errors,[],pathname+' runtime page errors');
  return page;
}
async function main() {
  const browser = await chromium.launch({headless:true, args:['--no-sandbox']});
  try {
    let care = await checkPage(browser,'/');
    assert.equal(await care.locator('#faq .mate-help-question').count(),4,'CARE FAQ should expose four questions');
    assert.equal(await care.locator('#faq .mate-help-service').count(),3,'CARE cross-service navigation');
    await care.locator('#faq .mate-help-question summary').first().click();
    assert.ok(await care.locator('#faq .mate-help-question').first().evaluate(el=>el.open),'CARE FAQ details should open by keyboard/click');
    assert.equal(await care.locator('#faq a[data-mate-cta="listing"]').count(),1,'CARE listing CTA');
    // FAQ interaction scrolls the page; restore top before comparing hero/ABOUT geometry.
    await care.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';window.scrollTo(0,0);});

    // Exactly three new photographic SCENE cards; keep the work-from-home photo intact.
    const careScene=await care.locator('.scene .card .pic img').evaluateAll(imgs=>imgs.map(img=>({
      src:img.getAttribute('src'),naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight,
      fit:getComputedStyle(img).objectFit,
      rect:img.getBoundingClientRect().toJSON(),
      frame:img.parentElement.getBoundingClientRect().toJSON()
    })));
    assert.equal(careScene.length,4);
    for(const i of [0,1,3]){
      assert.ok(careScene[i].src.includes('assets/mate-care-scene-'),'CARE SCENE must use first-party photo assets');
      assert.ok(careScene[i].naturalWidth>0,'CARE photo must load in desktop browser');
      assert.equal(careScene[i].fit,'cover','CARE photos should fill shared 3:2 frames without stretching');
      assert.ok(Math.abs(careScene[i].frame.width/careScene[i].frame.height-1.5)<.025,'CARE photo frame must match SPARK 3:2 artwork');
      assert.equal(careScene[i].naturalWidth,422,'CARE scene photo is sharp first-party editorial crop');
      assert.equal(careScene[i].naturalHeight,282,'CARE scene photo has the same 3:2 proportions as the reference');
      assert.ok(careScene[i].src.includes('-v2.webp'),'CARE scene photos use revised reference-matched imagery');
    }
    assert.equal(await care.locator('.scene .cards').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length),4,'CARE SCENE must show four cards across as SPARK and PLAY do');
    assert.ok(careScene[2].src.includes('mate-work-sharp-complete'),'Existing work-from-home image stays unchanged');
    assert.equal(careScene[2].fit,'cover','Work-from-home photo should fill its 3:2 card without stretching');
    const careFold=await care.evaluate(()=>({
      hero:document.querySelector('.hero').getBoundingClientRect().height,
      introTop:document.querySelector('.mate-introduction').getBoundingClientRect().top+window.scrollY,
      copyLeft:document.querySelector('.hero-kicker').getBoundingClientRect().left
    }));
    // CARE's redundant visitor-privacy banner is intentionally removed.
    assert.equal(await care.locator('.privacyComfort').count(),0);
    await care.locator('#results-count').waitFor();
    const shownCount=await care.locator('#results article.result').count();
    assert.ok(shownCount>0&&shownCount<=18,'CARE should display first 18 real and independently labelled listings');
    assert.match(await care.locator('#results-count').textContent(),/\d+件/);
    assert.match(await care.locator('#results-count').getAttribute('aria-label')||'',/件表示中/);
    assert.ok((await care.locator('#care-data-status').innerText()).includes('掲載'));
    assert.ok(await care.locator('#results .provider-link').count()>0,'CARE cards should link to verified detail or official sources');
    assert.ok((await care.locator('a[href="https://spark.kosodatemate.jp/"]').count())>0);
    await care.locator('#q').fill('存在しないシッター');
    await care.locator('#sort').selectOption('name');
    await care.close();

    // Approved photos must actually render, not just exist in JSON while a
    // full-height hidden brand tile pushes the photos out of their clipped frame.
    for (const spec of [
      {uri:'/provider.html?id=mate_care_3a29e1c1eb6f4f1b',photos:4},
      {uri:'/spark/school-detail.html?id=mate_spark_48444d9917e44fd9',photos:5}
    ]) {
      const profile=await checkPage(browser,spec.uri);
      await profile.locator('#detail').waitFor({state:'visible'});
      const photos=profile.locator('#gallery .photo-slide');
      assert.equal(await photos.count(),spec.photos,'all approved uploaded photos must render');
      const brandDisplay=await profile.locator('#brand').evaluate(el=>getComputedStyle(el).display);
      assert.equal(brandDisplay,'none','hidden logo brand tile must leave room for approved photos');
      await profile.waitForFunction(()=>{const img=document.querySelector('#gallery .photo-slide');return !!(img&&img.complete&&img.naturalWidth>0)});
      const frame=await profile.locator('#gallery').evaluate(el=>el.getBoundingClientRect().toJSON());
      const shot=await photos.first().evaluate(el=>el.getBoundingClientRect().toJSON());
      assert.ok(shot.y>=frame.y-1&&shot.y<frame.bottom,'first photo should be inside visible gallery frame');
      assert.ok(shot.height>=frame.height-2,'first photo fills the gallery');
      assert.equal(await photos.first().evaluate(el=>getComputedStyle(el).objectFit),'contain','full provider-detail photos must not crop faces');
      assert.equal(await profile.locator('#facts').count(),1);
      assert.equal(await profile.locator('#official').count(),1);
      const afterFacts=await profile.locator('#official').evaluate(el=>Boolean(document.querySelector('#facts').compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING));
      assert.ok(afterFacts,'official website CTA must be placed after facts');
      await profile.locator('#gallery .photo-slide').first().click();
      assert.equal(await profile.locator('#photo-modal').evaluate(el=>el.open),true,'uncropped gallery opens');
      await profile.locator('#photo-modal-close').click();
      await profile.close();
    }

    care = await checkPage(browser,'/contact.html');
    assert.ok((await care.locator('#listing-contact').count())===1);
    assert.equal(await care.locator('#listing-contact').getAttribute('data-mate-direct-listing'),'true');
    assert.equal(await care.locator('#listing-contact button[type=submit]').isEnabled(),true);
    assert.match(await care.locator('#listing-contact').getAttribute('action'),/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/);
    assert.equal(await care.locator('#listing-contact [name=privacy_agree]').count(),1);
    assert.equal(await care.locator('#listing-contact .cf-turnstile').count(),1);
    assert.equal(await care.locator('#listing-contact [name=company]').count(),1);
    // Business self-registration; never submit email from the browser test.
    await care.locator('#listing-contact [name=company]').fill('QA用の事業者');
    await care.locator('#listing-contact [name=website]').fill('https://example.org/');
    await care.locator('#listing-contact [name=region]').selectOption('北海道');
    await care.locator('#listing-contact [name=city]').fill('札幌市中央区');
    await care.locator('#listing-contact [name=category]').selectOption('ベビーシッター');
    await care.locator('#listing-contact [name=description]').fill('QA専用に作成した架空の事業者紹介文です。実際の掲載や送信は行いません。');
    await care.locator('#listing-contact [name=listing_content_checked_at]').fill('2026-10-23');
    await care.locator('#listing-contact [name=listing_permission]').check();
    const carePayload=await care.evaluate(()=>{
      const f=document.querySelector('#listing-contact');
      const ok=window.MATESelfService.populate(f);
      return {ok,payload:f.querySelector('[name=listing_payload_b64]').value};
    });
    assert.equal(carePayload.ok,true);
    const careData=JSON.parse(Buffer.from(carePayload.payload.split('__')[1],'base64').toString('utf8'));
    assert.equal(careData.service,'CARE');
    assert.equal(careData.region,'北海道');
    assert.equal(careData.description.includes('QA専用'),true);
    assert.equal(Object.hasOwn(careData,'email'),false);
    await care.close();

    // Only the unlinked internal QA page uses direct GAS while public forms
    // remain unchanged. Intercept BOTH CAPTCHA script and POST within Playwright:
    // no application, mail, external Sheet data or real challenge is sent.
    for(const service of ['CARE','PLAY']){
      const p=await browser.newPage({viewport:{width:390,height:844}});
      let captured=null;
      // Production QA page remains disabled; only a mocked, locally fulfilled
      // HTML copy is enabled inside this browser test. Never touch live GAS.
      await p.route(BASE+'/direct-intake-test-20261025.html', route=>{
        const html=fs.readFileSync('direct-intake-test-20261025.html','utf8');
        assert.ok(html.includes('Object.freeze({enabled:false,'),'Public QA must remain closed');
        return route.fulfill({status:200,contentType:'text/html',
          body:html.replace('Object.freeze({enabled:false,','Object.freeze({enabled:true,')});
      });
      await p.route('https://challenges.cloudflare.com/turnstile/v0/api.js',route=>
        route.fulfill({status:200,contentType:'text/javascript',
          body:'document.querySelector("#mateDirectQaForm").insertAdjacentHTML("beforeend",\'<input type="hidden" name="cf-turnstile-response" value="qa-mocked-token-value-0000000000000">\');'}));
      await p.route('https://script.google.com/macros/s/**',async route=>{
        assert.equal(route.request().method(),'POST');
        captured=Object.fromEntries(new URLSearchParams(route.request().postData()));
        await route.fulfill({status:200,contentType:'text/html',body:'<h1>Mock GAS accepted: local-only</h1>'});
      });
      const response=await p.goto(BASE+'/direct-intake-test-20261025.html',{waitUntil:'networkidle'});
      assert.equal(response.status(),200);
      await p.locator('[name=service]').selectOption(service);
      await p.locator('[name=listing_permission]').check();
      await p.locator('[name=privacy_agree]').check();
      await p.locator('[name="cf-turnstile-response"]').waitFor({state:'attached'});
      assert.equal(await p.locator('#mateDirectQaForm').evaluate(el=>el.checkValidity()),true);
      await p.locator('button[type=submit]').click();
      try{
        await p.getByText('Mock GAS accepted: local-only').waitFor({timeout:12000});
      }catch(err){
        const diag=await p.evaluate(()=>({url:location.href,status:[...document.querySelectorAll('[role=status]')].map(e=>e.textContent),buttons:[...document.querySelectorAll('button[type=submit]')].map(e=>({disabled:e.disabled,text:e.textContent})),action:document.querySelector('#mateDirectQaForm')?.action}));
        throw Error('Internal QA form mock did not navigate: '+JSON.stringify({service,postIntercepted:!!captured,diag})+'; original='+String(err));
      }
      assert.ok(captured,'POST should have been intercepted');
      assert.equal(captured.service,service);
      assert.equal(captured.privacy_agree,'同意する');
      assert.ok(captured.submission_id.match(/^[a-f0-9-]{36}$/));
      assert.equal(captured['cf-turnstile-response'],'qa-mocked-token-value-0000000000000');
      assert.equal(captured.listing_permission,'内部テスト（一般公開・掲載承認は禁止）');
      assert.equal(captured.trial_referral_consent,undefined);
      assert.ok(captured.listing_payload_b64.startsWith('MATE_LISTING_V1__'));
      assert.ok(captured.description.includes('接続確認専用'));
      await p.close();
    }

    // CARE/PLAY consultation: verify native GAS POST and Turnstile fields.
    // Intercept navigation before it reaches Google; never send real email.
    for (const service of ['CARE','PLAY']) {
      const uri=service==='PLAY'?'/consult.html?service=PLAY':'/consult.html?service=CARE';
      const family=await checkPage(browser,uri,true);
      const form=family.locator('#consultForm');
      assert.equal(await form.evaluate(f=>f.checkValidity()),false,'missing email/consent');
      assert.equal(await family.locator('[name=guardianName]').getAttribute('required'),null);
      assert.equal(await family.locator('[name=phone]').getAttribute('required'),null);
      let captured=null;
      await family.route('https://script.google.com/macros/s/**',async route=>{
        assert.equal(route.request().method(),'POST');
        captured=Object.fromEntries(new URLSearchParams(route.request().postData()));
        await route.fulfill({status:200,contentType:'text/html',body:'<h1>Mock GAS consultation received, no mail</h1>'});
      });
      await family.locator('[name=email]').fill('qa@example.invalid');
      await family.locator('[name=privacy_agree]').check();
      await family.evaluate(()=>{
        const token=document.createElement('input');
        token.type='hidden';token.name='cf-turnstile-response';
        token.value='qa-local-mocked-token-do-not-verify';
        document.querySelector('#consultForm').appendChild(token);
      });
      assert.equal(await form.evaluate(f=>f.checkValidity()),true);
      await family.locator('#submitBtn').click();
      await family.getByText('Mock GAS consultation received, no mail').waitFor();
      assert.equal(captured.intake_type,'family_consult');
      assert.equal(captured.service,service);
      assert.equal(captured.email,'qa@example.invalid');
      assert.equal(captured.privacy_agree,'同意する');
      assert.equal(captured['cf-turnstile-response'],'qa-local-mocked-token-do-not-verify');
      assert.ok(/^[a-f0-9-]{36}$/.test(captured.submission_id));
      assert.ok(!captured.guardianName && !captured.phone,'optional personal fields remain empty');
      assert.equal(captured.referral_interest,undefined,'no automatic referral permission');
      await family.close();
    }

    let spark = await checkPage(browser,'/spark/');
    assert.equal(await spark.locator('#faq .mate-help-question').count(),4,'SPARK FAQ should expose four questions');
    assert.equal(await spark.locator('#faq .mate-help-service').count(),3,'SPARK cross-service navigation');
    // Empty state offers consultation; a legitimately published school instead
    // renders its verified listing. Do not assume schools.json must stay empty.
    const liveSchools=JSON.parse(fs.readFileSync('spark/schools.json','utf8'))
      .filter(s=>s&&s.approved===true&&s.id&&s.name);
    if(liveSchools.length){
      for(const school of liveSchools){
        assert.equal(await spark.locator('#cards [data-school-id="'+school.id+'"]').count(),1,
          'approved SPARK school should appear in search results');
      }
    }else{
      assert.equal(await spark.locator('#cards a[href="https://care.kosodatemate.jp/consult.html?service=SPARK"]').count(),1,
        'SPARK empty results should guide parents to consultation');
    }
    await spark.locator('#faq .mate-help-question summary').first().click();
    assert.ok(await spark.locator('#faq .mate-help-question').first().evaluate(el=>el.open),'SPARK FAQ details should open by keyboard/click');
    assert.equal(await spark.locator('#faq a[data-mate-cta="listing"]').count(),1,'SPARK listing CTA');
    // FAQ interaction scrolls the page; restore top before comparing hero/ABOUT geometry.
    await spark.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';window.scrollTo(0,0);});

    const sparkFold=await spark.evaluate(()=>({
      hero:document.querySelector('.hero').getBoundingClientRect().height,
      introTop:document.querySelector('.spark-introduction').getBoundingClientRect().top+window.scrollY,
      imageTop:document.querySelector('.hero-visual').getBoundingClientRect().top+window.scrollY,
      heroTop:document.querySelector('.hero').getBoundingClientRect().top+window.scrollY,
      copyLeft:document.querySelector('.hero .tagline').getBoundingClientRect().left
    }));
    // CARE deliberately layers part of its hero behind the header. Match the
    // actual ABOUT fold location, not raw DOM hero height.
    assert.ok(Math.abs(sparkFold.hero-careFold.hero)<=2,'SPARK hero must match CARE height: '+JSON.stringify({careFold,sparkFold}));
    assert.ok(Math.abs(sparkFold.copyLeft-careFold.copyLeft)<=6,'SPARK copy should align with CARE left gutter: '+JSON.stringify({careFold,sparkFold}));
    assert.ok(Math.abs(sparkFold.introTop-careFold.introTop)<=18,
      'SPARK ABOUT must begin in the same viewport region as CARE: '+JSON.stringify({careFold,sparkFold}));
    assert.ok(Math.abs(sparkFold.heroTop)<=2,'SPARK image starts flush with viewport behind navigation');
    assert.ok(Math.abs(sparkFold.imageTop-sparkFold.heroTop)<=2,
      'SPARK image must begin immediately below header: '+JSON.stringify(sparkFold));
    // Avoid stretching the original three-panel activity montage (robot/music/sports).
    const sparkImages=await spark.evaluate(()=>({
      scene: getComputedStyle(document.querySelector('.scene-sprite-code')).backgroundSize,
      heroFit:getComputedStyle(document.querySelector('.hero-visual')).objectFit,
      icon:document.querySelector('link[rel="icon"]')?.getAttribute('href'),
      heroLoaded:document.querySelector('.hero-visual')?.naturalWidth>0
    }));
    assert.ok(['300%','300% auto'].includes(sparkImages.scene),'SPARK scene montage must retain aspect ratio');
    assert.equal(sparkImages.heroFit,'contain','SPARK family photograph must not be stretched or cropped');
    assert.ok(sparkImages.icon?.startsWith('favicon.svg'));
    assert.equal(sparkImages.heroLoaded,true);
    const sparkIdentity=await spark.evaluate(()=>({
      heading:document.querySelector('#discover .discovery-header h2')?.textContent?.trim(),
      headingAlign:getComputedStyle(document.querySelector('#discover .discovery-header')).textAlign,
      headingSize:parseFloat(getComputedStyle(document.querySelector('#discover h2')).fontSize),
      sectionLabel:document.querySelector('#discover .section-label')?.textContent?.trim(),
      photoBackground:getComputedStyle(document.querySelector('.hero-art')).backgroundImage,
      wash:getComputedStyle(document.querySelector('.hero-art'),'::after').backgroundImage,
      washLayer:getComputedStyle(document.querySelector('.hero-art'),'::after').zIndex,
      mask:getComputedStyle(document.querySelector('.hero-visual')).maskImage,
      frame:(()=>{const image=document.querySelector('.hero-visual'),box=image.getBoundingClientRect(),hero=document.querySelector('.hero-inner').getBoundingClientRect();return {x:box.x,right:box.right,top:box.top,heroTop:hero.top,height:box.height,heroHeight:hero.height,viewport:innerWidth,naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight}})(),
      discoveryBackground:getComputedStyle(document.querySelector('#discover')).backgroundColor,
      privacyNoticeCount:document.querySelectorAll('#discover .privacyComfort').length
    }));
    assert.equal(sparkIdentity.heading,'次の「好き」を、見つけよう。');
    assert.equal(sparkIdentity.sectionLabel,'FIND YOUR MATE');
    assert.equal(sparkIdentity.headingAlign,'left','SPARK FIND YOUR MATE should align with CARE heading');
    assert.equal(sparkIdentity.headingSize,28,'Shared desktop FIND title scale');
    assert.equal(sparkIdentity.discoveryBackground,'rgb(255, 255, 255)','SPARK FIND section should match CARE white background');
    assert.equal(sparkIdentity.privacyNoticeCount,0,'SPARK privacy notice should remain removed');
    assert.ok(sparkIdentity.photoBackground.includes('linear-gradient'),'SPARK photo backdrop should be a gradient');
    assert.ok(sparkIdentity.wash.includes('linear-gradient'),'SPARK hero should fade into white like CARE');
    assert.equal(sparkIdentity.washLayer,'3','SPARK photo wash must visibly overlay the image, not sit behind it');
    assert.ok(sparkIdentity.wash.includes('linear-gradient'),'SPARK photograph must have the visible white edge gradient, independent of browser mask support');
    assert.ok(Math.abs(sparkIdentity.frame.heroHeight-careFold.hero)<=2,'SPARK hero height must match CARE');
    assert.ok(Math.abs(sparkIdentity.frame.top-sparkIdentity.frame.heroTop)<=2,'SPARK family photo must begin at header-adjacent hero top');
    assert.ok(sparkIdentity.frame.heroHeight>=560&&sparkIdentity.frame.heroHeight<=720,
      'SPARK full-bleed hero keeps text readable at its restored original height');
    assert.ok(sparkIdentity.frame.x>=0&&sparkIdentity.frame.right<=sparkIdentity.frame.viewport+5,
      'SPARK photo frame stays within the viewport');
    assert.ok(sparkIdentity.frame.height>=560&&sparkIdentity.frame.height<=720,
      'SPARK full-bleed photograph fills the hero without stretching');
    if(liveSchools.length){
      await spark.waitForFunction(n=>document.querySelector('#cards article.card')?.dataset.schoolId===n[0].id,
        liveSchools);
      const visibleCards=await spark.locator('#cards article.card').count();
      assert.ok(visibleCards>=liveSchools.length&&visibleCards<=24,'SPARK shows verified owner schools before a maximum of 24 total cards');
      assert.equal(await spark.locator('#sparkPager').isHidden(),false,'SPARK reference directory paginates after 24 cards');
    }else{
      await spark.waitForFunction(() => document.querySelector('#status')?.textContent.includes('掲載準備中'));
      assert.equal(await spark.locator('#cards article.card').count(),0);
    }
    assert.ok((await spark.locator('#demoBanner').innerText()).includes('最新の料金'));
    assert.equal(await spark.locator('a[href="?demo=1#discover"]').count(),0,
      'No public demo link; QA-only demo still requires explicit query');
    await spark.close();
    spark = await checkPage(browser,'/spark/?demo=1');
    await spark.waitForFunction(() => document.querySelectorAll('#cards article.card').length===12);
    assert.ok((await spark.locator('#demoBanner').innerText()).includes('架空'));
    assert.equal(await spark.locator('#trial').isDisabled(),true);
    assert.equal(await spark.locator('#selectionBar').isHidden(),true);
    await spark.locator('#region').selectOption('東京都');
    assert.equal(await spark.locator('#cards article.card').count(),3);
    await spark.locator('#reset').click();
    assert.equal(await spark.locator('#cards article.card').count(),12);
    await spark.locator('#cards [data-detail]').first().click();
    assert.equal(await spark.locator('#detailDialog').evaluate(x=>x.open),true);
    await spark.locator('#closeDetail').click();
    await spark.locator('#cards [data-fav]').first().click();
    await spark.locator('#favoriteOnly').click();
    assert.equal(await spark.locator('#cards article.card').count(),1);
    await spark.locator('#favoriteOnly').click();
    await spark.locator('#cards [data-pick]').first().click();
    assert.equal(await spark.locator('#selectionBar').isVisible(),true);
    assert.equal(await spark.locator('#compare').isEnabled(),true);
    await spark.locator('#compare').click();
    assert.equal(await spark.locator('#compareDialog').evaluate(x=>x.open),true);
    await spark.locator('#closeCompare').click();
    assert.equal(await spark.locator('#trial').isDisabled(),true);
    await spark.close();

    const partner = await checkPage(browser,'/spark/partners.html');
    // Free production-only form remains hidden on localhost / GitHub Pages.
    assert.equal(await partner.locator('#partnerForm').isHidden(),true);
    await partner.close();

    for (const pathname of ['/spark/privacy.html','/spark/terms.html','/spark/disclaimer.html','/spark/operator.html','/operator.html','/privacy.html']) {
      const page = await checkPage(browser,pathname);
      await page.close();
    }

    // PLAY's public CMS remains separate, but owners can self-register through MATE.
    const play=await checkPage(browser,'/play-listing.html');
    assert.equal(await play.locator('#listing-contact [name=service]').inputValue(),'PLAY');
    assert.equal(await play.locator('#listing-contact').getAttribute('data-mate-direct-listing'),'true');
    assert.equal(await play.locator('#listing-contact button[type=submit]').isEnabled(),true);
    assert.match(await play.locator('#listing-contact').getAttribute('action'),/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/);
    assert.equal(await play.locator('#listing-contact [name=privacy_agree]').count(),1);
    assert.equal(await play.locator('#listing-contact .cf-turnstile').count(),1);
    await play.locator('#listing-contact [name=company]').fill('QA親子体験');
    await play.locator('#listing-contact [name=website]').fill('https://example.org/');
    await play.locator('#listing-contact [name=region]').selectOption('福岡県');
    await play.locator('#listing-contact [name=city]').fill('福岡市博多区');
    await play.locator('#listing-contact [name=category]').selectOption('科学・実験');
    await play.locator('#listing-contact [name=ageMin]').fill('6');
    await play.locator('#listing-contact [name=ageMax]').fill('12');
    await play.locator('#listing-contact [name=trialPrice]').fill('2000');
    await play.locator('#listing-contact [name=ages]').selectOption('小学生');
    await play.locator('#listing-contact [name=description]').fill('QA専用の家族向け体験プログラムです。実際の送信・公開は行われないテストです。');
    await play.locator('#listing-contact [name=listing_content_checked_at]').fill('2026-10-23');
    await play.locator('#listing-contact [name=listing_permission]').check();
    const playPayload=await play.evaluate(()=>{
      const f=document.querySelector('#listing-contact');
      return {ok:window.MATESelfService.populate(f),payload:f.querySelector('[name=listing_payload_b64]').value};
    });
    assert.equal(playPayload.ok,true);
    assert.equal(JSON.parse(Buffer.from(playPayload.payload.split('__')[1],'base64').toString('utf8')).service,'PLAY');
    assert.equal(await play.locator('#listing-contact').getAttribute('data-thanks'),null, 'GAS shows its own receipt instead of FormSubmit redirect');
    await play.close();

    const old = await browser.newPage();
    await old.goto(BASE + '/spark/compare.html');
    await old.waitForURL(/\/spark\/$/, {timeout:10000});
    await old.close();

    // Simulate the production origin and approved data WITHOUT contacting Firebase
    // or delivering a form. Tests both closed and operator-enabled trial states.
    async function simulatedProduction(trialEnabled) {
      const p=await browser.newPage({viewport:{width:1366,height:768}});
      await p.route('https://formsubmit.co/**', route => route.abort());
      // Prevent a real challenge from rendering inside the simulated Firebase
      // origin. The server-side CAPTCHA is validated by GAS separately.
      await p.route('https://challenges.cloudflare.com/turnstile/v0/api.js',
        route=>route.fulfill({status:200,contentType:'text/javascript',body:'/* SPARK browser mock: no external Turnstile challenge */'}));
      await p.route('https://script.google.com/macros/s/**',route=>route.abort());
      const fakeSchool={
        id:'fake-approved-test-only', name:'QA掲載許諾済みダミー教室', region:'東京都',
        area:'文京区', station:'千石駅', category:'プログラミング',
        ages:['小学生'], ageMin:6, ageMax:12, monthlyPrice:8000,
        weekdays:['火','土'], description:'QA用の架空データ（本番公開しない）',
        url:'https://example.org/', approved:true, acceptsTrial:true,
        demo:false
      };
      await p.route('https://mate-spark.web.app/**', async route=>{
        const req=route.request();
        if(req.method()!=='GET') return route.abort();
        const u=new URL(req.url());
        if(u.pathname==='/schools.json')return route.fulfill({
          contentType:'application/json',body:JSON.stringify([fakeSchool])
        });
        if(u.pathname==='/config.json')return route.fulfill({
          contentType:'application/json',body:JSON.stringify({
            applyEnabled:false,trialIntakeEnabled:trialEnabled
          })
        });
        const path=require('node:path');
        let name=decodeURIComponent(u.pathname);
        if(name==='/')name='/index.html';
        const file=path.resolve('spark', '.'+name);
        if(!file.startsWith(path.resolve('spark')+path.sep)||!fs.existsSync(file)){
          return route.fulfill({status:404,body:'Not found'});
        }
        return route.fulfill({
          contentType:name.endsWith('.svg')?'image/svg+xml':name.endsWith('.js')?'text/javascript':name.endsWith('.png')?'image/png':'text/html',
          body:fs.readFileSync(file)
        });
      });
      const pageResponse=await p.goto('https://mate-spark.web.app/',{waitUntil:'networkidle'});
      assert.equal(pageResponse.status(),200);
      await p.waitForFunction(()=>document.querySelectorAll('#cards article.card').length===24 && document.querySelector('#cards [data-school-id]'));
      // Keyboard activation tests the real comparison button without flaky
      // viewport pointer interception by sticky header or lazy card imagery.
      await p.locator('[data-pick]').first().focus();
      await p.keyboard.press('Enter');
      // Family-to-MATE grouped consultations are allowed, but a partner trial
      // is not booked or submitted by the comparison button.
      assert.equal(await p.locator('#trial').isEnabled(),true,
        'Selected verified schools can be sent to MATE support for consultation');
      assert.ok((await p.locator('#trial').innerText()).includes('無料相談'));
      assert.equal(await p.locator('#trialForm').isHidden(),true,
        'Legacy direct trial POST form stays disabled regardless of flags');
      // The school-owner listing intake should appear on approved Firebase hosts.
      // Simulated Firebase serves all site files locally, but external
      // Turnstile/Google scripts may keep the network busy indefinitely.
      // Wait for our actual form readiness, not for third-party network idle.
      await p.goto('https://mate-spark.web.app/partners.html',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>{
        const f=document.querySelector('#partnerForm');
        return f && !f.hidden && !!f.querySelector('.cf-turnstile') &&
          /^https:\/\/script\.google\.com\/macros\/s\//.test(f.action);
      });
      assert.equal(await p.locator('#partnerForm').isHidden(),false);
      assert.match(await p.locator('#partnerForm').getAttribute('action'),/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/);
      assert.equal(await p.locator('#partnerForm').getAttribute('data-mate-direct-listing'),'true');
      const photos=p.locator('#partnerForm .mate-image-fields');
      assert.equal(await photos.isVisible(),true,'SPARK hosted photo picker visible');
      await photos.locator('input[type=file]').setInputFiles('assets/mate-care-scene-urgent-v2.webp');
      await p.waitForFunction(()=>document.querySelector('#partnerForm [data-photo-preview] img')?.complete===true);
      assert.equal(await photos.locator('[data-photo-preview] img').count(),1);
      await photos.locator('[data-photo-preview] button').click();
      assert.equal(await photos.locator('[data-photo-preview] img').count(),0);

      assert.equal(await p.locator('#partnerForm button[type=submit]').isEnabled(),true);
      assert.equal(await p.locator('#partnerForm .cf-turnstile').count(),1);
      assert.equal(await p.locator('#partnerForm [name=privacy_agree]').count(),1);
      assert.equal(await p.locator('#partnerForm').evaluate(x=>x.checkValidity()),false);
      // Test independent SPARK self-service data generation on the simulated Firebase host.
      await p.locator('#partnerForm [name=company]').fill('QA架空教室');
      await p.locator('#partnerForm [name=website]').fill('https://example.org/');
      await p.locator('#partnerForm [name=region]').selectOption('大阪府');
      await p.locator('#partnerForm [name=city]').fill('大阪市北区');
      await p.locator('#partnerForm [name=category]').selectOption('音楽');
      await p.locator('#partnerForm [name=gradeFrom]').selectOption('e1');
      await p.locator('#partnerForm [name=gradeTo]').selectOption('e6');
      await p.locator('#partnerForm [name=description]').fill('子どもの興味を深めることを目指す、QA専用の架空の教室紹介文です。');
      await p.locator('#partnerForm [name=listing_content_checked_at]').fill('2026-10-23');
      await p.locator('#partnerForm [name=listing_permission]').check();
      const pPayload=await p.evaluate(()=>{
        const f=document.querySelector('#partnerForm');
        return {ok:window.MATESelfService.populate(f),payload:f.querySelector('[name=listing_payload_b64]').value};
      });
      assert.equal(pPayload.ok,true);
      assert.equal(JSON.parse(Buffer.from(pPayload.payload.split('__')[1],'base64').toString('utf8')).region,'大阪府');
      const gradeData=JSON.parse(Buffer.from(pPayload.payload.split('__')[1],'base64').toString('utf8'));
      assert.equal(gradeData.ages,'小学生');
      assert.equal(gradeData.ageMin,'6');
      assert.equal(gradeData.ageMax,'12');
      // Never submit any form. The mailbox has not been verified.
      await p.close();
    }
    await simulatedProduction(false);
    await simulatedProduction(true);

    const playOperator=await checkPage(browser,'/play-operator.html',true);
    assert.equal(await playOperator.locator('h1').innerText(),'運営事務局');
    await playOperator.close();
    for (const pathname of ['/','/contact.html','/spark/','/spark/partners.html']) {
      const page=await checkPage(browser,pathname,true);
      if(pathname==='/'){
        assert.equal(await page.locator('.privacyComfort').count(),0);
      }
      if(pathname==='/spark/'){
        if(liveSchools.length){
          await page.waitForFunction(()=>document.querySelectorAll('#cards article.card').length===24);
          assert.equal(await page.locator('#cards article.card').count(),24,
            'Mobile SPARK displays first 24 approved/editorial cards');
          assert.equal(await page.locator('#sparkPager').isHidden(),false);
        }else{
          await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('掲載準備中'));
          assert.equal(await page.locator('#cards article.card').count(),0);
        }
        assert.equal(await page.locator('#trial').isDisabled(),true);
        assert.equal(await page.locator('#selectionBar').isHidden(),true);
        assert.equal(await page.locator('.nav a[href="#mission"]').isVisible(),true);
        const mobileHero=await page.evaluate(()=>({
          gradient:getComputedStyle(document.querySelector('.hero')).backgroundImage,
          wash:getComputedStyle(document.querySelector('.hero-art'),'::after').backgroundImage,
          headingAlign:getComputedStyle(document.querySelector('#discover .discovery-header')).textAlign
        }));
        assert.ok(mobileHero.gradient.includes('linear-gradient'));
        assert.ok(mobileHero.wash.includes('linear-gradient'));
        assert.equal(mobileHero.headingAlign,'left');
      }
      await page.close();
    }
    const careMobileScene=await checkPage(browser,'/',true);
    const sceneMobile=await careMobileScene.locator('.scene .cards .card .pic img').evaluateAll(imgs=>imgs.map(img=>({
      src:img.getAttribute('src'),fit:getComputedStyle(img).objectFit,
      frame:img.parentElement.getBoundingClientRect().toJSON(),naturalWidth:img.naturalWidth
    })));
    for(const idx of [0,1,3]) {
      const p=sceneMobile[idx];
      assert.ok(p.naturalWidth>0 && Math.abs(p.frame.width/p.frame.height-1.5)<.025,'CARE mobile photos in 3:2 undistorted frames');
      assert.equal(p.fit,'cover','CARE mobile fills photo frames without stretching');
    }
    assert.equal(await careMobileScene.locator('.scene .cards').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length),2,
      'CARE mobile scene should match SPARK two-column layout');
    await careMobileScene.close();
    // Narrow mobile audit at 320px and 375px for all first-party MATE pages.
    // This never submits a form; it only checks rendering, layout and loaded assets.
    for (const width of [320,375]) {
      for (const route of ['/','/spark/','/consult.html?service=CARE','/consult.html?service=PLAY','/play-listing.html','/spark/privacy.html']) {
        const p=await checkPage(browser,route,true,width);
        const size=await p.evaluate(()=>({
          contentWidth:document.documentElement.scrollWidth,
          viewportWidth:innerWidth,
          tinyBody:document.body.getBoundingClientRect().width
        }));
        assert.ok(size.contentWidth<=width+4,route+' overflow at '+width+'px: '+JSON.stringify(size));
        await p.close();
      }
    }
    // Photo-upload UI end-to-end browser exercise on localhost only.
    // Uses real first-party WebP bytes and never submits any form.
    // SPARK's form is intentionally disabled on localhost; it is exercised on
    // the simulated approved Firebase hostname inside simulatedProduction().
    for(const route of ['/contact.html','/play-listing.html']){
      const p=await checkPage(browser,route,true);
      const media=p.locator('.mate-image-fields');
      assert.equal(await media.isVisible(),true,route+' photo intake should be on');
      const picker=media.locator('input[type=file]');
      await picker.setInputFiles('assets/mate-care-scene-urgent-v2.webp');
      await p.waitForFunction(()=>document.querySelector('.mate-image-fields [data-photo-preview] img')?.complete===true);
      assert.equal(await media.locator('[data-photo-preview] img').count(),1,route+' photo preview');
      assert.equal(await media.locator('[name=listing_image_rights]').count(),1,route+' explicit rights consent');
      await media.locator('[data-photo-preview] button').click();
      assert.equal(await media.locator('[data-photo-preview] img').count(),0,route+' removable preview');
      assert.equal(await media.locator('[data-photo-count]').innerText().then(x=>x.includes('0 / 5')),true);
      await p.close();
    }
    // Static approved-photo gallery interaction, without actual publication.
    const photoTest=await checkPage(browser,'/',true);
    const imagePath=require('node:path').resolve('assets/mate-care-scene-urgent-v2.webp');
    await photoTest.route('**/assets/partner-media/care/**',route=>route.fulfill({
      status:200,contentType:'image/webp',body:fs.readFileSync(imagePath)
    }));
    await photoTest.evaluate(()=>{
      const container=document.createElement('div');container.id='qa-photos';document.body.appendChild(container);
      const appId='01234567-89ab-4cde-8f01-23456789abcd';
      const urls=[1,2,3].map((n)=>'/assets/partner-media/care/'+appId+'/'+String(n).padStart(2,'0')+'-1234567890abcdef.jpg');
      container.innerHTML=window.MATEGallery.render({name:'QA非公開',category:'訪問保育',images:urls},'CARE');
    });
    assert.equal(await photoTest.locator('#qa-photos .mate-photo-slides img').count(),3);
    assert.equal(await photoTest.locator('#qa-photos .mate-photo-count').innerText(),'1 / 3');
    await photoTest.locator('#qa-photos .mate-photo-next').click();
    assert.equal(await photoTest.locator('#qa-photos .mate-photo-count').innerText(),'2 / 3');
    await photoTest.locator('#qa-photos .mate-photo-prev').click();
    assert.equal(await photoTest.locator('#qa-photos .mate-photo-count').innerText(),'1 / 3');
    await photoTest.close();
    // Real local browser verification of business onboarding: use current
    // public records, never a fabricated approved listing in production.
    const approvedRows=JSON.parse(fs.readFileSync('data.json','utf8'));
    const approvedExample=approvedRows.find(r=>r&&r.verified===true&&r.status==='掲載許可'&&typeof r.id==='string'&&/^mate_care_[a-z0-9]+$/.test(r.id)&&typeof r.name==='string'&&r.name.trim());
    for(const mobile of [false,true]){
      const business=await checkPage(browser,'/business.html',mobile);
      const box=business.locator('#approved-listing-example');
      if(approvedExample){
        await box.waitFor({state:'visible',timeout:5000});
        assert.equal(await business.locator('#approved-listing-example-name').innerText(),approvedExample.name);
        const detail=business.locator('#approved-listing-example-link');
        assert.equal(await detail.getAttribute('href'),'provider.html?id='+encodeURIComponent(approvedExample.id));
        await detail.click();
        await business.waitForURL('**/provider.html?id='+encodeURIComponent(approvedExample.id));
        await business.locator('#name').waitFor({state:'visible'});
        await business.waitForFunction(expected=>document.getElementById('name').textContent===expected,approvedExample.name);
        await business.goBack({waitUntil:'networkidle'});
        await box.waitFor({state:'visible'});
        await box.locator('a[href="#apply"]').click();
        assert.equal(new URL(business.url()).hash,'#apply');
      }else{
        assert.equal(await box.isVisible(),false,'no example without a current approved record');
      }
      await business.close();
    }
    // No data, unapproved rows, and fetch failure must hide the entire example
    // even when a prior visit has shown a real approved business.
    for(const response of [
      {status:200,contentType:'application/json',body:'[]'},
      {status:200,contentType:'application/json',body:JSON.stringify([{id:'mate_care_qa',name:'QA未承認',verified:false,status:'掲載許可'}])},
      {status:503,contentType:'text/plain',body:'unavailable'}
    ]){
      const page=await browser.newPage({viewport:{width:390,height:844}});
      await page.route(/https?:\/\/www\.googletagmanager\.com\/.*/,route=>route.abort());
      await page.route(BASE+'/data.json',route=>route.fulfill(response));
      await page.goto(BASE+'/business.html',{waitUntil:'networkidle'});
      assert.equal(await page.locator('#approved-listing-example').isVisible(),false,'example fails closed');
      assert.equal(await page.locator('#approved-listing-example-link').getAttribute('href'),null);
      assert.ok(await page.locator('#apply').isVisible(),'free application still accessible');
      await page.close();
    }
    // Public-site read-only probes. Sources outside this repo may block automation.
    // Navigation and screenshots only; never submit forms or send emails.
    const liveSites=[
      ['care-live','https://kosuke-saito0807.github.io/mate/'],
      ['spark-live','https://mate-spark.web.app/'],
      ['spark-original','https://naraico.kosuke-saito0807.chatgpt.site/'],
      ['play-original','https://mate-play.kosuke-saito0807.chatgpt.site/']
    ];
    for (const [name,url] of liveSites) {
      const p=await browser.newPage({viewport:{width:1366,height:820}});
      await p.route(/https?:\/\/(?:www\.)?formsubmit\.co\/.*/,route=>route.abort());
      try{
        const resp=await p.goto(url,{waitUntil:'domcontentloaded',timeout:22000});
        await p.waitForTimeout(2100);
        const details={
          label:name,status:resp?.status()??0,actual:p.url(),
          title:(await p.title()).slice(0,100),
          text:(await p.locator('body').innerText()).slice(0,300).replace(/\n/g,' ')
        };
        await p.screenshot({path:SAVE+'/live-'+name+'.png',fullPage:true,timeout:12000});
        console.log('LIVE_AUDIT '+JSON.stringify(details));
        if(name==='spark-original'||name==='play-original'){
          const media=await p.evaluate(()=>{
            const safeSrc=(s)=>{try{const u=new URL(s,location.href);return u.origin+u.pathname}catch{return String(s).slice(0,150)}};
            const imgs=[...document.images].map(x=>({
              alt:(x.alt||'').slice(0,90),width:x.naturalWidth,height:x.naturalHeight,
              url:safeSrc(x.currentSrc||x.src)
            })).filter(x=>x.width>70&&x.height>50).slice(0,25);
            const backs=[...document.querySelectorAll('section,header,div')].map(x=>{
              const bg=getComputedStyle(x).backgroundImage;
              if(!bg||bg==='none'||x.clientWidth<290||x.clientHeight<110)return null;
              return {className:String(x.className).slice(0,65),id:x.id,
                width:x.clientWidth,height:x.clientHeight,
                background:bg.replace(/url\(["']?(.*?)["']?\)/g,(all,url)=>'url('+safeSrc(url)+')').slice(0,350)};
            }).filter(Boolean).slice(0,18);
            return {images:imgs,backgrounds:backs};
          });
          console.log('MEDIA_AUDIT '+name+' '+JSON.stringify(media).slice(0,8000));
        }
      }catch(e){
        console.log('LIVE_AUDIT_FAILED '+name+' '+String(e.message).slice(0,250));
      }finally{await p.close();}
    }
    process.stdout.write('PASS: CARE/SPARK navigation, assets, filtering, favorites, comparison, mobile layouts, static intake safety.\n');
  } finally {
    await browser.close();
  }
}
main().catch(err => { console.error(err); process.exitCode=1; });
