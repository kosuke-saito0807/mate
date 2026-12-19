/**
 * MATE CARE/SPARK/PLAY publication completion notification.
 * INSTALLATION: add this single file to the existing MATE operations GAS project
 * under kosodatemate@gmail.com. Do not add doPost, overwrite V4, or install a
 * trigger until the operator has reviewed dry-run results.
 *
 * No external sales are sent by this script.
 * A public listing, an actual approved application, a verified active contract
 * and explicit operator publication evidence are required before any mail.
 * MATE_PUBLICATION_MAIL_ENABLED defaults to OFF.
 */
var MATE_PUBLISHED_MAIL = Object.freeze({
  spreadsheetId:"1CLJeXuznctRtH8Y3AMZ2XyOu3dQedmh9obBDrPlIEuQ",
  owner:"kosodatemate@gmail.com",
  approvalTab:"掲載公開承認V1_運営専用",
  applicationTab:"掲載セルフ申請",
  contractTab:"掲載契約",
  contactTab:"掲載申請連絡先",
  allowedHosts:{CARE:"care.kosodatemate.jp",SPARK:"spark.kosodatemate.jp",PLAY:"play.kosodatemate.jp"}
});
function matePubText_(v){return String(v==null?"":v).trim()}
function matePubGet_(row,i){return matePubText_(row[i-1])}
function matePubOwner_(){
  if(String(Session.getEffectiveUser().getEmail()||"").toLowerCase()!==MATE_PUBLISHED_MAIL.owner)
    throw Error("MATE運営Gmailで実行してください");
}
function matePubSheet_(book,name){
  var sheet=book.getSheetByName(name);
  if(!sheet)throw Error("必須の台帳が見つかりません: "+name);
  return sheet;
}
function matePubRows_(book,name){
  var sheet=matePubSheet_(book,name),last=sheet.getLastRow();
  return {sheet:sheet,values:last>1?sheet.getRange(2,1,last-1,sheet.getLastColumn()).getDisplayValues():[]};
}
function matePubExactContract_(rows,service,publicId,company){
  var found=rows.filter(function(r){
    return matePubGet_(r,2)===service && matePubGet_(r,3)===publicId &&
      matePubGet_(r,4)===company && matePubGet_(r,14)==="有効";
  });
  if(found.length!==1)return false;
  var r=found[0];
  if(!matePubGet_(r,1)||!matePubGet_(r,8)||!matePubGet_(r,9)||
     !matePubGet_(r,10)||!matePubGet_(r,11)||!matePubGet_(r,12)||
     !matePubGet_(r,13))return false;
  var now=Utilities.formatDate(new Date(),"Asia/Tokyo","yyyy-MM-dd");
  return matePubGet_(r,8)<=now && matePubGet_(r,9)>=now;
}
function matePubPublicDatasetUrl_(service){
  return {CARE:"https://care.kosodatemate.jp/data.json",
          SPARK:"https://spark.kosodatemate.jp/schools.json",
          PLAY:"https://play.kosodatemate.jp/data/schools.json"}[service]||"";
}
function matePubExpectedLink_(service,publicId){
  if(!/^[a-zA-Z0-9_-]{6,95}$/.test(publicId))return "";
  if(service==="CARE"||service==="SPARK")
    return "https://"+MATE_PUBLISHED_MAIL.allowedHosts[service]+"/#listing-"+publicId;
  if(service==="PLAY" && /^mate_play_[a-f0-9]{16}$/.test(publicId))
    return "https://play.kosodatemate.jp/schools/"+publicId;
  return "";
}
function matePubVerifiedUrl_(url,service){
  var host=MATE_PUBLISHED_MAIL.allowedHosts[service];
  if(!host||typeof url!=="string")return false;
  var root="https://"+host+"/";
  if(service==="PLAY")return url.indexOf(root+"schools/")===0 &&
    /^mate_play_[a-f0-9]{16}$/.test(url.slice((root+"schools/").length));
  return /^https:\/\/[a-z.]+\/#listing-[a-zA-Z0-9_-]{6,95}$/.test(url) &&
    url.indexOf(root+"#listing-")===0;
}
function matePubLiveEvidence_(url,company,publicId,service){
  // Fetch only an exact hardcoded first-party JSON URL. Never follow redirects.
  // Verify one live approved listing by immutable ID, name and public status.
  // The static HTML is an application shell and cannot prove a listing exists.
  if(!matePubVerifiedUrl_(url,service)||url!==matePubExpectedLink_(service,publicId))return false;
  try{
    var feed=matePubPublicDatasetUrl_(service);
    if(!feed)return false;
    var response=UrlFetchApp.fetch(feed,{
      followRedirects:false,muteHttpExceptions:true,validateHttpsCertificates:true,
      headers:{"Accept":"application/json","Cache-Control":"no-cache"}
    });
    if(response.getResponseCode()!==200)return false;
    var raw=response.getContentText();
    if(!raw||raw.length>1000000)return false;
    var payload=JSON.parse(raw);
    var rows=service==="PLAY"?payload&&payload.schools:payload;
    if(!Array.isArray(rows))return false;
    var exact=rows.filter(function(x){
      if(!x||typeof x!=="object"||x.id!==publicId||x.name!==company)return false;
      return service==="SPARK"?x.approved===true:
             service==="CARE"?x.verified===true&&x.status==="掲載許可":
             service==="PLAY"?x.id===publicId:false;
    });
    if(exact.length!==1)return false;
    if(service!=="PLAY")return true;
    // A feed entry alone cannot prove that the individual route is published.
    var detail=UrlFetchApp.fetch(url,{followRedirects:false,muteHttpExceptions:true,
      validateHttpsCertificates:true,headers:{"Accept":"text/html","Cache-Control":"no-cache"}});
    if(detail.getResponseCode()!==200)return false;
    var html=detail.getContentText();
    if(!html||html.length>1000000)return false;
    var title=html.match(/<title[^>]*>([^<]+)<\/title>/i);
    var escaped=company.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    return !!title && title[1].trim()===escaped+"｜親子体験の正式掲載｜MATE PLAY";
  }catch(e){return false}
}
function matePubEvaluate_(app,approvals,contracts,contacts){
  var applicant=app.values.filter(function(r){return matePubGet_(r,1)===matePubGet_(approvals,2)});
  if(applicant.length!==1)return "申請ID不一致";
  var a=applicant[0],service=matePubGet_(approvals,3),publicId=matePubGet_(approvals,11),
      company=matePubGet_(approvals,4),url=matePubGet_(approvals,14);
  if(!MATE_PUBLISHED_MAIL.allowedHosts[service])return "サービス不正";
  if(matePubGet_(a,3)!==service||matePubGet_(a,4)!==company||
     matePubGet_(a,28)!==publicId)return "申請内容不一致";
  if(matePubGet_(a,25)!=="承認"||matePubGet_(a,26)!=="確認済み"||
     !matePubGet_(a,27)||!matePubGet_(a,21)||!matePubGet_(a,22))
    return "承認・権限・掲載意思の証拠不足";
  if(matePubGet_(approvals,13)!=="公開確認済み" ||
     matePubGet_(approvals,10)!=="確認済み" ||
     !matePubGet_(approvals,6)||!matePubGet_(approvals,7)||
     !matePubGet_(approvals,8)||!matePubGet_(approvals,9))
    return "公開確認・同意証跡不足";
  if(matePubGet_(approvals,15)==="送信済み" || matePubGet_(approvals,16))
    return "送信済みまたは送信証跡あり";
  if(!["","未送信"].includes(matePubGet_(approvals,15)))return "通知処理中・要確認";
  if(matePubGet_(approvals,12)!=="掲載承認")return "掲載承認なし";
  if(service==="PLAY" && !matePubGet_(approvals,7).includes("THIRD_PARTY_VERIFIED:"))
    return "PLAY外部事業者の証跡確認待ち";
  if(!publicId||!matePubVerifiedUrl_(url,service)||url!==matePubExpectedLink_(service,publicId))return "公開URL・ID不正";
  if(!matePubExactContract_(contracts.values,service,publicId,company))return "有効契約なし";
  var recipient=contacts.values.filter(function(r){return matePubGet_(r,1)===matePubGet_(approvals,2)});
  if(recipient.length!==1)return "連絡先不一致";
  var email=matePubGet_(recipient[0],5);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return "メール形式不正";
  return {service:service,publicId:publicId,url:url,email:email,company:company,
    applicationId:matePubGet_(approvals,2)};
}
function matePubRun_(send){
  matePubOwner_();
  var book=SpreadsheetApp.openById(MATE_PUBLISHED_MAIL.spreadsheetId);
  var approvals=matePubRows_(book,MATE_PUBLISHED_MAIL.approvalTab);
  var apps=matePubRows_(book,MATE_PUBLISHED_MAIL.applicationTab);
  var contracts=matePubRows_(book,MATE_PUBLISHED_MAIL.contractTab);
  var contacts=matePubRows_(book,MATE_PUBLISHED_MAIL.contactTab);
  var summary={mode:send?"LIVE_GATED":"READ_ONLY",checked:0,eligible:0,verified:0,sent:0,
    held:0,reasons:{}};
  var props=PropertiesService.getScriptProperties();
  if(send&&props.getProperty("MATE_PUBLICATION_MAIL_ENABLED")!=="ON")
    throw Error("掲載完了通知はOFFです");
  var lock=LockService.getScriptLock();
  if(send&&!lock.tryLock(1000))throw Error("他の通知処理が実行中です");
  try{
    approvals.values.forEach(function(r,i){
      if(!matePubGet_(r,2))return;
      summary.checked++;
      var result=matePubEvaluate_(apps,r,contracts,contacts);
      if(typeof result==="string"){
        summary.held++;summary.reasons[result]=(summary.reasons[result]||0)+1;return;
      }
      summary.eligible++;
      if(!matePubLiveEvidence_(result.url,result.company,result.publicId,result.service)){
        summary.held++;summary.reasons["本番ページでIDと名称を確認できない"]=
          (summary.reasons["本番ページでIDと名称を確認できない"]||0)+1;return;
      }
      summary.verified++;
      if(!send)return;
      // Mark processing BEFORE attempting mail. Ambiguous failures are never
      // retried automatically, preventing duplicate sends.
      var rowNo=i+2;
      var state=approvals.sheet.getRange(rowNo,15);
      var evidence=approvals.sheet.getRange(rowNo,16);
      if(matePubText_(state.getDisplayValue())!=="未送信" &&
         matePubText_(state.getDisplayValue())!=="")return;
      if(matePubText_(evidence.getDisplayValue()))return;
      state.setValue("送信処理中・要確認");
      evidence.setValue("MAIL_ATTEMPT:"+Utilities.getUuid());
      SpreadsheetApp.flush();
      var body=[result.company+" ご担当者様","",
        "この度はMATE "+result.service+"の無料掲載にお申し込みいただき、誠にありがとうございます。",
        "事務局による確認と公開サイトでの掲載確認が完了し、掲載を開始しました。","",
        "【貴社の掲載ページ】",
        result.url,
        "上記のURLから掲載内容をご確認ください。掲載カードが表示されない場合は、ページを再読み込みし、表示される事業者名をご確認ください。","",
        "【掲載内容の修正・削除】",
        "社名・説明文・エリア・公式サイトURLなどの修正、掲載の取り下げをご希望の場合は、本メールにそのままご返信ください。",
        "事業者名・掲載ページURL・変更したい箇所と正しい情報をお知らせいただければ、運営事務局で内容とご担当者様の権限を確認のうえ対応します。",
        "修正・削除のご相談に費用はかかりません。",
        "公開情報についてのご案内：https://care.kosodatemate.jp/public-guide.html#correction","",
        "ご不明な点がございましたら、お気軽にご返信ください。","",
        "MATE運営事務局（NextEdu）","お問い合わせ：kosodatemate@gmail.com"].join("\n");
      try{
        MailApp.sendEmail({to:result.email,
          subject:"【MATE "+result.service+"】掲載開始のご案内",
          body:body,replyTo:MATE_PUBLISHED_MAIL.owner,name:"MATE運営事務局"});
        // '送信済み' means MailApp accepted it, not final inbox delivery.
        state.setValue("送信済み");
        summary.sent++;
      }catch(e){
        state.setValue("送信結果不明・手動照合");
        summary.held++;
      }
    });
  }finally{if(send)lock.releaseLock()}
  return summary;
}
/** Owner-only preview. Does not update cells or send messages. */
function previewMatePublicationMail(){return matePubRun_(false)}
/** Explicitly gated real send; only eligible, already-published applications. */
function dispatchMatePublicationMail(){return matePubRun_(true)}

