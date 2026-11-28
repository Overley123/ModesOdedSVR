# ODEDSVR ModStats

A static GitHub Pages dashboard + a Cloudflare Worker/D1 collector. Designed for only the `odedsvr` channel with moderators discovered dynamically from chat badges. The collector stores message timestamps and counts (not message text), observed role changes, and reported moderation events. Ordinary viewers' messages are not stored. Non-owner moderation actions are retained until the actor is detected as a moderator, then become visible in the dashboard. Dashboard reads require a private key. Collection does not depend on an open browser or PC.

## התקנה (פעם אחת)

1. העלה את **תוכן** התיקייה לריפו חדש ב-GitHub (לא את קובץ ה-ZIP עצמו). Settings → Pages → Deploy from a branch → main / root. הדשבורד יעלה, אך עדיין לא יאסוף נתונים.
2. התקן Node.js 20 ומעלה. פתח טרמינל בתוך התיקייה. התחבר לחשבון Cloudflare והקם D1:
   ```sh
   npx wrangler login
   npx wrangler d1 create odedsvr-modstats-v2
   ```
3. העתק את `database_id` שקיבלת לתוך `wrangler.toml` במקום `REPLACE_WITH_DATABASE_ID`. הערוץ קבוע ל-ODEDSVR. השאר את אזור הזמן Asia/Jerusalem אם רצוי.
   ```sh
   npx wrangler d1 execute odedsvr-modstats-v2 --remote --file=worker/schema.sql
   npx wrangler deploy
   npx wrangler secret put READ_KEY
   ```
   הזן את קוד הכניסה שבחרת כאשר הפקודה מבקשת ערך. אין לכתוב את הקוד בקבצי GitHub. רצוי לבחור קוד ארוך וחזק (לא סיסמת Kick). שמור את כתובת ה-Worker שהתקבלה. אפשר להחליף `ALLOWED_ORIGIN` לכתובת המקור של GitHub Pages (למשל `https://username.github.io`) ואז לפרוס שוב. אימות המפתח נדרש גם כשהערך `*`.
4. ב-Kick: Settings → Developer → Create App. אם נדרשת הרשאה/אימות חשבון, יש להשלים אותם. הפעל Enable Webhooks והגדר Webhook URL לכתובת ה-Worker בתוספת `/webhook`, למשל `https://odedsvr-modstats-v2.example.workers.dev/webhook`. שמור. קבל Client ID ו-Client Secret.
5. ב-PowerShell באותה תיקייה, הכנס את פרטי האפליקציה **רק אצלך במחשב**, לא לגיטהאב:
   ```powershell
   $env:KICK_CLIENT_ID='YOUR_CLIENT_ID'
   $env:KICK_CLIENT_SECRET='YOUR_CLIENT_SECRET'
   node scripts/subscribe.mjs
   Remove-Item Env:KICK_CLIENT_ID,Env:KICK_CLIENT_SECRET
   ```
   הסקריפט מבקש app access token, מאתר את הערוץ ונרשם לאירועי `chat.message.sent` ו-`moderation.banned`. במקרה של סירוב/הרשאות, בדוק את הגדרות אפליקציית Kick ודרישות API; ייתכן שתידרש הרשאה מהסטרימר. אין להדליף את המפתח הסודי. ודא ששני האירועים נרשמו ושמתקבלים בפועל.
6. לאחר פריסת ה-Worker, ערוך את `index.html` בגיטהאב: חפש `const DEFAULT_WORKER_URL = '';` והדבק בין הגרשיים את כתובת ה-Worker הציבורית שהתקבלה. שמור (Commit changes). במסך הכניסה יופיע רק שדה קוד הגישה. הזן את קוד READ_KEY שהוגדר ב-Cloudflare. הקוד הסודי אינו נשמר בקוד האתר. לחיצה על Log out או רענון מחייבת כניסה מחדש. הנתונים מתרעננים כל 30 שניות. לפני הגדרת הכתובת תופיע הודעה שההתקנה עדיין לא הושלמה.

