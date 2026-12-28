const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('scripts/mate_auto_ops_v4.gs','utf8');
const campaign=source.slice(source.indexOf("const subject='【MATE '+service"),source.indexOf("// Reserve before external send"));
assert.ok(campaign.includes("'ご担当者様'"),'production greeting must follow approved outreach copy');
assert.ok(campaign.includes("MATE SPARKの無料掲載をご案内します"),'SPARK copy preserved');
assert.ok(campaign.includes("https://care.kosodatemate.jp/operator.html"),'official operator page included');
assert.ok(campaign.includes("'送信責任主体（正式名称）：'+formalSender"),'required legal sender name kept in actual commercial email');
assert.ok(!campaign.includes('※これはMATE運営者本人宛て'),'owner test disclaimer cannot leak to prospects');
let mails=0;
const reviewDrafts=[];
const settings={};
const tabs={};
function sheet(name,header,rows=[]){
 const values=[header,...rows.map(row=>[...row])];
 tabs[name]={
  getDataRange(){return {getDisplayValues:()=>values.map(r=>[...r])}},
  appendRow(row){values.push(row)},
  getLastRow(){return values.length},
  getRange(row,col){return {setValue(v){while(values.length<row)values.push([]);values[row-1][col-1]=v},setValues(data){for(let i=0;i<data.length;i++){while(values.length<row+i)values.push([]);for(let j=0;j<data[i].length;j++)values[row-1+i][col-1+j]=data[i][j]}}}}
 };
 return values;
}
const log=sheet('営業送信ログV4',['候補キー','送信処理日時','サービス','宛先メール','件名','状態','根拠URL','送信根拠','送信結果の備考']);
const stops=sheet('配信停止V1',['メール','登録日時','理由','証跡メールID']);
const review=sheet('営業審査下書きV4',['候補キー','作成日時','サービス','事業者名','状態','Gmail下書きID','確認元URL','備考']);
const leads=sheet('営業候補_自動収集',['候補ID','取得日時','サービス','事業者名','公式URL','都道府県・地域','業務用メール','窓口URL','確認元URL','メール用途・営業可の根拠','根拠確認日時','重複キー','営業拒否','状態','最終確認結果','備考']);
sheet('営業候補_公式URL未確認',['候補キー','登録日時','サービス','事業者名','取得元','最終確認結果','状態']);
sheet('権限移譲区市_営業候補',['事業所名','公式サイト','自治体']);
const referrals=sheet('送客実績V1',['イベントID','発生日時','サービス','掲載先ID','事業者名','イベント種別','受付ID','集計対象','情報提供同意証跡','取次日時','結果','結果確認日時','契約上の成果単価（税込円）','確定売上（税込円）','証跡ID','備考']);
const inquiries=sheet('問い合わせ管理',['受付ID','受付日時','サービス','問い合わせ種別','事業者・教室ID','対象教室・事業者名','GmailメッセージID/証跡','希望教室ID（複数はカンマ区切り）','進捗','掲載許諾確認','体験取次許諾確認','保護者の情報提供同意','次回対応日','教室への取次日時','結果確認日','結果','担当者','メモ（氏名・健康情報は記入しない）'],[
 ['MATE-CONSULT-test-no-consent','2026-10-31','CARE','','provider-001','テスト','mail-id','','教室へ取次','未確認','確認済み','確認済み','','2026-10-31'],
 ['MATE-CONSULT-test-valid','2026-10-31','PLAY','','provider-002','事業者A','mail-ok','','教室へ取次','確認済み','確認済み','確認済み','','2026-10-31']
]);
const crm=sheet('3サービス営業リスト',['ID','サービス','企業・教室名','公式・窓口URL','エリア','メール（未再確認）','確認日'],[
 ['CARE-DEMO','CARE','掲載未許諾のテスト会社','https://www.example.org/contact','東京都','info@example.org','2026-10-31']
]);
const book={getSheetByName:n=>tabs[n]};
// Stable simulated clock: audit freshness must not depend on today's real date.
// The scenario checks the 2026-10-31 / 2026-11-12 operator workflow.
class TestDate extends Date { static now(){return Date.parse('2026-11-12T12:00:00+09:00')} }
const context=vm.createContext({
 Session:{getEffectiveUser:()=>({getEmail:()=> 'kosodatemate@gmail.com'})},
 SpreadsheetApp:{openById:()=>book},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>settings[k],setProperty:(k,v)=>{settings[k]=v}})},
 MailApp:{getRemainingDailyQuota:()=>100},
 GmailApp:{sendEmail(){mails++;throw Error('test must never send')},search:()=>[],
  createDraft(to,subject,body){reviewDrafts.push({to,subject,body});return {getId:()=> 'draft-'+reviewDrafts.length}}},
 ScriptApp:{getProjectTriggers:()=>[],newTrigger:()=>{throw Error('not expected')}},
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
 Utilities:{
  formatDate:()=> '2026-10-31 15:00:00',
  computeDigest:()=>Array.from({length:32},(_,i)=>i+1),
  DigestAlgorithm:{SHA_256:'SHA_256'},
 },
 URL:undefined,Date:TestDate,console
});
vm.runInContext(source,context,{filename:'mate_auto_ops_v4.gs'});
const run=(expr)=>vm.runInContext(expr,context);
assert.equal(run("mateV4Https_('https://www.example.org/contact')"),true,'validate HTTPS without unavailable URL Web API');
assert.equal(run("mateV4Https_('http://example.org/')"),false);
assert.equal(run("mateV4Https_('https://user@example.org/')"),false);
assert.equal(run("mateV4Https_('https://example.org:8443/')"),false);
assert.equal(run("mateV4SeedExistingCRM()"),1,'seed existing verified CRM names into no-send review queue');
assert.equal(run("mateV4SeedExistingCRM()"),0,'CRM seeding is idempotent');
assert.equal(leads.length,2);
assert.equal(leads[1][13],'窓口確認待ち','never infer solicitation permission from an existing CRM record');
assert.equal(run("mateV4SendOutreach()"),'OFF','default mail must remain off');
const preview=JSON.parse(run('previewMateOutreachReadinessV4()'));
assert.equal(preview.mode,'READ_ONLY_NO_SEND');
assert.equal(preview.automationSwitch,'OFF');
assert.equal(preview.totalCandidateRows,leads.length-1);
assert.equal(preview.notEvidenceOfLegalPermission,true);
const operatorReport=run('checkMateAutoOpsV4()');
assert.equal(operatorReport.mode,'READ_ONLY_NO_SEND');
assert.equal(operatorReport.dailyLeadCycleInstalled,false);
assert.equal(operatorReport.ownerGrowthDigestInstalled,false);
assert.equal(operatorReport.totalCandidateRows,1);
assert.equal(operatorReport.automationSwitch,'OFF');
const pilot=run('prepareMatePilotV4()');
assert.equal(pilot.mode,'PILOT_PREPARED_NO_SEND');
assert.equal(pilot.autoSend,'OFF');
assert.equal(pilot.dailyCap,1);
assert.equal(settings.MATE_AUTO_SEND,'OFF');
assert.equal(settings.MATE_OUTREACH_PHASE,'PILOT');
assert.equal(settings.MATE_SENDER_NAME,'MATE運営事務局');
assert.equal(pilot.verifiedPostalAddress,false);
assert.equal(pilot.legalAddressPageVerified,false);
const soleProp=run('prepareMatePersonalNameV4()');
assert.equal(soleProp.mode,'PERSONAL_NAME_PREPARED_NO_SEND');
assert.equal(soleProp.autoSend,'OFF');
assert.equal(settings.MATE_AUTO_SEND,'OFF');
assert.equal(settings.MATE_LEGAL_IDENTITY_MODE,'PERSONAL_NAME');
assert.equal(settings.MATE_SENDER_NAME,'MATE運営事務局');
assert.equal(run(`mateV4FormalSenderIdentity_({getProperty:k=>({MATE_FORMAL_SENDER_NAME:'NextEdu',MATE_FORMAL_SENDER_VERIFIED:'YES',MATE_LEGAL_IDENTITY_MODE:'PERSONAL_NAME'}[k])})`).ready,false,'brand-only must not pass PERSONAL_NAME gate');
assert.equal(run(`mateV4FormalSenderIdentity_({getProperty:k=>({MATE_FORMAL_SENDER_NAME:'斎藤 幸輔',MATE_FORMAL_SENDER_VERIFIED:'YES',MATE_LEGAL_IDENTITY_MODE:'PERSONAL_NAME'}[k])})`).ready,true,'full legal name qualifies personal name shape');
assert.equal(mails,0,'sole proprietor setup must not send');

