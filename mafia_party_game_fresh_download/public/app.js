function renderCaseDetails(story){const box=$("caseEvidence");if(!box)return;const ev=story?.evidence||[], rel=story?.relations||[];box.innerHTML=(rel.length?'<h3>علاقات بين الشخصيات 🔗</h3>'+rel.map(r=>'<p class="case-detail"><b>'+escapeHtml(r.a)+' ↔ '+escapeHtml(r.b)+'</b><br>'+escapeHtml(r.detail)+'</p>').join(''):'')+'<h3>ملف الأدلة والأقوال 🕵️</h3>'+ev.map((e,i)=>'<article class="evidence-card"><small>'+escapeHtml(e.type||"دليل")+' • '+(i+1)+'</small><b>'+escapeHtml(e.title)+'</b><p>'+escapeHtml(e.body)+'</p></article>').join('');box.classList.toggle("hidden",!ev.length&&!rel.length);}
const socket = io({auth:{resumeToken:localStorage.getItem("mafiaResumeToken")}});
const $ = id => document.getElementById(id);
let currentCode = null, isHost = false, ready = false, selectedVote = null, currentRoom = null, waitingForNewGame = false;
const show = id => $(id).classList.remove("hidden");
const hide = id => $(id).classList.add("hidden");
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2200)}
function err(id,msg){$(id).textContent=msg||""}
function enterRoom(code, host){currentCode=code;isHost=host;ready=host;history.replaceState({}, "", "?room="+code);hide("home");show("topExitButton");show("lobby");$("roomCodeDisplay").textContent=code;err("lobbyError","");$("myPlayerName").textContent=$("playerName").value.trim()||"لاعب";show("playerBar");}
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
$("votingBtn").addEventListener("click",()=>socket.emit("game:phase",{code:currentCode,phase:"voting"}));
$("nextRoundBtn").addEventListener("click",()=>socket.emit("game:phase",{code:currentCode,phase:"voting"}));
$("newGameBtn").addEventListener("click",()=>socket.emit("game:new",{code:currentCode},res=>{if(!res?.ok)toast(res?.error)}));
$("playAgainBtn").addEventListener("click",()=>socket.emit("player:play-again",{code:currentCode},res=>{if(!res?.ok){toast(res?.error||"حصلت مشكلة");return;}waitingForNewGame=true;ready=false;show("lobby");hide("game");toast("رجعت لنفس الأوضة. استنى المضيف يبدأ لعبة جديدة.");}));
function leaveRoom(){if(!currentCode)return;if(!confirm("هل أنت متأكد إنك عايز تخرج من الأوضة؟"))return;socket.emit("room:exit",{code:currentCode},()=>{currentCode=null;currentRoom=null;isHost=false;waitingForNewGame=false;localStorage.removeItem("mafiaResumeToken");socket.auth={resumeToken:null};hide("lobby");hide("game");hide("topExitButton");show("home");hide("playerBar");history.replaceState({},"",location.pathname);});}
$("topExitButton").addEventListener("click",leaveRoom);
socket.on("room:update",room=>{
 currentRoom=room;currentCode=room.code;isHost=room.hostId===socket.id;const meNow=room.players.find(p=>p.id===socket.id);if(meNow)ready=!!meNow.ready;
 $("roomCodeDisplay").textContent=room.code;$("playerCount").textContent=room.players.length+"/12";
 $("mafiaCount").value=room.settings.mafiaCount;
 $("players").innerHTML=room.players.map(p=>`<div class="player ${p.id===socket.id?"me":""} ${p.eliminated?"eliminated":""}"><div class="avatar">${["♟","♜","♛","♦","♠","♣"][room.players.indexOf(p)%6]}</div><div class="player-details"><div class="player-name">${escapeHtml(p.name)} ${p.isHost?"👑":""} ${p.id===socket.id?"(أنت)":""}</div><div class="player-meta">${p.isHost?"Host":p.ready?"Ready":"Not ready"} ${p.connected===false?" • Offline":""} ${p.eliminated?" • Out":""}</div></div><span class="ready-dot ${p.ready?"is-ready":""}">${p.ready?"●":"○"}</span>${isHost&&!p.isHost?`<button class="kick-btn" data-kick-id="${p.id}" title="إخراج اللاعب">إخراج</button>`:""}</div>`).join("");
 $("startBtn").disabled=!isHost; $("playerCount").textContent=room.players.length+"/20";
 $("mafiaCount").disabled=!isHost;$("readyBtn").classList.toggle("hidden",isHost);$("readyBtn").style.background=ready?"#238b57":"";
 if(room.phase!=="lobby" && !(room.phase==="results"&&waitingForNewGame)){hide("lobby");show("game");$("storyTitle").textContent=room.story?.title||"ملف القضية";$("storyIntro").textContent=room.story?.intro||"";renderCaseDetails(room.story);$("phaseTitle").textContent=({story:"القصة",discussion:"وقت المناقشة",voting:"التصويت",results:"النتيجة"})[room.phase]||"اللعبة";$("votingBtn").classList.toggle("hidden",!isHost||room.phase!=="story");$("nextRoundBtn").classList.toggle("hidden",!isHost||room.phase!=="results"||!!window.mafiaWinner);$("newGameBtn").classList.toggle("hidden",true);$("playAgainBtn").classList.toggle("hidden",true);show("topExitButton");$("waitingMessage").classList.toggle("hidden",!(room.phase==="story"&&!isHost));$("nextRoundWaiting").classList.toggle("hidden",!(room.phase==="results"&&!window.mafiaWinner&&!isHost));if(room.phase==="voting"){show("voteArea");$("votePlayers").innerHTML=room.players.filter(p=>!p.eliminated&&p.id!==socket.id).map(p=>`<button class="secondary vote-choice" data-player-id="${p.id}"><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.character||"شخصية")}</small></button>`).join("");}else hide("voteArea");if(room.phase==="results"&&window.mafiaWinner){if(isHost){show("newGameBtn");hide("playAgainBtn");}else{show("playAgainBtn");hide("newGameBtn");}}}
 else{if(room.phase==="lobby")waitingForNewGame=false;show("topExitButton");show("lobby");hide("game");hide("resultBox");hide("voteArea");$("readyBtn").classList.toggle("hidden",isHost);$("readyBtn").textContent=ready?"إلغاء الجاهزية Not Ready":"أنا جاهز Ready";$("startBtn").classList.toggle("hidden",!isHost);$("lobbyWaiting").classList.toggle("hidden",isHost);}
});
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
socket.on("room:resumed",data=>{currentCode=data.code;currentRoom=data.room;const me=data.room.players.find(p=>p.id===socket.id);if(me){$("myPlayerName").textContent=me.name;show("playerBar");}hide("home");show("topExitButton");show(data.room.phase==="lobby"?"lobby":"game");toast("رجعت للأوضة بنفس شخصيتك!");});
socket.on("player:disconnected",d=>toast(`${d.name} فصل من اللعبة`));
socket.on("player:left",d=>toast(`${d.name} خرج من الأوضة`));
socket.on("host:changed",d=>{setTimeout(()=>toast(`${d.leftName} المضيف خرج من الأوضة`),2300);setTimeout(()=>toast(`${d.name} بقى المضيف الجديد`),4700);});
socket.on("player:reconnected",d=>toast(`${d.name} رجع للعبة`));
socket.on("game:private",data=>{
 show("privateCard");$("characterName").textContent=data.character||"شخصيتك";$("roleName").textContent=data.role;$("privateHint").textContent=data.bio||data.hint||"خليك مركز في التفاصيل واسمع روايات باقي اللاعبين."; $("teammates").textContent="";
});
socket.on("game:vote-progress",d=>$("voteStatus").textContent=`التصويت وصل ${d.count} من ${d.total}`);
$("votePlayers").addEventListener("click",e=>{const b=e.target.closest("[data-player-id]");if(!b)return;socket.emit("game:vote",{code:currentCode,targetId:b.dataset.playerId},res=>{if(!res?.ok)toast(res?.error||"التصويت ما تمش");else{document.querySelectorAll("#votePlayers button").forEach(x=>x.disabled=true);b.textContent="تم التصويت ✓";}})});
$("players").addEventListener("click",e=>{const b=e.target.closest("[data-kick-id]");if(!b||!isHost)return;const name=b.closest(".player")?.querySelector(".player-name")?.textContent||"اللاعب";if(!confirm(`متأكد إنك عايز تخرج ${name} من الأوضة؟`))return;socket.emit("host:kick",{code:currentCode,playerId:b.dataset.kickId});});
socket.on("game:result",d=>{window.mafiaWinner=!!d.winner;show("resultBox");const out=d.eliminated?`تم التصويت لإخراج ${escapeHtml(d.eliminated.character||"الشخصية")} (${escapeHtml(d.eliminated.name)})، وكان دوره ${escapeHtml(d.eliminated.role)}.`:d.tie?"حصل تعادل؛ لم يتم إخراج أي شخصية.":"لم يتم إخراج أي شخصية.";const clue=d.clue?`<p><b>الدليل الجديد:</b> ${escapeHtml(d.clue.title)} — ${escapeHtml(d.clue.body)}</p>`:"";$("resultBox").innerHTML=`<h3>نتيجة التصويت — الجولة ${d.round}</h3><p>${out}</p>${d.winner?`<h2>الفائز: ${escapeHtml(d.winner)} 🎉</h2>`:"<p>لسه مفيش فريق كسب. استنوا المضيف يبدأ جولة التصويت التالية.</p>"}${clue}`;});
socket.on("game:clear-result",()=>{hide("resultBox");window.mafiaWinner=false;});
socket.on("game:final",d=>{
 window.mafiaWinner=true;show("resultBox");const s=d.storyBrief||{};
 const planners=(d.planners||[]).map(p=>escapeHtml(p.character)+" — "+escapeHtml(p.name)).join("، ");
 const out=d.lastEliminated?"بعد التصويت على "+escapeHtml(d.lastEliminated.character||"الشخصية")+" ("+escapeHtml(d.lastEliminated.name)+")، اتضح أنه "+escapeHtml(d.lastEliminated.role)+".":"انتهى التصويت دون إخراج لاعب في الجولة الأخيرة."; 
 const cast=(d.players||[]).map(p=>"<p><strong>"+escapeHtml(p.name)+"</strong> — "+escapeHtml(p.character||"شخصية غير محددة")+" — <b>"+escapeHtml(p.role||"غير معروف")+"</b><br><small>"+escapeHtml(p.caseRole||"")+" • "+escapeHtml(p.secret||"")+" "+escapeHtml(p.motive||"")+"</small></p>").join("");
 $("resultBox").innerHTML="<h2>الفائز: "+escapeHtml(d.winner)+" 🎉</h2><p>"+out+"</p><section class=\"story-ending\"><div class=\"eyebrow\">THE CASE, FINALLY SOLVED</div><h2>"+escapeHtml(s.title||"ملخص القضية")+"</h2><p>"+escapeHtml(s.brief||"تم إغلاق ملف القضية.")+"</p><h3>المفاجأة</h3><p>"+escapeHtml(s.twist||"")+"</p><h3>من خطط للجريمة؟</h3><p>"+(planners||"لم يتم تسجيل أسماء المافيا.")+"</p><p><b>الدافع:</b> "+escapeHtml(s.motive||"")+"</p><p><b>المكان:</b> "+escapeHtml(s.setting||"")+"</p></section><h3>أدوار وأسرار كل الشخصيات</h3><div>"+cast+"</div>";
});socket.on("room:kicked",()=>{currentCode=null;localStorage.removeItem("mafiaResumeToken");socket.auth={resumeToken:null};hide("lobby");hide("game");show("home");toast("المضيف خرجك من الأوضة.")});
socket.on("disconnect",()=>toast("الاتصال اتقطع... بنحاول نرجع ونحافظ على مكانك."));
socket.on("game:round",d=>toast(`بدأت جولة التصويت رقم ${d.round}`));
socket.on("connect",()=>{});
