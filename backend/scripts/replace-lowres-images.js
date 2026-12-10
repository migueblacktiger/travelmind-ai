import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imagesDir = path.join(backendDir, 'data', 'images');
const UA = 'TravelMindAI/1.0 (proyecto académico)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TARGETS = {
  'carabobo-norte-y-parque-explora.jpg': [
    { lang: 'es', title: 'Parque Explora' },
    { commons: 'Parque Explora Medellín' }
  ],
  'cascada-fin-del-mundo.jpg': [
    { commons: 'Cascada Fin del Mundo Putumayo' },
    { lang: 'es', title: 'Fin del Mundo (Mocoa)' }
  ],
  'cascada-la-chorrera.jpg': [
    { lang: 'es', title: 'Salto de la Chorrera' },
    { commons: 'Salto de La Chorrera Choachí' }
  ],
  'catedral-de-sal-de-zipaquir.jpg': [
    { lang: 'es', title: 'Catedral de Sal de Zipaquirá' }
  ],
  'cerros-de-mavecure.jpg': [
    { lang: 'es', title: 'Cerros de Mavecure' }
  ],
  'desierto-de-la-tatacoa.jpg': [
    { lang: 'es', title: 'Desierto de la Tatacoa' }
  ],
  'guatavita-y-su-laguna.jpg': [
    { lang: 'es', title: 'Laguna de Guatavita' }
  ],
  'la-candelaria-y-monserrate.jpg': [
    { lang: 'es', title: 'Cerro de Monserrate' },
    { commons: 'Monserrate Bogotá' }
  ],
  'laguna-damas-del-nare.jpg': [
    { commons: 'delfín rosado Amazonas Colombia' },
    { lang: 'es', title: 'Inírida (Guainía)' }
  ],
  'museo-nacional-y-centro-internacional.jpg': [
    { lang: 'es', title: 'Museo Nacional de Colombia' }
  ],
  'p-ramo-de-chingaza.jpg': [
    { lang: 'es', title: 'Parque nacional natural Chingaza' }
  ],
  'parque-nacional-natural-amacayacu.jpg': [
    { lang: 'es', title: 'Parque nacional natural Amacayacu' },
    { commons: 'Amazonas Leticia selva' }
  ],
  'parque-nacional-natural-el-cocuy.jpg': [
    { lang: 'es', title: 'Parque nacional natural El Cocuy' }
  ],
  'parque-nacional-natural-los-nevados.jpg': [
    { lang: 'es', title: 'Parque nacional natural Los Nevados' }
  ],
  'piedra-del-pe-ol-y-guatap.jpg': [
    { lang: 'es', title: 'Piedra del Peñol' }
  ],
  'puerta-de-ori-n.jpg': [
    { commons: 'Ciudad de Piedra Araracuara' },
    { lang: 'es', title: 'Araracuara' }
  ],
  'raudal-de-jirijirimo.jpg': [
    { commons: 'río Vaupés Colombia' },
    { lang: 'es', title: 'Mitú' }
  ],
  'reserva-natural-victoria-regia.jpg': [
    { commons: 'Victoria amazonica Leticia' },
    { lang: 'es', title: 'Victoria amazonica' }
  ],
  'reserva-natural-y-ecotur-stica-las-dalias.jpg': [
    { commons: 'selva Caquetá Colombia' },
    { lang: 'es', title: 'Florencia (Caquetá)' }
  ],
  'salamina.jpg': [
    { lang: 'es', title: 'Salamina (Caldas)' }
  ],
  'san-agust-n.jpg': [
    { lang: 'es', title: 'Parque arqueológico de San Agustín' }
  ]
};

async function api(url, params) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function pickPageImage(data) {
  for (const page of Object.values(data?.query?.pages || {})) {
    const src = page?.original?.source;
    if (src && !/wiki\.png|map|flag|coat|logo|icon/i.test(src)) return src;
  }
  return null;
}

async function wikiOriginal(lang, title) {
  const data = await api(`https://${lang}.wikipedia.org/w/api.php`, {
    action: 'query', format: 'json', prop: 'pageimages', piprop: 'original', titles: title
  });
  return pickPageImage(data);
}

async function commonsOriginal(query) {
  const search = await api('https://commons.wikimedia.org/w/api.php', {
    action: 'query', format: 'json', list: 'search', srnamespace: '6', srlimit: '8', srsearch: query
  });
  for (const hit of search?.query?.search || []) {
    if (/map|flag|coat|logo|icon|svg|pdf/i.test(hit.title)) continue;
    const data = await api('https://commons.wikimedia.org/w/api.php', {
      action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url|mime|size', titles: hit.title
    });
    const info = Object.values(data?.query?.pages || {})[0]?.imageinfo?.[0];
    if (!info?.url || !/^image\/(jpeg|png|webp)/i.test(info.mime || '')) continue;
    if ((info.size || 0) > 15 * 1024 * 1024) continue;
    return info.url;
  }
  return null;
}

async function saveJpeg(url, dest) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const meta = await sharp(buf).metadata();
  if ((meta.width || 0) < 900) throw new Error(`fuente pequeña ${meta.width}px`);
  await sharp(buf).rotate().resize({ width: 1600, height: 900, fit: 'cover' }).jpeg({ quality: 85 }).toFile(dest);
}

let ok = 0;
let fail = 0;
for (const [file, sources] of Object.entries(TARGETS)) {
  process.stdout.write(`${file} … `);
  let done = false;
  for (const src of sources) {
    try {
      const url = src.commons ? await commonsOriginal(src.commons) : await wikiOriginal(src.lang, src.title);
      if (!url) continue;
      await saveJpeg(url, path.join(imagesDir, file));
      console.log('OK');
      ok += 1;
      done = true;
      break;
    } catch (err) {
      process.stdout.write(`(${err.message}) `);
    }
    await sleep(400);
  }
  if (!done) {
    console.log('SIN MEJORA');
    fail += 1;
  }
  await sleep(350);
}
console.log(`Reemplazadas ${ok}. Sin mejora: ${fail}.`);
if (fail) process.exitCode = 1;
