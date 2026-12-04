# CLAUDE.md

## הפרויקט
עורך וידאו ידני ל-iPhone בהשראת הנוחות של CapCut (PWA, ‏iPhone 16 Pro, ‏iOS 26+, ‏Safari), בעברית RTL ובמצב כהה.
המפרט המקורי: `claude-code-prompt-video-editor.md` על שולחן העבודה של המשתמש (מחוץ ל-repo).
המשתמש לא מתכנת: לדבר איתו בעברית פשוטה, צעד אחד בכל פעם, ולשאול לפני כל פעולה. אין להעלות (push) בלי אישור שלו.

## כללים מחייבים
- ה-repo ציבורי: אסור להכניס מפתחות, מידע אישי או קובצי וידאו. `.gitignore` חוסם mp4/mov.
- עלות אפס: בלי שרת, מנוי או API בתשלום. אין לקחת נכסים של CapCut.
- לא לכתוב "עובד" על HEVC, ביצועים או שמירה לגלריה לפני שהמשתמש אישר על הטלפון.
- בדיווח להפריד בין "נבדק", "לא נבדק" ו"לא ידוע".
- גרסאות נעולות (save-exact) וישנות לפחות שבועיים בזמן הבחירה.
- ב-Windows הזה `python` הוא רק קיצור של ה-Store ולא עובד. עורכים קבצים עם כלי העריכה או עם sed.

## היקף
הפירוט ב-`docs/FEATURES.md`. הוא גובר על המפרט המקורי בכל מה שקשור להיקף.
סדר העבודה: קודם עורך ידני מלא, ואחריו התוספים: כתוביות אוטומטיות (Gemini ועל הטלפון), AI שעורך לבד, קריינות בקול AI וצ'אט.

