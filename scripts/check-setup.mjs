// בדיקת חיבור: קורא את .env.local (בלי להדפיס ערכי סודות) ומדווח מה חסר.
//   npm run check-setup            בדיקת הגדרות בלבד
//   npm run check-setup -- --online   גם בדיקת חיבור ל-Supabase ולאפליקציה
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUseMockPayments, validateEnv } from '../lib/env-validation.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env.local');

if (!existsSync(envPath)) {
  console.error('אין קובץ .env.local. העתיקו את .env.example ל-.env.local ומלאו את הערכים (ראו SETUP.md).');
  process.exit(1);
}

const env = {};
for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
  if (m && !line.trimStart().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const problems = validateEnv(env);
if (problems.length) {
  console.log('החיבור עדיין לא מוכן:');
  for (const p of problems) console.log(`  ✗ ${p}`);
  console.log('\nצעדי החיבור המלאים: SETUP.md');
  process.exit(1);
}

console.log('✓ כל משתני הסביבה הנדרשים מוגדרים ותקינים');
console.log(parseUseMockPayments(env.USE_MOCK_PAYMENTS)
  ? '• מצב תשלומים: MOCK (דמו, בלי חיוב אמיתי). למעבר לאמיתי: SETUP.md שלב 4'
  : '• מצב תשלומים: אמיתי (טרנזילה)');

if (process.argv.includes('--online')) {
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '');
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/health`, {
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(10000),
    });
    console.log(res.ok ? '✓ Supabase Auth מגיב' : `✗ Supabase Auth החזיר ${res.status} – בדקו URL ומפתח anon`);
    if (!res.ok) process.exitCode = 1;
  } catch (e) {
    console.log(`✗ לא ניתן להגיע ל-Supabase: ${e.message}`);
    process.exitCode = 1;
  }
  const appUrl = (env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  try {
    const res = await fetch(appUrl, { signal: AbortSignal.timeout(10000) });
    console.log(res.ok ? `✓ האפליקציה מגיבה ב-${appUrl}` : `✗ האפליקציה החזירה ${res.status} ב-${appUrl}`);
  } catch {
    console.log(`• האפליקציה לא מגיבה ב-${appUrl} (אם זה מקומי, הריצו npm run dev)`);
  }
}
