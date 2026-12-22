// Нормализация адресных строк для поиска по справочнику ФИАС.
// Используется и сервисом автодополнения (backend/src/services/addressAutocompleteService.js),
// и скриптом пересчёта нормализованных колонок (backend/scripts/fiasBackfillLower.js),
// поэтому вынесена в отдельный модуль — правила должны совпадать.
function normalize(s) {
    return String(s || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[.,;:!?()"'`«»]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

module.exports = { normalize };
