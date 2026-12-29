import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as api from '../api/callTypes';

const invalidateTypes = (qc) => {
    qc.invalidateQueries(['call-types']);
    qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] === 'calls' || q.queryKey[0] === 'call',
    });
    qc.invalidateQueries(['call-sample-fields']);
};

export const useCallTypes = () =>
    useQuery({
        queryKey: ['call-types'],
        queryFn: () => api.getCallTypes().then((r) => r.data),
        staleTime: 60 * 1000,
    });

export const useCreateCallType = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: api.createCallType,
        onSuccess: () => invalidateTypes(qc),
    });
};

export const useUpdateCallType = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ name, data }) => api.updateCallType(name, data),
        onSuccess: () => invalidateTypes(qc),
    });
};

export const useDeleteCallType = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: api.deleteCallType,
        onSuccess: () => invalidateTypes(qc),
    });
};

export const useReorderCallTypes = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: api.reorderCallTypes,
        onMutate: async (names) => {
            await qc.cancelQueries(['call-types']);
            const previous = qc.getQueryData(['call-types']);
            if (previous?.types) {
                const byName = new Map(previous.types.map((t) => [t.name, t]));
                qc.setQueryData(['call-types'], {
                    ...previous,
                    types: names.map((name) => byName.get(name)).filter(Boolean),
                });
            }
            return { previous };
        },
        onError: (_err, _names, context) => {
            if (context?.previous) {
                qc.setQueryData(['call-types'], context.previous);
            }
        },
        onSettled: () => qc.invalidateQueries(['call-types']),
    });
};
