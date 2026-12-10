# NIA Panel

Panel de administración para los negocios de tus clientes: pedidos (o reservas), productos (o servicios), caja, clientes y reportes. Funciona en el celular y en el computador, sin instalar nada.

- **Demo pública:** `solucionesnia.netlify.app/panel/?demo` — para mostrar en reuniones. Los datos quedan solo en ese navegador.
- **Panel real:** `solucionesnia.netlify.app/panel/` — cada cliente entra con su correo y contraseña y ve solo su negocio.

## Página de reservas (demo)

Para negocios que agendan horas (óptica, barbería): `solucionesnia.netlify.app/panel/reservar/?demo`.

El cliente final elige servicio, día y hora libre, deja nombre y celular, y la reserva aparece en el panel como **Agendada** con la etiqueta "Reservó en línea". Si su celular ya estaba en Clientes, se asocia a esa ficha.

**Cómo mostrarlo en una reunión (todo en el mismo celular o navegador):**
1. Abre `/panel/reservar/?demo` y reserva una hora como si fueras un cliente.
2. Toca **"Demo: ver cómo le llega al negocio"**: se abre el panel y en Inicio aparece la reserva en "Reservas por internet".
3. En **Ajustes → Tu página de reservas** está el link para poner en Instagram o en un QR.

Horario por defecto: lunes a viernes 10:00–13:30 y 15:00–19:00, sábado 10:00–14:00, bloques de 30 minutos, con 1 hora de aviso mínimo y hasta 14 días hacia adelante (`js/agenda.js`).

> Por ahora funciona solo en modo demo. Para un cliente real falta la parte de base de datos: tabla de horarios, una función en Supabase que valide y guarde la reserva desde la página pública (sin sesión) y protección contra spam.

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

# pruebas de la lógica (Node 20+)
cd panel && npm test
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