/**
 * Reconcile owner-approved, contracted, genuinely published listings.
 * Safe even when the outbound mail switch is OFF; never sends mail.
 * This is the missing sync from public JSON to the private approval ledger.
 * Only transitions rows explicitly marked 掲載承認, not 未審査 or internal tests.
 */
function matePubReconcile_(write){
  matePubOwner_();
  var book=SpreadsheetApp.openById(MATE_PUBLISHED_MAIL.spreadsheetId);
  var approvals=matePubRows_(book,MATE_PUBLISHED_MAIL.approvalTab);
  var apps=matePubRows_(book,MATE_PUBLISHED_MAIL.applicationTab);
  var contracts=matePubRows_(book,MATE_PUBLISHED_MAIL.contractTab);
  var summary={mode:write?"RECONCILE":"READ_ONLY",reviewed:0,live:0,updated:0,held:0};
  var lock=LockService.getScriptLock();
  if(write&&!lock.tryLock(1000))throw Error("別の掲載処理が実行中です");
  try{
    approvals.values.forEach(function(row,i){
      if(matePubGet_(row,12)!=="掲載承認")return;
      summary.reviewed++;
      if(!["公開待ち","公開確認済み"].includes(matePubGet_(row,13))){summary.held++;return}
      var service=matePubGet_(row,3),publicId=matePubGet_(row,11),
        company=matePubGet_(row,4),aid=matePubGet_(row,2);
      var candidates=apps.values.filter(function(a){return matePubGet_(a,1)===aid});
      if(candidates.length!==1){summary.held++;return}
      var a=candidates[0];
      if(matePubGet_(a,3)!==service||matePubGet_(a,4)!==company ||
         matePubGet_(a,28)!==publicId ||
         matePubGet_(a,25)!=="承認" || matePubGet_(a,26)!=="確認済み"||
         !matePubGet_(a,27)||!matePubGet_(a,21)||!matePubGet_(a,22) ||
         matePubGet_(row,10)!=="確認済み" ||!matePubGet_(row,6)||
         !matePubGet_(row,7)||!matePubGet_(row,8)||!matePubGet_(row,9)||
         !matePubExactContract_(contracts.values,service,publicId,company)){
        summary.held++;return;
      }
      var url=matePubExpectedLink_(service,publicId);
      if(!url||!matePubLiveEvidence_(url,company,publicId,service)){
        summary.held++;return;
      }
      summary.live++;
      // No changes when conflicting URL/status/previous send evidence exists.
      if(matePubGet_(row,14)&&matePubGet_(row,14)!==url){summary.held++;return}
      if(matePubGet_(row,15)!=="未送信"&&matePubGet_(row,15)!==""){summary.held++;return}
      if(write && (matePubGet_(row,13)!=="公開確認済み" || !matePubGet_(row,14))){
        approvals.sheet.getRange(i+2,13,1,2).setValues([["公開確認済み",url]]);
        summary.updated++;
      }
    });
  }finally{if(write)lock.releaseLock()}
  return summary;
}
function previewMatePublicationReconciliation(){return matePubReconcile_(false)}
function reconcileMatePublicationReconciliation(){return matePubReconcile_(true)}

