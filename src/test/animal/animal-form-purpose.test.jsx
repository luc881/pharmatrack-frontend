import { http, HttpResponse } from 'msw';
import { it, vi, expect, describe } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Route, Routes, MemoryRouter } from 'react-router';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

import { createTheme, ThemeProvider } from '@mui/material/styles';

import DetailsPage from 'src/pages/dashboard/animal/details';

import { AnimalCreateEditForm } from 'src/sections/animal/animal-create-edit-form';

import { server } from '../mocks/server';
import { createWrapper } from '../utils';

// ----------------------------------------------------------------------
// Destino («¿Para qué es?») al dar de alta, al editar y en la ficha.
// ----------------------------------------------------------------------

vi.mock('src/layouts/dashboard', () => ({ DashboardContent: ({ children }) => children }));
vi.mock('src/auth/hooks', () => ({
  useAuthContext: () => ({
    user: { permissions: ['animals.create', 'animals.update'] },
  }),
}));
vi.mock('src/components/snackbar', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// el índice arrastra el data-grid (CSS que vitest no carga): solo se necesita la ficha
vi.mock('src/sections/animal/view', async () => ({
  AnimalDetailsView: (await import('src/sections/animal/view/animal-details-view'))
    .AnimalDetailsView,
}));
vi.mock('src/components/label', () => ({ Label: ({ children }) => <span>{children}</span> }));

const API = 'https://api.opuntiaden.com/api/v1';
const page = (data) => ({ data, total: data.length, page: 1, page_size: 500, total_pages: 1 });

const GECKO = {
  id: 1,
  name: 'macularius',
  common_name: 'Gecko leopardo',
  sale_format: 'individual',
  genus_id: 1,
  genus: { id: 1, name: 'Eublepharis', group: { id: 1, name: 'Reptiles' } },
};

function mockApi(extra = []) {
  server.use(
    http.get(`${API}/species`, () => HttpResponse.json(page([GECKO]))),
    http.get(`${API}/genera`, () => HttpResponse.json(page([GECKO.genus]))),
    http.get(`${API}/morphs`, () =>
      HttpResponse.json(page([{ id: 5, name: 'Tangerine', species_id: 1 }]))
    ),
    http.get(`${API}/animal-groups/tree`, () => HttpResponse.json([])),
    ...extra
  );
}

const wrap = (ui, entry = '/') => {
  const Wrapper = createWrapper();
  return render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <Wrapper>
        <MemoryRouter initialEntries={[entry]}>{ui}</MemoryRouter>
      </Wrapper>
    </ThemeProvider>
  );
};

const capture = (method, path, body) =>
  http[method](`${API}${path}`, async ({ request }) => {
    body.sent = await request.json();
    return HttpResponse.json({ id: 9 });
  });

