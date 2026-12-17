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
    story: room.story ? { title:room.story.title, intro:room.story.intro, evidence:room.story.evidence||[], relations:room.story.relations||[] } : null,
    votes: room.votes ? Object.keys(room.votes).length : 0
  };
}
function emitRoom(room) { io.to(room.code).emit("room:update", publicRoom(room)); }
function makeStory(playerCount=3) {
  const cases = [
    {title:"الساعة التي لم تدق",intro:"في قصر قديم، اختفى شريط تسجيل يوثق وصية رجل أعمال قبل قراءتها. كل الحاضرين أقسموا أنهم لم يغادروا الصالون، لكن ساعة القصر سجلت زمناً مستحيلاً.",setting:"قصر عائلة السيوفي",motive:"لم يكن الهدف سرقة الوصية، بل تغيير ترتيب حدث قديم يجعل شخصاً يبدو وارثاً شرعياً.",twist:"التسجيل لم يُسرق لإخفاء الوصية؛ بل لإخفاء أن الوصية الأصلية كانت مزيفة منذ البداية. الشخص الذي بدا أنه يحمي الوريث كان يحاول حماية اسم العائلة من فضيحة أقدم.",resolution:"تم العبث بالتسجيل على مرحلتين: الأولى قبل وصول الضيوف، والثانية بعد انصرافهم. الدليل الحاسم لم يكن في محتوى الشريط بل في صوت الخلفية الذي كشف أن النسخة المزعومة سُجلت في غرفة أخرى.",evidence:[["محضر الحارس","الحارس كتب أن باب المكتبة ظل مغلقاً، لكنه لم يحدد إن كان قد رأى الباب بنفسه أم اكتفى بسماع صوت القفل."],["رسالة غير مكتملة","رسالة محذوفة جزئياً تقول: «لو اتقالت الحقيقة الليلة، مش هيفضل حد بريء». لا يظهر اسم المرسل، والوقت المعروض قد يكون وقت المزامنة لا الإرسال."],["صورة جماعية","انعكاس زجاجي في الصورة يُظهر شخصين في الممر، بينما إفادات الاثنين تقول إنهما لم يلتقيا طوال السهرة."],["تقرير فني","الشريط لا يحمل آثار قطع، لكن مستوى الضوضاء يتغير في منتصف التسجيل. قد يكون ذلك بسبب نسخ قديم أو بسبب تشغيل جهاز آخر في المكان."],["ملاحظة الطبيب","أحد الحاضرين طلب علاجاً لصداع قبل سماع الوصية، لكنه وصف صوت الساعة بدقة لا تتفق مع مكان جلوسه المعلن."]]},
    {title:"آخر عربة في القطار",intro:"في قطار ليلي، اختفى ظرف يحوي صورة قديمة تربط ركاباً لا يعرف بعضهم بعضاً. القطار لم يتوقف، ومع ذلك تغيّر عدد الحقائب المسجلة.",setting:"قطار النيل الليلي",motive:"الظرف كان وسيلة ضغط على مجموعة من الركاب، وليس مجرد وثيقة ثمينة.",twist:"الشخص الذي أبلغ عن الاختفاء كان قد رأى الصورة قبل الرحلة بسنوات. لم يكن يحاول استعادتها، بل كان يريد أن يتأكد أن نسخة ثانية ما زالت موجودة.",resolution:"لم ينتقل الظرف من العربة كما ظن الجميع؛ لقد أُخفي داخل غلاف شيء ظل في مكانه طوال الرحلة. اختلاف أوقات الساعات بين الركاب صنع نافذة زمنية وهمية.",evidence:[["كشف الركاب","ثلاثة ركاب غيّروا مقاعدهم دون تسجيل رسمي. أحدهم فعل ذلك لمساعدة مسافر مسن، وآخر ينكر أنه تحرك أصلاً."],["إفادة الكمسري","الكمسري يتذكر حقيبة بنية قرب الباب، لكنه غير متأكد إن كانت موجودة قبل المحطة الأخيرة أم بعدها."],["رسالة صوتية","صوت يقول «سيبها معاه لحد الصبح»، لكن الضمير قد يعود إلى الظرف أو إلى شخص كان مريضاً."],["تذكرة ممزقة","رقم المقعد ظاهر، لكن نصف التذكرة الآخر يحمل رقماً مختلفاً بخط اليد."],["تقرير صيانة","باب العربة لم يُفتح أثناء الرحلة، إلا أن حساسه أعاد إرسال إشارة قديمة بعد انقطاع الكهرباء."]]},
    {title:"موت مؤلف لم يكتب النهاية",intro:"عُثر على كاتب مشهور فاقداً للوعي في مكتبه، واختفت الصفحة الأخيرة من روايته. كل من حوله كان يعرف نهاية مختلفة، وكل نسخة تحمل توقيعاً صحيحاً.",setting:"دار نشر في وسط البلد",motive:"الصراع الحقيقي حول حقوق قصة قديمة استولى عليها أكثر من شخص.",twist:"الصفحة الأخيرة لم تكن تحتوي على اسم القاتل في الرواية؛ كانت تحتوي على اعتراف الكاتب بأنه لم يؤلف القصة من الأساس. أكثر شخص دافع عنه كان يعرف ذلك، لكنه لم يكن صاحب الاعتداء.",resolution:"تم ترتيب المشهد ليبدو كخلاف على مخطوطة. الاعتداء وقع قبل الوقت الذي ذكره الشهود، والصفحة أُخفيت في نسخة تجريبية أُرسلت إلى المطبعة. الاعتراف كشف الدافع لكنه لم يكن وحده كافياً لتحديد الفاعل.",evidence:[["مسودة عليها تعديلات","ثلاثة خطوط مختلفة على الصفحة نفسها. قد تكون تعاوناً تحريرياً أو محاولة لتقليد خط شخص آخر."],["بريد إلكتروني","رسالة بعنوان «النهاية اتغيرت» وصلت إلى أكثر من شخص، لكن المرفق فُتح من جهاز واحد لا يثبت هوية مستخدمه."],["تقرير إسعاف","وقت الإصابة تقديري ويتداخل مع وقت وصول شخصين، كما أن الساعة الطبية كانت متأخرة سبع دقائق."],["شهادة عامل المطبعة","يؤكد أنه استلم صفحة أخيرة، لكنه لا يتذكر إن كانت النسخة كاملة أم مجرد بروفة."],["مكالمة فائتة","مكالمة لم تُردّ من هاتف الكاتب إلى رقم محفوظ باسم مستعار، والاسم نفسه موجود في دفتر شخص آخر."]]},
    {title:"العشاء الأخير في فندق الميناء",intro:"أثناء عشاء مغلق، اختفى مفتاح خزنة الفندق وتلقى كل ضيف ظرفاً فارغاً. النادل الوحيد الذي رأى الطاولة يقول إن عدد الكؤوس لم يتغير.",setting:"فندق الميناء القديم",motive:"هناك من أراد أن يظن الجميع أن الخزنة تحتوي على شيء واحد، بينما كانت تحتوي على شيء آخر تماماً.",twist:"الخزنة لم تُفتح تلك الليلة. المفتاح اختفى ليجبر الضيوف على كشف ما يعتقدون أنه بداخلها؛ والظروف الفارغة كانت اختباراً لمعرفة من يعرف السر مسبقاً.",resolution:"الجريمة الأساسية كانت ابتزازاً منظماً لا سرقة مادية. الشخص الذي بدا أكثر ارتباكاً كان يعرف محتوى الخزنة من إشاعة قديمة، أما الفاعل فاستغل ردود الأفعال ليحدد من يمكن تهديده.",evidence:[["فاتورة العشاء","طلب إضافي سُجل باسم طاولة فارغة، لكن التوقيع يشبه توقيع أحد الضيوف ولا يطابقه تماماً."],["كاميرا الممر","التسجيل يظهر ظلاً يمر مرتين بفاصل قصير، ولا يمكن الجزم إن كان شخصاً واحداً أم انعكاساً."],["ظرف مختوم","الظرف لم يُفتح، لكن حافته تحمل أثراً من مسحوق موجود في غرفة الحسابات وغرفة التدبير."],["دفتر النادل","ملاحظة عن كأس تم تبديله، مع أن النادل يصر أن الكؤوس لم تغادر الطاولة."],["سجل الخزنة","لا توجد محاولة فتح، لكن ساعة النظام أعيد ضبطها في اليوم السابق."]]},
    {title:"قضية الكعكة الملكية",intro:"في مسابقة حلويات تلفزيونية، اختفت وصفة الحكم السرية واستُبدلت الكعكة الفائزة بكعكة تشبهها تماماً، لكن طعمها كان مالحاً. أربعة أشخاص اعترفوا بلمس الصينية لأسباب مختلفة.",setting:"استوديو برنامج طبخ مباشر",motive:"المطلوب لم يكن تخريب المسابقة فقط، بل جعل لجنة التحكيم تشك في نتيجة قديمة.",twist:"الكعكة المالحة لم تكن هي الكعكة المسروقة؛ كانت نسخة تجريبية صنعها الحكم نفسه ليكشف من يعرف الوصفة الأصلية. لكن أحد المتسابقين استغل الخطة ليبدل ظرف النتائج.",resolution:"حدثت عمليتان منفصلتان ظنهما الجميع جريمة واحدة: خدعة من الحكم، وتلاعب بالنتيجة من شخص آخر. الأدلة التي بدت متناقضة كانت صحيحة لأنها تخص حادثتين مختلفتين.",evidence:[["كاميرا المطبخ","ثلاثة أشخاص دخلوا منطقة التحضير في دقائق متقاربة، لكن الكاميرا لا تسجل ما كان بأيديهم."],["رسالة للمساعد","«ما تحطش الإضافة قبل الإشارة». لا يوجد ما يثبت إن كانت الإشارة صوتاً أم ضوءاً أم شخصاً."],["تقرير تذوق","الملح موزع داخل الخليط لا على السطح، ما يرجح أن التغيير حدث قبل الخَبز، إلا إذا كانت العينة قديمة."],["قائمة المشتريات","مكوّن غير معتاد طُلب مرتين باسمين مختلفين، وقد يكون خطأ مخزن أو طلباً متعمداً."],["شهادة المصور","رأى شخصاً يخرج بصينية فارغة، لكنه لا يستطيع تحديد إن كانت الصينية نفسها التي دخلت."]]},
    {title:"الطابق الذي لا يظهر في المصعد",intro:"في مبنى إداري، اختفى ملف يثبت ملكية طابق غير موجود في المخططات. المصعد توقف بين طابقين، وفي اللحظة نفسها وصلت رسالة من شخص أعلن الجميع وفاته.",setting:"برج المشرق الإداري",motive:"الملف يثبت أن جزءاً من المبنى كان يُستخدم خارج السجلات الرسمية.",twist:"الطابق السري لم يكن مكاناً مخفياً؛ كان اسماً داخلياً لغرفة أرشيف نُقلت بين الطوابق. رسالة المتوفى أُعدت قبل وفاته، لكن شخصاً أرسلها في توقيت جعلها تبدو حية.",resolution:"لم يكن هناك اختفاء من المبنى بل تغيير في تعريف المكان. التلاعب بالمخططات بدأ قبل سنوات، والجريمة الحالية كانت محاولة لمنع اكتشاف سلسلة من التوقيعات المزورة.",evidence:[["سجل المصعد","توقف المصعد لوقت أطول من المعتاد، لكن وزن الحمولة لا يتغير بما يكفي لإثبات صعود أو نزول أحد."],["رسالة مجدولة","الرسالة وصلت من حساب متوفى، لكن بياناتها تشير إلى أنها ربما أُعدت قبل أسابيع."],["مخطط ورقي","خط قلم رصاص يحدد مساحة غير موجودة في النسخة الرقمية، وقد يكون ملاحظة هندسية قديمة."],["تقرير أمن","بطاقة دخول استُخدمت مرتين خلال دقيقة واحدة في بوابتين متباعدتين؛ النظام معروف بتأخر المزامنة."],["شهادة عامل النظافة","سمع صوت آلة تصوير في غرفة قيل إنها مغلقة، لكنه لا يعرف إن كان الصوت من داخلها أم من الممر."]]},
    {title:"العرس الذي شهد مرتين",intro:"في حفل زفاف فاخر، اختفت ذاكرة الكاميرا التي تحتوي على تسجيل لحظة انقطاع الكهرباء. كل أفراد العائلتين لديهم صور من نفس الدقيقة، لكن ترتيب الأحداث مختلف.",setting:"قاعة اللوتس",motive:"أحدهم أراد محو دليل على تبديل هدية زفاف، لكن الهدية نفسها لم تكن ما يبحث عنه.",twist:"الهدية التي ظن الجميع أنها أصلية كانت نسخة أُعدت مسبقاً، والهدية الحقيقية خرجت من القاعة قبل انقطاع الكهرباء. العروس والعريس لم يكونا على علم بالخطة نفسها؛ كل منهما كان يحاول حماية الطرف الآخر من سر مختلف.",resolution:"الانقطاع لم يكن لحظة الجريمة بل غطاءً لإعادة ترتيب المشهد بعد وقوعها. الصور لم تكذب، لكنها التقطت زوايا مختلفة وأُفرغت من بيانات التوقيت عند مشاركتها.",evidence:[["ألبوم الصور","صورتان متشابهتان يظهر فيهما ترتيب الزهور مختلفاً، وقد يكون السبب تبديل الطاولة لا تبديل الوقت."],["رسالة تهنئة","وصلت قبل إعلان الزواج بدقائق، وفيها اسم قديم لأحد العروسين لم يستخدمه منذ سنوات."],["تقرير كهرباء","التيار انقطع في قاعة واحدة فقط، لكن ساعة لوحة التوزيع متقدمة عن ساعة الكاميرا."],["إفادة المصور","يقول إنه لم يغادر مكانه، بينما انعكاس عدسته يظهر في صورة التُقطت من الجهة المقابلة."],["سجل الهدايا","هدية بلا اسم مرسل وهدية أخرى مسجلة مرتين؛ قد يكون خطأ تنظيمياً أو تبديلاً مقصوداً."]]},
    {title:"الديك الذي عرف أكثر من اللازم",intro:"في مزرعة سياحية، اختفى دفتر الحسابات وظهر تسجيل يزعم أن الديك يصيح كلما اقترب صاحب المزرعة من الحقيقة. الجميع يضحك، لكن الأرقام لا تضحك.",setting:"مزرعة أبو ريشة",motive:"دفتر الحسابات يخفي اتفاقاً غير قانوني بين شركاء، لكن كل واحد يعتقد أن الآخر يحتفظ بالنسخة الوحيدة.",twist:"التسجيل لم يكن صوت الديك في الأصل؛ كان صفارة إنذار قديمة قُصت من تسجيل آخر. الديك صار شاهداً لأن شخصاً درّبه على الصياح عند سماع الصفارة، دون أن يعرف سبب ذلك.",resolution:"الدفتر لم يخرج من المزرعة. جرى إخفاؤه داخل غلاف سجل بيطري قديم، بينما صُنعت قصة الديك لصرف الانتباه عن اختلاف الحسابات. الشخص الذي أطلق التسجيل لم يكن بالضرورة من أخفى الدفتر.",evidence:[["تقرير بيطري","الديك تلقى علاجاً في يوم الواقعة، لكن التوقيت المكتوب بالقلم يختلف عن توقيت الختم."],["تسجيل صوتي","ثلاث صرخات متباعدة، بينها صوت معدني خافت قد يكون باباً أو أداة في المطبخ."],["دفتر الأعلاف","كمية العلف المسجلة لا تتفق مع عدد الحيوانات، لكن الوزن قد يكون تقريبياً."],["شهادة السائق","نقل صندوقاً ثقيلاً إلى المخزن، ولا يتذكر إن كان الصندوق ممتلئاً عند عودته."],["رسالة شريك","«خلي الديك يسكت الليلة». قد تكون مزحة داخلية، أو إشارة إلى التسجيل، أو تهديداً لشخص آخر."]]}
  ];
  const c=cases[Math.floor(Math.random()*cases.length)];
  const scale=playerCount<=5?"ملف محدود: الأدلة قليلة نسبياً، وكل تفصيلة قد تحمل أكثر من معنى.":playerCount<=10?"ملف متوسط: روايات متقاطعة وتوقيتات متضاربة، لا تعتمدوا على شاهد واحد.":"ملف واسع: توجد مسارات جانبية وشهادات متعارضة؛ ابحثوا عن التفصيلة التي تربطها جميعاً.";
  return {...c,intro:c.intro,clue:"راجعوا ترتيب الأحداث، لا مجرد الأشخاص الذين ظهروا في الدليل.",evidence:c.evidence.map((e,i)=>({type:e[0],title:"الدليل "+(i+1),body:e[1]})),relations:[],hasRelations:Math.random()<0.55};
}
function attachCaseCast(story, players) {
  if(!story || !players.length) return;
  const mafia=players.filter(p=>p.role==="مافيا"), citizens=players.filter(p=>p.role==="مواطن");
  const commonGoal=Math.random()<0.45, sharedMotive=story.motive;
  const citizenMotives=["كان يريد منع كشف خطأ قديم يهدد مستقبله.","كان يخشى خسارة ميراث أو شراكة لو ظهرت الحقيقة.","كان يحاول حماية شخص قريب منه من فضيحة.","كان يسعى لإخفاء تصرف جانبي لا علاقة له بالجريمة.","كان لديه سبب شخصي للانتقام من الضحية، لكنه لم يشارك في التنفيذ."];
  const secrets=["احتفظ برسالة لم يرسلها، وتوقيتها يضعه قرب مكان الواقعة.","غيّر روايته لحماية شخص آخر، لا لحماية نفسه بالضرورة.","يعرف تفصيلة عن الضحية لم يذكرها في البداية.","دخل المكان لسبب مشروع لكنه أخفى ذلك حتى لا يُساء فهمه.","ساعد شخصاً آخر دون أن يعرف خطته الحقيقية.","لديه خلاف مالي قديم مع الضحية لم يكن يعرفه بقية الحاضرين.","رأى جزءاً من الواقعة من زاوية جعلته يسيء فهم ما حدث.","أخفى دليلاً صغيراً لأنه ظن أنه سيورطه في أمر مختلف."];
  mafia.forEach((p,i)=>{p.caseMotive=commonGoal?sharedMotive:(i===0?sharedMotive:citizenMotives[(i+1)%citizenMotives.length]);p.caseSecret=secrets[(i+2)%secrets.length];p.caseRole=i===0?"أحد مدبري الجريمة":"شريك في تنفيذ الخطة";});
  citizens.forEach((p,i)=>{p.caseMotive=citizenMotives[i%citizenMotives.length];p.caseSecret=secrets[(i+Math.floor(Math.random()*secrets.length))%secrets.length];p.caseRole=["شاهد يخفي جزءاً من الحقيقة","صاحب مصلحة جانبية","حلقة وصل بين شخصين","شخص تم تضليله","حارس سر قديم"][i%5];});
  const involved=[...mafia,...citizens.filter(()=>Math.random()<0.58)].sort(()=>Math.random()-.5);
  const relationTypes=["صلة قرابة قديمة وخلاف على الميراث","زمالة عمل ومنافسة على ترقية","شراكة سابقة انتهت بخلاف مالي","عضوان في فريق رياضي وبينهما اتفاق لم يُعلن","صداقة قديمة يخفي أحد طرفيها حقيقة مهمة","علاقة مهنية بين فنان ووكيل أعماله","أحدهما وثق بالآخر ثم اكتشف أنه استُخدم"];
  story.relations=[]; if(players.length>2&&Math.random()<0.62){const pool=[...players].sort(()=>Math.random()-.5);const n=Math.min(Math.max(1,Math.floor(players.length/4)),3);for(let i=0;i<n&&pool.length>1;i++){const a=pool.shift(),b=pool.shift();story.relations.push({a:a.character,b:b.character,detail:relationTypes[Math.floor(Math.random()*relationTypes.length)]});}}
  const clueHooks=["سجل الوصول يثبت وجود "+(involved[0]||players[0]).character+" في النطاق، لكنه لا يثبت دخوله الغرفة.","هناك مصلحة مشتركة تربط "+(involved[1]||players[0]).character+" بشخص آخر، بينما توقيت الرسالة لا يحسم من بدأ التواصل.","أحد الشهود وصف "+(involved[2]||players[0]).character+" بأنه كان هادئاً على نحو لافت؛ وقد يكون ذلك اعتياداً لا دليلاً.","غرض مرتبط بـ"+(involved[3]||players[0]).character+" ظهر في مكان غير متوقع، لكن أكثر من شخص كان يستطيع نقله.","تتعارض رواية "+(involved[4]||players[0]).character+" مع تفصيلة صغيرة في التقرير، وقد يكون السبب ساعة غير مضبوطة."];
  story.relationDeck=story.relations;story.relations=[];
  story.evidence=(story.evidence||[]).slice(0,5).map((e,i)=>{const base=String(e.body||"").split(/(?<=[.!؟])\\s+/)[0];const short=base.length>145?base.slice(0,142)+"…":base;return {...e,title:["أثر غير مكتمل","شهادة متضاربة","سجل جانبي","تفصيلة من الموقع","معلومة ظهرت متأخراً"][i],body:short+" "+clueHooks[i]};});
  story.clueDeck=story.evidence; story.evidence=[story.clueDeck[0]]; story.clueIndex=0;
  story.ending={title:story.title,brief:story.resolution,twist:story.twist,planners:mafia.map(p=>({name:p.name,character:p.character})),motive:commonGoal?"الدافع المشترك: "+sharedMotive:mafia.map(p=>p.character+": "+p.caseMotive).join("؛ "),setting:story.setting};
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
    shuffled.forEach((p,i)=>{const original=r.players.find(x=>x.id===p.id);const character=shuffledCharacters[i%shuffledCharacters.length];original.role=i<mafiaCount?"مافيا":"مواطن";original.character=character[0];original.bio=character[1];original.eliminated=false;});
    if(r.story.hasRelations){const types=["قرايب ومش طايقين بعض","شركاء في مشروع قديم","صاحبين من أيام المدرسة","بينهم خلاف على فلوس","واحد شاف التاني في مكان الواقعة","جيران وعارفين أسرار بعض","زملاء شغل وفيه منافسة"];const pool=[...r.players];for(let i=0;i<Math.min(Math.floor(r.players.length/3),4)&&pool.length>1;i++){const x=pool.splice(Math.floor(Math.random()*pool.length),1)[0];const y=pool.splice(Math.floor(Math.random()*pool.length),1)[0];r.story.relations.push({a:x.character,b:y.character,detail:types[Math.floor(Math.random()*types.length)]});}}
    attachCaseCast(r.story,r.players);
    emitRoom(r); sendPrivate(r); cb({ok:true});
  });

  socket.on("game:phase", ({code,phase}) => {
    const r=rooms.get(code); if(!r || r.hostId!==socket.id) return;
    if(phase==="voting" && (r.phase==="story" || (r.phase==="results" && !r.winner))){const wasResults=r.phase==="results";r.phase="voting";r.round=(r.round||1)+(wasResults?1:0);r.votes={};if(wasResults&&r.story?.clueDeck?.[r.round-1]){r.story.clueIndex=r.round-1;r.story.evidence.push(r.story.clueDeck[r.round-1]);const relation=r.story.relationDeck?.[r.round-2];if(relation)r.story.relations.push(relation);}io.to(code).emit("game:round",{round:r.round});io.to(code).emit("game:clear-result");emitRoom(r);}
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
      io.to(code).emit("game:result",{round:r.round||1,eliminated:eliminated?{name:eliminated.name,character:eliminated.character,role:eliminated.role}:null,tie:isTie,winner,clue:r.story?.evidence?.[r.story.evidence.length-1]||null});
      if(winner){io.to(code).emit("game:final",{winner,lastEliminated:eliminated?{name:eliminated.name,character:eliminated.character,role:eliminated.role}:null,planners:r.players.filter(p=>p.role==="مافيا").map(p=>({name:p.name,character:p.character})),players:r.players.map(p=>({name:p.name,character:p.character,role:p.role,eliminated:!!p.eliminated,bio:p.bio,caseRole:p.caseRole,secret:p.caseSecret,motive:p.caseMotive})),storyBrief:r.story?.ending||null});}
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

  function removePlayer(room, player, socketToLeave) {
    const wasHost=room.hostId===player.id, leftName=player.name;
    room.players=room.players.filter(x=>x.id!==player.id);reconnectTokens.delete(player.token);
    const timer=disconnectTimers.get(player.token);if(timer)clearTimeout(timer);disconnectTimers.delete(player.token);if(room.votes)delete room.votes[player.id];
    io.to(room.code).emit("player:left",{name:leftName});
    if(wasHost&&room.players.length){room.hostId=room.players[0].id;io.to(room.code).emit("host:changed",{leftName,name:room.players[0].name});}
    if(socketToLeave)socketToLeave.leave(room.code);if(room.players.length)emitRoom(room);else rooms.delete(room.code);
  }
  socket.on("room:exit", ({code}, cb=()=>{}) => {const r=rooms.get(code);if(!r)return cb({ok:true});const p=r.players.find(x=>x.id===socket.id);if(!p)return cb({ok:true});removePlayer(r,p,socket);cb({ok:true});});

  socket.on("disconnect", () => {
    const token=socket.data.playerToken; if(!token) return;
    const info=reconnectTokens.get(token), r=info&&rooms.get(info.code); if(!r) return;
    const p=r.players.find(x=>x.token===token); if(!p) return;
    p.connected=false; emitRoom(r); io.to(r.code).emit("player:disconnected",{name:p.name});
    const timer=setTimeout(()=>{
      const still=rooms.get(r.code); if(!still) return;
      const idx=still.players.findIndex(x=>x.token===token);
      if(idx>=0){ const [gone]=still.players.splice(idx,1); reconnectTokens.delete(token); if(still.votes)delete still.votes[gone.id]; io.to(still.code).emit("player:left",{name:gone.name}); if(still.hostId===gone.id&&still.players.length){still.hostId=still.players[0].id;io.to(still.code).emit("host:changed",{leftName:gone.name,name:still.players[0].name});} if(still.players.length)emitRoom(still);else rooms.delete(still.code); }
      disconnectTimers.delete(token);
    },RECONNECT_GRACE_MS);
    disconnectTimers.set(token,timer);
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`Mafia game listening on ${PORT}`));
