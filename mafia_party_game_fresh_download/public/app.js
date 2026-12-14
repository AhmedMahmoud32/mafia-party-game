const socket = io({auth:{resumeToken:localStorage.getItem("mafiaResumeToken")}});
const $ = id => document.getElementById(id);
let currentCode = null, isHost = false, ready = false, selectedVote = null, currentRoom = null;
const show = id => $(id).classList.remove("hidden");
const hide = id => $(id).classList.add("hidden");
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2200)}
function err(id,msg){$(id).textContent=msg||""}
function enterRoom(code, host){currentCode=code;isHost=host;ready=host;history.replaceState({}, "", "?room="+code);hide("home");show("lobby");$("roomCodeDisplay").textContent=code;err("lobbyError","");$("myPlayerName").textContent=$("playerName").value.trim()||"لاعب";show("playerBar");}
function createRoom(){
 const name=$("playerName").value.trim(); err("homeError","");
 socket.emit("room:create",{name},res=>{if(!res?.ok){err("homeError",res?.error||"حصلت مشكلة، جرب تاني.");return;}localStorage.setItem("mafiaResumeToken",res.token);socket.auth={resumeToken:res.token};enterRoom(res.code,true);});
}
function joinRoom(){
 const name=$("playerName").value.trim(),code=$("roomCode").value.trim().toUpperCase();err("homeError","");
 socket.emit("room:join",{name,code},res=>{if(!res?.ok){err("homeError",res?.error||"مش قادرين ندخل الأوضة.");return;}localStorage.setItem("mafiaResumeToken",res.token);socket.auth={resumeToken:res.token};enterRoom(res.code,false);});
}
$("createBtn").addEventListener("click",createRoom);
$("joinBtn").addEventListener("click",joinRoom);
$("playerName").addEventListener("keydown",e=>{if(e.key==="Enter")createRoom()});
$("roomCode").addEventListener("keydown",e=>{if(e.key==="Enter")joinRoom()});
$("copyBtn").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(currentCode);toast("تم نسخ كود الأوضة!");}catch{toast("الكود بتاعك: "+currentCode)}});
$("readyBtn").addEventListener("click",()=>{ready=!ready;socket.emit("player:ready",{code:currentCode,ready});$("readyBtn").textContent=ready?"إلغاء الجاهزية Not Ready":"أنا جاهز Ready"});
$("mafiaCount").addEventListener("change",()=>socket.emit("host:settings",{code:currentCode,mafiaCount:$("mafiaCount").value}));
$("startBtn").addEventListener("click",()=>socket.emit("game:start",{code:currentCode},res=>{if(!res?.ok){toast(res?.error||"مش جاهزين نبدأ");err("lobbyError",res?.error)}}));
$("discussionBtn").addEventListener("click",()=>socket.emit("game:phase",{code:currentCode,phase:"discussion"}));
$("votingBtn").addEventListener("click",()=>socket.emit("game:phase",{code:currentCode,phase:"voting"}));
$("newGameBtn").addEventListener("click",()=>socket.emit("game:new",{code:currentCode},res=>{if(!res?.ok)toast(res?.error)}));
socket.on("room:update",room=>{
 currentRoom=room;currentCode=room.code;isHost=room.hostId===socket.id;
 $("roomCodeDisplay").textContent=room.code;$("playerCount").textContent=room.players.length+"/12";
 $("mafiaCount").value=room.settings.mafiaCount;
 $("players").innerHTML=room.players.map(p=>`<div class="player ${p.id===socket.id?"me":""}"><div class="avatar">${["♟","♜","♛","♦","♠","♣"][room.players.indexOf(p)%6]}</div><div><div class="player-name">${escapeHtml(p.name)} ${p.isHost?"👑":""} ${p.id===socket.id?"(أنت)":""}</div><div class="player-meta">${p.isHost?"Host":p.ready?"Ready":"Not ready"} ${p.connected===false?" • Offline":""}</div></div><span class="ready-dot">${p.ready?"●":"○"}</span></div>`).join("");
 $("startBtn").disabled=!isHost||room.players.length<3||!room.players.every(p=>p.ready||p.isHost); $("playerCount").textContent=room.players.length+"/20";
 $("mafiaCount").disabled=!isHost;$("readyBtn").classList.toggle("hidden",isHost);$("readyBtn").style.background=ready?"#238b57":"";
 if(room.phase!=="lobby"){hide("lobby");show("game");$("storyTitle").textContent=room.story?.title||"ملف القضية";$("storyIntro").textContent=room.story?.intro||"";$("phaseTitle").textContent=({story:"القصة",discussion:"وقت المناقشة",voting:"التصويت",results:"النتيجة"})[room.phase]||"اللعبة";if(isHost)show("newGameBtn");}
 else{show("lobby");hide("game");}
});
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
socket.on("room:resumed",data=>{currentCode=data.code;currentRoom=data.room;hide("home");show(data.room.phase==="lobby"?"lobby":"game");toast("رجعت للأوضة بنفس شخصيتك!");});
socket.on("player:disconnected",d=>toast(`${d.name} فصل من اللعبة`));
socket.on("player:reconnected",d=>toast(`${d.name} رجع للعبة`));
socket.on("game:private",data=>{
 show("privateCard");$("characterName").textContent=data.character||"شخصيتك";$("roleName").textContent=data.role;$("privateHint").textContent=data.bio||data.hint||"خليك مركز في التفاصيل واسمع روايات باقي اللاعبين."; $("teammates").textContent="";
});
socket.on("game:vote-progress",d=>$("voteStatus").textContent=`التصويت وصل ${d.count} من ${d.total}`);
socket.on("game:result",d=>{show("resultBox");$("resultBox").innerHTML=`<h3>نتيجة التصويت</h3><p>${d.eliminated?`خرج ${escapeHtml(d.eliminated.name)} ودوره كان: ${escapeHtml(d.eliminated.role)}.`:"التصويت انتهى من غير نتيجة واضحة."}</p><p>الدليل الجديد: ${escapeHtml(d.clue)}</p>`;});
socket.on("room:kicked",()=>{currentCode=null;hide("lobby");hide("game");show("home");toast("المضيف خرجك من الأوضة.")});
socket.on("disconnect",()=>toast("الاتصال اتقطع... بنحاول نرجع ونحافظ على مكانك."));
socket.on("connect",()=>{if(localStorage.getItem("mafiaResumeToken"))socket.emit("client:resume");});