assert.equal(run(`mateV4FormalSenderIdentity_({getProperty:k=>({MATE_FORMAL_SENDER_NAME:'NextEdu',MATE_FORMAL_SENDER_VERIFIED:'YES',MATE_LEGAL_IDENTITY_MODE:'REGISTERED_TRADE_NAME',MATE_TRADE_NAME_REGISTRATION_VERIFIED:'NO'}[k])})`).ready,false);
assert.equal(run(`mateV4FormalSenderIdentity_({getProperty:k=>({MATE_FORMAL_SENDER_NAME:'NextEdu',MATE_FORMAL_SENDER_VERIFIED:'YES',MATE_LEGAL_IDENTITY_MODE:'REGISTERED_TRADE_NAME',MATE_TRADE_NAME_REGISTRATION_VERIFIED:'YES'}[k])})`).ready,true);
assert.equal(run(`mateV4FormalSenderIdentity_({getProperty:k=>({MATE_FORMAL_SENDER_NAME:'MATE運営事務局',MATE_FORMAL_SENDER_VERIFIED:'YES',MATE_LEGAL_IDENTITY_MODE:'REGISTERED_TRADE_NAME',MATE_TRADE_NAME_REGISTRATION_VERIFIED:'YES'}[k])})`).ready,false);

assert.equal(run("mateV4SenderAddressLooksComplete_('MATE運営事務局（東京）')"),false);
assert.equal(run("mateV4SenderAddressLooksComplete_('東京都北区滝野川2-10-3')"),true);
assert.equal(mails,0,'pilot setup never mails third parties');
const balanced15=run('prepareMateBalanced15V4()');
assert.equal(balanced15.mode,'BALANCED_15_PREPARED_NO_SEND');
assert.equal(balanced15.autoSend,'OFF');
assert.equal(settings.MATE_DAILY_CAP,'15');
assert.equal(settings.MATE_OUTREACH_PHASE,'BALANCED_15');
assert.equal(settings.MATE_OUTREACH_START_DATE,'2026-11-12');
assert.equal(JSON.parse(run('previewMateOutreachReadinessV4()')).dailyPerServiceCap,5);
assert.equal(run('mateV4SendOutreach()'),'OFF','15/day setup cannot send');
settings.MATE_AUTO_SEND='ON';
settings.MATE_AUTO_SEND_LEGAL_REVIEWED='YES';
assert.equal(run('mateV4SendOutreach()'),'WAIT_FOR_START_DATE','15/day cannot start before 2026-11-12 JST');
context.Utilities.formatDate=()=> '2026-11-12 10:00:00';
settings.MATE_SENDER_ADDRESS='東京都北区滝野川2-10-3';
settings.MATE_LEGAL_ADDRESS_PAGE_VERIFIED='YES';
assert.throws(()=>run('mateV4SendOutreach()'),/正式な送信主体の登記・確認/,
  'no branded service name alone can satisfy official sender identification');
