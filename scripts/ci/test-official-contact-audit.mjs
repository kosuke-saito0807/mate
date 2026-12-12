import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = readFileSync('scripts/mate_auto_ops_v4.gs', 'utf8');
const context = vm.createContext({ console });
vm.runInContext(script, context, { timeout: 4000, filename: 'mate_auto_ops_v4.gs' });
const contact = (markup, base) => context.mateV4ContactLink_(markup, base);

test('prefer a first-party business contact over a general customer support link', () => {
  const html = [
    '<a href="/support/contact/">一般のお客様向けお問い合わせ</a>',
    '<a href="https://other.example.org/partner/contact">他社の協業窓口</a>',
    '<a href="/corporate/partners/contact/">法人向け事業提携・お問い合わせ</a>'
  ].join('');
  assert.equal(contact(html, 'https://example.co.jp/service/'),
    'https://example.co.jp/corporate/partners/contact/');
});

test('general same-host contact is still used when partnership page absent', () => {
  const html = '<a href="/info">会社案内</a><a href="/contact/">お問い合わせ</a>';
  assert.equal(contact(html, 'https://example.co.jp/service/'),
    'https://example.co.jp/contact/');
});

test('reject emails, external hosts, anchors and non-https addresses', () => {
  const html = [
    '<a href="mailto:info@example.co.jp">法人お問い合わせ</a>',
    '<a href="https://external.test/contact">外部問い合わせ</a>',
    '<a href="#contact">お問い合わせ</a>',
    '<a href="//example.co.jp/contact">Protocol relative contact</a>',
    '<a href="http://example.co.jp/contact">Old HTTP</a>'
  ].join('');
  assert.equal(contact(html, 'https://example.co.jp/'), '');
});

test('consider linked first-party page when link text says inquiries', () => {
  const html = '<a href="./form/?type=corporate">お問い合わせ</a>';
  assert.equal(contact(html, 'https://example.co.jp/'),
    'https://example.co.jp/form/?type=corporate');
});

test('public contact parser does not infer sales permission or send email', () => {
  assert.ok(!/GmailApp\.sendEmail|MailApp\.sendEmail/.test(
    script.slice(script.indexOf('function mateV4AuditLinkUrl_('),
      script.indexOf('function mateV4SalesRefusal_('))));
  const email = context.mateV4PublishedEmails_(
    '<a href="mailto:info@company-contact.jp">公開会社窓口</a>');
  assert.equal(email.length, 1);
  assert.equal(email[0], 'info@company-contact.jp');
});

test('audit dates and retry classes distinguish missing mailbox from transient fetch errors', () => {
  assert.equal(context.mateV4AuditDate_('WEB_DISCOVERY new prospect'), '');
  assert.equal(context.mateV4AuditDate_('AUTO_AUDIT 2026-11-30 公式HTTPSページ取得不可'), '2026-11-30');
  assert.equal(context.mateV4AuditRetryDays_('公式HTTPSページ取得不可'), 2);
  assert.equal(context.mateV4AuditRetryDays_('企業の公開窓口メールを一意に確認できず'), 3);
  assert.equal(context.mateV4AuditRetryDays_('既存メールは公式ページで確認できず'), 3);
  assert.equal(context.mateV4AuditRetryDays_('公式事業者サイトで業務用メール掲載確認'), 14);
  assert.ok(script.includes("if(lastAudit&&!recheckHeld&&mateV4Fresh_(lastAudit,mateV4AuditRetryDays_(note)))continue;"));
  assert.ok(script.indexOf("mateV4AuditDate_(a['最終確認結果']).localeCompare") <
    script.indexOf("mateV4FitScore_(b)-mateV4FitScore_(a)", script.indexOf("eligibleServices.forEach(service=>buckets")));
});

test('resolve ordinary links from bare homepage and preserve the www origin',()=>{
  assert.equal(contact('<a href="contact/">お問い合わせ</a>','https://www.example.co.jp'),
    'https://www.example.co.jp/contact/');
  assert.equal(contact('<a href="/business/contact/">法人向け</a>','https://www.example.co.jp/'),
    'https://www.example.co.jp/business/contact/');
  assert.equal(contact('<a href="../contact/">お問い合わせ</a>','https://example.co.jp/service/kids/'),
    'https://example.co.jp/service/contact/');
  assert.equal(contact('<a href="./contact/">お問い合わせ</a>','https://example.co.jp/service.html'),
    'https://example.co.jp/contact/');
});
test('company label discovers opaque same-host paths but ignores unrelated assets',()=>{
  assert.equal(context.mateV4CompanyLink_(
    '<link href="/company.css"><a href="page/12">会社概要</a>','https://www.example.co.jp'),
    'https://www.example.co.jp/page/12');
  assert.equal(contact('<link href="/business.css"><a href="/contact/">お問い合わせ</a>','https://example.co.jp/'),
    'https://example.co.jp/contact/');
});
test('relative resolver rejects external hosts, unsafe schemes and credentials',()=>{
  for(const href of ['//other.co.jp/contact','https://other.co.jp/contact','https://example.co.jp@other.co.jp/contact','javascript:alert(1)','mailto:info@other.co.jp','#contact','?contact=1','/bad\\path']){
    assert.equal(context.mateV4AuditLinkUrl_(href,'https://example.co.jp/'),'');
  }
});

test('idle audit reserves at most one slot per hour, rotates service, and never sends',()=>{
  const props={};
  const p={getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v;}};
  const calls=[];
  const original=context.mateV4AuditOfficialContacts;
  try{
    context.mateV4AuditOfficialContacts=(deadline,cap,service)=>{
      calls.push({deadline,cap,service});
      assert.equal(props.MATE_FAST_CONTACT_AUDIT_LAST_HOUR!==undefined,true);
      return {checked:1,eligible:0,discovered:0,outcomes:{budgetDeferred:0}};
    };
    assert.match(context.mateV4TryIdleContactAudit_(p,'2026-12-12 10:14:00'),/CHECKED=1,READY=0/);
    assert.equal(context.mateV4TryIdleContactAudit_(p,'2026-12-12 10:29:00'),'ALREADY_CHECKED');
    assert.equal(calls.length,1);
    assert.equal(calls[0].cap,1);
    assert.equal(calls[0].service,'SPARK');
    assert.match(context.mateV4TryIdleContactAudit_(p,'2026-12-12 11:14:00'),/CHECKED=1/);
    assert.equal(calls[1].service,'PLAY');
    props.MATE_FAST_CONTACT_AUDIT='OFF';
    assert.equal(context.mateV4TryIdleContactAudit_(p,'2026-12-12 12:14:00'),'OFF');
    delete props.MATE_FAST_CONTACT_AUDIT;
    props.MATE_PUBLIC_SITE_AUDIT='OFF';
    assert.equal(context.mateV4TryIdleContactAudit_(p,'2026-12-12 12:14:00'),'OFF');
    delete props.MATE_PUBLIC_SITE_AUDIT;
    context.mateV4AuditOfficialContacts=()=>{throw Error('temporary failure')};
    assert.equal(context.mateV4TryIdleContactAudit_(p,'2026-12-12 12:14:00'),'FAILED_NO_SEND');
    assert.equal(context.mateV4TryIdleContactAudit_(p,'2026-12-12 12:29:00'),'ALREADY_CHECKED');
    const source=script.slice(script.indexOf('function mateV4TryIdleContactAudit_('),script.indexOf('function mateV4FastOutreachCycle(){'));
    assert.ok(!/GmailApp|MailApp|mateV4SendOutreach/.test(source));
  }finally{context.mateV4AuditOfficialContacts=original;}
});
