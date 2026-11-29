# CLAUDE.md

## הפרויקט
אפליקציית עריכת וידאו PWA ל-iPhone 16 Pro (iOS 26+), ‏Safari, עברית RTL, מצב כהה.
המפרט המלא: `claude-code-prompt-video-editor.md` על שולחן העבודה של המשתמש (מחוץ ל-repo).
המשתמש לא מתכנת: לדבר איתו בעברית פשוטה, צעד אחד בכל פעם, ולשאול לפני כל פעולה. לא עוברים שלב בלי אישור שלו.

## כללים מחייבים
- ה-repo ציבורי: אסור להכניס מפתחות, מידע אישי או קובצי וידאו. `.gitignore` חוסם mp4/mov.
- עלות אפס: בלי שרת, מנוי או API בתשלום.
- לא לכתוב "עובד" על HEVC, ביצועים או שמירה לגלריה לפני שהמשתמש אישר על הטלפון.
- בדיווח להפריד בין "נבדק", "לא נבדק" ו"לא ידוע".
- גרסאות נעולות (save-exact) וישנות לפחות שבועיים בזמן הבחירה.

## היקף
עורך מלא בהשראת CapCut. הפירוט נמצא ב-`docs/FEATURES.md`, והוא גובר על המפרט המקורי בכל מה שקשור להיקף.
המשתמש רוצה בגרסה לטיול: כתוביות ופונטים, אפקטים ומעברים, Voiceover ושמע, עריכה אוטומטית ב-AI, וקריינות בקול AI.
כתוביות אוטומטיות בשתי דרכים: Gemini כשיש רשת, ומודל על הטלפון כשאין.

## מצב
- **שלב 0 (בדיקת היתכנות):** דף נבנה ונבדק ב-Playwright. מחכה לבדיקה על הטלפון.
- שלבים 1-5: לא התחילו.

## מפת קבצים (לקרוא את זה קודם, ולפתוח רק את הקובץ הרלוונטי)
```
index.html                     נקודת הכניסה. כרגע טוען את src/apps/feasibility/main.ts
public/                        manifest, ובהמשך אייקונים
src/
  engine/                      עיבוד וידאו ושמע, בלי UI. ה-UI מייבא רק מ-engine/index.ts
    input.ts                   פתיחת קובץ לקריאה בזרימה
    probe.ts                   פרטי קליפ: קידוד, עומק צבע, רזולוציה, fps, צבע, שמע
    decode.ts                  מדידת מהירות פענוח
    export.ts                  ייצוא MP4 (H.264+AAC), AAC חלופי, ניקוי
    storage.ts                 OPFS: כתיבה בזרימה ובדיקת העתקה
  apps/feasibility/            דף שלב 0
    main.ts                    ניווט בין 4 השלבים, כפתור ראשי, סיכום
    checks.ts                  בדיקות יכולות המכשיר
    report.ts                  תוצאות ובניית הדוח
    feasibility.css            עיצוב הדף
  styles/tokens.css            צבעים, פונט וסגנון בסיס משותפים לכל המסכים
tests/e2e/                     Playwright. הקליפים לבדיקה נוצרים ב-global-setup.ts
docs/FEATURES.md               היקף הפיצ'רים
```
**מבנה מתוכנן לעורך** (ליצור תיקייה רק כשיש בה קוד):
- `src/project/`: סכמת "תוכנית העריכה" (JSON), בדיקת תקינות, Undo/Redo ושמירה אוטומטית.
- `src/apps/editor/`: מסך העורך. בתוכו `timeline/`, `preview/`, `toolbar/` ו-`panels/`.
- `src/features/<name>/`: פיצ'ר אחד בכל תיקייה (`captions`, `text`, `effects`, `audio`, `ai`). כל אחד מכיל את הלוגיקה ואת הפאנל שלו.
- `src/ui/`: רכיבי ממשק משותפים (כפתור, גיליון תחתון, הסבר לכלי).
- `src/lib/`: עזרים כלליים (פורמט זמן, לוג שגיאות).

**כללים:** קובץ עד בערך 300 שורות. engine לא נוגע ב-DOM. פיצ'ר לא מייבא מפיצ'ר אחר, רק מ-`engine`, ‏`project`, ‏`ui` או `lib`.

## טכני
- Vite 8.3.8, ‏TypeScript 7.0.2, ‏Mediabunny 1.66.0 ‏(MPL-2.0), ‏@mediabunny/aac-encoder 1.66.0 ‏(MPL-2.0, נטען רק אם אין AAC מובנה), ‏Rubik ‏(@fontsource-variable 5.3.0, ‏OFL), ‏Playwright 1.65.1.
- ייצוא: H.264 ‏1080x1920 ‏30fps + AAC ‏48kHz stereo, נכתב בזרימה ל-OPFS (או לזיכרון אם אין createWritable).
- `base` ב-Vite הוא `/video-editor/`. פריסה דרך `.github/workflows/deploy.yml` ל-GitHub Pages.
- בדיקות: `npm test` (הכל) או `npm run typecheck`. הקליפים לבדיקה נוצרים ב-ffmpeg ל-`test-results/fixtures` (לא נכנסים ל-Git).
- Playwright WebKit על Windows לא כולל קודקים של וידאו. רק Chromium מריץ את הייצוא המלא. זה לא מייצג את ה-iPhone.

## ממצאי מחקר (2026-11-29)
- AudioEncoder ב-Safari ל-iOS: לפי caniuse נתמך מ-26.0.
- OpenReel Video ‏(MIT, בטא, בלי עיצוב לנייד) ו-OpenCut Classic (ארכיון, נסגר ב-05/2026): לא בונים עליהם.
- Gemini בחינם (aistudio.google.com/docs/pricing): למשל `gemini-3.5-flash-lite`, `gemini-2.5-flash`. בשכבה החינמית הנתונים משמשים לשיפור המוצרים. המכסות לכל מודל לא מפורסמות בדף הציבורי.
