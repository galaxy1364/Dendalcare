import type { Patient, Payment, Treatment } from '@/lib/supabase';
import { exportToCsv } from '@/lib/exportUtils';

export function exportPatientsDirectoryCsv(params: {
  patients: Patient[];
  treatments: Treatment[];
  payments: Payment[];
  getPatientFileNo: (p: Patient, idx?: number) => string;
}): void {
  const { patients, treatments, payments, getPatientFileNo } = params;
  const rows = patients.map((p, idx) => {
    const pTreatments = treatments.filter((t) => t.patient_id === p.id);
    const pPayments = payments.filter((pay) => pay.patient_id === p.id);
    const totalPaid = pPayments.reduce((s, pay) => s + Number(pay.amount), 0);
    const totalCost = pTreatments.reduce((s, t) => s + Number(t.total_cost), 0);
    return {
      file_no: getPatientFileNo(p, idx),
      first_name: p.first_name,
      last_name: p.last_name,
      national_id: p.national_id || '',
      phone: p.phone || '',
      gender: p.gender === 'female' ? 'زن' : p.gender === 'male' ? 'مرد' : 'نامشخص',
      insurance: p.insurance_provider || 'آزاد',
      total_cost: totalCost,
      total_paid: totalPaid,
      balance: totalCost - totalPaid,
      status: p.status === 'active' ? 'فعال' : 'آرشیوشده',
    };
  });
  exportToCsv(`MinaDental_Patients_${new Date().toISOString().slice(0, 10)}`, rows, [
    { key: 'file_no', label: 'شماره پرونده' },
    { key: 'first_name', label: 'نام' },
    { key: 'last_name', label: 'نام خانوادگی' },
    { key: 'national_id', label: 'کد ملی' },
    { key: 'phone', label: 'شماره تماس' },
    { key: 'gender', label: 'جنسیت' },
    { key: 'insurance', label: 'بیمه' },
    { key: 'total_cost', label: 'هزینه کل (تومان)' },
    { key: 'total_paid', label: 'پرداخت شده (تومان)' },
    { key: 'balance', label: 'مانده حساب (تومان)' },
    { key: 'status', label: 'وضعیت پرونده' },
  ]);
}
