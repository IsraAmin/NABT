import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {supabase} from './supabase';
import {NabtAiAssistant,NabtAiSettings} from './NabtAiAssistant';
import TrackedYouTubePlayer from './TrackedYouTubePlayer';
import {LayoutDashboard,CalendarCheck2,History,BookOpen,LogOut,Leaf,ArrowLeft,UsersRound,Menu,X,Sun,Moon,UserRound,ShieldCheck,Camera,BookMarked,ExternalLink,Bell,Pencil,Trash2,BarChart3,AlertTriangle,Eye,EyeOff,UserCheck,UserMinus,Sprout,Video,PlayCircle,CheckCircle2,Circle,LockKeyhole} from 'lucide-react';
type Profile={id:string;full_name:string;role:'director'|'admin'|'member';active?:boolean;approval_status?:'pending'|'approved'|'rejected';nabt_group?:'nabt1'|'nabt2'|null;supervisor_groups?:string[];password_setup_required?:boolean};
type SignupApplication={id:string;full_name:string;email:string;phone:string;birth_date:string;country:string;city:string;nabt_group:'nabt1'|'nabt2';created_at:string};
type PrivateMemberDetails={id:string;full_name:string;role:Profile['role'];active:boolean|null;joined_at:string|null;created_at:string|null;email:string|null;phone:string|null;birth_date:string|null;country:string|null;city:string|null;university:string|null;bio:string|null;avatar_url:string|null;nabt_group:'nabt1'|'nabt2'|null};
type Book={id:string;title:string;author:string|null;status:string;source_url?:string|null;description?:string|null;cover_url?:string|null;nabt_groups?:string[]};
type ResourceVideo={id:string;youtube_id:string|null;source_url?:string|null;title:string;description:string;category:string;is_published:boolean;sort_order:number;created_at:string;series_id:string|null;access_status:'available'|'locked'|'hidden';nabt_groups?:string[];admin_only?:boolean};
type VideoSeries={id:string;title:string;description:string;cover_youtube_id:string|null;published:boolean;sort_order:number;nabt_groups?:string[];director_only?:boolean;admin_only?:boolean};
type VideoProgress={member_id:string;video_id:string;position_seconds:number;duration_seconds:number;max_watched_seconds:number;completed:boolean;completion_method:'self_report'|'tracked'|null;updated_at:string};
type Session={id:string;session_date:string;study_type:string;book_id:string|null;description:string|null;start_time:string|null;end_time:string|null;nabt_groups:string[]};
type Attendance={session_id:string;member_id:string;status:'present'|'absent'};
type SessionResponse={session_id:string;member_id:string;response:'attended'|'compensated';compensation_text:string|null};
type ThamaratPost={id:string;author_id:string;author_name:string;session_id:string|null;source_type:'compensation'|'editorial';title:string;body:string;status:'published'|'hidden';created_at:string;credited_name:string|null;last_edited_by:string|null;updated_at:string;credited_member_id:string|null;nabt_groups?:string[]};
const today=()=>new Date(Date.now()+2*3600_000).toISOString().slice(0,10);
const sessionEnded=(x:Session)=>Date.now()>=new Date(x.session_date+'T'+(x.end_time||'23:59:59')+'+02:00').getTime();
const authConnectionError=(message:string)=>/failed to fetch|networkerror|network request failed|fetch failed|load failed/i.test(message)?'تعذر الاتصال بخدمة تسجيل الحسابات. تحققي من الإنترنت، وجربي شبكة أخرى ثم أعيدي المحاولة. إذا استمرت المشكلة، افتحي رابط فحص اتصال Supabase.':message;
const emailError=(message:string)=>/rate limit|email.*limit|over_email_send_rate_limit|too many requests/i.test(message)?'تم بلوغ حد إرسال البريد لدى خدمة Supabase. انتظري قليلًا قبل إعادة المحاولة، أو فعّلي SMTP مخصصًا من إعدادات المشروع لرفع السعة. لا يمكن إلغاء حد المزوّد من داخل نبت.':message;
const youtubeVideoId=(raw:string):string|null=>{
 try{
  const url=new URL(raw.trim());
  const host=url.hostname.toLowerCase().replace(/^www\./,'').replace(/^m\./,'');
  const parts=url.pathname.split('/').filter(Boolean);
  const id=host==='youtu.be'?parts[0]||'':(host==='youtube.com'||host==='youtube-nocookie.com')?(parts[0]==='watch'?url.searchParams.get('v')||'':['shorts','live','embed','v'].includes(parts[0])?parts[1]||'':''):'';
  return /^[a-zA-Z0-9_-]{11}$/.test(id)?id:null;
 }catch{return null;}
};
const driveVideoId=(raw:string):string|null=>{try{const u=new URL(raw.trim());if(!['drive.google.com','docs.google.com'].includes(u.hostname))return null;const id=u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1]||u.searchParams.get('id');return id&&/^[a-zA-Z0-9_-]{10,}$/.test(id)?id:null;}catch{return null;}};
const videoProvider=(video:ResourceVideo)=>video.source_url&&driveVideoId(video.source_url)?'drive':'youtube';
const videoLink=(video:ResourceVideo)=>videoProvider(video)==='drive'?video.source_url!:'https://www.youtube.com/watch?v='+video.youtube_id;
const videoThumbnail=(video:ResourceVideo)=>videoProvider(video)==='drive'?'https://drive.google.com/thumbnail?id='+driveVideoId(video.source_url!)+'&sz=w640':'https://i.ytimg.com/vi/'+video.youtube_id+'/hqdefault.jpg';
const shareVideo=(video:ResourceVideo)=>{const url=new URL(window.location.href);url.hash='lesson/'+video.id;const configured=(import.meta.env.VITE_VIDEO_SHARE_ENDPOINT as string|undefined)?.trim()||'https://cieyyciklonkmeadgnzq.supabase.co/functions/v1/share-video';const shareUrl=configured.replace(/\/$/,'')+'?id='+encodeURIComponent(video.id);window.open('https://wa.me/?text='+encodeURIComponent([video.title,video.description?.trim(),shareUrl].filter(Boolean).join('\n\n')),'_blank','noopener,noreferrer');};
const nabtGroupLabel=(group:string|null|undefined)=>group==='nabt1'?'نبت 1':group==='nabt2'?'نبت 2':'غير محددة';
const statusLabel=(s:string)=>({planned:'مخطط لها',in_progress:'قيد الدراسة',completed:'مكتملة',for_benefit:'للفائدة'}[s]||s);

type NabtGroup='nabt1'|'nabt2';
function GroupScopeEditor({value,onChange,allowed,allowEmpty=false,label='المجموعة المستهدفة'}:{
 value:string[];onChange:(groups:string[])=>void;allowed:string[];allowEmpty?:boolean;label?:string
}){
 const name=(g:string)=>g==='nabt2'?'نبت 2':'نبت 1';
 if(allowed.length===1)return <div style={{display:'flex',alignItems:'center',gap:9,flexWrap:'wrap',margin:'8px 0 12px',fontSize:'.83rem'}}>
  <span style={{opacity:.76}}>{label}</span>
  <span style={{padding:'5px 11px',border:'1px solid rgba(28,116,77,.22)',borderRadius:999,fontWeight:600,fontSize:'.8rem',background:'rgba(28,116,77,.07)'}}>{name(allowed[0])} · تلقائي</span>
 </div>;
 return <fieldset style={{border:'1px solid var(--line,rgba(22,87,60,.14))',borderRadius:12,margin:'10px 0 14px',padding:'9px 12px 11px',minWidth:0}}>
  <legend style={{fontSize:'.79rem',fontWeight:600,opacity:.82,padding:'0 6px'}}>{label}</legend>
  <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
  {(['nabt1','nabt2'] as const).filter(g=>allowed.includes(g)).map(g=><label key={g} style={{display:'inline-flex',alignItems:'center',gap:7,margin:0,padding:'6px 11px',borderRadius:9,border:value.includes(g)?'1px solid rgba(29,123,79,.42)':'1px solid var(--line,rgba(22,87,60,.15))',background:value.includes(g)?'rgba(29,123,79,.07)':'transparent',fontSize:'.82rem',fontWeight:value.includes(g)?650:450,cursor:'pointer',lineHeight:1.25}}>
   <input type="checkbox" style={{width:14,height:14,margin:0,accentColor:'#19764d',flexShrink:0}} checked={value.includes(g)} onChange={e=>{const next=e.target.checked?[...value,g]:value.filter(v=>v!==g);if(next.length||allowEmpty)onChange(next)}}/>
   {name(g)}</label>)}
  </div>
  {allowEmpty&&<div style={{fontSize:'.75rem',opacity:.65,marginTop:7}}>بدون تحديد = مخفي عن المجموعتين</div>}
 </fieldset>;
}
export default function App(){
 useEffect(()=>{document.getElementById('boot')?.remove();},[]);
 useEffect(()=>{if('serviceWorker' in navigator){void navigator.serviceWorker.register('/NABT/sw.js',{scope:'/NABT/'}).catch(()=>{});}},[]);
 useEffect(()=>{if(!supabase)return;try{const key='nabt-visitor-id';let id=localStorage.getItem(key);if(!id||!/^[0-9a-f-]{36}$/i.test(id)){id=crypto.randomUUID();localStorage.setItem(key,id);}void supabase.rpc('record_site_visit',{p_visitor_id:id}).then(()=>{});}catch{/* Visitor tracking must not interrupt the platform */}},[]);
 const [menuOpen,setMenuOpen]=useState(false);
 const notificationInitialized=useRef(false);
 const notificationSeen=useRef(new Set<string>());
 const [notifications,setNotifications]=useState<{id:string;title:string;body:string;created_at:string}[]>([]);
 const [readNotificationIds,setReadNotificationIds]=useState<string[]>([]);
 const [notificationsOpen,setNotificationsOpen]=useState(false);
 const unreadNotifications=notifications.filter(n=>!readNotificationIds.includes(n.id));
 const [notifyTitle,setNotifyTitle]=useState(''),[notifyBody,setNotifyBody]=useState(''),[sendingNotification,setSendingNotification]=useState(false);
 const [deviceNotifications,setDeviceNotifications]=useState(typeof Notification!=='undefined'?Notification.permission:'unsupported');
 const [siteStats,setSiteStats]=useState<{visits_total:number;visitors_total:number;visits_today:number;visitors_today:number;daily:{day:string;visits:number;visitors:number}[]}|null>(null);
 const [statsLoading,setStatsLoading]=useState(false),[statsError,setStatsError]=useState('');
 const [attendanceStats,setAttendanceStats]=useState<{sessions_total:number;sessions_ended:number;attendance_total:number;compensations_total:number;members_total:number;daily:{date:string;attendance:number}[]}|null>(null);
 const [attendancePeriod,setAttendancePeriod]=useState<'days'|'weeks'|'months'>('days');
 const [adminTab,setAdminTab]=useState<'sessions'|'books'|'members'|'system'|'thamarat'|'videos'|'audit'>('members');
 const [,refreshClock]=useState(0);
 useEffect(()=>{const id=window.setInterval(()=>refreshClock(v=>v+1),30000);return()=>window.clearInterval(id);},[]);
 const [installEvent,setInstallEvent]=useState<Event|null>(null);
 const [showInstall,setShowInstall]=useState(()=>{try{return !sessionStorage.getItem('nabt-install-dismissed')}catch{return true}});
 const [installInstructions,setInstallInstructions]=useState(false);
 const mobileDevice=typeof window!=='undefined'&&(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||window.matchMedia('(max-width: 800px)').matches);
 const iosDevice=typeof window!=='undefined'&&/iPhone|iPad|iPod/i.test(navigator.userAgent);
 const installed=typeof window!=='undefined'&&(window.matchMedia('(display-mode: standalone)').matches||Boolean((navigator as Navigator & {standalone?:boolean}).standalone));
 useEffect(()=>{const listener=(e:Event)=>{e.preventDefault();setInstallEvent(e)};window.addEventListener('beforeinstallprompt',listener);const done=()=>setShowInstall(false);window.addEventListener('appinstalled',done);return()=>{window.removeEventListener('beforeinstallprompt',listener);window.removeEventListener('appinstalled',done)}},[]);
 async function requestInstall(){if(installEvent){const event=installEvent as Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};await event.prompt();const choice=await event.userChoice;if(choice.outcome==='accepted')setShowInstall(false);setInstallEvent(null);}else setInstallInstructions(true);}
 function dismissInstall(){setShowInstall(false);try{sessionStorage.setItem('nabt-install-dismissed','1')}catch{}}

 const [view,setView]=useState<'home'|'profile'|'admin'|'statistics'|'notifications'|'books'|'attendance'|'manage-books'|'thamarat'|'series'|'lesson'|'about-us'>(()=>{const route=window.location.hash.replace('#','');return route.startsWith('series/')?'series':route.startsWith('lesson/')?'lesson':['home','profile','admin','statistics','notifications','books','attendance','manage-books','thamarat','about-us'].includes(route)?route as 'home'|'profile'|'admin'|'books'|'attendance':'home';});
 useEffect(()=>{const onHash=()=>{const route=window.location.hash.replace('#','');if(route.startsWith('series/'))setView('series');else if(route.startsWith('lesson/'))setView('lesson');else if(['home','profile','admin','statistics','notifications','books','attendance','thamarat','about-us'].includes(route))setView(route as 'home'|'profile'|'admin'|'books'|'attendance');else setView('home');};window.addEventListener('hashchange',onHash);return()=>window.removeEventListener('hashchange',onHash);},[]);
 const [about,setAbout]=useState(''),[contact,setContact]=useState(''),[avatar,setAvatar]=useState(''),[displayName,setDisplayName]=useState(''),[uploading,setUploading]=useState(false);
 const [resourceTab,setResourceTab]=useState<'books'|'videos'|'private-videos'>('books');
 const [resourceVideos,setResourceVideos]=useState<ResourceVideo[]>([]);
 const [videoSeries,setVideoSeries]=useState<VideoSeries[]>([]);
 const [videoProgress,setVideoProgress]=useState<VideoProgress[]>([]);
 const [videoManageMode,setVideoManageMode]=useState<'browse'|'add-video'|'add-series'|'edit-video'|'edit-series'>('browse');
 const [videoManageSeries,setVideoManageSeries]=useState('');
 const [videoAdminSearch,setVideoAdminSearch]=useState('');
 const [sessionManageMode,setSessionManageMode]=useState<'browse'|'create'|'edit'>('browse');
 const [seriesTitle,setSeriesTitle]=useState('');
 const [seriesDescription,setSeriesDescription]=useState('');
 const [seriesPublished,setSeriesPublished]=useState(true);
 const [seriesDirectorOnly,setSeriesDirectorOnly]=useState(false);
 const [videoAdminOnly,setVideoAdminOnly]=useState(false);
 const [seriesTargetGroups,setSeriesTargetGroups]=useState<string[]>(['nabt1']);
 const [videoTargetGroups,setVideoTargetGroups]=useState<string[]>(['nabt1']);
 const [editingSeriesId,setEditingSeriesId]=useState<string|null>(null);
 const [videoSeriesChoice,setVideoSeriesChoice]=useState('');
 const [openedSeries,setOpenedSeries]=useState<string|null>(null);
 const [watchInfoTab,setWatchInfoTab]=useState<'about'|'notes'>('about');
 function openSeriesPage(id:string){setOpenedSeries(id);setResourceTab(videoSeries.find(x=>x.id===id)?.admin_only||videoSeries.find(x=>x.id===id)?.director_only?'private-videos':'videos');setView('series');window.location.hash='series/'+id;window.scrollTo(0,0);}
 function openLessonPage(video:ResourceVideo){if(video.admin_only&&!staff)return;if(video.access_status!=='available'||!video.is_published){return;}setWatchError('');setWatchInfoTab('about');setWatchVideo(video);setView('lesson');window.location.hash='lesson/'+video.id;window.scrollTo(0,0);}
 function leaveLessonPage(seriesId:string|null){setWatchVideo(null);setView(seriesId?'series':'books');window.location.hash=seriesId?'series/'+seriesId:'books';if(!seriesId)setResourceTab(watchVideo?.admin_only?'private-videos':'videos');window.scrollTo(0,0);}

 const [watchError,setWatchError]=useState('');
 const checkpointLatest=useRef<{videoId:string;position:number;duration:number;watched:number}|null>(null);
 const savingCheckpoint=useRef(false);
 const [videoUrl,setVideoUrl]=useState('');
 const [videoTitle,setVideoTitle]=useState('');
 const [videoDescription,setVideoDescription]=useState('');
 const [videoCategory,setVideoCategory]=useState('عام');
 const [videoSort,setVideoSort]=useState(0);
 const [videoPublished,setVideoPublished]=useState(true);
 const [editingVideoId,setEditingVideoId]=useState<string|null>(null);
 const [watchVideo,setWatchVideo]=useState<ResourceVideo|null>(null);
 const [videoSearch,setVideoSearch]=useState('');
 const [expandedVideoDescriptions,setExpandedVideoDescriptions]=useState<string[]>([]);
 const [bookLink,setBookLink]=useState(''),[bookDescription,setBookDescription]=useState(''),[bookCover,setBookCover]=useState<File|null>(null);
 const [editingBookId,setEditingBookId]=useState<string|null>(null),[editingSessionId,setEditingSessionId]=useState<string|null>(null),[bookStatus,setBookStatus]=useState('planned');
 const [confirmation,setConfirmation]=useState<{kind:'logout'|'book'|'session';id?:string;label:string}|null>(null);
 const [memberAvatars,setMemberAvatars]=useState<Record<string,string>>({});
 const [memberDetails,setMemberDetails]=useState<Profile|null>(null);
 const [memberPrivateDetails,setMemberPrivateDetails]=useState<PrivateMemberDetails|null>(null);
 const [memberDetailsLoading,setMemberDetailsLoading]=useState(false);
 const [memberDetailsError,setMemberDetailsError]=useState('');
 const [userConfirm,setUserConfirm]=useState<{user:Profile;changes:{role?:Profile['role'];active?:boolean;approval_status?:'pending'|'approved'|'rejected';nabt_group?:'nabt1'|'nabt2';supervisor_groups?:string[]};message:string}|null>(null);
 const [deleteMemberConfirm,setDeleteMemberConfirm]=useState<Profile|null>(null);
 const [deleteMemberName,setDeleteMemberName]=useState('');
 const [university,setUniversity]=useState(''),[birthDate,setBirthDate]=useState(''),[profileCountry,setProfileCountry]=useState(''),[profileCity,setProfileCity]=useState('');
 const [editingProfile,setEditingProfile]=useState(false);
 const [theme,setTheme]=useState<'light'|'dark'>(()=>{try{const saved=localStorage.getItem('nabt-theme');if(saved==='dark'||saved==='light')return saved;return window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}catch{return 'light';}});
 useEffect(()=>{document.documentElement.dataset.theme=theme;try{localStorage.setItem('nabt-theme',theme);}catch{}},[theme]);
 const [uid,setUid]=useState<string|null>(null),[profile,setProfile]=useState<Profile|null>(null);
 const [profileLoading,setProfileLoading]=useState(true),[profileError,setProfileError]=useState(false),[profileRetry,setProfileRetry]=useState(0);
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[notice,setNotice]=useState('');
 const [emailLoginSent,setEmailLoginSent]=useState(false),[emailLoginCode,setEmailLoginCode]=useState('');
 const [newPassword,setNewPassword]=useState(''),[repeatNewPassword,setRepeatNewPassword]=useState(''),[passwordRecovery,setPasswordRecovery]=useState(false);
 const [changePasswordOpen,setChangePasswordOpen]=useState(false),[currentProfilePassword,setCurrentProfilePassword]=useState(''),[nextProfilePassword,setNextProfilePassword]=useState(''),[confirmProfilePassword,setConfirmProfilePassword]=useState(''),[profilePasswordMessage,setProfilePasswordMessage]=useState(''),[profilePasswordSaving,setProfilePasswordSaving]=useState(false);
 const [register,setRegister]=useState(false),[fullName,setFullName]=useState(''),[confirmPassword,setConfirmPassword]=useState('');
 const [showPassword,setShowPassword]=useState(false),[showConfirmPassword,setShowConfirmPassword]=useState(false);
 const [signupGroup,setSignupGroup]=useState<'nabt1'|'nabt2'|''>('');
 const [signupPhone,setSignupPhone]=useState(''),[signupBirthDate,setSignupBirthDate]=useState(''),[signupCountry,setSignupCountry]=useState(''),[signupCity,setSignupCity]=useState('');
 const processedApplicationIds=useRef(new Set<string>());
 const [registrationRequests,setRegistrationRequests]=useState<SignupApplication[]>([]);
 const [applicationDetails,setApplicationDetails]=useState<SignupApplication|null>(null);
 const [members,setMembers]=useState<Profile[]>([]),[books,setBooks]=useState<Book[]>([]),[sessions,setSessions]=useState<Session[]>([]),[attendance,setAttendance]=useState<Attendance[]>([]);
 const [calendarMonth,setCalendarMonth]=useState(today().slice(0,7));
 const [sessionTargetGroups,setSessionTargetGroups]=useState<string[]>(['nabt1']);
 const [date,setDate]=useState(today()),[studyType,setStudyType]=useState('دراسة'),[bookId,setBookId]=useState(''),[sessionDescription,setSessionDescription]=useState(''),[startTime,setStartTime]=useState('09:00'),[endTime,setEndTime]=useState('11:00');
 const [memberSearch,setMemberSearch]=useState('');
 const [thamaratPosts,setThamaratPosts]=useState<ThamaratPost[]>([]);
 const [thamaratLoading,setThamaratLoading]=useState(false);
 const [thamaratSearch,setThamaratSearch]=useState('');
 const [thamaratTitle,setThamaratTitle]=useState('');
 const [thamaratBody,setThamaratBody]=useState('');
 const [thamaratSession,setThamaratSession]=useState('');
 const [thamaratCreditedName,setThamaratCreditedName]=useState('');
 const [thamaratCreditedMemberId,setThamaratCreditedMemberId]=useState<string|null>(null);
 const [thamaratMemberSuggestionsOpen,setThamaratMemberSuggestionsOpen]=useState(false);
 const [editingThamaratId,setEditingThamaratId]=useState<string|null>(null);
 const [publishCompensation,setPublishCompensation]=useState(false);
 const [expandedThamarat,setExpandedThamarat]=useState<string|null>(null);
 const [exportFrom,setExportFrom]=useState(''),[exportTo,setExportTo]=useState(''),[exportingAttendance,setExportingAttendance]=useState(false);
 const [adminGroupFilter,setAdminGroupFilter]=useState<'all'|'nabt1'|'nabt2'|'unassigned'>('all');
 const [auditEvents,setAuditEvents]=useState<{id:number;actor_id:string|null;action:string;target_name:string|null;nabt_group:string|null;details:Record<string,unknown>;created_at:string}[]>([]);
 const [auditLoading,setAuditLoading]=useState(false);
 const [adminMemberQuery,setAdminMemberQuery]=useState(''),[adminSessionQuery,setAdminSessionQuery]=useState(''),[compensationQuery,setCompensationQuery]=useState(''),[expandedCompensation,setExpandedCompensation]=useState<string|null>(null);
 const normSearch=(v:string)=>v.toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[^\p{L}\p{N}]/gu,'');
 const phoneToAscii=(raw:string)=>raw.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x6f0?0x6f0:0x660)));
