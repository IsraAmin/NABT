import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(status:number,data:Record<string,unknown>)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
type Profile={id:string;full_name:string;role:string;active:boolean;approval_status:string;supervisor_groups:string[]|null;nabt_group:string|null;phone:string|null;joined_at:string|null;university?:string|null};
type Config={enabled:boolean;model:string;admin_daily_limit:number;director_daily_limit:number;allow_member_names:boolean;allow_university:boolean;allow_phone:boolean;allow_email:boolean;key1_id:string|null;key2_id:string|null};
type Session={id:string;session_date:string;start_time:string|null;end_time:string|null;book_id:string|null;study_type:string;nabt_groups:string[]|null};
type ResponseRow={session_id:string;member_id:string;response:string};
const norm=(s:string)=>s.toLowerCase().normalize("NFKC").replace(/[\u064b-\u065f\u0670]/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي").replace(/\s+/g," ").trim();
const DATE_ZONE="Africa/Khartoum";
const dayStamp=()=>new Intl.DateTimeFormat("en-CA",{timeZone:DATE_ZONE,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function monthTarget(offset:number){const now=dayStamp().split("-").map(Number);const d=new Date(Date.UTC(now[0],now[1]-1+offset,1));return d.toISOString().slice(0,7);}
const withGroup=(groups:string[]|null,allowed:string[])=>Array.isArray(groups)&&groups.some(g=>allowed.includes(g));
function localIntent(question:string){
 const q=norm(question);
 if(/(جامعات|الجامعات|جامعه العضوات|جامعه الاعضاء|جامعه كل)/.test(q))return "members";
 if(/(رقم الهاتف|رقم الجوال|رقم التلفون|الهاتف|جوال|تلفون|ايميل|بريد|جامع[هة])/.test(q))return "member_info";
 if(/(مقارنه|قارن|المجموعتين|نبت 1 ونبت 2|نبت 2 ونبت 1|اداء المجموعات)/.test(q))return "attendance";
 if(/(تعويض|عوضن|عوضت)/.test(q))return "compensations";
 if(/(حضور|حضرت|الغياب|غابت|نسبه|التزام)/.test(q))return "attendance";
 if(/(كتاب|كتب|المكتبه)/.test(q))return "books";
 if(/(فيديو|مرئيات|مرئيه)/.test(q))return "videos";
 if(/(عضوات|عضوة|عضوه|اعضاء|عضو|عضويات|مشتركات|مشتركة|المسجلات|عدد الناس|كم شخص|كم واحدة)/.test(q))return "members";
 if(/(جلسات|جلسه)/.test(q))return "sessions";
 return "overview";
}
function scrubQuestion(question:string,members:Profile[]){
 // Nothing from the user's question goes to Gemini verbatim: names, phones,
 // emails, and arbitrary personal content are never transmitted.
 const q=norm(question);
 return JSON.stringify({
  asks_about_attendance:/(حضور|حضرت|غابت|غياب|التزام|نسبه)/.test(q),
  asks_about_compensations:/(تعويض|عوضن|عوضت)/.test(q),
  asks_about_sessions:/(جلسات|جلسه)/.test(q),
  asks_about_members:/(عضوات|عضوة|عضوه|اعضاء|عضو|عضويات|مشتركات|مشتركة|المسجلات|عدد الناس|كم شخص|كم واحدة)/.test(q),
  asks_about_books:/(كتاب|كتب|المكتبه)/.test(q),
  asks_about_videos:/(فيديو|مرئيات|مرئيه)/.test(q),
  asks_about_member_contact:/(رقم|هاتف|جوال|تلفون|ايميل|بريد|جامع[هة])/.test(q),
  wants_table:/(جدول|قائمه|قائمة|اعرض|وريني|تفاصيل|رتب|ترتيب|مقارنه|مقارنة|كل العضوات|كل الجلسات)/.test(q),
  has_member_reference:members.some(m=>norm(m.full_name).split(" ").some(part=>part.length>2&&q.includes(part))),
  mentions_previous_month:/(الشهر الماضي|الشهر الفات|الشهر السابق|الشهر اللي فات)/.test(q),
  mentions_all_time:/(كل الفتره|كل الشهور|التراكمي|من البدايه|اجمالي|الكل)/.test(q)
 });
}
async function chooseIntent(question:string,members:Profile[],keys:string[],model:string){
 const scrubbed=scrubQuestion(question,members);
 const payload={systemInstruction:{parts:[{text:"You classify Arabic user questions for an educational group management analytics tool. Never assume facts. Return ONLY JSON: {\"intent\":\"attendance|compensations|sessions|members|books|videos|member_info|overview\",\"period\":\"current|previous|all\"}. Questions about numbers or academic statistics belong to their corresponding category. No SQL, no personal data."}]},contents:[{parts:[{text:scrubbed}]}],generationConfig:{temperature:0,maxOutputTokens:160,responseMimeType:"application/json"}};
 let problem="تعذر الاتصال بخدمة Gemini.";
 for(const key of keys){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},body:JSON.stringify(payload),signal:controller.signal});
   clearTimeout(timer);
   if(!response.ok){problem=response.status===429?"تم بلوغ حد Google المؤقت أو اليومي.":response.status===401||response.status===403?"مفتاح Gemini غير صالح أو غير مخول.":response.status===404?"النموذج المختار غير متاح للمشروع.":"تعذّر استدعاء Gemini ("+response.status+").";if([401,403,429,500,502,503,504].includes(response.status))continue;throw new Error(problem);}
   const out=await response.json();
   const value=String(out?.candidates?.[0]?.content?.parts?.map((p:{text?:string})=>p.text||"").join("")||"");
   let parsed:Record<string,unknown>;
   try{parsed=JSON.parse(value);}catch{parsed=JSON.parse(value.match(/\{[\s\S]*\}/)?.[0]||"{}");}
   const options=["attendance","compensations","sessions","members","books","videos","member_info","overview"];
   const local=localIntent(question);
   const intent=local!=="overview"?local:(options.includes(String(parsed.intent))?String(parsed.intent):"overview");
   const normalized=norm(question);
   const localPeriod=/(الشهر الماضي|الشهر الفات|الشهر السابق|الشهر اللي فات)/.test(normalized)?"previous":/(التراكمي|من البدايه|كل الشهور|كل الفتره)/.test(normalized)?"all":members.some(m=>norm(m.full_name).split(" ").some(part=>part.length>2&&normalized.includes(part)))&&!/(اليوم|الشهر الحالي|هذا الشهر|الشهر ده|هذا الاسبوع|الاسبوع ده)/.test(normalized)?"all":null;
   const period=localPeriod||(["current","previous","all"].includes(String(parsed.period))?String(parsed.period):"current");
   return {intent,period};
  }catch(error){clearTimeout(timer);problem=error instanceof Error?error.message:problem;}
 }
 throw new Error(problem);
}
async function allRows(client:ReturnType<typeof createClient>,table:string,fields:string){
 const rows:Record<string,unknown>[]=[];
 for(let from=0;from<50000;from+=500){
  const {data,error}=await client.from(table).select(fields).range(from,from+499);
  if(error)throw new Error("Data read failed: "+table);
  rows.push(...(data||[]));
  if((data||[]).length<500)return rows;
 }
 throw new Error("Query range too large");
}
function countPeriod(date:string,month:string|null){return !month||date.startsWith(month);}
function makeAnswer(intent:string,period:string,question:string,members:Profile[],sessions:Session[],answers:ResponseRow[],books:Record<string,unknown>[],videos:Record<string,unknown>[],config:Config,scope:string[],director:boolean){
 const today=dayStamp();const clock=new Intl.DateTimeFormat("en-GB",{timeZone:DATE_ZONE,hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date());
 const month=period==="all"?null:monthTarget(period==="previous"?-1:0);
 const titlePeriod=period==="all"?"جميع الفترات":period==="previous"?"الشهر الماضي":"الشهر الحالي";
 const activeSessions=sessions.filter(s=>withGroup(s.nabt_groups,scope)&&countPeriod(s.session_date,month)&&(
  s.session_date<today||(s.session_date===today&&(s.end_time||"23:59:59").slice(0,5)<=clock)
 ));
 const sessionIds=new Set(activeSessions.map(s=>s.id));
 // Any approved participant in a group counts as a member, regardless of staff role.
 const scopedMembers=members.filter(m=>m.nabt_group&&scope.includes(m.nabt_group));
 const people=members.filter(m=>m.nabt_group&&scope.includes(m.nabt_group));
 const eligibleMembers=new Set(people.map(m=>m.id));
 const filtered=answers.filter(a=>sessionIds.has(a.session_id)&&eligibleMembers.has(a.member_id));
 const q=norm(question);
 const tableWanted=/(جدول|قائمه|قائمة|اعرض|وريني|تفاصيل|رتب|ترتيب|مقارنه|مقارنة|الاكثر|اكثر|كل العضوات|كل الجلسات|اسماء|اسماءهم)/.test(q);
 const asksBrief=/(كم|عدد|قديش|العدد|شنو عدد|ايش عدد|كام|باختصار|سريع)/.test(q)&&!tableWanted;
 const wantsSummary=/(ملخص|احصائيه|احصائية|تقرير|مؤشرات|تفصيل|تحليل)/.test(q);
 const scopeName=(g:string|null|undefined)=>g==="nabt1"?"نبت 1":g==="nabt2"?"نبت 2":"—";
 const showName=(m:Profile)=>config.allow_member_names?m.full_name:"عضوة";
 const buildTable=(columns:string[],rows:(string|number|null)[][])=>({columns,rows:rows.slice(0,60),total:rows.length});
 const found=people.filter(m=>{
  const name=norm(m.full_name);
  const parts=name.split(" ").filter(part=>part.length>=3);
  return name.length>2&&(q.includes(name)||parts.some(part=>q.split(/[^\p{L}\p{N}]+/u).some(token=>token.length>=3&&(token===part||token.startsWith(part)))));
 }).sort((a,b)=>b.full_name.length-a.full_name.length);
 const member=found.length===1?found[0]:null;
 if(found.length>1)return {answer:"لقيت أكثر من حساب بالاسم دا. حددي الاسم الكامل: "+(config.allow_member_names?found.slice(0,6).map(m=>m.full_name).join("، "):"أضيفي الاسم الكامل عشان أحدد العضوة."),values:{},period:titlePeriod,month:month||"الكل",scope:""};
 const groupCompare=/(مقارنه|قارن|المجموعتين|نبت 1 ونبت 2|نبت 2 ونبت 1|نبت ١ ونبت ٢|نبت ٢ ونبت ١)/.test(q);
 const group=groupCompare?null:q.includes("نبت ٢")||q.includes("نبت 2")?"nabt2":q.includes("نبت ١")||q.includes("نبت 1")?"nabt1":null;
 const selectedMembers=(member?[member]:scopedMembers).filter(m=>!group||m.nabt_group===group);
 const selectedIds=new Set(selectedMembers.map(m=>m.id));
 const selectedSessions=activeSessions.filter(s=>member?withGroup(s.nabt_groups,[member.nabt_group||""]):(!group||withGroup(s.nabt_groups,[group])));
 const selectedSessionsIds=new Set(selectedSessions.map(s=>s.id));
 const selectedResponses=filtered.filter(r=>selectedIds.has(r.member_id)&&selectedSessionsIds.has(r.session_id));
 const base={period:titlePeriod,month:month||"الكل",scope:scope.map(g=>g==="nabt1"?"نبت 1":"نبت 2").join(" و ")};
 const displayName=member&&config.allow_member_names?member.full_name:"العضوة المحددة";
 const respond=(answer:string,values:Record<string,string|number|null>={},table?:{columns:string[];rows:(string|number|null)[][];total:number})=>({
  answer,values,period:base.period,month:base.month,scope:base.scope,
  presentation:table?"table":(asksBrief&&!wantsSummary?"text":(Object.keys(values).length>0?"cards":"text")),
  ...(table?{table}:{})
 });
 if(intent==="member_info"){
  if(!member)return respond("حددي اسم العضوة التي تريدين الاستعلام عن بياناتها، ويمكنك كتابة الاسم الأول إذا كان مميزاً.");
  const askPhone=/(رقم|هاتف|جوال|تلفون)/.test(q),askEmail=/(ايميل|بريد)/.test(q),askUniversity=/(جامع[هة])/.test(q);
  if(askPhone&&!config.allow_phone)return respond("السوبر أدمن لم يسمح للمساعد بعرض أرقام الهواتف.");
  if(askEmail&&!config.allow_email)return respond("عرض البريد الإلكتروني غير مسموح في إعدادات المساعد.");
  if(askUniversity&&!config.allow_university)return respond("عرض الجامعة غير مسموح في إعدادات المساعد.");
  if(!askPhone&&!askEmail&&!askUniversity)return respond("حددي نوع المعلومة المطلوبة: الجامعة، الهاتف، أو البريد الإلكتروني.");
  // Read auth metadata locally only: never transmit these fields to Gemini.
  return {memberInfoId:member.id,displayName,askPhone,askEmail,askUniversity,base};
 }
 if(intent==="members"){
  // Count participation, not technical role: directors and administrators can be members.
  const active=selectedMembers.filter(m=>m.active===true).length;
  const byGroup=scope.filter(g=>!group||g===group).map(g=>({
   group:g,count:selectedMembers.filter(m=>m.nabt_group===g).length
  })).filter(g=>g.count>0);
  const allGroups=byGroup.map(g=>scopeName(g.group)+": "+g.count).join("، ");
  const showUniversity=config.allow_university&&/(جامعه|جامعات)/.test(q);
  const columns=["الاسم","المجموعة","الحالة","الدور","تاريخ الانضمام",...(showUniversity?["الجامعة"]:[])];
  const rows=selectedMembers.map(m=>[showName(m),scopeName(m.nabt_group),m.active?"نشط":"غير نشط",m.role==="director"?"سوبر أدمن":m.role==="admin"?"أدمن":"عضوة",m.joined_at||"—",...(showUniversity?[m.university||"غير محددة"]:[])]);
  const summary=member?"الحساب "+displayName+" مسجل ضمن "+scopeName(member.nabt_group)+".":(group?
    "عدد العضوات والحسابات المعتمدة في "+scopeName(group)+" هو "+selectedMembers.length+".":
    "في نَبْت حالياً "+selectedMembers.length+" عضوة وحساباً معتمداً ضمن مجموعاتك، بما فيها حسابات الإدارة. "+(allGroups?"التوزيع: "+allGroups+".":""));
  return respond(summary,{members:selectedMembers.length,active,inactive:selectedMembers.length-active},tableWanted&&config.allow_member_names?buildTable(columns,rows):undefined);
 }
 if(intent==="sessions"){
  const rows=[...selectedSessions].sort((a,b)=>b.session_date.localeCompare(a.session_date)).map(x=>[x.session_date,x.study_type||"—",x.start_time?.slice(0,5)||"—",x.end_time?.slice(0,5)||"—"]);
  return respond("عدد الجلسات المنتهية في "+titlePeriod+": "+selectedSessions.length+" جلسة.",{sessions:selectedSessions.length},tableWanted?buildTable(["التاريخ","نوع الدراسة","البداية","النهاية"],rows):undefined);
 }
 if(intent==="compensations"){
  const n=selectedResponses.filter(r=>r.response==="compensated").length;
  const rows=selectedMembers.map(m=>[showName(m),scopeName(m.nabt_group),selectedResponses.filter(r=>r.member_id===m.id&&r.response==="compensated").length]).sort((a,b)=>Number(b[2])-Number(a[2]));
  return respond((member?"التعويضات المسجلة لـ "+displayName:"عدد التعويضات المسجلة")+" في "+titlePeriod+": "+n+" تعويضاً.",{compensations:n,attended:selectedResponses.filter(r=>r.response==="attended").length},tableWanted&&config.allow_member_names?buildTable(["الاسم","المجموعة","التعويضات"],rows):undefined);
 }
 if(intent==="attendance"){
  const rates=selectedMembers.map(m=>{
   const relevant=selectedSessions.filter(s=>withGroup(s.nabt_groups,[m.nabt_group||""]));
   const ids=new Set(relevant.map(s=>s.id));
   const response=selectedResponses.filter(r=>r.member_id===m.id&&ids.has(r.session_id));
   const attended=new Set(response.filter(r=>r.response==="attended").map(r=>r.session_id));
   const compensated=new Set(response.filter(r=>r.response==="compensated").map(r=>r.session_id).filter(id=>!attended.has(id)));
   return {person:m,total:relevant.length,attended:attended.size,compensated:compensated.size,rate:relevant.length?Math.round((attended.size+compensated.size)*100/relevant.length):null};
  });
  const total=rates.reduce((v,r)=>v+r.total,0),attended=rates.reduce((v,r)=>v+r.attended,0),compensated=rates.reduce((v,r)=>v+r.compensated,0);
  const attendanceRate=total?Math.round(attended*100/total):null;
  const engagementRate=total?Math.round((attended+compensated)*100/total):null;
  const rows=rates.map(r=>[showName(r.person),scopeName(r.person.nabt_group),r.total,r.attended,r.compensated,r.total?Math.round(100*r.attended/r.total)+"%":"—"]).sort((a,b)=>Number(b[3])-Number(a[3]));
  const byGroup=scope.filter(g=>selectedMembers.some(m=>m.nabt_group===g)).map(g=>{
   const groupRates=rates.filter(r=>r.person.nabt_group===g);
   const total=groupRates.reduce((v,r)=>v+r.total,0);
   const attendance=groupRates.reduce((v,r)=>v+r.attended,0);
   const compensation=groupRates.reduce((v,r)=>v+r.compensated,0);
   return [scopeName(g),groupRates.length,total,attendance,compensation,total?Math.round(attendance*100/total)+"%":"—"] as (string|number|null)[];
  });
  const table=groupCompare?buildTable(["المجموعة","الأعضاء","فرص الحضور","حضور","تعويض","نسبة الحضور"],byGroup):tableWanted&&config.allow_member_names?buildTable(["الاسم","المجموعة","الجلسات","الحضور","التعويض","نسبة الحضور"],rows):undefined;
  return respond((member?"إحصائيات "+displayName:"إحصائيات الحضور")+" في "+titlePeriod+": "+(attendanceRate===null?"لا توجد جلسات مكتملة للحساب.":"الحضور الفعلي "+attendanceRate+"%، والالتزام باحتساب التعويض "+engagementRate+"%.")+" (الحضور "+attended+"، التعويض "+compensated+" من "+total+" فرصة حضور).",{attendance_rate:attendanceRate,participation_rate:engagementRate,attended,compensations:compensated,eligible_sessions:total},table);
 }
 if(intent==="books"){
  const scoped=books.filter(b=>director||withGroup(b.nabt_groups as string[]|null,scope));
  const rows=scoped.map(b=>[String(b.title||"—"),String(b.author||"—"),String(b.status||"—")]);
  return respond("المكتبة تحتوي على "+scoped.length+" كتاباً متاحاً للنطاق المحدد، منها "+scoped.filter(b=>b.status==="completed").length+" مكتملة.",{books:scoped.length,completed:scoped.filter(b=>b.status==="completed").length,in_progress:scoped.filter(b=>b.status==="in_progress").length},tableWanted?buildTable(["الكتاب","المؤلف","الحالة"],rows):undefined);
 }
 if(intent==="videos"){
  const scoped=videos.filter(v=>director||withGroup(v.nabt_groups as string[]|null,scope));
  const rows=scoped.map(v=>[String(v.title||"—"),String(v.category||"عام"),v.is_published?"منشور":"غير منشور"]);
  return respond("عدد المرئيات في نطاقك "+scoped.length+"، المنشور منها "+scoped.filter(v=>v.is_published).length+".",{videos:scoped.length,published:scoped.filter(v=>v.is_published).length},tableWanted?buildTable(["المرئية","التصنيف","الحالة"],rows):undefined);
 }
 return respond("ملخص "+titlePeriod+": عدد العضوات والحسابات المعتمدة "+scopedMembers.length+"، والجلسات المنتهية "+activeSessions.length+"، وتسجيلات الحضور "+filtered.filter(r=>r.response==="attended").length+"، والتعويضات "+filtered.filter(r=>r.response==="compensated").length+".",{members:scopedMembers.length,sessions:activeSessions.length,attended:filtered.filter(r=>r.response==="attended").length,compensations:filtered.filter(r=>r.response==="compensated").length});
}
Deno.serve(async (req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const url=Deno.env.get("SUPABASE_URL"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!serviceKey)return reply(503,{error:"خدمة المساعد غير مهيأة."});
 const token=req.headers.get("Authorization")?.replace(/^Bearer\s+/i,"").trim();
 if(!token)return reply(401,{error:"يجب تسجيل الدخول أولاً."});
 const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return reply(401,{error:"انتهت جلسة الدخول."});
 const uid=auth.user.id;
 const {data:profile,error:profileError}=await db.from("profiles").select("id,role,active,approval_status,supervisor_groups,nabt_group").eq("id",uid).single();
 if(profileError||!profile||!["director","admin"].includes(profile.role)||profile.active!==true||profile.approval_status!=="approved")return reply(403,{error:"المساعد الذكي للإدارة فقط."});
 const director=profile.role==="director";
 const scope=director?["nabt1","nabt2"]:(profile.supervisor_groups?.length?profile.supervisor_groups:[profile.nabt_group].filter(Boolean));
 const {data:cfg,error:cfgError}=await db.from("nabt_ai_config").select("*").eq("id",true).single();
 if(cfgError||!cfg)return reply(503,{error:"لم تكتمل إعدادات المساعد."});
 const config=cfg as Config;
 const limit=director?config.director_daily_limit:config.admin_daily_limit;
 const {data:usage}=await db.from("nabt_ai_usage").select("used").eq("user_id",uid).eq("usage_date",dayStamp()).maybeSingle();
 const used=Number(usage?.used||0);
 const body=await req.json().catch(()=>null) as Record<string,unknown>|null;
 if(!body||typeof body.action!=="string")return reply(400,{error:"الطلب غير صحيح."});
 if(body.action==="status")return reply(200,{enabled:config.enabled,configured:!!(config.key1_id||config.key2_id),remaining:Math.max(0,limit-used),limit,model:config.model});
 if(body.action==="get_settings"){
  if(!director)return reply(403,{error:"إعدادات المساعد للسوبر أدمن فقط."});
  return reply(200,{enabled:config.enabled,model:config.model,admin_daily_limit:config.admin_daily_limit,director_daily_limit:config.director_daily_limit,allow_member_names:config.allow_member_names,allow_university:config.allow_university,allow_phone:config.allow_phone,allow_email:config.allow_email,key1_configured:!!config.key1_id,key2_configured:!!config.key2_id});
 }
 if(body.action==="save_settings"){
  if(!director)return reply(403,{error:"الإعدادات للسوبر أدمن فقط."});
  const allowed=["enabled","model","admin_daily_limit","director_daily_limit","allow_member_names","allow_university","allow_phone","allow_email"];
  const update:Record<string,unknown>={};
  for(const name of allowed)if(Object.prototype.hasOwnProperty.call(body,name))update[name]=body[name];
  for(const field of ["admin_daily_limit","director_daily_limit"])if(field in update&&(!Number.isInteger(update[field])||Number(update[field])<1||Number(update[field])>300))return reply(400,{error:"حد الأسئلة يجب أن يكون بين 1 و300."});
  if("model" in update&&(!/^gemini-[a-zA-Z0-9._-]{2,70}$/.test(String(update.model))))return reply(400,{error:"اسم نموذج Gemini غير صحيح."});
  for(const name of ["enabled","allow_member_names","allow_university","allow_phone","allow_email"])if(name in update&&typeof update[name]!=="boolean")return reply(400,{error:"الإعدادات غير صحيحة."});
  if(Object.keys(update).length){const {error}=await db.from("nabt_ai_config").update({...update,updated_at:new Date().toISOString()}).eq("id",true);if(error)return reply(500,{error:"تعذر حفظ الإعدادات."});}
  return reply(200,{success:true});
 }
 if(body.action==="save_key"||body.action==="clear_key"){
  if(!director)return reply(403,{error:"المفاتيح للسوبر أدمن فقط."});
  const slot=Number(body.slot);
  if(slot!==1&&slot!==2)return reply(400,{error:"المفتاح المحدد غير صحيح."});
  if(body.action==="save_key"&&(typeof body.key!=="string"||body.key.length<12||body.key.length>400||/\s/.test(body.key)))return reply(400,{error:"أدخلي مفتاح API صالحاً."});
  const {error}=body.action==="save_key"
   ?await db.rpc("nabt_ai_save_key",{p_slot:slot,p_key:body.key})
   :await db.rpc("nabt_ai_clear_key",{p_slot:slot});
  if(error)return reply(500,{error:"تعذر حفظ المفتاح بأمان."});
  return reply(200,{success:true});
 }
 if(body.action!=="chat")return reply(400,{error:"الأمر غير معروف."});
 if(!config.enabled)return reply(403,{error:"المساعد معطل من إعدادات النظام."});
 if(used>=limit)return reply(429,{error:"وصلتي إلى الحد اليومي للأسئلة. جرّبي غداً.",remaining:0});
 const question=typeof body.question==="string"?body.question.trim():"";
 if(question.length<3||question.length>500)return reply(400,{error:"اكتبي سؤالاً من 3 إلى 500 حرف."});
 if(!config.key1_id&&!config.key2_id)return reply(503,{error:"لا يوجد مفتاح Gemini محفوظ. أضيفيه من إعدادات النظام."});
 const {data:secrets,error:keyError}=await db.rpc("nabt_ai_read_keys");
 if(keyError)return reply(503,{error:"تعذر قراءة إعدادات Gemini."});
 const keys=[secrets?.primary,secrets?.backup].filter((x:unknown):x is string=>typeof x==="string"&&x.length>10);
 if(!keys.length)return reply(503,{error:"لم يتم إعداد مفاتيح Gemini بعد."});
 const {data:claimed,error:claimError}=await db.rpc("nabt_ai_claim",{p_user:uid,p_limit:limit});
 if(claimError)return reply(500,{error:"تعذر التحقق من الحصة اليومية."});
 if(!claimed)return reply(429,{error:"اكتمل عدد الأسئلة اليوم.",remaining:0});
 try{
  const [memberRows,sessionRows,responseRows,bookRows,videoRows]=await Promise.all([
   allRows(db,"profiles","id,full_name,role,active,approval_status,supervisor_groups,nabt_group,phone,joined_at"),
   allRows(db,"sessions","id,session_date,start_time,end_time,book_id,nabt_groups,study_type"),
   allRows(db,"session_responses","session_id,member_id,response"),
   allRows(db,"books","id,title,author,status,nabt_groups"),
   allRows(db,"resource_videos","id,title,category,is_published,nabt_groups,series_id")
  ]);
  const members=(memberRows as unknown as Profile[]).filter(m=>m.nabt_group&&scope.includes(m.nabt_group)&&m.approval_status==="approved");
  // University remains server-side; never send it or member identities to Gemini.
  if(config.allow_university&&/(جامع[هة]|جامعات)/.test(norm(question))){
   const ids=new Set(members.map(m=>m.id));
   const universities=new Map<string,string>();
   for(let page=1;page<=3;page++){
    const {data:users,error:userError}=await db.auth.admin.listUsers({page,perPage:200});
    if(userError)break;
    for(const u of users.users||[])if(ids.has(u.id))universities.set(u.id,String(u.user_metadata?.university||""));
    if((users.users||[]).length<200)break;
   }
   for(const member of members)member.university=universities.get(member.id)||null;
  }
  // Gemini only classifies sanitized questions: no database records, keys, or identifying fields are sent.
  const intent=await chooseIntent(question,members,keys,config.model);
  // Never show director-only series resources to standard admins, including their aggregate counts.
  const series=await allRows(db,"video_series","id,director_only,created_by");
  const restricted=new Map(series.filter(x=>x.director_only===true).map(x=>[String(x.id),String(x.created_by||"")]));
  const safeVideos=videoRows.filter(v=>!v.series_id||!restricted.has(String(v.series_id))||(director&&restricted.get(String(v.series_id))===uid));
  const raw=makeAnswer(intent.intent,intent.period,question,members,sessionRows as unknown as Session[],responseRows as unknown as ResponseRow[],bookRows,safeVideos,config,scope,director);
  if("memberInfoId" in raw){
   const info=raw as {memberInfoId:string;displayName:string;askPhone:boolean;askEmail:boolean;askUniversity:boolean;base:{period:string;month:string;scope:string}};
   const member=members.find(m=>m.id===info.memberInfoId);
   if(!member)throw new Error("العضوة خارج نطاق الصلاحية.");
   const fields:string[]=[];
   if(info.askPhone)fields.push("الهاتف: "+(member.phone||"غير مسجل"));
   if(info.askEmail||info.askUniversity){
    const {data,error}=await db.auth.admin.getUserById(member.id);
    if(error||!data.user)throw new Error("تعذر الحصول على البيانات.");
    if(info.askEmail)fields.push("البريد: "+(data.user.email||"غير مسجل"));
    if(info.askUniversity)fields.push("الجامعة: "+(String(data.user.user_metadata?.university||"غير مسجلة")));
   }
   return reply(200,{answer:info.displayName+"\n"+fields.join("\n"),values:{},period:info.base.period,remaining:limit-Number(claimed),scope:info.base.scope});
  }
  return reply(200,{...raw,remaining:limit-Number(claimed)});
 }catch(error){
  await db.rpc("nabt_ai_refund",{p_user:uid});
  return reply(502,{error:error instanceof Error?error.message:"تعذرت الإجابة. لم يُخصم السؤال من حصتك."});
 }
});