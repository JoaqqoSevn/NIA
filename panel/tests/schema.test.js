/* Pruebas del esquema de Supabase contra un Postgres real en memoria (PGlite).
   Simula lo mínimo de Supabase: los roles anon/authenticated, auth.users y auth.uid(). */
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const SCHEMA = await readFile(new URL("../supabase/schema.sql", import.meta.url), "utf8");
const OWNER = "11111111-1111-1111-1111-111111111111";
const SLUG = "optica-vision-clara";

const SUPABASE_STUB = `
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`;
// Supabase da estos permisos por defecto; lo que protege los datos es RLS.
const SUPABASE_GRANTS = `
  grant usage on schema public to anon, authenticated;
  grant all on all tables in schema public to anon, authenticated;
`;

/** Próximo día hábil (lunes a viernes), al menos mañana, en formato "2026-12-10" (hora de Chile). */
function nextWeekday() {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });
  const d = new Date(Date.now() + 86_400_000);
  while ([0, 6].includes(new Date(`${fmt.format(d)}T12:00:00Z`).getUTCDay())) d.setTime(d.getTime() + 86_400_000);
  return fmt.format(d);
}

const DAY = nextWeekday();
let db;
let serviceId;
let lentesId;

async function asRole(role, sql, params = [], sub = "", ip = "") {
  const headers = ip ? JSON.stringify({ "x-forwarded-for": `${ip}, 10.0.0.1` }) : "";
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)", [sub, headers]);
  await db.exec(`set role ${role};`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role;");
  }
}

const reservar = (over = {}) => {
  const p = { slug: SLUG, servicio: serviceId, dia: DAY, hora: "10:00", nombre: "Rosa Muñoz", celular: "9 7654 3210", comentario: null, ip: "", ...over };
  return asRole("anon", "select public.nia_reservar($1, $2, $3, $4, $5, $6, $7) as r",
    [p.slug, p.servicio, p.dia, p.hora, p.nombre, p.celular, p.comentario], "", p.ip);
};

before(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STUB);
  await db.exec(SCHEMA);
  await db.exec(SCHEMA); // se puede volver a ejecutar sin romper nada
  await db.exec(SUPABASE_GRANTS);
  await db.query("insert into auth.users (id, email) values ($1, 'duena@optica.cl')", [OWNER]);
  const { rows: [{ id }] } = await db.query("select public.nia_crear_negocio('duena@optica.cl', 'Óptica Visión Clara', 'optica') as id");
  await db.query("update public.businesses set phone = '9 5432 1098' where id = $1", [id]);
  const insert = (name, category, price) => db.query(
    "insert into public.products (business_id, name, category, price) values ($1, $2, $3, $4) returning id", [id, name, category, price]);
  serviceId = (await insert("Examen visual", "Exámenes", 0)).rows[0].id;
  lentesId = (await insert("Marco + cristales", "Lentes", 39990)).rows[0].id;
  await db.query("insert into public.customers (business_id, name, phone) values ($1, 'Rosa M.', '+56 9 7654 3210')", [id]);
  const { rows: [{ link }] } = await db.query("select public.nia_activar_reservas($1, $2) as link", [id, SLUG]);
  assert.match(link, /reservar\/\?n=optica-vision-clara$/);
});

