# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development (hot-reload on http://localhost:3030)
yarn dev

# Production build
yarn build

# Run all tests (watch mode)
yarn test

# Run a single test file
yarn test src/test/auth/sign-in.test.jsx

# Test with coverage
yarn test:coverage

# Lint
yarn lint
yarn lint:fix

# Format
yarn fm:check
yarn fm:fix

# Lint + format together
yarn fix:all
```

Node ≥ 22.12.0 required. Prefer `yarn` over `npm`. In Claude Code's shells `yarn` is not on PATH: use `npx vitest run <file>`, `npx eslint <paths>`, `npx vite build` (and `npx yarn@1.22.22 install|upgrade`).

`resolutions.vite` in `package.json` pins every copy of vite to the project's major: vitest accepts vite 6–8, and yarn 1 fails ("could not find a copy of vite to link") when it nests a second major under vitest. Move it together with `devDependencies.vite` when upgrading vite.

## Environment

Create `.env.local` in the project root:

```env
VITE_SERVER_URL=http://localhost:8000   # or https://api.opuntiaden.com
VITE_CLOUDINARY_CLOUD_NAME=...
VITE_CLOUDINARY_UPLOAD_PRESET=...
```

`VITE_SERVER_URL` is the only env var required for JWT auth (the active auth method).

`VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET` are required by `src/lib/cloudinary.js`, which uploads images and video straight from the browser to Cloudinary (animal photos, article images, product images, and the public site's media slots). Vite bakes these into the build at build time, not runtime — a deployed build missing them will POST to `.../v1_1/undefined/...` on every upload and fail with a generic error.

## Architecture

### Data layer — `src/lib/axios.js` + `src/actions/`

All HTTP calls go through a single `axiosInstance` configured with `CONFIG.serverUrl`. It handles:
- 429 retry (waits `retry-after` header seconds, then retries once)
- Error normalization (extracts `detail` or `message` from response body)

`fetcher` is the SWR-compatible wrapper around `axiosInstance.get`. All API endpoints are defined in the `endpoints` object in `src/lib/axios.js`.

`src/actions/` contains one file per domain. Each file exports:
- `useGetX()` — SWR hooks for reads (named pattern: `useGetX`, return `{ xData, xLoading, xError, xMutate }`)
- `createX / updateX / deleteX` — plain async functions for mutations (return `res.data`)

SWR is configured globally with `revalidateIfStale: false`, `revalidateOnFocus: false`, `revalidateOnReconnect: false` — data only refreshes on explicit `mutate()` calls or page reload.

### Auth — `src/auth/context/jwt/`

Active auth method is `jwt` (set in `src/global-config.js`). Other providers (Amplify, Firebase, Supabase, Auth0) exist in the codebase but are unused.

Token storage:
- Access token → `sessionStorage['jwt_access_token']`
- Refresh token → `sessionStorage['jwt_refresh_token']` (or `localStorage` if "remember me" was checked)

`setSession(token)` in `src/auth/context/jwt/utils.js` sets the `Authorization` header on `axiosInstance.defaults` and schedules an automatic refresh 60 seconds before the access token expires. Calling `setSession(null)` clears everything and cancels the timer.

The JWT payload must contain `{ id, sub (email), role, permissions[] }`. Permissions are embedded at token-creation time by the backend.

### Routing & authorization — `src/routes/`

Routes are defined in `src/routes/sections/dashboard.jsx` using React Router 7. All page components are lazy-loaded via `React.lazy`.

Two guard layers:
1. `AuthGuard` — redirects unauthenticated users to sign-in
2. `RoleBasedGuard` — checks `allowedPermissions` against `user.permissions[]` from the JWT. Permission strings follow the format `'{resource}.{action}'` (e.g. `'users.read'`, `'branches.create'`). The `P` constant in `dashboard.jsx` maps readable names to permission arrays. Use the `guard(P.somePermission, <Element />)` helper when adding protected routes.

`CONFIG.auth.skip = false` (in `global-config.js`) — setting it to `true` bypasses `AuthGuard` for local testing without credentials.

### Page structure

Each module follows this layout:
- `src/pages/dashboard/{module}/` — thin page components (just imports and renders the section view)
- `src/sections/{module}/` — the actual views, forms, table components
- `src/actions/{module}.js` — SWR hooks and mutation functions

### Tests — `src/test/`

Tests use Vitest + Testing Library + MSW. The MSW server is started globally in `src/test/setup.js`. Add request handlers in `src/test/mocks/handlers.js` for baseline mocks; add per-test handlers via `server.use(...)` inside individual test files.

Path alias `src/` resolves to `./src/` in both Vite and Vitest configs.

### Recorridos de punta a punta — `e2e/` (Playwright)

`yarn e2e` levanta solo el API (`../pharmatrack-api`, con `poetry install`) sobre una base propia `pharmatrack_e2e` que se borra y se recrea en cada corrida (`scripts/e2e_reset_db.py` del API; se niega a borrar una base que no termine en `_e2e`), compila el dashboard (`dist-e2e/`, con su service worker) y corre los recorridos en Chromium. Requiere Postgres en `localhost:5432` (`postgres`/`postgres`). `yarn e2e:ui` abre el modo visual para repetir paso a paso.

- `e2e/fixtures.js`: `page` ya con sesión (y falla si la página lanza un error de JavaScript), `api` para preparar datos por el API, `seed` con atajos (especie, animal, producto). Nombres únicos con `unique()`: los recorridos comparten la base.
- `window.print` no hace nada en las pruebas (cuenta las llamadas en `window.__printed`).
- Sin red: `page.context().setOffline(true)`.
- En GitHub corre en `.github/workflows/e2e.yml` contra el API de `main`.

## Animales — `src/sections/animal/`

- Cada animal tiene un **producto gemelo** (`product_id`): es lo que entra a ventas, caja y venta rápida; su stock es el lote de ese producto.
- Tres páginas en `animal-list-view.jsx` (`AREAS` + `FILTERS`): En venta (abre en la pestaña «En la tienda»; aparte «Fuera de la tienda» = apagado o de grupo oculto, «Agotados» = cepas o paquetes en 0, y «Todo») / Pie de cría y crianza / Vendidos y bajas (pestañas Vendidos, Bajas, Archivados).
- Estados (`STATUS_LABELS` en `utils.js`), ninguno se elige a mano salvo apartar: `available`, `reserved` (apartado), `sold` (lo pone la venta al llegar a 0), `deceased` (lo pone una baja en la bitácora), `archived` (lo pone «Eliminar» si el animal tiene ventas: stock 0, fuera de la venta y del sitio; el API responde `{ archived: true }` en vez de 204). `isClosedStatus` = vendido, muerto o archivado: no se edita ni se borra.
- `consignor_id` = dueño (proveedor que consigna; null = propio): filtro «Dueño», lista de precios por vendedor y un ticket por dueño en la venta rápida.
- Tienda en línea, todo desde «En venta»: un ejemplar sale si **su** «Mostrar en la tienda» (`show_public`) está prendido y su grupo no está oculto; nada más lo esconde. Las tarjetas del sitio salen solo de los ejemplares (una vendida queda «Agotado»): una especie sin ejemplares no se anuncia. `show_public` de especie y variedad ya no se usa (no hay switch); los grupos se ocultan en Especies y morphs.

## Ajustes de la tienda (Sitio web)

`/dashboard/site/store` (`store-settings-view.jsx`) es el **único** lugar con los interruptores de la tienda en línea; no repetirlos en otras pantallas (Pedidos solo muestra el estado de los envíos con un enlace aquí):

- «Cómo se cierran los pedidos» (`checkout_mode`): `whatsapp` (de inicio; el sitio no cobra ni publica existencias, solo Disponible / Agotado) u `online` (Mercado Pago para entrega en CDMX; existencias exactas y tope). Lo hace valer el API.
- «Envíos a domicilio» (`shipping_enabled`): apagado, el sitio no menciona envíos ni rastreo y el API rechaza pedidos con envío.
- «Explorar por categorías» (`show_category_browse`) en el inicio del sitio.
- «Pausa de pedidos» (`orders_paused` + `orders_resume_on` + `orders_pause_message`): vacaciones o fiestas. El sitio se ve con aviso (franja, ventana y fichas) y el API rechaza pedidos nuevos; ese día (hora de México) el API la apaga sola (el interruptor se ve apagado) y no deja prenderla con una fecha pasada. No cancela los pedidos que ya había.
- «Códigos de promoción» (`promo_codes_enabled`, apagado de inicio): muestra el campo de código en el carrito del sitio. Aún no hay códigos en el API: prendido solo responde que no hay promociones activas.

## Fechas e imágenes

- El API guarda en UTC; cortes, filtros y reportes van por **día de México** con `src/utils/mx-day.js` (`mxToday`, `mxDayRangeUtc`). No usar `new Date().toISOString().slice(0, 10)` para «hoy».
- Todo link de imagen pegado pasa por `keepInCloudinary` (`src/lib/cloudinary.js`): se copia a Cloudinary para que no se rompa si la otra página lo borra.
- Ticket: térmica 80 mm con zoom («Tamaño») y ajustes por cuenta guardados en `app_settings` (`ticket_print:<id>`); lo usa `src/sections/sale/print-ticket.js`.

## Venta rápida sin internet

`/dashboard/quick-sale` (`src/sections/quick-sale/`) vende con botones los productos marcados con `quick_sale` y funciona sin red:

- La pantalla **siempre** lee el catálogo guardado en el equipo y **siempre** cobra contra una cola local (IndexedDB, `quick-sale-store.js`); subir las ventas (`syncQueue` en `quick-sale-sync.js`) es un paso aparte que corre solo cuando hay red. No hay un camino «con internet» distinto.
- El stock local no se guarda: es el del catálogo descargado menos las ventas del equipo que el servidor aún no registra (`usage` + `stockOf` en `quick-sale-math.js`).
- Cada venta lleva su `idempotency_key`: reintentar la subida nunca duplica. Lo que el servidor rechaza queda «por revisar» en el equipo.
- Una venta guardada en el equipo de hace más de 7 días solo la sube un admin (el API la rechaza a los demás y queda «por revisar»).
- El cálculo del total (`quick-sale-math.js`) debe dar lo mismo que `build_sale_detail` + `recalc_sale_totals` del API.
- Las fotos las guarda «Preparar» en el caché `quick-sale-images`; el service worker solo lo lee (no guarda las demás imágenes del dashboard).
- Productos de último momento («+ Producto nuevo»): viven en `kv['provisionals']` con id `local:<client_key>`; `upload` los da de alta (`POST /products/provisional`, idempotente) antes de subir la venta y cambia el id local por el real. En el equipo que lo creó siempre se usa el id local, aunque el catálogo ya lo traiga. Se revisan en Productos → «Por revisar».
- Productos con `needs_prep` («Se prepara al momento»): el ticket local añade una segunda página con el talón de orden (`prep-order.jsx`); el corte entre ambos lo hace el driver («cortar por página»).
- `consignor_id` (proveedor dueño; null = propio) alimenta «Por dueño» en Corte de caja (`GET /sales/report/by-owner`).
- «Cambiar precio» (solo admin) se guarda en el equipo (`kv['priceOverrides']`) y se decide con red en «Precios cambiados» si queda en el sistema. «Reimprimir ticket» usa las ventas guardadas en el equipo (funciona sin red).
- Sin iconos de Iconify en esa pantalla: los no registrados se piden a internet.
- El service worker (`vite-plugin-pwa` en `vite.config.js`) solo existe en el build: se prueba con `yarn build && yarn preview`, no con `yarn dev`. Una versión nueva entra al cerrar y volver a abrir la app, o al tocar «Actualizar» en el aviso (`main.jsx`); nunca recarga sola.
- Ojo al probar con `yarn preview`: el service worker queda registrado en `localhost:3030` y después le sirve el build viejo a `yarn dev` (mismo origen). Al terminar, en DevTools → Application → Service Workers → «Unregister» y «Clear site data».
- Sin red y con el token caducado, la sesión se mantiene con el usuario guardado al «Preparar» (`user.offline`, en `src/auth/context/jwt/`).

## Otra instalación (otro cliente)

Mismo repo, otro proyecto de Vercel con su propio API. Todo lo que cambia por cliente son variables de entorno (Vite las fija al compilar: cambiar una pide Redeploy):

- `VITE_SERVER_URL`: su API.
- `VITE_APP_NAME`: nombre corto en pestañas, menú y login.
- `VITE_BRAND_DIR`: su carpeta en `public/brand/<cliente>/`, con los mismos nombres de archivo que `public/brand/assets` (`logo/isotipo-claro.svg`, `logo/sello-claro.svg`, `logo/sello-oscuro.svg`, y en `favicon/`: `favicon.svg`, `favicon.ico`, `favicon-32.png`, `favicon-192.png`, `favicon-512.png`, `apple-touch-icon.png`, `site.webmanifest` con sus rutas). «claro» = para fondo claro; «oscuro» = para fondo oscuro (el panel del login).
- `VITE_HIDE_MODULES`: módulos que no usa, separados por coma: `animales`, `bitacora` (plan de manejo y su bitácora), `pedidos`, `sitio`, `fichas`, `sensor` (ver `moduleOn` en `src/global-config.js`). Solo los quita del menú, las pestañas, el buscador y el inicio; las rutas las siguen protegiendo los permisos.
- `VITE_CLOUDINARY_*`: su cuenta de Cloudinary.
- `VITE_SENTRY_DSN` (opcional): DSN de su proyecto de Sentry; sin ella no se carga Sentry.

Lo impreso (ticket, PDF, correos) sale de Ajustes → «Datos del negocio», en su base de datos. Ejemplo: Clínica Veterinaria Patitas usa `/brand/vetpatitas`.
