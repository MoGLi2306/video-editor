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

## מצב
- **שלב 0 (בדיקת היתכנות):** דף נבנה ונבדק ב-Playwright. מחכה לבדיקה על הטלפון.
- שלבים 1-5: לא התחילו.

## טכני
- Vite 8.3.8, ‏TypeScript 7.0.2, ‏Mediabunny 1.66.0 ‏(MPL-2.0), ‏@mediabunny/aac-encoder 1.66.0 ‏(MPL-2.0, נטען רק אם אין AAC מובנה), ‏Playwright 1.65.1.
- `src/env.ts` בודק יכולות בזמן ריצה. `src/media.ts` קורא, מפענח ומייצא בזרימה מ-File. `src/report.ts` בונה את הדוח.
- ייצוא: H.264 ‏1080x1920 ‏30fps + AAC ‏48kHz stereo, נכתב בזרימה ל-OPFS (או לזיכרון אם אין createWritable).
- `base` ב-Vite הוא `/video-editor/`. פריסה דרך `.github/workflows/deploy.yml` ל-GitHub Pages.
- בדיקות: `npm test`. הקליפים לבדיקה נוצרים ב-ffmpeg ל-`test-results/fixtures` (לא נכנסים ל-Git).
- Playwright WebKit על Windows לא כולל קודקים של וידאו. רק Chromium מריץ את הייצוא המלא. זה לא מייצג את ה-iPhone.

## ממצאי מחקר (2026-11-29)
- AudioEncoder ב-Safari ל-iOS: לפי caniuse נתמך מ-26.0.
- OpenReel Video ‏(MIT, בטא, בלי עיצוב לנייד) ו-OpenCut Classic (ארכיון, נסגר ב-05/2026): לא בונים עליהם.
- Gemini בחינם (aistudio.google.com/docs/pricing): למשל `gemini-3.5-flash-lite`, `gemini-2.5-flash`. בשכבה החינמית הנתונים משמשים לשיפור המוצרים. המכסות לכל מודל לא מפורסמות בדף הציבורי.