settings.MATE_FORMAL_SENDER_NAME='株式会社TEST MATE（テスト用）';
settings.MATE_FORMAL_SENDER_VERIFIED='YES';
settings.MATE_LEGAL_IDENTITY_MODE='REGISTERED_COMPANY';
settings.MATE_COMPANY_REGISTRATION_VERIFIED='YES';
assert.equal(run('mateV4SendOutreach()'),'BALANCED_15_NOT_READY_NO_SEND',
  'do not send subset if 5 vetted recipients per service are not available');
assert.equal(mails,0,'not-ready bulk mode never contacts third parties');
context.Utilities.formatDate=()=> '2026-10-31 15:00:00';
settings.MATE_LEGAL_ADDRESS_PAGE_VERIFIED='NO';
settings.MATE_FORMAL_SENDER_VERIFIED='NO';
delete settings.MATE_SENDER_ADDRESS;

settings.MATE_AUTO_SEND='OFF';
settings.MATE_AUTO_SEND_LEGAL_REVIEWED='NO';
settings.MATE_OUTREACH_PHASE='PILOT';
settings.MATE_DAILY_CAP='1';
assert.equal(mails,0,'15/day setup never sends mail');



assert.deepEqual(Object.keys(preview.eligibleByScriptChecks).sort(),['CARE','PLAY','SPARK']);
assert.equal(mails,0,'preflight must never send external email');

