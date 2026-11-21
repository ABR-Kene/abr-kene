import type { WorkOrderPriority, WorkOrderStatus } from '@/types/db'

export const LOCATION_GROUPS: { group: string; items: string[] }[] = [
  { group: 'ห้องพัก', items: ['ชั้น 2', 'ชั้น 3', 'ชั้น 4', 'ชั้น 5', 'ชั้น 6', 'ชั้น 7'] },
  { group: 'พื้นที่ส่วนกลาง', items: ['ล็อบบี้', 'ทางเดินชั้น 1', 'ลิฟต์', 'บันไดหนีไฟ', 'ที่จอดรถ'] },
  { group: 'ห้องอาหารและบาร์', items: ['ห้องอาหารหลัก', 'บาร์ริมแม่น้ำ', 'ห้องประชุม', 'ห้องจัดเลี้ยง'] },
  { group: 'หลังบ้าน', items: ['ห้องครัว', 'ห้องซักรีด', 'ห้องพนักงาน', 'ห้องเครื่อง', 'สำนักงาน'] },
  { group: 'สันทนาการ', items: ['สระว่ายน้ำ', 'ฟิตเนส', 'สปา'] },
]

export const STATUS_META: Record<WorkOrderStatus, { label: string; variant: 'warning' | 'secondary' | 'success' }> = {
  pending: { label: 'รอดำเนินการ', variant: 'warning' },
  in_progress: { label: 'กำลังซ่อม', variant: 'secondary' },
  completed: { label: 'เสร็จสิ้น', variant: 'success' },
}

export const PRIORITY_META: Record<WorkOrderPriority, { label: string; variant: 'outline' | 'secondary' | 'warning' | 'destructive' }> = {
  low: { label: 'ต่ำ', variant: 'outline' },
  normal: { label: 'ปกติ', variant: 'secondary' },
  high: { label: 'สูง', variant: 'warning' },
  urgent: { label: 'เร่งด่วน', variant: 'destructive' },
}
