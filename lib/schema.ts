import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  primaryKey,
  index,
  boolean,
  jsonb,
  unique
} from 'drizzle-orm/pg-core';

// ----- Singleton settings row (id = 1) -----
export const settings = pgTable('settings', {
  id: integer('id').primaryKey(),
  institutionName: text('institution_name').default('مجمع تحفيظ القرآن الكريم').notNull(),
  logoUrl: text('logo_url'),
  subLogoUrl: text('sub_logo_url'),
  loginImageUrl: text('login_image_url'),
  certificateBgUrl: text('certificate_bg_url'),
  totalScore: integer('total_score').default(100).notNull(),
  passThreshold: integer('pass_threshold').default(60).notNull(),
  failScore: integer('fail_score').default(50).notNull(),
  // درجة الحزب اللي ما رُصد في نسبة الطالب
  unreadScore: integer('unread_score').default(0).notNull(),
  // درجة الحزب اللي ما رُصد إذا كان الطالب غائبًا؛ null = مثل unreadScore
  absentScore: integer('absent_score'),
  errorDeduction: integer('error_deduction').default(2).notNull(),
  alertDeduction: integer('alert_deduction').default(1).notNull(),
  slowSessionMinutes: integer('slow_session_minutes').default(5).notNull(),
  stuckSessionMinutes: integer('stuck_session_minutes').default(10).notNull(),
  honorLabels: jsonb('honor_labels').$type<Record<string, string>>().default({
    hizbs: 'الأحزاب المنجزة',
    pages: 'الأوجه المقروءة',
    circles: 'عدد الحلقات',
    students: 'عدد الطلاب',
    completion: 'متوسط النسبة',
    sessions: 'جلسات التسميع'
  }),
  levelGroups: jsonb('level_groups').$type<Array<{ name: string; levels: string[] }>>().default([]).notNull(),
  whatsappTemplate: text('whatsapp_template').default(
    'السلام عليكم ورحمة الله\nتقرير الطالب {name}\nالمنجز: {memorized} / {hizbs}\nالأخطاء: {errors} | التنبيهات: {alerts}\nنسبة الإنجاز: {completion}%'
  ).notNull(),
  adminPasswordHash: text('admin_password_hash').notNull(),
  reciterPasswordHash: text('reciter_password_hash').notNull(),
  // ===== تكامل ناظم =====
  nazemEnabled: boolean('nazem_enabled').default(false).notNull(),
  // «لجنة المتبقين» المؤقتة: تفعيلها، والطلاب المخفيين منها
  leftoverEnabled: boolean('leftover_enabled').default(false).notNull(),
  leftoverHidden: jsonb('leftover_hidden').$type<number[]>().default([]).notNull(),
  // قائمة المتبقين الثابتة: تتحدث بس لما يضغط المدير «تحديث»
  leftoverList: jsonb('leftover_list').$type<number[]>().default([]).notNull(),
  nazemCompanyId: integer('nazem_company_id'),           // معرف اللجنة/المجمع في ناظم
  nazemDefaultReaderId: integer('nazem_default_reader_id'), // reader_id الافتراضي عند تعذر الربط
  // خريطة: student.id (محلي) → nazem_student_id
  nazemStudentMap: jsonb('nazem_student_map').$type<Record<string, number>>().default({}).notNull(),
  // خريطة: اسم المسمع (نص الجلسة) → nazem_reader_id
  nazemReaderMap: jsonb('nazem_reader_map').$type<Record<string, number>>().default({}).notNull(),
  // قفل عملية الرفع — غير null = هناك رفع جارٍ منذ هذا الوقت
  nazemUploadLockAt: timestamp('nazem_upload_lock_at'),
  // حالة المزامنة لكل طالب: { "<nazem_student_id>": last_known_units_count }
  // نستعملها للكشف عن التكرار: لو تطابقت القيمة الحالية في ناظم مع آخر ما نعرفه، الرفع آمن.
  nazemSyncState: jsonb('nazem_sync_state').$type<Record<string, number>>().default({}).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

// ----- Server-only secrets (never selected by page/API code) -----
export const appSecrets = pgTable('app_secrets', {
  key: text('key').primaryKey(),
  value: text('value').notNull()
});

// ----- Programs (برامج السرد) -----
// Only ONE program is active at a time (is_active=true). Others are archived
// (archived_at NOT NULL) but their sessions/attendance remain for reporting.
export const programs = pgTable('programs', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  isActive: boolean('is_active').default(false).notNull(),
  archivedAt: timestamp('archived_at'),
  // Last day (Riyadh calendar date, YYYY-MM-DD) teachers may edit ajzaa.
  registrationDeadline: text('registration_deadline'),
  // Date of the recitation exam itself (YYYY-MM-DD), shown to teachers.
  examDate: text('exam_date'),
  // Attendance marked after this time (HH:MM, Riyadh) counts as late.
  lateTime: text('late_time'),
  createdAt: timestamp('created_at').defaultNow().notNull()
}, (t) => ({
  activeIdx: index('programs_active_idx').on(t.isActive)
}));

// ----- Circles (الحلقات) -----
export const circles = pgTable('circles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  teacherName: text('teacher_name'),
  teacherPhone: text('teacher_phone'),
  linkToken: text('link_token'),
  revokedTokens: jsonb('revoked_tokens').$type<string[]>().default([]).notNull(),
  // false = this circle does not take part in the current recitation program,
  // so it is left out of the registration tracking counts and reminders.
  registrationTargeted: boolean('registration_targeted').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull()
}, (t) => ({
  tokenIdx: index('circles_token_idx').on(t.linkToken)
}));