/**
 * One-time owner installation. Replaces only this handler's triggers, leaves
 * other MATE outreach and form triggers unchanged.
 * Installing never enables outbound mail or sends anything.
 */
function installMatePublicationAutomation(){
  matePubOwner_();
  var handlers=ScriptApp.getProjectTriggers().filter(function(t){
    return t.getHandlerFunction()==="matePublicationCycle";
  });
  handlers.forEach(function(t){ScriptApp.deleteTrigger(t)});
  ScriptApp.newTrigger("matePublicationCycle").timeBased().everyHours(1).create();
  return {handler:"matePublicationCycle",triggerCount:1,
          publicationMailEnabled:PropertiesService.getScriptProperties()
            .getProperty("MATE_PUBLICATION_MAIL_ENABLED")==="ON",
          reminder:"メール送信は別途本人が有効化するまでOFF。営業メール送信とは無関係"};
}
/** Hourly: safely mark already-public listings, then optionally notify. */
function matePublicationCycle(){
  matePubOwner_();
  var reconciliation=matePubReconcile_(true);
  var enabled=PropertiesService.getScriptProperties()
    .getProperty("MATE_PUBLICATION_MAIL_ENABLED")==="ON";
  return {reconciliation:reconciliation,
          notification:enabled?matePubRun_(true):{mode:"DISABLED_NO_SEND"}};
}


