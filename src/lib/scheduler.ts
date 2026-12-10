type CronField = { values: Set<number>; wildcard: boolean };
function parseField(raw: string, min: number, max: number, dow = false): CronField | null {
  const wildcard = raw === "*";
  const values = new Set<number>();
  for (const part of raw.split(",")) {
    const [rangePart, stepPart] = part.split("/");
    const step = stepPart === undefined ? 1 : Number(stepPart);
    if (!Number.isInteger(step) || step < 1) return null;
    let start = min, end = max;
    if (rangePart !== "*") {
      const bits = rangePart.split("-");
      if (bits.length === 1) {
        start = Number(bits[0]); end = start;
      } else if (bits.length === 2) {
        start = Number(bits[0]); end = Number(bits[1]);
      } else return null;
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) return null;
    for (let value = start; value <= end; value += step) values.add(dow && value === 7 ? 0 : value);
  }
  return values.size ? { values, wildcard } : null;
}
function parseCron(expression: string) {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const fields = [
    parseField(parts[0], 0, 59),
    parseField(parts[1], 0, 23),
    parseField(parts[2], 1, 31),
    parseField(parts[3], 1, 12),
    parseField(parts[4], 0, 7, true),
  ];
  return fields.every(Boolean) ? fields as CronField[] : null;
}
export function isValidCron(expression: string) { return Boolean(parseCron(expression)); }
export function getNextCronRun(expression: string, timezone = "Asia/Ho_Chi_Minh", from = new Date()): string | null {
  const fields = parseCron(expression);
  if (!fields) return null;
  let formatter: Intl.DateTimeFormat;
  try { formatter = new Intl.DateTimeFormat("en-US", { timeZone: timezone, minute: "numeric", hour: "numeric", day: "numeric", month: "numeric", weekday: "short", hourCycle: "h23" }); }
  catch { return null; }
  const [minute, hour, dom, month, dow] = fields;
  const start = Math.floor(from.getTime() / 60000) * 60000 + 60000;
  for (let ts = start; ts <= start + 366 * 24 * 60 * 60000; ts += 60000) {
    const parts = formatter.formatToParts(new Date(ts));
    const get = (type: string) => parts.find(p => p.type === type)?.value || "";
    const m = Number(get("minute")), h = Number(get("hour")), d = Number(get("day")), mo = Number(get("month"));
    const wd = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>)[get("weekday")] ?? -1;
    const dayMatches = dom.values.has(d), weekMatches = dow.values.has(wd);
    const calendarMatches = dom.wildcard ? weekMatches : dow.wildcard ? dayMatches : dayMatches || weekMatches;
    if (minute.values.has(m) && hour.values.has(h) && month.values.has(mo) && calendarMatches) return new Date(ts).toISOString();
  }
  return null;
}
