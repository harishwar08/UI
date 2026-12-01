/**
 * PREVIEW ONLY. An in-memory stand-in for Supabase's query builder, so ui-v2's pages render with
 * demo data and no database. Adapted from scripts/fake-supabase.ts (the Studio tests' fake), plus:
 * joined selects ("*, leads(name, call_attempts(*))") resolved through *_id columns, a count on
 * every read, and any query method it doesn't know (ilike, match, contains, ...) taken as a no-op
 * so a page never crashes on one. It is not a database: filters it can't read are ignored.
 */

export type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
type Result = { data: unknown; error: unknown; count?: number | null };

// One field of a select: a column, a JSON path, every column, or a joined table with its own fields.
type Field =
  | { kind: "all" }
  | { kind: "column"; name: string; column: string; key: string | null }
  | { kind: "join"; name: string; table: string; fields: Field[] };

/** Splits on commas that aren't inside parentheses. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

function parseFields(columns: string | undefined): Field[] {
  if (!columns || columns.trim() === "*") return [{ kind: "all" }];
  return splitTopLevel(columns.replace(/\s+/g, " ")).map((part): Field => {
    if (part === "*") return { kind: "all" };
    const join = /^(?:(\w+):)?(\w+)(?:![\w]+)?\s*\(([\s\S]*)\)$/.exec(part);
    if (join) return { kind: "join", name: join[1] ?? join[2]!, table: join[2]!, fields: parseFields(join[3]) };
    const [alias, path] = part.includes(":") ? [part.split(":")[0]!, part.split(":").slice(1).join(":")] : [null, part];
    const [column, key] = path.split(/->>?/);
    return { kind: "column", name: alias ?? key ?? column!, column: column!, key: key ?? null };
  });
}

/** The *_id column a row would carry for a table: businesses -> business_id, ai_employees -> ai_employee_id. */
function foreignKeys(table: string): string[] {
  return [`${table.replace(/s$/, "")}_id`, `${table.replace(/es$/, "")}_id`];
}

function relate(tables: Tables, fromTable: string, row: Row, joinTable: string): Row | Row[] | null {
  // Many-to-one: this row points at the joined table (call_attempts.lead_id -> leads).
  const outKey = foreignKeys(joinTable).find((key) => key in row);
  if (outKey) return (tables[joinTable] ?? []).find((other) => other.id === row[outKey]) ?? null;
  // One-to-many: the joined table points back at this row (leads <- call_attempts.lead_id).
  const inKeys = foreignKeys(fromTable);
  return (tables[joinTable] ?? []).filter((other) => inKeys.some((key) => other[key] === row.id));
}

function shapeRow(tables: Tables, table: string, row: Row, fields: Field[]): Row {
  const out: Row = {};
  for (const field of fields) {
    if (field.kind === "all") Object.assign(out, row);
    if (field.kind === "column") {
      const value = row[field.column];
      out[field.name] = field.key ? ((value as Row | null)?.[field.key] ?? null) : (value ?? null);
    }
    if (field.kind === "join") {
      const related = row[field.table] !== undefined ? (row[field.table] as Row | Row[] | null) : relate(tables, table, row, field.table);
      const shape = (r: Row) => shapeRow(tables, field.table, r, field.fields);
      out[field.name] = Array.isArray(related) ? related.map(shape) : related ? shape(related) : null;
    }
  }
  return out;
}

// PostgREST's "a.is.null,a.eq.x": true when any condition holds. Conditions it can't read pass.
function anyOf(conditions: string): (row: Row) => boolean {
  const tests = splitTopLevel(conditions).map((condition) => {
    const [column, op, ...rest] = condition.split(".");
    const value = rest.join(".");
    if (op === "is" && value === "null") return (row: Row) => (row[column!] ?? null) === null;
    if (op === "eq") return (row: Row) => String(row[column!]) === value;
    if (op === "ilike") {
      const needle = value.replace(/%/g, "").toLowerCase();
      return (row: Row) => String(row[column!] ?? "").toLowerCase().includes(needle);
    }
    return () => true;
  });
  return (row) => tests.some((test) => test(row));
}

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return (a as number) > (b as number) ? 1 : -1;
}

let ids = 0;
const newId = (table: string) => `${table}-preview-${++ids}`;

