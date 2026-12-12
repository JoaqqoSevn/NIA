# NIA Panel

Panel de administración para los negocios de tus clientes: pedidos (o reservas), productos (o servicios), caja, clientes y reportes. Funciona en el celular y en el computador, sin instalar nada.

- **Demo pública:** `solucionesnia.netlify.app/panel/?demo` — para mostrar en reuniones. Los datos quedan solo en ese navegador.
- **Panel real:** `solucionesnia.netlify.app/panel/` — cada cliente entra con su correo y contraseña y ve solo su negocio.

## Página de reservas

Para negocios que agendan horas (óptica, barbería). El cliente final elige servicio, día y hora libre, deja nombre y celular, y la reserva aparece en el panel como **Agendada** con la etiqueta "Reservó en línea". Si su celular ya estaba en Clientes, se asocia a esa ficha.

- **Demo:** `solucionesnia.netlify.app/panel/reservar/?demo` (guarda en el mismo navegador que el panel demo).
- **Real:** `solucionesnia.netlify.app/panel/reservar/?n=<link-del-negocio>`.

### Activar la página de un cliente (2 minutos)

1. El negocio debe existir con rubro `optica` o `barberia` (ver "Dar de alta un cliente nuevo").
2. Carga sus servicios en el panel con las categorías que se reservan en línea:
   - Óptica: **Exámenes** y **Servicios**. Barbería: **Cortes**, **Barba**, **Color** y **Tratamientos**.
   - Lo marcado como "No disponible" no aparece en la página.
3. **SQL Editor**:
   ```sql
   select public.nia_activar_reservas('<id del negocio>', 'optica-vision-clara');
   -- devuelve el link para compartir
   ```
4. Desde ese momento el cliente ve en **Ajustes → Tu página de reservas** el link para copiar, y en Inicio las reservas que llegan.

**Cambiar el horario:** copia `select public.nia_horario_defecto();`, edítalo y pásalo como tercer parámetro:

```sql
select public.nia_activar_reservas('<id>', 'optica-vision-clara',
  '{"slotMinutes": 30, "minNoticeMinutes": 60, "daysAhead": 14,
    "hours": {"0": [], "1": [["10:00","13:30"],["15:00","19:00"]], "2": [["10:00","13:30"],["15:00","19:00"]],
              "3": [["10:00","13:30"],["15:00","19:00"]], "4": [["10:00","13:30"],["15:00","19:00"]],
              "5": [["10:00","13:30"],["15:00","19:00"]], "6": [["10:00","14:00"]]}}');
```

Días: `"0"` = domingo … `"6"` = sábado. Para cerrar feriados agrega `"closedDays": ["2026-12-25"]`. `slotMinutes` es lo que dura cada hora, `minNoticeMinutes` el aviso mínimo y `daysAhead` cuántos días hacia adelante se puede reservar.

**Apagarla** (por ejemplo si deja de pagar): `select public.nia_desactivar_reservas('<id>');`

### Cómo se protege

- El público no puede leer ni escribir las tablas. Solo llama a dos funciones (`nia_reservas_info` y `nia_reservar`) que validan todo en el servidor: servicio, horario, aviso mínimo y que la hora siga libre. Dos personas no pueden tomar la misma hora.
- La página ve qué horas están ocupadas, pero nunca nombres ni teléfonos de otros clientes.
- Freno al spam: un mismo celular puede tener como máximo 2 horas futuras; una misma conexión puede reservar 3 veces por hora y 6 por día (se guarda un hash, nunca la IP); y cada negocio recibe como máximo 20 reservas en línea por hora (las canceladas no cuentan).
- Lo que todavía no hay: verificación del celular ni captcha. Si un negocio recibe reservas falsas, el siguiente paso es Cloudflare Turnstile (gratis) con una Edge Function de Supabase.
- El dueño no puede activarse la página ni cambiar el horario desde el panel: lo hace NIA (es un servicio pagado).
- Las horas se calculan en hora de Chile (`America/Santiago`), aunque el visitante esté en otro país.

### Demos personalizadas (con los datos del negocio)

Para llegar a una reunión con el panel ya armado con el nombre, horario y servicios del cliente. Se definen en `js/clientes-demo.js` y se abren con `?demo=<id>`:

- **Blúptica** (óptica, Av. Los Pajaritos 3786, Maipú, a pasos del Metro Del Sol):
  - Página de reservas: `solucionesnia.netlify.app/panel/reservar/?demo=bluptica`
  - Panel: `solucionesnia.netlify.app/panel/?demo=bluptica`
  - Datos de su ficha de Google Maps (diciembre 2026). **Los precios son de referencia**: confírmalos con ellos.

Cuando acepten, se crea su cuenta real y se activa su página con su horario:

```sql
select public.nia_activar_reservas('<id del negocio>', 'bluptica',
  '{"slotMinutes": 30, "minNoticeMinutes": 60, "daysAhead": 14,
    "closedDays": ["2026-12-25", "2027-01-01"],
    "hours": {"0": [], "1": [["10:00","14:00"],["16:00","20:00"]], "2": [["10:00","14:00"],["16:00","20:00"]],
              "3": [["10:00","14:00"],["16:00","20:00"]], "4": [["10:00","14:00"],["16:00","20:00"]],
              "5": [["10:00","14:00"],["16:00","20:00"]], "6": [["10:00","14:00"]]}}');
```

`closedDays` son los feriados o días que el local cierra: esos días no se ofrecen horas.

### Mostrarlo en una reunión

1. Abre `/panel/reservar/?demo` en tu celular y reserva una hora como si fueras cliente.
2. Toca **"Demo: ver cómo le llega al negocio"**: en Inicio aparece la reserva en "Reservas por internet".
3. En **Ajustes → Tu página de reservas** está el link para Instagram o un QR.

