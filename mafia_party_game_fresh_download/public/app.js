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
 $("players").innerHTML=room.players.map(p=>`<div class="player ${p.id===socket.id?"me":""} ${p.eliminated?"eliminated":""}"><div class="avatar">${["♟","♜","♛","♦","♠","♣"][room.players.indexOf(p)%6]}</div><div class="player-details"><div class="player-name">${escapeHtml(p.name)} ${p.isHost?"👑":""} ${p.id===socket.id?"(أنت)":""}</div><div class="player-meta">${p.isHost?"Host":p.ready?"Ready":"Not ready"} ${p.connected===false?" • Offline":""} ${p.eliminated?" • Out":""}</div></div><span class="ready-dot ${p.ready?"is-ready":""}">${p.ready?"●":"○"}</span>${isHost&&!p.isHost?`<button class="kick-btn" data-kick-id="${p.id}" title="إخراج اللاعب">إخراج</button>`:""}</div>`).join("");
 $("startBtn").disabled=!isHost; $("playerCount").textContent=room.players.length+"/20";
 $("mafiaCount").disabled=!isHost;$("readyBtn").classList.toggle("hidden",isHost);$("readyBtn").style.background=ready?"#238b57":"";
 if(room.phase!=="lobby"){hide("lobby");show("game");$("storyTitle").textContent=room.story?.title||"ملف القضية";$("storyIntro").textContent=room.story?.intro||"";$("phaseTitle").textContent=({story:"القصة",discussion:"وقت المناقشة",voting:"التصويت",results:"النتيجة"})[room.phase]||"اللعبة";$("discussionBtn").classList.toggle("hidden",!isHost||room.phase!=="story");$("votingBtn").classList.toggle("hidden",!isHost||!(room.phase==="discussion"||(room.phase==="results"&&window.mafiaTie===true)));if(isHost&&room.phase==="results")show("newGameBtn");if(room.phase==="voting"){show("voteArea");$("votePlayers").innerHTML=room.players.filter(p=>!p.eliminated&&p.id!==socket.id).map(p=>`<button class="secondary vote-choice" data-player-id="${p.id}">${escapeHtml(p.name)}</button>`).join("");}else hide("voteArea");}
 else{show("lobby");hide("game");}
});
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
socket.on("room:resumed",data=>{currentCode=data.code;currentRoom=data.room;const me=data.room.players.find(p=>p.id===socket.id);if(me){$("myPlayerName").textContent=me.name;show("playerBar");}hide("home");show(data.room.phase==="lobby"?"lobby":"game");toast("رجعت للأوضة بنفس شخصيتك!");});
socket.on("player:disconnected",d=>toast(`${d.name} فصل من اللعبة`));
socket.on("player:reconnected",d=>toast(`${d.name} رجع للعبة`));
socket.on("game:private",data=>{
 show("privateCard");$("characterName").textContent=data.character||"شخصيتك";$("roleName").textContent=data.role;$("privateHint").textContent=data.bio||data.hint||"خليك مركز في التفاصيل واسمع روايات باقي اللاعبين."; $("teammates").textContent="";
});
socket.on("game:vote-progress",d=>$("voteStatus").textContent=`التصويت وصل ${d.count} من ${d.total}`);
$("votePlayers").addEventListener("click",e=>{const b=e.target.closest("[data-player-id]");if(!b)return;socket.emit("game:vote",{code:currentCode,targetId:b.dataset.playerId},res=>{if(!res?.ok)toast(res?.error||"التصويت ما تمش");else{document.querySelectorAll("#votePlayers button").forEach(x=>x.disabled=true);b.textContent="تم التصويت ✓";}})});
$("players").addEventListener("click",e=>{const b=e.target.closest("[data-kick-id]");if(!b||!isHost)return;const name=b.closest(".player")?.querySelector(".player-name")?.textContent||"اللاعب";if(!confirm(`متأكد إنك عايز تخرج ${name} من الأوضة؟`))return;socket.emit("host:kick",{code:currentCode,playerId:b.dataset.kickId});});
socket.on("game:result",d=>{window.mafiaTie=!!d.tie;show("resultBox");$("resultBox").innerHTML=`<h3>نتيجة التصويت</h3><p>${d.eliminated?`خرج ${escapeHtml(d.eliminated.name)} ودوره كان: ${escapeHtml(d.eliminated.role)}.`:d.tie?"فيه تعادل في الأصوات؛ محدش خرج في الجولة دي.":"التصويت انتهى من غير نتيجة واضحة."}</p>${d.winner?`<h2>الفائز: ${escapeHtml(d.winner)} 🎉</h2>`:""}<p>الدليل الجديد: ${escapeHtml(d.clue)}</p>`;if(d.tie&&isHost){show("votingBtn");$("votingBtn").textContent="إعادة التصويت Revote";}});
socket.on("game:final",d=>{show("resultBox");$("resultBox").innerHTML=`<h2>انتهت القضية — الفائز: ${escapeHtml(d.winner)} 🎉</h2><h3>كشف كل الشخصيات والأدوار</h3><div>${d.players.map(p=>`<p><strong>${escapeHtml(p.name)}</strong> — ${escapeHtml(p.character||"شخصية غير محددة")} — <b>${escapeHtml(p.role||"غير معروف")}</b>${p.eliminated?" (تم استبعاده)":""}<br><small>${escapeHtml(p.bio||"")}</small></p>`).join("")}</div>`;});
socket.on("room:kicked",()=>{currentCode=null;localStorage.removeItem("mafiaResumeToken");socket.auth={resumeToken:null};hide("lobby");hide("game");show("home");toast("المضيف خرجك من الأوضة.")});
socket.on("disconnect",()=>toast("الاتصال اتقطع... بنحاول نرجع ونحافظ على مكانك."));
socket.on("connect",()=>{});