describe('Formulario de animal: destino', () => {
  it('al crear como Pie de cría no pide precio y manda purpose breeder, price 0', async () => {
    const body = {};
    mockApi([capture('post', '/animals', body)]);
    wrap(<AnimalCreateEditForm />, '/new?species_id=1');

    fireEvent.click(await screen.findByRole('radio', { name: /Pie de cría/ }));
    expect(screen.getByText('Reproductores; no se venden.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Precio de venta/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Precio anterior/)).not.toBeInTheDocument();
    // los papeles legales siguen a la vista
    expect(screen.getByText(/Requiere documentación legal/)).toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByLabelText(/Especie y variedad/)).toHaveValue(
        'Gecko leopardo (Eublepharis macularius) · Nominal'
      )
    );
    fireEvent.click(screen.getByRole('button', { name: 'Registrar animal' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ purpose: 'breeder', price: 0, species_id: 1 });
  });

  it('la variedad se elige en el mismo buscador y viaja como su morph', async () => {
    const body = {};
    mockApi([capture('post', '/animals', body)]);
    wrap(<AnimalCreateEditForm />, '/new');

    const picker = await screen.findByLabelText(/Especie y variedad/);
    await userEvent.clear(picker);
    await userEvent.type(picker, 'tangerine');
    fireEvent.click(await screen.findByRole('option', { name: 'Tangerine' }));
    expect(picker).toHaveValue('Gecko leopardo (Eublepharis macularius) · Tangerine');

    fireEvent.change(screen.getByLabelText(/Precio de venta/), { target: { value: '700' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar animal' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ species_id: 1, morph_ids: [5], price: 700 });
  });

  it('avisa si su variedad o su especie está apagada en el sitio, aunque esté marcado', async () => {
    mockApi();
    server.use(
      http.get(`${API}/species`, () => HttpResponse.json(page([{ ...GECKO, show_public: false }]))),
      http.get(`${API}/morphs`, () =>
        HttpResponse.json(page([{ id: 5, name: 'Tangerine', species_id: 1, show_public: false }]))
      )
    );
    wrap(<AnimalCreateEditForm />, '/new?species_id=1&purpose=sale');

    // nominal: depende de la especie
    expect(await screen.findByText(/Su especie está apagada en el sitio/)).toBeInTheDocument();

    const picker = screen.getByLabelText(/Especie y variedad/);
    await userEvent.clear(picker);
    await userEvent.type(picker, 'tangerine');
    fireEvent.click(await screen.findByRole('option', { name: 'Tangerine' }));
    expect(await screen.findByText(/La variedad Tangerine está apagada en el sitio/)).toBeInTheDocument();

    // sin marcar no hay nada que avisar
    fireEvent.click(screen.getByRole('checkbox', { name: /Mostrar en el sitio/ }));
    expect(screen.queryByText(/está apagada en el sitio/)).toBeNull();
  });

  it('en venta decide si va a la venta rápida y si se ve en el sitio', async () => {
    const body = {};
    mockApi([capture('post', '/animals', body)]);
    wrap(<AnimalCreateEditForm />, '/new?species_id=1&purpose=sale');

    const site = await screen.findByRole('checkbox', { name: /Mostrar en el sitio/ });
    expect(site).toBeChecked();
    const quick = screen.getByRole('checkbox', { name: /También en la venta rápida/ });
    expect(quick).not.toBeChecked();
    fireEvent.click(site);
    fireEvent.click(quick);
    fireEvent.change(screen.getByLabelText(/Precio de venta/), { target: { value: '700' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar animal' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ show_public: false, quick_sale: true });
  });

  it('sin fotos propias muestra las heredadas; al agregar una se ocultan y al quitarla vuelven', async () => {
    mockApi();
    // los de esta prueba ganan a los de mockApi
    server.use(
      http.get(`${API}/species`, () =>
        HttpResponse.json(page([{ ...GECKO, photos: ['https://x/sp.jpg'], image: 'https://x/sp.jpg' }]))
      ),
      http.get(`${API}/morphs`, () =>
        HttpResponse.json(
          page([{ id: 5, name: 'Tangerine', species_id: 1, photos: ['https://x/t1.jpg', 'https://x/t2.jpg'] }])
        )
      )
    );
    wrap(<AnimalCreateEditForm />, '/new?species_id=1');

    // de la especie
    expect(await screen.findByText(/Heredadas de Gecko leopardo$/)).toBeInTheDocument();
    expect(screen.getByAltText('Foto heredada 1')).toHaveAttribute('src', 'https://x/sp.jpg');

    // con variedad, las de la variedad
    const picker = screen.getByLabelText(/Especie y variedad/);
    await userEvent.clear(picker);
    await userEvent.type(picker, 'tangerine');
    fireEvent.click(await screen.findByRole('option', { name: 'Tangerine' }));
    expect(await screen.findByText(/Heredadas de Gecko leopardo · Tangerine/)).toBeInTheDocument();
    expect(screen.getAllByAltText(/Foto heredada/)).toHaveLength(2);

    // una propia manda; quitarla regresa a las heredadas
    // ya en Cloudinary: se agrega tal cual, sin volver a subirla
    fireEvent.change(screen.getByLabelText('o pega una URL'), {
      target: { value: 'https://res.cloudinary.com/x/own.jpg' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(screen.queryByAltText(/Foto heredada/)).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Quitar foto 1' }));
    expect(await screen.findAllByAltText(/Foto heredada/)).toHaveLength(2);
  });

  it('desde la venta rápida llega con «También en la venta rápida» ya marcado', async () => {
    mockApi();
    wrap(<AnimalCreateEditForm />, '/new?purpose=sale&quick_sale=1');
    expect(
      await screen.findByRole('checkbox', { name: /También en la venta rápida/ })
    ).toBeChecked();
  });

  it('da de alta varios iguales: manda count y nunca un código manual', async () => {
    const body = {};
    mockApi([capture('post', '/animals', body)]);
    wrap(<AnimalCreateEditForm />, '/new?species_id=1');

    await waitFor(() =>
      expect(screen.getByLabelText(/Especie y variedad/)).toHaveValue(
        'Gecko leopardo (Eublepharis macularius) · Nominal'
      )
    );
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'PH-1' } });
    fireEvent.change(screen.getByLabelText(/¿Cuántos ejemplares iguales\?/), {
      target: { value: '3' },
    });
    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Precio de venta/), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar 3 animales' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ count: 3, species_id: 1, price: 150 });
    expect(body.sent).not.toHaveProperty('code');
  });

  it('«Guardar y agregar otro» se queda con la especie y limpia el código', async () => {
    const body = {};
    mockApi([capture('post', '/animals', body)]);
    wrap(<AnimalCreateEditForm />, '/new?species_id=1');

    await waitFor(() =>
      expect(screen.getByLabelText(/Especie y variedad/)).toHaveValue(
        'Gecko leopardo (Eublepharis macularius) · Nominal'
      )
    );
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'G-1' } });
    fireEvent.change(screen.getByLabelText(/Precio de venta/), { target: { value: '900' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y agregar otro' }));

    await waitFor(() => expect(body.sent).toMatchObject({ code: 'G-1', price: 900 }));
    await waitFor(() => expect(screen.getByLabelText('Código')).toHaveValue(''));
    expect(screen.getByLabelText(/Especie y variedad/)).toHaveValue(
        'Gecko leopardo (Eublepharis macularius) · Nominal'
      );
    expect(screen.getByLabelText(/Precio de venta/)).toHaveValue('900');
  });

  it('preselecciona el destino desde ?purpose=growing', async () => {
    mockApi();
    wrap(<AnimalCreateEditForm />, '/new?purpose=growing');

    expect(await screen.findByRole('radio', { name: /En crianza/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /En venta/ })).not.toBeChecked();
  });

  it('al editar no manda purpose', async () => {
    const body = {};
    mockApi([capture('put', '/animals/5', body)]);
    const current = {
      id: 5,
      code: 'B-1',
      purpose: 'breeder',
      status: 'available',
      species_id: 1,
      species: GECKO,
      price: 0,
      stock: 1,
      sex: 'female',
      morphs: [],
      photos: [],
    };
    wrap(<AnimalCreateEditForm currentAnimal={current} />);

    expect(await screen.findByRole('button', { name: 'Mover a…' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Precio de venta/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).not.toHaveProperty('purpose');
  });

  it('al editar una cepa vacía sin tocar la cantidad no manda stock', async () => {
    const body = {};
    mockApi([capture('put', '/animals/7', body)]);
    const COLONY = { ...GECKO, sale_format: 'colony' };
    server.use(http.get(`${API}/species`, () => HttpResponse.json(page([COLONY]))));
    const current = {
      id: 7,
      code: 'C-1',
      purpose: 'sale',
      status: 'available',
      species_id: 1,
      species: COLONY,
      price: 200,
      stock: 0,
      morphs: [],
      photos: [],
    };
    wrap(<AnimalCreateEditForm currentAnimal={current} />);

    // un 0 reenviado marcaría «Vendido» el registro vacío
    expect(await screen.findByLabelText(/¿Cuántas cepas en venta\?/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'C-1b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ code: 'C-1b' });
    expect(body.sent).not.toHaveProperty('stock');
  });

  it('al editar uno en venta se marca su dueño (otro expositor)', async () => {
    const body = {};
    mockApi([capture('put', '/animals/7', body)]);
    server.use(
      http.get(`${API}/suppliers`, () =>
        HttpResponse.json(page([{ id: 9, name: 'Bd Exóticos', is_active: true }]))
      )
    );
    const current = {
      id: 7,
      code: 'G-7',
      purpose: 'sale',
      status: 'available',
      species_id: 1,
      species: GECKO,
      price: 500,
      stock: 1,
      morphs: [],
      photos: [],
      consignor_id: null,
    };
    wrap(<AnimalCreateEditForm currentAnimal={current} />);

    const owner = await screen.findByRole('combobox', { name: 'Dueño' });
    await waitFor(() => expect(owner.querySelectorAll('option')).toHaveLength(2));
    fireEvent.change(owner, { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ consignor_id: 9 });
  });

  it('en el alta ya se dice de quién es', async () => {
    const body = {};
    mockApi([capture('post', '/animals', body)]);
    server.use(
      http.get(`${API}/suppliers`, () =>
        HttpResponse.json(page([{ id: 9, name: 'Bd Exóticos', is_active: true }]))
      )
    );
    wrap(<AnimalCreateEditForm />, '/new?species_id=1&purpose=sale');

    const owner = await screen.findByRole('combobox', { name: 'Dueño' });
    await waitFor(() => expect(owner.querySelectorAll('option')).toHaveLength(2));
    fireEvent.change(owner, { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText(/Precio de venta/), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar animal' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ consignor_id: 9 });
  });

  it('por pieza pide cuántas piezas y el sexo del lote (sin sexar, hembra o macho)', async () => {
    const body = {};
    mockApi([capture('post', '/animals', body)]);
    const PIECE = { ...GECKO, sale_format: 'piece' };
    server.use(http.get(`${API}/species`, () => HttpResponse.json(page([PIECE]))));
    wrap(<AnimalCreateEditForm />, '/new?species_id=1&purpose=sale');

    const stock = await screen.findByLabelText(/¿Cuántas piezas en venta\?/);
    fireEvent.change(stock, { target: { value: '12' } });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Sexo' }));
    expect(screen.getByRole('option', { name: 'Sin sexar' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'Hembra' }));
    fireEvent.change(screen.getByLabelText(/Precio de venta/), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar animal' }));

    await waitFor(() => expect(body.sent).toBeDefined());
    expect(body.sent).toMatchObject({ species_id: 1, sex: 'female', stock: 12, price: 600 });
    expect(body.sent).not.toHaveProperty('count');
  });

  it('fuera de venta la cantidad no habla de vender y el estado dice «Activo»', async () => {
    mockApi();
    const COLONY = { ...GECKO, sale_format: 'colony' };
    server.use(http.get(`${API}/species`, () => HttpResponse.json(page([COLONY]))));
    wrap(
      <AnimalCreateEditForm
        currentAnimal={{
          id: 8,
          code: 'G-1',
          purpose: 'growing',
          status: 'available',
          species_id: 1,
          species: COLONY,
          price: 0,
          stock: 12,
          morphs: [],
          photos: [],
        }}
      />
    );

    expect(await screen.findByText('Cuántos tienes en este destino')).toBeInTheDocument();
    expect(screen.queryByText(/Se descuentan al vender/)).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Estado/ }));
    expect(await screen.findByRole('option', { name: 'Activo' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Reservado' })).not.toBeInTheDocument();
  });
});

describe('Ficha del ejemplar', () => {
  it('ficha de un ejemplar que no existe muestra el mensaje y el enlace', async () => {
    server.use(
      http.get(`${API}/animals/99`, () =>
        HttpResponse.json({ detail: 'Animal not found.' }, { status: 404 })
      )
    );
    const Wrapper = createWrapper();
    render(
      <ThemeProvider theme={createTheme({ cssVariables: true })}>
        <Wrapper>
          <MemoryRouter initialEntries={['/dashboard/animal/99']}>
            <Routes>
              <Route path="/dashboard/animal/:id" element={<DetailsPage />} />
            </Routes>
          </MemoryRouter>
        </Wrapper>
      </ThemeProvider>
    );

    expect(await screen.findByText('Este ejemplar ya no existe')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Animales' })).toHaveAttribute(
      'href',
      '/dashboard/animal'
    );
  });
});
