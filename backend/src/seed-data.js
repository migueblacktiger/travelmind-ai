import { ObjectId, Int32, Double } from 'mongodb';

export function vector(dim, seed = 1) {
  return Array.from({ length: dim }, (_, i) => new Double(Math.sin(seed * (i + 1) * 0.013)));
}

function oid(hex) {
  return new ObjectId(hex);
}

export const ids = {
  cocora: oid('64a000000000000000000001'),
  cartagena: oid('64a000000000000000000002'),
  tayrona: oid('64a000000000000000000003'),
  tatacoa: oid('64a000000000000000000004'),
  salento: oid('64a000000000000000000005'),
  cano: oid('64a000000000000000000006'),
  imgCocora: oid('64a000000000000000000101'),
  imgCartagena: oid('64a000000000000000000102'),
  imgTayrona: oid('64a000000000000000000103'),
  imgTatacoa: oid('64a000000000000000000104'),
  imgSalento: oid('64a000000000000000000105'),
  imgCano: oid('64a000000000000000000106'),
  ana: oid('64a000000000000000000201')
};

const now = new Date('2024-08-12T12:00:00.000Z');

export function buildSeed() {
  const documentos = [
    {
      _id: ids.cocora,
      titulo: 'Valle del Cocora',
      idioma: 'es',
      fecha: new Date('2024-03-18'),
      fuente: 'Guía TravelMind · Quindío',
      contenido_texto: 'El Valle del Cocora, en el Quindío, es uno de los paisajes más reconocibles de Colombia. Allí crece la palma de cera, árbol nacional que puede superar los 60 metros. Los senderos combinan bosque de niebla, fincas lecheras y miradores sobre las montañas del Eje Cafetero. Un recorrido típico dura entre cuatro y seis horas; se recomienda salir temprano, llevar impermeable y pagar el ingreso a los predios privados. Desde Salento se llega en jeep Willys. El destino funciona muy bien en una escapada de uno o dos días, especialmente entre semana para evitar aglomeraciones.',
      imagenes: [ids.imgCocora],
      metadatos: {
        autor: 'Equipo TravelMind',
        categoria: 'Naturaleza',
        etiquetas: ['palma de cera', 'senderismo', 'eje cafetero'],
        region: 'Quindío · Región Andina',
        duracion: '1–2 días',
        etiqueta: 'Imperdible',
        emoji: '🌿',
        resumen: 'Camina entre palmas de cera gigantes y montañas cubiertas de niebla.',
        en_catalogo: true,
        id_catalogo: new Int32(1)
      }
    },
    {
      _id: ids.cartagena,
      titulo: 'Cartagena de Indias',
      idioma: 'es',
      fecha: new Date('2024-05-02'),
      fuente: 'Guía TravelMind · Caribe',
      contenido_texto: 'Cartagena de Indias concentra historia colonial, gastronomía caribeña y vida urbana junto al mar. El centro amurallado, Getsemaní y el barrio San Diego permiten recorrer balcones floridos, plazas y murallas al atardecer. Quienes buscan playa combinan la ciudad con Islas del Rosario o Barú. El clima es cálido todo el año; la temporada de lluvias suele concentrarse entre abril y noviembre. Dos o tres días alcanzan para el casco histórico, una salida en lancha y una noche de música en Getsemaní. Conviene reservar con anticipación en temporada alta y moverse a pie o en taxi dentro del centro.',
      imagenes: [ids.imgCartagena],
      metadatos: {
        autor: 'Equipo TravelMind',
        categoria: 'Cultura',
        etiquetas: ['colonial', 'caribe', 'gastronomía'],
        region: 'Bolívar · Caribe',
        duracion: '2–3 días',
        etiqueta: 'Favorito',
        emoji: '🏛️',
        resumen: 'Calles coloniales, balcones llenos de flores y atardeceres frente al mar.',
        en_catalogo: true,
        id_catalogo: new Int32(2)
      }
    },
    {
      _id: ids.tayrona,
      titulo: 'Parque Tayrona',
      idioma: 'es',
      fecha: new Date('2024-01-22'),
      fuente: 'Guía TravelMind · Magdalena',
      contenido_texto: 'El Parque Nacional Natural Tayrona une selva del Caribe, playas de aguas claras y territorio ancestral de comunidades indígenas. Los accesos más usados son El Zaino y Calabazo. Cabo San Juan, La Piscina y Arrecifes son puntos frecuentes de visita; el caminar puede tomar varias horas con humedad y desnivel. Hay cerramientos temporales por conservación y aforo limitado, así que se debe verificar el estado del parque antes de viajar. Es un destino de playa y naturaleza para dos días, con hospedaje en ecohabs, hamacas o pueblos cercanos como Santa Marta o Taganga.',
      imagenes: [ids.imgTayrona],
      metadatos: {
        autor: 'Equipo TravelMind',
        categoria: 'Playa',
        etiquetas: ['parque nacional', 'playa', 'senderos'],
        region: 'Magdalena · Caribe',
        duracion: '2 días',
        etiqueta: 'Naturaleza',
        emoji: '🏝️',
        resumen: 'Selva tropical, senderos naturales y playas de aguas cristalinas.',
        en_catalogo: true,
        id_catalogo: new Int32(3)
      }
    },
    {
      _id: ids.tatacoa,
      titulo: 'Desierto de la Tatacoa',
      idioma: 'es',
      fecha: new Date('2023-11-09'),
      fuente: 'Guía TravelMind · Huila',
      contenido_texto: 'El Desierto de la Tatacoa no es un desierto geográfico estricto, sino un bosque seco tropical con suelos rojos y grises. Queda cerca de Villavieja, en el Huila, y es famoso por la observación de estrellas gracias a su cielo despejado. Los senderos del Cuzco y Los Hoyos se recorren a pie o en plancton durante el día; de noche, los observatorios locales ofrecen explicaciones de astronomía. Conviene hidratarse, usar bloqueador y evitar las horas de mayor calor. Una visita de uno o dos días combina paisaje, fotografía y astronomía de divulgación.',
      imagenes: [ids.imgTatacoa],
      metadatos: {
        autor: 'Equipo TravelMind',
        categoria: 'Aventura',
        etiquetas: ['astronomía', 'bosque seco', 'senderos'],
        region: 'Huila · Región Andina',
        duracion: '1–2 días',
        etiqueta: 'Diferente',
        emoji: '🌵',
        resumen: 'Paisajes rojizos, senderos sorprendentes y un cielo ideal para observar estrellas.',
        en_catalogo: true,
        id_catalogo: new Int32(4)
      }
    },
    {
      _id: ids.salento,
      titulo: 'Salento y sus cafetales',
      idioma: 'es',
      fecha: new Date('2024-06-14'),
      fuente: 'Guía TravelMind · Eje Cafetero',
      contenido_texto: 'Salento es un pueblo colorido del Quindío, base habitual para visitar el Valle del Cocora y las fincas cafeteras. La calle Real concentra artesanías y miradores; desde el pueblo se organizan tours de café de origen que explican siembra, beneficio y cata. El Eje Cafetero es adecuado para un plan de dos o tres días con presupuesto moderado si se usa transporte terrestre y se viaja entre semana. El clima es templado y húmedo: chaqueta impermeable y calzado cómodo son imprescindibles. Combinar Salento, una finca y Cocora es la ruta más frecuente para quienes buscan cultura local y paisaje.',
      imagenes: [ids.imgSalento],
      metadatos: {
        autor: 'Equipo TravelMind',
        categoria: 'Cultura',
        etiquetas: ['café', 'pueblo', 'eje cafetero'],
        region: 'Quindío · Eje Cafetero',
        duracion: '2 días',
        etiqueta: 'Sabor local',
        emoji: '☕',
        resumen: 'Pueblos coloridos, café de origen y paisajes verdes que invitan a bajar el ritmo.',
        en_catalogo: true,
        id_catalogo: new Int32(5)
      }
    },
    {
      _id: ids.cano,
      titulo: 'Caño Cristales',
      idioma: 'es',
      fecha: new Date('2024-07-01'),
      fuente: 'Guía TravelMind · Meta',
      contenido_texto: 'Caño Cristales, en la Sierra de la Macarena (Meta), es un río de aguas transparentes con plantas acuáticas que en temporada tiñen el cauce de tonos rojos, amarillos y verdes. La visita está regulada: se requiere operador turístico autorizado, aforo y fechas específicas, normalmente entre junio y noviembre según lluvias y conservación. El viaje suele demandar tres días por los desplazamientos aéreos o terrestres hasta La Macarena y las caminatas hacia los caños. No se permite el uso de bloqueadores convencionales en el agua. Es un destino de naturaleza de alta demanda que debe planearse con reserva previa.',
      imagenes: [ids.imgCano],
      metadatos: {
        autor: 'Equipo TravelMind',
        categoria: 'Naturaleza',
        etiquetas: ['río', 'macarena', 'temporada'],
        region: 'Meta · Orinoquía',
        duracion: '3 días',
        etiqueta: 'Único',
        emoji: '💧',
        resumen: 'Un río extraordinario rodeado de formaciones rocosas y vida natural.',
        en_catalogo: true,
        id_catalogo: new Int32(6)
      }
    }
  ];

  const imagenes = [
    {
      _id: ids.imgCocora,
      doc_id: ids.cocora,
      ruta_archivo: 'https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?auto=format&fit=crop&w=1000&q=85',
      descripcion: 'Palmas de cera en el Valle del Cocora',
      etiquetas: ['cocora', 'palma'],
      embedding: vector(512, 1),
      modelo: 'clip-vit-base-patch32'
    },
    {
      _id: ids.imgCartagena,
      doc_id: ids.cartagena,
      ruta_archivo: 'https://images.unsplash.com/photo-1536098561742-ca998e48cbcc?auto=format&fit=crop&w=1000&q=85',
      descripcion: 'Centro histórico de Cartagena al atardecer',
      etiquetas: ['cartagena', 'murallas'],
      embedding: vector(512, 2),
      modelo: 'clip-vit-base-patch32'
    },
    {
      _id: ids.imgTayrona,
      doc_id: ids.tayrona,
      ruta_archivo: 'https://images.unsplash.com/photo-1519046904884-53103b34b206?auto=format&fit=crop&w=1000&q=85',
      descripcion: 'Playa del Parque Tayrona',
      etiquetas: ['tayrona', 'playa'],
      embedding: vector(512, 3),
      modelo: 'clip-vit-base-patch32'
    },
    {
      _id: ids.imgTatacoa,
      doc_id: ids.tatacoa,
      ruta_archivo: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?auto=format&fit=crop&w=1000&q=85',
      descripcion: 'Suelos rojizos de la Tatacoa',
      etiquetas: ['tatacoa', 'desierto'],
      embedding: vector(512, 4),
      modelo: 'clip-vit-base-patch32'
    },
    {
      _id: ids.imgSalento,
      doc_id: ids.salento,
      ruta_archivo: 'https://images.unsplash.com/photo-1445116572660-236099ec97a0?auto=format&fit=crop&w=1000&q=85',
      descripcion: 'Cafetales cerca de Salento',
      etiquetas: ['salento', 'café'],
      embedding: vector(512, 5),
      modelo: 'clip-vit-base-patch32'
    },
    {
      _id: ids.imgCano,
      doc_id: ids.cano,
      ruta_archivo: 'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1000&q=85',
      descripcion: 'Caño de aguas claras en la Macarena',
      etiquetas: ['caño cristales', 'macarena'],
      embedding: vector(512, 6),
      modelo: 'clip-vit-base-patch32'
    }
  ];

  const chunks = documentos.flatMap((doc, docIndex) => {
    const oraciones = doc.contenido_texto.split(/(?<=\.)\s+/).filter(Boolean);
    const grupos = [];
    for (let i = 0; i < oraciones.length; i += 4) {
      grupos.push(oraciones.slice(i, i + 5).join(' '));
    }
    return grupos.map((texto, chunkIndex) => ({
      doc_id: doc._id,
      chunk_index: new Int32(chunkIndex),
      estrategia_chunking: 'sentence-aware',
      chunk_texto: texto,
      embedding: vector(384, docIndex + 1 + chunkIndex * 0.3),
      modelo: 'all-MiniLM-L6-v2',
      idioma: 'es',
      fecha: doc.fecha,
      fecha_ingesta: now
    }));
  });

  const usuarios = [
    {
      _id: ids.ana,
      nombre: 'Ana Viajera',
      correo: 'ana@travelmind.test',
      idioma: 'es',
      historial_consultas: [
        {
          pregunta: '¿Qué puedo hacer en el Eje Cafetero en 3 días?',
          fecha: new Date('2024-09-01T15:00:00.000Z'),
          endpoint: '/rag',
          filtros: { idioma: 'es' }
        }
      ]
    }
  ];

  const consultas = [
    {
      usuario_id: ids.ana,
      pregunta: '¿Qué puedo hacer en el Eje Cafetero en 3 días?',
      endpoint: '/rag',
      idioma: 'es',
      fecha: new Date('2024-09-01T15:00:00.000Z'),
      resultados: new Int32(2),
      filtros: { idioma: 'es' }
    }
  ];

  return { documentos, imagenes, chunks, usuarios, consultas };
}
