import type { Language, UserRole } from '@/types';

export type GenderType = 'male' | 'female' | 'other';
export type StudentStatus =
  | 'active'
  | 'promoted'
  | 'transferred'
  | 'graduated'
  | 'withdrawn'
  | 'inactive';
export type TeacherStatus = 'active' | 'on_leave' | 'resigned' | 'inactive';
export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'late'
  | 'excused'
  | 'half_day';
export type SubjectType = 'core' | 'elective' | 'co_curricular';
export type ExamStatus =
  | 'scheduled'
  | 'ongoing'
  | 'completed'
  | 'published'
  | 'cancelled';
export type FeeType =
  | 'tuition'
  | 'transport'
  | 'annual'
  | 'admission'
  | 'exam'
  | 'other';
export type FeeFrequency =
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'annual'
  | 'one_time';
export type FeeStatus = 'pending' | 'partial' | 'paid' | 'overdue' | 'waived';
export type PaymentMethod =
  | 'cash'
  | 'bank_transfer'
  | 'upi'
  | 'cheque'
  | 'card'
  | 'online';
export type NoticeAudience = 'all' | 'admins' | 'teachers' | 'students' | 'class';
export type NoticePriority = 'normal' | 'important' | 'urgent';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type DayOfWeek =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ProfileRow = {
  id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  designation: string | null;
  avatar_url: string | null;
  preferred_language: Language;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type SchoolRow = {
  id: string;
  name: string;
  code: string;
  affiliation_number: string | null;
  motto: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string;
  logo_url: string | null;
  timezone: string;
  default_language: Language;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type AcademicSessionRow = {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type ClassRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  name: string;
  numeric_level: number | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type SectionRow = {
  id: string;
  school_id: string;
  class_id: string;
  name: string;
  room_number: string | null;
  capacity: number;
  class_teacher_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type SubjectRow = {
  id: string;
  school_id: string;
  class_id: string | null;
  name: string;
  code: string;
  subject_type: SubjectType;
  description: string | null;
  max_marks: number;
  passing_marks: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type TeacherRow = {
  id: string;
  school_id: string;
  profile_id: string | null;
  employee_code: string;
  first_name: string;
  last_name: string | null;
  gender: GenderType | null;
  date_of_birth: string | null;
  email: string | null;
  phone: string | null;
  alternate_phone: string | null;
  department: string | null;
  designation: string;
  qualification: string | null;
  specialization: string | null;
  experience_years: number | null;
  joining_date: string;
  photo_url: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  blood_group: string | null;
  status: TeacherStatus;
  created_at: string;
  updated_at: string;
}

export type StudentRow = {
  id: string;
  school_id: string;
  profile_id: string | null;
  academic_session_id: string;
  class_id: string;
  section_id: string;
  admission_number: string;
  roll_number: string | null;
  first_name: string;
  last_name: string | null;
  gender: GenderType | null;
  date_of_birth: string | null;
  blood_group: string | null;
  email: string | null;
  phone: string | null;
  admission_date: string;
  previous_school: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  medical_notes: string | null;
  photo_url: string | null;
  father_name: string | null;
  father_phone: string | null;
  mother_name: string | null;
  mother_phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_relation: string | null;
  guardian_email: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  uses_transport: boolean;
  transport_route: string | null;
  transport_fee_structure_id: string | null;
  status: StudentStatus;
  created_at: string;
  updated_at: string;
}

export type TeacherAssignmentRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  teacher_id: string;
  class_id: string;
  section_id: string;
  subject_id: string | null;
  is_class_teacher: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type StudentAttendanceRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  class_id: string;
  section_id: string;
  subject_id: string | null;
  attendance_date: string;
  status: AttendanceStatus;
  remarks: string | null;
  marked_by: string | null;
  created_at: string;
  updated_at: string;
}

export type TeacherAttendanceRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  teacher_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  check_in_time: string | null;
  check_out_time: string | null;
  remarks: string | null;
  marked_by: string | null;
  created_at: string;
  updated_at: string;
}

export type HomeworkRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
  teacher_id: string;
  title: string;
  description: string | null;
  assigned_date: string;
  due_date: string;
  max_marks: number | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export type HomeworkAttachmentRow = {
  id: string;
  school_id: string;
  homework_id: string;
  file_name: string;
  file_url: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ExaminationRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  name: string;
  term_name: string | null;
  description: string | null;
  start_date: string;
  end_date: string;
  status: ExamStatus;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ExamSubjectRow = {
  id: string;
  school_id: string;
  examination_id: string;
  class_id: string;
  subject_id: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  room_number: string | null;
  max_marks: number;
  passing_marks: number;
  created_at: string;
  updated_at: string;
}

export type StudentMarkRow = {
  id: string;
  school_id: string;
  exam_subject_id: string;
  student_id: string;
  marks_obtained: number | null;
  is_absent: boolean;
  grade: string | null;
  remarks: string | null;
  entered_by: string | null;
  created_at: string;
  updated_at: string;
}

export type FeeStructureRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  class_id: string;
  fee_type: FeeType;
  category: string;
  name: string;
  route_label: string | null;
  description: string | null;
  amount: number;
  frequency: FeeFrequency;
  due_day: number | null;
  late_fee_per_day: number;
  is_mandatory: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type FeeRecordRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  fee_structure_id: string | null;
  fee_type: FeeType;
  head_label: string | null;
  billing_period: string | null;
  invoice_number: string;
  title: string;
  amount_due: number;
  discount_amount: number;
  late_fee_amount: number;
  amount_paid: number;
  due_date: string;
  status: FeeStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type FeePaymentRow = {
  id: string;
  school_id: string;
  fee_record_id: string;
  student_id: string;
  receipt_number: string;
  receipt_group_id: string | null;
  receipt_group_number: string | null;
  amount: number;
  payment_method: PaymentMethod;
  payment_date: string;
  transaction_reference: string | null;
  notes: string | null;
  received_by: string | null;
  created_at: string;
  updated_at: string;
}

export type TimetableRow = {
  id: string;
  school_id: string;
  academic_session_id: string;
  class_id: string;
  section_id: string;
  subject_id: string | null;
  teacher_id: string | null;
  day_of_week: DayOfWeek;
  period_number: number;
  start_time: string;
  end_time: string;
  room_number: string | null;
  is_break: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type NoticeRow = {
  id: string;
  school_id: string;
  title: string;
  content: string;
  audience: NoticeAudience;
  priority: NoticePriority;
  class_id: string | null;
  section_id: string | null;
  attachment_url: string | null;
  published_by: string | null;
  publish_at: string;
  expires_at: string | null;
  is_pinned: boolean;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export type LeaveApplicationRow = {
  id: string;
  school_id: string;
  applicant_profile_id: string;
  applicant_role: UserRole;
  student_id: string | null;
  teacher_id: string | null;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export type ActivityLogRow = {
  id: string;
  school_id: string | null;
  actor_id: string | null;
  actor_role: UserRole | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  description: string | null;
  metadata: Json;
  ip_address: string | null;
  created_at: string;
  updated_at: string;
}

type TableDefinition<
  Row,
  AutoKeys extends keyof Row = Extract<keyof Row, 'id' | 'created_at' | 'updated_at'>,
> = {
  Row: Row;
  Insert: Partial<Pick<Row, AutoKeys>> & Omit<Row, AutoKeys>;
  Update: Partial<Row>;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      schools: TableDefinition<SchoolRow>;
      academic_sessions: TableDefinition<AcademicSessionRow>;
      profiles: TableDefinition<ProfileRow, 'created_at' | 'updated_at'>;
      classes: TableDefinition<ClassRow>;
      sections: TableDefinition<SectionRow>;
      subjects: TableDefinition<SubjectRow>;
      teachers: TableDefinition<TeacherRow>;
      students: TableDefinition<StudentRow>;
      teacher_assignments: TableDefinition<TeacherAssignmentRow>;
      student_attendance: TableDefinition<StudentAttendanceRow>;
      teacher_attendance: TableDefinition<TeacherAttendanceRow>;
      homework: TableDefinition<HomeworkRow>;
      homework_attachments: TableDefinition<HomeworkAttachmentRow>;
      examinations: TableDefinition<ExaminationRow>;
      exam_subjects: TableDefinition<ExamSubjectRow>;
      student_marks: TableDefinition<StudentMarkRow>;
      fee_structures: TableDefinition<FeeStructureRow>;
      fee_records: TableDefinition<FeeRecordRow>;
      fee_payments: TableDefinition<FeePaymentRow>;
      timetables: TableDefinition<TimetableRow>;
      notices: TableDefinition<NoticeRow>;
      leave_applications: TableDefinition<LeaveApplicationRow>;
      activity_logs: TableDefinition<ActivityLogRow>;
    };
    Views: Record<string, never>;
    Functions: {
      get_my_role: { Args: Record<string, never>; Returns: UserRole | null };
      get_my_school_id: { Args: Record<string, never>; Returns: string | null };
      is_super_admin: { Args: Record<string, never>; Returns: boolean };
      is_school_admin: { Args: Record<string, never>; Returns: boolean };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      is_same_school: { Args: { target_school_id: string }; Returns: boolean };
      get_my_teacher_id: { Args: Record<string, never>; Returns: string | null };
      get_my_student_id: { Args: Record<string, never>; Returns: string | null };
      get_my_student_class_id: { Args: Record<string, never>; Returns: string | null };
      get_my_student_section_id: { Args: Record<string, never>; Returns: string | null };
      is_own_teacher_record: { Args: { target_teacher_id: string }; Returns: boolean };
      is_own_student_record: { Args: { target_student_id: string }; Returns: boolean };
      is_teacher_assigned_to_section: { Args: { target_section_id: string }; Returns: boolean };
      is_teacher_assigned_to_class: { Args: { target_class_id: string }; Returns: boolean };
      is_teacher_assigned_to_subject: {
        Args: { target_section_id: string; target_subject_id: string | null };
        Returns: boolean;
      };
      is_teacher_of_class_subject: {
        Args: { target_class_id: string; target_subject_id: string };
        Returns: boolean;
      };
      is_teacher_of_student: { Args: { target_student_id: string }; Returns: boolean };
      is_class_teacher_of_student: { Args: { target_student_id: string }; Returns: boolean };
      get_school_teacher_directory: {
        Args: Record<string, never>;
        Returns: Array<{
          id: string;
          first_name: string;
          last_name: string | null;
          designation: string;
          photo_url: string | null;
        }>;
      };
    };
    Enums: {
      user_role: UserRole;
      gender_type: GenderType;
      language_code: Language;
      student_status: StudentStatus;
      teacher_status: TeacherStatus;
      attendance_status: AttendanceStatus;
      subject_type: SubjectType;
      exam_status: ExamStatus;
      fee_type: FeeType;
      fee_frequency: FeeFrequency;
      fee_status: FeeStatus;
      payment_method: PaymentMethod;
      notice_audience: NoticeAudience;
      notice_priority: NoticePriority;
      leave_status: LeaveStatus;
      day_of_week: DayOfWeek;
    };
    CompositeTypes: Record<string, never>;
  };
}
