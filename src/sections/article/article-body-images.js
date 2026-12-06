import { keepInCloudinary } from 'src/lib/cloudinary';

// ----------------------------------------------------------------------
// Imágenes dentro del cuerpo de un artículo: una línea «img: URL | pie de
// foto» en el punto exacto del texto (el sitio la muestra a lo ancho).
// ----------------------------------------------------------------------

const IMG = /^\s*img:/;

const parseLine = (line) => {
  const [src, ...caption] = line.replace(IMG, '').split('|');
  return { src: src.trim(), caption: caption.join('|').trim() };
};

// Las imágenes del texto, en orden, para verlas en el editor
export const bodyImages = (body) =>
  (body ?? '')
    .split('\n')
    .filter((line) => IMG.test(line))
    .map(parseLine)
    .filter((img) => img.src);

// Pone una línea por imagen después de la línea donde está el cursor (no la
// parte a la mitad), separadas con líneas en blanco. El cursor queda en el
// pie de foto de la primera, para escribirlo de una vez.
export function insertImageLines(body, position, urls) {
  const text = body ?? '';
  const lineEnd = text.indexOf('\n', position);
  const end = lineEnd === -1 ? text.length : lineEnd;
  const before = text.slice(0, end).trimEnd();
  const after = text.slice(end).trimStart();
  const lines = urls.map((url) => `img: ${url} | `);

  return {
    body: [before, ...lines, after].filter(Boolean).join('\n\n'),
    cursor: (before ? before.length + 2 : 0) + lines[0].length,
  };
}

// Al guardar: una imagen pegada de otra página se copia a Cloudinary (como
// la portada), para que no se rompa si esa página la borra
export async function keepBodyImagesInCloudinary(body) {
  if (!body) return body;
  const lines = await Promise.all(
    body.split('\n').map(async (line) => {
      if (!IMG.test(line)) return line;
      const { src, caption } = parseLine(line);
      const kept = await keepInCloudinary(src);
      return kept === src ? line : `img: ${kept} | ${caption}`;
    })
  );
  return lines.join('\n');
}