describe("página pública de reservas en la base de datos", () => {
  test("muestra el negocio, el horario y solo los servicios reservables", async () => {
    const { rows: [{ r }] } = await asRole("anon", "select public.nia_reservas_info($1) as r", [SLUG]);
    assert.equal(r.business.name, "Óptica Visión Clara");
    assert.equal(r.schedule.slotMinutes, 30);
    assert.deepEqual(r.services.map(s => s.name), ["Examen visual"]);
    assert.ok(!r.services.some(s => s.id === lentesId));
  });

  test("crea la reserva, la asocia al cliente que ya existía y queda en línea", async () => {
    const { rows: [{ r }] } = await reservar();
    assert.equal(r.service, "Examen visual");
    const { rows: [order] } = await db.query("select * from public.orders where id = $1", [r.id]);
    assert.equal(order.source, "online");
    assert.equal(order.status, "nuevo");
    assert.equal(order.number, 1);
    assert.equal(order.total, 0);
    const { rows: customers } = await db.query("select * from public.customers");
    assert.equal(customers.length, 1);
    assert.equal(order.customer_id, customers[0].id);
    // 10:00 hora de Chile, sin importar la zona horaria del servidor
    const { rows: [{ local }] } = await db.query("select to_char(due_at at time zone 'America/Santiago', 'YYYY-MM-DD HH24:MI') as local from public.orders where id = $1", [r.id]);
    assert.equal(local, `${DAY} 10:00`);
  });

  test("las horas ocupadas se ven sin nombres ni teléfonos", async () => {
    const { rows: [{ r }] } = await asRole("anon", "select public.nia_reservas_info($1) as r", [SLUG]);
    assert.equal(r.busy.length, 1);
    assert.deepEqual(Object.keys(r.busy[0]).sort(), ["due_at", "status"]);
  });

  test("no deja tomar una hora ocupada", async () => {
    await assert.rejects(reservar({ celular: "9 1111 2222", nombre: "Otra persona" }), /tomó esa hora/);
  });

  test("rechaza horas fuera del horario, del bloque o días fuera de rango", async () => {
    await assert.rejects(reservar({ hora: "10:15", celular: "9 1111 2222" }), /fuera del horario/);
    await assert.rejects(reservar({ hora: "21:00", celular: "9 1111 2222" }), /fuera del horario/);
    await assert.rejects(reservar({ dia: "2020-01-06", celular: "9 1111 2222" }), /Elige el día/);
    await assert.rejects(reservar({ hora: "25:00", celular: "9 1111 2222" }), /Elige el día/);
  });

  test("valida nombre, celular y servicio", async () => {
    await assert.rejects(reservar({ hora: "11:00", nombre: " " }), /nombre/);
    await assert.rejects(reservar({ hora: "11:00", celular: "123" }), /celular/);
    await assert.rejects(reservar({ hora: "11:00", servicio: lentesId }), /Elige qué necesitas/);
  });

  test("un mismo celular puede tener como máximo 2 horas futuras", async () => {
    await reservar({ hora: "11:00", celular: "+56976543210" });
    await assert.rejects(reservar({ hora: "11:30" }), /más horas con este celular/);
  });

  test("una misma conexión no puede llenar la agenda cambiando de celular", async () => {
    const ip = "200.1.2.3";
    for (const [hora, celular] of [["15:00", "9 2000 0001"], ["15:30", "9 2000 0002"], ["16:00", "9 2000 0003"]]) {
      await reservar({ hora, celular, ip });
    }
    await assert.rejects(reservar({ hora: "16:30", celular: "9 2000 0004", ip }), /varias reservas seguidas/);
    await reservar({ hora: "16:30", celular: "9 2000 0004", ip: "200.9.9.9" }); // otra conexión sí puede
    const { rows } = await db.query("select distinct client_hash from public.orders where client_hash is not null");
    assert.equal(rows.length, 2);
    assert.ok(rows.every(r => /^[0-9a-f]{32}$/.test(r.client_hash))); // se guarda un hash, nunca la IP
  });

  test("el público no puede leer las tablas ni activar páginas", async () => {
    const { rows } = await asRole("anon", "select * from public.orders");
    assert.equal(rows.length, 0);
    await assert.rejects(asRole("anon", "select public.nia_activar_reservas(gen_random_uuid(), 'hackeo')"), /permission denied/);
    await assert.rejects(asRole("anon", "select public.nia_ip_visitante()"), /permission denied/);
  });

  test("la dueña no puede activarse la página ni cambiar el horario desde el panel", async () => {
    const { rows: [b] } = await db.query("select id from public.businesses");
    await asRole("authenticated", "update public.businesses set booking_enabled = false, slug = 'otro', name = 'Nuevo nombre' where id = $1", [b.id], OWNER);
    const { rows: [after] } = await db.query("select * from public.businesses");
    assert.equal(after.name, "Nuevo nombre");
    assert.equal(after.booking_enabled, true);
    assert.equal(after.slug, SLUG);
  });

  test("una página apagada no se encuentra", async () => {
    const { rows: [b] } = await db.query("select id from public.businesses");
    await db.query("select public.nia_desactivar_reservas($1)", [b.id]);
    await assert.rejects(asRole("anon", "select public.nia_reservas_info($1)", [SLUG]), /No encontramos esta agenda/);
    await db.query("select public.nia_activar_reservas($1, $2)", [b.id, SLUG]);
  });

  test("los días cerrados (feriados) no se pueden reservar", async () => {
    const { rows: [b] } = await db.query("select id from public.businesses");
    const { rows: [{ h }] } = await db.query("select public.nia_horario_defecto() as h");
    await db.query("select public.nia_activar_reservas($1, $2, $3)", [b.id, SLUG, JSON.stringify({ ...h, closedDays: [DAY] })]);
    await assert.rejects(reservar({ hora: "18:00", celular: "9 3000 0001" }), /fuera del horario/);
    await db.query("select public.nia_activar_reservas($1, $2, $3)", [b.id, SLUG, JSON.stringify(h)]);
    await assert.rejects(db.query("select public.nia_activar_reservas($1, $2, $3)", [b.id, SLUG, JSON.stringify({ ...h, closedDays: ["2026-02-31"] })]), /formato correcto/);
  });

  test("no acepta horarios mal escritos", async () => {
    const { rows: [b] } = await db.query("select id from public.businesses");
    const bad = { slotMinutes: 30, minNoticeMinutes: 60, daysAhead: 14, hours: { 1: [["19:00", "10:00"]] } };
    await assert.rejects(db.query("select public.nia_activar_reservas($1, $2, $3)", [b.id, SLUG, JSON.stringify(bad)]), /formato correcto/);
    await assert.rejects(db.query("select public.nia_activar_reservas($1, 'Con Tilde')", [b.id]), /letras sin tilde/);
  });
});