export function fakeDb(tables: Tables) {
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let write: { kind: "update" | "insert" | "upsert" | "delete"; values: Row | Row[] } | null = null;
    let head = false;
    let columns: string | undefined;
    let returning = false;
    const orders: { column: string; ascending: boolean }[] = [];
    let limit = Infinity;
    let offset = 0;
    const matching = () => rows.filter((r) => filters.every((f) => f(r)));
    const shape = (list: Row[]) => list.map((r) => shapeRow(tables, table, r, parseFields(columns)));

    const run = (): Result => {
      if (write) {
        const now = new Date().toISOString();
        let changed: Row[] = [];
        if (write.kind === "insert" || write.kind === "upsert") {
          const added = ([] as Row[]).concat(write.values).map((v) => ({ id: newId(table), created_at: now, updated_at: now, ...v }));
          for (const values of added) {
            const at = write.kind === "upsert" ? rows.findIndex((r) => r.id === values.id) : -1;
            if (at >= 0) rows[at] = { ...rows[at], ...values };
            else rows.push(values);
          }
          changed = added;
        }
        if (write.kind === "update") {
          changed = matching();
          for (const r of changed) rows[rows.indexOf(r)] = { ...r, ...(write.values as Row), updated_at: now };
          changed = matching();
        }
        if (write.kind === "delete") {
          changed = matching();
          for (const r of changed) rows.splice(rows.indexOf(r), 1);
        }
        return { data: returning ? shape(changed) : null, error: null, count: changed.length };
      }
      let found = matching();
      const total = found.length;
      if (orders.length) {
        found = [...found].sort((a, b) => {
          for (const { column, ascending } of orders) {
            const c = compare(a[column], b[column]) * (ascending ? 1 : -1);
            if (c) return c;
          }
          return 0;
        });
      }
      found = found.slice(offset, offset + limit);
      return head ? { data: null, count: total, error: null } : { data: shape(found), count: total, error: null };
    };

    const one = (required: boolean) => {
      const result = run();
      const first = (result.data as Row[] | null)?.[0] ?? null;
      return Promise.resolve({ data: first, error: required && !first ? { code: "PGRST116", message: "no rows" } : null });
    };

    const known: Record<string, (...args: never[]) => unknown> = {
      select: (cols?: string, opts?: { head?: boolean }) => {
        if (write) returning = true;
        columns = cols;
        head = !!opts?.head;
        return query;
      },
      eq: (column: string, value: unknown) => (filters.push((r) => r[column] === value), query),
      neq: (column: string, value: unknown) => (filters.push((r) => r[column] !== value), query),
      gt: (column: string, value: string | number) => (filters.push((r) => compare(r[column], value) > 0 && r[column] != null), query),
      gte: (column: string, value: string | number) => (filters.push((r) => r[column] != null && compare(r[column], value) >= 0), query),
      lt: (column: string, value: string | number) => (filters.push((r) => r[column] != null && compare(r[column], value) < 0), query),
      lte: (column: string, value: string | number) => (filters.push((r) => r[column] != null && compare(r[column], value) <= 0), query),
      in: (column: string, values: unknown[]) => (filters.push((r) => values.includes(r[column])), query),
      is: (column: string, value: null | boolean) => (filters.push((r) => (r[column] ?? null) === value), query),
      or: (conditions: string) => (filters.push(anyOf(conditions)), query),
      not: (column: string, op: string, value: unknown) =>
        (filters.push((r) => (op === "is" ? (r[column] ?? null) !== value : r[column] !== value)), query),
      ilike: (column: string, pattern: string) => {
        const needle = pattern.replace(/%/g, "").toLowerCase();
        filters.push((r) => String(r[column] ?? "").toLowerCase().includes(needle));
        return query;
      },
      order: (column: string, opts?: { ascending?: boolean }) => (orders.push({ column, ascending: opts?.ascending !== false }), query),
      limit: (n: number) => ((limit = n), query),
      range: (start: number, end: number) => ((offset = start), (limit = end - start + 1), query),
      update: (values: Row) => ((write = { kind: "update", values }), query),
      insert: (values: Row | Row[]) => ((write = { kind: "insert", values }), query),
      upsert: (values: Row | Row[]) => ((write = { kind: "upsert", values }), query),
      delete: () => ((write = { kind: "delete", values: {} }), query),
      single: () => one(true),
      maybeSingle: () => one(false),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
    };

    // Anything else on the builder (match, contains, filter, returns, abortSignal, ...) is a no-op.
    const query: Record<string, unknown> = new Proxy(known, {
      get: (target, prop) => {
        if (typeof prop !== "string") return undefined;
        return prop in target ? target[prop] : () => query;
      },
    });
    return query;
  };

  return { from };
}
