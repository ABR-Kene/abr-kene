import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, Link2, Printer, X } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { breakdownTotal, normalizeBeoData, num, totalCharge, CC_DEPTS } from '@/data/beo'
import type { Bilingual, BeoData, BeoDoc } from '@/data/beo'
import { fmtMoney } from '@/lib/format'
import { signedUrls } from '@/lib/images'
import { supabase } from '@/lib/supabase'

const fmtLong = (iso: string | null | undefined) =>
  iso ? new Date(iso + 'T00:00:00+07:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }) : '-'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-2 break-inside-avoid">
      <h3 className="bg-[#253668] px-2 py-0.5 font-heading text-[10px] font-semibold tracking-wide text-white">{title}</h3>
      <div className="border border-t-0 border-[#253668]/40 px-2 py-1">{children}</div>
    </section>
  )
}

const Lines = ({ items }: { items: string[] }) => {
  const list = items.filter((s) => s.trim())
  return list.length ? (
    <ul className="list-disc pl-4">
      {list.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ul>
  ) : (
    <p className="text-gray-400">-</p>
  )
}

const bi = (b: Bilingual) => [b.th, b.en].filter((x) => x.trim()).join(' / ')
const BiList = ({ items }: { items: Bilingual[] }) => {
  const list = items.filter((b) => b.th.trim() || b.en.trim())
  return list.length ? (
    <ol className="list-decimal pl-4">
      {list.map((b, i) => (
        <li key={i}>{bi(b)}</li>
      ))}
    </ol>
  ) : (
    <p className="text-gray-400">-</p>
  )
}

const Th = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <th className={`border border-gray-500 bg-[#253668]/10 px-1 py-0.5 text-left font-semibold ${className}`}>{children}</th>
)
const Td = ({ children, className = '' }: { children?: ReactNode; className?: string }) => (
  <td className={`border border-gray-400 px-1 py-0.5 align-top ${className}`}>{children}</td>
)

