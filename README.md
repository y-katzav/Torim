<div dir="rtl">

## הרצה (Node 24 ומעלה)
1. `npm install`
2. `cp .env.example .env` ולמלא.
3. ב-Google Cloud Console: ליצור OAuth Client ID מסוג Web ולהוסיף את `http://localhost:3000` ל-Authorized JavaScript origins (וגם `http://localhost`).
4. `npm start`

## חיבור HYP
- להעתיק מהפורטל את מספר המסוף, KEY ו-PassP, ולהגדיר כתובת הצלחה: `https://הדומיין/hyp/success`.
- לוודא מול HYP שבמסוף פעילים J5, טוקנים (getToken), חיוב soft ואימות בחתימה, ושלא נדרשת תעודת זהות.
- לבדוק במסוף טסט (מתחיל ב-00100) את כל המסלול, ואז לשנות `DEMO=0`.

## לפני עלייה לאוויר
HTTPS, גיבוי ל-data.db, תקנון ומדיניות פרטיות, והודעות אישור ללקוח.
</div>