settings.MATE_AUTO_SEND='ON';
assert.equal(run("mateV4SendOutreach()"),'OFF','legal gate must remain off');
settings.MATE_AUTO_SEND_LEGAL_REVIEWED='YES';
settings.MATE_OUTREACH_PHASE='OFF';
assert.equal(run("mateV4SendOutreach()"),'OFF','phase OFF blocks sending even after PILOT preparation');
settings.MATE_OUTREACH_PHASE='PILOT';
delete settings.MATE_OUTREACH_START_DATE; // Reset the earlier future start date to exercise the sender-address gate.
assert.throws(()=>run("mateV4SendOutreach()"),/確認済みの事業所在地/);
settings.MATE_SENDER_NAME='NextEdu MATE運営';
settings.MATE_SENDER_ADDRESS='東京都北区滝野川2-10-3';
assert.throws(()=>run("mateV4SendOutreach()"),/適法な運営者情報URL/,'an unverified operator page is not sufficient');
settings.MATE_LEGAL_ADDRESS_PAGE_VERIFIED='YES';
settings.MATE_FORMAL_SENDER_NAME='株式会社TEST MATE（テスト用）';
settings.MATE_FORMAL_SENDER_VERIFIED='YES';
settings.MATE_LEGAL_IDENTITY_MODE='REGISTERED_COMPANY';
settings.MATE_COMPANY_REGISTRATION_VERIFIED='YES';
assert.equal(run("mateV4SendOutreach()"),0,'without qualified leads, send zero');
settings.MATE_OUTREACH_PHASE='OFF';
assert.equal(run("mateV4SendOutreach()"),'OFF','disabled phase blocks all sending');
settings.MATE_OUTREACH_PHASE='PILOT';
assert.equal(mails,0);
assert.equal(run("mateV4Email_('personal@gmail.com')"),'','exclude personal email');
assert.equal(run("mateV4Email_('partner@example.org')"),'','reserved example domains must never enter outbound queue');
assert.equal(run("mateV4SyncReferralLedger()"),1,'only fully consented referral is logged');
assert.equal(referrals.length,2);
assert.equal(referrals[1][2],'PLAY');
assert.equal(referrals[1][5],'取次実施');
assert.equal(run("mateV4SyncReferralLedger()"),0,'idempotent referral import');
assert.equal(referrals.length,2);
assert.equal(inquiries.length,3,'source inquiry rows stay intact');
// Routine drafts stay disabled even with legacy opt-ins.
delete settings.MATE_OWNER_REVIEW_DRAFTS_OPT_IN;
delete settings.MATE_REVIEW_DRAFTS;
assert.equal(run("mateV4PrepareReviewDrafts()"),'OFF','owner draft is off by default');
assert.equal(reviewDrafts.length,0);
settings.MATE_REVIEW_DRAFTS='ON';
assert.equal(run("mateV4PrepareReviewDrafts()"),'OFF','legacy ON is not opt-in');
assert.equal(reviewDrafts.length,0);
settings.MATE_OWNER_REVIEW_DRAFTS_OPT_IN='YES';
settings.MATE_REVIEW_DRAFTS='OFF';
assert.equal(run("mateV4PrepareReviewDrafts()"),'OFF','explicit OFF overrides opt-in');
assert.equal(reviewDrafts.length,0);
delete settings.MATE_REVIEW_DRAFTS;
settings.MATE_REVIEW_DRAFTS='ON';
assert.equal(run("mateV4PrepareReviewDrafts()"),'OFF');
assert.equal(reviewDrafts.length,0);
assert.equal(review.length,1,'no review reservations');
delete settings.MATE_OWNER_REVIEW_DRAFTS_OPT_IN;
delete settings.MATE_REVIEW_DRAFTS;

// A reply to an actually sent campaign is attributed without auto-answering.
leads[1][13]='営業可能候補';
log.push([leads[1][11],'2026-10-31 15:00:00','CARE','info@vendor.invalid',
  '【MATE CARE】無料掲載のご案内','送信済','https://www.example.org/contact','OPT_IN','']);
context.GmailApp.search=query=>query.includes('in:inbox newer_than:45d from:info@vendor.invalid')
  ?[{getMessages:()=>[{
      getFrom:()=> 'Company <info@vendor.invalid>',
      getSubject:()=> 'Re: 【MATE CARE】無料掲載のご案内',
      getDate:()=>new Date('2026-10-31T15:10:00+09:00'),
      getId:()=> 'reply-example-1'
    }]}]:[];
assert.equal(run("mateV4TrackReplies()"),1);
assert.equal(log.at(-1)[5],'返信あり');
assert.equal(leads[1][13],'返信あり・要対応');
assert.equal(run("mateV4TrackReplies()"),0,'reply triage is idempotent');
assert.equal(mails,0,'review drafts and reply monitoring never send mail');

// Blank worksheet rows must not skew source row numbers for future status updates.
sheet('gap-test',['item'],[['first'],[],['third']]);
const gapRows=run("mateV4Rows_(mateV4Tab_(mateV4Book_(),'gap-test'))");
assert.equal(gapRows.length,2);
assert.equal(gapRows[0]._row,2);
assert.equal(gapRows[1]._row,4,'physical row preserved after blank row');