// ----- Committees (اللجان) -----
export const committees = pgTable('committees', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  // Capacity constraints — used by the smart auto-assign feature.
  maxStudents: integer('max_students'),      // nullable = no cap
  minStudents: integer('min_students'),      // nullable = no floor
  maxHizbs: integer('max_hizbs'),            // sum of assigned hizbs across students
  minHizbs: integer('min_hizbs'),
  // Diversity cap: no single circle can contribute more than N students to this committee
  maxPerCircle: integer('max_per_circle'),
  // اسم مشرف اللجنة إذا ما لها حساب مشرف
  supervisorName: text('supervisor_name'),
  createdAt: timestamp('created_at').defaultNow().notNull()
});

// ----- Supervisors (مشرفو اللجان) -----
export const supervisors = pgTable('supervisors', {
  id: serial('id').primaryKey(),
  username: text('username').notNull(),
  displayName: text('display_name'),
  passwordHash: text('password_hash').notNull(),
  committeeId: integer('committee_id').references(() => committees.id, { onDelete: 'set null' }),
  // مشرف «لجنة المتبقين» المؤقتة (بدل لجنة ثابتة)
  leftover: boolean('leftover').default(false).notNull(),
  canEditRecords: boolean('can_edit_records').default(true).notNull(),
  canDeleteRecords: boolean('can_delete_records').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull()
}, (t) => ({
  usernameIdx: index('supervisors_username_idx').on(t.username)
}));

// ----- Students (الطلاب) -----
// status: waiting_hizbs | waiting_committee | active
export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  nationalId: text('national_id'),
  parentPhone: text('parent_phone'),
  level: text('level'),
  circleId: integer('circle_id').references(() => circles.id, { onDelete: 'set null' }),
  committeeId: integer('committee_id').references(() => committees.id, { onDelete: 'set null' }),
  passwordHash: text('password_hash').notNull(),
  hizbsLocked: boolean('hizbs_locked').default(false).notNull(),
  // Hizbs of the last central exam: a shaded, optional suggestion for the teacher.
  examHizbs: jsonb('exam_hizbs').$type<number[]>().default([]).notNull(),
  // While moved into the «منارة» circle: the circle to return the student to.
  homeCircleId: integer('home_circle_id'),
  status: text('status').default('waiting_hizbs').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull()
}, (t) => ({
  circleIdx: index('students_circle_idx').on(t.circleId),
  committeeIdx: index('students_committee_idx').on(t.committeeId),
  statusIdx: index('students_status_idx').on(t.status)
}));

