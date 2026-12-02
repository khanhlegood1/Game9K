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
  const [owner, other, player] = await Promise.all([
    createUser("owner-"+suffix+"@example.test",password),
    createUser("other-"+suffix+"@example.test",password),
    createUser("player-"+suffix+"@example.test",password)
  ]);
  users.push(owner.id,other.id,player.id);
  await rest("POST","user_roles",[
    {user_id:owner.id,role:"developer"},{user_id:other.id,role:"developer"}
  ]);
  const games=await rest("POST","games",{owner_id:owner.id,slug:"e2e-"+suffix,title:"Disposable upload E2E",status:"draft"});
  gameId=games[0].id;
  const [ownerSession,otherSession,playerSession]=await Promise.all([
    signIn("owner-"+suffix+"@example.test",password),
    signIn("other-"+suffix+"@example.test",password),
    signIn("player-"+suffix+"@example.test",password)
  ]);
  const url=web+"/api/studio/games/"+gameId+"/uploads";
  const body=JSON.stringify({filename:"game9k-e2e.zip",size:1});
  const anonymous=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000","Content-Type":"application/json"},body});
  assert.ok([401,403].includes(anonymous.response.status),"anonymous upload should be rejected, got "+anonymous.response.status);
  const playerDenied=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(playerSession),"Content-Type":"application/json"},body});
  assert.equal(playerDenied.response.status,403,"player upload should be rejected");
  const otherDenied=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(otherSession),"Content-Type":"application/json"},body});
  assert.equal(otherDenied.response.status,404,"non-owner developer must not learn whether another owner game exists");
  const invalid=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession),"Content-Type":"application/json"},body:JSON.stringify({filename:"../bad.zip",size:1})});
  assert.equal(invalid.response.status,400,"unsafe filename should be rejected");

  const archive=zip();
  const intent=await request(url,{method:"POST",headers:{Origin:"http://localhost:3000",Cookie:sessionCookie(ownerSession),"Content-Type":"application/json"},body:JSON.stringify({filename:"game9k-e2e.zip",size:archive.length})});
  assert.equal(intent.response.status,200,"owner upload intent: "+JSON.stringify(intent.data));
  versionId=intent.data.versionId;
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
  storageClient.destroy(); storageClient=undefined;
  console.log(JSON.stringify({event:"game9k_upload_http_e2e_passed",checks:["Supabase Auth sessions","upload authorization and ownership","MinIO presigned ZIP PUT","idempotent completion","real ZIP worker with ClamAV","preview token and isolated preview handler","missing-index, traversal and EICAR fail-closed quarantine"],gameId,versionId,sha256:createHash("sha256").update(archive).digest("hex")}));
} finally {
  if (storageClient) storageClient.destroy();
  for (const id of [versionId,...extraVersionIds].filter(Boolean)) await rest("DELETE","game_versions",undefined,"?id=eq."+id).catch(()=>{});
  if (gameId) await rest("DELETE","games",undefined,"?id=eq."+gameId).catch(()=>{});
  for (const id of users) await request(base+"/auth/v1/admin/users/"+id,{method:"DELETE",headers:authHeaders(service)}).catch(()=>{});
}
