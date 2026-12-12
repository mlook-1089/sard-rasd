'use client';
import StudentsReport from '@/components/StudentsReport';

// نفس تقرير المشرف، مع زيادات المدير: فلتر اللجنة والحلقة، رقم اللجنة قبل الحلقة،
// وفي صفحة الطالب: واتساب لولي الأمر وتعديل الطالب
export default function AdminStudentsReportPage() {
  return <StudentsReport admin title="تقرير الطلاب" />;
}