// A licensed CSV is NOT evidence that a partner has opted into solicitation.
// Even a CSV that self-asserts OPT_IN must arrive in human-review state.
sheet('収集元設定V1',['サービス','ソース名','取得元CSV HTTPS URL','再利用許諾確認','有効','最終取込日時','前回結果'],[
 ['SPARK','Source with unreviewed opt-in claim','https://licensed.example.org/data.csv','確認済み','TRUE','','']
]);
const licensedCsv=[
  'service,name,website,region,email,contact_url,source_url,mail_basis,checked_at,solicitation_prohibited',
  'SPARK,Licensed Studio,https://licensed.example.org/,Tokyo,partners@licensed.example.org,https://licensed.example.org/contact,https://licensed.example.org/contact,OPT_IN,2026-11-01,FALSE'
].join(String.fromCharCode(10));
context.UrlFetchApp={fetch:()=>({
  getResponseCode:()=>200,
  getBlob:()=>({getBytes:()=>Array(300).fill(65),getDataAsString:()=>licensedCsv}),
  getContentText:()=>licensedCsv
})};
context.Utilities.parseCsv=text=>text.trim().split(/\r?\n/).map(line=>line.split(','));
context.Utilities.computeDigest=(algo,input)=>Array.from({length:32},(_,i)=>(input.length+i*7)%256);
assert.deepEqual(JSON.parse(JSON.stringify(run("mateV4CollectLeads()"))),{urlVerifiedImported:1,nameOnlyStaged:0,processedSources:1});
assert.equal(leads.at(-1)[13],'窓口確認待ち','unreviewed CSV must not become send-ready');
assert.equal(leads.at(-1)[9],'OPT_IN','claimed basis retained as unverified source data');
assert.equal(mails,0,'no outbound email is attempted');

/* Official-site audit records a public role mailbox as discovery evidence only.
 * Sender-side flags and a legacy review marker cannot substitute for recipient permission. */
context.UrlFetchApp.fetch=url=>{
  if(!String(url).startsWith('https://licensed.example.org/'))throw Error('unexpected URL '+url);
  return {
    getResponseCode:()=>200,
    getBlob:()=>({getBytes:()=>Array(200).fill(65)}),
  getHeaders:()=>({'Content-Type':'text/html'}),
    getContentText:()=>'<html><body><h1>Licensed Studio</h1><a href="mailto:partners@licensed.example.org">お問い合わせ</a></body></html>'
  };
};
settings.MATE_PUBLIC_EMAIL_EXCEPTION_REVIEWED='NO';
assert.equal(run("mateV4RoleEmail_('ceo@licensed.example.org')"),'','personal employee email not for bulk marketing');
assert.equal(run("mateV4RoleEmail_('info@licensed.example.org')"),'info@licensed.example.org');
let audit=run("mateV4AuditOfficialContacts()");
assert.equal(audit.checked,1);
assert.equal(audit.eligible,0,'public page alone does not enable unsolicited sending');
assert.equal(leads.at(-1)[13],'公式公開メール確認済・送信待機');
assert.equal(leads.at(-1)[9],'PUBLIC_BUSINESS_EMAIL');
assert.equal(run("mateV4AuditOfficialContacts()").checked,0,'unapproved source is not scanned repeatedly');
settings.MATE_PUBLIC_EMAIL_EXCEPTION_REVIEWED='YES';
settings.MATE_AUTO_SEND_LEGAL_REVIEWED='YES';
audit=run("mateV4AuditOfficialContacts()");
assert.equal(audit.checked,0,'legacy exception flags cannot re-promote a recently audited lead');
assert.equal(audit.eligible,0,'publicly posted role email is not recipient permission');
assert.equal(leads.at(-1)[13],'公式公開メール確認済・送信待機');
assert.equal(leads.at(-1)[9],'PUBLIC_BUSINESS_EMAIL');
assert.equal(run("mateV4PublicMailOperatorReview_({_row:10,備考:'source only'})"),false);
audit=run("mateV4AuditOfficialContacts()");
assert.equal(audit.eligible,0,'repeat audits must leave the public-only lead on hold');
assert.equal(leads.at(-1)[13],'公式公開メール確認済・送信待機');
assert.equal(leads.at(-1)[8],'https://licensed.example.org/contact');
assert.equal(mails,0,'audit does not send to candidate');

// Simulate a legacy row already marked ready, with both flags and a current
// operator review marker. Preview, diagnostic, bulk preflight and sender must
// reject it independently of the audit state. Use a new JST day so the send
// loop is not accidentally skipped by the earlier fixture's daily count.
const publicLead=leads.at(-1);
const heldState=publicLead[13],heldMemo=publicLead[15];
publicLead[13]='営業可能候補';
publicLead[15]='PUBLIC_EMAIL_REVIEW_OK:2026-11-12';
assert.equal(run("mateV4PublicMailOperatorReview_({備考:'PUBLIC_EMAIL_REVIEW_OK:2026-11-12'})"),true,
  'legacy review marker should be recognized as review evidence, not consent');