## Qué incluye

| Sección | Para qué sirve |
|---|---|
| Inicio | Lo de hoy: vendido, pendientes, por cobrar, gastos y la semana en un gráfico. |
| Pedidos / Reservas | Anotar, avanzar estado con un botón, cobrar, avisar por WhatsApp. Filtros: hoy, próximos, por cobrar. |
| Productos / Servicios | Precios, categorías y un interruptor para marcar "agotado". |
| Caja | Las ventas cobradas entran solas; se anotan gastos y otros ingresos. Cuadre por medio de pago. |
| Clientes | Historial, cuánto ha pagado cada uno, WhatsApp directo. Se crean solos al anotar pedidos. |
| Reportes | 7 días, 30 días o 3 meses. Frases simples ("tu mejor día fue…") y descarga a Excel. |
| Ajustes | Datos del negocio, tipo de negocio, contraseña y botón de ayuda a tu WhatsApp. |

El **tipo de negocio** (cafetería, barbería, óptica, tienda) cambia las palabras del panel: "pedidos" o "reservas", "productos" o "servicios", "agotado" o "sin stock".

## Puesta en marcha (una sola vez)

Un solo proyecto de Supabase sirve para **todos** tus clientes. Cada uno ve solo lo suyo gracias a las reglas de seguridad de la base de datos.

1. Crea una cuenta en [supabase.com](https://supabase.com) y un proyecto nuevo (plan gratis para partir; región São Paulo es la más cercana).
2. En **SQL Editor**, pega todo `supabase/schema.sql` y presiona **Run**.
3. En **Authentication → Providers → Email**, deja activo Email y **desactiva "Allow new users to sign up"** (las cuentas las creas tú, nadie más).
4. En **Authentication → URL Configuration**, pon `https://solucionesnia.netlify.app/panel/` en *Site URL* y también en *Redirect URLs*, para que funcione "¿Olvidaste tu contraseña?".
5. En **Project Settings → API Keys**, copia la URL del proyecto y la *Publishable key* en `js/config.js`.
   - La clave *anon* es pública por diseño. **Nunca** pegues la clave *service_role*.
6. Sube la carpeta `panel/` junto con tu web.

## Dar de alta un cliente nuevo (2 minutos)

1. **Authentication → Users → Add user → Create new user**: correo del cliente y una contraseña temporal. Marca *Auto Confirm User*.
2. **SQL Editor**:
   ```sql
   select public.nia_crear_negocio('cliente@correo.cl', 'Café Zurys', 'cafeteria');
   -- rubros: 'cafeteria', 'barberia', 'optica', 'tienda'
   ```
3. Envíale el link `solucionesnia.netlify.app/panel/`, su correo y la contraseña temporal. Que la cambie en **Ajustes**.

¿Un trabajador del local también necesita entrar? Créale su usuario y ejecuta:

```sql
select public.nia_agregar_trabajador('trabajador@correo.cl', '<id del negocio>');
-- el id lo ves en Table Editor → businesses
```

Los trabajadores pueden anotar y editar pedidos, gastos, productos y clientes, pero **no pueden borrar** nada ni cambiar los datos del negocio (lo impide la base de datos, no solo la pantalla).

## Entrega al cliente (sugerencia)

- Carga tú sus productos y precios antes de entregar: así el primer día ya sirve.
- Haz una videollamada de 15 minutos: anotar un pedido, cobrarlo, anotar un gasto, ver la caja.
- El botón **Ayuda de NIA** del panel abre tu WhatsApp con el nombre del negocio: úsalo para vender mantención mensual.

## Para desarrollar

No necesita compilación: son archivos HTML, CSS y JavaScript.

```bash
# servir localmente (desde la raíz del repo) y abrir http://localhost:5518/panel/?demo
python -m http.server 5518

# pruebas (Node 20+). La primera vez: npm install (instala PGlite, un Postgres en memoria
# con el que se prueba supabase/schema.sql sin tocar tu proyecto real)
cd panel && npm install && npm test
```

Estructura:

```
panel/
├── index.html
├── css/panel.css
├── js/
│   ├── app.js           arranque, login, menú y navegación
│   ├── config.js        datos de Supabase y de soporte (lo único que se edita por instalación)
│   ├── domain.js        lógica pura: montos, fechas, caja, reportes, validaciones
│   ├── agenda.js        horarios, horas libres y validación de reservas en línea
│   ├── reservar.js      página pública de reservas (reservar/index.html)
│   ├── reserva-fuentes.js de dónde lee y dónde guarda las reservas: demo o Supabase
│   ├── rubros.js        palabras por tipo de negocio y datos de ejemplo
│   ├── ui.js, charts.js piezas de interfaz
│   ├── store/           local.js (demo) y supabase.js (real), misma interfaz
│   └── views/           una pantalla por archivo
├── supabase/schema.sql  tablas, permisos (RLS) y funciones para dar de alta clientes
└── tests/               pruebas con node:test
```

Notas:
- El número correlativo y el total de cada pedido los calcula la base de datos a partir de sus líneas (el navegador no puede mandar un total que no cuadre). El precio de cada línea sí viene del panel, porque se pueden agregar ítems fuera de la carta.
- La librería de Supabase se carga desde jsDelivr con una versión fija, y `index.html` trae una política de seguridad (CSP) que solo permite scripts de tu dominio y de jsDelivr. Para máxima seguridad puedes descargar ese archivo y servirlo desde `panel/js/vendor/`.
- Se cargan los últimos 200 días de pedidos y caja (suficiente para comparar 3 meses con los 3 anteriores).
- Montos en pesos chilenos, sin decimales.
