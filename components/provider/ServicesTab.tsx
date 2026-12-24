'use client';
import { useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Empty, Field, Input } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { calcCancellationFee, formatDuration, formatILS, type Service } from '@/lib/types';
import type { ProviderData } from './useProviderData';

type Draft = { title: string; price: string; duration: string };
const EMPTY_DRAFT: Draft = { title: '', price: '', duration: '60' };

function validate(d: Draft): string | null {
  if (!d.title.trim() || d.title.trim().length > 200) return 'יש להזין שם לשירות (עד 200 תווים)';
  if (!(Number(d.price) >= 0 && Number(d.price) <= 99999999) || d.price === '') return 'יש להזין מחיר תקין';
  const m = Number(d.duration);
  if (!Number.isInteger(m) || m <= 0 || m > 1440) return 'משך בדקות חייב להיות מספר שלם בין 1 ל-1440';
  return null;
}

export function ServicesTab({ data, reload, providerId }: { data: ProviderData; reload: () => Promise<void>; providerId: string }) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const pct = data.provider?.default_cancellation_pct ?? 5;
  const cap = data.provider?.cancellation_fee_cap ?? null;
  const previewFee = draft.price ? calcCancellationFee(Number(draft.price), pct, cap) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const v = validate(draft);
    if (v) return setError(v);
    setBusy(true);
    setError(null);
    const db = supabaseBrowser();
    const values = { title: draft.title.trim(), price: Number(draft.price), duration_minutes: Number(draft.duration) };
    const { error } = editingId
      ? await db.from('services').update(values).eq('id', editingId)
      : await db.from('services').insert({ ...values, provider_id: providerId });
    setBusy(false);
    if (error) return setError('שמירת השירות נכשלה');
    setSaved(editingId ? 'השירות עודכן' : 'השירות נוסף. לקוחות פעילים יכולים לראות אותו עכשיו.');
    setDraft(EMPTY_DRAFT);
    setEditingId(null);
    await reload();
  }

  async function toggleActive(s: Service) {
    await supabaseBrowser().from('services').update({ is_active: !s.is_active }).eq('id', s.id);
    await reload();
  }

  async function remove(s: Service) {
    if (!confirm(`למחוק את השירות "${s.title}"?`)) return;
    const { error } = await supabaseBrowser().from('services').delete().eq('id', s.id);
    if (error) setError('לא ניתן למחוק שירות שיש לו תורים. אפשר להשבית אותו במקום.');
    await reload();
  }

  function edit(s: Service) {
    setEditingId(s.id);
    setDraft({ title: s.title, price: String(s.price), duration: String(s.duration_minutes) });
    setError(null);
    setSaved(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <div className="grid items-start gap-5 md:grid-cols-[1fr_20rem]">
      <div className="space-y-3">
        {saved && <Alert kind="success">{saved}</Alert>}
        {data.services.length === 0 && (
          <Empty title="עדיין אין שירותים">
            הוסיפו את השירות הראשון בטופס — שם, מחיר ומשך. זה מה שהלקוחות יראו כשהם קובעים תור.
          </Empty>
        )}
        {data.services.map((s) => (
          <Card key={s.id} className={`flex flex-wrap items-center gap-4 p-4 sm:p-5 ${s.is_active ? '' : 'opacity-70'}`}>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900">{s.title}</span>
                {!s.is_active && <Badge>מושבת – לקוחות לא רואים</Badge>}
              </div>
              <p className="mt-0.5 text-sm text-slate-500">
                {formatDuration(s.duration_minutes)} · דמי ביטול מאוחר: <strong className="text-slate-700">{formatILS(calcCancellationFee(s.price, pct, cap))}</strong>
              </p>
            </div>
            <p className="text-xl font-extrabold text-slate-900">{formatILS(s.price)}</p>
            <div className="flex w-full gap-1 sm:w-auto">
              <Button variant="ghost" onClick={() => edit(s)}>עריכה</Button>
              <Button variant="ghost" onClick={() => toggleActive(s)}>{s.is_active ? 'השבתה' : 'הפעלה'}</Button>
              <Button variant="ghost" className="text-red-600" onClick={() => remove(s)}>מחיקה</Button>
            </div>
          </Card>
        ))}
      </div>

      <Card className="h-fit md:sticky md:top-20">
        <form ref={formRef} onSubmit={save} className="space-y-3.5">
          <h2 className="text-lg font-bold text-slate-900">{editingId ? 'עריכת שירות' : 'שירות חדש'}</h2>
          <Field label="שם השירות"><Input placeholder="למשל: טיפול פנים" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="מחיר (₪)"><Input type="number" min="0" step="0.01" inputMode="decimal" placeholder="200" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} required /></Field>
            <Field label="משך (דק׳)"><Input type="number" min="1" max="1440" inputMode="numeric" value={draft.duration} onChange={(e) => setDraft({ ...draft, duration: e.target.value })} required /></Field>
          </div>
          {previewFee !== null && (
            <p className="rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm leading-relaxed text-brand-900 ring-1 ring-inset ring-brand-100">
              בביטול מאוחר ייגבו <strong>{formatILS(previewFee)}</strong>
              <span className="text-brand-700"> ({pct}% מהמחיר{cap != null ? `, עד ${formatILS(cap)}` : ''})</span>
            </p>
          )}
          {error && <Alert kind="error">{error}</Alert>}
          <div className="flex gap-2">
            <Button type="submit" loading={busy} className="min-h-12 flex-1 text-base">{editingId ? 'שמירת שינויים' : 'הוספת שירות'}</Button>
            {editingId && <Button type="button" variant="secondary" onClick={() => { setEditingId(null); setDraft(EMPTY_DRAFT); }}>ביטול</Button>}
          </div>
          <p className="text-xs text-slate-500">שינוי מחיר לא משפיע על תורים קיימים – המחיר ננעל בעת קביעת התור.</p>
        </form>
      </Card>
    </div>
  );
}
