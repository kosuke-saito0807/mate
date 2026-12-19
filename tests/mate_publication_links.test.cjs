const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const id="mate_play_0123456789abcdef", root="https://play.kosodatemate.jp/";
const url=root+"schools/"+id, company="体験工房";
const feed=root+"data/schools.json";
const title="<title>"+company+"｜親子体験の正式掲載｜MATE PLAY</title>";
function mock(page=title,status=200,schools=[{id,name:company}]){
  const calls=[];
  const gas={calls,UrlFetchApp:{fetch(target,opts){
    calls.push(target);
    assert.equal(opts.followRedirects,false);
    assert.equal(opts.validateHttpsCertificates,true);
    return {getResponseCode:()=>target===feed?200:status,
      getContentText:()=>target===feed?JSON.stringify({schools}):page};
  }}};
  vm.runInNewContext(fs.readFileSync("scripts/mate_publication_completion_mail.gs","utf8"),gas);
  return gas;
}
test("PLAY requires both approved data and a matching live page",()=>{
  const g=mock();
  assert.equal(g.matePubExpectedLink_("PLAY",id),url);
  assert.equal(g.matePubLiveEvidence_(url,company,id,"PLAY"),true);
  assert.deepEqual(g.calls,[feed,url]);
  for(const bad of [mock(title,302),mock("home"),mock(title,404),mock(title.replace(company,"別の会社")),mock(title,200,[]),mock(title,200,[{id,name:company},{id,name:company}])])
    assert.equal(bad.matePubLiveEvidence_(url,company,id,"PLAY"),false);
});
test("no request for wrong IDs, redirects in query, host substitutions or root",()=>{
  const g=mock();
  for(const link of [root,url+"?next=x",url+"#x",url.replace(".jp/",".jp.invalid/"),url.slice(0,-1)+"0",url+"/../"])
    assert.equal(g.matePubLiveEvidence_(link,company,id,"PLAY"),false);
  assert.deepEqual(g.calls,[]);
});
test("sent and unverified records remain held",()=>{
  const g=mock(),a=[],r=[];
  a[0]=r[1]="app";a[2]=r[2]="PLAY";a[3]=r[3]=company;a[27]=r[10]=id;
  a[24]="承認";a[25]="確認済み";a[26]=a[20]=a[21]="ok";
  r[12]="公開確認済み";r[9]="確認済み";r[5]=r[6]=r[7]=r[8]="ok";
  r[11]="掲載承認";r[13]=url;r[14]="未送信";
  const check=()=>g.matePubEvaluate_({values:[a]},r,{values:[]},{values:[]});
  assert.match(check(),/証跡確認待ち/);
  r[6]="THIRD_PARTY_VERIFIED:fixture";
  assert.equal(check(),"有効契約なし");
  r[15]="attempt";assert.match(check(),/送信証跡/);
  r[15]="";r[14]="送信済み";assert.match(check(),/送信済み/);
});