// ----- Student assigned hizbs (which of 1..60 a student must recite) -----
export const studentHizbs = pgTable('student_hizbs', {
  studentId: integer('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  hizbNumber: integer('hizb_number').notNull(),
  // Set by the administration through the mandatory-hizbs import. Teachers can
  // add assignments, but can never remove an already assigned hizb.
  isMandatory: boolean('is_mandatory').default(false).notNull()
}, (t) => ({
  pk: primaryKey({ columns: [t.studentId, t.hizbNumber] })
}));

// ----- Recitation sessions -----
export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  committeeId: integer('committee_id').references(() => committees.id, { onDelete: 'set null' }),
  programId: integer('program_id').references(() => programs.id, { onDelete: 'set null' }),
  hizbNumber: integer('hizb_number').notNull(),
  reciterName: text('reciter_name').notNull(),
  recordingMode: text('recording_mode').default('manual').notNull(), // manual | mushaf
  deviceTag: text('device_tag'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
  durationSeconds: integer('duration_seconds'),
  errors: integer('errors').default(0).notNull(),
  alerts: integer('alerts').default(0).notNull(),
  score: integer('score'),
  passed: boolean('passed'),
  cancelled: boolean('cancelled').default(false).notNull(),
  // Updated by the client via /api/sessions/[id]/heartbeat every ~30s while the
  // session is open. A session whose last ping is older than STALE_PING_MS is
  // considered dead (orphan) and auto-cancellable.
  lastPingAt: timestamp('last_ping_at'),
  // Audit trail for cancellations. Values:
  //   'manual-admin' | 'manual-supervisor' | 'manual-reciter' | 'auto-stale' | 'auto-same-reciter' | 'auto-race'
  cancelReason: text('cancel_reason'),
  cancelledBy: text('cancelled_by'), // 'admin' | 'supervisor:<id>' | 'reciter' | 'system'
  cancelledAt: timestamp('cancelled_at'),
  // آخر من عدّل الجلسة بعد حفظها (اسم المدير على جهازه أو اسم المشرف)
  editedBy: text('edited_by'),
  editedAt: timestamp('edited_at'),
  // ===== رفع إلى ناظم =====
  nazemUploadedAt: timestamp('nazem_uploaded_at'),
  nazemError: text('nazem_error')
}, (t) => ({
  studentIdx: index('sessions_student_idx').on(t.studentId),
  committeeIdx: index('sessions_committee_idx').on(t.committeeId),
  programIdx: index('sessions_program_idx').on(t.programId),
  activeIdx: index('sessions_active_idx').on(t.endedAt),
  dateIdx: index('sessions_date_idx').on(t.startedAt),
  pingIdx: index('sessions_ping_idx').on(t.lastPingAt)
}));

// ----- Verse-level marks recorded from the Mushaf flow -----
// More than one mark of the same type may be recorded on an ayah, so rows are
// intentionally not unique by (session, surah, ayah, type).
export const sessionMarks = pgTable('session_marks', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  surah: integer('surah').notNull(),
  ayah: integer('ayah').notNull(),
  type: text('type').notNull(), // error | alert
  word: text('word'), // «صفحة:سطر:مقطع:كلمة» للتحديد على الكلمة؛ فارغ = الآية كلها
  createdAt: timestamp('created_at').defaultNow().notNull()
}, (t) => ({
  sessionIdx: index('session_marks_session_idx').on(t.sessionId),
  verseIdx: index('session_marks_verse_idx').on(t.surah, t.ayah)
}));

// ----- Attendance (التحضير بلا تاريخ) -----
// One row per (student, program). Status cycles: unset -> present -> absent -> unset.
// No date — this is a snapshot of engagement within the program.
export const attendance = pgTable('attendance', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  programId: integer('program_id').notNull().references(() => programs.id, { onDelete: 'cascade' }),
  committeeId: integer('committee_id').references(() => committees.id, { onDelete: 'set null' }),
  status: text('status').default('unset').notNull(), // present | absent | unset
  updatedAt: timestamp('updated_at').defaultNow().notNull()
}, (t) => ({
  uniq: unique('attendance_student_program_uq').on(t.studentId, t.programId),
  programIdx: index('attendance_program_idx').on(t.programId)
}));

export type Settings = typeof settings.$inferSelect;
export type Circle = typeof circles.$inferSelect;
export type Committee = typeof committees.$inferSelect;
export type Supervisor = typeof supervisors.$inferSelect;
export type Student = typeof students.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type SessionMark = typeof sessionMarks.$inferSelect;
export type Attendance = typeof attendance.$inferSelect;
export type Program = typeof programs.$inferSelect;
