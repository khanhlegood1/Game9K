import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";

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
function zip() {
  const entries = [{ name: "index.html", body: "<!doctype html><title>Game9K E2E</title>" }];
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
  const rows=await rest("GET","game_versions",undefined,"?id=eq."+versionId+"&select=id,status,upload_completed_at,original_object_key");
  assert.equal(rows.length,1);
  assert.equal(rows[0].status,"uploaded");
  assert.ok(rows[0].upload_completed_at);
  assert.ok(rows[0].original_object_key.startsWith("quarantine/"+gameId+"/"));
  console.log(JSON.stringify({event:"game9k_upload_http_e2e_passed",checks:["Supabase Auth sessions","anonymous/player/non-owner authorization","upload intent","MinIO presigned ZIP PUT","R2-compatible HEAD verification","PostgreSQL idempotent finalization"],gameId,versionId,sha256:createHash("sha256").update(archive).digest("hex")}));
} finally {
  if (versionId) await rest("DELETE","game_versions",undefined,"?id=eq."+versionId).catch(()=>{});
  if (gameId) await rest("DELETE","games",undefined,"?id=eq."+gameId).catch(()=>{});
  for (const id of users) await request(base+"/auth/v1/admin/users/"+id,{method:"DELETE",headers:authHeaders(service)}).catch(()=>{});
}
