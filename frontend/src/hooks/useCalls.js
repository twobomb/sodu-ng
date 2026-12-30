import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import * as api from '../api/calls';

// Инвалидирует кэши списков и карточек вызовов
const invalidateCalls = (queryClient) =>
    queryClient.invalidateQueries({
        predicate: (query) => {
            const key = query.queryKey[0];
            return (
                key === 'calls' ||
                key === 'call' ||
                key === 'call-history' ||
                // Список доступных вызовов (диалог смены статуса техники)
                key === 'units-calls-available'
            );
        },
    });

// ============================================================
// СПИСОК + ФИЛЬТРЫ
// ============================================================
export const useCalls = (filters = {}) => {
    const clean = {};
    for (const k of ['status', 'type', 'municipality', 'search', 'created_from', 'created_to', 'received_from', 'received_to', 'closed_from', 'closed_to', 'page', 'pageSize', 'sample', 'sample_id']) {
        if (filters[k] !== undefined && filters[k] !== '' && filters[k] !== null) {
            clean[k] = filters[k];
        }
    }
    return useQuery({
        queryKey: ['calls', clean],
        queryFn: () => api.getCalls(clean).then((r) => r.data),
        refetchOnWindowFocus: false,
        // Всегда обновляем список при возврате на страницу: после смены статуса
        // вызова, редактирования адреса, смены статуса техники и т.п. кеш мог
        // устареть, а глобально refetchOnMount выключен. Без этого список
        // показывал старые данные до полной перезагрузки страницы.
        refetchOnMount: 'always',
        // keepPreviousData: держим данные последней успешной страницы/фильтра на
        // экране, пока грузится новая. Это важно и при смене queryKey (разные страницы):
        // placeholderData: (prev)=>prev здесь БЕСПОЛЕЗЕН, т.к. для нового ключа prev
        // отсутствует. без этого на время загрузки data становится undefined,
        // totalPages обнуляется до 1, кнопки блокируются и «откатывают» страницу назад.
        placeholderData: keepPreviousData,
    });
};

// ============================================================
// МОНИТОРИНГ: вызовы в обработке (реальное время)
// ============================================================
export const useMonitorCalls = () =>
    useQuery({
        queryKey: ['calls', 'monitor'],
        queryFn: () => api.getMonitorCalls().then((r) => r.data),
        refetchInterval: 10 * 1000,
        refetchIntervalInBackground: false,
        staleTime: 5 * 1000,
    });

// Округа, доступные текущему пользователю
export const useMunicipalities = () =>
    useQuery({
        queryKey: ['calls', 'municipalities'],
        queryFn: () => api.getMunicipalities().then((r) => r.data),
        staleTime: 60 * 1000,
    });

// ============================================================
// ОДИН ВЫЗОВ (карточка)
// ============================================================
export const useCall = (id) =>
    useQuery({
        queryKey: ['call', id],
        queryFn: () => api.getCall(id).then((r) => r.data),
        enabled: !!id,
        refetchOnWindowFocus: false,
        // Карточка вызова должна всегда показывать свежие данные с сервера при
        // открытии. Глобально refetchOnMount:false (см. App.jsx), из-за чего после
        // смены статуса/привязки техники из других страниц открытая карточка
        // показывала устаревший кеш до перезагрузки страницы.
        refetchOnMount: 'always',
    });

// ============================================================
// МУТАЦИИ
// ============================================================
export const useCreateCall = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: api.createCall,
        onSuccess: () => invalidateCalls(qc),
    });
};

export const useUpdateCall = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, data }) => api.updateCall(id, data),
        onSuccess: () => invalidateCalls(qc),
    });
};

export const useDeleteCall = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id) => api.deleteCall(id),
        onSuccess: () => invalidateCalls(qc),
    });
};

// Восстановление удалённого вызова (право calls.restore)
export const useRestoreCall = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id) => api.restoreCall(id),
        onSuccess: () => invalidateCalls(qc),
    });
};

