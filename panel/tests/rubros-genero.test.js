import { test } from "node:test";
import assert from "node:assert/strict";
import { RUBROS, getRubro, byGender } from "../js/rubros.js";

test("cada rubro declara el género de su palabra para pedido", () => {
  for (const rubro of Object.values(RUBROS)) {
    assert.ok(["m", "f"].includes(rubro.orderGender), `${rubro.id} sin orderGender`);
  }
});

test("pedido es masculino y reserva es femenino", () => {
  assert.equal(getRubro("cafeteria").orderGender, "m");
  assert.equal(getRubro("tienda").orderGender, "m");
  assert.equal(getRubro("barberia").orderGender, "f");
  assert.equal(getRubro("optica").orderGender, "f");
});

test("byGender elige la forma que concuerda con la palabra del rubro", () => {
  const barberia = getRubro("barberia");
  const cafeteria = getRubro("cafeteria");
  assert.equal(`${byGender(barberia, "Todos los", "Todas las")} ${barberia.orders}`, "Todas las reservas");
  assert.equal(`${byGender(cafeteria, "Todos los", "Todas las")} ${cafeteria.orders}`, "Todos los pedidos");
  assert.equal(`Toca ${byGender(barberia, "un", "una")} ${barberia.order}`, "Toca una reserva");
  assert.equal(`Toca ${byGender(cafeteria, "un", "una")} ${cafeteria.order}`, "Toca un pedido");
});
