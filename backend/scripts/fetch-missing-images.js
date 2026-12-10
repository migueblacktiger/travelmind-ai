/**
 * Descarga fotos de Wikimedia/Wikipedia para destinos sin imagen y actualiza
 * data/dataset/imagenes.json + documentos.json.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docsPath = path.join(backendDir, 'data', 'dataset', 'documentos.json');
const imgsPath = path.join(backendDir, 'data', 'dataset', 'imagenes.json');
const imagesDir = path.join(backendDir, 'data', 'images');
const UA = 'TravelMindAI/1.0 (proyecto académico; https://github.com)';
const WIKI = (lang) => `https://${lang}.wikipedia.org/w/api.php`;
const COMMONS = 'https://commons.wikimedia.org/w/api.php';

const WIKI_TITLES = {
  'lago-calima': [{ lang: 'es', title: 'Embalse de Calima' }],
  'san-cipriano': [{ lang: 'es', title: 'San Cipriano (Valle del Cauca)' }, { lang: 'es', title: 'San Cipriano' }],
  'buenaventura-y-bah-a-m-laga': [{ lang: 'es', title: 'Bahía Málaga' }, { lang: 'es', title: 'Buenaventura (Valle del Cauca)' }],
  'isla-gorgona': [{ lang: 'es', title: 'Isla Gorgona' }],
  'popay-n-semana-santa-y-cocina-tradicional': [{ lang: 'es', title: 'Popayán' }, { lang: 'es', title: 'Semana Santa de Popayán' }],
  'tumaco-y-playas-del-pac-fico-nari-ense': [{ lang: 'es', title: 'Tumaco' }],
  'laguna-de-la-cocha': [{ lang: 'es', title: 'Laguna de la Cocha' }],
  'santuario-de-las-lajas': [{ lang: 'es', title: 'Santuario de Las Lajas' }],
  'cabo-de-la-vela': [{ lang: 'es', title: 'Cabo de la Vela' }],
  'punta-gallinas': [{ lang: 'es', title: 'Punta Gallinas' }],
  'palomino': [{ lang: 'es', title: 'Palomino (La Guajira)' }, { lang: 'es', title: 'Palomino' }],
  'centro-hist-rico-de-santa-marta': [{ lang: 'es', title: 'Santa Marta' }, { lang: 'es', title: 'Catedral Basílica de Santa Marta' }],
  'parque-tayrona-playas-y-minca': [{ lang: 'es', title: 'Parque nacional natural Tayrona' }, { lang: 'es', title: 'Minca' }],
  'ciudad-perdida': [{ lang: 'es', title: 'Ciudad Perdida' }],
  'pueblos-palaf-ticos-de-la-ci-naga-grande': [{ lang: 'es', title: 'Ciénaga Grande de Santa Marta' }, { lang: 'es', title: 'Nueva Venecia' }],
  'isla-m-cura-y-archipi-lago-de-san-bernardo': [{ lang: 'es', title: 'Archipiélago de San Bernardo' }, { lang: 'es', title: 'Isla Múcura' }],
  'salto-del-sereno-colos': [{ lang: 'es', title: 'Colosó' }, { lang: 'es', title: 'Sucre (Colombia)' }],
  'cartagena-de-indias': [{ lang: 'es', title: 'Cartagena de Indias' }],
  'islas-del-rosario': [{ lang: 'es', title: 'Islas del Rosario' }],
  'mompox': [{ lang: 'es', title: 'Santa Cruz de Mompox' }],
  'barranquilla-y-el-gran-malec-n': [{ lang: 'es', title: 'Barranquilla' }, { lang: 'es', title: 'Gran Malecón del Río' }],
  'santa-cruz-de-lorica': [{ lang: 'es', title: 'Santa Cruz de Lorica' }],
  'ci-naga-de-ayapel': [{ lang: 'es', title: 'Ciénaga de Ayapel' }, { lang: 'es', title: 'Ayapel' }],
  'san-andr-s-y-johnny-cay': [{ lang: 'es', title: 'San Andrés (isla)' }, { lang: 'es', title: 'Johnny Cay' }],
  'providencia-y-santa-catalina': [{ lang: 'es', title: 'Isla de Providencia' }],
  'parque-nacional-natural-old-providence-mcbean-lagoon': [{ lang: 'es', title: 'Parque nacional natural Old Providence McBean Lagoon' }, { lang: 'en', title: 'Old Providence McBean Lagoon National Natural Park' }],
  'nuqu': [{ lang: 'es', title: 'Nuquí' }],
  'bah-a-solano-y-el-valle': [{ lang: 'es', title: 'Bahía Solano' }],
  'capurgan-y-sapzurro': [{ lang: 'es', title: 'Capurganá' }, { lang: 'es', title: 'Sapzurro' }],
  'parque-nacional-natural-utr-a': [{ lang: 'es', title: 'Parque nacional natural Ensenada de Utría' }],
  'english-guide-malpelo-island': [{ lang: 'en', title: 'Malpelo Island' }, { lang: 'es', title: 'Isla Malpelo' }],
  'english-guide-serran-a-de-chiribiquete': [{ lang: 'en', title: 'Chiribiquete National Park' }, { lang: 'es', title: 'Parque nacional natural Sierra de Chiribiquete' }],
  'english-guide-macuira-national-natural-park': [{ lang: 'en', title: 'Macuira National Natural Park' }, { lang: 'es', title: 'Parque nacional natural Macuira' }],
  'english-guide-utr-a-inlet': [{ lang: 'en', title: 'Utría National Natural Park' }, { lang: 'es', title: 'Parque nacional natural Ensenada de Utría' }],
  'english-guide-los-kat-os-national-natural-park': [{ lang: 'en', title: 'Los Katíos National Park' }, { lang: 'es', title: 'Parque nacional natural Los Katíos' }],
  'english-guide-san-basilio-de-palenque': [{ lang: 'en', title: 'San Basilio de Palenque' }, { lang: 'es', title: 'San Basilio de Palenque' }],
  'english-guide-p-ramo-de-santurb-n': [{ lang: 'es', title: 'Páramo de Santurbán' }, { lang: 'en', title: 'Santurbán' }],
  'english-guide-p-ramo-de-las-hermosas': [{ lang: 'es', title: 'Parque nacional natural Las Hermosas' }, { lang: 'en', title: 'Las Hermosas National Natural Park' }],
  'english-guide-laguna-de-sonso': [{ lang: 'es', title: 'Laguna de Sonso' }],
  'english-guide-timbiqu-river-communities': [{ lang: 'es', title: 'Timbiquí' }],
  'english-guide-ci-naga-de-zapatosa': [{ lang: 'es', title: 'Ciénaga de Zapatosa' }],
  'english-guide-bah-a-portete': [{ lang: 'es', title: 'Bahía Portete' }, { lang: 'en', title: 'Bahía Portete' }],
  'english-guide-cerro-tusa': [{ lang: 'es', title: 'Cerro Tusa' }],
  'english-guide-la-playa-de-bel-n-and-los-estoraques': [{ lang: 'es', title: 'Área natural única Los Estoraques' }, { lang: 'es', title: 'La Playa de Belén' }],
  'english-guide-ci-naga-de-mallorqu-n': [{ lang: 'es', title: 'Ciénaga de Mallorquín' }],
  'english-guide-bah-a-de-cispat': [{ lang: 'es', title: 'Bahía de Cispatá' }, { lang: 'es', title: 'San Antero' }],
  'english-guide-p-ramo-de-frontino': [{ lang: 'es', title: 'Páramo de Frontino' }],
  'english-guide-suesca-climbing-cliffs': [{ lang: 'es', title: 'Suesca' }],
  'english-guide-old-providence-mcbean-lagoon': [{ lang: 'en', title: 'Old Providence McBean Lagoon National Natural Park' }, { lang: 'es', title: 'Isla de Providencia' }],
  'english-guide-r-o-atrato-and-quibd': [{ lang: 'es', title: 'Quibdó' }, { lang: 'es', title: 'Río Atrato' }]
};

const COMMONS_QUERIES = {
  'lago-calima': 'Embalse Calima Colombia',
  'san-cipriano': 'San Cipriano Valle Colombia',
  'buenaventura-y-bah-a-m-laga': 'Bahía Málaga Colombia',
  'isla-gorgona': 'Gorgona Island Colombia',
  'popay-n-semana-santa-y-cocina-tradicional': 'Popayán Colombia centro histórico',
  'tumaco-y-playas-del-pac-fico-nari-ense': 'Tumaco Nariño playa',
  'laguna-de-la-cocha': 'Laguna de la Cocha Nariño',
  'santuario-de-las-lajas': 'Santuario de Las Lajas Ipiales',
  'cabo-de-la-vela': 'Cabo de la Vela Guajira',
  'punta-gallinas': 'Punta Gallinas dunas',
  'palomino': 'Palomino La Guajira playa',
  'centro-hist-rico-de-santa-marta': 'Santa Marta catedral Colombia',
  'parque-tayrona-playas-y-minca': 'Parque Tayrona Cabo San Juan',
  'ciudad-perdida': 'Ciudad Perdida Sierra Nevada',
  'pueblos-palaf-ticos-de-la-ci-naga-grande': 'Ciénaga Grande Santa Marta palafitos',
  'isla-m-cura-y-archipi-lago-de-san-bernardo': 'Islas San Bernardo Colombia',
  'salto-del-sereno-colos': 'Sucre Colombia paisaje',
  'cartagena-de-indias': 'Cartagena Colombia murallas',
  'islas-del-rosario': 'Islas del Rosario Cartagena',
  'mompox': 'Mompox Colombia',
  'barranquilla-y-el-gran-malec-n': 'Barranquilla Colombia río Magdalena',
  'santa-cruz-de-lorica': 'Lorica Córdoba Colombia',
  'ci-naga-de-ayapel': 'Ayapel Córdoba Colombia',
  'san-andr-s-y-johnny-cay': 'San Andrés Island Colombia',
  'providencia-y-santa-catalina': 'Providencia Island Colombia',
  'parque-nacional-natural-old-providence-mcbean-lagoon': 'Providencia Crab Cay',
  'nuqu': 'Nuquí Chocó Colombia',
  'bah-a-solano-y-el-valle': 'Bahía Solano Chocó',
  'capurgan-y-sapzurro': 'Capurganá Chocó',
  'parque-nacional-natural-utr-a': 'Ensenada de Utría',
  'english-guide-malpelo-island': 'Malpelo Island',
  'english-guide-serran-a-de-chiribiquete': 'Chiribiquete',
  'english-guide-macuira-national-natural-park': 'Serranía de Macuira',
  'english-guide-utr-a-inlet': 'Ensenada de Utría',
  'english-guide-los-kat-os-national-natural-park': 'Los Katíos',
  'english-guide-san-basilio-de-palenque': 'San Basilio de Palenque',
  'english-guide-p-ramo-de-santurb-n': 'Páramo de Santurbán',
  'english-guide-p-ramo-de-las-hermosas': 'Páramo Las Hermosas Colombia',
  'english-guide-laguna-de-sonso': 'Laguna de Sonso Buga',
  'english-guide-timbiqu-river-communities': 'Timbiquí Cauca',
  'english-guide-ci-naga-de-zapatosa': 'Ciénaga de Zapatosa',
  'english-guide-bah-a-portete': 'Bahía Portete Guajira',
  'english-guide-cerro-tusa': 'Cerro Tusa Antioquia',
  'english-guide-la-playa-de-bel-n-and-los-estoraques': 'Los Estoraques Norte de Santander',
  'english-guide-ci-naga-de-mallorqu-n': 'Ciénaga de Mallorquín Barranquilla',
  'english-guide-bah-a-de-cispat': 'Bahía Cispatá Córdoba',
  'english-guide-p-ramo-de-frontino': 'Páramo de Frontino',
  'english-guide-suesca-climbing-cliffs': 'Suesca Cundinamarca rocas',
  'english-guide-old-providence-mcbean-lagoon': 'Crab Cay Providencia',
  'english-guide-r-o-atrato-and-quibd': 'Quibdó Chocó'
};

async function api(url, params) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${u}`);
  return res.json();
}

function firstImageFromPages(data) {
  const pages = data?.query?.pages || {};
  for (const page of Object.values(pages)) {
    const src = page?.original?.source || page?.thumbnail?.source;
    if (src && !/wiki\.png|map|flag|coat|logo|icon/i.test(src)) {
      return { url: src, title: page.title };
    }
  }
  return null;
}

async function wikiImage(lang, title) {
  const data = await api(WIKI(lang), {
    action: 'query', format: 'json', prop: 'pageimages', piprop: 'original', pithumbsize: '1280', titles: title
  });
  return firstImageFromPages(data);
}

async function commonsImage(query) {
  const search = await api(COMMONS, {
    action: 'query', format: 'json', list: 'search', srnamespace: '6', srlimit: '8', srsearch: query
  });
  const hits = search?.query?.search || [];
  for (const hit of hits) {
    if (/map|flag|coat|logo|icon|svg/i.test(hit.title)) continue;
    const data = await api(COMMONS, {
      action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url|mime|size', titles: hit.title
    });
    const pages = Object.values(data?.query?.pages || {});
    const info = pages[0]?.imageinfo?.[0];
    if (!info?.url) continue;
    if (!/^image\/(jpeg|png|webp)/i.test(info.mime || '')) continue;
    if ((info.size || 0) > 12 * 1024 * 1024) continue;
    return { url: info.url, title: hit.title };
  }
  return null;
}

async function downloadJpeg(url, dest) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`descarga ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await sharp(buf).rotate().resize({ width: 1600, height: 900, fit: 'cover' }).jpeg({ quality: 82 }).toFile(dest);
}

function oid() {
  return crypto.randomBytes(12).toString('hex');
}

function etiquetas(doc) {
  const [dep, macro] = String(doc.metadatos.region || '').split(' · ').map((s) => s.trim().toLowerCase());
  return [doc.slug, String(doc.metadatos.categoria || '').toLowerCase(), dep, macro].filter(Boolean);
}

function descripcion(doc) {
  const nombre = doc.titulo.replace(/^English guide:\s*/i, '');
  return `Fotografía editorial de ${nombre}; representa ${doc.metadatos.resumen}`;
}