const readyCounts=()=>JSON.parse(run('previewMateOutreachReadinessV4()')).eligibleByScriptChecks;
assert.deepEqual(readyCounts(),{CARE:0,SPARK:0,PLAY:0},'a ready public-only row is not eligible');
assert.equal(run('diagnoseMateV4Backlog()').counts.SPARK.validWithoutGmailHistoryCheck,0,'diagnostic must not count public-only as ready');
const oldFormatDate=context.Utilities.formatDate;
context.Utilities.formatDate=()=> '2026-11-12 12:00:00';
settings.MATE_AUTO_SEND='ON';
settings.MATE_OUTREACH_PHASE='PILOT';
settings.MATE_DAILY_CAP='1';
const logCountBefore=log.length;
assert.equal(run('mateV4SendOutreach()'),0,'ready public-only row must not reach the sender');
assert.equal(mails,0,'public-only candidate does not attempt a mock send');
assert.equal(log.length,logCountBefore,'no send reservation is created for blocked evidence');

// Four valid explicit-permission rows per service plus a public-only fifth
// must not satisfy the balanced preflight of five per service.
const explicitRows=[];
for(const service of ['CARE','SPARK','PLAY']){
  for(let i=0;i<5;i++){
    const row=publicLead.slice(),host=service.toLowerCase()+'-'+i+'.fixture.example.org';
    row[0]='PERMISSION-'+service+'-'+i;
    row[2]=service;
    row[3]='Fixture '+service+' '+i;
    row[4]='https://'+host+'/';
    row[6]='partners@'+host;
    row[7]=row[8]='https://'+host+'/contact';
    row[9]=i===4?'PUBLIC_BUSINESS_EMAIL':i%2===0?'OPT_IN':'SOLICITATIONS_WELCOME';
    row[10]='2026-11-12';
    row[11]='permission-'+service+'-'+i;
    row[12]='FALSE';
    row[13]='営業可能候補';
    row[14]='fixture-only evidence';
    row[15]='PUBLIC_EMAIL_REVIEW_OK:2026-11-12';
    leads.push(row);
    explicitRows.push(row);
  }
}
assert.deepEqual(readyCounts(),{CARE:4,SPARK:4,PLAY:4},
  'both explicit permission types remain eligible; public-only rows are excluded');
settings.MATE_OUTREACH_PHASE='BALANCED_15';
settings.MATE_DAILY_CAP='15';
assert.equal(run('mateV4SendOutreach()'),'BALANCED_15_NOT_READY_NO_SEND',
  'public-only fifth candidates cannot complete the balanced preflight');
assert.equal(log.length,logCountBefore);
assert.equal(mails,0,'preflight must not attempt a mock send');

// Refusal, opt-out and previous attempts override even explicit permission.
const refused=explicitRows[0],optedOut=explicitRows[5],attempted=explicitRows[10];
refused[12]='TRUE';
stops.push([optedOut[6],'2026-11-12','fixture opt-out','mock']);
log.push([attempted[11],'2026-11-11 12:00:00',attempted[2],attempted[6],
  'fixture prior attempt','送信済',attempted[8],attempted[9],'fixture']);
assert.deepEqual(readyCounts(),{CARE:3,SPARK:3,PLAY:3},
  'explicit permission never overrides refusal, opt-out or a prior attempt');
assert.equal(run('mateV4SendOutreach()'),'BALANCED_15_NOT_READY_NO_SEND');
assert.equal(mails,0);
leads.splice(leads.length-explicitRows.length,explicitRows.length);
stops.pop();
log.pop();
publicLead[13]=heldState;
publicLead[15]=heldMemo;
context.Utilities.formatDate=oldFormatDate;
settings.MATE_OUTREACH_PHASE='PILOT';
settings.MATE_DAILY_CAP='1';
const publishDone=leads.at(-1).slice();
publishDone[0]='AUTO-BLOCKED-COMPANY';
publishDone[11]='unique-blocked-1';
publishDone[3]='No solicitations';
publishDone[13]='窓口確認待ち';
publishDone[14]='';
leads.push(publishDone);
context.UrlFetchApp.fetch=url=>({
 getResponseCode:()=>200,
 getBlob:()=>({getBytes:()=>Array(400).fill(65)}),
  getHeaders:()=>({'Content-Type':'text/html'}),
 getContentText:()=>'<html><body><p>営業メールはお断りしております</p><a href="mailto:partners@licensed.example.org">contact</a></body></html>'
});
audit=run("mateV4AuditOfficialContacts()");
assert.equal(audit.eligible,0,'explicit solicitation refusal blocks auto qualification');
assert.equal(leads.at(-1)[13],'配信禁止','explicit no-solicitation instructions must permanently block sending');
assert.equal(leads.at(-1)[12],'TRUE');
settings.MATE_PUBLIC_SITE_AUDIT='OFF';
assert.equal(run("mateV4AuditOfficialContacts()"),'OFF');
assert.equal(mails,0,'no live third-party sending in any test');

