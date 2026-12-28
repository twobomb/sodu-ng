import { useQuery, useMutation } from '@tanstack/react-query';
import {
    getRtpReportDepartments,
    previewRtpReport,
    exportRtpReport,
} from '../api/rtpReport';

// Подразделения, доступные пользователю (как в «Доступ» карточки вызова)
export const useRtpReportDepartments = () =>
    useQuery({
        queryKey: ['rtp-report-departments'],
        queryFn: () => getRtpReportDepartments().then((r) => r.data),
        staleTime: 60 * 1000,
    });

// Предпросмотр отчёта. Пустой department_ids = все доступные подразделения.
export const useRtpReportPreview = ({ date_from, date_to, department_ids, enabled = true }) =>
    useQuery({
        queryKey: ['rtp-report', date_from, date_to, department_ids],
        queryFn: () =>
            previewRtpReport({ date_from, date_to, department_ids }).then((r) => r.data),
        enabled: enabled && !!date_from && !!date_to && date_to >= date_from,
        staleTime: 10 * 1000,
    });

export const useExportRtpReport = () =>
    useMutation({ mutationFn: exportRtpReport });