## מידע חשוב
- GitHub Pages לבדו אינו יכול לקבל webhooks או לשמור נתונים בענן. Worker + D1 נדרשים. אין צורך להשאיר את המחשב פתוח לאחר ההתקנה. חלים מגבלות/תמחור Cloudflare ו-Kick; בדוק מכסות, זמינות ותנאי שימוש. אין הבטחת 100% רציפות. אם המשלוחים מפסיקים, בדוק `npx wrangler tail` והרשמה מחדש לפי הצורך. Kick עשויה לבטל הרשמות בעקבות כשלי webhook.
- הספירה מתחילה רק מרגע קבלת אירועים חדשים, ולא לפני 28.11.2026 בשעה 01:38 (שעון ישראל). השתמש במסד החדש והריק odedsvr-modstats-v2; אין יבוא היסטוריה. היום הוא יום קלנדרי מקומי; שבוע הוא היום ו-6 הימים הקודמים. אפשר לבחור היום, 7 ימים, 30 ימים, חודש נוכחי או יום ספציפי. גרף הבאנים משתמש בחודש קלנדרי נפרד. שעות מקובצות לפי שעת ישראל. ההודעות הן הודעות בערוץ ODEDSVR בלבד.
- באן קבוע נבדל מטיימאאוט לפי `metadata.expires_at` של Kick. לא נמדדים unban, מחיקת הודעה, זמן צפייה או נוכחות; אין להסיק מהם פעילות כוללת. הממשק מסמן נתונים חסרים לפני חיבור, ומציג מועד תחילת האיסוף והאירוע האחרון. Last event אינו הוכחה להמשכיות האיסוף.
- אין רשימת שמות קבועה. הודעה עם `sender.identity.badges[].type = moderator` מוסיפה את המשתמש אוטומטית לפי Kick user ID. הודעה מאוחרת יותר עם מערך תגים תקין ללא תג מוד מעבירה אותו ל-Former Mods ורושמת Unmod History. אם התג חוזר, נרשם Remod detected. הודעות ללא מידע על תגים אינן משנות סטטוס. שעת הגילוי היא שעת ההודעה, לא שעת הסרת התפקיד בפועל. אם התג מוסתר או Kick מחזירה מידע חלקי, ייתכן שהגילוי אינו משקף הרשאה בפועל. משתמש שלא כותב לא יתגלה, וגם הסרת מוד לא תתגלה עד הודעה נוספת. אירועים שמגיעים בסדר שגוי לא מחזירים את הסטטוס אחורה; היסטוריית המעברים עשויה להיות חלקית. סטטיסטיקות קודמות נשמרות, ורק הודעות עם תג מוד נספרות. בעל הערוץ אינו נכלל.
- השתמש במסד החדש v2 כדי להתחיל ריק, ללא רשימה קבועה. אם כבר התקנת את הגרסה הישנה, שנה את כתובת ה-webhook ל-Worker החדש ובדוק הרשמות קיימות. המידע הקודם אינו מועתק. אפשר להסיר את ה-Worker הישן רק לאחר בדיקת החיבור החדש.
- פעולות באן/טיימאאוט של מי שעדיין לא זוהה כמוד נשמרות ומופיעות לאחר שהתג שלו זוהה. זמינות ומכסות: הערוץ עשוי לייצר הרבה אירועים, גם מצופים רגילים; מסד הנתונים וה-Worker עשויים לדרוש מסלול בתשלום. הגדר התראות שימוש ובדוק רציפות.
- שמור גישה למשתמשים מורשים בלבד; מפתח הקריאה נשמר בזיכרון הדף בלבד עד יציאה או רענון. כתובת ה-Worker מוגדרת פעם אחת בקוד האתר. אפשר לסובב אותו באמצעות `npx wrangler secret put READ_KEY`. אין סודות בריפו. הגדר מדיניות שמירת נתונים שמתאימה לערוץ ומחק נתונים ישנים לפי הצורך.
- האתר עצמאי, עיצוב בהשראת KickLogz, לא שכפול ולא שירות רשמי.
- תיעוד: https://docs.kick.com/events/introduction ; https://github.com/KickEngineering/KickDevDocs/blob/main/events/event-types.md ; https://developers.cloudflare.com/d1/ ; https://docs.github.com/en/pages

## Dashboard
- Unmod History: first observed badge removal and restoration, with detection timestamps and current observed status.
- All Moderators: filter current, former or all discovered; historical counts stay intact.
- Monthly Ban Count: permanent bans by default, with separate timeout and combined views; select calendar month.
- Most Active Moderators: rank by messages in the chosen period; show top 10 or all discovered moderators; switch between current and former.
- Ban History: all recorded actions from activation, filtered by moderator or type, 50 per page. Scheduled expiry is not a confirmed unban time.
- Hourly Chat Activity: use the selected chat period and optionally select a specific moderator.