/**
 * READ-ONLY pipeline health report for all three services.
 * Never submits an application, publishes data, modifies Sheets, or emails anyone.
 * Suppresses individual IDs, contact information, and business names in output.
 * The ready-to-publish count is not evidence of consent; human review remains required.
 */
function auditMateListingPipelineV1(){
  matePubOwner_();
  var book=SpreadsheetApp.openById(MATE_PUBLISHED_MAIL.spreadsheetId);
  var apps=matePubRows_(book,MATE_PUBLISHED_MAIL.applicationTab).values;
  var reviews=matePubRows_(book,MATE_PUBLISHED_MAIL.approvalTab).values;
  var counts={CARE:{applications:0,approvedApplications:0,pendingReview:0,
    publicationConfirmed:0,completionMailMarkedSent:0},
    SPARK:{applications:0,approvedApplications:0,pendingReview:0,
    publicationConfirmed:0,completionMailMarkedSent:0},
    PLAY:{applications:0,approvedApplications:0,pendingReview:0,
    publicationConfirmed:0,completionMailMarkedSent:0}};
  apps.forEach(function(row){
    var svc=matePubGet_(row,3);
    if(!counts[svc])return;
    counts[svc].applications++;
    if(matePubGet_(row,25)==="承認")counts[svc].approvedApplications++;
  });
  reviews.forEach(function(row){
    var svc=matePubGet_(row,3);
    if(!counts[svc])return;
    if(matePubGet_(row,13)==="公開確認済み")counts[svc].publicationConfirmed++;
    else counts[svc].pendingReview++;
    if(matePubGet_(row,15)==="送信済み")counts[svc].completionMailMarkedSent++;
  });
  var handlers={};
  ScriptApp.getProjectTriggers().forEach(function(t){
    var handler=t.getHandlerFunction();
    handlers[handler]=(handlers[handler]||0)+1;
  });
  var props=PropertiesService.getScriptProperties();
  var report={
    mode:"READ_ONLY_NO_SEND_NO_PUBLISH",
    services:counts,
    listingReviewRows:reviews.length,
    publicationCycleTriggers:handlers.matePublicationCycle||0,
    publicationMailEnabled:props.getProperty("MATE_PUBLICATION_MAIL_ENABLED")==="ON",
    existingReviewAndApplicationEvidenceOnly:true,
    verifiedEndToEndByThisReport:false
  };
  console.log(JSON.stringify(report));
  return report;
}
