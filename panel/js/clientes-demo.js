/* NIA Panel · demos personalizadas para mostrarle el panel a un negocio con sus propios datos.
   Se abren con ?demo=<id>, por ejemplo  panel/?demo=bluptica  y  panel/reservar/?demo=bluptica.

   Datos públicos sacados de su ficha de Google Maps (diciembre 2026). Los PRECIOS son de
   referencia: confirmarlos con el negocio antes de mostrarlos como suyos. */

export const DEMO_CLIENTS = Object.freeze({
  bluptica: {
    id: "bluptica",
    rubro: "optica",
    business: {
      name: "Blúptica",
      phone: "9 8418 7593",
      address: "Av. Los Pajaritos 3786, Maipú (a pasos del Metro Del Sol)",
    },
    schedule: {
      slotMinutes: 30,
      minNoticeMinutes: 60,
      daysAhead: 14,
      closedDays: ["2026-12-25", "2027-01-01"], // Navidad y Año Nuevo (confirmar con el local)
      hours: {
        0: [],
        1: [["10:00", "14:00"], ["16:00", "20:00"]],
        2: [["10:00", "14:00"], ["16:00", "20:00"]],
        3: [["10:00", "14:00"], ["16:00", "20:00"]],
        4: [["10:00", "14:00"], ["16:00", "20:00"]],
        5: [["10:00", "14:00"], ["16:00", "20:00"]],
        6: [["10:00", "14:00"]],
      },
    },
    products: [
      ["Examen visual completo", "Exámenes", 0],
      ["Consulta oftalmológica para receta", "Exámenes", 15000],
      ["Retiro de lentes", "Servicios", 0],
      ["Ajuste o reparación de marco", "Servicios", 0],
      ["Marco + cristales monofocales", "Lentes", 39990],
      ["Cristales multifocales", "Lentes", 89990],
      ["Cristales con filtro azul", "Lentes", 29990],
      ["Lentes de sol", "Lentes", 24990],
      ["Estuche y paño", "Accesorios", 4990],
    ],
    customers: [
      ["Marta González", "9 6123 4567", "Multifocales, control cada año"],
      ["Luis Fernández", "9 7234 5678", ""],
      ["Camila Rojas", "9 8345 6789", "Usa filtro azul por el computador"],
      ["Héctor Soto", "9 9456 7890", "Viene con su hija de 10 años"],
    ],
    expenses: [["Cristales laboratorio", 85000], ["Líquido para lentes", 12990], ["Exhibidor de marcos", 45000]],
  },
});

/** Id de la demo personalizada pedida en la URL (?demo=bluptica), o null si es la demo general. */
export function demoClientId(search = globalThis.location?.search ?? "") {
  const id = new URLSearchParams(search).get("demo");
  return id && Object.hasOwn(DEMO_CLIENTS, id) ? id : null;
}

/** Sufijo para links entre el panel y la página de reservas: "?demo" o "?demo=bluptica". */
export const demoQuery = clientId => (clientId ? `?demo=${encodeURIComponent(clientId)}` : "?demo");
