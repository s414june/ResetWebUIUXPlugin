// Calendar display never changes the original API value until a date is edited.
function validDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)
      || year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
const pad = (number, width = 2) => String(number).padStart(width, '0');

function calendarParts(yearText, monthText, dayText, options = {}) {
  const { prefix = '', separator = '-', suffix = '', rawType = 'string', compact = false, chinese = false } = options;
  const roc = Boolean(prefix) || yearText.length < 4;
  const yearNumber = Number(yearText);
  const year = prefix === '民前' ? 1912 - yearNumber : roc ? 1911 + yearNumber : yearNumber;
  const month = Number(monthText), day = Number(dayText);
  if ((roc && !yearNumber) || !validDate(year, month, day)) return null;
  const representation = compact ? 'compact' : chinese ? 'chinese' : separator === '/' ? 'slash' : separator === '.' ? 'dot' : 'date';
  let style = (roc ? 'roc-' : '') + representation;
  if (compact && rawType === 'number') style += '-number';
  if (suffix && !roc && !compact && !chinese && separator === '-') {
    style = suffix.endsWith('Z') ? 'datetime-utc' : suffix.startsWith(' ') ? 'datetime-space' : 'datetime';
  }
  return {
    year, month, day, style, separator, suffix, roc, prefix, rawType, compact, chinese,
    yearWidth: yearText.length, monthWidth: monthText.length, dayWidth: dayText.length,
    ambiguous: compact || (!prefix && roc && yearText.length < 3),
  };
}

function timestampParts(timestamp, style, rawType, offset = '') {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime()) || date.getFullYear() < 1900 || date.getFullYear() > 2200) return null;
  return {
    year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(),
    suffix: ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds()),
    timestamp: date.getTime(), style, rawType, offset, ambiguous: style !== 'dotnet',
  };
}

export function dateParts(value) {
  if (!['string', 'number'].includes(typeof value) || value === '') return null;
  const text = String(value).trim();
  const rawType = typeof value;
  const separated = text.match(/^(?:(民國|民前)\s*)?(\d{1,4})([-/.])(\d{1,2})\3(\d{1,2})([Tt ].+|Z)?$/);
  if (separated) {
    const [, prefix, year, separator, month, day, suffix] = separated;
    return calendarParts(year, month, day, { prefix, separator, suffix });
  }
  const chinese = text.match(/^(?:(民國|民前)\s*)?(\d{1,4})年(\d{1,2})月(\d{1,2})日$/);
  if (chinese) return calendarParts(chinese[2], chinese[3], chinese[4], { prefix: chinese[1], chinese: true });

  if (/^\d{6,8}$/.test(text)) {
    const year = text.slice(0, -4);
    return calendarParts(year, text.slice(-4, -2), text.slice(-2), { compact: true, rawType });
  }
  const dotnet = text.match(/^\/Date\((-?\d+)([+-]\d{4})?\)\/$/);
  if (dotnet) return timestampParts(Number(dotnet[1]), 'dotnet', rawType, dotnet[2]);
  if (/^-?\d{10}$/.test(text)) return timestampParts(Number(text) * 1000, 'epoch-sec-' + rawType, rawType);
  if (/^-?\d{13}$/.test(text)) return timestampParts(Number(text), 'epoch-ms-' + rawType, rawType);
  return null;
}

// Compact numbers and timestamps may also be IDs. Only convert them when
// the user explicitly enables calendar display or the API type is known.
export function detectDateStyle(value, includeAmbiguous = false) {
  const date = dateParts(value);
  return date && (includeAmbiguous || !date.ambiguous) ? date.style : '';
}

export function gregorianInput(value) {
  const date = dateParts(value);
  return date ? pad(date.year, 4) + '-' + pad(date.month) + '-' + pad(date.day) : '';
}

export function rocInput(value) {
  const date = dateParts(value);
  if (!date) return '';
  const year = date.year - 1911;
  return (year > 0 ? year : '民前' + (1 - year)) + '/' + pad(date.month) + '/' + pad(date.day);
}

export function rocDisplay(value) {
  const date = dateParts(value);
  if (!date) return value;
  return rocInput(value) + (date.suffix ? date.suffix.replace(/^[Tt]/, ' ') : '');
}

export function parseRocInput(value) {
  const match = String(value).trim().match(/^(民前|民國)?\s*(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!match) return '';
  const roc = Number(match[2]);
  if (!roc) return '';
  const year = match[1] === '民前' ? 1912 - roc : 1911 + roc;
  const month = Number(match[3]), day = Number(match[4]);
  return validDate(year, month, day) ? pad(year, 4) + '-' + pad(month) + '-' + pad(day) : '';
}

export function dateForApi(gregorian, previousValue, style = 'date') {
  if (!gregorian) return '';
  const prior = dateParts(previousValue);
  const current = dateParts(gregorian);
  if (!current) return gregorian;
  const format = prior?.style || style;
  if (format.startsWith('epoch-') || format === 'dotnet') {
    const timestamp = new Date(prior?.timestamp ?? 0);
    if (prior?.timestamp === undefined) timestamp.setHours(0, 0, 0, 0);
    timestamp.setFullYear(current.year, current.month - 1, current.day);
    const millis = timestamp.getTime();
    if (format === 'dotnet') return '/Date(' + millis + (prior?.offset || '') + ')/';
    const amount = format.startsWith('epoch-sec') ? Math.floor(millis / 1000) : millis;
    return format.endsWith('-number') ? amount : String(amount);
  }
  const roc = prior?.roc ?? format.startsWith('roc-');
  const year = roc ? current.year - 1911 : current.year;
  const prefix = roc && year <= 0 ? '民前' : roc && prior?.prefix ? '民國' : '';
  const yearText = pad(roc && year <= 0 ? 1 - year : year, prior?.yearWidth || (roc ? 3 : 4));
  const parts = [yearText, pad(current.month, prior?.monthWidth || 2), pad(current.day, prior?.dayWidth || 2)];
  if (format.includes('compact')) {
    const text = parts.join('');
    return format.endsWith('-number') ? Number(text) : text;
  }
  if (format.includes('chinese')) return prefix + parts[0] + '年' + parts[1] + '月' + parts[2] + '日';
  const separator = prior?.separator || (format.includes('slash') ? '/' : format.includes('dot') ? '.' : '-');
  const suffix = prior ? prior.suffix : ({
    'datetime': 'T00:00:00', 'datetime-utc': 'T00:00:00Z', 'datetime-space': ' 00:00:00',
  }[format] || '');
  return prefix + parts.join(separator) + suffix;
}

export function usesDateControl(field, value) {
  if (field.type === 'date') return true;
  return Boolean(field.rocYear && ['text', 'number', 'email'].includes(field.type)
    && (value == null || value === '' || dateParts(value)));
}