// Безвозвратное удаление вызова из раздела «Удалённые» (право calls.hard_delete)
export const useHardDeleteCall = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id) => api.hardDeleteCall(id),
        onSuccess: () => invalidateCalls(qc),
    });
};

// Изменение идентификатора (названия) и цвета вызова
export const useUpdateCallIdentity = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, data }) => api.updateCallIdentity(id, data),
        onSuccess: () => invalidateCalls(qc),
    });
};

// Изменение даты закрытия вызова (право calls.edit_close_date)
export const useUpdateCallCloseDate = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, data }) => api.updateCallCloseDate(id, data),
        onSuccess: () => invalidateCalls(qc),
    });
};

export const useSetCallStatus = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, status }) => api.setCallStatus(id, status),
        onSuccess: () => invalidateCalls(qc),
    });
};

export const useSetCallUnits = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, unitIds }) => api.setCallUnits(id, unitIds),
        onSuccess: () => invalidateCalls(qc),
    });
};

export const useAddCallEvent = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, data }) => api.addCallEvent(id, data),
        onSuccess: () => invalidateCalls(qc),
    });
};

export const useUpdateCallEvent = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, eventId, data }) => api.updateCallEvent(id, eventId, data),
        onSuccess: () => invalidateCalls(qc),
    });
};

export const useDeleteCallEvent = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, eventId }) => api.deleteCallEvent(id, eventId),
        onSuccess: () => invalidateCalls(qc),
    });
};

// ============================================================
// ПРИВЯЗКА ПОДРАЗДЕЛЕНИЙ К ВЫЗОВУ (доступ/видимость)
// ============================================================
export const useCallDepartments = (id) =>
    useQuery({
        queryKey: ['call-departments', id],
        queryFn: () => api.getCallDepartments(id).then((r) => r.data),
        enabled: !!id,
        staleTime: 30 * 1000,
    });

export const useSetCallDepartments = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, departmentIds }) => api.setCallDepartments(id, departmentIds),
        onSuccess: (res, vars) => {
            qc.invalidateQueries(['call-departments', vars.id]);
            invalidateCalls(qc);
        },
    });
};

// ============================================================
// ЦВЕТА ВЫЗОВОВ (системные 7 цветов + дополнительные)
// ============================================================
export const useCallColors = () =>
    useQuery({
        queryKey: ['call-colors'],
        queryFn: () => api.getCallColors().then((r) => r.data),
        staleTime: 60 * 1000,
    });

export const useCreateCallColor = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (data) => api.createCallColor(data),
        onSuccess: () => qc.invalidateQueries(['call-colors']),
    });
};

export const useDeleteCallColor = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id) => api.deleteCallColor(id),
        onSuccess: () => qc.invalidateQueries(['call-colors']),
    });
};

// ============================================================
// ТИПОВЫЕ ФРАЗЫ ХОДА СОБЫТИЙ
// ============================================================
export const useEventTemplates = () =>
    useQuery({
        queryKey: ['calls', 'event-templates'],
        queryFn: () => api.getEventTemplates().then((r) => r.data),
        refetchOnWindowFocus: false,
    });

export const useCreateEventTemplate = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (data) => api.createEventTemplate(data),
        onSuccess: () => qc.invalidateQueries(['calls', 'event-templates']),
    });
};

export const useDeleteEventTemplate = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (templateId) => api.deleteEventTemplate(templateId),
        // 404 «фраза не найдена» — уже удалена (кто-то другой / стale список).
        // Считаем успехом и всё равно обновляем список.
        onSuccess: () => qc.invalidateQueries(['calls', 'event-templates']),
        onError: (e) => {
            if (e?.response?.status === 404) {
                qc.invalidateQueries(['calls', 'event-templates']);
                return;
            }
            throw e;
        },
    });
};

