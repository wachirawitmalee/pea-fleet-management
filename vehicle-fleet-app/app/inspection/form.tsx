'use client';

import Link from 'next/link';
import Icon from './inspection-icon';
import { InspectionSkeleton, Spinner } from './loading-ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { inspectionCategoryLabel, jobVehicleChecks, thaiInspectionDay, toolChecks, vehicleChecks, workerChecks, type InspectionKind, type VehicleCategory } from '@/lib/inspection';
import { preparePhoto } from '@/lib/prepare-photo';

type Option = { id: string; label: string; category?: VehicleCategory };
type Answer = { status?: 'pass' | 'fail' | 'not-applicable'; note?: string; pass?: number; fail?: number };
const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100';
const boxClass = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6';
const primary = 'rounded-xl bg-violet-700 px-5 py-3 font-bold text-white disabled:opacity-50';
const lookupCache = new Map<string, { results: Option[]; expires: number }>();

function Lookup({ label, entity, value, onChange }: { label: string; entity: 'vehicle' | 'employee'; value: Option | null; onChange: (v: Option | null) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Option[]>([]);
  const [state, setState] = useState('');
  const [opened, setOpened] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (value || !opened) return;
    const controller = new AbortController();
    const key = entity + ':' + query.trim();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const cached = lookupCache.get(key);
        let data: Option[];
        if (cached && cached.expires > Date.now()) data = cached.results;
        else {
          const r = await fetch('/api/inspection?' + new URLSearchParams({ mode: 'lookup', entity, q: query.trim() }), { signal: controller.signal });
          if (!r.ok) throw new Error();
          data = await r.json();
          if (lookupCache.size >= 50) lookupCache.clear();
          lookupCache.set(key, { results: data, expires: Date.now() + 20_000 });
        }
        if (controller.signal.aborted) return;
        setResults(data); setState(data.length ? '' : entity === 'vehicle' ? 'ไม่พบรถที่เข้าร่วม Inspection ตามคำค้น' : 'ไม่พบข้อมูล');
      } catch { if (!controller.signal.aborted) setState('ค้นหาไม่สำเร็จ กรุณาลองใหม่'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, !query || lookupCache.has(key) ? 0 : 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, entity, value, opened]);
  return <div>
    <label className="block font-bold">{label}<input className={inputClass} value={value?.label ?? query} autoComplete="off"
      onFocus={() => setOpened(true)} onKeyDown={e => { if (e.key === 'Escape') setOpened(false); if (e.key === 'Enter' && !value) { e.preventDefault(); if (results[0]) { onChange(results[0]); setOpened(false); } } }}
      onChange={e => { onChange(null); setQuery(e.target.value); setResults([]); setState(''); setOpened(true); }} placeholder={entity === 'vehicle' ? 'แตะเพื่อเลือก หรือพิมพ์บางส่วนของทะเบียน' : 'แตะเพื่อเลือก หรือพิมพ์ชื่อบางส่วน'} /></label>
    {value ? <div className="mt-2 flex items-center justify-between gap-3 text-sm"><span className="font-bold text-teal-800">✓ เลือกแล้ว{value.category ? ' · ' + value.category : ''}</span><button type="button" className="text-violet-700 underline" onClick={() => { onChange(null); setQuery(''); setResults([]); setState(''); setOpened(true); }}>เปลี่ยน</button></div>
    : opened ? <div className="mt-2 overflow-hidden rounded-xl border border-violet-100 bg-white shadow-sm">
      <p role="status" className="bg-violet-50 px-4 py-2 text-xs font-bold text-violet-800">{loading ? 'กำลังค้นหา…' : state || (query ? 'เลือกจากผลค้นหา' : 'รายการแนะนำ · พิมพ์เพื่อค้นหาเพิ่มเติม')}</p>
      {loading && <InspectionSkeleton compact />}
      <ul className="max-h-56 divide-y divide-slate-100 overflow-auto">{results.map(item => <li key={item.id}><button type="button" onClick={() => { onChange(item); setOpened(false); setResults([]); }} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left font-semibold hover:bg-violet-50 focus-visible:bg-violet-50"><span>{item.label}</span>{item.category && <span className="shrink-0 rounded-full bg-teal-50 px-2 py-1 text-xs text-teal-800">{item.category}</span>}</button></li>)}</ul>
    </div> : <p className="mt-1.5 text-xs text-slate-600">เลือกจากฐานข้อมูลระบบ ไม่ต้องพิมพ์ข้อมูลเต็ม</p>}
  </div>;
}

function Checklist({ labels, answers, onChange, people = false, allowNotApplicable = false }: { labels: readonly string[]; answers: Answer[]; onChange: (i: number, answer: Answer) => void; people?: boolean; allowNotApplicable?: boolean }) {
  return <div className="grid gap-3 sm:grid-cols-2">{labels.map((label, i) => {
    const value = answers[i] ?? {};
    return <fieldset key={label} className={`rounded-xl border p-3 ${value.status === 'fail' ? 'border-rose-200 bg-rose-50/40' : value.status === 'pass' ? 'border-teal-200 bg-teal-50/40' : 'border-slate-200'}`}>
      <legend className="px-1 font-semibold">{i + 1}. {label}</legend>
      {people ? <div className="grid grid-cols-2 gap-2">
        <label>ผ่าน (คน)<input required className={inputClass} type="number" min="0" max="1000" value={value.pass ?? ''} onChange={e => onChange(i, { ...value, pass: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
        <label>ไม่ผ่าน (คน)<input required className={inputClass} type="number" min="0" max="1000" value={value.fail ?? ''} onChange={e => { const fail = e.target.value === '' ? undefined : Number(e.target.value); onChange(i, { ...value, fail, status: fail === undefined ? undefined : fail > 0 ? 'fail' : 'pass' }); }} /></label>
      </div> : <div className="grid grid-cols-2 gap-2">{([...([['pass','ปกติ / ครบ'],['fail','ผิดปกติ / ไม่ครบ']] as const), ...(allowNotApplicable ? [['not-applicable','ไม่เกี่ยวข้อง'] as const] : [])]).map(([status, title]) => <button key={status} type="button" aria-pressed={value.status === status} onClick={() => onChange(i, { ...value, status })} className={`rounded-lg border px-2 py-3 text-sm font-bold ${value.status === status ? status === 'pass' ? 'border-emerald-600 bg-emerald-100 text-emerald-900' : 'border-red-600 bg-red-100 text-red-900' : 'border-slate-300'}`}>{title}</button>)}</div>}
      {value.status === 'fail' && <label className="mt-2 block text-sm font-semibold">สาเหตุ / สิ่งที่ขาด<input required maxLength={600} className={inputClass} value={value.note ?? ''} onChange={e => onChange(i, { ...value, note: e.target.value })} /></label>}
    </fieldset>;
  })}</div>;
}

export default function InspectionForm({ kind, fromField = false }: { kind: InspectionKind; fromField?: boolean }) {
  const vehicleOnly = kind === 'vehicle';
  const [date, setDate] = useState('');
  const [vehicle, setVehicle] = useState<Option | null>(null);
  const [inspector, setInspector] = useState<Option | null>(null);
  const [supervisor, setSupervisor] = useState<Option | null>(null);
  const [items, setItems] = useState<Answer[]>([]);
  const [people, setPeople] = useState<Answer[]>([]);
  const [tools, setTools] = useState<Answer[]>([]);
  const [tasks, setTasks] = useState(['','','']);
  const [checks, setChecks] = useState<(boolean | 'not-applicable')[]>([false,false,false]);
  const [counts, setCounts] = useState([0,0,0]);
  const [mileage, setMileage] = useState('');
  const [ready, setReady] = useState('');
  const [reason, setReason] = useState('');
  const [action, setAction] = useState('');
  const [toolAction, setToolAction] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const preparedPhoto = useRef<Promise<string | null>>(Promise.resolve(null));
  const [note, setNote] = useState('');
  const [step, setStep] = useState(1);
  const requestId = useRef('');
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{ id: string; ready: boolean; approval: string | null } | null>(null);
  const category = vehicle?.category ?? 'รถยนต์';
  const steps = vehicleOnly ? ['ข้อมูลรถ', 'เช็กลิสต์', 'หลักฐาน'] : ['ข้อมูลรถ', 'คนและงาน', 'ตรวจรถ', 'เครื่องมือ', 'หลักฐาน'];
  const finalStep = steps.length;
  const complete = (arr: Answer[], total: number) => arr.length === total && arr.every(a => a.status && (a.status !== 'fail' || a.note?.trim()));
  const update = (array: Answer[], setter: (value: Answer[]) => void) => (i: number, answer: Answer) => setter(Array.from({ length: Math.max(array.length, i + 1) }, (_, j) => j === i ? answer : array[j] ?? {}));

  function next(e: FormEvent) {
    e.preventDefault(); setError('');
    if (!vehicle || !inspector || (!vehicleOnly && !supervisor)) { setError('กรุณาเลือกข้อมูลจากผลค้นหาให้ครบ'); return; }
    go(2);
  }
  function go(target: number) {
    setError(''); setStep(target); window.scrollTo(0, 0);
  }
  function choosePhoto(file: File | null) {
    setPhoto(file);
    const pending = file ? preparePhoto(file, { maxDimension: 1280, quality: 0.76 }) : Promise.resolve(null);
    void pending.catch(() => {}); // The submit action reports the error.
    preparedPhoto.current = pending;
  }
  function advance(e: FormEvent) {
    e.preventDefault();
    if (vehicleOnly && !complete(items, vehicleChecks[category].length)) { setError('กรุณาระบุผลตรวจและสาเหตุของข้อผิดปกติให้ครบ'); return; }
    if (!vehicleOnly && step === 2 && (!tasks[0].trim() || !complete(people, workerChecks.length) || people.some(a => a.pass === undefined || a.fail === undefined || a.pass + a.fail !== counts[0] + counts[1]))) {
      setError('กรอกงานและผลตรวจคนให้ครบ ยอดผ่านและไม่ผ่านต้องรวมเท่ากับจำนวนคนที่มาทำงาน'); return;
    }
    if (!vehicleOnly && step === 3 && (!ready || (ready === 'no' && (!reason.trim() || !action.trim())))) { setError('กรอกผลตรวจรถและการแก้ไขให้ครบ'); return; }
    if (!vehicleOnly && step === 4 && (!complete(tools, toolChecks.length) || (tools[1]?.status === 'fail' && !toolAction.trim()))) { setError('กรอกผลตรวจเครื่องมือและการแก้ไขให้ครบ'); return; }
    go(step + 1);
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    if (!vehicle || !inspector || submitting.current) return;
    if (vehicleOnly ? !complete(items, vehicleChecks[category].length) : !ready || !complete(people, workerChecks.length) || !complete(tools, toolChecks.length)) {
      setError('กรุณาระบุผลตรวจให้ครบทุกข้อ'); return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const image = await preparedPhoto.current;
      const id = requestId.current ||= crypto.randomUUID();
      const payload = { kind, category, date: date || thaiInspectionDay(), id, vehicleId: vehicle.id, inspectorId: inspector.id, supervisorId: supervisor?.id,
        mileage, items, people, tools, tasks, vehicleChecks: checks, male: counts[0], female: counts[1], absent: counts[2],
        carReady: ready === 'yes', carReason: reason, carAction: action, toolAction, photo: image, note };
      const r = await fetch('/api/inspection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await r.json();
      if (!r.ok || data?.id !== id) throw new Error(data?.error || 'ระบบยังไม่ยืนยันการบันทึก กรุณากดบันทึกอีกครั้ง');
      setSaved(data); window.scrollTo(0, 0);
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <div className="min-h-screen bg-[#f5f7fb]"><main className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-slate-900 sm:py-10">
    <Link href={fromField ? "/inspection/field" : "/inspection"} className="font-semibold text-violet-700">← {fromField ? "เมนูตรวจหน้างาน" : "Inspection"}</Link>
    <header className="rounded-3xl border border-violet-100 bg-gradient-to-br from-white via-white to-violet-100 p-6 sm:p-8"><p className="mb-2 text-xs font-bold tracking-widest text-violet-700">INSPECTION · สาขาระโนด</p><h1 className="flex items-center gap-3 text-3xl font-extrabold tracking-tight"><span className="rounded-xl bg-violet-100 p-2 text-violet-800"><Icon name={vehicleOnly ? 'car' : 'list'} /></span>{vehicleOnly ? 'ตรวจสภาพยานพาหนะ' : 'ตรวจความพร้อมก่อนเริ่มงาน'}</h1><p className="mt-2 text-slate-600">เลือกข้อมูลจากระบบ แล้วบันทึกผลตรวจและรูปหลักฐาน</p></header>
    {saved ? <section className={boxClass} role="status"><h2 className="text-xl font-bold text-emerald-800">บันทึกผลตรวจแล้ว</h2><p>{saved.ready ? 'ผลตรวจ: พร้อม' : 'ผลตรวจ: พบข้อที่ต้องติดตาม'}</p>{saved.approval && <p className="font-bold text-amber-800">รออนุมัติ — ยังไม่ได้รับอนุญาตให้เริ่มงานจากระบบนี้</p>}<p className="break-all text-sm">เลขอ้างอิง {saved.id}</p><Link href={fromField ? "/inspection/field" : "/inspection/dashboard"} className="text-violet-700 underline">{fromField ? "กลับเมนูตรวจหน้างาน" : "ดูแดชบอร์ด"}</Link></section> :
      <><nav aria-label="ขั้นตอนบันทึกผลตรวจ" className="rounded-2xl border border-violet-100 bg-white p-3">
        <p className="mb-2 text-sm font-bold text-violet-900">ขั้น {step} / {finalStep} · {steps[step - 1]}</p>
        <ol className="flex gap-1.5 text-center text-xs font-semibold">{steps.map((label, i) => <li key={label} aria-current={step === i + 1 ? 'step' : undefined} className={`min-w-0 flex-1 border-t-4 pt-2 ${step === i + 1 ? 'border-violet-700 text-violet-900' : step > i + 1 ? 'border-teal-500 text-teal-900' : 'border-slate-200 text-slate-600'}`}>{label}</li>)}</ol>
      </nav>
      {step === 1 ? <form className={boxClass} onSubmit={next}>
        <label className="block font-semibold">วันที่ตรวจ<input className={inputClass} type="date" value={date} max={thaiInspectionDay()} onChange={e => setDate(e.target.value)} /><span className="text-sm text-slate-600">หากไม่เลือก จะใช้วันนี้ตามเวลาไทย</span></label>
        <Lookup label="ทะเบียนรถ" entity="vehicle" value={vehicle} onChange={v => { if (vehicle?.id !== v?.id) setItems([]); setVehicle(v); }} />
        <Lookup label="ผู้ตรวจสอบ" entity="employee" value={inspector} onChange={setInspector} />
        {!vehicleOnly && <Lookup label="ผู้ควบคุมงาน" entity="employee" value={supervisor} onChange={setSupervisor} />}
        {error && <p role="alert" className="font-semibold text-red-700">{error}</p>}
        <button className={primary}>ไปที่รายการตรวจ →</button>
      </form> : <form onSubmit={step === finalStep ? submit : advance} aria-busy={busy} className="space-y-4">
        <p className="rounded-xl bg-violet-50 px-4 py-3 text-sm font-bold text-violet-900">{vehicle?.label} · {inspector?.label}</p>
        {vehicleOnly && step === 2 && <section className={boxClass}>
          <label className="block font-semibold">เลขไมล์ (กม.)<input required type="number" min="0" step="1" className={inputClass} value={mileage} onChange={e => setMileage(e.target.value)} /></label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold"><Icon name="list" /> เช็กลิสต์ · {inspectionCategoryLabel[category]}</h2>
            <span aria-live="polite" className="rounded-full bg-violet-50 px-3 py-1 text-sm font-bold text-violet-800">{items.filter(x => x.status).length} / {vehicleChecks[category].length} ข้อ</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4">
            <p className="max-w-md text-sm text-teal-900"><strong>ตรวจครบแล้วและไม่พบปัญหา?</strong> กดปุ่มเพื่อตั้งข้อที่ยังไม่เลือกเป็นปกติ ข้อผิดปกติที่ระบุไว้จะยังอยู่</p>
            <button type="button" disabled={busy || items.filter(x => x.status).length === vehicleChecks[category].length} onClick={() => setItems(prev => vehicleChecks[category].map((_,i) => prev[i]?.status ? prev[i] : { status:'pass' }))} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-50"><Icon name="check" /> ปกติทั้งหมด</button>
          </div>
          <Checklist allowNotApplicable labels={vehicleChecks[category]} answers={items} onChange={update(items, setItems)} />
        </section>}
          {!vehicleOnly && step === 2 && <section className={boxClass}><h2 className="text-lg font-bold">งานและผู้ปฏิบัติงาน</h2>
            {tasks.map((t, i) => <label key={i} className="block">งานที่ {i + 1}{i > 0 && ' (ถ้ามี)'}<input className={inputClass} required={i === 0} maxLength={600} value={t} onChange={e => setTasks(tasks.map((x,j) => i === j ? e.target.value : x))} /></label>)}
            <div className="grid grid-cols-3 gap-2">{['ชาย','หญิง','ขาด'].map((label, i) => <label key={label}>{label} (คน)<input className={inputClass} type="number" min="0" max="1000" required value={counts[i]} onChange={e => setCounts(counts.map((x,j) => i === j ? Number(e.target.value) : x))} /></label>)}</div>
            <p>ผู้ปฏิบัติงานที่มา {counts[0] + counts[1]} คน · ขาด {counts[2]} คน</p>
            <Checklist labels={workerChecks} answers={people} onChange={update(people, setPeople)} people />
          </section>}
          {!vehicleOnly && step === 3 && <section className={boxClass}><h2 className="text-lg font-bold">ยานพาหนะ</h2>{jobVehicleChecks.map((label, i) => <fieldset key={label} className="rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">{label}</legend>
            <div className="grid grid-cols-3 gap-2">{([
              [true, 'ตรวจแล้ว'], [false, 'ยังไม่ตรวจ'], ['not-applicable', 'ไม่เกี่ยวข้อง'],
            ] as const).map(([value, title]) => <button key={title} type="button" aria-pressed={checks[i] === value}
              onClick={() => setChecks(checks.map((current, index) => index === i ? value : current))}
              className={`rounded-lg border px-2 py-3 text-sm font-bold ${checks[i] === value ? value === true ? 'border-teal-500 bg-teal-50 text-teal-900' : value === false ? 'border-amber-400 bg-amber-50 text-amber-950' : 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-700'}`}>{title}</button>)}</div>
          </fieldset>)}
            <label className="block">ผลตรวจรถ<select required className={inputClass} value={ready} onChange={e => setReady(e.target.value)}><option value="">เลือกผลตรวจ</option><option value="yes">พร้อมใช้งาน</option><option value="no">ไม่พร้อมใช้งาน</option></select></label>
            {ready === 'no' && <><label className="block">สาเหตุ<input required className={inputClass} value={reason} onChange={e => setReason(e.target.value)} /></label><label className="block">การแก้ไขป้องกัน<input required className={inputClass} value={action} onChange={e => setAction(e.target.value)} /></label></>}
          </section>}
          {!vehicleOnly && step === 4 && <section className={boxClass}><h2 className="text-lg font-bold">เครื่องมือและอุปกรณ์</h2><Checklist labels={toolChecks} answers={tools} onChange={update(tools, setTools)} />
            {tools[1]?.status === 'fail' && <label className="block">การแก้ไขป้องกัน<input required className={inputClass} value={toolAction} onChange={e => setToolAction(e.target.value)} /></label>}
          </section>}
        {step === finalStep && <section className={boxClass}>
          <h2 className="text-lg font-bold">หลักฐานและบันทึกผล</h2>
          <label className="block font-semibold">รูปหลักฐาน {vehicleOnly && category !== 'โฟล์คลิฟท์' ? '(จำเป็น)' : '(ถ้ามี)'}<input type="file" accept="image/jpeg,image/png,image/webp" required={vehicleOnly && category !== 'โฟล์คลิฟท์' && !photo} className={inputClass} onChange={e => choosePhoto(e.target.files?.[0] ?? null)} /></label>
          {photo && <p className="break-all text-sm">ไฟล์ที่เลือก: {photo.name}</p>}
          <label className="block font-semibold">{vehicleOnly ? 'หมายเหตุเร่งด่วน' : 'ข้อคิดเห็นผู้ตรวจสอบ'}<textarea className={inputClass} maxLength={600} rows={3} value={note} onChange={e => setNote(e.target.value)} /></label>
        </section>}
        <div className="sticky bottom-0 z-10 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          {error && <p role="alert" className="mb-3 font-semibold text-red-700">{error}</p>}
          <div className="flex gap-3">
            <button type="button" disabled={busy} className="rounded-xl border border-slate-300 px-4 py-3 font-bold text-slate-700 disabled:opacity-50" onClick={() => go(step - 1)}>← ย้อนกลับ</button>
            <button disabled={busy} className={primary + ' flex-1'}>{busy ? <span className="inline-flex items-center gap-2" role="status"><Spinner /> กำลังบันทึก…</span> : step !== finalStep ? 'ถัดไป →' : vehicleOnly ? 'บันทึกผลตรวจรถ' : 'บันทึกและส่งรออนุมัติ'}</button>
          </div>
        </div>
      </form>}</>}
  </main></div>;
}
