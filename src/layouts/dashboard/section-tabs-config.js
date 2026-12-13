import { paths } from 'src/routes/paths';

import { moduleOn } from 'src/global-config';

// ----------------------------------------------------------------------
// Áreas del dashboard: cada una es UNA entrada del menú lateral y sus páginas
// se recorren con pestañas arriba del contenido (SectionTabs). Para mover una
// página de área o renombrarla basta con tocar esta lista.
//
// - `path`: a dónde lleva la pestaña.
// - `match`: otras rutas que también la activan (la de `path` ya cuenta).
//   Gana el prefijo más largo, así /sale/summary activa "Corte de caja" y no
//   "Historial", y /sale/email-template cae en Ajustes.
// - `children`: pestaña con segunda fila (lleva al primer hijo visible).
// - `allowedRoles`: igual que en el menú; basta con tener uno.
// ----------------------------------------------------------------------

const D = paths.dashboard;

const ALL_SECTIONS = [
  {
    key: 'ventas',
    tabs: [
      { label: 'Historial', path: D.sale.root },
      { label: 'Entregas', path: D.delivery.root, allowedRoles: ['sales.read'] },
      { label: 'Corte de caja', path: D.sale.summary },
      { label: 'Devoluciones', path: D.refundProduct.root },
    ],
  },
  {
    key: 'animales',
    tabs: [
      // Lo que se vende va aparte de lo que no. La tabla de precios (antes
      // «Hoja de inventario») es otra vista de «En venta».
      { label: 'En venta', path: D.animal.root, match: [D.animal.sheet] },
      { label: 'Pie de cría y crianza', path: D.animal.breeding },
      { label: 'Especies y morphs', path: D.animal.taxonomy, match: [`${D.animal.root}/species`, `${D.animal.root}/morph`] },
      { label: 'Bitácora', path: D.animal.log, module: 'bitacora' },
      { label: 'Vendidos y bajas', path: D.animal.history },
    ],
  },
  {
    key: 'productos',
    tabs: [
      { label: 'Productos', path: D.product.root },
      // Creados al vuelo en la venta rápida («+ Producto temporal»)
      { label: 'Por revisar', path: D.product.provisional, allowedRoles: ['products.update'] },
      { label: 'Stock y lotes', path: D.productBatch.root },
      {
        label: 'Categorías y marcas',
        children: [
          { label: 'Categorías', path: D.productCategory.root },
          { label: 'Marcas', path: D.productBrand.root },
        ],
      },
      { label: 'Paquetes', path: D.bundle.root },
      {
        // Heredado de la farmacia: fuera del camino, pero a la mano
        label: 'Avanzado',
        children: [
          { label: 'Fórmulas genéricas', path: D.productMaster.root },
          { label: 'Sustancias', path: D.ingredient.root },
          { label: 'Calendario de caducidades', path: D.calendar },
        ],
      },
    ],
  },
  {
    key: 'compras',
    tabs: [
      { label: 'Compras', path: D.purchase.root, allowedRoles: ['purchases.read'] },
      { label: 'Proveedores', path: D.supplier.root, allowedRoles: ['suppliers.read'] },
    ],
  },
  {
    key: 'sitio',
    tabs: [
      { label: 'Artículos', path: D.article.root, allowedRoles: ['articles.read'] },
      { label: 'Fichas de cuidados', path: D.careSheet.root, allowedRoles: ['species.read'], module: 'fichas' },
      { label: 'Fotos del sitio', path: D.site.media, allowedRoles: ['settings.update'] },
      { label: 'Links y eventos', path: D.site.links, allowedRoles: ['settings.update'] },
      { label: 'Ajustes de la tienda', path: D.site.store, allowedRoles: ['settings.update'] },
    ],
  },
  {
    key: 'ajustes',
    tabs: [
      { label: 'Usuarios', path: D.user.list, match: [D.user.root], allowedRoles: ['users.read'] },
      { label: 'Roles', path: D.role.root, allowedRoles: ['roles.read'] },
      { label: 'Sucursales', path: D.branch.root, allowedRoles: ['branches.read'] },
      { label: 'Datos del negocio', path: D.sale.emailTemplate },
    ],
  },
];

// Sin los módulos apagados en esta instalación (VITE_HIDE_MODULES): el área
// entera (key) o una pestaña suelta (module).
export const SECTIONS = ALL_SECTIONS.filter((section) => moduleOn(section.key)).map((section) => ({
  ...section,
  tabs: section.tabs.filter((tab) => moduleOn(tab.module)),
}));

// ----------------------------------------------------------------------

// `/dashboard/product` cubre `/dashboard/product/12/edit` pero NO
// `/dashboard/product-batch`: se compara por segmento completo.
const covers = (prefix, pathname) => pathname === prefix || pathname.startsWith(`${prefix}/`);

// Área, pestaña y sub-pestaña de la ruta actual (o null si la ruta no es de
// ninguna área). Gana el prefijo más largo entre todas las áreas.
export function findSection(pathname) {
  let best = null;
  SECTIONS.forEach((section) => {
    section.tabs.forEach((tab) => {
      (tab.children ?? [tab]).forEach((leaf) => {
        [leaf.path, ...(leaf.match ?? [])].forEach((prefix) => {
          if (covers(prefix, pathname) && (!best || prefix.length > best.length)) {
            best = { section, tab, child: tab.children ? leaf : null, length: prefix.length };
          }
        });
      });
    });
  });
  return best;
}

// Para el buscador (⌘K): las pestañas ya no están en el menú, pero se tienen
// que poder encontrar. Mismo formato que una sección de nav-config.
export const SECTION_SEARCH = {
  subheader: 'Pestañas',
  items: SECTIONS.flatMap((section) =>
    section.tabs.flatMap((tab) =>
      (tab.children ?? [tab]).map((leaf) => ({
        title: tab.children ? `${tab.label} · ${leaf.label}` : leaf.label,
        path: leaf.path,
        allowedRoles: leaf.allowedRoles,
      }))
    )
  ),
};