// ============================================================
// ИСТОРИЯ РЕДАКТИРОВАНИЯ ВЫЗОВА
// ============================================================
// Загружается по требованию (когда открыт диалог истории) и всегда
// берёт свежие данные с сервера.
export const useCallHistory = (id, enabled = true) =>
    useQuery({
        queryKey: ['call-history', id],
        queryFn: () => api.getCallHistory(id).then((r) => r.data),
        enabled: !!id && enabled,
        staleTime: 0,
        refetchOnMount: 'always',
    });

// ============================================================
// СПРАВОЧНИК ЗНАЧЕНИЙ ПОЛЯ «ОБЪЕКТ»
// ============================================================
export const useObjectTemplates = () =>
    useQuery({
        queryKey: ['calls', 'object-templates'],
        queryFn: () => api.getObjectTemplates().then((r) => r.data),
        refetchOnWindowFocus: false,
    });

export const useCreateObjectTemplate = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (data) => api.createObjectTemplate(data),
        onSuccess: () => qc.invalidateQueries(['calls', 'object-templates']),
    });
};

export const useDeleteObjectTemplate = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (templateId) => api.deleteObjectTemplate(templateId),
        // Значение уже удалено (кто-то другой / устаревший список) — не ошибка.
        onSuccess: () => qc.invalidateQueries(['calls', 'object-templates']),
        onError: (e) => {
            if (e?.response?.status === 404) {
                qc.invalidateQueries(['calls', 'object-templates']);
                return;
            }
            throw e;
        },
    });
};

// ============================================================
// СПРАВОЧНИК ДОЛЖНОСТЕЙ РТП (аналог справочника «Объект»)
// ============================================================
export const useRtpPositionTemplates = () =>
    useQuery({
        queryKey: ['calls', 'rtp-position-templates'],
        queryFn: () => api.getRtpPositionTemplates().then((r) => r.data),
        refetchOnWindowFocus: false,
    });

export const useCreateRtpPositionTemplate = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (data) => api.createRtpPositionTemplate(data),
        onSuccess: () => qc.invalidateQueries(['calls', 'rtp-position-templates']),
    });
};

export const useDeleteRtpPositionTemplate = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (templateId) => api.deleteRtpPositionTemplate(templateId),
        onSuccess: () => qc.invalidateQueries(['calls', 'rtp-position-templates']),
        onError: (e) => {
            if (e?.response?.status === 404) {
                qc.invalidateQueries(['calls', 'rtp-position-templates']);
                return;
            }
            throw e;
        },
    });
};

// ============================================================
// СПРАВОЧНИКИ ПАРАМЕТРОВ И ЗНАЧЕНИЙ БЛОКА «ОБЪЕКТЫ»
// ============================================================
export const useObjectParams = () =>
    useQuery({
        queryKey: ['calls', 'object-params'],
        queryFn: () => api.getObjectParams().then((r) => r.data),
        refetchOnWindowFocus: false,
    });

export const useCreateObjectParam = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (data) => api.createObjectParam(data),
        onSuccess: () => qc.invalidateQueries(['calls', 'object-params']),
    });
};

export const useDeleteObjectParam = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (paramId) => api.deleteObjectParam(paramId),
        onSuccess: () => qc.invalidateQueries(['calls', 'object-params']),
        onError: (e) => {
            if (e?.response?.status === 404) {
                qc.invalidateQueries(['calls', 'object-params']);
                return;
            }
            throw e;
        },
    });
};

export const useCreateObjectParamValue = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (data) => api.createObjectParamValue(data),
        onSuccess: () => qc.invalidateQueries(['calls', 'object-params']),
    });
};

export const useDeleteObjectParamValue = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (valueId) => api.deleteObjectParamValue(valueId),
        onSuccess: () => qc.invalidateQueries(['calls', 'object-params']),
        onError: (e) => {
            if (e?.response?.status === 404) {
                qc.invalidateQueries(['calls', 'object-params']);
                return;
            }
            throw e;
        },
    });
};