// Verify discovery never follows a cross-origin contact link.
context.__testHtml='<html><a href="/contact/">Contact</a></html>';
assert.equal(run("mateV4ContactLink_(__testHtml,'https://company.example.org/')"),
  'https://company.example.org/contact/');
context.__testHtml='<html><a href="https://external.example.org/contact/">Contact</a></html>';
assert.equal(run("mateV4ContactLink_(__testHtml,'https://company.example.org/')"),
  '','external host excluded from first-party email search');
console.log('PASS: auto-send off by default, legal/identity gates, personal email exclusion, consent-only referral, idempotency, blank-row safety and source-review gates, explicit-recipient-permission audit and preflight; NO email sent.');

/* Service classification is only for ranking, never a mail permission. */
assert.equal(run("mateV4FitScore_({'サービス':'SPARK','事業者名':'こどもピアノ教室'})"),3);
assert.equal(run("mateV4FitScore_({'サービス':'PLAY','事業者名':'陶芸ワークショップ'})"),3);
assert.equal(run("mateV4FitScore_({'サービス':'CARE','事業者名':'ベビーシッターサービス'})"),3);
assert.equal(run("mateV4FitScore_({'サービス':'PLAY','事業者名':'一般的な会社'})"),1);
const balanced=run("mateV4BalancedQueue_([{サービス:'CARE',事業者名:'ベビーシッター'}, {サービス:'SPARK',事業者名:'ピアノ教室'}, {サービス:'PLAY',事業者名:'陶芸体験'}],'2026-11-10')");
assert.equal(new Set([...balanced].map(x=>x['サービス'])).size,3,'three services all represented in balanced list');
const sameRecipient=run("mateV4BalancedQueue_([{サービス:'CARE',事業者名:'一般会社',業務用メール:'info@multi.example.org'}, {サービス:'SPARK',事業者名:'こどもピアノ教室',業務用メール:'info@multi.example.org'}],'2026-11-10')");
assert.equal(sameRecipient.length,1,'one email receives one MATE service pitch');
assert.equal(sameRecipient[0]['サービス'],'SPARK','choose the business-relevant service');

context.GmailApp.search=query=>query.startsWith('in:sent')
  ? [{getMessages:()=>[{
     getSubject:()=> '【MATE CARE】ベビーシッターサービス無料掲載のご相談',
     getFrom:()=> 'MATE運営事務局 <kosodatemate@gmail.com>',
     getTo:()=> 'Business <info@prior-example.org>'
  }]}]:[];
const prior=run("mateV4HistoricCampaignRecipients_()");
assert.equal(prior.has('info@prior-example.org'),true,'prior manual sent mails excluded from new campaigns');
assert.equal(prior.size,1);
context.GmailApp.search=query=>query.startsWith('in:sent')?Array(400).fill({getMessages:()=>[]}):[];
assert.throws(()=>run("mateV4HistoricCampaignRecipients_()"),/上限/,'history paging overflow blocks sending');
// A real-world repeat escaped the V4 sheet because Gmail history was >7 days
// old. The exact-recipient check has no age cutoff and must run pre-send.
let recipientHistoryQueries=[];
context.GmailApp.search=(query)=>{
 recipientHistoryQueries.push(query);
 if(query.includes('to:info@missing-from-sheet.example.org'))return [{
  getMessages:()=>[{
   getSubject:()=> '【MATE CARE】無料掲載のご案内｜以前案内済みの事業者',
   getFrom:()=> 'MATE運営事務局 <kosodatemate@gmail.com>',
   getTo:()=> 'お問い合わせ窓口 <info@missing-from-sheet.example.org>'
  }]
 }];
 return [];
};
assert.equal(run("mateV4RecipientHasPriorGmailCampaign_('info@missing-from-sheet.example.org')"),true,
  'old sent Gmail campaign blocks a repeat even when absent from V4 sheet');
assert.equal(run("mateV4RecipientHasPriorGmailCampaign_('info@new-example.org')"),false,
  'a new exact recipient without campaign history remains eligible for other gates');
assert.ok(recipientHistoryQueries.every(q=>q.startsWith('in:sent to:')),
  'check must use an exact intended recipient and never broad mailbox scans');
const outbound=source.slice(source.indexOf('function mateV4SendOutreach(){'),
 source.indexOf('/**\n * Create INTERNAL review drafts'));
assert.ok(outbound.includes('mateV4RecipientHasPriorGmailCampaign_(email)'));
assert.ok(outbound.indexOf('mateV4RecipientHasPriorGmailCampaign_(email)')<
  outbound.indexOf('// Reserve before external send'),
  'Gmail check happens before any reservation or outbound message');
