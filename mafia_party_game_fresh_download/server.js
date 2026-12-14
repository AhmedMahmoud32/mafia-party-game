const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true }));

const rooms = new Map();
const reconnectTokens = new Map();
const disconnectTimers = new Map();
const RECONNECT_GRACE_MS = 24 * 60 * 60 * 1000;
const characters = [
  ["عم سيد بتاع الكشري","صاحب عربية كشري وبيعتبر نفسه خبير أسرار الحارة."],["لولو الشربيني","بلوجر صغيرة شافت حاجة غريبة وبتحب تصور كل حاجة."],["زيزو فلفل","مندوب توصيل حافظ مداخل ومخارج المنطقة."],["بوسي كتكوت","موظفة استقبال بتسمع كل المكالمات بالغلط."],["حسنين أبو ضحكة","بواب العمارة وعنده نسخة من كل مفتاح."],["ميرو الديب","مصممة ديكور غيرت مكان حاجات كتير ليلة الحادثة."],["فوفو المشاكس","طفل فضولي كان بيلعب جنب مكان الواقعة."],["دودو الميكانيكي","ميكانيكي عربيات وبيفهم في الأسلاك والأقفال."],["نوجا السكر","بتعمل حلويات للمناسبات وعارفة مواعيد الكل."],["شوقي أفندي","محاسب دقيق بس دايما بينسى إيصالات مهمة."],["تيتو باشا","صاحب محل موبايلات وعنده كاميرات مراقبة."],["نانسي فوزي","صحفية بتدور على سبق صحفي بأي تمن."],["رمضان الكينج","منظم حفلات وبيحب يدخل في كل التفاصيل."],["مشمش","قطة الشارع اللي كانت شاهدة على كل حاجة!"],["عبده كشري","عامل مخزن وبيوصل له كل الطرود."],["سوسو الجامدة","محامية شاطرة وبتعرف تسأل الأسئلة الصح."],["كابتن ممدوح","مدرب جيم وكان آخر واحد شاف المجني عليه."],["فيفي أم العيال","جارة فضولية تعرف أخبار العمارة كلها."],["بيبو الصغير","متدرب جديد بيحاول يثبت نفسه."],["مدام ناهد","مديرة المكان وعندها أسرار إدارية كتير."],["أدهم النجار","فني صوت مسؤول عن تسجيلات الليلة."],["رانيا عادل","طبيبة كانت موجودة لتقديم الإسعافات الأولية."],["عمرو بيه","مستثمر وصاحب الحصة الأكبر في المشروع."],["مي الجندي","مساعدة المخرج وعارفة جدول التصوير بالدقيقة."],["شريف حنفي","ساعي بريد استلم ظرفاً غير متوقع."],["داليا منصور","مسؤولة العلاقات العامة وتعرف كل الضيوف."],["بندق","عامل بوفيه بيتحرك بين كل الغرف."],["ياسمين سامح","مهندسة ديكور معها مخطط المكان."],["كريم رأفت","حارس أمن راجع تسجيلات الكاميرات."],["الحاجة عواطف","صاحبة المبنى وعندها مفاتيح قديمة."],["مازن فؤاد","مطور تطبيقات أصلح نظام الدخول الإلكتروني."],["ريهام لطفي","مديرة حسابات لاحظت فرقاً في الفواتير."],["سيف","طالب تدريب كان بيصور فيديوهات للمكان."],["منى صبري","منسقة فعاليات رتبت أماكن جلوس الحضور."]
];
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({length:6}, () => alphabet[Math.floor(Math.random()*alphabet.length)]).join("");
const safeName = s => String(s || "").trim().replace(/[<>]/g, "").slice(0, 18);

