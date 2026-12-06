import { it, vi, expect, describe } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, waitFor } from '@testing-library/react';

import {
  bodyImages,
  insertImageLines,
  keepBodyImagesInCloudinary,
} from 'src/sections/article/article-body-images';

const CLD = 'https://res.cloudinary.com/demo/image/upload';

vi.mock('src/lib/cloudinary', () => ({
  uploadToCloudinary: vi.fn(async (source) =>
    typeof source === 'string' ? `${CLD}/copia.jpg` : `${CLD}/${source.name}`
  ),
  keepInCloudinary: vi.fn(async (url) =>
    !url || url.startsWith('https://res.cloudinary.com/') ? url : `${CLD}/copia.jpg`
  ),
}));

describe('insertImageLines', () => {
  it('a media línea, la imagen va después de esa línea y deja el cursor en el pie', () => {
    const body = 'Primer párrafo.\nSigue igual.\n\nSegundo.';
    const { body: out, cursor } = insertImageLines(body, 5, [`${CLD}/a.jpg`]);
    expect(out).toBe(`Primer párrafo.\n\nimg: ${CLD}/a.jpg | \n\nSigue igual.\n\nSegundo.`);
    expect(out.slice(0, cursor).endsWith(`img: ${CLD}/a.jpg | `)).toBe(true);
  });

  it('en un texto vacío o al final no deja líneas en blanco de más', () => {
    expect(insertImageLines('', 0, [`${CLD}/a.jpg`]).body).toBe(`img: ${CLD}/a.jpg | `);
    expect(insertImageLines('Fin.', 4, [`${CLD}/a.jpg`, `${CLD}/b.jpg`]).body).toBe(
      `Fin.\n\nimg: ${CLD}/a.jpg | \n\nimg: ${CLD}/b.jpg | `
    );
  });
});

it('bodyImages lista las imágenes del texto con su pie', () => {
  expect(bodyImages(`Hola\nimg: ${CLD}/a.jpg | Dairy Cow\n\nimg: https://x.com/b.png`)).toEqual([
    { src: `${CLD}/a.jpg`, caption: 'Dairy Cow' },
    { src: 'https://x.com/b.png', caption: '' },
  ]);
});

it('al guardar, las imágenes de otras páginas se copian a Cloudinary y el pie se queda', async () => {
  const body = `Hola\n\nimg: https://x.com/b.png | Klugii\n\nimg: ${CLD}/a.jpg | Laevis`;
  expect(await keepBodyImagesInCloudinary(body)).toBe(
    `Hola\n\nimg: ${CLD}/copia.jpg | Klugii\n\nimg: ${CLD}/a.jpg | Laevis`
  );
});

it('«Insertar imagen» sube la foto y pone su línea donde está el cursor', async () => {
  const { ArticleCreateEditForm } = await import('src/sections/article/article-create-edit-form');
  const { MemoryRouter } = await import('react-router');
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <ArticleCreateEditForm />
    </MemoryRouter>
  );

  const textarea = screen.getByRole('textbox', { name: 'Contenido' });
  await user.type(textarea, 'Primero.{enter}{enter}Segundo.');
  textarea.setSelectionRange(3, 3);
  const file = new File(['x'], 'laevis.jpg', { type: 'image/jpeg' });
  await user.upload(screen.getByLabelText('Insertar imagen en el texto'), file);

  await waitFor(() =>
    expect(textarea).toHaveValue(`Primero.\n\nimg: ${CLD}/laevis.jpg | \n\nSegundo.`)
  );
  expect(screen.getByRole('img', { name: 'Imagen 1 del texto' })).toHaveAttribute(
    'src',
    `${CLD}/laevis.jpg`
  );
});