## מצב (2026-11-29)
- **עורך ידני, גרסה 1 (פורסם ב-https://mogli2306.github.io/video-editor/ ‏2026-11-29):** ייבוא קליפים, ציר זמן עם תמונות ממוזערות, נגינה, פיצול, חיתוך בגרירת קצוות, הזזה בלחיצה ארוכה, זום בצביטה, מהירות, עוצמה, מסגור ל-9:16, פילטרים, מעברים, טקסט (6 פונטים, פונט משלך, סגנון ואנימציה), מוזיקה, הקלטת קול, Undo/Redo, שמירה אוטומטית וייצוא MP4.
  - **נבדק:** ב-Chromium בגודל טלפון (Playwright, ובחלונית התצוגה). הייצוא יצא H.264 עם AAC, ‏1080x1920, ‏30fps.
  - **לא נבדק:** כל דבר על ה-iPhone עצמו (HEVC, ‏Safari, ‏ctx.filter על OffscreenCanvas, הקלטה, גיליון שיתוף, ביצועים).
- **שלב התוספים (AI):** סדר מאושר: הגדרות וחיבור ← כתוביות (Gemini, ואחר כך Whisper על הטלפון, המשתמש מסכים להורדה של כ-250MB) ← קול AI ← עריכה אוטומטית ← צ'אט. המשתמש ביקש לעשות את הבדיקה האמיתית על הטלפון בסוף.
  - שלב 1 (הגדרות, לקוח, אישור לפני שליחה): נבנה ונבדק.
  - נבדק מהדפדפן (2026-11-29): ‏CORS עובד ל-generateContent ול-interactions, והכותרת Api-Revision נחסמת. עם מפתח אמיתי: `gemini-3.5-flash-lite` עונה תוך שנייה (ברירת המחדל). ‏`gemini-3.8-flash` לא ענה 2 דקות. ‏`gemini-2.5-flash-lite` "לא זמין למשתמשים חדשים". ‏TTS עם `gemini-3.8-flash-tts` והקול Kore החזיר WAV בעברית תוך 2.3 שניות. ‏responseSchema עוד לא נבדק.
  - למשתמש יש מפתח, והוא שמור בחלונית הדפדפן (localhost:5190). המפתח לא מתחיל ב-AIza, אז לא להניח פורמט.
  - שלב 2 (כתוביות דרך Gemini): נבנה. בדיקה אמיתית: קריינות AI בעברית תומללה נכון לגמרי תוך 2 שניות, עם תזמון מדויק. ‏responseSchema (JSON schema באותיות קטנות) עובד. כתוביות הן TextItem עם `caption: true`.
  - שלב 3 (כתוביות על הטלפון): נבנה. במחשב, בחלונית: ההורדה (252MB) עברה. אותה קריינות תומללה תוך 38 שניות (כולל טעינת המודל) עם תזמון נכון. "מאצ'ו פיצ'ו" יצא שגוי, וזו מגבלה של המודל הקטן בעברית. המהירות על iPhone לא ידועה.
  - שלב 4 (קול AI): נבנה (`features/ai/VoicePanel.tsx`): 6 קולות, 4 טונים, השמעה והוספה במקום הסמן. בדיקה אמיתית: נאמר רק המשפט, בלי הוראת הטון.
  - שלב 5 (עריכה אוטומטית): נבנה. בדיקה אמיתית על 3 קליפי בדיקה: הניתוח על הטלפון לקח 2.5 שניות. ‏Gemini זיהה נכון את הדיבור עם זמנים, ואת הקליפים החשוכים ואת תבנית הבדיקה. שאל שאלה אחת, הציע תוכנית, והטיוטה נחתכה בדיוק בגבולות המשפטים. הקליפים נשלחים כפריימים קטנים ושמע, לא כווידאו.
  - שלב 6 (צ'אט עריכה): נבנה. בדיקה אמיתית: "תוריד את הקטע עם האוטובוס" מצא את הקליפ הנכון לפי הדיבור. על "מוזיקה מספוטיפיי" ענה בכנות שאי אפשר. פילטר וכתוביות הוחלו רק אחרי אישור. ב-askSend יש עכשיו session: אפשר לסמן "לא לשאול שוב" עד סגירת האפליקציה (רק בצ'אט).
  - **כל התוספים נבנו ופורסמו (2026-11-29).** המשתמש ביקש לבדוק על ה-iPhone רק בסוף.
- **שלב ליטוש (הושלם ופורסם 2026-12-03):** נעשה: עבודה בלי אינטרנט (`src/sw-template.js` ופלאגין ב-`vite.config.ts`), אייקון ומסך פתיחה (`scripts/make-icons.mjs`), לוג שגיאות (`src/lib/log.ts`), מסך אחסון וגיבוי (`features/storage/StoragePanel.tsx`), הודעה על עבודה שנקטעה (`src/lib/jobs.ts`).
  - נעשה גם (2026-12-01):
    - תנועה (Clip.motion, `frameAt` ב-look.ts) ושינוי מהירות הדרגתי (Clip.ramp, `sourceAt`/`localAt`/`rateAt` ב-types.ts, נבדק ב-`tests/unit/ramp.test.ts`). בקליפ עם ramp הקול מושתק.
    - מיקס שמע בשלושה מעברים (render.ts): fade של 30ms רק על קול הקליפים, זיהוי דיבור, ומוזיקה שיורדת ל-30% בזמן דיבור. נמדד: יחס 0.33. ‏fade in/out למוזיקה. בתצוגה המקדימה ההנמכה מגיבה רק לקריינות.
    - אפקטים (Clip.effect: shake, punch, vhs, vignette, blur-bg) עם `effectMotion`/`drawEffectOverlay`/`containRect`. רקע מטושטש = הקטנה והגדלה (בלי ctx.filter).
    - וידאו בתוך וידאו (Project.overlays, ‏`panels/OverlayPanel.tsx`, ‏`addLayer`). שכבת וידאו בלי קול.
    - בדיקת עומס במחשב (Chromium, בחלונית): 20 קליפים של 1080p, ‏15 דקות. הייבוא לקח 1.3 שניות. ייצוא של 90 שניות לקח 87 שניות (כמו זמן אמת), והקובץ יצא תקין, 129MB. הזיכרון נשאר עד 208MB. תוקן בדרך: תמונות ממוזערות (עד 12 לקליפ, קליפ אחד בכל פעם). על iPhone עם 4K HEVC: לא נבדק.
  - ייצוא שנקטע מתחיל מחדש, ולא ממשיך מהאמצע. ניתוח שנקטע ממשיך, כי כל קליפ שכבר נותח נשמר.
  - סיכון שעוד לא נבדק: ‏ctx.filter על OffscreenCanvas ב-Safari. אם אינו נתמך, פילטרים ומעבר טשטוש לא יופיעו בייצוא. לבדוק בבדיקה על הטלפון.
  - בדיקות בחלונית: `window.__dev` (רק בפיתוח) נותן גישה ל-actions, ‏store, ‏gemini ו-state של המופע שרץ. ייבוא מודולים ישירות יוצר עותק נפרד.
  - כשבודקים שליחה בשם המשתמש, אחר כך להחזיר את `privacyAccepted` ל-false, כדי שהוא יראה את הודעת הפרטיות בעצמו.
- **אבחון:** דף הבדיקה של שלב 0 עבר ל-`diagnostics.html`, ויש אליו קישור מהתפריט.
- **שיפור מול המתחרים (2026-12-03, עוד לא הועלה):** מחקר על CapCut, ‏VN, ‏InShot ו-Instagram Edits (ראה `docs/FEATURES.md`). נוסף:
  - כמה פרויקטים: `store.ts` (‏`projects`, ‏`newProject`, ‏`openProject`, ‏`deleteProject`...), ‏`panels/ProjectsPanel.tsx`. כל פרויקט שמור ב-IndexedDB תחת `project:<id>`, והרשימה תחת `projects:index`. הפרויקט הישן עובר אליהם אוטומטית.
  - התאמת צבע (Clip.adjust, ‏`AdjustPanel`), גל קול בציר הזמן (`timeline/Wave.tsx`, ‏`library.waveform`), הסרת שתיקות (`actions.removeSilences`), זיהוי קצב וסנכרון לקצב (`engine/beats.ts`, ‏`features/audio/BeatPanel.tsx`, עם בדיקה ב-`tests/unit/beats.test.ts`).
  - עצירת תמונה (Clip.freeze), מראה (Clip.flip), החלפת קליפ, הצמדת טקסט למרכז עם קו עזר, אימוג'י, ייצוא ב-30 או 60 פריימים לשנייה ובאיכות מקסימלית.
  - אפקטי קול (`engine/voicefx.ts`, ‏Clip.voice ו-AudioItem.voice), אפקטים קוליים שנוצרים על המכשיר (`engine/sfx.ts`, ‏`features/audio/SfxPanel.tsx`, ‏AudioItem.kind 'sfx'), והדגשת מילת מפתח בכתוביות (TextItem.keyword ו-highlightColor).
  - הצ'אט מכיר גם effect, ‏motion, ‏mirror, ‏voice ו-adjust.
  - לא נבנה: מסך ירוק והסרת רקע, כי דורשים עיבוד כבד לכל פיקסל. גם keyframes ידניים מלאים לא נבנו (יש תנועות מוכנות).
  - המפתח של Gemini כבר לא שמור בחלונית הדפדפן (2026-12-03). בדיקה אמיתית של הצ'אט החדש לא נעשתה, רק עם תשובה מדומה.

## מפת קבצים (לקרוא את זה קודם, ולפתוח רק את הקובץ הרלוונטי)
```
index.html                     העורך (טוען את src/apps/editor/main.tsx)
diagnostics.html               דף האבחון (טוען את src/apps/feasibility/main.ts)
src/
  project/                     תוכנית העריכה: מקור האמת היחיד
    types.ts                   הסכמה (Clip, TextItem, AudioItem, Project), layout/clipAt, validate
    store.ts                   מצב, change() לשינוי שאפשר לבטל, live()+commit() לסליידרים, undo/redo, שמירה ל-IndexedDB
  engine/                      עיבוד מדיה בלי UI (Mediabunny ו-WebCodecs)
    library.ts                 ייבוא קבצים, העתקה ל-OPFS, שחזור אחרי סגירה, תמונות ממוזערות
    look.ts                    כללי מראה שהתצוגה והייצוא חולקים: פילטרים, מסגור, מעברים, ציור טקסט, פונטים, אזור בטוח של TikTok
    render.ts                  ייצוא הפרויקט ל-MP4: מיקס שמע (כולל fade של 30ms בחיתוכים) וציור פריים אחרי פריים
    input.ts / probe.ts / decode.ts / export.ts / storage.ts   קריאה בזרימה, פרטי קליפ, בדיקות, AAC חלופי, OPFS
  apps/editor/                 מסך העורך (Preact)
    main.tsx                   הפעלה, שחזור, שמירה כשהאפליקציה עוברת לרקע
    App.tsx                    פריסת המסך, ומיפוי שם פאנל לרכיב (PANELS)
    state.ts                   מצב ממשק: בחירה, פאנל פתוח, זום ציר הזמן, הודעות
    actions.ts                 פעולות: הוספת קליפים, פיצול, מחיקה, שכפול, טקסט, מוזיקה, קריינות
    editor.css                 כל העיצוב של העורך
    preview/player.ts          נגן התצוגה: 2 אלמנטים של וידאו לסירוגין, ושמע דרך Web Audio
    preview/Preview.tsx        במת 9:16, מסגור, פילטר, מעבר, טקסט על canvas, גרירת טקסט
    timeline/Timeline.tsx      ציר הזמן: סמן קבוע באמצע, גלילה, צביטה, חיתוך, הזזה, פסי טקסט ושמע
    toolbar/Toolbar.tsx        סרגל הכלים התחתון לפי מה שנבחר
    panels/ClipPanels.tsx      מהירות, עוצמה, מסגור
    panels/MenuPanel.tsx       תפריט: פרויקט חדש, הגדרות AI, אחסון, אבחון
    panels/OverlayPanel.tsx    שכבה (וידאו בתוך וידאו): גודל, מיקום, משך, פינות, מסגרת
    ui/Sheet.tsx               גיליון תחתון עם כפתור הסבר (?), Slider, Chips
    ui/icons.tsx, ui/format.ts אייקונים מקוריים, פורמט זמן
  features/                    פיצ'ר אחד בכל תיקייה
    effects/EffectPanels.tsx   פילטר ומעבר
    text/TextPanels.tsx        עריכה, סגנון ואנימציה של טקסט
    text/fonts.ts              פונטים מובנים ופונט משלך (נשמר ב-IndexedDB)
    audio/AudioPanels.tsx      עוצמת מוזיקה וקריינות, הקלטה
    export/ExportPanel.tsx     מסך הייצוא והשמירה לגלריה
    ai/settings.ts             הגדרות AI ב-localStorage (מפתח, מודלים, חיסכון בנתונים), redact() שמסתיר מפתחות
    ai/gemini.ts               לקוח Gemini מהדפדפן: generateText/generateJson/speak, המתנה וניסיון חוזר ב-429, שגיאות בעברית
    ai/AiSettingsPanel.tsx     מסך הגדרות AI (מהתפריט)
    ai/VoicePanel.tsx          קול AI: טקסט, קול, טון, השמעה, הוספה לציר הזמן
    ai/consent.tsx             askSend(): חלון "מה נשלח ובאיזה גודל" לפני כל שליחה, עם הודעת פרטיות בפעם הראשונה
    captions/transcribe.ts     כתוביות: מיקס דיבור (בלי מוזיקה) ל-WAV ‏16kHz, שליחה ל-Gemini בחלקים של 5 דקות, הצמדת תחילת כתובית לעוצמת הקול, פיצול מאוזן
    captions/CaptionsPanel.tsx מסך הכתוביות: בחירת מנוע (Gemini או הטלפון), שפה, הורדת מודל, 4 סגנונות, גודל וגובה, רשימה לעריכה
    captions/local.ts          כתוביות על הטלפון: הורדה חד-פעמית, הרצת ה-worker, סינון "תודה רבה" שלא נאמר, קיבוץ מילים, השלמת סופים לפי עוצמה
    captions/whisper.worker.ts Whisper ב-worker: ‏Transformers.js 4.3.2, ‏onnx-community/whisper-small q8 (כ-252MB), ‏WASM חוט אחד, קובצי ORT ארוזים באפליקציה
    autoedit/analyze-local.ts  ניתוח על הטלפון: פריים ברוחב 320px כל 1 עד 3 שניות, חושך, טשטוש, תנועה, שקט, ושמע 16kHz
    autoedit/analyze-ai.ts     ניתוח של כל קליפ ב-Gemini (תיאור, ציון, רגעים טובים, דיבור, מה לא להשתמש), נשמר ב-IndexedDB לפי שם, גודל ואורך
    autoedit/plan.ts           4 סגנונות, makePlan (עד 3 שאלות + תוכנית בעברית), makeEdit (רשימת קטעים עם סיבה)
    autoedit/apply.ts          החלה על הפרויקט: הרחבה לגבולות משפט, מעברים לפי סגנון, כותרת פתיחה, כתוביות מהדיבור
    autoedit/AutoEditPanel.tsx אשף: בחירה ← ניתוח ← שאלות ← תוכנית ← טיוטה ← סיבות / ביטול
    chat/ops.ts                צ'אט: סכמת פעולות (trim, delete, move, speed, volume, filter, transition, טקסטים, כתוביות), applyOps על עותק, diff בעברית
    chat/ChatPanel.tsx         מסך הצ'אט: הודעות, "מה ישתנה", אישור או ביטול, ותשובה כנה כשמשהו לא נתמך
  engine/wav.ts                toWav() (מונו 16-bit) ו-energy() (עוצמה כל 20ms)
    storage/StoragePanel.tsx   אחסון, ניקוי, גיבוי ושחזור, חיבור מחדש של קבצים חסרים, העתקת דוח שגיאות
  lib/log.ts                   לוג שגיאות (בלי מפתחות) ו-report()
  lib/jobs.ts                  סימון עבודה ארוכה שרצה, כדי לדעת אם נקטעה
  sw-template.js               service worker לעבודה בלי אינטרנט (vite.config.ts ממלא אותו בזמן build)
  apps/feasibility/            דף האבחון (שלב 0)
  styles/tokens.css            צבעים, פונט ובסיס משותפים. מראה מקצועי כהה (12/2026): רקע שחור, בחירה ונקודות אחיזה בלבן (--sel), כפתור פעולה כחול (--sun), אייקונים דקים (1.6), בלי מיתוג של אפליקציה אחרת
tests/e2e/                     Playwright: editor.spec.ts, feasibility.spec.ts, global-setup.ts (יוצר קליפים לבדיקה ב-ffmpeg)
docs/FEATURES.md               היקף הפיצ'רים
```
**מבנה מתוכנן:** ‏`features/captions/` (כתוביות אוטומטיות), ‏`features/ai/` (עריכה אוטומטית, צ'אט, קול AI), ‏`src/lib/` לעזרים כלליים.

**כללים:** קובץ עד בערך 300 שורות (חריג: `apps/feasibility/main.ts`, דף זמני). ‏engine לא נוגע ב-DOM. פיצ'ר לא מייבא מפיצ'ר אחר (חוץ מ-`features/ai`, שמשמש את כולם, ו-`splitLong` מ-captions), רק מ-`engine`, ‏`project`, ‏`apps/editor/state`, ‏`apps/editor/ui` ו-`apps/editor/preview/player`.
**איך מוסיפים כלי:** פאנל חדש בתיקיית הפיצ'ר, שם ב-`Panel` ב-`state.ts`, רישום ב-`PANELS` ב-`App.tsx`, וכפתור ב-`Toolbar.tsx`.

## טכני
- Vite 8.3.8, ‏TypeScript 7.0.2, ‏Preact 11.2.0, ‏@huggingface/transformers 4.3.2 (Apache-2.0), ‏onnxruntime-web 1.31.0-dev.20260914 (MIT), ‏@preact/signals 2.11.4, ‏idb-keyval 6.3.0, ‏Mediabunny 1.66.0 ‏(MPL-2.0), ‏@mediabunny/aac-encoder 1.66.0 (נטען רק אם אין AAC מובנה), פונטים Fontsource 5.3.0 ‏(OFL): Rubik, ‏Heebo, ‏Assistant, ‏Secular One, ‏Suez One, ‏Karantina. ‏Playwright 1.65.1.
- ייצוא: H.264 ‏1080x1920 ‏30fps + AAC ‏48kHz stereo, נכתב בזרימה ל-OPFS (או לזיכרון אם אין createWritable).
- `base` ב-Vite הוא `/video-editor/`. ה-build הוא multi-page (‏index ו-diagnostics). פריסה דרך `.github/workflows/deploy.yml`.
- פיתוח: `npm run dev`. בחלונית התצוגה: שרת "video-editor" (פורט 5190) ב-`../.claude/launch.json`. בזמן פיתוח `window.__addClips(files)` מוסיף קליפים בלי בורר קבצים.
- בדיקות: `npm test` (הכל) או `npm run typecheck`. הקליפים לבדיקה נוצרים ב-ffmpeg ל-`tests/fixtures` (לא נכנסים ל-Git).
- ב-Playwright, ‏WebKit על Windows לא כולל קודקים של וידאו, ולכן רק Chromium מריץ ייבוא וייצוא. זה לא מייצג את ה-iPhone.

## ממצאי מחקר (2026-11-29)
- AudioEncoder ב-Safari ל-iOS: לפי caniuse נתמך מ-26.0.
- OpenReel Video ‏(MIT, בטא, בלי עיצוב לנייד) ו-OpenCut Classic (ארכיון, נסגר ב-05/2026): לא בונים עליהם.
- Gemini בחינם (aistudio.google.com/docs/pricing): למשל `gemini-3.5-flash-lite`, `gemini-2.5-flash`. בשכבה החינמית הנתונים משמשים לשיפור המוצרים. המכסות לכל מודל לא מפורסמות בדף הציבורי.
- **פורמט ואחסון (2026-12-04):**
  - `Project.format` קובע את הצורה: 9:16, ‏4:5, ‏1:1 או 16:9. `OUTPUT` ב-types.ts משתנה לפיו דרך `setOutputFormat`, ו-effect ב-store שומר על ההתאמה.
  - `Clip.fit` הוא 'fill' (ממלא את המסך וחותך) או 'fit' (תמונה מלאה על רקע מטושטש). `isFit()` מחשיב גם את האפקט הישן blur-bg.
  - `features/format/FormatPanel.tsx` נפתח אחרי הייבוא הראשון, ואחרי ייבוא של קליפ שצורתו לא מתאימה (`fitQueue`). הוא מראה באדום מה נחתך ובכמה אחוזים, ושום דבר לא משתנה עד "אישור". `library.poster()` נותן תמונת תצוגה חדה.
  - העתקת קבצים לאחסון: אם אין createWritable, ההעתקה עוברת ל-`engine/opfs-writer.worker.ts` (createSyncAccessHandle). ההודעה מבדילה בין 'full' ל-'failed'. בדיקת המקום מראש (estimate) הוסרה, כי בספארי היא נתנה "אין מקום" שגוי.
  - הודעות (toast) לא חוסמות נגיעות בציר הזמן.
  - בציר הזמן: גרירת ידיות מקצרת את הקליפ, והקליפים שאחריו זזים איתו. לחיצה לא מבטלת בחירה. כפתורי המעבר מוסתרים כשקליפ בחור. בחלון המעבר יש מחיקה.
- **עריכה בציר הזמן כמו CapCut (2026-12-04):**
  - `timeline/drag.ts` (`dragEdge`, ‏`trimming`) מטפל בגרירת קצה: התוכן נגלל לבד ליד שולי המסך, והקצה נצמד לסמן. בזמן הגרירה התצוגה מראה את הפריים שבקצה.
  - בקיצור ההתחלה של קליפ, `tl-content` זז ב-shift, כך שהסוף והקליפים שאחריו נשארים במקומם. בשחרור ה-scroll מתוקן כך ששום דבר לא קופץ.
  - `.clip-body` חותך את התמונות הממוזערות בגבולות הקליפ. זה היה הבאג: בקליפ בחור הן ברחו החוצה, ונראה כאילו נחתך הסוף.
  - לטקסט, מוזיקה ושכבות יש ידיות קיצור (`.p-in`/`.p-out`) וגם פיצול. פיצול בלי בחירה מפצל את הקליפ שמתחת לסמן ובוחר את החלק הימני.
  - הזזת קליפ: לחיצה ארוכה פותחת את `timeline/Reorder.tsx`, שבו כל הקליפים הופכים לריבועים בשורה אחת.
  - ‏`store.rollback()` מבטל עריכה חיה כשהגרירה בוטלה.
  - הרטט (`navigator.vibrate`) לא נתמך באייפון, ושם הוא פשוט לא עושה כלום.
- **כלים מקצועיים כמו בפרימיום של CapCut (2026-12-04, עוד לא הועלה):** המשתמש בחר את כל 12 הכלים.
  - ספריות: 21 פונטים (15 חדשים, Fontsource 5.3.0), ‏15 פילטרים, ‏12 מעברים, ‏12 אפקטים ו-9 אנימציות טקסט.
  - כתוביות מילה אחרי מילה: `TextItem.karaoke` (highlight, ‏pop, ‏box, ‏reveal). זמן המילה מחושב לפי אורך המילים בתוך הכתובית, ב-`drawTexts`.
  - `apps/editor/clip-actions.ts` מכיל את הפעולות הבאות:
    - היפוך (`engine/reverse.ts`): קובץ חדש, עד דקה, 4K יורד ל-1080p.
    - חילוץ קול: פס קריינות שמצביע על אותו קובץ וידאו, והקליפ מושתק. רק במהירות 1x.
    - הפחתת רעשים (`engine/denoise.ts`): spectral gating בלי ספרייה, בבדיקה הרעש ירד ב-20.6dB והקול נשאר 99%. התוצאה היא WAV חדש.
    - קייפריימים ומסגור חכם לפי פנים.
  - קייפריימים (`project/keys.ts`): לקליפ (מיקום וזום, זמן מקור), לשכבה (מיקום, גודל, אטימות) ולטקסט (מיקום וגודל). כשיש נקודות, עריכה נכנסת לנקודה שבסמן (`setKeyed`). יהלומים צהובים (`.kf`) בציר הזמן.
  - שכבות (`engine/layer.ts`, ‏`drawLayer`): מסכות, מיזוג, אטימות, מסך ירוק עם "זיהוי אוטומטי" והסרת רקע. בתצוגה זה מצויר על `.stage-layers` עם mix-blend-mode, ושכבת הווידאו עצמה שקופה.
  - AI על הטלפון (`engine/vision.ts`, ‏@mediapipe/tasks-vision 1.2.3, ‏Apache-2.0): הסרת רקע (selfie_segmenter) ומסגור חכם (blaze_face). ה-wasm ‏(14MB) ארוז ונטען רק בשימוש. המודלים (כחצי מגה) יורדים פעם אחת מ-storage.googleapis.com ונשמרים ב-Cache ‏`ai-models-v1`. שום תמונה לא יוצאת מהטלפון.
  - תבניות (`features/templates/`): 8 סגנונות מקוריים, החלה בשינוי אחד (Undo מחזיר). כותרת התבנית היא טקסט עם id שמתחיל ב-`tpl-title`.
  - ייצוא 4K: `RenderOptions.scale = 2`. הכל מצויר בקואורדינטות 1080 עם setTransform. האפשרות מוצגת רק אם `canExport4K()` (`VideoEncoder.isConfigSupported`).
  - **נבדק בחלונית:** קריוקי, היפוך (הפריימים הפוכים), חילוץ קול, ייצוא 4K ‏(2160x3840 והטקסט במקום), מסך ירוק עם זיהוי אוטומטי בתצוגה ובייצוא, מסכת לב עם מיזוג, קייפריים זום בייצוא, הפחתת רעשים, תבניות, וטעינת מודלי ה-AI.
  - **לא נבדק:**
    - הסרת רקע ומסגור חכם על אדם אמיתי (קליפי הבדיקה סינתטיים).
    - כל דבר על iPhone: מהירות, זיכרון, 4K ב-Safari.
  - תוקן בדרך: תמונת שכבה לא הופיעה אחרי פתיחה מחדש, כי ה-bitmap התבקש לפני שחזור הקובץ.
  - `tsconfig` כולל `allowImportingTsExtensions`, כדי שבדיקות Node יוכלו לייבא את `project/keys.ts`.
