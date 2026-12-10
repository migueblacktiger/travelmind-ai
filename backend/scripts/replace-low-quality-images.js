/**
 * Sustituye cliparts/mapas por fotos (Wikipedia REST + Wikimedia Special:FilePath).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imgsPath = path.join(backendDir, 'data', 'dataset', 'imagenes.json');
const UA = 'TravelMindAI/1.0 (proyecto académico; contacto local)';
const BAD = /map|locator|flag|coat|logo|icon|svg|diagram|escudo|orthographic|blank/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TARGETS = {
  'ca-n-del-combeima': { lang: 'es', titles: ['Cañón del Combeima', 'Ibagué'], files: ['Nevado del Tolima desde Ibagué.jpg'] },
  'popay-n': { lang: 'es', titles: ['Popayán'], files: ['Catedral de Popayán.jpg', 'Popayan centro.jpg'] },
  'tierradentro': { lang: 'es', titles: ['Parque Arqueológico Nacional de Tierradentro', 'Tierradentro'], files: [] },
  'aguadas': { lang: 'es', titles: ['Aguadas'], files: [] },
  'ca-n-del-chicamocha': { lang: 'es', titles: ['Cañón del Chicamocha'], files: ['Cañón del Chicamocha.jpg'] },
  'jeric': { lang: 'es', titles: ['Jericó (Antioquia)'], files: [] },
  'manizales-y-su-centro-hist-rico': { lang: 'es', titles: ['Manizales'], files: ['Catedral Basílica de Manizales.jpg'] },
  'gir-n': { lang: 'es', titles: ['Girón (Santander)'], files: [] },
  'serran-a-de-morroco': { lang: 'es', titles: ['Caño Cristales', 'Serranía de La Macarena'], files: ['Caño Cristales.jpg'] },
  'santa-fe-de-antioquia': { lang: 'es', titles: ['Santa Fe de Antioquia'], files: ['Puente de Occidente.jpg'] },
  'parque-nacional-del-chicamocha-y-mesa-de-los-santos': { lang: 'es', titles: ['Parque Nacional del Chicamocha'], files: [] },
  'cali-y-el-barrio-san-antonio': { lang: 'es', titles: ['Cali'], files: ['Iglesia de San Antonio, Cali.jpg'] },
  'villa-de-leyva': { lang: 'es', titles: ['Villa de Leyva'], files: ['Plaza Mayor de Villa de Leyva.jpg'] },
  'barichara': { lang: 'es', titles: ['Barichara'], files: ['Barichara.jpg'] },
  'r-o-claro': { lang: 'es', titles: ['Río Claro'], files: [] },
  'termales-del-ruiz': { lang: 'es', titles: ['Nevado del Ruiz'], files: ['Nevado del Ruiz.jpg'] },
  'finca-trankilandia': { lang: 'es', titles: ['Paisaje Cultural Cafetero', 'Salento'], files: ['Valle de Cocora.jpg', 'Salento Quindío.jpg'] },
  'estrella-fluvial-del-oriente': { lang: 'es', titles: ['Cerros de Mavecure', 'Inírida'], files: ['Cerros de Mavecure.jpg'] },
  'parque-jaime-duque': { lang: 'es', titles: ['Parque Jaime Duque'], files: [] },
  'nevado-del-tolima': { lang: 'es', titles: ['Nevado del Tolima'], files: ['Nevado del Tolima.jpg'] },
  'valle-de-sibundoy': { lang: 'es', titles: ['Sibundoy'], files: [] },
  'purac-y-termales-de-coconuco': { lang: 'es', titles: ['Volcán Puracé', 'Puracé'], files: [] },
  'english-guide-bah-a-portete': { lang: 'es', titles: ['Punta Gallinas', 'Cabo de la Vela'], files: ['Punta Gallinas.jpg'] },
  'english-guide-los-kat-os-national-natural-park': { lang: 'es', titles: ['Parque nacional natural Los Katíos', 'Río Atrato'], files: [] },
  'isla-gorgona': { lang: 'es', titles: ['Isla Gorgona'], files: [] },
  'english-guide-macuira-national-natural-park': { lang: 'es', titles: ['Serranía de Macuira', 'Alta Guajira'], files: [] },
  'salto-del-sereno-colos': { lang: 'es', titles: ['Salto del Tequendama', 'Cascada La Chorrera'], files: ['Salto de Tequendama.jpg'] }
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (res.status === 429) throw Object.assign(new Error('429'), { retry: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function restSummary(lang, title) {
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const data = await fetchJson(url);
  const src = data.originalimage?.source || data.thumbnail?.source;
  if (!src || BAD.test(src) || BAD.test(data.title || '')) return null;
  return { url: src, via: `rest:${lang}:${title}` };
}

async function filePath(name) {
  const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name)}?width=1920`;
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) return null;
  const mime = res.headers.get('content-type') || '';
  if (!mime.startsWith('image/')) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 40_000) return null;
  return { buf, url: res.url, via: `filepath:${name}` };
}

async function saveBuf(buf, dest) {
  const meta = await sharp(buf).metadata();
  if ((meta.width || 0) < 500) throw new Error(`ancho ${meta.width}`);
  await sharp(buf).rotate().resize({ width: 1600, height: 900, fit: 'cover' }).jpeg({ quality: 85 }).toFile(dest);
}

async function downloadUrl(url, dest) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  await saveBuf(Buffer.from(await res.arrayBuffer()), dest);
}

const imgs = JSON.parse(await fs.readFile(imgsPath, 'utf8'));
const bySlug = new Map(imgs.map((i) => [i.doc_slug, i]));
const ok = [];
const failed = [];

for (const [slug, cfg] of Object.entries(TARGETS)) {
  const rec = bySlug.get(slug);
  if (!rec) { failed.push(slug); continue; }
  process.stdout.write(`${slug} … `);
  let src = null;
  try {
    for (const file of cfg.files || []) {
      src = await filePath(file);
      if (src) break;
      await sleep(800);
    }
    if (!src) {
      for (const title of cfg.titles) {
        try {
          const hit = await restSummary(cfg.lang, title);
          if (hit) { src = hit; break; }
        } catch (err) {
          if (err.retry) {
            console.log('429, esperando 20s');
            await sleep(20000);
            try {
              const hit = await restSummary(cfg.lang, title);
              if (hit) { src = hit; break; }
            } catch { /* sigue */ }
          }
        }
        await sleep(1200);
      }
    }
    if (!src) { console.log('SIN FUENTE'); failed.push(slug); continue; }
    const dest = path.join(backendDir, 'data', rec.ruta_archivo);
    if (src.buf) await saveBuf(src.buf, dest);
    else await downloadUrl(src.url, dest);
    rec.url_original = (src.url || '').split('?')[0];
    rec.fuente = `Wikimedia/Wikipedia · ${src.via}`;
    rec.licencia = 'CC BY-SA / dominio público (Wikimedia)';
    rec.descripcion = rec.descripcion.replace(/^Ilustración editorial original/, 'Fotografía editorial');
    console.log(`OK (${src.via})`);
    ok.push(slug);
  } catch (err) {
    console.log(`ERROR ${err.message}`);
    failed.push(slug);
  }
  await sleep(1500);
}

await fs.writeFile(imgsPath, JSON.stringify(imgs, null, 2) + '\n');
console.log(`\nReemplazadas ${ok.length}. Fallidas: ${failed.length ? failed.join(', ') : 'ninguna'}`);
if (failed.length) process.exitCode = 1;