function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: room.settings,
    players: room.players.map(p => ({ id:p.id, name:p.name, ready:p.ready, isHost:p.id===room.hostId, connected:p.connected!==false, eliminated:!!p.eliminated, character:room.phase!=="lobby"?(p.character||null):null })),
    story: room.story ? { title:room.story.title, intro:room.story.intro } : null,
    votes: room.votes ? Object.keys(room.votes).length : 0
  };
}
function emitRoom(room) { io.to(room.code).emit("room:update", publicRoom(room)); }
function makeStory(playerCount=3) {
  const stories = [
    {title:"سر اختفاء العقد", intro:"في شركة عائلية، اختفى عقد بيع مهم قبل توقيعه بساعات. كل الموجودين عندهم سبب يخفوا الحقيقة.", clue:"نسخة العقد اتصورت بعد ما المكتب اتقفل، والصورة فيها انعكاس ساعة حائط."},
    {title:"ليلة في الفندق", intro:"خلال افتتاح فندق قديم، اختفت قطعة أثرية من الخزنة. كاميرات المراقبة وقفت بشكل غريب.", clue:"سجل المصعد يثبت إن شخصاً قال إنه كان في القاعة لكنه طلع للطابق الأخير."},
    {title:"آخر اجتماع", intro:"في مكتب إنتاج مسلسل، اختفى ملف الحلقة الأخيرة بعد رسالة تهديد. كل فريق العمل تحت الشبهة.", clue:"ورقة الملاحظات عليها أثر حبر أزرق مش موجود في أقلام غرفة الاجتماعات."},
    {title:"شنطة الفلوس", intro:"شنطة فيها مبلغ كبير اختفت من كواليس مؤتمر خيري. كل شخص عنده رواية مختلفة.", clue:"ختم الشنطة سليم، لكن ترتيب الأوراق بداخلها اتغير."},
    {title:"مشكلة في العمارة", intro:"سكان عمارة واحدة اتجمعوا بعد اختفاء ورقة ملكية الشقة الأخيرة. الخلافات القديمة رجعت للسطح.", clue:"عداد النور سجل استهلاكاً في شقة قال صاحبها إنها كانت فاضية."},
    {title:"رسالة منتصف الليل", intro:"وصلت رسالة مجهولة لكل الموجودين في الاستوديو قبل اختفاء هاتف المخرج.", clue:"الرسالة اتبعت من شبكة الواي فاي الخاصة بالضيوف."},
    {title:"مفتاح المخزن", intro:"مفتاح مخزن التحف اختفى يوم جرد المكان، وكل العاملين أكدوا إنهم ما قربوش منه.", clue:"المفتاح البديل عليه خدش حديث ورائحة منظف ليمون."},
    {title:"عيد ميلاد غامض", intro:"وسط حفلة عيد ميلاد مفاجئة، اختفت هدية ثمينة واتبدلت بطرد فاضي.", clue:"شريط الهدية من نفس لفة الشريط الموجودة في مكتب الإدارة."},
    {title:"مزاد اللوحة المفقودة",intro:"قبل انتهاء مزاد فني بدقائق، اختفت لوحة من غرفة العرض رغم وجود سجل دخول.",clue:"إطار اللوحة أخف من المعتاد وفيه أثر غبار على الحائط."},
    {title:"كواليس المطعم",intro:"اختفت الوصفة السرية للمطعم ليلة تجربة قائمة الطعام الجديدة، وكل فريق المطبخ تحت الشبهة.",clue:"بقعة زعفران ظهرت على ورقة لم تدخل المطبخ حسب السجل."},
    {title:"قطار الساعة تسعة",intro:"في رحلة قصيرة بين محطتين، اختفى ظرف مهم من عربة الركاب.",clue:"تذكرة ممزقة تحمل رقم مقعد غير موجود في العربة."},
    {title:"سر النادي القديم",intro:"بعد اجتماع أعضاء النادي، اختفى دفتر العضوية الذي يحتوي على أسماء قديمة.",clue:"آخر صفحة ممزقة تركت أليافاً زرقاء على الغلاف."},
    {title:"متحف بلا زوار",intro:"في يوم إغلاق المتحف للصيانة، تغير مكان قطعة أثرية دون تسجيل ذلك.",clue:"حساس الرطوبة سجل فتح خزانة واحدة فقط."},
    {title:"البث المباشر",intro:"أثناء بث مباشر لمسابقة، اختفى ملف النتيجة النهائية وتوقف الصوت للحظات.",clue:"نسخة احتياطية تحمل توقيتاً يسبق إعلان النتيجة."}
  ];
  const story={...stories[Math.floor(Math.random()*stories.length)]}; const scale=playerCount<=5?"القضية فيها عدد قليل من المشتبه فيهم، وكل تفصيلة مهمة.":playerCount<=10?"فيه مجموعة كبيرة من الشهود، وكل واحد عنده جزء من الحقيقة.":"القضية متشعبة وفيها أكتر من دائرة علاقات؛ ركزوا في التوقيت والتفاصيل الصغيرة."; story.intro += " "+scale+` عدد المشاركين في القضية: ${playerCount}.`; return story;
}
function sendPrivate(room) {
  for (const p of room.players) {
    const role = p.role || "لسه مفيش دور";
    io.to(p.id).emit("game:private", {
      character:p.character || null, bio:p.bio || null, role,
      teammates: [],
      hint: role==="مافيا" ? "خلي كلامك متماسك، وافتكر إن مش كل اللي يعرف معلومة هو اللي عملها." : null
    });
  }
}
io.on("connection", socket => {
  const resumeToken=socket.handshake.auth?.resumeToken;
  if(resumeToken && reconnectTokens.has(resumeToken)){
    const info=reconnectTokens.get(resumeToken), room=rooms.get(info.code);
    const player=room?.players.find(p=>p.token===resumeToken);
    if(player){
      const oldId=player.id; if(oldId!==socket.id) io.sockets.sockets.get(oldId)?.leave(room.code);
      player.id=socket.id; if(room.hostId===oldId) room.hostId=socket.id; player.connected=true; socket.data.playerToken=resumeToken; io.to(room.code).emit("player:reconnected",{name:player.name}); socket.join(room.code);
      const timer=disconnectTimers.get(resumeToken); if(timer) clearTimeout(timer); disconnectTimers.delete(resumeToken);
      emitRoom(room); socket.emit("room:resumed",{code:room.code,room:publicRoom(room)});
      if(room.phase!=="lobby") sendPrivate({players:[player]});
    }
  }
  socket.on("room:create", ({name}, cb=()=>{}) => {
    name = safeName(name);
    if (!name) return cb({ok:false,error:"اكتب اسمك الأول."});
    let code; do { code=makeCode(); } while(rooms.has(code));
    const token = crypto.randomUUID();
    const room = {code, hostId:socket.id, phase:"lobby", players:[], settings:{mafiaCount:1}, story:null, votes:{}};
    room.players.push({id:socket.id, token, name, ready:true, connected:true});
    reconnectTokens.set(token,{code});
    socket.data.playerToken=token;
    rooms.set(code,room); socket.join(code);
    cb({ok:true,code,token,room:publicRoom(room)}); emitRoom(room);
  });

  socket.on("room:join", ({name,code}, cb=()=>{}) => {
    name=safeName(name); code=String(code||"").trim().toUpperCase();
    const room=rooms.get(code);
    if (!name) return cb({ok:false,error:"اكتب اسمك الأول."});
    if (!room) return cb({ok:false,error:"كود الأوضة مش صحيح."});
    if (room.phase!=="lobby") return cb({ok:false,error:"الجيم بدأ بالفعل."});
    if (room.players.length>=20) return cb({ok:false,error:"الأوضة كاملة (20 لاعب)."});
    if (room.players.some(p=>p.name.toLowerCase()===name.toLowerCase())) return cb({ok:false,error:"الاسم ده مستخدم في الأوضة."});
    const token=crypto.randomUUID();
    room.players.push({id:socket.id,token,name,ready:false,connected:true}); socket.data.playerToken=token; reconnectTokens.set(token,{code}); socket.join(code);
    cb({ok:true,code,token,room:publicRoom(room)}); emitRoom(room);
  });

  socket.on("player:ready", ({code,ready}) => {
    const r=rooms.get(code); if(!r || r.phase!=="lobby") return;
    const p=r.players.find(x=>x.id===socket.id); if(p) p.ready=!!ready;
    emitRoom(r);
  });

  socket.on("host:settings", ({code,mafiaCount}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id || r.phase!=="lobby") return;
    r.settings.mafiaCount=Math.max(1,Math.min(5,Number(mafiaCount)||1)); emitRoom(r);
  });

  socket.on("host:kick", ({code,playerId}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id || r.phase!=="lobby") return;
    if(playerId===r.hostId) return;
    const idx=r.players.findIndex(p=>p.id===playerId);
    if(idx>=0){ const [p]=r.players.splice(idx,1); reconnectTokens.delete(p.token); const timer=disconnectTimers.get(p.token); if(timer) clearTimeout(timer); disconnectTimers.delete(p.token); io.to(p.id).emit("room:kicked"); io.sockets.sockets.get(p.id)?.leave(code); emitRoom(r); }
  });

  socket.on("game:start", ({code}, cb=()=>{}) => {
    const r=rooms.get(code);
    if(!r || r.hostId!==socket.id) return cb({ok:false,error:"المضيف بس يقدر يبدأ الجيم."});
    if(r.players.length<3) return cb({ok:false,error:"محتاجين 3 لاعبين على الأقل."});
    if(!r.players.every(p=>p.ready || p.id===r.hostId)) return cb({ok:false,error:"مش كل اللاعبين جاهزين. استنى لما الكل يضغط Ready."});
    const actualMafia=Math.max(1,Math.min(5,Number(r.settings.mafiaCount)||1));
    if(actualMafia>r.players.length-2) return cb({ok:false,error:`عدد المافيا كبير. مع ${r.players.length} لاعبين، أقصى عدد هو ${r.players.length-2}.`});
    r.phase="story"; r.story=makeStory(r.players.length); r.votes={}; r.round=1; r.winner=null;
    const shuffled=[...r.players];
    for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
    const shuffledCharacters=[...characters];
    for(let i=shuffledCharacters.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffledCharacters[i],shuffledCharacters[j]]=[shuffledCharacters[j],shuffledCharacters[i]];}
    const mafiaCount=actualMafia;
    shuffled.forEach((p,i)=>{const original=r.players.find(x=>x.id===p.id);const character=shuffledCharacters[i%shuffledCharacters.length];original.role=i<mafiaCount?"مافيا":"مواطن";original.character=character[0];original.bio=character[1]+" "+r.story.intro;original.eliminated=false;});
    emitRoom(r); sendPrivate(r); cb({ok:true});
  });

  socket.on("game:phase", ({code,phase}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return;
    if(phase==="voting" && (r.phase==="story" || (r.phase==="results" && !r.winner))){const wasResults=r.phase==="results";r.phase="voting";r.round=(r.round||1)+(wasResults?1:0);r.votes={};io.to(code).emit("game:round",{round:r.round});io.to(code).emit("game:clear-result");emitRoom(r);}
  });

  socket.on("game:vote", ({code,targetId}, cb=()=>{}) => {
    const r=rooms.get(code); if(!r || r.phase!=="voting") return cb({ok:false,error:"التصويت مش مفتوح."});
    const voter=r.players.find(p=>p.id===socket.id && !p.eliminated); if(!voter) return cb({ok:false,error:"مش مسموحلك تصوت دلوقتي."});
    const target=r.players.find(p=>p.id===targetId && !p.eliminated && p.id!==socket.id); if(!target) return cb({ok:false,error:"اختار لاعب تاني لسه في اللعبة."});
    if(Object.prototype.hasOwnProperty.call(r.votes,socket.id)) return cb({ok:false,error:"صوتك اتسجل بالفعل."});
    r.votes[socket.id]=targetId; cb({ok:true});
    const alive=r.players.filter(p=>!p.eliminated);
    io.to(code).emit("game:vote-progress",{count:Object.keys(r.votes).length,total:alive.length});
    if(Object.keys(r.votes).length>=alive.length){
      const counts={};Object.values(r.votes).forEach(id=>counts[id]=(counts[id]||0)+1);
      const ranked=Object.entries(counts).sort((a,b)=>b[1]-a[1]);
      const isTie=ranked.length>1&&ranked[0][1]===ranked[1][1];
      const eliminated=isTie?null:r.players.find(p=>p.id===ranked[0]?.[0]);
      if(eliminated) eliminated.eliminated=true;
      const mafiaLeft=r.players.filter(p=>p.role==="مافيا"&&!p.eliminated).length;
      const citizensLeft=r.players.filter(p=>p.role==="مواطن"&&!p.eliminated).length;
      const winner=mafiaLeft===0?"المواطنين":mafiaLeft>=citizensLeft?"المافيا":null;
      r.phase="results";r.winner=winner||null;
      io.to(code).emit("game:result",{round:r.round||1,eliminated:eliminated?{name:eliminated.name,role:eliminated.role}:null,tie:isTie,winner,clue:r.story?.clue||"فيه تفصيلة صغيرة في رواية حد من الموجودين مش راكبة مع باقي الأحداث."});
      if(winner){io.to(code).emit("game:final",{winner,players:r.players.map(p=>({name:p.name,character:p.character,role:p.role,eliminated:!!p.eliminated,bio:p.bio}))});}
      emitRoom(r);
    }
  });

  socket.on("player:play-again", ({code}, cb=()=>{}) => {const r=rooms.get(code);if(!r||r.phase!=="results"||!r.winner)return cb({ok:false,error:"استنى نهاية اللعبة الأول."});const p=r.players.find(x=>x.id===socket.id);if(!p)return cb({ok:false,error:"مش موجود في الأوضة."});p.ready=false;emitRoom(r);cb({ok:true});});

  socket.on("game:new", ({code}, cb=()=>{}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return cb({ok:false,error:"المضيف بس يقدر يبدأ جولة جديدة."});
    r.phase="lobby"; r.story=null; r.votes={};r.winner=null;r.round=0;
    r.players.forEach(p=>{p.ready=false; delete p.role; delete p.character; delete p.bio; delete p.eliminated;});
    emitRoom(r); cb({ok:true});
  });

  socket.on("room:exit", ({code}, cb=()=>{}) => {const r=rooms.get(code);if(!r)return cb({ok:true});const idx=r.players.findIndex(p=>p.id===socket.id);if(idx<0)return cb({ok:true});const [p]=r.players.splice(idx,1);reconnectTokens.delete(p.token);const timer=disconnectTimers.get(p.token);if(timer)clearTimeout(timer);disconnectTimers.delete(p.token);if(r.hostId===socket.id&&r.players.length)r.hostId=r.players[0].id;socket.leave(code);emitRoom(r);if(!r.players.length)rooms.delete(code);cb({ok:true});});

  socket.on("disconnect", () => {
    const token=socket.data.playerToken; if(!token) return;
    const info=reconnectTokens.get(token), r=info&&rooms.get(info.code); if(!r) return;
    const p=r.players.find(x=>x.token===token); if(!p) return;
    p.connected=false; emitRoom(r); io.to(r.code).emit("player:disconnected",{name:p.name});
    const timer=setTimeout(()=>{
      const still=rooms.get(r.code); if(!still) return;
      const idx=still.players.findIndex(x=>x.token===token);
      if(idx>=0){ const [gone]=still.players.splice(idx,1); reconnectTokens.delete(token); if(still.hostId===gone.id && still.players.length) still.hostId=still.players[0].id; emitRoom(still); }
      disconnectTimers.delete(token);
    },RECONNECT_GRACE_MS);
    disconnectTimers.set(token,timer);
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`Mafia game listening on ${PORT}`));
