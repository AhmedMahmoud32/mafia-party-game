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
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({length:6}, () => alphabet[Math.floor(Math.random()*alphabet.length)]).join("");
const safeName = s => String(s || "").trim().replace(/[<>]/g, "").slice(0, 18);

function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: room.settings,
    players: room.players.map(p => ({ id:p.id, name:p.name, ready:p.ready, isHost:p.id===room.hostId })),
    story: room.story ? { title:room.story.title, intro:room.story.intro } : null,
    votes: room.votes ? Object.keys(room.votes).length : 0
  };
}
function emitRoom(room) { io.to(room.code).emit("room:update", publicRoom(room)); }
function makeStory() {
  const stories = [
    {title:"سر اختفاء العقد", intro:"في شركة عائلية، اختفى عقد بيع مهم قبل توقيعه بساعات. كل الموجودين عندهم سبب يخفوا الحقيقة."},
    {title:"ليلة في الفندق", intro:"خلال حفلة افتتاح فندق قديم، اتسرقت قطعة أثرية من الخزنة. كاميرات المراقبة وقفت بشكل غريب."},
    {title:"آخر اجتماع", intro:"في مكتب إنتاج مسلسل، اتلقى المنتج رسالة تهديد قبل ما يختفي ملف الحلقة الأخيرة. كل فريق العمل تحت الشبهة."},
    {title:"شنطة الفلوس", intro:"شنطة فيها مبلغ كبير اختفت من كواليس مؤتمر خيري. كل شخص كان قريب من المكان وعنده حكاية مختلفة."},
    {title:"مشكلة في العمارة", intro:"سكان عمارة واحدة اتجمعوا بعد ما اختفت ورقة ملكية الشقة الأخيرة. الخلافات القديمة رجعت للسطح."}
  ];
  return stories[Math.floor(Math.random()*stories.length)];
}
function sendPrivate(room) {
  for (const p of room.players) {
    const role = p.role || "لسه مفيش دور";
    io.to(p.id).emit("game:private", {
      character:p.character || null, role,
      teammates: role==="مافيا" ? room.players.filter(x=>x.role==="مافيا" && x.id!==p.id).map(x=>x.name) : [],
      hint: role==="مافيا" ? "خلي كلامك متماسك، وافتكر إن مش كل اللي يعرف معلومة هو اللي عملها." : null
    });
  }
}
io.on("connection", socket => {
  socket.on("room:create", ({name}, cb=()=>{}) => {
    name = safeName(name);
    if (!name) return cb({ok:false,error:"اكتب اسمك الأول."});
    let code; do { code=makeCode(); } while(rooms.has(code));
    const room = {code, hostId:socket.id, phase:"lobby", players:[], settings:{mafiaCount:1}, story:null, votes:{}};
    room.players.push({id:socket.id,name,ready:true});
    rooms.set(code,room); socket.join(code);
    cb({ok:true,code,room:publicRoom(room)}); emitRoom(room);
  });

  socket.on("room:join", ({name,code}, cb=()=>{}) => {
    name=safeName(name); code=String(code||"").trim().toUpperCase();
    const room=rooms.get(code);
    if (!name) return cb({ok:false,error:"اكتب اسمك الأول."});
    if (!room) return cb({ok:false,error:"كود الأوضة مش صحيح."});
    if (room.phase!=="lobby") return cb({ok:false,error:"الجيم بدأ بالفعل."});
    if (room.players.length>=12) return cb({ok:false,error:"الأوضة كاملة."});
    if (room.players.some(p=>p.name.toLowerCase()===name.toLowerCase())) return cb({ok:false,error:"الاسم ده مستخدم في الأوضة."});
    room.players.push({id:socket.id,name,ready:false}); socket.join(code);
    cb({ok:true,code,room:publicRoom(room)}); emitRoom(room);
  });

  socket.on("player:ready", ({code,ready}) => {
    const r=rooms.get(code); if(!r || r.phase!=="lobby") return;
    const p=r.players.find(x=>x.id===socket.id); if(p) p.ready=!!ready;
    emitRoom(r);
  });

  socket.on("host:settings", ({code,mafiaCount}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id || r.phase!=="lobby") return;
    r.settings.mafiaCount=Math.max(1,Math.min(3,Number(mafiaCount)||1)); emitRoom(r);
  });

  socket.on("host:kick", ({code,playerId}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id || r.phase!=="lobby") return;
    if(playerId===r.hostId) return;
    const idx=r.players.findIndex(p=>p.id===playerId);
    if(idx>=0){ const [p]=r.players.splice(idx,1); io.to(p.id).emit("room:kicked"); io.sockets.sockets.get(p.id)?.leave(code); emitRoom(r); }
  });

  socket.on("game:start", ({code}, cb=()=>{}) => {
    const r=rooms.get(code);
    if(!r || r.hostId!==socket.id) return cb({ok:false,error:"المضيف بس يقدر يبدأ الجيم."});
    if(r.players.length<4) return cb({ok:false,error:"محتاجين 4 لاعبين على الأقل."});
    if(!r.players.every(p=>p.ready)) return cb({ok:false,error:"كل اللاعبين لازم يكونوا جاهزين."});
    r.phase="story"; r.story=makeStory(); r.votes={};
    const shuffled=[...r.players].sort(()=>Math.random()-.5);
    const mafiaCount=Math.min(r.settings.mafiaCount, Math.max(1, Math.floor(r.players.length/3)));
    shuffled.forEach((p,i)=>{ const original=r.players.find(x=>x.id===p.id); original.role=i<mafiaCount?"مافيا":"مواطن"; original.character=["مدير الشركة","المحاسب","المصور","المحامي","الموظف الجديد","صاحب المكان","مسؤول الأمن","الصحفي","الطباخ","المساعد","المستثمر","الجار"][r.players.indexOf(original)] || "شخصية غامضة"; });
    emitRoom(r); sendPrivate(r); cb({ok:true});
  });

  socket.on("game:phase", ({code,phase}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return;
    if(["discussion","voting","results"].includes(phase)) r.phase=phase;
    emitRoom(r);
  });

  socket.on("game:vote", ({code,targetId}, cb=()=>{}) => {
    const r=rooms.get(code); if(!r || r.phase!=="voting") return cb({ok:false,error:"التصويت مش مفتوح."});
    r.votes[socket.id]=targetId; cb({ok:true});
    io.to(code).emit("game:vote-progress",{count:Object.keys(r.votes).length,total:r.players.length});
    if(Object.keys(r.votes).length>=r.players.length){
      const counts={}; Object.values(r.votes).forEach(id=>counts[id]=(counts[id]||0)+1);
      const top=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0];
      const eliminated=r.players.find(p=>p.id===top?.[0]);
      if(eliminated) eliminated.eliminated=true;
      r.phase="results";
      io.to(code).emit("game:result",{eliminated:eliminated?{name:eliminated.name,role:eliminated.role}:null,clue:"فيه تفصيلة صغيرة في رواية حد من الموجودين مش راكبة مع باقي الأحداث."});
      emitRoom(r);
    }
  });

  socket.on("game:new", ({code}, cb=()=>{}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return cb({ok:false,error:"المضيف بس يقدر يبدأ جولة جديدة."});
    r.phase="lobby"; r.story=null; r.votes={};
    r.players.forEach(p=>{p.ready=p.id===r.hostId; delete p.role; delete p.character; delete p.eliminated;});
    emitRoom(r); cb({ok:true});
  });

  socket.on("disconnect", () => {
    for(const r of rooms.values()){
      const i=r.players.findIndex(p=>p.id===socket.id);
      if(i>=0){
        r.players.splice(i,1);
        if(!r.players.length){rooms.delete(r.code);continue;}
        if(r.hostId===socket.id) r.hostId=r.players[0].id;
        emitRoom(r);
      }
    }
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`Mafia game listening on ${PORT}`));
