import apiClient from './client';

// Подразделения для фильтра отчёта (доступные текущему пользователю)
export const getRtpReportDepartments = () =>
    apiClient.get('/rtp-report/departments');

// Предпросмотр отчёта «Расчёт количества РТП»
export const previewRtpReport = (data) =>
    apiClient.post('/rtp-report/preview', data);

// Выгрузка отчёта в Excel
export const exportRtpReport = (data) =>
    apiClient.post('/rtp-report/export', data);