context.GmailApp.search=()=>Array(20).fill({getMessages:()=>[]});
assert.throws(()=>run("mateV4RecipientHasPriorGmailCampaign_('info@many-example.org')"),/上限/);
context.GmailApp.search=()=>{throw Error('quota');};
assert.throws(()=>run("mateV4RecipientHasPriorGmailCampaign_('info@unverified-example.org')"),/quota/);
context.GmailApp.search=()=>[];

sheet('SPARK営業候補',['ID','企業・教室名','都県・対象','公式・窓口URL'],[
  ['school-1','登録済み候補と重複しないピアノ教室','東京都','https://new-music.example.org/']
]);
sheet('営業管理DB',['ID','事業者名','公式サイト','エリア'],[
  ['care-1','登録済み候補と重複しないベビーシッター','https://new-care-provider.example.org/','東京都']
]);
// Additional registered directory tabs may be empty, but must exist in the test workbook.
sheet('東京都認定_営業優先',['事業所名','公式サイト','エリア']);
sheet('今すぐ営業リスト',['統合営業先名','公式サイト','届出元・エリア']);
const extra=run('mateV4SeedSectorDirectories()');
assert.equal(extra.total,2,'two safe review-only sector candidates added');
assert.equal(extra.byService.CARE,1);assert.equal(extra.byService.SPARK,1);
assert.equal(leads.at(-1)[13],'窓口確認待ち');
assert.equal(leads.at(-1)[9],'UNVERIFIED');
assert.equal(run('mateV4SeedSectorDirectories()').total,0,'sector-seeding idempotent');

sheet('掲載セルフ申請',['申請ID','サービス','受付日時','審査状態'],[
  ['MATE-WEB-demo','SPARK','2026-10-31 10:00:00','未審査']
]);
let internalDigest=0;
context.MailApp.sendEmail=({to})=>{
  assert.equal(to,'kosodatemate@gmail.com');
  internalDigest++;
};
delete settings.MATE_OWNER_ROUTINE_DIGEST_OPT_IN;
delete settings.MATE_GROWTH_DIGEST;
assert.equal(run('mateV4DailyGrowthDigest()'),'OFF','routine email defaults to disabled');
assert.equal(internalDigest,0);
settings.MATE_GROWTH_DIGEST='ON';
assert.equal(run('mateV4DailyGrowthDigest()'),'OFF','legacy ON is not new opt-in');
assert.equal(internalDigest,0);
settings.MATE_OWNER_ROUTINE_DIGEST_OPT_IN='YES';
settings.MATE_GROWTH_DIGEST='OFF';
assert.equal(run('mateV4DailyGrowthDigest()'),'OFF','explicit OFF overrides opt-in');
assert.equal(internalDigest,0);
delete settings.MATE_GROWTH_DIGEST;
settings.MATE_GROWTH_DIGEST='ON';
assert.equal(run('mateV4DailyGrowthDigest()'),'OFF','even stale opt-in must stay silent');
assert.equal(internalDigest,0);
const removedHandlers=[];
context.ScriptApp={getProjectTriggers:()=>['mateV4DailyGrowthDigest','mateAutoOpsV4Cycle','mateV4FastOutreachCycle','intake'].map(name=>({getHandlerFunction:()=>name})),deleteTrigger:t=>removedHandlers.push(t.getHandlerFunction()),newTrigger:()=>assert.fail('must not reinstall digest')};
run('installMateV4DailyDigest()');
assert.deepEqual(removedHandlers,['mateV4DailyGrowthDigest']);
delete settings.MATE_OWNER_ROUTINE_DIGEST_OPT_IN;
delete settings.MATE_GROWTH_DIGEST;
// Reject falsely extracted asset names before any prospect can enter the send queue.
assert.equal(run("mateV4Email_('mail@2x.png')"),'','image filename must not be a mailbox');
assert.equal(run("mateV4RoleEmail_('mail@2x.png')"),'','asset cannot be a public role inbox');
assert.equal(run("mateV4Email_('photo@cdn.avif')"),'','AVIF filename must not be a mailbox');
assert.equal(run("mateV4Email_('foo@-bad.com')"),'','malformed domain label must be rejected');
assert.equal(run("mateV4Email_('info@company.co.jp')"),'info@company.co.jp','legitimate business address remains allowed');
const autoBefore90=settings.MATE_AUTO_SEND;
settings.MATE_AUTO_SEND='OFF';
assert.throws(()=>run('enableMatePerService30V4()'),/既存の送信・法務・主体確認/,'90/day configuration must fail closed without verified prerequisites');
settings.MATE_AUTO_SEND=autoBefore90;
assert.equal(mails,0,'no external outreach ever sent by growth tests');
console.log('PASS: service ranking, fair cycling, historic Gmail dedupe, safe sector import, owner notifications off');
