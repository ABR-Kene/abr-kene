export type LeaveType = 'annual' | 'sick' | 'personal' | 'unpaid' | 'other'
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

export interface PersonRef {
  full_name: string
  department: string
}

export interface LeaveRequest {
  id: string
  employee_id: string
  leave_type: LeaveType
  start_date: string
  end_date: string
  days: number
  day_part?: 'full' | 'am' | 'pm'
  reason: string | null
  status: LeaveStatus
  approver_id: string | null
  decided_at: string | null
  created_at: string
  employee?: PersonRef | null
}

export interface AttendanceLog {
  id: string
  employee_id: string
  work_date: string
  shift_code: string | null
  clock_in: string | null
  clock_out: string | null
  status: 'present' | 'late' | 'absent' | 'leave' | 'off'
  source: string
  external_ref: string | null
  late_minutes: number
  employee?: PersonRef | null
}

export type ScheduleRequestKind = 'dayoff_swap' | 'dayoff_bank' | 'dayoff_use' | 'time_adjust'

export interface ScheduleRequest {
  id: string
  employee_id: string
  kind: ScheduleRequestKind
  work_date: string
  other_date: string | null
  start_time: string | null
  end_time: string | null
  std_hours: number | null
  hours_delta: number
  days_delta: number
  reason: string | null
  status: LeaveStatus
  approver_id: string | null
  decided_at: string | null
  created_at: string
  employee?: PersonRef | null
}

export interface ShiftType {
  code: string
  name: string
  start_time: string | null
  end_time: string | null
  is_off: boolean
  color: string
  text_color: string
  sort_order: number
}

export interface ShiftAssignment {
  id: string
  employee_id: string
  work_date: string
  shift_code: string
}

export type WorkOrderStatus = 'pending' | 'in_progress' | 'completed'
export type WorkOrderPriority = 'low' | 'normal' | 'high' | 'urgent'

export interface WorkOrder {
  id: string
  title: string
  location: string
  description: string | null
  priority: WorkOrderPriority
  status: WorkOrderStatus
  requester_id: string | null
  assignee_id: string | null
  rating: number | null
  rating_comment: string | null
  completed_at: string | null
  created_at: string
  requester?: PersonRef | null
  assignee?: PersonRef | null
}

export type NoticeCategory = 'general' | 'policy' | 'promotion' | 'urgent'

export interface Notice {
  id: string
  title: string
  body: string
  category: NoticeCategory
  pinned: boolean
  created_by: string | null
  published_at: string
  author?: PersonRef | null
}

export type DocumentCategory = 'sop' | 'form' | 'evaluation' | 'finance' | 'tax_invoice' | 'other'

export interface DocumentItem {
  id: string
  title: string
  category: DocumentCategory
  description: string | null
  asset_id: string | null
  created_by: string | null
  created_at: string
  asset?: Pick<FileAsset, 'file_path' | 'original_name' | 'size_bytes' | 'mime_type'> | null
}

export interface FileAsset {
  id: string
  bucket: 'images' | 'files'
  file_path: string
  thumbnail_path: string | null
  original_name: string | null
  mime_type: string | null
  size_bytes: number | null
  ref_table: string | null
  ref_id: string | null
}

export type RoomState = 'clean' | 'dirty' | 'inspect' | 'out_of_order'

export interface RoomStatusRow {
  room_no: string
  floor: number | null
  kind: 'room' | 'public_area'
  name: string | null
  sort_order: number
  status: RoomState
  note: string | null
  updated_by: string | null
  updated_at: string
  updater?: { full_name: string } | null
}

export type LogbookType = 'event' | 'guest_request' | 'handover'
export type LogbookShift = 'morning' | 'afternoon' | 'night'

export interface LogbookEntry {
  id: string
  shift: LogbookShift
  entry_type: LogbookType
  content: string
  room_no: string | null
  guest_name: string | null
  department: string
  restricted: boolean
  status: 'open' | 'done'
  created_by: string | null
  created_at: string
  resolved_by: string | null
  resolved_at: string | null
  ack_by: string | null
  ack_at: string | null
  author?: PersonRef | null
  resolver?: { full_name: string } | null
  acker?: { full_name: string } | null
}

export type TransferType = 'food' | 'beverage' | 'general' | 'spoilage'
export type TransferStatus = 'pending_receive' | 'pending_approve' | 'pending_cost' | 'completed' | 'rejected'

export interface TransferDoc {
  id: string
  doc_no: string
  doc_type: TransferType
  doc_date: string
  from_dept: string
  to_dept: string
  status: TransferStatus
  total: number
  remarks: string | null
  created_by: string | null
  reject_reason: string | null
  rejected_at_step: number | null
  created_at: string
}

export interface TransferItem {
  id: string
  doc_id: string
  line_no: number
  description: string
  unit: string | null
  quantity: number
  cost: number
  amount: number
}

export interface TransferStep {
  id: string
  doc_id: string
  step: number
  action: 'done' | 'reject'
  by_id: string | null
  by_name: string
  by_position: string | null
  reason: string | null
  at: string
}
