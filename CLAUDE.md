# CLAUDE.md

עורך וידאו ל-iPhone ‏(PWA, ‏iOS 26+, ‏Safari) בנוחות של CapCut, בעברית RTL ובמצב כהה. האתר: https://mogli2306.github.io/video-editor/
היקף הפיצ'רים: `docs/FEATURES.md`. יומן העבודה, ממצאי בדיקות והחלטות עבר: `docs/HISTORY.md` (לפתוח רק כשצריך הקשר).

## כללים מחייבים
- המשתמש לא מתכנת: לדבר בעברית פשוטה ולשאול לפני כל פעולה. **אין push בלי אישור מפורש.**
- ה-repo ציבורי: בלי מפתחות, מידע אישי או קובצי וידאו (`.gitignore` חוסם mp4/mov). מפתח ה-AI נשמר רק במכשיר.
- עלות אפס: בלי שרת, מנוי או API בתשלום. עיצוב ונכסים מקוריים בלבד, בלי מיתוג של CapCut.
- תלויות: גרסה נעולה (save-exact) שפורסמה לפחות שבועיים לפני הבחירה.
- בדיווח להפריד בין "נבדק", "לא נבדק" ו"לא ידוע". לא לכתוב "עובד" על HEVC, ביצועים או שמירה לגלריה לפני אישור מהטלפון.
- אחרי בדיקת שליחה ל-AI בשם המשתמש: להחזיר את `privacyAccepted` ל-false.
- ב-Windows הזה `python` לא עובד. עורכים קבצים עם כלי העריכה או sed.

## מפת קבצים (לפתוח רק את הקובץ הרלוונטי)
```
index.html / diagnostics.html  העורך / דף האבחון (apps/feasibility, זמני)
src/
  project/          תוכנית העריכה = מקור האמת היחיד
    types.ts        הסכמה (Project, Clip, TextItem, AudioItem, Overlay), OUTPUT ופורמט, clipAt/localAt/rateAt
    store.ts        change() לשינוי שאפשר לבטל, live()+commit()/rollback() לגרירה וסליידרים, undo/redo, פרויקטים, שמירה ל-IndexedDB
    keys.ts         קייפריימים (clipFrame, textAt, setKeyed)
  engine/           עיבוד מדיה בלי DOM (Mediabunny, WebCodecs)
    library.ts      ייבוא, העתקה ל-OPFS, שחזור, תמונות ממוזערות, גל קול
    look/           המראה שהתצוגה והייצוא חולקים: filters, frame (מסגור ותנועה), effects, overlay, transitions, text
    render.ts       ייצוא MP4 (עד 4K): מיקס שמע וציור פריים אחרי פריים
    layer.ts        ציור שכבה: מסכה, מיזוג, מסך ירוק, הסרת רקע
    vision.ts       MediaPipe על המכשיר: הסרת רקע, מציאת פנים
    reverse.ts / denoise.ts / beats.ts / sfx.ts / voicefx.ts / wav.ts   היפוך, הפחתת רעש, קצב, אפקטים קוליים
    probe.ts / input.ts / decode.ts / export.ts / storage.ts / index.ts  בשביל דף האבחון
  apps/editor/      מסך העורך (Preact + signals)
    main.tsx        הפעלה, שחזור, window.__dev בפיתוח
    App.tsx         פריסה ומיפוי שם פאנל לרכיב (PANELS)
    state.ts        מצב ממשק: בחירה, פאנל פתוח, הודעות (say)
    actions.ts      פעולות כלליות: ייבוא, פיצול, מחיקה, טקסט, מוזיקה, שתיקות
    clip-actions.ts פעולות מקצועיות לקליפ: היפוך, חילוץ קול, הפחתת רעש, מסגור חכם
    preview/        player.ts (2 נגני וידאו לסירוגין, שמע ב-Web Audio), Preview.tsx (במה, שכבות, טקסט, שורת ניגון)
    timeline/       Timeline.tsx, drag.ts (גרירת קצוות), Reorder.tsx (הזזת קליפ), Wave.tsx
    toolbar/        Toolbar.tsx: הכלים לפי מה שנבחר
    panels/         פאנלים של העורך עצמו: קליפ, תפריט, שכבה, פרויקטים
    ui/             Sheet (גיליון תחתון, Slider, Chips), icons, format
    styles/         layout → timeline → sheets → panels (נטענים בסדר הזה; הסדר קובע מה גובר)
  features/<name>/  פיצ'ר אחד בכל תיקייה: הפאנל + הלוגיקה שלו
                    ai (Gemini, הגדרות, אישור שליחה, קול), captions, autoedit, chat, effects, text, audio,
                    export, format, storage, templates
  lib/              log.ts (לוג בלי מפתחות), jobs.ts (עבודה שנקטעה)
  styles/tokens.css צבעים ופונט משותפים
  sw-template.js    service worker לעבודה בלי אינטרנט
tests/
  e2e/helpers.ts    עזרים משותפים (fresh, addClip, approveFormat)
  e2e/editor-*.spec.ts   basics, timeline, tools, ai. ‏feasibility/offline.spec.ts
  unit/*.test.ts    בדיקות Node (ramp, beats, keys, denoise)
```

## איך הקוד בנוי
- כל שינוי בפרויקט עובר דרך `change()` ב-store (צעד Undo אחד). בגרירה: `live()` ואז `commit()` או `rollback()`.
- התצוגה (CSS וקנבס) והייצוא (OffscreenCanvas ב-render.ts) משתמשים באותו `engine/look` וב-`layer.ts`, כדי שייראו אותו דבר.
- engine לא נוגע ב-DOM. פיצ'ר לא מייבא מפיצ'ר אחר (חוץ מ-`features/ai`), רק מ-engine, ‏project, ‏`apps/editor/{state,ui,preview/player}`.
- קובץ עד כ-300 שורות. כשקובץ גדל, מפצלים לתיקייה עם `index.ts` (כמו `engine/look/`).
- **כלי חדש:** פאנל בתיקיית הפיצ'ר ← שם ב-`Panel` ב-`state.ts` ← רישום ב-`PANELS` ב-`App.tsx` ← כפתור ב-`Toolbar.tsx`.

## פיתוח ובדיקות
- `npm run dev`. שרת התצוגה "video-editor" בפורט 5190 (`.claude/launch.json`), ‏base ‏`/video-editor/`.
- בפיתוח: `window.__addClips(files)` ו-`window.__dev` ‏(actions, store, gemini, state, render, library) של המופע שרץ. ייבוא מודול ישירות נותן עותק נפרד (Vite מוסיף `?t=` אחרי HMR).
- `npm run typecheck`, ואז `npm test` (בדיקות Node ו-Playwright על ה-build). קליפי הבדיקה נוצרים ב-ffmpeg ל-`tests/fixtures` (לא ב-Git).
- WebKit ב-Windows בלי קודקים: בדיקות הווידאו רצות רק ב-Chromium. זה לא מייצג iPhone.
- פריסה: push ל-main מפעיל את `.github/workflows/deploy.yml` ‏(GitHub Pages).
