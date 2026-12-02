import assert from "node:assert/strict";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";

const need = (key) => { if (!process.env[key]) throw new Error("missing_env:" + key); return process.env[key]; };
const base = need("SUPABASE_URL").replace(/\/$/, "");
const anon = need("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const service = need("SUPABASE_SERVICE_ROLE_KEY");
const web = (process.env.GAME9K_E2E_WEB_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const authHeaders = (key = service, extra = {}) => ({ apikey: key, Authorization: "Bearer " + key, ...extra });
async function request(url, options = {}) {
  const response = await fetch(url, options);
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { response, data };
}
async function createUser(email, password) {
  const result = await request(base + "/auth/v1/admin/users", {
    method: "POST", headers: authHeaders(service, { "Content-Type": "application/json" }),
    body: JSON.stringify({ email, password, email_confirm: true })
  });
  assert.ok(result.response.ok, "admin user creation: " + JSON.stringify(result.data));
  return result.data;
}
async function signIn(email, password) {
  const result = await request(base + "/auth/v1/token?grant_type=password", {
    method: "POST", headers: { apikey: anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  assert.equal(result.response.status, 200, "sign-in failed: " + JSON.stringify(result.data));
  return result.data;
}
async function rest(method, table, body, query = "") {
  const result = await request(base + "/rest/v1/" + table + query, {
    method, headers: authHeaders(service, { "Content-Type": "application/json", Prefer: "return=representation" }),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  assert.ok(result.response.ok, "REST " + method + " " + table + ": " + JSON.stringify(result.data));
  return result.data;
}
function sessionCookie(session) {
  const ref = new URL(base).hostname.split(".")[0];
  return "sb-" + ref + "-auth-token=base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
}
function zip(entries = [{ name: "index.html", body: "<!doctype html><title>Game9K E2E</title>" }]) {
  const local = [], central = [];
  let offset = 0;
  const crc32 = (b) => { let c = 0xffffffff; for (const x of b) { c ^= x; for (let i=0;i<8;i++) c=(c>>>1)^(-(c&1)&0xedb88320); } return (c^0xffffffff)>>>0; };
  for (const e of entries) {
    const n=Buffer.from(e.name), b=Buffer.from(e.body), crc=crc32(b), h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50,0); h.writeUInt16LE(20,4); h.writeUInt32LE(crc,14); h.writeUInt32LE(b.length,18); h.writeUInt32LE(b.length,22); h.writeUInt16LE(n.length,26);
    local.push(h,n,b);
    const d=Buffer.alloc(46); d.writeUInt32LE(0x02014b50,0); d.writeUInt16LE(0x0314,4); d.writeUInt16LE(20,6); d.writeUInt32LE(crc,16); d.writeUInt32LE(b.length,20); d.writeUInt32LE(b.length,24); d.writeUInt16LE(n.length,28); d.writeUInt32LE((0o100644<<16)>>>0,38); d.writeUInt32LE(offset,42);
    central.push(d,n); offset+=h.length+n.length+b.length;
  }
  const l=Buffer.concat(local), c=Buffer.concat(central), end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0); end.writeUInt16LE(1,8); end.writeUInt16LE(1,10); end.writeUInt32LE(c.length,12); end.writeUInt32LE(l.length,16);
  return Buffer.concat([l,c,end]);
}

const suffix = randomUUID().replaceAll("-","").slice(0,12);
const password = "Game9K-E2E-" + randomUUID() + "-Aa1!";
const users = [];
let gameId, versionId;
const extraVersionIds = [];
let storageClient;
try {
  const [owner, other, player, reviewer] = await Promise.all([
    createUser("owner-"+suffix+"@example.test",password),
    createUser("other-"+suffix+"@example.test",password),
    createUser("player-"+suffix+"@example.test",password),
    createUser("reviewer-"+suffix+"@example.test",password)
  ]);
  users.push(owner.id,other.id,player.id,reviewer.id);
  await rest("POST","user_roles",[
    {user_id:owner.id,role:"developer"},{user_id:owner.id,role:"reviewer"},
    {user_id:other.id,role:"developer"},{user_id:reviewer.id,role:"reviewer"}
  ]);
  const games=await rest("POST","games",{owner_id:owner.id,slug:"e2e-"+suffix,title:"Disposable upload E2E",status:"draft"});
  gameId=games[0].id;
  const [ownerSession,otherSession,playerSession,reviewerSession]=await Promise.all([
    signIn("owner-"+suffix+"@example.test",password),
    signIn("other-"+suffix+"@example.test",password),
    signIn("player-"+suffix+"@example.test",password),
    signIn("reviewer-"+suffix+"@example.test",password)
  ]);
  const url=web+"/api/studio/games/"+gameId+"/uploads";
  const body=JSON.stringify({filename:"game9k-e2e.zip",size:1});
  const anonymous=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000","Content-Type":"application/json"},body});
  assert.ok([401,403].includes(anonymous.response.status),"anonymous upload should be rejected, got "+anonymous.response.status);
  const playerDenied=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(playerSession),"Content-Type":"application/json"},body});
  assert.equal(playerDenied.response.status,403,"player upload should be rejected");
  const otherDenied=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(otherSession),"Content-Type":"application/json"},body});
  assert.equal(otherDenied.response.status,404,"non-owner developer must not learn whether another owner game exists");
  const reviewerUploadDenied=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(reviewerSession),"Content-Type":"application/json"},body});
  assert.equal(reviewerUploadDenied.response.status,403,"reviewer without developer role must not create uploads");
  const invalid=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession),"Content-Type":"application/json"},body:JSON.stringify({filename:"../bad.zip",size:1})});
  assert.equal(invalid.response.status,400,"unsafe filename should be rejected");

  const archive=zip();
  const intent=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession),"Content-Type":"application/json"},body:JSON.stringify({filename:"game9k-e2e.zip",size:archive.length})});
  assert.equal(intent.response.status,200,"owner upload intent: "+JSON.stringify(intent.data));
  versionId=intent.data.versionId;
  const otherCompletionDenied=await request(web+"/api/studio/versions/"+versionId+"/complete",{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(otherSession)}});
  assert.ok([403,404].includes(otherCompletionDenied.response.status),"non-owner developer must not complete another owner's upload");
  const reviewerCompletionDenied=await request(web+"/api/studio/versions/"+versionId+"/complete",{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(reviewerSession)}});
  assert.equal(reviewerCompletionDenied.response.status,403,"reviewer must not complete uploads");
  const put=await fetch(intent.data.uploadUrl,{method:"PUT",headers:{"Content-Type":"application/zip"},body:archive,redirect:"error"});
  assert.ok(put.ok,"MinIO presigned PUT failed: "+put.status+" "+await put.text());

  const complete=web+"/api/studio/versions/"+versionId+"/complete";
  const finish=()=>request(complete,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession)}});
  const first=await finish();
  assert.equal(first.response.status,200,"completion failed: "+JSON.stringify(first.data));
  assert.equal(first.data.status,"uploaded");
  const second=await finish();
  assert.equal(second.response.status,200,"duplicate completion should be idempotent");
  const workerDir = resolve(process.cwd(), "../../worker");
  const workerEnv = {
    ...process.env,
    SUPABASE_URL: base,
    SUPABASE_SERVICE_ROLE_KEY: service,
    R2_ACCOUNT_ID: "local",
    R2_ENDPOINT: need("R2_ENDPOINT"),
    R2_ALLOW_LOCAL_HTTP: "true",
    R2_REGION: process.env.R2_REGION || "us-east-1",
    R2_ACCESS_KEY_ID: need("R2_ACCESS_KEY_ID"),
    R2_SECRET_ACCESS_KEY: need("R2_SECRET_ACCESS_KEY"),
    R2_BUCKET_QUARANTINE: need("R2_BUCKET_QUARANTINE"),
    R2_BUCKET_INSPECTED: need("R2_BUCKET_INSPECTED"),
    MALWARE_SCAN_MODE: "clamd",
    CLAMD_HOST: process.env.CLAMD_HOST || "127.0.0.1",
    CLAMD_PORT: process.env.CLAMD_PORT || "3310",
    CLAMD_TIMEOUT_MS: process.env.CLAMD_TIMEOUT_MS || "120000",
    NODE_ENV: "test"
  };
  const runWorkerOnce = () => {
    const result = spawnSync(process.execPath, ["src/worker.mjs", "--once"], {
      cwd: workerDir, env: workerEnv, encoding: "utf8", timeout: 300000
    });
    assert.equal(result.status, 0, "ZIP worker failed: " + (result.stderr || result.stdout || result.error?.message));
    return result.stdout;
  };
  const cleanWorkerOutput = runWorkerOnce();
  assert.match(cleanWorkerOutput, /"event":"inspection_passed"/, "clean upload must pass the real ZIP worker");

  const rows=await rest("GET","game_versions",undefined,"?id=eq."+versionId+"&select=id,status,upload_completed_at,original_object_key,scan_report,manifest,inspected_object_key,original_sha256");
  assert.equal(rows.length,1);
  assert.equal(rows[0].status,"preview_ready");
  assert.ok(rows[0].upload_completed_at);
  assert.ok(rows[0].original_object_key.startsWith("quarantine/"+gameId+"/"));
  assert.equal(rows[0].scan_report.malware_scan,"clean");
  assert.ok(rows[0].inspected_object_key.startsWith("games/"+gameId+"/versions/"+versionId+"/"));
  assert.ok(rows[0].manifest.files.some((file)=>file.path==="index.html"));
  assert.equal(rows[0].original_sha256,createHash("sha256").update(archive).digest("hex"));

  const previewResponse=await request(web+"/api/studio/versions/"+versionId+"/preview",{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession)}});
  assert.equal(previewResponse.response.status,200,"owner preview token: "+JSON.stringify(previewResponse.data));
  storageClient=new S3Client({region:workerEnv.R2_REGION,endpoint:workerEnv.R2_ENDPOINT,forcePathStyle:true,credentials:{accessKeyId:workerEnv.R2_ACCESS_KEY_ID,secretAccessKey:workerEnv.R2_SECRET_ACCESS_KEY}});
  const inspectedBinding={
    async head(key){
      try { const item=await storageClient.send(new HeadObjectCommand({Bucket:workerEnv.R2_BUCKET_INSPECTED,Key:key})); return {size:item.ContentLength,httpEtag:item.ETag}; }
      catch(error){ if(error?.$metadata?.httpStatusCode===404||error?.name==="NotFound"||error?.name==="NoSuchKey") return null; throw error; }
    },
    async get(key){
      const item=await storageClient.send(new GetObjectCommand({Bucket:workerEnv.R2_BUCKET_INSPECTED,Key:key}));
      const bytes=Buffer.from(await item.Body.transformToByteArray());
      return {body:bytes,size:bytes.length,httpEtag:item.ETag,writeHttpMetadata(headers){headers.set("Content-Type",item.ContentType||"application/octet-stream");}};
    }
  };
  const previewModule=await import(pathToFileURL(resolve(process.cwd(),"../../runtime/preview-worker/src/index.mjs")).href);
  const previewEnv={INSPECTED_BUILDS:inspectedBinding,PREVIEW_SIGNING_SECRET:process.env.PREVIEW_SIGNING_SECRET,PREVIEW_BASE_DOMAIN:process.env.PREVIEW_BASE_DOMAIN,APP_BASE_DOMAIN:process.env.APP_BASE_DOMAIN,PREVIEW_PARENT_ORIGINS:"https://game9k.example",SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:service};
  const preview=await previewModule.default.fetch(new Request(previewResponse.data.url),previewEnv);
  assert.equal(preview.status,200,"preview worker should serve inspected index.html");
  assert.match(await preview.text(),/Game9K E2E/);
  assert.match(preview.headers.get("content-security-policy")||"",/frame-ancestors https:\/\/game9k\.example/);
  assert.equal(preview.headers.get("x-content-type-options"),"nosniff");
  assert.match(preview.headers.get("cache-control")||"",/no-store/);
  const invalidPreview=await previewModule.default.fetch(new Request("https://invalid.game9k-preview.example/index.html"),previewEnv);
  assert.equal(invalidPreview.status,403,"malformed preview capabilities must fail closed");

  const expiredAt=Math.floor(Date.now()/1000)-1;
  const gameHex=gameId.replaceAll("-","");
  const versionHex=versionId.replaceAll("-","");
  const expiredSignature=createHmac("sha256",process.env.PREVIEW_SIGNING_SECRET).update(gameId+"."+versionId+"."+expiredAt+".p").digest().subarray(0,16).toString("hex");
  const expiredUrl="https://g"+gameHex+".v"+versionHex+".e"+expiredAt+".p.s"+expiredSignature+"."+process.env.PREVIEW_BASE_DOMAIN+"/index.html";
  const expiredPreview=await previewModule.default.fetch(new Request(expiredUrl),previewEnv);
  assert.equal(expiredPreview.status,403,"expired preview capabilities must fail closed");

  async function uploadArchiveAndComplete(testArchive) {
    const nextIntent=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession),"Content-Type":"application/json"},body:JSON.stringify({filename:"fixture.zip",size:testArchive.length})});
    assert.equal(nextIntent.response.status,200,"fixture upload intent: "+JSON.stringify(nextIntent.data));
    const id=nextIntent.data.versionId; extraVersionIds.push(id);
    const uploaded=await fetch(nextIntent.data.uploadUrl,{method:"PUT",headers:{"Content-Type":"application/zip"},body:testArchive,redirect:"error"});
    assert.ok(uploaded.ok,"fixture MinIO PUT failed: "+uploaded.status+" "+await uploaded.text());
    const completed=await request(web+"/api/studio/versions/"+id+"/complete",{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession)}});
    assert.equal(completed.response.status,200,"fixture completion failed: "+JSON.stringify(completed.data));
    return id;
  }
  async function assertQuarantinedWithoutPreview(id,label) {
    const output=runWorkerOnce();
    assert.match(output,/"event":"inspection_rejected"/,label+" must be rejected by the real worker");
    const state=await rest("GET","game_versions",undefined,"?id=eq."+id+"&select=status,scan_report,inspected_object_key");
    assert.equal(state[0].status,"quarantined",label+" must remain quarantined");
    assert.equal(state[0].scan_report.status,"rejected");
    const objects=await storageClient.send(new ListObjectsV2Command({Bucket:workerEnv.R2_BUCKET_INSPECTED,Prefix:"games/"+gameId+"/versions/"+id+"/"}));
    assert.equal(objects.Contents?.length??0,0,label+" must not create preview objects");
  }
  const missingIndexId=await uploadArchiveAndComplete(zip([{name:"nested/index.html",body:"<!doctype html>nested"}]));
  await assertQuarantinedWithoutPreview(missingIndexId,"missing root index fixture");
  const traversalId=await uploadArchiveAndComplete(zip([{name:"../index.html",body:"<!doctype html>traversal"}]));
  await assertQuarantinedWithoutPreview(traversalId,"path traversal fixture");
  const eicar="X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
  const malwareId=await uploadArchiveAndComplete(zip([{name:"index.html",body:eicar}]));
  await assertQuarantinedWithoutPreview(malwareId,"EICAR malware fixture");

  const publishUrl=web+"/api/studio/versions/"+versionId+"/publish";
  const publishBeforeReview=await request(publishUrl,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession)}});
  assert.equal(publishBeforeReview.response.status,409,"publish must be blocked before mandatory review gates pass");

  const submitVersion=async(id)=>request(web+"/api/studio/versions/"+id+"/submit",{
    method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession),"Content-Type":"application/json"},
    body:JSON.stringify({changelog:"Disposable E2E release-gate verification"})
  });
  const decideGate=async(id,gate,session=reviewerSession)=>request(web+"/api/review/versions/"+id+"/decision",{
    method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(session),"Content-Type":"application/json"},
    body:JSON.stringify({gate,decision:"approved",notes:"E2E gate passed",evidence:{source:"disposable-ci"}})
  });
  const submitFirst=await submitVersion(versionId);
  assert.equal(submitFirst.response.status,200,"owner should submit preview-ready version: "+JSON.stringify(submitFirst.data));
  assert.equal(submitFirst.data.status,"in_review");
  const selfReview=await decideGate(versionId,"technical",ownerSession);
  assert.equal(selfReview.response.status,409,"creator self-review must be rejected by the database guard");
  const playerReview=await decideGate(versionId,"technical",playerSession);
  assert.equal(playerReview.response.status,403,"player must not submit review decisions");
  for (const gate of ["technical","safety","learning_quality"]) {
    const decision=await decideGate(versionId,gate);
    assert.equal(decision.response.status,200,"review gate "+gate+" failed: "+JSON.stringify(decision.data));
  }
  const approved=await rest("GET","game_versions",undefined,"?id=eq."+versionId+"&select=status");
  assert.equal(approved[0].status,"approved","all three gates must approve the version");
  const publishFirst=await request(publishUrl,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession)}});
  assert.equal(publishFirst.response.status,200,"fully approved version should publish: "+JSON.stringify(publishFirst.data));
  let live=await rest("GET","games",undefined,"?id=eq."+gameId+"&select=published_version_id");
  assert.equal(live[0].published_version_id,versionId,"publish must atomically update the live version pointer");

  const secondArchive=zip([{name:"index.html",body:"<!doctype html><title>Game9K E2E release 2</title>"}]);
  const secondVersionId=await uploadArchiveAndComplete(secondArchive);
  const secondWorkerOutput=runWorkerOnce();
  assert.match(secondWorkerOutput,/"event":"inspection_passed"/,"second clean build must pass the real worker");
  const secondState=await rest("GET","game_versions",undefined,"?id=eq."+secondVersionId+"&select=status,original_sha256");
  assert.equal(secondState[0].status,"preview_ready");
  assert.equal(secondState[0].original_sha256,createHash("sha256").update(secondArchive).digest("hex"));
  const submitSecond=await submitVersion(secondVersionId);
  assert.equal(submitSecond.response.status,200,"second version submission failed: "+JSON.stringify(submitSecond.data));
  for (const gate of ["technical","safety","learning_quality"]) {
    const decision=await decideGate(secondVersionId,gate);
    assert.equal(decision.response.status,200,"second version gate "+gate+" failed: "+JSON.stringify(decision.data));
  }
  const publishSecond=await request(web+"/api/studio/versions/"+secondVersionId+"/publish",{
    method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession)}
  });
  assert.equal(publishSecond.response.status,200,"second approved version should publish: "+JSON.stringify(publishSecond.data));
  live=await rest("GET","games",undefined,"?id=eq."+gameId+"&select=published_version_id");
  assert.equal(live[0].published_version_id,secondVersionId,"second publish must atomically replace the live pointer");

  const rollback=await request(web+"/api/studio/games/"+gameId+"/rollback",{
    method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession),"Content-Type":"application/json"},
    body:JSON.stringify({targetVersionId:versionId})
  });
  assert.equal(rollback.response.status,200,"rollback to the previous approved version failed: "+JSON.stringify(rollback.data));
  live=await rest("GET","games",undefined,"?id=eq."+gameId+"&select=published_version_id");
  assert.equal(live[0].published_version_id,versionId,"rollback must atomically restore the previous live pointer");
  const releaseStates=await rest("GET","game_versions",undefined,"?id=in.("+versionId+","+secondVersionId+")&select=id,status,original_sha256");
  const byId=new Map(releaseStates.map((row)=>[row.id,row]));
  assert.equal(byId.get(versionId)?.status,"published","rollback target must return to published");
  assert.equal(byId.get(secondVersionId)?.status,"superseded","replaced release must become superseded");
  assert.equal(byId.get(versionId)?.original_sha256,createHash("sha256").update(archive).digest("hex"),"rollback must not mutate original version bytes");
  assert.equal(byId.get(secondVersionId)?.original_sha256,createHash("sha256").update(secondArchive).digest("hex"),"publish/rollback must not mutate second version bytes");
  storageClient.destroy(); storageClient=undefined;
  console.log(JSON.stringify({event:"game9k_upload_release_http_e2e_passed",checks:["Supabase Auth sessions","upload authorization and ownership","MinIO presigned ZIP PUT","idempotent completion","real ZIP worker with ClamAV","preview token and isolated preview handler","missing-index, traversal and EICAR fail-closed quarantine","reviewer RBAC and creator self-review denial","three mandatory review gates","publish blocked before approval","atomic publish pointer update","second release and rollback","immutable original SHA-256 across rollback"],gameId,versionId,sha256:createHash("sha256").update(archive).digest("hex")}));
} finally {
  if (storageClient) storageClient.destroy();
  if (gameId) await rest("PATCH","games",{published_version_id:null,status:"draft"},"?id=eq."+gameId).catch(()=>{});
  for (const id of [versionId,...extraVersionIds].filter(Boolean)) await rest("DELETE","game_versions",undefined,"?id=eq."+id).catch(()=>{});
  if (gameId) await rest("DELETE","games",undefined,"?id=eq."+gameId).catch(()=>{});
  for (const id of users) await request(base+"/auth/v1/admin/users/"+id,{method:"DELETE",headers:authHeaders(service)}).catch(()=>{});
}