const validSignupPhone=(raw:string)=>{
 const value=phoneToAscii(raw).trim().replace(/[\u200e\u200f\u061c]/g,'');
 if(!/^\+?[0-9\s().-]+$/.test(value))return false;
 const digits=value.replace(/\D/g,'').replace(/^00/,'');
 return digits.length>=7&&digits.length<=15&&/[1-9]/.test(digits);
};
const readableFunctionError=async(error:unknown,data:unknown,fallback:string)=>{
 if(data&&typeof data==='object'&&'error' in data&&typeof data.error==='string')return data.error;
 if(error&&typeof error==='object'&&'context' in error){
  try{const response=(error as {context?:{json?:()=>Promise<unknown>}}).context;const payload=await response?.json?.();
   if(payload&&typeof payload==='object'&&'error' in payload&&typeof payload.error==='string')return payload.error;
  }catch{}
 }
 return error instanceof Error?error.message:fallback;
};
const matchSearch=(query:string,...fields:(string|null|undefined)[])=>!normSearch(query)||fields.some(v=>normSearch(v||'').includes(normSearch(query)));

 const reloadThamarat=useCallback(async()=>{
  if(!supabase)return;
  setThamaratLoading(true);
  const {data,error}=await supabase.from('thamarat_posts').select('id,author_id,author_name,session_id,source_type,title,body,status,created_at,credited_name,credited_member_id,last_edited_by,updated_at,nabt_groups').order('created_at',{ascending:false}).limit(500);
  if(error)setNotice('تعذر تحميل ثمرات نبت: '+error.message);
  else setThamaratPosts((data||[]) as ThamaratPost[]);
  setThamaratLoading(false);
 },[]);
 useEffect(()=>{if(uid&&profile)void reloadThamarat();},[uid,profile,reloadThamarat]);
 function startEditThamarat(post:ThamaratPost){
  setEditingThamaratId(post.id);
  setThamaratTitle(post.title);
  setThamaratBody(post.body);
  setThamaratSession(post.session_id||'');
  setThamaratCreditedName(post.source_type==='editorial'?(post.credited_name||''):'');
  setThamaratCreditedMemberId(post.source_type==='editorial'?(post.credited_member_id||members.find(m=>m.full_name===post.credited_name)?.id||null):null);
  setThamaratMemberSuggestionsOpen(false);
  setNotice('');
  document.getElementById('thamarat-editor')?.scrollIntoView({behavior:'smooth',block:'center'});
 }
 function cancelEditThamarat(){
  setEditingThamaratId(null);
  setThamaratTitle('');
  setThamaratBody('');
  setThamaratSession('');
  setThamaratCreditedName('');
  setThamaratCreditedMemberId(null);
  setThamaratMemberSuggestionsOpen(false);
 }
 async function saveThamaratPost(e:FormEvent){
  e.preventDefault();if(!supabase||!staff||!uid||saving)return;
  const title=thamaratTitle.trim(),body=thamaratBody.trim(),credit=thamaratCreditedName.trim();
  if(title.length<3||body.length<40){setNotice('العنوان يحتاج 3 أحرف والمحتوى 40 حرفًا على الأقل.');return;}
  if(credit&&!thamaratCreditedMemberId){setNotice('اختاري صاحبة الفائدة من اقتراحات العضوات المسجلات قبل الحفظ.');return;}
  setSaving(true);
  let error:null|{message:string}=null;
  if(editingThamaratId){
   const current=thamaratPosts.find(p=>p.id===editingThamaratId);
   if(!current){setSaving(false);setNotice('المنشور غير موجود.');return;}
   const changes=current.source_type==='editorial'
    ?{title,body,credited_name:credit||null,credited_member_id:thamaratCreditedMemberId}
    :{title,body};
   const result=await supabase.from('thamarat_posts').update(changes).eq('id',editingThamaratId);
   error=result.error;
  }else{
   const result=await supabase.from('thamarat_posts').insert({author_id:uid,session_id:thamaratSession||null,source_type:'editorial',title,body,status:'published',nabt_groups:['nabt1','nabt2'],credited_name:credit||null,credited_member_id:thamaratCreditedMemberId});
   error=result.error;
  }
  setSaving(false);
  if(error){setNotice('تعذر حفظ الثمرة: '+error.message);return;}
  setNotice(editingThamaratId?'تم حفظ تعديلات الثمرة.':'تم نشر الفائدة في ثمرات نبت.');
  cancelEditThamarat();
  await reloadThamarat();
 }
 async function manageThamaratPost(id:string,operation:'published'|'hidden'|'delete'){
  if(!supabase||!staff||saving)return;
  if(operation==='delete'&&!window.confirm('حذف هذه الثمرة نهائيًا؟'))return;
  setSaving(true);
  const {error}=operation==='delete'?await supabase.from('thamarat_posts').delete().eq('id',id):await supabase.from('thamarat_posts').update({status:operation}).eq('id',id);
  setSaving(false);setNotice(error?'تعذر تعديل الثمرة: '+error.message:operation==='delete'?'تم حذف الثمرة.':operation==='hidden'?'تم إخفاء الثمرة.':'تم إعادة نشر الثمرة.');
  if(!error)await reloadThamarat();
 }
 const reloadVideos=useCallback(async()=>{
  if(!supabase)return;
  const {data,error}=await supabase.from('resource_videos').select('*').order('sort_order',{ascending:false}).order('created_at',{ascending:false});
  if(error){setNotice('تعذر تحميل المرئيات: '+error.message);return;}
  setResourceVideos((data||[]) as ResourceVideo[]);
 },[]);
 useEffect(()=>{if(uid&&profile)void reloadVideos();},[uid,profile,reloadVideos]);
 useEffect(()=>{const hash=decodeURIComponent(window.location.hash.slice(1));if(hash.startsWith('series/'))setOpenedSeries(hash.slice(7));if(hash.startsWith('lesson/')){const video=resourceVideos.find(x=>x.id===hash.slice(7));if(video&&video.access_status==='available'&&video.is_published)setWatchVideo(video);else if(video){setWatchVideo(null);setView(video.series_id?'series':'books');if(video.series_id)setOpenedSeries(video.series_id);else setResourceTab('videos');window.location.hash=video.series_id?'series/'+video.series_id:'books';}}},[view,resourceVideos]);
 function resetVideoEditor(){
  setEditingVideoId(null);setVideoUrl('');setVideoTitle('');setVideoDescription('');setVideoCategory('عام');setVideoSort(0);setVideoPublished(true);setVideoAdminOnly(false);setVideoSeriesChoice('');setVideoTargetGroups(profile?.role==='director'?['nabt1']:(profile?.supervisor_groups||['nabt1']));
 }
 function editVideo(video:ResourceVideo){
  setEditingVideoId(video.id);
  setVideoUrl(video.source_url||(video.youtube_id?'https://www.youtube.com/watch?v='+video.youtube_id:''));
  setVideoTitle(video.title);setVideoDescription(video.description||'');setVideoCategory(video.category||'عام');
  setVideoSort(video.sort_order);setVideoPublished(video.is_published);setVideoAdminOnly(Boolean(video.admin_only));setVideoSeriesChoice(video.series_id||'');setVideoTargetGroups(video.nabt_groups||['nabt1']);
  setVideoManageMode('edit-video');
 }
 async function saveVideo(e:FormEvent){
  e.preventDefault();if(!supabase||!staff||saving)return;
  const youtube_id=youtubeVideoId(videoUrl),drive_id=driveVideoId(videoUrl);
  if(!youtube_id&&!drive_id){setNotice('أدخلي رابط YouTube أو Google Drive صالحًا.');return;}
  const title=videoTitle.trim(),category=videoCategory.trim()||'عام';
  if(title.length<3){setNotice('اكتبي عنوانًا للفيديو لا يقل عن ثلاثة أحرف.');return;}
  setSaving(true);
  const permittedGroups=profile?.role==='director'?['nabt1','nabt2']:(profile?.supervisor_groups||['nabt1']);
  if(!videoTargetGroups.every(group=>permittedGroups.includes(group))){setSaving(false);return setNotice('لا يمكنك نشر مرئية لمجموعة خارج صلاحياتك.');}
  const parent=videoSeriesChoice?videoSeries.find(x=>x.id===videoSeriesChoice):null;
  if(parent?.director_only&&!director){setSaving(false);return setNotice('هذه السلسلة خاصة بالسوبر أدمن.');}
  if(parent&&!parent.director_only&&!videoTargetGroups.every(group=>(parent.nabt_groups||['nabt1']).includes(group))){setSaving(false);return setNotice('وسّعي ظهور السلسلة أولًا حتى تشمل مجموعات الفيديو.');}
  const payload={youtube_id:youtube_id||null,source_url:drive_id?'https://drive.google.com/file/d/'+drive_id+'/view':null,title,description:videoDescription.trim(),category,sort_order:videoSort,is_published:videoPublished,access_status:videoPublished?'available':'hidden',series_id:videoSeriesChoice||null,nabt_groups:parent?.director_only?[]:videoTargetGroups,admin_only:parent?Boolean(parent.admin_only):videoAdminOnly};
  const {error}=editingVideoId?await supabase.from('resource_videos').update(payload).eq('id',editingVideoId):await supabase.from('resource_videos').insert(payload);
  setSaving(false);
  if(error){setNotice('تعذر حفظ المرئية: '+error.message);return;}
  setNotice(editingVideoId?'تم تعديل الفيديو بنجاح.':'تمت إضافة الفيديو إلى المصادر: '+scopeLabel(videoTargetGroups));
  resetVideoEditor();setVideoManageMode('browse');await reloadVideos();
 }
 async function manageVideo(video:ResourceVideo,action:'toggle'|'delete'){
  if(!supabase||!staff||saving)return;
  if(action==='delete'&&!window.confirm('هل تريدين حذف هذا الفيديو من المصادر نهائيًا؟'))return;
  setSaving(true);
  const {error}=action==='delete'?await supabase.from('resource_videos').delete().eq('id',video.id):await supabase.from('resource_videos').update({is_published:!video.is_published,access_status:video.is_published?'hidden':'available'}).eq('id',video.id);
  setSaving(false);
  setNotice(error?'تعذر تنفيذ العملية: '+error.message:action==='delete'?'تم حذف الفيديو.':video.is_published?'تم إخفاء الفيديو.':'تم نشر الفيديو.');
  if(!error)await reloadVideos();
 }
 const reloadSeriesAndProgress=useCallback(async()=>{
  if(!supabase||!uid)return;
  const [s,p]=await Promise.all([
   supabase.from('video_series').select('id,title,description,cover_youtube_id,published,sort_order,nabt_groups,director_only,admin_only').order('sort_order',{ascending:false}).order('created_at',{ascending:false}),
   supabase.from('video_watch_progress').select('member_id,video_id,position_seconds,duration_seconds,max_watched_seconds,completed,completion_method,updated_at')
  ]);
  if(s.error||p.error){setNotice('تعذر تحميل تقدم المرئيات: '+(s.error?.message||p.error?.message));return;}
  setVideoSeries((s.data||[]) as VideoSeries[]);
  setVideoProgress((p.data||[]) as VideoProgress[]);
 },[uid]);
 useEffect(()=>{if(uid&&profile)void reloadSeriesAndProgress();},[uid,profile,reloadSeriesAndProgress]);
 const ownVideoProgress=(videoId:string)=>videoProgress.find(p=>p.member_id===uid&&p.video_id===videoId);
 const watchedPercent=(videoId:string)=>{
  const p=ownVideoProgress(videoId);
  return p?.completed?100:p?.duration_seconds?Math.min(99,Math.round(p.max_watched_seconds/p.duration_seconds*100)):0;
 };
 const seriesVideos=(seriesId:string)=>resourceVideos.filter(v=>v.series_id===seriesId&&v.is_published&&v.access_status!=='hidden').sort((a,b)=>a.sort_order-b.sort_order||a.created_at.localeCompare(b.created_at));
 const seriesPercent=(seriesId:string)=>{
  const rows=seriesVideos(seriesId);
  return rows.length?Math.round(rows.filter(v=>ownVideoProgress(v.id)?.completed).length/rows.length*100):0;
 };
 async function setLectureAccess(video:ResourceVideo,status:'available'|'locked'|'hidden'){
 if(!supabase||!director||saving)return;
 setSaving(true);
 const {error}=await supabase.from('resource_videos').update({access_status:status,is_published:status!=='hidden'}).eq('id',video.id);
 setSaving(false);
 setNotice(error?'تعذر تغيير إتاحة المحاضرة: '+error.message:status==='locked'?'تم قفل المحاضرة.':status==='hidden'?'تم إخفاء المحاضرة.':'تم فتح المحاضرة.');
 if(!error)await reloadVideos();
}
async function saveSeries(e:FormEvent){
  e.preventDefault();if(!supabase||!staff||!uid||saving)return;
  const title=seriesTitle.trim();
  if(title.length<3)return setNotice('عنوان السلسلة يجب ألا يقل عن ثلاثة أحرف.');
  setSaving(true);
  const cover=resourceVideos.find(v=>v.series_id===editingSeriesId)?.youtube_id||null;
  const permittedGroups=profile?.role==='director'?['nabt1','nabt2']:(profile?.supervisor_groups||['nabt1']);
  if(!seriesTargetGroups.every(g=>permittedGroups.includes(g))){setSaving(false);return setNotice('لا يمكنك نشر سلسلة خارج مجموعات إشرافك.');}
  const payload={title,description:seriesDescription.trim(),published:seriesPublished,cover_youtube_id:cover,nabt_groups:director&&seriesDirectorOnly?[]:seriesTargetGroups,director_only:director&&seriesDirectorOnly,admin_only:false};
  const {error}=editingSeriesId?await supabase.from('video_series').update(payload).eq('id',editingSeriesId):await supabase.from('video_series').insert({...payload,created_by:uid});
  setSaving(false);
  if(error)return setNotice('تعذر حفظ السلسلة: '+error.message);
  setNotice(editingSeriesId?'تم تحديث السلسلة.':'تمت إضافة السلسلة.');
  setEditingSeriesId(null);setSeriesTitle('');setSeriesDescription('');setSeriesPublished(true);setSeriesDirectorOnly(false);setSeriesTargetGroups(profile?.role==='director'?['nabt1']:staffGroups);setVideoManageMode('browse');
  await reloadSeriesAndProgress();
 }
 function editSeries(series:VideoSeries){setEditingSeriesId(series.id);setSeriesTitle(series.title);setSeriesDescription(series.description);setSeriesPublished(series.published);setSeriesDirectorOnly(Boolean(series.director_only));setSeriesTargetGroups(series.director_only?['nabt1']:series.nabt_groups||['nabt1']);setVideoManageMode('edit-series');}
 async function removeSeries(series:VideoSeries){
  if(!supabase||!staff||!window.confirm('حذف السلسلة؟ ستبقى فيديوهاتها مستقلة ولن تُحذف.'))return;
  setSaving(true);const {error}=await supabase.from('video_series').delete().eq('id',series.id);setSaving(false);
  if(error)return setNotice(error.message);
  setNotice('تم حذف السلسلة دون حذف الفيديوهات.');await reloadVideos();await reloadSeriesAndProgress();
 }
 async function persistProgress(videoId:string,position:number,duration:number,watchedDelta:number,completed=false){
  if(!supabase||!uid)return;
  const previous=videoProgress.find(p=>p.member_id===uid&&p.video_id===videoId);
  const payload={member_id:uid,video_id:videoId,position_seconds:Math.max(0,Math.floor(position)),duration_seconds:Math.max(0,Math.floor(duration)),max_watched_seconds:(previous?.max_watched_seconds||0)+Math.max(0,Math.floor(watchedDelta)),completed:completed||previous?.completed||false,completion_method:completed?'self_report':previous?.completion_method||null};
  const {data,error}=await supabase.from('video_watch_progress').upsert(payload,{onConflict:'member_id,video_id'}).select('member_id,video_id,position_seconds,duration_seconds,max_watched_seconds,completed,completion_method,updated_at').single();
  if(error){setNotice('تعذر حفظ تقدم الفيديو: '+error.message);return;}
  setVideoProgress(current=>[...current.filter(p=>!(p.video_id===videoId&&p.member_id===uid)),data as VideoProgress]);
 }
 async function flushVideoCheckpoint(){
  if(savingCheckpoint.current||!checkpointLatest.current)return;
  const data=checkpointLatest.current;checkpointLatest.current=null;savingCheckpoint.current=true;
  await persistProgress(data.videoId,data.position,data.duration,data.watched);
  savingCheckpoint.current=false;
  if(checkpointLatest.current)void flushVideoCheckpoint();
 }
 function checkpointVideo(videoId:string,position:number,duration:number,watched:number){
  const existing=checkpointLatest.current;
  checkpointLatest.current={videoId,position,duration,watched:watched+(existing?.videoId===videoId?existing.watched:0)};
  void flushVideoCheckpoint();
 }
 async function toggleVideoCompleted(video:ResourceVideo){
  if(!supabase||!uid||saving)return;
  const p=ownVideoProgress(video.id),nextCompleted=!p?.completed;
  setSaving(true);
  const {data,error}=await supabase.from('video_watch_progress').upsert({member_id:uid,video_id:video.id,position_seconds:p?.position_seconds||0,duration_seconds:p?.duration_seconds||0,max_watched_seconds:p?.max_watched_seconds||0,completed:nextCompleted,completion_method:nextCompleted?'self_report':null},{onConflict:'member_id,video_id'}).select('member_id,video_id,position_seconds,duration_seconds,max_watched_seconds,completed,completion_method,updated_at').single();
  setSaving(false);
  if(error){setNotice('تعذر تحديث حالة المشاهدة: '+error.message);return;}
  setVideoProgress(current=>[...current.filter(x=>!(x.member_id===uid&&x.video_id===video.id)),data as VideoProgress]);
  setNotice(nextCompleted?'تم تأكيد إكمال الفيديو 🌱':'أُلغيت علامة الإكمال، واحتفظنا بتقدم المشاهدة.');
 }
 async function exportAttendanceCsv(){if(!supabase||!staff)return;if(exportFrom&&exportTo&&exportFrom>exportTo){setNotice('تاريخ البداية يجب أن يكون قبل تاريخ النهاية.');return;}setExportingAttendance(true);setNotice('جارٍ تجهيز ملف الحضور...');try{
 const fetchAll=async(table:'sessions'|'session_responses'|'profiles'|'books')=>{const all:Record<string,unknown>[]=[];for(let from=0;from<1000000;from+=1000){const {data,error}=await supabase!.from(table).select('*').range(from,from+999);if(error)throw error;const batch=(data||[]) as Record<string,unknown>[];all.push(...batch);if(batch.length<1000)break;}return all;};
 const [allSessions,allResponses,allMembers,allBooks]=await Promise.all([fetchAll('sessions'),fetchAll('session_responses'),fetchAll('profiles'),fetchAll('books')]);
 const findMember=new Map(allMembers.map(x=>[String(x.id),x]));const findBook=new Map(allBooks.map(x=>[String(x.id),x]));
 const rows=allSessions.filter(x=>{const d=String(x.session_date||'');return (!exportFrom||d>=exportFrom)&&(!exportTo||d<=exportTo);}).sort((a,b)=>String(a.session_date||'').localeCompare(String(b.session_date||''))).map(x=>{
  const attended=allResponses.filter(r=>String(r.session_id)===String(x.id)&&r.response==='attended');
  const uniqueNames=[...new Set(attended.map(r=>String(findMember.get(String(r.member_id))?.full_name||'عضوة غير متاحة')))];
  const compensated=allResponses.filter(r=>String(r.session_id)===String(x.id)&&r.response==='compensated').length;
  const book=x.book_id?findBook.get(String(x.book_id)):null;
  return [String(x.session_date||''),String(x.start_time||'').slice(0,5),String(x.end_time||'').slice(0,5),String(x.study_type||''),String(book?.title||''),String(x.description||''),uniqueNames.join('، '),String(attended.length),String(compensated)];
 });
 const headers=['تاريخ الجلسة','وقت البداية (السودان)','وقت النهاية (السودان)','نوع الدراسة','الكتاب','وصف الجلسة','أسماء الحاضرات','عدد الحاضرات','عدد التعويضات'];
 const csvCell=(value:string)=>{const safe=/^[\s]*[=+@-]/.test(value)?"'"+value:value;return '"'+safe.replace(/"/g,'""')+'"';};
 const csv='\uFEFF'+[headers,...rows].map(x=>x.map(csvCell).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='nabt-attendance-'+(exportFrom||'all')+'-'+(exportTo||today())+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice('تم تجهيز التقرير الملخص: '+rows.length+' جلسة.');
 }catch(error){setNotice('تعذر تصدير الحضور: '+(error instanceof Error?error.message:'تحققي من الاتصال والصلاحيات'));}finally{setExportingAttendance(false);}}
 const getEngagement=(memberId:string,forGroup?:string)=>{
  // Only sessions assigned to the member's group count toward attendance.
  const member=members.find(m=>m.id===memberId)||(profile?.id===memberId?profile:null);
  const entitled=forGroup?[forGroup]:member?.role==='director'?['nabt1','nabt2']:member?.role==='admin'?(member.supervisor_groups||['nabt1']):[member?.nabt_group||'nabt1'];
  const endedIds=new Set(sessions.filter(x=>sessionEnded(x)&&x.nabt_groups.some(g=>entitled.includes(g))).map(x=>String(x.id)));
  const attendedIds=new Set<string>(),compensatedIds=new Set<string>();
  for(const response of responses){
   if(String(response.member_id)!==String(memberId)||!endedIds.has(String(response.session_id)))continue;
   if(response.response==='attended')attendedIds.add(String(response.session_id));
   else if(response.response==='compensated')compensatedIds.add(String(response.session_id));
  }
  const done=attendedIds.size,compensated=[...compensatedIds].filter(id=>!attendedIds.has(id)).length;
  const total=endedIds.size;
  const rate=total?Math.round(Math.min((done+compensated)/total,1)*100):null;
  return {done,compensated,total,rate,color:rate===null?'neutral':rate>=90?'green':rate>=50?'orange':'red'};
 };
 async function exportSystemBackup(){if(!supabase||!director)return;setSaving(true);setNotice('جارٍ تجهيز نسخة البيانات...');try{const fetchAll=async(table:string,fields:string)=>{const data:unknown[]=[];for(let from=0;from<100000;from+=1000){const response=await supabase!.from(table).select(fields).range(from,from+999);if(response.error)throw response.error;const batch=response.data||[];data.push(...batch);if(batch.length<1000)break;}return data;};const [profilesData,booksData,sessionsData,responsesData,attendanceData]=await Promise.all([fetchAll('profiles','id,full_name,role,active'),fetchAll('books','*'),fetchAll('sessions','*'),fetchAll('session_responses','*'),fetchAll('attendance','*')]);const payload={format:'nabt-admin-export-v1',generated_at:new Date().toISOString(),profiles:profilesData,books:booksData,sessions:sessionsData,session_responses:responsesData,legacy_attendance:attendanceData};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download='nabt-backup-'+today()+'.json';document.body.append(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);setNotice('تم تجهيز ملف تصدير البيانات. احفظيه في مكان آمن.');}catch(error){setNotice('تعذر تجهيز النسخة: '+(error instanceof Error?error.message:'تحققي من صلاحيات البيانات والاتصال'));}finally{setSaving(false);}}
 const [responses,setResponses]=useState<SessionResponse[]>([]),[compensating,setCompensating]=useState<string|null>(null),[compText,setCompText]=useState('');
 const [selected,setSelected]=useState<Record<string,'present'|'absent'>>({});
 const [bookTitle,setBookTitle]=useState(''),[bookAuthor,setBookAuthor]=useState(''),[saving,setSaving]=useState(false);
 useEffect(()=>{if(!uid||!supabase)return;supabase.auth.getUser().then(({data})=>{const m=data.user?.user_metadata||{};setAbout(m.bio||'');setContact(m.phone||'');setUniversity(m.university||'');setBirthDate(m.birth_date||'');setProfileCountry(m.country||'');setProfileCity(m.city||'');setAvatar(m.avatar_url||'');setDisplayName(m.full_name||'');});},[uid]);
 const refreshNotifications=useCallback(async()=>{
 if(!supabase||!uid)return;
 const [n,r]=await Promise.all([supabase.from('announcements').select('id,title,body,created_at').order('created_at',{ascending:false}).limit(40),supabase.from('announcement_reads').select('announcement_id').eq('user_id',uid)]);
 if(!n.error){const list=(n.data||[]) as {id:string;title:string;body:string;created_at:string}[];if(notificationInitialized.current&&typeof Notification!=='undefined'&&Notification.permission==='granted'){for(const item of list){if(!notificationSeen.current.has(item.id)){try{if('serviceWorker' in navigator){void navigator.serviceWorker.ready.then(reg=>reg.showNotification(item.title,{body:item.body,icon:'/NABT/nabt-logo.svg',tag:'nabt-'+item.id})).catch(()=>{});}else{new Notification(item.title,{body:item.body,icon:'/NABT/nabt-logo.svg',tag:'nabt-'+item.id});}}catch{}}}}notificationSeen.current=new Set(list.map(x=>x.id));notificationInitialized.current=true;setNotifications(list);}
 if(!r.error)setReadNotificationIds((r.data||[]).map(x=>x.announcement_id));
 },[uid]);
 useEffect(()=>{if(!uid)return;void refreshNotifications();const interval=window.setInterval(()=>void refreshNotifications(),30000);return()=>clearInterval(interval);},[uid,refreshNotifications]);
 async function markNotificationRead(id:string){if(!supabase||!uid)return;setReadNotificationIds(v=>v.includes(id)?v:[...v,id]);await supabase.from('announcement_reads').upsert({announcement_id:id,user_id:uid},{onConflict:'announcement_id,user_id'});}
 async function sendAnnouncement(e:FormEvent){e.preventDefault();if(!supabase||!director)return;const title=notifyTitle.trim(),body=notifyBody.trim();if(title.length<3||body.length<3){setNotice('يرجى كتابة عنوان ونص للإشعار');return;}setSendingNotification(true);const {error}=await supabase.from('announcements').insert({title,body,created_by:uid});setSendingNotification(false);if(error){setNotice('تعذّر إرسال الإشعار: '+error.message);return;}setNotifyTitle('');setNotifyBody('');setNotice('تم إرسال الإشعار لجميع الحسابات داخل نبت.');void refreshNotifications();}
 async function enableDeviceNotifications(){if(typeof Notification==='undefined'){setNotice('متصفحك لا يدعم إشعارات الجهاز.');return;}if(Notification.permission==='denied'){setNotice('الإشعارات محظورة. افتحي إعدادات الموقع في المتصفح واسمحي بالإشعارات. على آيفون ثبّتي نبت على الشاشة الرئيسية أولًا.');return;}try{const permission=await Notification.requestPermission();setDeviceNotifications(permission);if(permission==='granted')setNotice('تم السماح بإشعارات الجهاز أثناء تشغيل نبت.');else setNotice('يمكنك السماح بالإشعارات من إعدادات المتصفح.');}catch{setNotice('تعذر طلب إذن الإشعارات في هذا الجهاز.');}}
 const staff=profile?.role==='admin'||profile?.role==='director',director=profile?.role==='director';
 useEffect(()=>{if(!director&&(adminTab==='system'||adminTab==='audit'))setAdminTab('sessions');},[director,adminTab]);
  const staffGroups=director?['nabt1','nabt2']:(profile?.supervisor_groups?.length?profile.supervisor_groups:[profile?.nabt_group||'nabt1']);
 const allowScopeChange=director||staffGroups.length>1;
 const scopeLabel=(groups:string[])=>groups.length===0?'مخفية عن المجموعتين':groups.length===2?'نبت 1 ونبت 2':groups[0]==='nabt2'?'نبت 2':'نبت 1';
 useEffect(()=>{if(view==='about-us'&&!staff){setView('home');window.location.hash='home';}},[view,director]);
 useEffect(()=>{if(view!=='statistics'||!director||!supabase)return;let cancelled=false;setStatsLoading(true);setStatsError('');void Promise.all([supabase.rpc('get_site_statistics'),supabase.rpc('get_attendance_statistics')]).then(([visits,att])=>{if(cancelled)return;if(visits.error||att.error)setStatsError('تعذر تحميل بعض بيانات الإحصائيات');if(!visits.error)setSiteStats(visits.data as typeof siteStats);if(!att.error)setAttendanceStats(att.data as typeof attendanceStats);setStatsLoading(false);});return()=>{cancelled=true};},[view,director]);
 const reload=useCallback(async()=>{
  if(!supabase)return;
  // Supabase has a per-request row cap. Paginate all sessions and responses:
  // presentation's .slice(0,12) must never limit statistics.
  const fetchPages=async(table:'sessions'|'attendance'|'session_responses',fields:string)=>{
   const all:Record<string,unknown>[]=[];
   const pageSize=500;
   for(let start=0;start<100000;start+=pageSize){
    // Keep each Supabase builder within its own table branch. A union
    // builder can produce incompatible inferred TypeScript result types.
    const result=table==='sessions'
     ?await supabase!.from('sessions').select(fields).order('session_date',{ascending:false}).order('id',{ascending:false}).range(start,start+pageSize-1)
     :table==='attendance'
      ?await supabase!.from('attendance').select(fields).order('session_id',{ascending:true}).order('member_id',{ascending:true}).range(start,start+pageSize-1)
      :await supabase!.from('session_responses').select(fields).order('session_id',{ascending:true}).order('member_id',{ascending:true}).range(start,start+pageSize-1);
    if(result.error)throw result.error;
    const rows=(result.data||[]) as unknown as Record<string,unknown>[];
    all.push(...rows);
    if(rows.length<pageSize)return all;
   }
   throw new Error('تجاوز عدد السجلات الحد المتوقع. يلزم مراجعة جلب البيانات.');
  };
  try{
   const [m,b,s,a,r]=await Promise.all([
    supabase.from('profiles').select('id,full_name,role,active,approval_status,nabt_group,supervisor_groups,password_setup_required').order('full_name'),
    supabase.from('books').select('id,title,author,status,source_url,description,cover_url,nabt_groups').order('created_at',{ascending:false}),
    fetchPages('sessions','id,session_date,study_type,book_id,description,start_time,end_time,nabt_groups'),
    fetchPages('attendance','session_id,member_id,status'),
    fetchPages('session_responses','session_id,member_id,response,compensation_text')]);
   if(m.error||b.error)throw m.error||b.error;
   const allProfiles=(m.data||[]) as Profile[];
   // New applications live outside auth.users and profiles, until director approval.
   setMembers(allProfiles.filter(member=>member.approval_status==='approved'));

   setBooks((b.data||[]) as Book[]);
   setSessions(s as unknown as Session[]);
   setAttendance(a as unknown as Attendance[]);
   setResponses(r as unknown as SessionResponse[]);
  }catch(error){
   setNotice('تعذر تحميل جميع الجلسات وسجلات الحضور، لذلك قد تكون الإحصائيات غير مكتملة. '+(error instanceof Error?error.message:'تحققي من الاتصال والصلاحيات.'));
  }
 },[]);
 useEffect(()=>{if(!supabase)return;supabase.auth.getUser().then(({data})=>setUid(data.user?.id??null));
 const {data}=supabase.auth.onAuthStateChange((event,session)=>{setUid(session?.user.id??null);if(event==='PASSWORD_RECOVERY')setPasswordRecovery(true);if(event==='SIGNED_OUT')setPasswordRecovery(false);});
 return()=>data.subscription.unsubscribe();},[]);
 useEffect(()=>{if(!uid||!supabase){setProfile(null);setProfileLoading(false);setProfileError(false);return;}let active=true;setProfileLoading(true);setProfileError(false);supabase.from('profiles').select('id,full_name,role,active,approval_status,nabt_group,supervisor_groups,password_setup_required').eq('id',uid).single().then(({data,error})=>{if(!active)return;setProfile(data as Profile|null);setProfileError(Boolean(error||!data));setProfileLoading(false);},()=>{if(!active)return;setProfileError(true);setProfileLoading(false);});return()=>{active=false;};},[uid,profileRetry]);
 useEffect(()=>{if(profile)void reload();},[profile,reload]);
 useEffect(()=>{if(!profile||!['director','admin'].includes(profile.role)||!supabase)return;supabase.rpc('nabt_member_avatars').then(({data})=>{const imgs:Record<string,string>={};for(const item of data||[]){if(item.avatar_url)imgs[item.member_id]=item.avatar_url;}setMemberAvatars(imgs);});},[profile]);
 async function login(e:FormEvent){
  e.preventDefault();
  if(!supabase)return setNotice('لم يكتمل إعداد الاتصال');
  const normalizedEmail=email.trim();
  if(!normalizedEmail||!password)return setNotice('أدخلي البريد الإلكتروني وكلمة المرور أولاً.');
  setSaving(true);setNotice('');
  const {data,error}=await supabase.auth.signInWithPassword({email:normalizedEmail,password});
  if(error){
   const code=String(error.code||'').toLowerCase();
   const message=String(error.message||'');
   let explanation='تعذّر تسجيل الدخول. جربي مرة أخرى، وإذا استمرت المشكلة استخدمي رابط إعادة تعيين كلمة المرور.';
   if(code==='invalid_credentials'||/invalid login credentials|invalid credentials/i.test(message))
    explanation='لم تقبل خدمة الدخول البريد الإلكتروني أو كلمة المرور. تأكدي من البريد المسجل، أو استخدمي «نسيت كلمة المرور؟» لتعيين كلمة جديدة.';
   else if(code==='email_not_confirmed'||/email not confirmed/i.test(message))
    explanation='البريد لم يتم تأكيده لدى خدمة الحسابات. استخدمي «إعادة إرسال رابط التفعيل» أو تواصلي مع الإدارة.';
   else if(error.status===429||/rate limit|too many requests/i.test(message))
    explanation='توجد محاولات تسجيل دخول كثيرة. انتظري قليلاً قبل المحاولة مجدداً.';
   else if(/failed to fetch|networkerror|network request failed|fetch failed|load failed/i.test(message))
    explanation='تعذر الاتصال بخدمة تسجيل الدخول. تحققي من الإنترنت وجربي تحديث الصفحة.';
   setNotice(explanation);
   setSaving(false);return;
  }if(data.user){const result=await supabase.from('profiles').select('approval_status,active').eq('id',data.user.id).single();if(!result.error&&result.data&&(result.data.approval_status!=='approved'||result.data.active===false)){await supabase.auth.signOut();setNotice(result.data.approval_status==='rejected'?'تم رفض طلب الانضمام. تواصلي مع المديرة.':result.data.approval_status==='pending'?'طلبك بانتظار موافقة المديرة. لا يمكن الدخول حاليًا.':'حسابك غير نشط. تواصلي مع المديرة.');setSaving(false);return;}}setNotice('');setSaving(false);}
 async function resendConfirmation(){if(!supabase)return;if(!email.trim())return setNotice('اكتبي البريد الإلكتروني أولًا ثم اضغطي إعادة إرسال رابط التفعيل.');setSaving(true);setNotice('');const {error}=await supabase.auth.resend({type:'signup',email:email.trim(),options:{emailRedirectTo:window.location.origin+import.meta.env.BASE_URL}});setNotice(error?'تعذر إرسال الرابط: '+authConnectionError(emailError(error.message)):'إذا كان البريد مسجّلًا وينتظر التأكيد، ستصلك رسالة جديدة. تحققي من البريد والرسائل غير المرغوبة.');setSaving(false);}

 async function requestPasswordReset(){
  if(!supabase)return;
  if(!email.trim())return setNotice('اكتبي البريد الإلكتروني أولاً لإرسال رابط تعيين كلمة المرور.');
  setSaving(true);setNotice('');
  try{
   const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:new URL(import.meta.env.BASE_URL,window.location.origin).href});
   setNotice(error?'تعذر إرسال رابط تغيير كلمة المرور: '+authConnectionError(emailError(error.message)):'إذا كان البريد مسجلاً، ستصلك رسالة فيها رابط آمن لتعيين كلمة مرور جديدة. افتحي الرابط على نفس المتصفح.');
  }catch{setNotice('تعذر الاتصال بخدمة استعادة كلمة المرور. تأكدي من اتصال الإنترنت.');}
  finally{setSaving(false);}
 }
 async function requestEmailLogin(){
  if(!supabase)return;
  const address=email.trim();
  if(!address)return setNotice('اكتبي بريد حساب نَبْت أولاً.');
  setSaving(true);setNotice('');
  try{
   // An email-only proof of ownership; never create accounts through this path.
   const {error}=await supabase.auth.signInWithOtp({email:address,options:{
    shouldCreateUser:false,
    emailRedirectTo:new URL(import.meta.env.BASE_URL,window.location.origin).href
   }});
   if(error)throw error;
   setEmailLoginSent(true);
   setNotice('طلبنا إرسال رابط دخول آمن إلى بريدك. افتحي الرابط من نفس المتصفح، أو أدخلي رمز التحقق إذا وصلك رمز بدلاً من الرابط. تحققي من البريد غير المرغوب فيه أيضاً.');
  }catch(err){
   const message=err instanceof Error?err.message:'تعذر إرسال رابط الدخول.';
   setNotice('تعذر إرسال رابط الدخول: '+authConnectionError(emailError(message)));
  }finally{setSaving(false);}
 }
 async function verifyEmailLoginCode(e:FormEvent){
  e.preventDefault();if(!supabase||saving)return;
  const token=emailLoginCode.trim();
  if(!/^\\d{6,8}$/.test(token))return setNotice('أدخلي رمز التحقق المرسل إلى بريدك (6 إلى 8 أرقام).');
  setSaving(true);setNotice('');
  try{
   const {error}=await supabase.auth.verifyOtp({email:email.trim(),token,type:'email'});
   if(error)throw error;
   setEmailLoginSent(false);setEmailLoginCode('');
   setNotice('');
  }catch(error){
   setNotice('الرمز غير صالح أو انتهت صلاحيته. اطلبي رمزاً جديداً أو افتحي رابط الدخول في بريدك.');
  }finally{setSaving(false);}
 }
 async function changeProfilePassword(e:FormEvent){
  e.preventDefault();
  if(!supabase||!uid||profilePasswordSaving)return;
  setProfilePasswordMessage('');
  if(!currentProfilePassword)return setProfilePasswordMessage('أدخلي كلمة المرور الحالية.');
  if(nextProfilePassword.length<8)return setProfilePasswordMessage('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
  if(nextProfilePassword!==confirmProfilePassword)return setProfilePasswordMessage('كلمة المرور الجديدة وتأكيدها غير متطابقين.');
  if(nextProfilePassword===currentProfilePassword)return setProfilePasswordMessage('اختاري كلمة مرور جديدة مختلفة عن الحالية.');
  setProfilePasswordSaving(true);
  try{
   const {data:userData,error:userError}=await supabase.auth.getUser();
   if(userError||!userData.user?.email||userData.user.id!==uid)throw new Error('تعذر التحقق من جلسة الحساب. سجّلي الدخول مرة أخرى.');
   const {error:verifyError}=await supabase.auth.signInWithPassword({email:userData.user.email,password:currentProfilePassword});
   if(verifyError){setProfilePasswordMessage('كلمة المرور الحالية غير صحيحة.');return;}
   const {error:updateError}=await supabase.auth.updateUser({password:nextProfilePassword});
   if(updateError)throw updateError;
   setCurrentProfilePassword('');setNextProfilePassword('');setConfirmProfilePassword('');
   setChangePasswordOpen(false);
   setProfilePasswordMessage('تم تغيير كلمة مرور حساب نبت بنجاح.');
  }catch(error){setProfilePasswordMessage('تعذر تغيير كلمة المرور: '+(error instanceof Error?error.message:'خطأ غير معروف'));}
  finally{setProfilePasswordSaving(false);}
 }
 async function saveNewPassword(e:FormEvent){
  e.preventDefault();if(!supabase||!uid)return;
  if(newPassword.length<8)return setNotice('كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف على الأقل.');
  if(newPassword!==repeatNewPassword)return setNotice('تأكيد كلمة المرور غير مطابق.');
  setSaving(true);setNotice('');
  try{
   const {error}=await supabase.auth.updateUser({password:newPassword});if(error)throw error;
   if(profile?.password_setup_required){
    const {error:flagError}=await supabase.from('profiles').update({password_setup_required:false}).eq('id',uid);
    if(flagError)throw flagError;
   }
   setProfile(current=>current?{...current,password_setup_required:false}:current);
   setNewPassword('');setRepeatNewPassword('');setPasswordRecovery(false);
   setNotice('تم تعيين كلمة المرور بنجاح. يمكنك الدخول بها لاحقًا.');
  }catch(error){setNotice('تعذر إكمال تعيين كلمة المرور: '+(error instanceof Error?error.message:'خطأ غير معروف'));}
  finally{setSaving(false);}
 }
 async function signUp(e:FormEvent){
  e.preventDefault();if(!supabase)return;setNotice('');
  if(fullName.trim().length<3)return setNotice('يرجى كتابة الاسم الكامل');
  if(!validSignupPhone(signupPhone))return setNotice('رقم الهاتف يجب أن يحتوي على 7 إلى 15 رقمًا. يمكن إدخاله محليًا أو مع مفتاح الدولة (+ أو 00).');
  if(!signupBirthDate||signupBirthDate>today())return setNotice('تاريخ الميلاد إلزامي.');
  if(!signupCountry.trim()||!signupCity.trim())return setNotice('الدولة والمدينة مطلوبتان.');
  if(signupGroup!=='nabt1'&&signupGroup!=='nabt2')return setNotice('يجب اختيار نبت 1 أو نبت 2.');
  setSaving(true);
  try{
   const {data,error}=await supabase.functions.invoke('submit-nabt-application',{body:{
    full_name:fullName.trim(),email:email.trim(),phone:phoneToAscii(signupPhone).trim(),
    birth_date:signupBirthDate,country:signupCountry.trim(),city:signupCity.trim(),nabt_group:signupGroup
   }});
   if(error||!data?.success)throw new Error(await readableFunctionError(error,data,'تعذر إرسال الطلب.'));
   setNotice('تم إرسال طلب الانضمام للمديرة. لا يُنشأ حساب دخول إلا عند الموافقة؛ عند القبول تصلك دعوة بالبريد لإعداد الدخول.');
   setRegister(false);setPassword('');setConfirmPassword('');setSignupPhone('');setSignupBirthDate('');
   setSignupCountry('');setSignupCity('');setSignupGroup('');
  }catch(error){setNotice('تعذر إرسال طلب الانضمام: '+(error instanceof Error?error.message:'خطأ غير معروف'));}
  finally{setSaving(false);}
 }
 async function saveAttendance(e:FormEvent){e.preventDefault();if(!supabase||!staff)return;
 const targetGroups=allowScopeChange?sessionTargetGroups:staffGroups;
 if(!targetGroups.length)return setNotice('يجب تحديد مجموعة للجلسة.');
 if(!targetGroups.every(g=>staffGroups.includes(g)))return setNotice('لا يمكنك إضافة جلسة خارج المجموعات المصرّح لك بها.');
 if(editingSessionId){const source=sessions.find(x=>x.id===editingSessionId);if(!source||!source.nabt_groups.every(g=>staffGroups.includes(g)))return setNotice('ليس لديك صلاحية تعديل هذه الجلسة.');}

 if(endTime<=startTime){setNotice('وقت النهاية يجب أن يكون بعد وقت البداية');return;}
 setSaving(true);setNotice('');
 const existing=sessions.find(s=>s.session_date===date&&s.study_type===studyType&&s.book_id===(bookId||null)&&JSON.stringify([...s.nabt_groups].sort())===JSON.stringify([...targetGroups].sort()));
 if(existing&&!editingSessionId){setNotice('الجلسة موجودة مسبقًا. افتحيها من السجلات لتعديلها.');setSaving(false);return;}
 if(editingSessionId){const {error}=await supabase.from('sessions').update({session_date:date,study_type:studyType,book_id:bookId||null,description:sessionDescription.trim()||null,start_time:startTime,end_time:endTime,nabt_groups:targetGroups}).eq('id',editingSessionId);setNotice(error?'تعذر تعديل الجلسة: '+error.message:'تم حفظ تعديلات الجلسة');if(!error){setEditingSessionId(null);setSessionDescription('');await reload();}setSaving(false);return;}
 const {data:session,error}=await supabase.from('sessions').insert({session_date:date,study_type:studyType,book_id:bookId||null,description:sessionDescription.trim()||null,start_time:startTime,end_time:endTime,nabt_groups:targetGroups,created_by:uid}).select('id').single();
 if(error||!session){setNotice('تعذر إنشاء الجلسة: '+(error?.message||''));setSaving(false);return;}
 const newSessionNotice=await supabase.from('announcements').insert({
  title:'جلسة جديدة في '+scopeLabel(targetGroups),body:'تمت إضافة جلسة '+studyType+' بتاريخ '+date+' من '+startTime+' إلى '+endTime+'.',nabt_groups:targetGroups,created_by:uid
 });
 setNotice(newSessionNotice.error?'تمت إضافة الجلسة، لكن تعذّر إرسال إشعارها: '+newSessionNotice.error.message:'تمت إضافة الجلسة وإشعار العضوات داخل نبت.');
 setSessionDescription('');void refreshNotifications();
 await reload();setSaving(false);
 }
 async function saveProfile(e:FormEvent){e.preventDefault();if(!supabase||!uid)return;const cleanName=displayName.trim();if(cleanName.length<3){setNotice('الاسم الكامل إلزامي ويجب ألا يقل عن 3 أحرف');return;}if(!profileCountry.trim()||!profileCity.trim()){setNotice('يرجى إدخال الدولة والمدينة');return;}if(!birthDate||birthDate>today()){setNotice('يرجى إدخال تاريخ ميلاد صحيح');return;}if(contact.replace(/\D/g,'').length<7){setNotice('يرجى إدخال رقم هاتف صحيح');return;}setSaving(true);const {error:profileError}=await supabase.from('profiles').update({full_name:cleanName,phone:contact.trim(),birth_date:birthDate,country:profileCountry.trim(),city:profileCity.trim()}).eq('id',uid);if(profileError){setNotice('تعذر تغيير الاسم: '+profileError.message);setSaving(false);return;}const {error}=await supabase.auth.updateUser({data:{full_name:cleanName,bio:about.trim(),phone:contact.trim(),university:university.trim(),birth_date:birthDate||null,country:profileCountry.trim(),city:profileCity.trim(),avatar_url:avatar}});setProfile(p=>p?{...p,full_name:cleanName}:p);setMembers(v=>v.map(m=>m.id===uid?{...m,full_name:cleanName}:m));setNotice(error?'تم تحديث الاسم، لكن تعذر حفظ بقية البيانات: '+error.message:'تم تحديث اسمك وبيانات ملفك الشخصي');setSaving(false);}
 async function uploadAvatar(file:File){if(!supabase||!uid)return;if(!file.type.startsWith('image/')){setNotice('اختاري صورة فقط');return;}setUploading(true);try{const img=await createImageBitmap(file);const canvas=document.createElement('canvas');const scale=Math.min(1,480/Math.max(img.width,img.height));canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error('تعذر معالجة الصورة');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);let blob:Blob|null=null;for(const q of [0.75,0.6,0.45,0.3,0.2]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));if(blob&&blob.size<=50*1024)break;}if(!blob||blob.size>50*1024)throw Error('لم نتمكن من ضغط الصورة إلى 50 كيلوبايت');const path=uid+'/avatar.jpg';const {error}=await supabase.storage.from('nabt-avatars').upload(path,blob,{contentType:'image/jpeg',upsert:true});if(error)throw Error('تخزين الصور غير مهيأ بعد: '+error.message);const {data}=supabase.storage.from('nabt-avatars').getPublicUrl(path);const newUrl=data.publicUrl+'?v='+Date.now();const saved=await supabase.auth.updateUser({data:{avatar_url:newUrl}});if(saved.error)throw saved.error;setAvatar(newUrl);setNotice('تم ضغط الصورة ورفعها بنجاح ('+Math.ceil(blob.size/1024)+' كيلوبايت)');}catch(err){setNotice(err instanceof Error?err.message:'تعذر رفع الصورة');}finally{setUploading(false);}}
 function openSessionEdit(session:Session){setEditingSessionId(session.id);setDate(session.session_date);setStudyType(session.study_type);setBookId(session.book_id||'');setSessionDescription(session.description||'');setStartTime(session.start_time?.slice(0,5)||'09:00');setEndTime(session.end_time?.slice(0,5)||'11:00');setSessionTargetGroups(session.nabt_groups||['nabt1']);const saved:Record<string,'present'|'absent'>={};for(const row of attendance.filter(a=>a.session_id===session.id))saved[row.member_id]=row.status;setSelected(saved);setView('admin');setAdminTab('sessions');setSessionManageMode('edit');window.location.hash='admin';setNotice('عدّلي بيانات الجلسة ثم احفظي التغييرات.');}
 function openBookEdit(book:Book){setEditingBookId(book.id);setBookTitle(book.title);setBookAuthor(book.author||'');setBookDescription(book.description||'');setBookLink(book.source_url||'');setBookStatus(book.status);setBookCover(null);setView('admin');setAdminTab('books');window.location.hash='admin';setNotice('يمكنك تعديل بيانات الكتاب وغلافه.');}
 function cancelBookEdit(){setEditingBookId(null);setBookTitle('');setBookAuthor('');setBookDescription('');setBookLink('');setBookCover(null);setBookStatus('planned');}
 async function confirmAction(){if(!confirmation||!supabase||saving)return;setSaving(true);const target=confirmation;try{if(target.kind==='logout'){const {error}=await supabase.auth.signOut();if(error)throw error;}else if(target.kind==='book'){const {error}=await supabase.from('books').delete().eq('id',target.id!);if(error)throw error;cancelBookEdit();await reload();setNotice('تم حذف الكتاب.');}else{const {error}=await supabase.from('sessions').delete().eq('id',target.id!);if(error)throw error;setEditingSessionId(null);await reload();setNotice('تم حذف الجلسة وسجلات حضورها.');}}catch(err){setNotice('تعذر تنفيذ العملية: '+(err instanceof Error?err.message:String(err)));}finally{setSaving(false);setConfirmation(null);}}
 async function addBook(e:FormEvent){e.preventDefault();if(!supabase||!staff)return;
 if(!/^https:\/\/(drive\.google\.com|docs\.google\.com)\//i.test(bookLink.trim())){setNotice('أدخلي رابط ملف الكتاب من Google Drive');return;}
 setSaving(true);setNotice('');
 let coverUrl:string|null=editingBookId?(books.find(b=>b.id===editingBookId)?.cover_url||null):null;
 try{
 if(bookCover){
  if(!bookCover.type.startsWith('image/'))throw new Error('يجب اختيار صورة غلاف');
  const img=await createImageBitmap(bookCover);const canvas=document.createElement('canvas');
  const scale=Math.min(1,900/Math.max(img.width,img.height));canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('تعذر معالجة الغلاف');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close();
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.8));
  if(!blob||blob.size>1048576)throw new Error('حجم الغلاف بعد المعالجة أكبر من 1 ميجابايت');
  const path=crypto.randomUUID()+'.jpg';
  const upload=await supabase.storage.from('nabt-book-covers').upload(path,blob,{contentType:'image/jpeg',upsert:false});
  if(upload.error)throw upload.error;
  coverUrl=supabase.storage.from('nabt-book-covers').getPublicUrl(path).data.publicUrl;
 }
 const payload={title:bookTitle.trim(),author:bookAuthor.trim()||null,description:bookDescription.trim()||null,cover_url:coverUrl,status:bookStatus,source_url:bookLink.trim()};
 const {error}=editingBookId?await supabase.from('books').update(payload).eq('id',editingBookId):await supabase.from('books').insert(payload);
 if(error)throw error;
 setNotice(editingBookId?'تم حفظ تعديلات الكتاب':'تمت إضافة الكتاب إلى المكتبة والرئيسية');cancelBookEdit();await reload();
 }catch(error){setNotice('تعذرت إضافة الكتاب: '+(error instanceof Error?error.message:String(error)));}
 finally{setSaving(false);}
 }
 async function openMemberDetails(member:Profile){
  if(!supabase||!staff)return;
  setMemberDetails(member);
  setMemberPrivateDetails(null);
  setMemberDetailsError('');
  setMemberDetailsLoading(true);
  try{
   const {data,error}=await supabase.rpc('nabt_director_member_details',{p_member_id:member.id});
   if(error)throw error;
   if(!data)throw new Error('لم يتم العثور على حساب العضوة.');
   setMemberPrivateDetails(data as PrivateMemberDetails);
  }catch(error){
   setMemberDetailsError(error instanceof Error?error.message:'تعذر تحميل المعلومات الخاصة.');
  }finally{setMemberDetailsLoading(false);}
 }
 const loadApplications=useCallback(async()=>{
  if(!supabase)return;
  const {data,error}=await supabase.functions.invoke('manage-nabt-applications',{body:{action:'list'}});
  if(!error&&data?.success)setRegistrationRequests(((data.applications||[]) as SignupApplication[]).filter(x=>!processedApplicationIds.current.has(x.id)));
 },[]);
 useEffect(()=>{if((profile?.role==='director'||profile?.role==='admin')&&profile.active!==false&&profile.approval_status==='approved')void loadApplications();},[profile,loadApplications]);

 const loadAudit=useCallback(async()=>{
  if(!supabase)return;setAuditLoading(true);
  try{
   const {data,error}=await supabase.functions.invoke('manage-nabt-applications',{body:{action:'audit'}});
   if(error||!data?.success)throw new Error(await readableFunctionError(error,data,'تعذر تحميل سجل العمليات.'));
   setAuditEvents(data.events||[]);
  }catch(error){setNotice('تعذر تحميل سجل العمليات: '+(error instanceof Error?error.message:'خطأ غير معروف'));}
  finally{setAuditLoading(false);}
 },[]);
 useEffect(()=>{if(director&&adminTab==='audit')void loadAudit();},[director,adminTab,loadAudit]);
 async function resendMemberInvite(member:Profile){
  if(!supabase||!staff||saving||!member.password_setup_required)return;
  setSaving(true);setNotice('');
  try{
   const {data,error}=await supabase.functions.invoke('manage-nabt-applications',{body:{action:'resend_invite',userId:member.id}});
   if(error||!data?.success)throw new Error(await readableFunctionError(error,data,'تعذر إعادة إرسال الدعوة.'));
   setNotice('تم إرسال رابط جديد لتعيين كلمة المرور للعضوة '+member.full_name+'.');
  }catch(error){setNotice('تعذر إعادة الدعوة: '+(error instanceof Error?error.message:'خطأ غير معروف'));}
  finally{setSaving(false);}
 }
 const groupMetrics=(group:'nabt1'|'nabt2')=>{
  const groupMembers=members.filter(m=>m.nabt_group===group&&m.active!==false);
  const engagement=groupMembers.map(m=>getEngagement(m.id,group));
  const rates=engagement.map(e=>e.rate).filter((v):v is number=>v!==null);
  return {members:groupMembers.length,pending:registrationRequests.filter(m=>m.nabt_group===group).length,
    attended:engagement.reduce((a,e)=>a+e.done,0),compensated:engagement.reduce((a,e)=>a+e.compensated,0),
    average:rates.length?Math.round(rates.reduce((a,b)=>a+b,0)/rates.length):null};
 };
 async function processApplication(application:SignupApplication,action:'approve'|'reject'){
  if(!supabase||!staff||saving)return;
  setSaving(true);setNotice('');
  try{
   const {data,error}=await supabase.functions.invoke('manage-nabt-applications',{body:{action,id:application.id}});
   if(error||!data?.success)throw new Error(await readableFunctionError(error,data,'تعذر معالجة الطلب'));
   processedApplicationIds.current.add(application.id);
   setRegistrationRequests(current=>current.filter(item=>item.id!==application.id));
   setApplicationDetails(null);
   setNotice(typeof data?.message==='string'?data.message:(action==='reject'?'تم رفض الطلب وحذفه من قائمة الانتظار.':'تم قبول الطلب وحذفه من قائمة الانتظار.'));
   await reload();await loadApplications();
  }catch(error){setNotice('تعذر معالجة الطلب: '+(error instanceof Error?error.message:'خطأ غير معروف'));}
  finally{setSaving(false);}
 }
 async function changeUser(user:Profile,changes:{role?:Profile['role'];active?:boolean;approval_status?:'pending'|'approved'|'rejected';nabt_group?:'nabt1'|'nabt2';supervisor_groups?:string[]}){if(!supabase||!director||user.id===uid){setNotice('لا يمكن تعديل صلاحية أو حالة حسابك من هذه الصفحة.');return;}if(user.role==='director'&&changes.role&&changes.role!=='director'){setNotice('لا يمكن تخفيض صلاحية مديرة أخرى من هذه الواجهة.');return;}setSaving(true);
 try{
  if(changes.approval_status==='rejected'){
   if(user.approval_status!=='pending'||user.active!==false){setNotice('لا يمكن رفض حساب مقبول.');return;}
   const {data,error}=await supabase.functions.invoke('reject-nabt-request',{body:{userId:user.id}});
   if(error||!data?.success)throw new Error(typeof data?.error==='string'?data.error:error?.message||'تعذر رفض الطلب.');
   setRegistrationRequests(current=>current.filter(request=>request.id!==user.id));
   setNotice('تم رفض الطلب وحذف تسجيله. يمكن لصاحبة الطلب التقديم من جديد.');
  }else{
   if(changes.approval_status==='approved'&&(user.approval_status!=='pending'||user.active!==false))throw new Error('هذا الطلب ليس قيد الانتظار.');
   const {error}=await supabase.from('profiles').update(changes).eq('id',user.id);
   if(error)throw error;
   setNotice(changes.approval_status==='approved'?'تم قبول طلب الانضمام وتفعيل الحساب.':'تم تحديث الحساب وصلاحية مجموعته بنجاح.');
  }
  await reload();
 }catch(error){setNotice('تعذر إكمال الإجراء: '+(error instanceof Error?error.message:'خطأ غير معروف'));}
 finally{setSaving(false);}}
 async function deleteMemberPermanently(){
  if(!supabase||!director||!deleteMemberConfirm||saving)return;
  const target=deleteMemberConfirm;
  if(target.id===uid||target.role==='director'){
   setNotice('لا يمكن حذف حساب المديرة أو الحساب الحالي.');
   return;
  }
  if(deleteMemberName.trim()!==(target.full_name||'').trim()){
   setNotice('اكتبي اسم الحساب الكامل كما يظهر لتأكيد الحذف.');
   return;
  }
  setSaving(true);
  try{
   const {data,error}=await supabase.functions.invoke('delete-nabt-member',{
    body:{userId:target.id,confirmation:deleteMemberName.trim()}
   });
   if(error)throw new Error(typeof data?.error==='string'?data.error:error.message);
   if(!data?.success)throw new Error(data?.error||'لم يؤكد الخادم اكتمال الحذف.');
   setDeleteMemberConfirm(null);
   setDeleteMemberName('');
   setMemberAvatars(current=>{const next={...current};delete next[target.id];return next;});
   setMemberDetails(current=>current?.id===target.id?null:current);
   await reload();
   setNotice('تم حذف حساب '+(target.full_name||'العضوة')+' نهائيًا من تسجيل الدخول والعضوات وسجلات الحضور والتعويضات.');
  }catch(error){
   setNotice('تعذر الحذف النهائي: '+(error instanceof Error?error.message:'حدث خطأ غير معروف'));
  }finally{setSaving(false);}
 }
 const myResponses=responses.filter(r=>r.member_id===uid);
 const myEngagement=uid?getEngagement(uid):null;
 const recorded=myEngagement?.total??0;
 const attendanceCount=myEngagement?.done??0;
 const percent=myEngagement?.rate??null;
 const myCompletedBooks=books.filter(b=>b.status==='completed'&&sessions.some(session=>session.book_id===b.id&&myResponses.some(r=>r.session_id===session.id))).length;

 const growthPoints=attendanceCount*10+(myEngagement?.compensated??0)*5+myCompletedBooks*30;
 const growthBadges=[
  ...(attendanceCount>=1?['أول حضور']:[]),
  ...(attendanceCount>=5?['مواظبة على الجلسات']:[]),
  ...(attendanceCount>=10?['عشرة لقاءات']:[]),
  ...(myCompletedBooks>=1?['قارئة نبت']:[]),
  ...(myCompletedBooks>=5?['إنجاز القراءة']:[]),
  ...(percent!==null&&percent>=90&&recorded>=5?['تميز الحضور']:[])
 ];
 const upcomingReminders=sessions.filter(session=>{
  if(sessionEnded(session))return false;
  const start=new Date(session.session_date+'T'+String(session.start_time||'09:00').slice(0,5)+':00').getTime();
  return Number.isFinite(start)&&start>=Date.now()&&start-Date.now()<=48*60*60*1000;
 });
 if(!supabase)return <main className="login"><section className="card"><h1>نبت</h1><p>يرجى ضبط متغيرات Supabase قبل التشغيل.</p></section></main>;

 const installBanner=mobileDevice&&!installed&&showInstall?<div className="pwa-banner" role="region" aria-label="تثبيت نبت"><img src="/NABT/nabt-logo.svg" alt=""/><div><strong>ثبّتي نبت على جوالك</strong><p>{installInstructions?(iosDevice?'من زر المشاركة في Safari اختاري «إضافة إلى الشاشة الرئيسية».':'من قائمة المتصفح اختاري «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'):'استخدمي نبت كتطبيق من الشاشة الرئيسية بسهولة.'}</p><div className="pwa-buttons"><button type="button" className="pwa-install" onClick={()=>void requestInstall()}>{installInstructions?'عرض الإرشادات':'تثبيت نبت'}</button><button type="button" className="pwa-later" onClick={dismissInstall}>لاحقًا</button></div></div></div>:null;
 if(!uid)return <main className="login">{installBanner}<section className="card login-card"><div className="brand-symbol"><img className="theme-brand-logo" src="/NABT/nabt-logo.svg" alt="شعار نبت"/></div><h1>{register?'طلب الانضمام إلى نبت':'تسجيل الدخول'}</h1><p>{register?'أهلًا بكِ في نبت':'وَأَنْبَتَهَا نَبَاتًا حَسَنًا'}</p><div className="auth-tabs"><button type="button" className={!register?'selected':''} onClick={()=>{setRegister(false);setNotice('');setEmailLoginSent(false);setEmailLoginCode('')}}>تسجيل الدخول</button><button type="button" className={register?'selected':''} onClick={()=>{setRegister(true);setNotice('')}}>طلب الانضمام</button></div><form onSubmit={register?signUp:login}>{register&&<label>الاسم الكامل<input autoComplete="name" required minLength={3} value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="الاسم الثلاثي"/></label>}{register&&<><label>رقم الهاتف<input required type="tel" dir="ltr" autoComplete="tel" inputMode="tel" value={signupPhone} onChange={e=>setSignupPhone(e.target.value)} placeholder="مثال: 0912345678 أو +249912345678"/></label><label>تاريخ الميلاد<input required type="date" max={today()} value={signupBirthDate} onChange={e=>setSignupBirthDate(e.target.value)}/></label><label>الدولة<input required autoComplete="country-name" value={signupCountry} onChange={e=>setSignupCountry(e.target.value)} placeholder="مثال: السودان"/></label><label>المدينة<input required autoComplete="address-level2" value={signupCity} onChange={e=>setSignupCity(e.target.value)} placeholder="مثال: الخرطوم"/></label><label>المجموعة<select required value={signupGroup} onChange={e=>setSignupGroup(e.target.value as 'nabt1'|'nabt2'|'')}><option value="">اختاري المجموعة</option><option value="nabt1">نبت 1</option><option value="nabt2">نبت 2</option></select></label></>}<label>البريد الإلكتروني<input required type="email" autoComplete="email" dir="ltr" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label>{!register&&<label>كلمة المرور<span className="password-input-wrap"><input required type={showPassword?'text':'password'} minLength={register?8:undefined} autoComplete={register?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-visibility-toggle" aria-label={showPassword?'إخفاء كلمة المرور':'إظهار كلمة المرور'} aria-pressed={showPassword} title={showPassword?'إخفاء كلمة المرور':'إظهار كلمة المرور'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></span></label>}<button disabled={saving}>{saving?'جارٍ المعالجة...':register?'إرسال طلب الانضمام':'تسجيل الدخول'}</button></form>{!register&&<><button type="button" className="resend-link" disabled={saving} onClick={()=>void requestEmailLogin()}>الدخول برابط البريد الإلكتروني (بدون كلمة مرور)</button>{emailLoginSent&&<form onSubmit={verifyEmailLoginCode} className="nabt-email-otp-form"><label>رمز الدخول (إذا وصلك رمز بدل الرابط)<input type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} value={emailLoginCode} onChange={e=>setEmailLoginCode(e.target.value.replace(/[^0-9]/g,''))} placeholder="أدخلي الرمز المرسل بالبريد"/></label><button type="submit" disabled={saving||emailLoginCode.length<6}>تأكيد الرمز والدخول</button></form>}<button type="button" className="resend-link" disabled={saving} onClick={()=>void requestPasswordReset()}>نسيت كلمة المرور؟ إرسال رابط تعيينها</button><button type="button" className="resend-link" disabled={saving} onClick={()=>void resendConfirmation()}>لم يصلك رابط التفعيل؟ إعادة الإرسال</button></>}{register&&<p className="auth-hint">يُرسل طلب فقط للمديرة دون إنشاء حساب. عند القبول تصلك دعوة بالبريد لتعيين كلمة المرور.</p>}{notice&&<p className="auth-notice" role="status">{notice}</p>}</section></main>;
 if(profile && (profile.approval_status!=='approved'||profile.active===false))return <main className="login"><section className="card login-card"><h1>{profile.approval_status==='rejected'?'تم رفض طلب الانضمام':'طلب الانضمام بانتظار الموافقة'}</h1><p>{profile.approval_status==='rejected'?'لم تتم الموافقة على طلبك. تواصلي مع إدارة نبت.':profile.approval_status==='pending'?'تم استلام طلبك، وستتمكنين من الدخول بعد موافقة المديرة.':'هذا الحساب معطّل حاليًا. تواصلي مع الإدارة.'}</p><button type="button" onClick={()=>void supabase?.auth.signOut()}>تسجيل الخروج</button></section></main>;
 if(!profile)return <main className="profile-loading-screen" role="status" aria-live="polite">{profileLoading||!profileError?<div className="nabt-loading"><span className="nabt-spinner" aria-hidden="true"/><span>جارٍ تحميل حسابك...</span></div>:<div className="nabt-loading-failed"><p>تعذّر الاتصال ببيانات الحساب. تحققي من الإنترنت وحاولي مجددًا.</p><button type="button" onClick={()=>setProfileRetry(v=>v+1)}>إعادة المحاولة</button><button type="button" className="nabt-loading-signout" onClick={()=>void supabase?.auth.signOut()}>تسجيل الخروج</button></div>}</main>;
 if(profile&&(profile.password_setup_required||passwordRecovery))return <main className="login"><section className="card login-card">
  <div className="brand-symbol"><img className="theme-brand-logo" src="/NABT/nabt-logo.svg" alt="شعار نبت"/></div>
  <h1>تعيين كلمة المرور</h1><p>تم قبول طلب انضمامك. اختاري كلمة مرور للدخول إلى نبت بعد ذلك.</p>
  <form onSubmit={saveNewPassword}>
   <label>كلمة المرور الجديدة<input required type="password" minLength={8} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label>
   <label>تأكيد كلمة المرور<input required type="password" minLength={8} autoComplete="new-password" value={repeatNewPassword} onChange={e=>setRepeatNewPassword(e.target.value)}/></label>
   <button disabled={saving} type="submit">{saving?'جارٍ الحفظ...':'حفظ كلمة المرور والمتابعة'}</button>
  </form>
  {notice&&<p className="auth-notice" role="status">{notice}</p>}
  <button type="button" className="resend-link" onClick={()=>void supabase?.auth.signOut()}>تسجيل الخروج</button>
 </section></main>;
 return <div className="layout">
 {installBanner}
 <aside className={menuOpen?'sidebar open':'sidebar'}>
  <div className="brand-head"><div className="brand-emblem"><img className="theme-brand-logo" src="/NABT/nabt-logo.svg" alt="شعار نبت"/></div><div><h2>نبت</h2><small>وَأَنْبَتَهَا نَبَاتًا حَسَنًا</small></div></div>
  <p className="sidebar-label">القائمة الرئيسية</p>
  <nav aria-label="القائمة الرئيسية">
   <a href="#home" className={view==='home'?'active':''} onClick={()=>{setView('home');setMenuOpen(false)}}><LayoutDashboard size={19}/>الرئيسية</a>
   <a href="#profile" className={view==='profile'?'active':''} onClick={()=>{setView('profile');setMenuOpen(false)}}><UserRound size={19}/>ملفي الشخصي</a>
   {staff&&<a href="#admin" className={view==='admin'?'active':''} onClick={()=>{setView('admin');if(!director)setAdminTab('sessions');setMenuOpen(false)}}><ShieldCheck size={19}/>الإدارة</a>}{director&&<a href="#statistics" className={view==='statistics'?'active':''} onClick={()=>{setView('statistics');setMenuOpen(false)}}><BarChart3 size={19}/>الإحصائيات</a>}
   <a href="#books" className={(view==='books'||view==='series'||view==='lesson')?'active':''} onClick={()=>{setOpenedSeries(null);setWatchVideo(null);setView('books');setMenuOpen(false)}}><BookOpen size={19}/>المصادر</a><a href="#thamarat" className={view==='thamarat'?'active':''} onClick={()=>{setView('thamarat');setMenuOpen(false)}}><Sprout size={19}/>ثمرات نَبْت</a>
    

  </nav>
  <div className="sidebar-foot"><div className="signed-in"><div className="avatar">{(profile.full_name||'ن').trim().slice(0,1)}</div><div><strong>{profile.full_name||'عضوة نبت'}</strong><small>{director?'مديرة':staff?'مسؤولة':'عضوة'}</small></div></div><button type="button" className="logout" onClick={()=>setConfirmation({kind:'logout',label:'تسجيل الخروج من نبت'})}><LogOut size={18}/> تسجيل الخروج</button></div>
 </aside>
 {menuOpen&&<button className="mobile-backdrop" aria-label="إغلاق القائمة" onClick={()=>setMenuOpen(false)}></button>}
 <nav className="mobile-bottom-nav" aria-label="التنقل السريع">
  <a href="#home" className={view==='home'?'active':''} aria-current={view==='home'?'page':undefined} onClick={()=>setView('home')}><LayoutDashboard size={20}/><span>الرئيسية</span></a>
  <a href="#books" className={view==='books'?'active':''} aria-current={view==='books'?'page':undefined} onClick={()=>setView('books')}><BookOpen size={20}/><span>المصادر</span></a><a href="#thamarat" className={view==='thamarat'?'active':''} aria-current={view==='thamarat'?'page':undefined} onClick={()=>setView('thamarat')}><Sprout size={20}/><span>الثمرات</span></a>
  {staff&&<a href="#admin" className={view==='admin'?'active':''} aria-current={view==='admin'?'page':undefined} onClick={()=>{setView('admin');if(!director)setAdminTab('sessions')}}><ShieldCheck size={20}/><span>الإدارة</span></a>}{director&&<a href="#statistics" className={view==='statistics'?'active':''} onClick={()=>setView('statistics')}><BarChart3 size={20}/><span>إحصائيات</span></a>}
  <a href="#profile" className={view==='profile'?'active':''} aria-current={view==='profile'?'page':undefined} onClick={()=>setView('profile')}><UserRound size={20}/><span>حسابي</span></a>
 </nav>
 <main className="main">
  <div className="topbar"><div className="topbar-start"><button className="menu-toggle" aria-label={menuOpen?'إغلاق القائمة':'فتح القائمة'} onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?<X size={21}/>:<Menu size={21}/>}</button><span className="topbar-brand"><img className="theme-brand-logo" src="/NABT/nabt-logo.svg" alt=""/><strong>نبت</strong><span className="crumb">/ {view==='home'?'الرئيسية':view==='profile'?'ملفي الشخصي':view==='admin'?'الإدارة':view==='notifications'?'الإشعارات':view==='attendance'?'إدارة الجلسات':view==='manage-books'?'إدارة الكتب':view==='thamarat'?'ثمرات نبت':view==='about-us'?'من نحن':view==='series'?'دروس السلسلة':view==='lesson'?'مشاهدة الدرس':'المصادر'}</span></span></div><div className="header-actions"><button type="button" className="theme-toggle" aria-label={theme==='dark'?'تفعيل الوضع الفاتح':'تفعيل الوضع الداكن'} title={theme==='dark'?'الوضع الفاتح':'الوضع الداكن'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={19}/>:<Moon size={19}/>}</button><div className="notification-anchor"><button type="button" className="theme-toggle notification-bell" aria-label={'فتح صفحة الإشعارات، '+unreadNotifications.length+' غير مقروء'} title="الإشعارات" onClick={()=>{setNotificationsOpen(false);setView('notifications');window.location.hash='notifications';}}><Bell size={20}/>{unreadNotifications.length>0&&<span className="notification-count">{unreadNotifications.length>99?'99+':unreadNotifications.length}</span>}</button></div><button type="button" className="mobile-header-logout" aria-label="تسجيل الخروج" title="تسجيل الخروج" onClick={()=>setConfirmation({kind:'logout',label:'تسجيل الخروج من نبت'})}><LogOut size={17}/></button></div></div>
  <header className="welcome" style={{display:view==='home'?undefined:'none'}}><div className="welcome-content"><span className="eyebrow"><Leaf size={15}/> نبت معكِ في كل خطوة</span><h1>مرحبًا، {profile.full_name?.trim().split(/\s+/u).slice(0,2).join(' ')||'عضوة نبت'}</h1><p>مكانكِ لمتابعة الحضور، والقراءة، والتقدم في رحلة التعلم.</p></div><div className="growth-art" aria-hidden="true"><img className="hero-student-illustration" src="/NABT/nabt-welcome-student.webp" alt="" aria-hidden="true"/></div></header>
  {notice&&<div role="status" className="notice">{notice}</div>}
 {view==='notifications'&&<section className="card notifications-page"><div className="section-head"><div><span className="section-kicker">ابقَي على اطلاع</span><h2>مركز الإشعارات</h2><p>كل رسائل وتحديثات نبت في مكان واحد.</p></div><span className="notification-page-count">{unreadNotifications.length} جديد</span></div><div className="notification-page-toolbar">{unreadNotifications.length>0&&<button type="button" onClick={()=>void Promise.all(unreadNotifications.map(n=>markNotificationRead(n.id)))}>تحديد الكل كمقروء</button>}</div>{notifications.length?<div className="notification-page-list">{notifications.map(n=><article className={'notification-page-entry '+(!readNotificationIds.includes(n.id)?'unread':'')} key={n.id}><div className="notification-entry-symbol"><Bell size={19}/></div><div className="notification-entry-text"><div><h3>{n.title}</h3>{!readNotificationIds.includes(n.id)&&<span>جديد</span>}</div><p>{n.body}</p><small>{new Date(n.created_at).toLocaleString('ar-SD')}</small></div>{!readNotificationIds.includes(n.id)&&<button type="button" onClick={()=>void markNotificationRead(n.id)}>تمت القراءة</button>}</article>)}</div>:<div className="notifications-empty"><div><Bell size={36}/></div><h3>ما عندك إشعارات حاليًا</h3><p>أي رسالة جديدة من إدارة نبت حتظهر هنا، وحينها حتلقى عداد فوق الجرس.</p></div>}<p className="notifications-platform-note">تنبيهات الجهاز تحتاج إذن من المتصفح. الإشعارات أثناء إغلاق المنصة بالكامل غير مدعومة حتى تفعيل خدمة إرسال خلفية (Web Push).</p></section>}{view==='home'&&<section id="home" className="schedule-home"><div className="schedule-page-heading"><div><span className="section-kicker">رحلتك في نبت</span><h2>جدول الجلسات</h2><p>تابعي مواعيد الجلسة وتقدّمك في القراءة والمشاركة.</p></div><span className="schedule-total-count"><CalendarCheck2 size={18}/>{sessions.length} جلسة</span></div><p className="schedule-caption">كل عضو يؤكد حضوره بنفسه بعد انتهاء الجلسة، أو يقدم تعويضًا كتابيًا لا يقل عن 100 حرف.</p>
  <section className="card" aria-label="تقويم جلسات نبت"><div className="section-head"><div><h3>تقويم الجلسات والتذكيرات</h3><p>مواعيد الجلسات المسجلة حسب الشهر. تظهر التذكيرات عند فتح المنصة.</p></div>
  <label>الشهر <input type="month" value={calendarMonth} onChange={e=>setCalendarMonth(e.target.value)}/></label></div>
  <div className="user-list">{sessions.filter(x=>x.session_date.startsWith(calendarMonth)).sort((a,b)=>a.session_date.localeCompare(b.session_date)).map(x=><div className="user-entry" key={x.id}><strong>{x.session_date} · {x.study_type}</strong><small> {String(x.start_time||'').slice(0,5)} – {String(x.end_time||'').slice(0,5)} {sessionEnded(x)?'· منتهية':'· قادمة'}</small></div>)}
  {!sessions.some(x=>x.session_date.startsWith(calendarMonth))&&<p>لا توجد جلسات مسجلة في هذا الشهر.</p>}</div>
  {upcomingReminders.length>0&&<div role="status"><strong>تذكير: لديك {upcomingReminders.length} جلسة خلال الـ48 ساعة القادمة.</strong></div>}
  </section>
{([{key:'upcoming',heading:'الجلسات اللاحقة',sub:'الجلسات التي موعدها اليوم أو في الأيام القادمة',items:sessions.filter(x=>!sessionEnded(x)).sort((a,b)=>(a.session_date+(a.end_time||'')).localeCompare(b.session_date+(b.end_time||''))).slice(0,12)},{key:'ended',heading:'الجلسات المنتهية',sub:'راجعي حضورك وقدّمي التعويض للجلسات الفائتة',items:sessions.filter(x=>sessionEnded(x)).sort((a,b)=>(b.session_date+(b.end_time||'')).localeCompare(a.session_date+(a.end_time||''))).slice(0,12)}] as const).map(group=><section className={"schedule-group schedule-group-"+group.key} key={group.key}><div className="schedule-group-head"><div className="schedule-heading-title"><span className="schedule-group-symbol">{group.key==='upcoming'?<CalendarCheck2 size={20}/>:<History size={20}/>}</span><div><h3>{group.heading}</h3><p>{group.sub}</p></div></div><div className="schedule-group-meta"><span>{group.items.length} جلسة</span><small>اسحبي لعرض المزيد ←</small></div></div>{group.items.length?<div className="schedule-grid schedule-carousel" aria-label={group.heading}>{group.items.map(x=>{const past=sessionEnded(x);const result=responses.find(r=>r.session_id===x.id&&r.member_id===uid);return <article className={"schedule-card "+(past?"schedule-card-ended":"schedule-card-upcoming")} key={x.id}><div className="schedule-top"><span className="session-state">{past?'منتهية':'لاحقًا'}</span><time className="schedule-date"><CalendarCheck2 size={14}/>{x.session_date}</time></div><h3>{x.study_type}</h3>{x.start_time&&x.end_time&&<div className="schedule-hours"><span>{x.start_time.slice(0,5)} – {x.end_time.slice(0,5)}</span><span>بتوقيت السودان</span></div>}<p>{books.find(b=>b.id===x.book_id)?.title||'جلسة نبت'}</p>{x.description&&<p className="session-description">{x.description}</p>}{result?<div className="session-result">{result.response==='attended'?'تم تأكيد الحضور':'تم تسجيل التعويض'}</div>:past?<div className="session-buttons"><button type="button" disabled={saving} onClick={async()=>{if(!supabase||!uid)return;setSaving(true);const {error}=await supabase.from('session_responses').upsert({session_id:x.id,member_id:uid,response:'attended',compensation_text:null},{onConflict:'session_id,member_id'});setNotice(error?error.message:'تم تأكيد حضورك');await reload();setSaving(false);}}>حضرت الجلسة ✓</button><button type="button" className="session-compensate" onClick={()=>{setCompensating(x.id);setCompText('');setPublishCompensation(false);}}>تعويض</button></div>:<span className="session-upcoming">يتاح تسجيل الحضور بعد انتهاء وقت الجلسة</span>}{compensating===x.id&&<div className="compensation-form"><label>اكتبي التعويض عن الجلسة (100 حرف على الأقل)<textarea rows={5} value={compText} onChange={e=>setCompText(e.target.value)} maxLength={5000}/></label><small>{compText.trim().length} / 100 حرف على الأقل</small><label className="thamarat-consent"><input type="checkbox" checked={publishCompensation} onChange={e=>setPublishCompensation(e.target.checked)}/><span><strong>انشري تعويضي في ثمرات نَبْت 🌱</strong><small>اختياري: سيظهر نص التعويض واسمك للعضوات المسجلات.</small></span></label><div className="session-buttons"><button type="button" disabled={saving||compText.trim().length<100} onClick={async()=>{
 if(!supabase||!uid)return;setSaving(true);
 const {error}=await supabase.from('session_responses').upsert({session_id:x.id,member_id:uid,response:'compensated',compensation_text:compText.trim()},{onConflict:'session_id,member_id'});
 if(error){setNotice('تعذر حفظ التعويض: '+error.message);setSaving(false);return;}
 if(publishCompensation){
  const {error:postError}=await supabase.from('thamarat_posts').upsert({author_id:uid,session_id:x.id,source_type:'compensation',title:(x.study_type.trim()||'فوائد الجلسة')+' · '+x.session_date,body:compText.trim(),status:'published',nabt_groups:['nabt1','nabt2']},{onConflict:'author_id,session_id,source_type'});
  setNotice(postError?'تم حفظ التعويض، لكن تعذر نشره في ثمرات نبت: '+postError.message:'تم حفظ التعويض ونشره في ثمرات نبت 🌱');
 }else setNotice('تم حفظ التعويض خصوصيًا، ولن يظهر في ثمرات نبت.');
 setCompensating(null);setPublishCompensation(false);await reload();await reloadThamarat();setSaving(false);
}}>إرسال التعويض</button><button type="button" className="session-compensate" onClick={()=>setCompensating(null)}>إلغاء</button></div></div>}</article>})}</div>:<div className="card empty-state">لا توجد جلسات في هذا القسم حاليًا.</div>}</section>)}</section>}
 {view==='about-us'&&staff&&<section className="nabt-about" id="about-us">
 <div className="nabt-about-hero"><div className="nabt-about-hero-copy"><span className="nabt-about-kicker"><Leaf size={16}/> عن مشروع نَبْت</span><h1>نَبْت.. نُعِدّ امرأةً واعية، ونزرع أثرًا يمتدّ</h1><p>مسار تأسيسي لإعداد زوجة صالحة وأمّ مربية تحمل رسالة الأمة؛ تنمو فيه المرأة علمًا ووعيًا وتربيةً، وتسهم في بناء جيل نافع لمجتمعه ودينه.</p><div className="nabt-about-hero-actions"><a href="#books" onClick={()=>setView('books')}><BookOpen size={17}/> مصادر التعلّم</a><a href="#thamarat" onClick={()=>setView('thamarat')}><Sprout size={17}/> ثمرات نَبْت</a></div></div><div className="nabt-about-hero-art" aria-hidden="true"><div className="nabt-about-sun"/><div className="nabt-about-orbit orbit-a"/><div className="nabt-about-orbit orbit-b"/><div className="nabt-about-seed"><Sprout size={93} strokeWidth={1.25}/></div><span className="nabt-about-floating-leaf leaf-a"><Leaf size={32}/></span><span className="nabt-about-floating-leaf leaf-b"><Leaf size={23}/></span><span className="nabt-about-art-word">نَبْت</span></div></div>
 <div className="nabt-about-pillars"><div><span><BookOpen size={23}/></span><strong>الوعي والإيمان</strong><p>بناء شخصية مؤمنة واعية ذات علم وبصيرة</p></div><div><span><UsersRound size={23}/></span><strong>التربية وصناعة القادة</strong><p>إعداد أمّ مربية تبني جيلًا مسؤولًا</p></div><div><span><Sprout size={23}/></span><strong>الدعوة وخدمة الأمة</strong><p>مبادرات نافعة تبدأ من البيت والمجتمع</p></div><div><span><CalendarCheck2 size={23}/></span><strong>استمرارية الأثر</strong><p>تعلّم ومتابعة وتعاون بعد التدريب</p></div></div>
 <div className="nabt-about-intro"><span className="nabt-about-section-label">الرؤية والغاية</span><h2>بناء المرأة.. لبنة في بناء المجتمع</h2><p>ينطلق مشروع نَبْت من أهمية إعداد المرأة المؤمنة الواعية، زوجةً صالحةً وأمًّا مربية تحمل رسالة الأمة، وتؤدي دورها في تربية جيل قيادي قادر على النهوض بالمجتمع ونصرة الدين. وهذه الخطة خطوة تأسيسية تمهّد لمسارات أعمق وأنشطة أوسع تتطور مع احتياجات المشاركات ومتغيرات الواقع.</p></div>
 <div className="nabt-about-values"><div className="nabt-about-feature-visual" aria-hidden="true"><div className="nabt-about-feature-circle"><Sprout size={92} strokeWidth={1.15}/></div><span className="nabt-about-feature-note"><Leaf size={19}/> الأثر يبدأ من البيت</span></div><div className="nabt-about-feature-content"><span className="nabt-about-section-label">من محاور البرنامج المقترحة</span><h2>وعيٌ يتحول إلى عمل</h2><div className="nabt-about-feature-item"><span><BookOpen size={19}/></span><div><strong>الجهاد الشامل للمرأة</strong><p>توسيع مفهوم البذل والمسؤولية عبر مجاهدة النفس، والدعوة، والتربية، ونصرة القضايا.</p></div></div><div className="nabt-about-feature-item"><span><UsersRound size={19}/></span><div><strong>نماذج من صانعات القادة</strong><p>التعرّف إلى تاريخ المجاهدات وأمهات الصحابة ونماذج نسائية معاصرة في العطاء والدعوة.</p></div></div><div className="nabt-about-feature-item"><span><Sprout size={19}/></span><div><strong>بيتي يخدم أمتي</strong><p>كيف يصبح البيت منطلقًا لخدمة قضايا الأمة؟ وكيف تبدأ مشاريع دعوية صغيرة من داخله؟</p></div></div></div></div>
 <div className="nabt-about-program"><div className="nabt-about-program-heading"><span className="nabt-about-section-label">تعلّم وتطبيق</span><h2>أنشطة نطمح إلى تقديمها</h2><p>تربط هذه الأفكار بين المعرفة والعمل من خلال أنشطة ومبادرات عملية.</p></div><div className="nabt-about-program-grid"><article><span><UsersRound size={24}/></span><h3>لقاءات وتجارب ملهمة</h3><p>لقاءات مع شخصيات فاعلة في ميادين الدعوة وخدمة المجتمع، للاطلاع على تجاربهن والاستفادة منها.</p></article><article><span><Sprout size={24}/></span><h3>«بيتي يخدم أمتي»</h3><p>مشروع جماعي لمبادرات واقعية تبدأ من البيت وتُسهم في خدمة المجتمع وقضاياه.</p></article><article><span><BookOpen size={24}/></span><h3>ورشة صناعة ابن يحمل همّ الأمة</h3><p>ورشة تربوية تناقش إعداد الأبناء على الوعي والمسؤولية وحمل همّ مجتمعهم.</p></article></div></div>
 <div className="nabt-about-continuity"><div><span className="nabt-about-section-label">المرحلة الخامسة · التمكين والدعم المستمر</span><h2>حتى يستمر أثر التعلّم</h2><p>مرحلة مستمرة بعد التدريب، هدفها ألّا ينتهي الأثر بانتهاء اللقاءات؛ بل تتواصل المشاركات في مجتمع تعلّم ودعم.</p></div><div className="nabt-about-continuity-items"><div><CheckCircle2 size={21}/><span>بناء شبكة دعم وتواصل بين «صانعات القادة».</span></div><div><CheckCircle2 size={21}/><span>جلسات متابعة دورية يُحدّد توقيتها ضمن خطة التنفيذ.</span></div><div><CheckCircle2 size={21}/><span>الاستفادة من المنصة الرقمية لتبادل المواد والتجارب، مع طموح لتطوير الاستشارات مستقبلًا.</span></div></div></div>
 <div className="nabt-about-quote"><span>«الأمُّ مدرسةٌ إذا أعددتَها</span><strong>أعددتَ شعبًا طيّبَ الأعراقِ»</strong></div>
 <div className="nabt-about-end"><div><span className="nabt-about-section-label">ختامًا.. وبداية لمسار أطول</span><h2>نزرع اليوم ما نرجو أن يثمر غدًا</h2><p>نَبْت خطوة أولى في مسار إعداد متكامل، يضع لبنات الشخصية المؤمنة الواعية، ويفتح المجال لبرامج أعمق وأنشطة أوسع في مراحل لاحقة.</p></div><button type="button" onClick={()=>{setView('home');window.location.hash='home';}}><Leaf size={17}/> العودة للرئيسية</button></div>
 </section>}
{view==='thamarat'&&<section className="thamarat-page" id="thamarat"><div className="thamarat-hero"><span className="thamarat-hero-mark"><Sprout size={34}/></span><span className="section-kicker">بستان الفوائد</span><h1>ثمرات نَبْت</h1><p>من كل جلسة ثمرة، ومن كل قراءة أثر. هنا نجمع ما تعلّمناه، ونتبادل الفوائد التي تستحق أن تبقى.</p><div className="thamarat-hero-meta"><span><BookOpen size={16}/> فوائد وملخصات علمية</span><span><Leaf size={16}/> مشاركات باختيار أصحابها</span></div></div><div className="thamarat-toolbar"><div><h2>من بستان المعرفة</h2><p>فوائد العضوات ومنشورات فريق نَبْت</p></div><label className="thamarat-search"><span className="sr-only">البحث في الثمرات</span><input type="search" value={thamaratSearch} onChange={e=>setThamaratSearch(e.target.value)} placeholder="ابحثي عن فائدة أو جلسة أو كاتبة..."/></label></div>{thamaratLoading&&<p role="status" className="thamarat-empty">جارٍ تحميل الثمرات...</p>}<div className="thamarat-feed">{thamaratPosts.filter(post=>post.status==='published').filter(post=>{const sess=sessions.find(x=>x.id===post.session_id);return matchSearch(thamaratSearch,post.title,post.body,post.author_name,post.credited_name,sess?.study_type,sess?.description,sess?.session_date)}).map(post=>{const sess=sessions.find(x=>x.id===post.session_id);const expanded=expandedThamarat===post.id;const long=post.body.length>430;return <article className="thamarat-post" key={post.id}><div className="thamarat-post-head"><div className="thamarat-post-avatar"><Leaf size={20}/></div><div className="thamarat-post-author"><strong>{post.credited_name||post.author_name||'عضوة نبت'}</strong><small>{post.source_type==='compensation'?'ثمرة من تعويض':post.credited_name?'فائدة قدّمها فريق نبت باسم صاحبتها':'فائدة معرفية'}{post.last_edited_by?' · محررة':''}</small></div><time>{new Date(post.created_at).toLocaleDateString('ar-SD',{year:'numeric',month:'long',day:'numeric'})}</time></div><div className="thamarat-post-content"><span className="thamarat-post-category"><Sprout size={14}/>{post.source_type==='compensation'?'من ثمرات الجلسات':'من وحي المعرفة'}</span><h3>{post.title}</h3>{sess&&<div className="thamarat-session-label"><BookOpen size={15}/><span>{sess.study_type} · {sess.session_date}</span></div>}<p className="thamarat-post-body">{long&&!expanded?post.body.slice(0,430).trimEnd()+'…':post.body}</p>{long&&<button className="thamarat-read-more" type="button" onClick={()=>setExpandedThamarat(expanded?null:post.id)}>{expanded?'عرض أقل':'أكملي القراءة'} <ArrowLeft size={15}/></button>}</div><div className="thamarat-post-footer"><Leaf size={14}/><span>ثمرات نَبْت · العلم ينمو حين نتشاركه</span></div></article>})}</div>{!thamaratLoading&&!thamaratPosts.filter(post=>post.status==='published').filter(post=>matchSearch(thamaratSearch,post.title,post.body,post.author_name,post.credited_name,sessions.find(x=>x.id===post.session_id)?.study_type)).length&&<div className="thamarat-empty"><Sprout size={40}/><h3>{thamaratSearch?'لا توجد نتائج مطابقة':'البستان ينتظر أول ثمرة'}</h3><p>{thamaratSearch?'جرّبي كلمة بحث أخرى.':'يمكنكِ اختيار نشر التعويض عند إرساله، أو يضيف فريق نَبْت فائدة جديدة من الإدارة.'}</p></div>}</section>}{view==='profile'&&<><section id="profile" className="profile-page"><div className="profile-hero-card"><div className="profile-cover"></div><div className="profile-main-avatar">{avatar?<img src={avatar} alt="الصورة الشخصية"/>:<UserRound size={46}/>}</div><h1>{profile.full_name||'عضو نبت'}</h1><p className="profile-role">{director?'مديرة نبت':staff?'مشرف / مشرفة':'عضو / عضوة في نبت'}</p><div className="profile-stat-row"><div><strong>{recorded}</strong><span>الجلسة</span></div><div><strong>{percent===null?'—':percent+'%'}</strong><span>نسبة الحضور والتعويض</span></div><div><strong>{myCompletedBooks}</strong><span>الكتب المكتملة</span></div></div><button type="button" className="profile-edit-trigger" onClick={()=>setEditingProfile(v=>!v)}><Pencil size={16}/>{editingProfile?'العودة إلى الملف الشخصي':'تعديل الملف الشخصي'}</button></div>{!editingProfile?<div className="profile-about"><div className="profile-info-section"><h2>نبذة عني</h2><p>{about||'لم تتم إضافة نبذة شخصية بعد.'}</p></div><div className="profile-info-section"><h2>معلوماتي</h2><dl><div><dt>المجموعة الأساسية</dt><dd>{nabtGroupLabel(profile.nabt_group)}</dd></div>{profile.role==='admin'&&<div><dt>صلاحية الإشراف</dt><dd>{scopeLabel(profile.supervisor_groups||['nabt1'])}</dd></div>}<div><dt>الجامعة</dt><dd>{university||'غير محددة'}</dd></div><div><dt>تاريخ الميلاد</dt><dd>{birthDate||'غير محدد'}</dd></div><div><dt>رقم الهاتف</dt><dd>{contact||'غير محدد'}</dd></div><div><dt>الدولة</dt><dd>{profileCountry||'غير محددة'}</dd></div><div><dt>المدينة</dt><dd>{profileCity||'غير محددة'}</dd></div></dl></div><div className="profile-info-section"><h2>إنجازاتي في نبت</h2><div className="profile-achievement"><span>نقاط النمو</span><strong>{growthPoints}</strong></div><p>شارات الإنجاز: {growthBadges.length?growthBadges.join(" · "):"لم تحصلي على شارة بعد"}</p><div className="profile-achievement"><span>مرات الحضور</span><strong>{attendanceCount}</strong></div><div className="profile-achievement"><span>الجلسات المسجلة</span><strong>{recorded}</strong></div><div className="profile-achievement"><span>الكتب المكتملة</span><strong>{myCompletedBooks}</strong></div></div></div>:<section className="profile-edit-panel"><div className="section-head"><div><span className="section-kicker">تعديل البيانات</span><h2>تعديل الملف الشخصي</h2></div><button type="button" className="action-neutral" onClick={()=>setEditingProfile(false)}>رجوع</button></div><form onSubmit={async e=>{await saveProfile(e);}}><div className="profile-edit-photo"><div className="profile-photo">{avatar?<img src={avatar} alt="صورتي الشخصية"/>:<UserRound size={36}/>}</div><label className="photo-upload"><Camera size={17}/>{uploading?'جارٍ رفع الصورة...':'تغيير الصورة (بحد أقصى 50 كيلوبايت)'}<input type="file" accept="image/*" disabled={uploading} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadAvatar(file);}}/></label></div><div className="profile-notification-settings"><div className="profile-notify-heading"><Bell size={20}/><div><strong>إشعارات الجهاز</strong><small>استقبال تنبيهات نبت على الهاتف أو الكمبيوتر</small></div></div><div className="profile-notify-action"><span>{deviceNotifications==='granted'?'تم السماح بإشعارات المتصفح':deviceNotifications==='denied'?'الإشعارات محظورة في إعدادات المتصفح':deviceNotifications==='unsupported'?'المتصفح لا يدعم الإشعارات':'الإشعارات غير مفعّلة'}</span><button type="button" onClick={()=>void enableDeviceNotifications()} disabled={deviceNotifications==='granted'||deviceNotifications==='unsupported'}>{deviceNotifications==='granted'?'مفعّلة':deviceNotifications==='denied'?'طريقة التفعيل':'تفعيل إشعارات الجهاز'}</button></div><p>تصل تنبيهات الجهاز أثناء تشغيل المنصة في المتصفحات الداعمة. استقبال الإشعارات بعد إغلاق نبت يحتاج تفعيل Web Push على الخادم.</p></div><div className="profile-edit-fields"><label>الاسم الكامل <input required minLength={3} value={displayName} onChange={e=>setDisplayName(e.target.value)}/></label><label>تاريخ الميلاد <input required type="date" max={today()} value={birthDate} onChange={e=>setBirthDate(e.target.value)}/></label><label>الجامعة <input value={university} onChange={e=>setUniversity(e.target.value)} placeholder="اسم الجامعة"/></label><label>رقم الهاتف <input required type="tel" dir="ltr" autoComplete="tel" value={contact} onChange={e=>setContact(e.target.value)}/></label><label>الدولة <input required autoComplete="country-name" value={profileCountry} onChange={e=>setProfileCountry(e.target.value)} placeholder="مثال: السودان"/></label><label>المدينة <input required autoComplete="address-level2" value={profileCity} onChange={e=>setProfileCity(e.target.value)} placeholder="مثال: الخرطوم"/></label><label className="profile-bio-input">الوصف / نبذة شخصية <textarea rows={5} maxLength={500} value={about} onChange={e=>setAbout(e.target.value)} placeholder="اكتبي نبذة قصيرة عنك..."/></label></div><button type="submit" disabled={saving} className="save-profile">{saving?'جارٍ الحفظ...':'حفظ التغييرات'}</button></form></section>}</section>
 <section className="card profile-password-panel" aria-label="إعدادات أمان الحساب" style={{overflow:'hidden',borderRadius:20}}>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:18,flexWrap:'wrap',padding:'8px 2px'}}>
   <div style={{display:'flex',alignItems:'center',gap:14,flex:'1 1 240px'}}>
    <span style={{display:'inline-flex',alignItems:'center',justifyContent:'center',width:52,height:52,borderRadius:16,background:'rgba(29,124,82,.10)',color:'var(--primary, #18764e)',flexShrink:0}}><LockKeyhole size={24}/></span>
    <div><span className="section-kicker">الخصوصية والأمان</span><h2 style={{margin:'3px 0 4px',fontSize:'1.16rem'}}>كلمة مرور الحساب</h2><p style={{margin:0,opacity:.7,fontSize:'.9rem'}}>غيّري كلمة مرور الدخول للحفاظ على أمان حسابك.</p></div>
   </div>
   <button type="button" disabled={profilePasswordSaving} aria-expanded={changePasswordOpen} aria-controls="nabt-change-password-form" onClick={()=>{setChangePasswordOpen(v=>!v);setProfilePasswordMessage('');setCurrentProfilePassword('');setNextProfilePassword('');setConfirmProfilePassword('');}} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',gap:9,padding:'12px 18px',borderRadius:12,border:'1px solid rgba(28,125,82,.22)',background:changePasswordOpen?'transparent':'#19764d',color:changePasswordOpen?'inherit':'#fff',fontWeight:700,cursor:'pointer',minHeight:46,boxShadow:changePasswordOpen?'none':'0 4px 12px rgba(20,105,67,.15)',transition:'background .2s ease, box-shadow .2s ease'}}>
    {changePasswordOpen?<X size={17}/>:<LockKeyhole size={17}/>}<span>{changePasswordOpen?'إلغاء التغيير':'تغيير كلمة المرور'}</span>
   </button>
  </div>
  {changePasswordOpen&&<form id="nabt-change-password-form" onSubmit={changeProfilePassword} style={{borderTop:'1px solid var(--line, rgba(0,0,0,.08))',marginTop:18,paddingTop:20,display:'grid',gap:15,maxWidth:640}}>
   <label style={{display:'grid',gap:7,fontWeight:600}}>كلمة المرور الحالية<input type="password" required autoComplete="current-password" value={currentProfilePassword} onChange={e=>setCurrentProfilePassword(e.target.value)} placeholder="أدخلي كلمة المرور الحالية"/></label>
   <label style={{display:'grid',gap:7,fontWeight:600}}>كلمة المرور الجديدة<input type="password" required minLength={8} autoComplete="new-password" value={nextProfilePassword} onChange={e=>setNextProfilePassword(e.target.value)} placeholder="8 أحرف على الأقل"/></label>
   <label style={{display:'grid',gap:7,fontWeight:600}}>تأكيد كلمة المرور الجديدة<input type="password" required minLength={8} autoComplete="new-password" value={confirmProfilePassword} onChange={e=>setConfirmProfilePassword(e.target.value)} placeholder="أعيدي كتابة كلمة المرور الجديدة"/></label>
   <p style={{fontSize:'.85rem',opacity:.72,margin:0}}>استخدمي كلمة مرور قوية ومختلفة عن كلمة المرور الحالية.</p>
   <button type="submit" disabled={profilePasswordSaving} className="save-profile" style={{display:'inline-flex',gap:9,alignItems:'center',justifyContent:'center',width:'fit-content',minHeight:44,padding:'10px 22px',borderRadius:12}}><ShieldCheck size={18}/>{profilePasswordSaving?'جارٍ الحفظ...':'حفظ كلمة المرور الجديدة'}</button>
  </form>}
  {profilePasswordMessage&&<p className="auth-notice" role="status" style={{marginTop:14}}>{profilePasswordMessage}</p>}
 </section></>}{view==='statistics'&&director&&<section id="statistics" className="card stats-dashboard"><div className="section-head"><div><span className="section-kicker">لوحة المديرة</span><h2>إحصائيات نبت</h2><p>متابعة حضور الجلسات ومقارنة الأيام والأسابيع والشهور.</p></div></div><div className="stats-cards">{(['nabt1','nabt2'] as const).map(group=>{const m=groupMetrics(group);return <div className="stats-metric" key={group}><span>{nabtGroupLabel(group)}</span><strong>{m.members} عضوات</strong><span>متوسط الحضور والتعويض: {m.average===null?'—':m.average+'%'}</span><span>حضور {m.attended} · تعويض {m.compensated} · طلبات {m.pending}</span></div>})}</div>{statsLoading&&<p>جارٍ تحميل الإحصائيات...</p>}{statsError&&<p role="alert">{statsError}</p>}{attendanceStats&&<><div className="stats-cards">{([{title:'عدد الجلسات',value:attendanceStats.sessions_total},{title:'الجلسات المنتهية',value:attendanceStats.sessions_ended},{title:'إجمالي العضوات النشطات',value:attendanceStats.members_total},{title:'عدد التعويضات',value:attendanceStats.compensations_total}] as const).map(card=><div className="stats-metric" key={card.title}><span>{card.title}</span><strong>{Number(card.value).toLocaleString('ar')}</strong></div>)}</div><div className="stats-chart-wrap"><div className="stats-chart-header"><h3>مخطط حضور الجلسات</h3><div className="stats-period-switch" aria-label="عرض الحضور حسب الفترة">{([{id:'days',label:'الأيام'},{id:'weeks',label:'الأسابيع'},{id:'months',label:'الشهور'}] as const).map(option=><button key={option.id} type="button" className={attendancePeriod===option.id?'selected':''} aria-pressed={attendancePeriod===option.id} onClick={()=>setAttendancePeriod(option.id)}>{option.label}</button>)}</div></div>{(()=>{const daily=attendanceStats.daily;const now=today();const startOfWeek=(date:string)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+1)%7));return d.toISOString().slice(0,10)};const keyOf=(date:string)=>attendancePeriod==='days'?date:attendancePeriod==='weeks'?startOfWeek(date):date.slice(0,7);const selectedKey=keyOf(now);const buckets=new Map<string,number>();for(const d of daily)buckets.set(keyOf(d.date),(buckets.get(keyOf(d.date))||0)+d.attendance);const count=attendancePeriod==='days'?7:attendancePeriod==='weeks'?8:12;const periods=Array.from({length:count},(_,i)=>{const d=new Date(now+'T12:00:00Z');if(attendancePeriod==='days')d.setUTCDate(d.getUTCDate()-(count-i-1));if(attendancePeriod==='weeks')d.setUTCDate(d.getUTCDate()-7*(count-i-1));if(attendancePeriod==='months')d.setUTCMonth(d.getUTCMonth()-(count-i-1));const date=d.toISOString().slice(0,10);const k=keyOf(date);const label=attendancePeriod==='days'?new Intl.DateTimeFormat('ar',{weekday:'short',day:'numeric'}).format(d):attendancePeriod==='weeks'?'أسبوع '+k.slice(5):new Intl.DateTimeFormat('ar',{month:'short',year:'2-digit'}).format(d);return {key:k,label,value:buckets.get(k)||0};});const max=Math.max(1,...periods.map(p=>p.value));const biggest=Math.max(...periods.map(p=>p.value));const smallest=Math.min(...periods.map(p=>p.value));const highest=periods.find(p=>p.value===biggest);const lowest=periods.find(p=>p.value===smallest);return <><div key={attendancePeriod} className="attendance-columns" role="img" aria-label="أعمدة إحصائيات الحضور بحسب الفترة المحددة">{periods.map((p,index)=><div className="attendance-column" key={p.key} title={p.label+': '+p.value+' حضور'}><span className="attendance-column-value" style={{animationDelay:(300+index*55)+'ms'}}>{p.value}</span><div className="attendance-column-track"><span className="attendance-column-fill" style={{animationDelay:(index*55)+'ms',height:(p.value?Math.max(5,p.value/max*100):0)+'%'}}/></div><small>{p.label}</small></div>)}</div><div className="attendance-extremes"><div><span>أكثر حضور</span><strong>{highest?.label||'—'}</strong><small>{biggest} تسجيل حضور</small></div><div><span>أقل حضور</span><strong>{lowest?.label||'—'}</strong><small>{smallest} تسجيل حضور</small></div></div><p className="stats-note">الأيام: آخر 7 أيام. الأسابيع: آخر 8 أسابيع (تبدأ السبت). الشهور: آخر 12 شهرًا. يُحسب الحضور بتاريخ الجلسة، ولا تدخل التعويضات ضمنه.</p></>})()}</div></>}{siteStats&&<div className="stats-visitor-foot"><h3>زيارات المنصة</h3><div className="stats-visitor-grid">{([{title:'إجمالي الزيارات',value:siteStats.visits_total},{title:'إجمالي الزوار',value:siteStats.visitors_total},{title:'زيارات اليوم',value:siteStats.visits_today},{title:'زوار اليوم',value:siteStats.visitors_today}] as const).map(v=><div key={v.title}><small>{v.title}</small><strong>{v.value.toLocaleString('ar')}</strong></div>)}</div><p className="stats-note">يبدأ تتبع الزيارات من وقت تفعيل الميزة. يُحسب الزائر الفريد حسب المتصفح والجهاز.</p></div>}</section>}{view==='admin'&&staff&&<section id="admin" className="card admin-view"><div className="section-head"><div><span className="section-kicker">الإدارة العامة</span><h2>لوحة الإدارة</h2></div></div><p>نظرة شاملة على العضوات والأعضاء والجلسات والكتب.</p><div className="admin-tabs" role="tablist" aria-label="أقسام الإدارة"><button type="button" className={adminTab==='sessions'?'selected':''} onClick={()=>setAdminTab('sessions')}><CalendarCheck2 size={18}/> إدارة الجلسات</button>{staff&&<button type="button" className={adminTab==='books'?'selected':''} onClick={()=>setAdminTab('books')}><BookOpen size={18}/> إدارة الكتب</button>}{staff&&<button type="button" className={adminTab==='videos'?'selected':''} onClick={()=>setAdminTab('videos')}><Video size={18}/> إدارة المرئيات</button>}{staff&&<button type="button" className={adminTab==='members'?'selected':''} onClick={()=>setAdminTab('members')}><UsersRound size={18}/> إدارة الأعضاء</button>}{director&&<button type="button" className={adminTab==='audit'?'selected':''} onClick={()=>setAdminTab('audit')}><History size={18}/> سجل العمليات</button>}{staff&&<button type="button" onClick={()=>{setView('about-us');window.location.hash='about-us';}}><Leaf size={18}/> من نحن</button>}{staff&&<button type="button" className={adminTab==='thamarat'?'selected':''} onClick={()=>setAdminTab('thamarat')}><Sprout size={18}/> إدارة الثمرات</button>}{director&&<button type="button" className={adminTab==='system'?'selected':''} onClick={()=>setAdminTab('system')}><ShieldCheck size={18}/> النظام</button>}</div>{staff&&adminTab==='videos'&&<section className="resources-admin-video"><div className="section-head"><div><span className="section-kicker">مختارات للمشاهدة</span><h2>إدارة مرئيات المصادر</h2><p>أضيفي رابط يوتيوب وعنوانًا ووصفًا، وستظهر صورة الغلاف تلقائيًا.</p></div></div>
<div className="nabt-admin-switch"><button type="button" className={videoManageMode==='browse'?'active':''} onClick={()=>setVideoManageMode('browse')}>إدارة الموجود</button><button type="button" className={videoManageMode==='add-video'?'active':''} onClick={()=>{resetVideoEditor();setVideoSeriesChoice(videoManageSeries==='standalone'?'':videoManageSeries);setVideoManageMode('add-video')}}>+ إضافة فيديو</button><button type="button" className={videoManageMode==='add-series'?'active':''} onClick={()=>{setEditingSeriesId(null);setSeriesTitle('');setSeriesDescription('');setSeriesTargetGroups(profile?.role==='director'?['nabt1']:staffGroups);setVideoManageMode('add-series')}}>+ إضافة سلسلة</button></div>
 {videoManageMode==='browse'&&<div className="nabt-admin-filter"><label>السلسلة التعليمية<select value={videoManageSeries} onChange={e=>setVideoManageSeries(e.target.value)}><option value="">كل السلاسل</option><option value="standalone">الفيديوهات المستقلة</option>{videoSeries.map(series=><option key={series.id} value={series.id}>{series.title}</option>)}</select></label><label>بحث داخل المحتوى<input type="search" placeholder="ابحثي باسم المحاضرة..." value={videoAdminSearch} onChange={e=>setVideoAdminSearch(e.target.value)}/></label></div>}
 {(videoManageMode==='browse'||videoManageMode==='add-series'||videoManageMode==='edit-series')&&<section className="resources-series-admin"><div className="section-head"><div><h3>إدارة سلاسل المرئيات</h3><p>أنشئي سلسلة أولًا، ثم اربطي الفيديوهات بها وحددي ترتيب الحلقات.</p></div></div>{videoManageMode!=='browse'&&<form className="resources-series-form" id="series-editor" onSubmit={e=>void saveSeries(e)}>{director&&<label className="resources-publish-check"><input type="checkbox" checked={seriesDirectorOnly} onChange={e=>setSeriesDirectorOnly(e.target.checked)}/> <LockKeyhole size={15}/> لي أنا فقط (السوبر أدمن) — لا تظهر هذه السلسلة أو حلقاتها لأي حساب آخر</label>}{!seriesDirectorOnly&&<GroupScopeEditor label="تظهر السلسلة لـ" value={seriesTargetGroups} onChange={setSeriesTargetGroups} allowed={staffGroups} allowEmpty={director}/>}
<label>عنوان السلسلة<input required minLength={3} maxLength={160} value={seriesTitle} onChange={e=>setSeriesTitle(e.target.value)} placeholder="مثال: سلسلة تدبر سورة النبأ"/></label><label>وصف السلسلة<textarea rows={3} maxLength={1200} value={seriesDescription} onChange={e=>setSeriesDescription(e.target.value)} placeholder="نبذة قصيرة عن السلسلة..."/></label><label className="resources-publish-check"><input type="checkbox" checked={seriesPublished} onChange={e=>setSeriesPublished(e.target.checked)}/> السلسلة منشورة</label><div className="resources-series-admin-buttons">{editingSeriesId&&<button type="button" className="resources-neutral" onClick={()=>{setEditingSeriesId(null);setSeriesTitle('');setSeriesDescription('');setSeriesPublished(true);}}>إلغاء</button>}<button type="submit" disabled={saving||seriesTitle.trim().length<3}>{editingSeriesId?'حفظ السلسلة':'إضافة سلسلة'}</button></div></form>}{videoManageMode==='browse'&&<div className="resources-series-admin-list">{videoSeries.map(series=><article key={series.id}><div><strong>{series.title}</strong><small>{resourceVideos.filter(v=>v.series_id===series.id).length} فيديو · {series.director_only?'🔒 خاصة بي فقط':series.admin_only?'🔒 للإدارة فقط':series.published?'منشورة':'مخفية'}</small></div><div><button type="button" onClick={()=>editSeries(series)}><Pencil size={14}/> تعديل</button><button type="button" disabled={saving} onClick={()=>void removeSeries(series)}><Trash2 size={14}/> حذف</button></div></article>)}</div>}</section>}{(videoManageMode==='add-video'||videoManageMode==='edit-video')&&<form id="video-resource-editor" className="resources-video-form" onSubmit={e=>void saveVideo(e)}>
{editingVideoId&&<div className="resources-edit-banner"><Pencil size={16}/> أنتِ الآن تعدلين فيديو موجودًا</div>}
<label>رابط فيديو YouTube أو Google Drive<input dir="ltr" type="url" required value={videoUrl} onChange={e=>setVideoUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=... أو https://drive.google.com/file/d/..."/></label>
<label>العنوان الذي يظهر للعضوات<input required minLength={3} maxLength={160} value={videoTitle} onChange={e=>setVideoTitle(e.target.value)} placeholder="مثال: شاهدي هذا قبل جلسة السبت"/></label>
{videoSeries.find(series=>series.id===videoSeriesChoice)?.director_only?<p className="nabt-private-series-note"><LockKeyhole size={16}/> هذه المرئية خاصة بالسوبر أدمن لأنها مرتبطة بسلسلة خاصة.</p>:<GroupScopeEditor label="تظهر المرئية لـ" value={videoTargetGroups} onChange={setVideoTargetGroups} allowed={staffGroups} allowEmpty={director}/>}
<label>تصنيف الفيديو<input maxLength={60} value={videoCategory} onChange={e=>setVideoCategory(e.target.value)} placeholder="التفسير، السيرة، التزكية..."/></label>
<label>السلسلة (اختياري)<select value={videoSeriesChoice} onChange={e=>setVideoSeriesChoice(e.target.value)}><option value="">فيديو مستقل</option>{videoSeries.map(series=><option key={series.id} value={series.id}>{series.title}</option>)}</select></label>{!videoSeriesChoice&&<label className="resources-publish-check"><input type="checkbox" checked={videoAdminOnly} onChange={e=>setVideoAdminOnly(e.target.checked)}/> <LockKeyhole size={15}/> مرئية خاصة بالإدارة — تظهر في قسم المرئيات الخاصة فقط</label>}<label>ترتيب الحلقة داخل السلسلة<input type="number" min={-9999} max={9999} value={videoSort} onChange={e=>setVideoSort(Number(e.target.value)||0)}/></label>
<label className="resources-video-wide">وصف أو كابشن للفيديو<textarea rows={4} maxLength={1200} value={videoDescription} onChange={e=>setVideoDescription(e.target.value)} placeholder="لماذا اخترنا هذا الفيديو؟ وما الذي يمكن أن نستفيده منه؟"/></label>
{(youtubeVideoId(videoUrl)||driveVideoId(videoUrl))&&<div className="resources-video-preview"><img src={youtubeVideoId(videoUrl)?'https://i.ytimg.com/vi/'+youtubeVideoId(videoUrl)+'/hqdefault.jpg':'https://drive.google.com/thumbnail?id='+driveVideoId(videoUrl)+'&sz=w640'} alt="معاينة غلاف الفيديو"/></div>}
<label className="resources-publish-check"><input type="checkbox" checked={videoPublished} onChange={e=>setVideoPublished(e.target.checked)}/> نشر الفيديو للعضوات</label>
<div className="resources-video-actions">{editingVideoId&&<button type="button" className="resources-neutral" onClick={resetVideoEditor}>إلغاء التعديل</button>}<button type="submit" disabled={saving||!(youtubeVideoId(videoUrl)||driveVideoId(videoUrl))||videoTitle.trim().length<3}>{saving?'جارٍ الحفظ...':editingVideoId?'حفظ تعديلات الفيديو':'إضافة الفيديو'}</button></div>
</form>}{videoManageMode==='browse'&&<><h3 className="resources-admin-subtitle">الفيديوهات ({resourceVideos.filter(v=>(!videoManageSeries||(videoManageSeries==='standalone'?!v.series_id:v.series_id===videoManageSeries))&&matchSearch(videoAdminSearch,v.title,v.category)).length})</h3><div className="resources-admin-video-list">{resourceVideos.filter(v=>(!videoManageSeries||(videoManageSeries==='standalone'?!v.series_id:v.series_id===videoManageSeries))&&matchSearch(videoAdminSearch,v.title,v.category)).sort((a,b)=>(a.series_id||'').localeCompare(b.series_id||'')||a.sort_order-b.sort_order).map(video=><article key={video.id} className="resources-admin-video-row"><img src={videoThumbnail(video)} alt=""/><div><strong>{video.title}</strong><small>{video.category} · {video.access_status==='locked'?'مقفول':video.access_status==='hidden'?'مخفي':'متاح'} · {video.series_id?videoSeries.find(s=>s.id===video.series_id)?.title||'سلسلة':'مستقل'}</small></div><div className="resources-admin-video-controls"><button type="button" disabled={saving} onClick={()=>editVideo(video)}><Pencil size={14}/> تعديل</button>{director&&<select aria-label={'إتاحة '+video.title} disabled={saving} value={video.access_status} onChange={e=>void setLectureAccess(video,e.target.value as 'available'|'locked'|'hidden')}><option value="available">🔓 مفتوحة</option><option value="locked">🔒 مقفولة</option><option value="hidden">👁 مخفية</option></select>}<button type="button" disabled={saving} onClick={()=>void manageVideo(video,'toggle')}>{video.is_published?'إخفاء':'نشر'}</button><button type="button" className="resources-delete" disabled={saving} onClick={()=>void manageVideo(video,'delete')}><Trash2 size={14}/> حذف</button></div></article>)}{!resourceVideos.length&&<p>لم تتم إضافة مرئيات بعد.</p>}</div></>}<section className="resources-watch-admin-report"><h3>تقرير تقدم العضوات في المرئيات</h3><p>«مكتمل بإقرار» يعني أن العضوة أكدت المشاهدة بنفسها، وليس تحققًا آليًا من يوتيوب.</p><div className="resources-report-table"><table><thead><tr><th>العضوة</th><th>الفيديو</th><th>المشاهدة المسجلة</th><th>الحالة</th></tr></thead><tbody>{videoProgress.map(progress=>{const member=members.find(m=>m.id===progress.member_id),video=resourceVideos.find(v=>v.id===progress.video_id);return <tr key={progress.member_id+'-'+progress.video_id}><td>{member?.full_name||'عضوة'}</td><td>{video?.title||'فيديو محذوف'}</td><td>{progress.duration_seconds?Math.round(Math.min(100,progress.max_watched_seconds/progress.duration_seconds*100))+'%':'—'}</td><td>{progress.completed?'مكتمل بإقرار العضوة':progress.position_seconds>0?'قيد المشاهدة':'لم يبدأ'}</td></tr>})}</tbody></table>{!videoProgress.length&&<p>لا توجد بيانات مشاهدة بعد.</p>}</div></section></section>}{staff&&adminTab==='thamarat'&&<section className="thamarat-admin"><div className="section-head"><div><span className="section-kicker">نشر الفوائد</span><h2>إدارة ثمرات نَبْت</h2><p>انشري فائدة مستقلة، وانسبيها إلى صاحبتها عند الحاجة، أو عدّلي أي ثمرة منشورة.</p></div></div><form id="thamarat-editor" className="thamarat-editor" onSubmit={e=>void saveThamaratPost(e)}>{editingThamaratId&&<div className="thamarat-edit-banner"><Pencil size={18}/> تعديل منشور موجود — لن يتغير سجل التعويض الأصلي</div>}
 <label>عنوان الفائدة<input required minLength={3} maxLength={160} value={thamaratTitle} onChange={e=>setThamaratTitle(e.target.value)} placeholder="مثال: وقفة تربوية من سورة الكهف"/></label><label>اسم صاحبة الفائدة (اختياري){editingThamaratId&&thamaratPosts.find(p=>p.id===editingThamaratId)?.source_type==='compensation'?<span className="thamarat-form-note">تعويض من عضوة؛ لا يمكن تغيير اسم صاحبته.</span>:<><div className="thamarat-member-picker"><input type="search" autoComplete="off" role="combobox" aria-expanded={thamaratMemberSuggestionsOpen} aria-controls="thamarat-member-options" aria-autocomplete="list" value={thamaratCreditedName} maxLength={120} onFocus={()=>setThamaratMemberSuggestionsOpen(true)} onChange={e=>{setThamaratCreditedName(e.target.value);setThamaratCreditedMemberId(null);setThamaratMemberSuggestionsOpen(true);}} placeholder="ابحثي بالاسم واختاري عضوة من القائمة"/>{thamaratCreditedMemberId&&<span className="thamarat-member-picked"><CheckCircle2 size={15}/> تم اختيار عضوة مسجلة</span>}{thamaratMemberSuggestionsOpen&&<div id="thamarat-member-options" className="thamarat-member-options" role="listbox">{members.filter(m=>matchSearch(thamaratCreditedName,m.full_name)).slice(0,35).map(m=><button type="button" role="option" aria-selected={thamaratCreditedMemberId===m.id} key={m.id} onClick={()=>{setThamaratCreditedName(m.full_name);setThamaratCreditedMemberId(m.id);setThamaratMemberSuggestionsOpen(false);}}><span className="thamarat-member-avatar">{m.full_name?.trim().slice(0,1)||'ن'}</span><span>{m.full_name}</span>{thamaratCreditedMemberId===m.id&&<CheckCircle2 size={16}/>}</button>)}{!members.some(m=>matchSearch(thamaratCreditedName,m.full_name))&&<p>ما لقينا عضوة بهذا الاسم.</p>}</div>}</div><small className="thamarat-form-note">اختاري من الحسابات المسجّلة. سيظهر اسم العضوة بصفتها صاحبة الفائدة، بينما يظل سجل النشر مربوطًا بحساب الإدارة. ويمكن ترك الحقل فارغًا للنشر باسم الإدارة.</small></>}</label><label>الجلسة (اختياري)<select value={thamaratSession} disabled={Boolean(editingThamaratId)} onChange={e=>setThamaratSession(e.target.value)}><option value="">فائدة عامة غير مرتبطة بجلسة</option>{sessions.map(x=><option key={x.id} value={x.id}>{x.study_type} · {x.session_date}</option>)}</select></label><label className="thamarat-editor-body">محتوى الفائدة<textarea rows={7} minLength={40} maxLength={5000} required value={thamaratBody} onChange={e=>setThamaratBody(e.target.value)} placeholder="اكتبي الفائدة أو الملخص العلمي، ويفضل ذكر المرجع..."/></label><div className="thamarat-editor-foot"><small>{thamaratBody.trim().length} حرف · الحد الأدنى 40</small>{editingThamaratId&&<button type="button" className="thamarat-cancel-edit" onClick={cancelEditThamarat}>إلغاء التعديل</button>}<button type="submit" disabled={saving||thamaratBody.trim().length<40||thamaratTitle.trim().length<3}><Sprout size={17}/> {saving?'جارٍ الحفظ...':editingThamaratId?'حفظ التعديلات':'نشر ثمرة جديدة'}</button></div></form><h3 className="thamarat-admin-heading">المنشورات الحالية · {thamaratPosts.length}</h3><div className="thamarat-admin-list">{thamaratPosts.map(post=><article key={post.id} className="thamarat-admin-item"><div><strong>{post.title}</strong><small>{post.credited_name||post.author_name||'عضوة نبت'} · {post.source_type==='compensation'?'تعويض منشور':'فائدة إدارية'} · {post.status==='hidden'?'مخفي':'منشور'}</small></div><div className="thamarat-admin-actions"><button type="button" className="thamarat-edit-action" disabled={saving} onClick={()=>startEditThamarat(post)}><Pencil size={14}/> تعديل</button><button type="button" disabled={saving} onClick={()=>void manageThamaratPost(post.id,post.status==='hidden'?'published':'hidden')}>{post.status==='hidden'?'إظهار':'إخفاء'}</button><button type="button" className="thamarat-remove" disabled={saving} onClick={()=>void manageThamaratPost(post.id,'delete')}><Trash2 size={14}/> حذف</button></div></article>)}{!thamaratPosts.length&&<p>لا توجد ثمرات منشورة بعد.</p>}</div></section>}{director&&adminTab==='audit'&&<section className="user-management">
 <div className="section-head"><div><span className="section-kicker">الحوكمة والمتابعة</span><h2>سجل العمليات الإدارية</h2><p>آخر 150 إجراء متعلق بطلبات التسجيل وتغيير صلاحيات الحسابات وإعادة إرسال الدعوات.</p></div><button type="button" className="action-neutral" onClick={()=>void loadAudit()} disabled={auditLoading}>{auditLoading?'جارٍ التحديث':'تحديث السجل'}</button></div>
 <div className="user-list">
 {auditEvents.map(event=><article className="user-entry" key={event.id}><div className="user-card-top"><div className="user-entry-name">
 <strong>{event.action==='application_approved'?'قبول طلب انضمام':event.action==='application_rejected'?'رفض طلب انضمام':event.action==='invitation_resent'?'إعادة إرسال دعوة':event.action==='account_updated'?'تعديل صلاحيات حساب':event.action}</strong>
 <small>{event.target_name||'بدون اسم'} · {nabtGroupLabel(event.nabt_group)} · {new Date(event.created_at).toLocaleString('ar-SD')}</small>
 </div></div></article>)}
 {!auditEvents.length&&!auditLoading&&<p>لا توجد عمليات مسجلة بعد.</p>}
 </div></section>}
{staff&&adminTab==='members'&&<section className="user-management">
 <div className="section-head"><div><span className="section-kicker">طلبات التسجيل والعضوات</span><h2>إدارة حسابات نبت</h2></div></div>
 <div className="users-overview">
  <span>طلبات بانتظار الموافقة <strong>{registrationRequests.length}</strong></span>
  <span>الحسابات المعتمدة <strong>{members.length}</strong></span>
  <span>نشطة <strong>{members.filter(m=>m.active!==false).length}</strong></span>
  <span>معطلة <strong>{members.filter(m=>m.active===false).length}</strong></span>
 </div>

 <div className="section-head"><div><h3>المجموعات</h3><p>متابعة العضوات والحضور والتعويض لكل مجموعة على حدة.</p></div></div>
 <div className="users-overview">
 {(['nabt1','nabt2'] as const).map(group=>{const stats=groupMetrics(group);return <div key={group} className="stats-metric">
  <strong>{nabtGroupLabel(group)}</strong>
  <span>عضوات نشطات: <b>{stats.members}</b> · طلبات معلقة: <b>{stats.pending}</b></span>
  <span>حضور: <b>{stats.attended}</b> · تعويض: <b>{stats.compensated}</b></span>
  <span>متوسط الالتزام: <b>{stats.average===null?'—':stats.average+'%'}</b></span>
 </div>})}
 </div>
 <div className="section-head"><div><h3>طلبات الانضمام الجديدة</h3><p>الطلبات لا تُضاف إلى قائمة العضوات إلا بعد قبولها. الرفض يحذف الطلب دون إنشاء حساب؛ القبول فقط ينشئ حساب العضوة.</p></div></div>
 <div className="user-list">
 {registrationRequests.map(m=><article className="user-entry" key={m.id}>
 <div className="user-card-top"><div className="user-monogram">{(m.full_name||'ن').trim().slice(0,1)}</div>
  <div className="user-entry-name"><strong>{m.full_name}</strong><small>طلب جديد · {nabtGroupLabel(m.nabt_group)}</small></div>
  <span className="user-state inactive">بانتظار القرار</span>
 </div>
 <div className="user-card-controls">
  <button type="button" disabled={saving} className="user-enable" onClick={()=>void processApplication(m,'approve')}><UserCheck size={16}/> قبول الطلب</button>
  <button type="button" disabled={saving} className="user-disable" onClick={()=>{if(window.confirm('رفض وحذف طلب انضمام '+m.full_name+'؟ يمكنها التقديم من جديد.'))void processApplication(m,'reject')}}><UserMinus size={16}/> رفض الطلب</button>
  <button type="button" className="user-details-btn" onClick={()=>setApplicationDetails(current=>current?.id===m.id?null:m)}><Eye size={16}/> {applicationDetails?.id===m.id?'إخفاء التفاصيل':'عرض التفاصيل'}</button>
 </div>
 {applicationDetails?.id===m.id&&<div className="member-detail-section"><h3>بيانات طلب الانضمام (لم يتم إنشاء حساب بعد)</h3><dl>
  <div><dt>البريد الإلكتروني</dt><dd dir="ltr">{m.email}</dd></div>
  <div><dt>الهاتف</dt><dd dir="ltr">{m.phone}</dd></div>
  <div><dt>المجموعة</dt><dd>{nabtGroupLabel(m.nabt_group)}</dd></div>
  <div><dt>تاريخ الميلاد</dt><dd>{m.birth_date}</dd></div>
  <div><dt>الدولة</dt><dd>{m.country}</dd></div>
  <div><dt>المدينة</dt><dd>{m.city}</dd></div>
 </dl></div>}
 </article>)}
 {!registrationRequests.length&&<p className="auth-hint">لا توجد طلبات انضمام معلقة حاليًا.</p>}
 </div>
 <div className="section-head"><div><h3>العضوات والحسابات المعتمدة</h3><p>هذه القائمة للحسابات المقبولة فقط.</p></div></div>
 <div className="admin-search"><label htmlFor="nabt-member-group-filter">تصفية حسب المجموعة</label>
 <select id="nabt-member-group-filter" value={adminGroupFilter} onChange={e=>setAdminGroupFilter(e.target.value as 'all'|'nabt1'|'nabt2'|'unassigned')}>
 <option value="all">جميع المجموعات</option><option value="nabt1">نبت 1</option><option value="nabt2">نبت 2</option><option value="unassigned">غير محددة</option></select></div>
 <div className="admin-search"><label htmlFor="nabt-member-search">البحث عن عضو</label><input id="nabt-member-search" type="search" value={adminMemberQuery} onChange={e=>setAdminMemberQuery(e.target.value)} placeholder="ابحثي بالاسم أو الصلاحية أو المجموعة..." /><span>{members.filter(m=>(adminGroupFilter==='all'||(adminGroupFilter==='unassigned'?!m.nabt_group:m.nabt_group===adminGroupFilter))&&matchSearch(adminMemberQuery,m.full_name,m.role,nabtGroupLabel(m.nabt_group),m.active===false?'غير نشط':'نشط')).length} نتيجة</span></div>
 <div className="user-list">
 {members.filter(m=>(adminGroupFilter==='all'||(adminGroupFilter==='unassigned'?!m.nabt_group:m.nabt_group===adminGroupFilter))&&matchSearch(adminMemberQuery,m.full_name,m.role,nabtGroupLabel(m.nabt_group),m.active===false?'غير نشط':'نشط')).map(m=><article className="user-entry" key={m.id}>
  <div className="user-card-top"><div className="user-monogram">{memberAvatars[m.id]?<img src={memberAvatars[m.id]} alt={"صورة "+(m.full_name||'المستخدم')} loading="lazy"/>:(m.full_name||'ن').trim().slice(0,1)}</div><div className="user-entry-name"><strong>{m.full_name||'مستخدم بدون اسم'}</strong><small>{m.role==='director'?'مديرة المنصة':m.role==='admin'?'مشرف':'عضو / عضوة'} · {nabtGroupLabel(m.nabt_group)}{m.role==='admin'?' · إشراف: '+scopeLabel(m.supervisor_groups||['nabt1']):''}{m.id===uid?' — حسابك الحالي':''}</small></div><span className={m.active===false?'user-state inactive':'user-state active'}>{m.active===false?'غير نشط':'نشط'}</span></div>
  <div className="member-engagement"><span className={"engagement-pill "+getEngagement(m.id).color}>{getEngagement(m.id).rate===null?'لا توجد جلسات منتهية':getEngagement(m.id).rate+'% حضور'}</span><small>{getEngagement(m.id).done} حضور · {getEngagement(m.id).compensated} تعويض · من {getEngagement(m.id).total} جلسة</small></div>
  <div className="user-card-controls">{director&&m.role!=='director'&&m.id!==uid&&<select aria-label={'تعديل مجموعة '+m.full_name} value={m.nabt_group||''} disabled={saving} onChange={e=>{const group=e.target.value as 'nabt1'|'nabt2';if(group==='nabt1'||group==='nabt2')setUserConfirm({user:m,changes:{nabt_group:group},message:'هل تريدين نقل '+(m.full_name||'هذه العضوة')+' إلى '+nabtGroupLabel(group)+'؟'});}}>
    <option value="">غير محددة</option><option value="nabt1">نبت 1</option><option value="nabt2">نبت 2</option>
   </select>}
   <button type="button" className="user-details-btn" onClick={()=>void openMemberDetails(m)}><Eye size={16}/> عرض التفاصيل</button>
  {director&&m.password_setup_required&&m.role==='member'&&<button type="button" disabled={saving} className="user-enable" onClick={()=>void resendMemberInvite(m)}><Bell size={16}/> إعادة إرسال دعوة الدخول</button>}
  {director&&m.role==='admin'&&m.id!==uid&&<label style={{display:'inline-flex',alignItems:'center',gap:8}}>
   <span>نطاق الإشراف</span>
   <select aria-label={'صلاحيات إشراف '+m.full_name} value={(m.supervisor_groups||['nabt1']).slice().sort().join(',')} disabled={saving} onChange={e=>{
    const groups=e.target.value.split(',').filter(Boolean);
    setUserConfirm({user:m,changes:{supervisor_groups:groups},message:'تحديد إشراف '+m.full_name+' على '+scopeLabel(groups)+'؟'});
   }}>
    <option value="nabt1">نبت 1 فقط</option>
    <option value="nabt2">نبت 2 فقط</option>
    <option value="nabt1,nabt2">نبت 1 ونبت 2</option>
   </select>
  </label>}{director&&m.role!=='director'&&m.id!==uid&&<button type="button" disabled={saving} className={m.role==='admin'?'user-revoke':'user-grant'} onClick={()=>setUserConfirm({user:m,changes:{role:m.role==='admin'?'member':'admin',supervisor_groups:m.role==='admin'?m.supervisor_groups||['nabt1']:[m.nabt_group||'nabt1']},message:m.role==='admin'?'هل أنتِ متأكدة من سحب صلاحية المشرف من '+(m.full_name||'هذا الحساب')+'؟':'هل أنتِ متأكدة من منح صلاحية المشرف إلى '+(m.full_name||'هذا الحساب')+'؟'})}>{m.role==='admin'?<UserMinus size={16}/>:<UserCheck size={16}/>} {m.role==='admin'?'سحب الإشراف':'منح الإشراف'}</button>}
  {director&&m.role!=='director'&&m.id!==uid&&<button type="button" disabled={saving} className={m.active===false?'user-enable':'user-disable'} onClick={()=>setUserConfirm({user:m,changes:{active:m.active===false},message:m.active===false?'هل أنتِ متأكدة من تفعيل حساب '+(m.full_name||'هذا المستخدم')+'؟':'هل أنتِ متأكدة من تعطيل حساب '+(m.full_name||'هذا المستخدم')+'؟'})}>{m.active===false?'تفعيل الحساب':'تعطيل الحساب'}</button>}
  {director&&m.role!=='director'&&m.id!==uid&&<button type="button" disabled={saving} className="user-delete-permanent" onClick={()=>{setDeleteMemberConfirm(m);setDeleteMemberName('');setNotice('');}}><Trash2 size={16}/> حذف الحساب نهائيًا</button>}
  </div>
 </article>)}
 </div>
 </section>}</section>}{((view==='admin'&&adminTab==='sessions')||view==='attendance')&&staff&&<div className="nabt-admin-switch"><button type="button" className={sessionManageMode==='browse'?'active':''} onClick={()=>setSessionManageMode('browse')}>الجلسات السابقة</button><button type="button" className={sessionManageMode==='create'?'active':''} onClick={()=>{setEditingSessionId(null);setSessionTargetGroups(profile?.role==='director'?['nabt1']:(profile?.supervisor_groups||['nabt1']));setSessionManageMode('create')}}>+ إضافة جلسة</button></div>}
 {((view==='admin'&&adminTab==='sessions')||view==='attendance')&&staff&&(sessionManageMode==='create'||sessionManageMode==='edit')&&<section id="record" className="card"><div className="section-head"><div><span className="section-kicker">جلسة جديدة</span><h2>إنشاء وإدارة الجلسات</h2></div></div><form onSubmit={saveAttendance}><div className="fields"><label>تاريخ الجلسة<input type="date" value={date} onChange={e=>setDate(e.target.value)} required/></label><label>وقت البداية<input type="time" required value={startTime} onChange={e=>setStartTime(e.target.value)}/></label><label>وقت النهاية<input type="time" required value={endTime} onChange={e=>setEndTime(e.target.value)}/></label><GroupScopeEditor label="الجلسة مخصصة لـ" value={sessionTargetGroups} onChange={setSessionTargetGroups} allowed={staffGroups}/>
<label>نوع الدراسة<input value={studyType} onChange={e=>setStudyType(e.target.value)} required/></label><label>الكتاب<select value={bookId} onChange={e=>setBookId(e.target.value)}><option value="">غير مرتبط بكتاب</option>{books.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}</select></label></div><div className="session-description-field"><div className="session-description-heading"><label htmlFor="session-description">وصف الجلسة وتعليماتها <span>اختياري</span></label><small>{sessionDescription.length} / 3000</small></div><p>اكتبي ملخص الموضوع أو ما ينبغي على الأعضاء معرفته قبل الجلسة.</p><textarea id="session-description" rows={5} maxLength={3000} value={sessionDescription} onChange={e=>setSessionDescription(e.target.value)} placeholder="مثال: قراءة الفصل الأول ومناقشة أهم الأفكار..." /></div><div className="editor-actions"><button disabled={saving}>{editingSessionId?'حفظ تعديلات الجلسة':'إضافة الجلسة'}</button>{editingSessionId&&<button type="button" className="action-neutral" onClick={()=>{setEditingSessionId(null);setSelected({});setSessionManageMode('browse');setNotice('');}}>إلغاء التعديل</button>}</div></form></section>}{((view==='admin'&&adminTab==='sessions')||view==='attendance')&&staff&&<section className="card attendance-export"><div className="section-head"><div><span className="section-kicker">سجل الحضور</span><h2>تصدير ملخص حضور الجلسات</h2><p>نزّلي ملف CSV بصف واحد لكل جلسة، يحتوي على وصفها وأسماء الحاضرات وعددهن. حددي فترة أو اتركيها فارغة لكل السنوات.</p></div></div><div className="attendance-export-fields"><label>من تاريخ<input type="date" value={exportFrom} onChange={e=>setExportFrom(e.target.value)}/></label><label>إلى تاريخ<input type="date" value={exportTo} onChange={e=>setExportTo(e.target.value)}/></label><button type="button" disabled={exportingAttendance} onClick={()=>void exportAttendanceCsv()}><BookMarked size={18}/>{exportingAttendance?'جارٍ تجهيز الملف...':'تصدير ملف CSV'}</button></div><small>يشمل التاريخ والوقت بتوقيت السودان ونوع الدراسة والكتاب ووصف الجلسة وأسماء الحاضرات وعددهن، بالإضافة إلى عدد التعويضات. لا يضم أسماء من عوّضن ضمن الحاضرات.</small></section>}{((view==='admin'&&adminTab==='sessions')||view==='attendance')&&staff&&sessionManageMode==='browse'&&<section id="history" className="card"><div className="section-head"><div><span className="section-kicker">الأرشيف</span><h2>الجلسات السابقة</h2></div></div>{sessions.length===0?<p>لم تُسجل أي جلسات بعد.</p>:<><div className="admin-search"><label htmlFor="nabt-session-search">البحث في الجلسات</label><input id="nabt-session-search" type="search" value={adminSessionQuery} onChange={e=>setAdminSessionQuery(e.target.value)} placeholder="ابحثي بالتاريخ أو النوع أو الكتاب أو الوصف..." /><span>{sessions.filter(s=>matchSearch(adminSessionQuery,s.session_date,s.study_type,s.description,books.find(b=>b.id===s.book_id)?.title)).length} نتيجة</span></div><div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>الوقت</th><th>نوع الدراسة</th><th>الكتاب</th><th>الوصف</th><th>حضرت</th><th>عوّضت</th>{staff&&<th>الإجراءات</th>}</tr></thead><tbody>{sessions.filter(s=>matchSearch(adminSessionQuery,s.session_date,s.study_type,s.description,books.find(b=>b.id===s.book_id)?.title)).map(s=>{const rows=responses.filter(a=>a.session_id===s.id);return <tr key={s.id}><td>{s.session_date}</td><td>{s.start_time&&s.end_time?s.start_time.slice(0,5)+' – '+s.end_time.slice(0,5):'لم يحدد'}</td><td>{s.study_type}</td><td>{books.find(b=>b.id===s.book_id)?.title||'—'}</td><td className="session-table-description">{s.description||'—'}</td><td>{rows.filter(a=>a.response==='attended').length}</td><td>{rows.filter(a=>a.response==='compensated').length}</td>{staff&&<td><div className="item-actions"><button className="action-edit" type="button" onClick={()=>openSessionEdit(s)}><Pencil size={15}/> تعديل</button><button className="action-delete" type="button" onClick={()=>setConfirmation({kind:'session',id:s.id,label:'الجلسة بتاريخ '+s.session_date})}><Trash2 size={15}/> حذف</button></div></td>}</tr>})}</tbody></table></div></>}</section>}{((view==='admin'&&adminTab==='sessions')||view==='attendance')&&staff&&<section className="card admin-compensations"><div className="section-head"><div><span className="section-kicker">متابعة المشاركة</span><h2>تعويضات الجلسات</h2><p>راجعي التعويضات المكتوبة واسم العضوة والجلسة المرتبطة بها.</p></div><span className="compensation-count">{responses.filter(r=>r.response==='compensated').length} تعويض</span></div><div className="admin-search"><label htmlFor="compensation-search">البحث في التعويضات</label><input id="compensation-search" type="search" value={compensationQuery} onChange={e=>setCompensationQuery(e.target.value)} placeholder="اسم العضوة أو تاريخ الجلسة أو موضوعها أو نص التعويض..." /></div><div className="compensation-list">{responses.filter(r=>r.response==='compensated').filter(r=>{const session=sessions.find(x=>x.id===r.session_id),member=members.find(x=>x.id===r.member_id);return matchSearch(compensationQuery,member?.full_name,session?.study_type,session?.session_date,session?.description,r.compensation_text,books.find(b=>b.id===session?.book_id)?.title)}).sort((a,b)=>(sessions.find(x=>x.id===b.session_id)?.session_date||'').localeCompare(sessions.find(x=>x.id===a.session_id)?.session_date||'')).map(r=>{const session=sessions.find(x=>x.id===r.session_id),member=members.find(x=>x.id===r.member_id),key=r.session_id+':'+r.member_id;return <article className="compensation-entry" key={key}><div className="compensation-entry-main"><div><strong>{member?.full_name||'عضوة غير متاحة'}</strong><small>{session?.study_type||'جلسة غير متاحة'} · {session?.session_date||'تاريخ غير متاح'}{session?.book_id?' · '+(books.find(b=>b.id===session.book_id)?.title||''):''}</small></div><button type="button" aria-expanded={expandedCompensation===key} onClick={()=>setExpandedCompensation(v=>v===key?null:key)}>{expandedCompensation===key?'إخفاء التعويض':'قراءة التعويض'}</button></div>{expandedCompensation===key&&<div className="compensation-detail-content"><div className="compensation-detail-section"><h4>وصف الجلسة</h4><p>{session?.description?.trim()||'لم يُضف وصف لهذه الجلسة.'}</p></div><div className="compensation-detail-section"><h4>تعويض العضوة</h4><p>{r.compensation_text||'لا يوجد نص محفوظ لهذا التعويض.'}</p></div></div>}</article>})}{responses.filter(r=>r.response==='compensated').filter(r=>{const session=sessions.find(x=>x.id===r.session_id),member=members.find(x=>x.id===r.member_id);return matchSearch(compensationQuery,member?.full_name,session?.study_type,session?.session_date,session?.description,r.compensation_text)}).length===0&&<p className="compensation-empty">لا توجد تعويضات مطابقة حاليًا.</p>}</div></section>}{(view==='books'||view==='series'||(staff&&(view==='manage-books'||(view==='admin'&&adminTab==='books'))))&&<section id="library" className="card">{view!=='series'&&<div className="section-head"><div><span className="section-kicker">كتب ومرئيات مختارة</span><h2>{view==='books'?'المصادر':'إدارة الكتب'}</h2></div></div>}{(view==='manage-books'||(view==='admin'&&adminTab==='books'))&&staff&&<form className="fields" onSubmit={addBook}><label>اسم الكتاب<input required value={bookTitle} onChange={e=>setBookTitle(e.target.value)}/></label><label>المؤلف<input value={bookAuthor} onChange={e=>setBookAuthor(e.target.value)}/></label><label>رابط ملف الكتاب في Google Drive<input required dir="ltr" type="url" placeholder="https://drive.google.com/..." value={bookLink} onChange={e=>setBookLink(e.target.value)}/></label><label>صورة الغلاف (اختياري)<input type="file" accept="image/*" onChange={e=>setBookCover(e.target.files?.[0]||null)}/></label><label>حالة الكتاب<select value={bookStatus} onChange={e=>setBookStatus(e.target.value)}><option value="planned">مخطط له</option><option value="in_progress">قيد الدراسة</option><option value="completed">مكتمل</option><option value="for_benefit">للفائدة</option></select></label><label className="book-description-field">وصف مختصر للكتاب<textarea rows={3} maxLength={600} value={bookDescription} onChange={e=>setBookDescription(e.target.value)} placeholder="نبذة بسيطة عن الكتاب وما يتناوله..."/></label><div className="editor-actions"><button disabled={saving}>{saving?"جارٍ الحفظ...":editingBookId?"حفظ التعديلات":"إضافة كتاب"}</button>{editingBookId&&<button className="action-neutral" type="button" onClick={cancelBookEdit}>إلغاء التعديل</button>}</div></form>}{view==='books'&&<div className="resources-tabs" role="tablist" aria-label="أقسام المصادر"><button role="tab" type="button" aria-selected={resourceTab==='books'} className={resourceTab==='books'?'active':''} onClick={()=>setResourceTab('books')}><BookOpen size={18}/> الكتب <span>{books.length}</span></button><button role="tab" type="button" aria-selected={resourceTab==='videos'} className={resourceTab==='videos'?'active':''} onClick={()=>setResourceTab('videos')}><Video size={18}/> المرئيات <span>{resourceVideos.filter(v=>v.is_published&&!v.admin_only&&(!v.series_id||!videoSeries.some(s=>s.id===v.series_id&&(s.admin_only||s.director_only)))).length}</span></button>{staff&&<button role="tab" type="button" aria-selected={resourceTab==='private-videos'} className={resourceTab==='private-videos'?'active':''} onClick={()=>setResourceTab('private-videos')}><LockKeyhole size={18}/> المرئيات الخاصة <span>{resourceVideos.filter(v=>v.is_published&&(v.admin_only||videoSeries.some(s=>s.id===v.series_id&&(s.admin_only||s.director_only)))).length}</span></button>}</div>}{(view!=='books'&&view!=='series'||view==='books'&&resourceTab==='books')&&<><div className="book-grid">{books.map(b=><article className="book" key={b.id}><div className="book-cover">{b.cover_url?<img src={b.cover_url} alt={"غلاف "+b.title} loading="lazy"/>:<BookOpen size={32}/>}</div><div className="book-card-status"><span className={'book-status status-'+b.status}>{statusLabel(b.status)}</span></div><h3 className="book-title">{b.title}</h3>{b.description&&<p className="book-description">{b.description}</p>}<p>{b.author||'المؤلف غير محدد'}</p>{b.source_url&&<a className="drive-link" href={b.source_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/> فتح الكتاب في Google Drive</a>}{(view==='manage-books'||(view==='admin'&&adminTab==='books'))&&staff&&<div className="item-actions"><button type="button" className="action-edit" onClick={()=>openBookEdit(b)}><Pencil size={15}/> تعديل</button><button type="button" className="action-delete" onClick={()=>setConfirmation({kind:'book',id:b.id,label:'كتاب '+b.title})}><Trash2 size={15}/> حذف</button></div>}</article>)}</div>{books.length===0&&<p>لم تتم إضافة كتب بعد.</p>}</>}{(view==='books'&&(resourceTab==='videos'||(staff&&resourceTab==='private-videos'))||view==='series')&&<div className="resources-video-section"><div className="resources-video-heading"><div><h3>{resourceTab==='private-videos'?'المرئيات الخاصة بالإدارة':'مرئيات مختارة لكِ'}</h3><p>شاهدي الفيديو داخل نَبْت، أو افتحيه مباشرة في يوتيوب أو Google Drive.</p></div><label><span className="sr-only">البحث في المرئيات</span><input type="search" placeholder="ابحثي عن فيديو..." value={videoSearch} onChange={e=>setVideoSearch(e.target.value)}/></label></div>{view==='series'&&openedSeries&&videoSeries.some(series=>series.id===openedSeries&&series.published)?(()=>{
 const series=videoSeries.find(x=>x.id===openedSeries)!;
 const episodes=seriesVideos(series.id),finished=episodes.filter(v=>ownVideoProgress(v.id)?.completed).length,percent=seriesPercent(series.id);
 return <section className="resources-course-page">
 <button type="button" className="resources-course-back" onClick={()=>{setOpenedSeries(null);setView('books');setResourceTab(series.admin_only||series.director_only?'private-videos':'videos');window.location.hash='books';}}><ArrowLeft size={17}/> العودة إلى جميع السلاسل</button>
 <div className="resources-course-hero">
  <div className="resources-course-identity"><div className="resources-course-photo">{(series.cover_youtube_id||episodes[0])?<img src={series.cover_youtube_id?'https://i.ytimg.com/vi/'+series.cover_youtube_id+'/hqdefault.jpg':videoThumbnail(episodes[0])} alt={'غلاف '+series.title}/>:<BookOpen size={42}/>}</div><div><span className="resources-course-eyebrow">سلسلة تعليمية · مرئيات نَبْت</span><h2>{series.title}</h2><p>{series.description||'مجموعة من الدروس المرئية المختارة للتعلّم خطوة بخطوة.'}</p><div className="resources-course-facts"><span><Video size={17}/>{episodes.length} دروس</span><span><CheckCircle2 size={17}/>{finished} مكتمل</span></div></div></div>
  <div className="resources-course-score"><div className="resources-course-ring" style={{background:'conic-gradient(#248653 '+percent+'%, var(--line) 0)'}}><strong>{percent}%</strong></div><small>إنجاز السلسلة</small></div>
 </div>
 <div className="resources-course-progress"><div><strong>تقدمك في السلسلة</strong><span>{finished} / {episodes.length} درس مكتمل</span></div><div className="resources-progress-track"><span style={{width:percent+'%'}}/></div></div>
 <div className="resources-course-lessons-title"><h3>الدروس</h3><small>اختاري الدرس لمشاهدته أو مواصلته من آخر موضع</small></div>
 <div className="resources-course-lessons">{episodes.map((video,index)=>{
 const p=ownVideoProgress(video.id),complete=Boolean(p?.completed),progress=watchedPercent(video.id);
 const locked=video.access_status!=='available'||!video.is_published;
 const contents=<>
  <span className="resources-course-number">{index+1}</span>
  <span className="resources-course-lesson-icon"><PlayCircle size={24}/></span>
  <span className="resources-course-lesson-main"><strong>{video.title}</strong>{!locked&&<small>{complete?'أتممت المشاهدة':p?.position_seconds?'استكملي من الدقيقة '+Math.floor(p.position_seconds/60):'درس مرئي · لم يبدأ'}</small>}{!locked&&!complete&&progress>0&&<span className="resources-course-lesson-track"><i style={{width:progress+'%'}}/></span>}</span>
  <span className="resources-course-lesson-progress">{locked?'':complete?'100%':progress?progress+'%':'—'}</span>
  <span className={'resources-course-lesson-status '+(locked?'locked':complete?'complete':'')} style={locked?{color:'#8b9692'}:undefined}>{locked?<LockKeyhole size={22} strokeWidth={1.9}/>:complete?<CheckCircle2 size={22}/>:<Circle size={21}/>}</span>
 </>;
 return locked?<div key={video.id} className="resources-course-lesson is-locked" aria-disabled="true" style={{cursor:'default'}}>{contents}</div>:<button type="button" key={video.id} className={'resources-course-lesson '+(complete?'is-complete':'')} onClick={()=>openLessonPage(video)}>{contents}</button>;
})}{episodes.length===0&&<div className="resources-video-empty">لا توجد دروس منشورة في هذه السلسلة بعد.</div>}</div>
 </section>
})():<div className="resources-series-feed"><h3>السلاسل التعليمية</h3><div className="resources-series-grid">{videoSeries.filter(series=>series.published&&(resourceTab==='private-videos'?staff&&(series.admin_only||series.director_only):!series.admin_only&&!series.director_only)).filter(series=>matchSearch(videoSearch,series.title,series.description)).map(series=>{const episodes=seriesVideos(series.id),finished=episodes.filter(v=>ownVideoProgress(v.id)?.completed).length,percent=seriesPercent(series.id);return <article className="resources-series-card" key={series.id}><button className="resources-series-cover" type="button" onClick={()=>openSeriesPage(series.id)}>{(series.cover_youtube_id||episodes[0])?<img src={series.cover_youtube_id?'https://i.ytimg.com/vi/'+series.cover_youtube_id+'/hqdefault.jpg':videoThumbnail(episodes[0])} alt={'غلاف '+series.title}/>:<div className="resources-course-placeholder"><BookOpen size={44}/></div>}<span>سلسلة تعليمية · {episodes.length} حلقات</span></button><div className="resources-series-copy"><h4>{series.title}</h4>{series.description&&<p>{series.description}</p>}<div className="resources-progress-meta"><strong>{finished} من {episodes.length} مكتملة</strong><b>{percent}%</b></div><div className="resources-progress-track"><span style={{width:percent+'%'}}/></div><button type="button" className="resources-series-expand" onClick={()=>openSeriesPage(series.id)}>عرض الدروس <ArrowLeft size={15}/></button></div></article>})}</div></div>}{view==='books'&&<><h3 className="resources-standalone-heading">فيديوهات مستقلة</h3><div className="resources-videos-grid">{resourceVideos.filter(v=>v.is_published&&!v.series_id&&(resourceTab==='private-videos'?staff&&v.admin_only:!v.admin_only)&&matchSearch(videoSearch,v.title,v.description,v.category)).map(video=><article className="resources-video-card" key={video.id}><button type="button" className="resources-video-cover" disabled={video.access_status!=='available'||!video.is_published} onClick={()=>openLessonPage(video)} aria-label={'مشاهدة '+video.title}><img loading="lazy" src={videoThumbnail(video)} alt={'غلاف '+video.title}/><span className="resources-play"><PlayCircle size={42}/></span></button><div className="resources-video-copy"><span className="resources-video-category">{video.category}</span><h3>{video.title}</h3>{ownVideoProgress(video.id)&&<div className="resources-inline-progress"><div className="resources-progress-track"><span style={{width:watchedPercent(video.id)+'%'}}/></div><small>{ownVideoProgress(video.id)?.completed?'تمت المشاهدة ✓':'تقدم المشاهدة '+watchedPercent(video.id)+'%'}</small></div>}{video.description&&<div className="resources-video-caption"><p id={'video-caption-'+video.id} className={expandedVideoDescriptions.includes(video.id)?'resources-video-description expanded':'resources-video-description'}>{video.description}</p>{video.description.length>110&&<button type="button" className="resources-caption-toggle" aria-expanded={expandedVideoDescriptions.includes(video.id)} aria-controls={'video-caption-'+video.id} onClick={()=>setExpandedVideoDescriptions(current=>current.includes(video.id)?current.filter(id=>id!==video.id):[...current,video.id])}>{expandedVideoDescriptions.includes(video.id)?'عرض أقل':'رؤية المزيد'} <ArrowLeft size={14}/></button>}</div>}<div className="resources-video-cta"><button type="button" onClick={()=>openLessonPage(video)}><PlayCircle size={16}/> مشاهدة</button>{!videoSeries.some(s=>s.id===video.series_id&&s.director_only)&&<button type="button" onClick={()=>shareVideo(video)}>مشاركة واتساب</button>}<a href={videoLink(video)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/> {videoProvider(video)==='drive'?'Google Drive':'يوتيوب'}</a></div></div></article>)}</div>{!resourceVideos.filter(v=>v.is_published&&!v.series_id&&(resourceTab==='private-videos'?staff&&v.admin_only:!v.admin_only)&&matchSearch(videoSearch,v.title,v.description,v.category)).length&&<div className="resources-video-empty"><Video size={34}/><p>{videoSearch?'ما لقينا فيديوهات مطابقة للبحث.':'لم تُضَف فيديوهات إلى المصادر حتى الآن.'}</p></div>}</>}</div>}</section>}{view==='admin'&&director&&adminTab==='system'&&<NabtAiSettings/>}{view==='admin'&&director&&adminTab==='system'&&<section className="card admin-system"><h2>إعدادات النظام</h2><p>نسخة تصدير من بيانات نبت: الأعضاء والكتب والجلسات والحضور والتعويضات. لا تشمل كلمات المرور أو إعدادات Supabase أو ملفات التخزين.</p><button type="button" onClick={()=>void exportSystemBackup()} disabled={saving}><BookMarked size={18}/> تنزيل نسخة بيانات JSON</button><small>احتفظي بالملف في مكان آمن؛ يحتوي على معلومات الأعضاء ومشاركاتهم. هذا تصدير بيانات وليس نسخة استعادة تلقائية لقاعدة البيانات.</small><div className="admin-notify-panel"><h3><Bell size={18}/> إرسال إشعار للجميع</h3><p>يظهر الإشعار للعضوات في جرس الإشعارات داخل نبت.</p><form onSubmit={e=>void sendAnnouncement(e)}><label>عنوان الإشعار<input required minLength={3} maxLength={120} value={notifyTitle} onChange={e=>setNotifyTitle(e.target.value)} placeholder="مثال: تذكير بموعد جلسة"/></label><label>نص الإشعار<textarea required minLength={3} maxLength={1500} rows={4} value={notifyBody} onChange={e=>setNotifyBody(e.target.value)} placeholder="اكتبي رسالة الإشعار هنا..."/></label><button disabled={sendingNotification} type="submit"><Bell size={17}/>{sendingNotification?'جارٍ الإرسال...':'إرسال الإشعار للجميع'}</button></form><small>تنبيه: إشعارات الجهاز تعمل حاليًا أثناء فتح المنصة في المتصفح. الإشعارات بالخلفية بعد إغلاق المنصة تحتاج تفعيل خدمة Web Push على الخادم.</small></div></section>}{view==='lesson'&&watchVideo&&(()=>{
 const series=watchVideo.series_id?videoSeries.find(x=>x.id===watchVideo.series_id):null;
 const episodes=series?seriesVideos(series.id):[];
 const episodeIndex=episodes.findIndex(v=>v.id===watchVideo.id);
 const progress=watchedPercent(watchVideo.id);
 const totalComplete=series?episodes.filter(v=>ownVideoProgress(v.id)?.completed).length:0;
 const overall=series?seriesPercent(series.id):0;
 const nextLesson=episodes[episodeIndex+1],prevLesson=episodes[episodeIndex-1];
 const openLesson=(video:ResourceVideo)=>openLessonPage(video);
 if(watchVideo.access_status!=='available'||!watchVideo.is_published)return null;
  return <div className="resources-watch-overlay resources-watch-page"><section role="region" aria-label={'مشاهدة '+watchVideo.title} className="resources-watch-dialog resources-lesson-dialog" onClick={e=>e.stopPropagation()}>
 <header className="resources-lesson-topbar"><button type="button" onClick={()=>leaveLessonPage(watchVideo.series_id)} aria-label="العودة للدروس"><ArrowLeft size={19}/><span>العودة إلى {series?'دروس السلسلة':'المرئيات'}</span></button>{series&&<div className="resources-lesson-course-stat"><strong>{series.title}</strong><span>{totalComplete} / {episodes.length} دروس · {overall}%</span><div className="resources-progress-track"><span style={{width:overall+'%'}}/></div></div>}<button type="button" className="resources-lesson-close" onClick={()=>leaveLessonPage(watchVideo.series_id)} aria-label="إغلاق"><X size={20}/></button></header>
 <div className="resources-lesson-heading"><span className="resources-course-eyebrow">{series?'الدرس '+(episodeIndex+1)+' من '+episodes.length:'فيديو مستقل'}</span><h2>{watchVideo.title}</h2></div>
 <div className="resources-lesson-player-shell">{videoProvider(watchVideo)==='drive'?<iframe key={watchVideo.id} src={'https://drive.google.com/file/d/'+driveVideoId(watchVideo.source_url!)+'/preview'} title={watchVideo.title} allow="autoplay; fullscreen" allowFullScreen style={{width:'100%',height:'100%',minHeight:320,border:0}}/>:watchVideo.youtube_id?<TrackedYouTubePlayer key={watchVideo.id} videoId={watchVideo.youtube_id} startSeconds={ownVideoProgress(watchVideo.id)?.position_seconds||0} onCheckpoint={(position,duration,watched)=>checkpointVideo(watchVideo.id,position,duration,watched)} onError={setWatchError}/>:<p>لا يوجد رابط فيديو صالح.</p>}</div>
 {watchError&&<p className="resources-watch-error" role="alert">{watchError}</p>}
 <div className="resources-lesson-navigation"><button type="button" disabled={!prevLesson} onClick={()=>prevLesson&&openLesson(prevLesson)}><ArrowLeft size={17}/> الدرس السابق</button><div><strong>{progress}%</strong><span>{ownVideoProgress(watchVideo.id)?.completed?'تمت المشاهدة':progress?'تقدم المشاهدة':'لم تبدأ المشاهدة'}</span></div><button type="button" disabled={!nextLesson} onClick={()=>nextLesson&&openLesson(nextLesson)}>الدرس التالي <ArrowLeft size={17}/></button></div>
 <div className="resources-lesson-details"><div className="resources-lesson-progress"><div className="resources-progress-track"><span style={{width:progress+'%'}}/></div><p>{ownVideoProgress(watchVideo.id)?.position_seconds?'آخر موضع محفوظ: '+Math.floor((ownVideoProgress(watchVideo.id)?.position_seconds||0)/60)+' دقيقة':'المشاهدة على يوتيوب تُحفظ تلقائيًا؛ فيديو Google Drive يمكن تحديد اكتماله يدويًا.'}</p></div><div className="resources-lesson-completion"><button type="button" onClick={()=>shareVideo(watchVideo)}>مشاركة واتساب</button><button type="button" disabled={saving} onClick={()=>void toggleVideoCompleted(watchVideo)}><CheckCircle2 size={19}/>{ownVideoProgress(watchVideo.id)?.completed?'إلغاء تمت المشاهدة':'أتممت المشاهدة'}</button><a href={videoLink(watchVideo)} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/> {videoProvider(watchVideo)==='drive'?'فتح في Google Drive':'مشاهدة على يوتيوب'}</a></div></div>
 <div className="resources-lesson-tabbar"><button type="button" className={watchInfoTab==='about'?'active':''} onClick={()=>setWatchInfoTab('about')}>عن الدرس</button><button type="button" className={watchInfoTab==='notes'?'active':''} onClick={()=>setWatchInfoTab('notes')}>متابعة التعلم</button></div>
 <div className="resources-lesson-tabcontent">{watchInfoTab==='about'?<><h3>عن هذا الدرس</h3><p>{watchVideo.description||'هذا الدرس من مرئيات نَبْت المختارة.'}</p></>:<><h3>سجل تقدمك</h3><p>الموضع المحفوظ: {Math.floor((ownVideoProgress(watchVideo.id)?.position_seconds||0)/60)} دقيقة · نسبة المشاهدة المسجلة: {ownVideoProgress(watchVideo.id)?.duration_seconds?Math.min(100,Math.round((ownVideoProgress(watchVideo.id)?.max_watched_seconds||0)/(ownVideoProgress(watchVideo.id)?.duration_seconds||1)*100)):0}%</p><p>{ownVideoProgress(watchVideo.id)?.completed?'أكملتِ هذا الدرس بإقرارك.':'يمكنكِ تأكيد إكمال الدرس، سواء شاهدتِه هنا أو على يوتيوب.'}</p></>}</div>
 </section></div>;
})()}{memberDetails&&director&&<div className="confirm-backdrop"><section className="member-details-dialog member-details-expanded" role="dialog" aria-modal="true" aria-labelledby="member-title">
<button className="details-close" type="button" aria-label="إغلاق" onClick={()=>{setMemberDetails(null);setMemberPrivateDetails(null);}}><X size={19}/></button>
<div className="member-details-avatar">{(memberPrivateDetails?.avatar_url||memberAvatars[memberDetails.id])?<img src={memberPrivateDetails?.avatar_url||memberAvatars[memberDetails.id]} alt="صورة الحساب"/>:(memberDetails.full_name||'ن').slice(0,1)}</div>
<h2 id="member-title">{memberDetails.full_name||'مستخدم نبت'}</h2>
<p className="member-details-subtitle">الملف الشخصي · معلومات خاصة بالمديرة</p>
{memberDetailsLoading&&<p role="status" className="member-details-status">جارٍ تحميل بيانات الملف الشخصي...</p>}
{memberDetailsError&&<p role="alert" className="member-details-error">تعذر تحميل تفاصيل الحساب: {memberDetailsError} <button type="button" onClick={()=>void openMemberDetails(memberDetails)}>إعادة المحاولة</button></p>}
{memberPrivateDetails&&<><div className="member-detail-section"><h3>البيانات الشخصية والتواصل</h3><dl>
<div><dt>البريد الإلكتروني</dt><dd dir="ltr">{memberPrivateDetails.email||'غير محدد'}</dd></div>
<div><dt>رقم الهاتف</dt><dd dir="ltr">{memberPrivateDetails.phone||'غير محدد'}</dd></div>
<div><dt>تاريخ الميلاد</dt><dd>{memberPrivateDetails.birth_date||'غير محدد'}</dd></div>
<div><dt>الدولة</dt><dd>{memberPrivateDetails.country||'غير محددة'}</dd></div>
<div><dt>المدينة</dt><dd>{memberPrivateDetails.city||'غير محددة'}</dd></div>
<div><dt>الجامعة</dt><dd>{memberPrivateDetails.university||'غير محددة'}</dd></div>
<div><dt>تاريخ الانضمام</dt><dd>{memberPrivateDetails.joined_at||'غير محدد'}</dd></div>
</dl></div>
<div className="member-detail-section"><h3>نبذة عن العضوة</h3><p className="member-detail-bio">{memberPrivateDetails.bio||'لم تتم إضافة نبذة شخصية بعد.'}</p></div></>}
<div className="member-detail-section"><h3>الحساب والمشاركة</h3><dl>
<div><dt>المجموعة</dt><dd>{nabtGroupLabel(memberPrivateDetails?.nabt_group??memberDetails.nabt_group)}</dd></div>
<div><dt>الصلاحية</dt><dd>{memberDetails.role==='director'?'مديرة':memberDetails.role==='admin'?'مشرف':'عضو / عضوة'}</dd></div>
<div><dt>حالة الحساب</dt><dd>{memberDetails.active===false?'معطل':'نشط'}</dd></div>
<div><dt>الجلسات المنتهية</dt><dd>{getEngagement(memberDetails.id).total}</dd></div>
<div><dt>مرات الحضور</dt><dd>{getEngagement(memberDetails.id).done}</dd></div>
<div><dt>مرات التعويض</dt><dd>{getEngagement(memberDetails.id).compensated}</dd></div>
<div><dt>نسبة الحضور والتعويض</dt><dd>{getEngagement(memberDetails.id).rate===null?'—':getEngagement(memberDetails.id).rate+'%'}</dd></div>
</dl></div>
<div className="member-detail-section"><h3>سجل الجلسات المنتهية</h3><div className="member-session-history">{sessions.filter(sessionEnded).sort((a,b)=>b.session_date.localeCompare(a.session_date)).map(x=>{const response=responses.find(t=>t.session_id===x.id&&t.member_id===memberDetails.id);return <div className="member-session-line" key={x.id}><span>{x.study_type} · {x.session_date}</span><strong>{response?.response==='attended'?'حضر':response?.response==='compensated'?'عوّض':'لم يسجل'}</strong></div>})}</div></div>
<button type="button" className="action-neutral member-details-dismiss" onClick={()=>{setMemberDetails(null);setMemberPrivateDetails(null);}}>إغلاق</button>
</section></div>}{deleteMemberConfirm&&<div className="confirm-backdrop"><section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-member-title" aria-describedby="delete-member-description"><div className="confirm-icon"><AlertTriangle size={24}/></div><h2 id="delete-member-title">حذف الحساب نهائيًا</h2><p id="delete-member-description">سيُحذف حساب <strong>{deleteMemberConfirm.full_name}</strong> من تسجيل الدخول وقائمة العضوات، مع سجل حضورها وتعويضاتها وصورتها الشخصية. لا يمكن استرجاع الحذف. ستبقى الجلسات والمواد المشتركة وبقية سجلات العضوات محفوظة.</p><label className="delete-member-verify-label">لتأكيد الحذف، اكتبي الاسم الكامل للحساب:<input dir="auto" autoComplete="off" value={deleteMemberName} onChange={e=>setDeleteMemberName(e.target.value)} placeholder={deleteMemberConfirm.full_name}/></label><div className="confirm-actions"><button type="button" className="action-neutral" disabled={saving} onClick={()=>{setDeleteMemberConfirm(null);setDeleteMemberName('');}}>إلغاء</button><button type="button" className="confirm-danger" disabled={saving||deleteMemberName.trim()!==(deleteMemberConfirm.full_name||'').trim()} onClick={()=>void deleteMemberPermanently()}>{saving?'جارٍ الحذف...':'حذف نهائي لا رجعة فيه'}</button></div></section></div>}{userConfirm&&<div className="confirm-backdrop"><section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="user-confirm-title" aria-describedby="user-confirm-description"><div className="confirm-icon"><AlertTriangle size={24}/></div><h2 id="user-confirm-title">تأكيد التغيير</h2><p id="user-confirm-description">{userConfirm.message}</p><div className="confirm-actions"><button type="button" className="action-neutral" disabled={saving} onClick={()=>setUserConfirm(null)}>إلغاء</button><button type="button" className={userConfirm.changes.active===false?'confirm-danger':'confirm-logout'} disabled={saving} onClick={async()=>{const request=userConfirm;setUserConfirm(null);await changeUser(request.user,request.changes);}}>تأكيد</button></div></section></div>}{confirmation&&<div className="confirm-backdrop" role="presentation"><div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description"><div className="confirm-icon"><AlertTriangle size={24}/></div><h2 id="confirm-title">{confirmation.kind==='logout'?'تأكيد تسجيل الخروج':'تأكيد الحذف'}</h2><p id="confirm-description">{confirmation.kind==='logout'?'هل أنتِ متأكدة من تسجيل الخروج؟':'هل أنتِ متأكدة من حذف '+confirmation.label+'؟ لا يمكن استعادة العنصر بعد حذفه.'}</p><div className="confirm-actions"><button className="action-neutral" type="button" disabled={saving} onClick={()=>setConfirmation(null)}>إلغاء</button><button type="button" className={confirmation.kind==='logout'?'confirm-logout':'confirm-danger'} disabled={saving} onClick={()=>void confirmAction()}>{saving?'جارٍ التنفيذ...':confirmation.kind==='logout'?'تسجيل الخروج':'نعم، احذفي'}</button></div></div></div>}{staff&&<NabtAiAssistant role={director?'director':'admin'}/>}</main></div>;
}
