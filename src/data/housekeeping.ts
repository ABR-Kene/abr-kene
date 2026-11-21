import type { RoomState } from '@/types/db'

export const ROOM_STATES: { value: RoomState; label: string; tile: string; dot: string }[] = [
  { value: 'clean', label: 'Clean พร้อมขาย', tile: 'bg-emerald-50 border-emerald-300 text-emerald-900', dot: 'bg-emerald-500' },
  { value: 'dirty', label: 'Dirty รอทำความสะอาด', tile: 'bg-rose-50 border-rose-300 text-rose-900', dot: 'bg-rose-500' },
  { value: 'inspect', label: 'Inspect รอตรวจ', tile: 'bg-amber-50 border-amber-300 text-amber-900', dot: 'bg-amber-500' },
  { value: 'out_of_order', label: 'OOO ปิดซ่อม (Out of Order)', tile: 'bg-slate-200 border-slate-400 text-slate-800', dot: 'bg-slate-600' },
]

export const roomState = (v: RoomState) => ROOM_STATES.find((s) => s.value === v)!