async function findSource(slug) {
  for (const cand of (WIKI_TITLES[slug] || [])) {
    try {
      const hit = await wikiImage(cand.lang, cand.title);
      if (hit) return { ...hit, via: `wikipedia:${cand.lang}:${cand.title}` };
    } catch (err) {
      console.warn(`  wiki ${cand.lang}:${cand.title}: ${err.message}`);
    }
  }
  try {
    const hit = await commonsImage(COMMONS_QUERIES[slug] || slug);
    if (hit) return { ...hit, via: `commons:${COMMONS_QUERIES[slug]}` };
  } catch (err) {
    console.warn(`  commons ${slug}: ${err.message}`);
  }
  return null;
}

const docs = JSON.parse(await fs.readFile(docsPath, 'utf8'));
const imgs = JSON.parse(await fs.readFile(imgsPath, 'utf8'));
const have = new Set(imgs.map((i) => i.doc_slug));
const missing = docs.filter((d) => !have.has(d.slug));
await fs.mkdir(imagesDir, { recursive: true });

const added = [];
const failed = [];

for (const doc of missing) {
  const destRel = `images/${doc.slug}.jpg`;
  const dest = path.join(backendDir, 'data', destRel);
  process.stdout.write(`${doc.slug} … `);
  const src = await findSource(doc.slug);
  if (!src) {
    console.log('SIN FUENTE');
    failed.push(doc.slug);
    continue;
  }
  try {
    await downloadJpeg(src.url, dest);
    const id = oid();
    const record = {
      _id: id,
      doc_slug: doc.slug,
      ruta_archivo: destRel,
      url_original: src.url,
      url_referencia: 'https://colombiavisible.com/100-destinos/',
      descripcion: descripcion(doc).slice(0, 400),
      etiquetas: etiquetas(doc),
      fuente: `Wikimedia/Wikipedia · ${src.via}`,
      licencia: 'CC BY-SA / dominio público (Wikimedia)',
      modelo_embedding: null
    };
    imgs.push(record);
    doc.imagenes = [id];
    added.push({ slug: doc.slug, via: src.via });
    console.log(`OK (${src.via})`);
  } catch (err) {
    console.log(`ERROR ${err.message}`);
    failed.push(doc.slug);
  }
}

await fs.writeFile(imgsPath, JSON.stringify(imgs, null, 2) + '\n');
await fs.writeFile(docsPath, JSON.stringify(docs, null, 2) + '\n');
console.log(`\nGuardadas ${added.length}/50. Fallidas: ${failed.length ? failed.join(', ') : 'ninguna'}`);
if (failed.length) process.exitCode = 1;