export function BeoDocument({ beo, d, photoUrl, hideInternal }: { beo: BeoDoc; d: BeoData; photoUrl: string | null; hideInternal: boolean }) {
  const header = (page: number) => (
    <header className="flex items-start justify-between border-b-2 border-[#cea449] pb-1.5">
      <div>
        <p className="font-heading text-[15px] font-bold leading-tight text-[#253668]">AWAY BANGKOK RIVERSIDE KENE</p>
        <p className="text-[9px] text-gray-600">1, Soi 35, Charoen Nakhon Road, Khlongsarn, Bangkok, 10600 Thailand</p>
      </div>
      <div className="text-right">
        <p className="font-heading text-[13px] font-semibold text-[#253668]">BANQUET EVENT ORDER</p>
        <p className="text-[10px]">BEO No. <b>{beo.beo_no}</b> · Page {page} of 2</p>
      </div>
    </header>
  )
  const kv = (k: string, v: ReactNode) => (
    <p className="leading-snug">
      <span className="text-gray-500">{k}: </span>
      <b className="font-semibold">{v || '-'}</b>
    </p>
  )
  const fo = d.front_office
  const total = totalCharge(d, beo.gtd_pax)
  const bTotal = breakdownTotal(d)

  return (
    <>
      {/* ───────── PAGE 1 ───────── */}
      <div className="print-paper mx-auto mb-4 w-[210mm] min-h-[297mm] break-after-page bg-white p-[10mm] text-[10px] leading-snug text-black shadow-lg">
        {header(1)}

        <div className="mt-2 grid grid-cols-2 gap-x-4 border border-[#253668]/40 p-2">
          <div>
            {kv('Account', beo.account)}
            {kv('Contact', beo.contact)}
            {kv('Address', beo.address)}
            {kv('Branch', beo.branch)}
            {kv('Tax ID', beo.tax_id)}
            {kv('Phone', beo.phone)}
          </div>
          <div>
            {kv('Event Date', fmtLong(beo.event_date))}
            {kv('On site contact', beo.on_site_contact)}
            {kv('Post As', beo.post_as)}
            {kv('Booking Type', beo.booking_type)}
            {kv('Events Sales', beo.events_sales)}
            {kv('Sales Owner', beo.sales_owner)}
            {kv('GTD Pax', beo.gtd_pax)}
          </div>
        </div>

        <Section title="SCHEDULE">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Time', 'Venue', 'Function', 'Set-up', 'GTD', 'EXP', 'SET'].map((h) => (
                  <Th key={h}>{h}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.schedule.map((r, i) => (
                <tr key={i}>
                  <Td>{r.time}</Td>
                  <Td>{r.venue}</Td>
                  <Td>{r.function}</Td>
                  <Td>{r.setup}</Td>
                  <Td className="text-center">{r.gtd}</Td>
                  <Td className="text-center">{r.exp}</Td>
                  <Td className="text-center">{r.set}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title={`AM COFFEE BREAK${d.am.time ? ` — ${d.am.time}` : ''}`}>
          <BiList items={d.am.items} />
          {d.am.note && <p className="mt-0.5 italic text-gray-600">{d.am.note}</p>}
        </Section>

        <Section title={`LUNCH / DINNER${d.lunch.time ? ` — ${d.lunch.time}` : ''}`}>
          <table className="w-full border-collapse">
            <tbody>
              {(
                [
                  ['Starter', d.lunch.starter],
                  ['Soup', d.lunch.soup],
                  ['Main Dish', d.lunch.main],
                  ['Dessert', d.lunch.dessert],
                ] as [string, Bilingual][]
              ).map(([k, v]) => (
                <tr key={k}>
                  <Td className="w-24 font-semibold">{k}</Td>
                  <Td>{bi(v) || '-'}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title={`PM COFFEE BREAK${d.pm.time ? ` — ${d.pm.time}` : ''}`}>
          <BiList items={d.pm.items} />
          {d.pm.note && <p className="mt-0.5 italic text-gray-600">{d.pm.note}</p>}
        </Section>

        <Section title="BANQUET: VENUE SET UP / LINEN">
          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <Lines items={d.setup} />
            </div>
            {photoUrl && (
              <figure className="w-[70mm] shrink-0">
                <img src={photoUrl} alt="Setup Photo" className="max-h-[55mm] w-full border border-gray-400 object-contain" />
                <figcaption className="text-center text-[8px] text-gray-500">Setup Photo</figcaption>
              </figure>
            )}
          </div>
        </Section>
      </div>

      {/* ───────── PAGE 2 ───────── */}
      <div className="print-paper mx-auto mb-4 w-[210mm] min-h-[297mm] bg-white p-[10mm] text-[10px] leading-snug text-black shadow-lg">
        {header(2)}

        <Section title="BEVERAGE">
          <BiList items={d.beverage} />
        </Section>
        <Section title="AV / LIGHTING / ENGINEERING">
          <Lines items={d.av} />
        </Section>
        <Section title="SIGNAGE & ARTIST">
          <Lines items={d.signage} />
        </Section>
        <Section title="HOUSEKEEPING / FLORIST">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="font-semibold">Housekeeping</p>
              <Lines items={d.housekeeping} />
            </div>
            <div>
              <p className="font-semibold">Florist</p>
              <Lines items={d.florist} />
            </div>
          </div>
          {d.sec.some((s) => s.trim()) && (
            <div className="mt-1">
              <p className="font-semibold">Special Requirement (SEC)</p>
              <Lines items={d.sec} />
            </div>
          )}
        </Section>

        <Section title="FRONT OFFICE">
          <div className="grid grid-cols-2 gap-x-4">
            <div>
              {kv('Check-in', fmtLong(fo.checkin))}
              {kv('Check-out', fmtLong(fo.checkout))}
              {kv('Rooms', fo.room_types.filter((r) => r.type).map((r) => `${r.type} x ${r.qty || 0}`).join(', '))}
              {kv('Total Rooms', fo.total_rooms)}
            </div>
            <div>
              {kv('Total Expenses', fo.total_expenses)}
              {kv('Note', fo.note)}
            </div>
          </div>
          <table className="mt-1 w-full border-collapse">
            <thead>
              <tr>
                <Th>Room Type</Th>
                <Th>Guest 1</Th>
                <Th>Guest 2</Th>
              </tr>
            </thead>
            <tbody>
              {d.rooming.map((r, i) => (
                <tr key={i}>
                  <Td>{r.room_type}</Td>
                  <Td>{r.guest1}</Td>
                  <Td>{r.guest2}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-1 border-t border-dashed border-gray-400 pt-1">
            <p className="font-semibold">Tax Invoice Info</p>
            {kv('ชื่อบริษัท', d.tax_invoice.company_th)}
            {kv('ที่อยู่', d.tax_invoice.address)}
            <div className="grid grid-cols-2">
              {kv('เลขผู้เสียภาษี', d.tax_invoice.tax_id)}
              {kv('สาขา', d.tax_invoice.branch)}
            </div>
          </div>
        </Section>

        <Section title={hideInternal ? 'SPECIAL REQUIREMENT' : 'INTERNAL BREAKDOWN & SPECIAL REQUIREMENT'}>
          {!hideInternal && (
            <table className="mb-1 w-full border-collapse">
              <tbody>
                {d.breakdown.filter((r) => r.item).map((r, i) => (
                  <tr key={i}>
                    <Td>{r.item}</Td>
                    <Td className="w-28 text-right">{fmtMoney(num(r.amount))}</Td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <Td className="text-right">Total Baht net / pax</Td>
                  <Td className="text-right">{fmtMoney(bTotal)}</Td>
                </tr>
              </tbody>
            </table>
          )}
          <p>{d.special || '-'}</p>
        </Section>

        <Section title="OTHER DEPARTMENTS (CC)">
          <div className="grid grid-cols-4 gap-x-2">
            {CC_DEPTS.map((c) => (
              <span key={c} className="flex items-center gap-1">
                <span className="flex size-2.5 items-center justify-center border border-black text-[8px] leading-none">{d.cc.includes(c) ? '✓' : ''}</span>
                {c}
              </span>
            ))}
          </div>
          <p className="mt-1 border-t border-dashed border-gray-400 pt-1">
            Issued (BEO)s by: <b>{d.issued.name || '-'}</b> · {d.issued.position || '-'} · {fmtLong(d.issued.date)}
          </p>
        </Section>

        {!hideInternal && (
          <Section title="BILLING INSTRUCTIONS">
            {kv('Master Account', d.billing.master_account)}
            {kv('Package Rate x GTD', `${fmtMoney(num(d.billing.rate))} x ${beo.gtd_pax} = ${fmtMoney(total)} Baht (Total Charge)`)}
            {kv('Authorized person', d.billing.authorized)}
            {kv('Deposit & Payment Settlement', d.billing.deposit)}
          </Section>
        )}
      </div>
    </>
  )
}

/** Fetches the BEO and renders the 2-page A4 view. With onClose it is a modal with print/share tools; without it, the read-only share page. */
export default function BeoPrint({ docId, onClose, forceHide }: { docId: string; onClose?: () => void; forceHide?: boolean }) {
  const [beo, setBeo] = useState<BeoDoc | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [hide, setHide] = useState(!!forceHide)
  const [copied, setCopied] = useState(false)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    supabase
      .from('beo_docs')
      .select('*')
      .eq('id', docId)
      .maybeSingle()
      .then(async ({ data }) => {
        const b = data as BeoDoc | null
        if (!b) return setMissing(true)
        setBeo(b)
        if (b.setup_photo_path) setPhoto((await signedUrls([b.setup_photo_path]))[b.setup_photo_path] ?? null)
      })
  }, [docId])

  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = '@page { size: A4 portrait; margin: 0 }'
    document.head.appendChild(style)
    return () => style.remove()
  }, [])

  const shareUrl = `${window.location.origin}${window.location.pathname}#/share/beo/${docId}${hide ? '?hide=1' : ''}`
  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      toast.success('คัดลอกลิงก์แล้ว (อ่านอย่างเดียว)')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('คัดลอกไม่สำเร็จ', { description: shareUrl })
    }
  }

  return createPortal(
    <div id="print-portal" className="fixed inset-0 z-50 overflow-auto bg-black/60 p-3 sm:p-6">
      {onClose && (
        <div className="no-print mx-auto mb-3 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[#253668]" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            ซ่อน Internal Breakdown & Billing
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={copy}>
              {copied ? <Check /> : <Link2 />} Share Link (Read-only)
            </Button>
            <Button size="sm" variant="accent" onClick={() => window.print()}>
              <Printer /> Print / Save as PDF
            </Button>
            <Button size="sm" variant="outline" onClick={onClose}>
              <X /> ปิด
            </Button>
          </div>
        </div>
      )}
      {missing ? (
        <p className="text-center text-white">ไม่พบเอกสาร BEO</p>
      ) : !beo ? (
        <p className="text-center text-white">กำลังโหลด…</p>
      ) : (
        <div className="overflow-x-auto">
          <BeoDocument beo={beo} d={normalizeBeoData(beo.data)} photoUrl={photo} hideInternal={hide} />
        </div>
      )}
      {!onClose && !missing && beo && (
        <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-center">
          <Button size="sm" variant="accent" onClick={() => window.print()}>
            <Printer /> Print / Save as PDF
          </Button>
        </div>
      )}
    </div>,
    document.body,
  )
}
