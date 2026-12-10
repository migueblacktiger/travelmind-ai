# Experimento de chunking: exp-optimizacion

Fecha: 2026-12-10T04:10:46.162Z · k = 6 · LLM: openai/gpt-oss-20b · embeddings: Xenova/all-MiniLM-L6-v2

## 1. Chunks generados por estrategia

| Métrica | fixed-size | sentence-aware | semantic |
|---|---|---|---|
| Nº de chunks | 291 | 394 | 680 |
| Chunks por documento | 2.91 | 3.94 | 6.8 |
| Longitud media (caracteres) | 781.3 | 643.5 | 303.9 |
| Desviación (caracteres) | 203.9 | 130.3 | 76.7 |
| Máximo (caracteres) | 1338 | 852 | 543 |
| Tokens medios | 234.3 | 192.8 | 91.1 |
| Desviación (tokens) | 45.1 | 49.2 | 29.4 |
| Máximo (tokens) | 256 | 256 | 187 |
| % que no termina en fin de oración | 64.3 % | 0 % | 0 % |
| % que empieza en minúscula (a mitad de frase) | 59.5 % | 0 % | 0 % |

## 2. Recuperación y generación (10 consultas)

| Métrica | fixed-size | sentence-aware | semantic |
|---|---|---|---|
| Score medio del primer resultado | 1.01 | 0.98 | 0.97 |
| Consultas con un documento esperado entre los k chunks | 90 % | 90 % | 80 % |
| Consultas multi-documento bien cubiertas | 90 % | 90 % | 70 % |
| Cobertura de palabras clave en el contexto | 1 | 0.94 | 0.78 |
| Cobertura de palabras clave en la respuesta | 0.75 | 0.78 | 0.5 |
| Tiempo medio del LLM (ms) | 4282.9 | 8948.9 | 5139.2 |
| Tiempo medio total (ms) | 4726.9 | 9316.3 | 5530 |
| Consulta trampa superada (no inventa) | sí | sí | sí |
| Calidad percibida media (1–5) | — | — | — |

## 3. Tabla 10 × 3: calidad percibida (1–5) · acierto de documento · cobertura de palabras clave

| Consulta | fixed-size | sentence-aware | semantic |
|---|---|---|---|
| **Q01** (dato_puntual) | — · ✓ · 100 % | — · ✓ · 100 % | — · ✓ · 100 % |
| **Q02** (semantica_general) | — · ✓ · 100 % | — · ✓ · 100 % | — · ✓ · 100 % |
| **Q03** (varios_documentos) | — · ✓ · 100 % | — · ✓ · 100 % | — · ✓ · 100 % |
| **Q04** (comparacion) | — · ✓ · 100 % | — · ✓ · 100 % | — · ✓ · 100 % |
| **Q05** (recomendaciones_practicas) | — · ✓ · 100 % | — · ✓ · 100 % | — · ✓ · 0 % |
| **Q06** (restricciones) | — · ✓ · 100 % | — · ✓ · 100 % | — · ✓ · 100 % |
| **Q07** (temporal) | — · ✓ · 100 % (solo_recuperacion) | — · ✓ · 100 % | — · ✓ · 100 % |
| **Q08** (presupuesto) | — · ✓ · 100 % | — · ✓ · 100 % | — · ✗ · 50 % |
| **Q09** (ingles) | — · ✓ · 100 % | — · ✓ · 50 % | — · ✓ · 50 % |
| **Q10** (trampa) | — · ✗ · — | — · ✗ · — | — · ✗ · — |

## 4. Calidad percibida por criterio

_Aún no hay calificaciones humanas importadas (ver `docs/EXPERIMENTO_CHUNKING.md`)._

## 5. Conclusión (borrador generado con los datos de las tablas)

Criterio usado: métricas automáticas (acierto de documento y cobertura de palabras clave); faltan calificaciones humanas. Orden: fixed-size > sentence-aware > semantic. Estrategia propuesta para el dominio turístico: **fixed-size**.

- fixed-size produjo 291 chunks y 64.3 % de ellos no termina en fin de oración (59.5 % empieza a mitad de frase): corta ideas por el límite de tokens, no por el contenido.
- sentence-aware produjo 394 chunks de 643.5 caracteres de media (desv. 130.3) y solo 0 % termina sin cierre de oración: conserva frases completas, pero su límite de 5 oraciones no sigue los cambios de tema.
- semantic produjo 680 chunks de 303.9 caracteres de media (desv. 76.7): la desviación indica tamaños similares a sentence-aware, y requiere un embedding por oración durante la ingesta.
- fixed-size: acierto de documento 90 %, cobertura de palabras clave en el contexto 1, score del primer resultado 1.01, 4726.9 ms por consulta de media.
- sentence-aware: acierto de documento 90 %, cobertura de palabras clave en el contexto 0.94, score del primer resultado 0.98, 9316.3 ms por consulta de media.
- semantic: acierto de documento 80 %, cobertura de palabras clave en el contexto 0.78, score del primer resultado 0.97, 5530 ms por consulta de media.
- En la consulta trampa Q10 ninguna estrategia dio cifras inventadas según el detector automático (revisar manualmente la respuesta).

> Este borrador solo enumera cifras. Antes de entregarlo, explica *por qué* ocurrió cada diferencia (ver guía 9.5) usando las respuestas concretas de la sección 6 y la columna `chunks_ids` del CSV.

## 6. Respuestas y chunks recuperados

### Q01 · dato_puntual
**Pregunta:** ¿En qué año fue declarada santa la madre Laura y en qué pueblo de Antioquia nació?

**fixed-size** (rag, score 0.7839):

> La madre Laura, conocida como la “Madre Laura”, fue declarada santa por la Iglesia católica en el año **2013** y nació en el pueblo de **Jericó** (Antioquia) [2].

Chunks: [1] Jericó #2 (0.7839) · [2] Jericó #1 (0.7834) · [3] Salamina #2 (0.8884) · [4] Parque Tayrona, playas y Minca #2 (0.754) · [5] Parque Nacional Natural Utría #1 (0.7538) · [6] Monguí #2 (0.7852)

**sentence-aware** (rag, score 0.8086):

> La madre Laura, también conocida como Laura Montoya, fue declarada santa por la Iglesia católica en el año **2013** y nació en el pueblo de **Jericó** (Antioquia) [1].

Chunks: [1] Jericó #1 (0.8086) · [2] Jericó #3 (0.8049) · [3] Isla Gorgona #1 (0.7545) · [4] Salamina #3 (0.89) · [5] Parque Tayrona, playas y Minca #3 (0.7548) · [6] Parque Nacional Natural Utría #2 (0.7542)

**semantic** (rag, score 0.7939):

> La madre Laura fue declarada santa en 2013 y nació en el pueblo de Jericó, Antioquia. [2]

Chunks: [1] Salamina #6 (0.7939) · [2] Jericó #3 (0.8559) · [3] Parque Nacional Natural Utría #3 (0.7589) · [4] Santa Cruz de Lorica #1 (0.8953) · [5] Santa Fe de Antioquia #0 (0.8255) · [6] Ciudad Perdida #5 (0.8103)

### Q02 · semantica_general
**Pregunta:** ¿Qué destinos de Colombia son buenos para observar aves y fauna en humedales o manglares?

**fixed-size** (rag, score 0.8854):

> Los destinos colombianos que destacan por la observación de aves y fauna en humedales o manglares son:
> 
> 1. **Parque Nacional Natural Utría (Chocó – Pacífica)**  
>    - El parque cuenta con manglares que sirven de guardería a peces, moluscos y crustáceos.  
>    - Se pueden escuchar monos, aves y anfibios, especialmente al amanecer y al atardecer.  
>    - Se observan tortugas marinas, delfines, rayas y numerosos peces de arrecife.  
>    - Las comunidades emberá y afrodescendientes ofrecen alojamiento, comidas y recorridos culturales.  
>    [2]
> 
> 2. **Estrella Fluvial del Oriente (Guainía – Orinoquía)**  
>    - El río Atabapo, con aguas oscuras y teñidas por taninos, es un hábitat de diversas especies acuáticas y aves.  
>    - El entorno es valorado por biólogos y aficionados a la observación de aves.  
>    - Se debe respetar el territorio de comunidades indígenas que controlan muchos tramos del río.  
>    [4]

Chunks: [1] Parque Nacional Natural Los Nevados #0 (0.8854) · [2] Parque Nacional Natural Utría #1 (0.8146) · [3] Cañón del Combeima #2 (0.8102) · [4] Estrella Fluvial del Oriente #1 (0.8227) · [5] San Agustín #0 (0.8211) · [6] Nevado del Tolima #0 (0.8161)

**sentence-aware** (rag, score 0.8154):

> Los lugares del contexto que ofrecen buenas oportunidades para observar aves y fauna en humedales o zonas de agua son:
> 
> 1. **Isla Gorgona (Cauca · Pacífica)** – Sus bosques y aguas costeras albergan una gran variedad de aves, además de reptiles y mamíferos marinos como tortugas y rayas. Se destacan las caminatas guiadas y el snorkel en aguas tranquilas, donde se pueden ver aves y otras especies acuáticas [3].
> 
> 2. **Salto del Sereno, Colosó (Sucre · Caribe)** – El recorrido por el salto incluye charcos y pequeñas pozas de arroyo que, a pesar de las altas temperaturas, se mantienen frescos durante todo el año y permiten observar distintas variedades de flora y aves en un entorno de humedal [4].

Chunks: [1] Parque Nacional Natural Los Nevados #0 (0.8154) · [2] Parque Nacional Natural Los Nevados #1 (0.8864) · [3] Isla Gorgona #1 (0.81) · [4] Salto del Sereno, Colosó #1 (0.8192) · [5] Estrella Fluvial del Oriente #1 (0.8241) · [6] San Agustín #0 (0.8228)

**semantic** (rag, score 0.905):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Parque Nacional Natural Los Nevados #2 (0.905) · [2] Desierto de la Tatacoa #0 (0.8096) · [3] Parque Nacional Natural Old Providence McBean Lagoon #3 (0.845) · [4] Bahía Solano y El Valle #3 (0.7625) · [5] Buenaventura y bahía Málaga #2 (0.8177) · [6] Tumaco y playas del Pacífico nariñense #4 (0.7619)

### Q03 · varios_documentos
**Pregunta:** ¿Qué pueblos y ciudades del Eje Cafetero y Antioquia combinan café, arquitectura patrimonial y miradores?

**fixed-size** (rag, score 0.8106):

> Los lugares del Eje Cafetero y del suroeste de Antioquia que combinan café, arquitectura patrimonial y miradores son:
> 
> | Pueblo / Ciudad | Café | Arquitectura patrimonial | Miradores |
> |-----------------|------|--------------------------|-----------|
> | **Manizales** | Fincas cafeteras y cafés locales en el centro histórico | Plaza de Bolívar, catedral basílica neogótica y calles empinadas | Mirador de Chipre y cable aéreo que cruzan barrios | [1][2] |
> | **Jericó** | Café cultivado en la zona cafetera | Calles empinadas, casas con balcones de madera y catedral neogótica | No se menciona un mirador específico, pero la vista de la ciudad y el río Cauca es destacada | [4] |
> | **Jardín** | Café de montaña y fincas cafeteras | Plaza principal (parque El Libertador) y basílica de la Inmaculada Concepción | Mirador de Peñas Blancas, que ofrece vistas de Riosucio y Manizales | [5] |
> | **Salamina** | Café en la región cafetera | Casas patrimoniales construidas con tapia, calicanto y bahareque | No se menciona un mirador específico, pero la vista de las montañas desde la plaza es notable | [6] |
> 
> Estos destinos destacan por su oferta cafetera, su arquitectura histórica y la posibilidad de disfrutar de vistas panorámicas de la región.

Chunks: [1] Manizales y su centro histórico #0 (0.8106) · [2] Manizales y su centro histórico #2 (0.8242) · [3] Jardín #1 (0.8246) · [4] Jericó #0 (0.8471) · [5] Jardín #0 (0.8458) · [6] Salamina #1 (0.7535)

**sentence-aware** (rag, score 0.8139):

> Los lugares que, según el contexto, combinan **café, arquitectura patrimonial y miradores** son:
> 
> 1. **Manizales** – la ciudad se caracteriza por su arquitectura cafetera, su centro histórico con la catedral neogótica y cuenta con miradores que forman parte de su vida cotidiana [1][2].
> 2. **Jardín** – es un pueblo patrimonio de Colombia donde se cultiva café, su plaza y la basílica de la Inmaculada Concepción son ejemplos de arquitectura patrimonial, y el mirador de Peñas Blancas ofrece vistas de Riosucio y Manizales en días despejados [4][6].

Chunks: [1] Manizales y su centro histórico #0 (0.8139) · [2] Manizales y su centro histórico #3 (0.8421) · [3] Jericó #0 (0.8494) · [4] Jardín #1 (0.7542) · [5] Salamina #1 (0.7537) · [6] Jardín #0 (0.8362)

**semantic** (rag, score 0.8439):

> Los lugares del Eje Cafetero y Antioquia que combinan café, arquitectura patrimonial y miradores son:
> 
> 1. **Manizales** – Capital del departamento de Caldas, con su centro histórico y la catedral basílica, donde se puede probar café de origen local y disfrutar de vistas de las montañas. [1][2]  
> 2. **Jericó** – Pueblo antioqueño con calles empinadas y casas de balcones de madera, reconocido como patrimonio de Colombia y con miradores que ofrecen panorámicas de la zona cafetera. [3]  
> 3. **Salamina** – Pueblo caldense con calles inclinadas y casas patrimoniales construidas con tapia, calicanto y bahareque, que ofrece vistas de las montañas y un ambiente cafetalero. [6]  
> 4. **Jardín** – Pueblo antioqueño de la región cafetera, con su plaza principal y la basílica de la Inmaculada Concepción, donde se pueden disfrutar de cafés locales y miradores sobre la montaña. [5]

Chunks: [1] Manizales y su centro histórico #1 (0.8439) · [2] Manizales y su centro histórico #6 (0.8387) · [3] Jericó #0 (0.8682) · [4] Jardín #2 (0.7589) · [5] Jardín #0 (0.8643) · [6] Salamina #2 (0.7578)

### Q04 · comparacion
**Pregunta:** Compara los Termales del Ruiz con los termales de Coconuco: entorno, altitud y precauciones.

**fixed-size** (rag, score 1.2081):

> **Termales del Ruiz (Caldas · Andina)**  
> - **Entorno**: oasis tibio en el páramo, pozas de agua caliente que emergen entre rocas rojizas y mineralizadas, rodeado de aire helado a más de tres mil metros de altitud.  
> - **Altitud**: > 3 000 m.  
> - **Precauciones**: el volcán Nevado del Ruiz es activo; se vigila permanentemente y se informa la actividad mediante alertas. Se debe consultar el estado actual antes de visitar.  
> 
> **Termales de Coconuco (Cauca · Andina)**  
> - **Entorno**: baño termal después de caminar por una vía ascendente; el frío del páramo se mezcla con viento, niebla y lluvia repentina.  
> - **Altitud**: alta (exacta no especificada, pero comparable al páramo).  
> - **Precauciones**: se recomienda usar capas térmicas, cortavientos impermeable y calzado con buena suela; quienes tengan problemas cardíacos o de presión deben evitar el agua muy caliente.  
> 
> **Comparación**  
> - **Entorno**: ambos están en páramos con agua termal, pero los Ruiz presentan un contraste térmico marcado entre agua tibia y aire helado, mientras que Coconuco enfatiza la combinación de frío, viento y humedad.  
> - **Altitud**: ambos se encuentran a más de 3 000 m, aunque el texto de los Ruiz menciona explícitamente “más de tres mil metros”, mientras que el de Coconuco solo indica “alta montaña”.  
> - **Precauciones**: los Ruiz requieren atención a la actividad volcánica y a las alertas del Nevado del Ruiz; los Coconuco aconsejan equipamiento térmico y precaución para personas con problemas cardíacos o de presión.

Chunks: [1] Termales del Ruiz #0 (1.2081) · [2] Parque Nacional Natural Los Nevados #1 (0.8862) · [3] Puracé y termales de Coconuco #2 (0.7719) · [4] Parque Nacional Natural Los Nevados #0 (1.0069) · [5] Valle de Sibundoy #1 (0.786) · [6] Popayán #2 (0.7542)

**sentence-aware** (rag, score 1.2115):

> **Comparación entre los Termales del Ruiz y los termales de Coconuco**
> 
> | Aspecto | Termales del Ruiz | Termales de Coconuco |
> |---------|-------------------|----------------------|
> | **Entorno** | Situados en el páramo de la zona de los Nevados, a unos 40 km de Manizales, rodeados de rocas rojizas y mineralizadas. El aire es helado a más de 3 000 m de altitud. | Ubicados en la zona de Puracé, en la región andina del Cauca. El entorno combina páramo con clima de montaña, con viento, niebla y lluvia repentina. |
> | **Altitud** | Más de 3 000 m sobre el nivel del mar. | La altitud del cráter de Puracé varía, pero el ascenso al cráter suele superar los 4 000 m; los termales se encuentran a altitudes similares, por lo que también se experimenta mal de altura. |
> | **Precauciones** | • Consultar el estado del volcán y los accesos antes de ir. <br>• Dormir una noche en Manizales antes de subir. <br>• Beber agua, moverse despacio y regresar si aparecen dolor de cabeza, mareo o náuseas. | • Verificar el estado oficial del parque y las alertas del servicio geológico. <br>• Usar capas térmicas, cortavientos impermeable y calzado adecuado. <br>• Evitar el agua muy caliente si se tienen problemas cardíacos o de presión; descansar entre inmersiones. <br>• Madrugar para aprovechar el cielo despejado y usar los termales como cierre del día. |
> 
> **Resumen**  
> Ambos lugares ofrecen baños termales en entornos de páramo y a altitudes elevadas, lo que implica riesgo de mal de altura. Los Termales del Ruiz están más cerca de Manizales y se caracterizan por un contraste térmico marcado, mientras que los termales de Coconuco están en la zona de Puracé, donde el clima puede ser más variable con viento y lluvia. En cuanto a precauciones, ambos recomiendan consultar el estado del volcán y usar ropa adecuada, pero los termales de Coconuco añaden advertencias específicas sobre la temperatura del agua y la necesidad de descansar entre inmersiones.

Chunks: [1] Termales del Ruiz #0 (1.2115) · [2] Parque Nacional Natural Los Nevados #2 (1.0071) · [3] Parque Nacional Natural Los Nevados #1 (0.7726) · [4] Salto del Sereno, Colosó #1 (0.7843) · [5] Mompox #3 (0.7723) · [6] Puracé y termales de Coconuco #3 (0.7689)

**semantic** (rag, score 1.15):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Termales del Ruiz #0 (1.15) · [2] Termales del Ruiz #1 (0.8168) · [3] Parque Nacional Natural Los Nevados #4 (0.7987) · [4] Nevado del Tolima #0 (0.7794) · [5] Parque Nacional Natural Los Nevados #1 (0.7625) · [6] Valle de Sibundoy #2 (0.7902)

### Q05 · recomendaciones_practicas
**Pregunta:** ¿Qué debo llevar y qué precauciones debo tomar para visitar el Parque Nacional Natural Utría?

**fixed-size** (rag, score 1.0072):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Parque Nacional Natural Amacayacu #0 (1.0072) · [2] Parque Nacional Natural Los Nevados #0 (1.0069) · [3] Puracé y termales de Coconuco #0 (1.0067) · [4] Parque Nacional Natural Utría #1 (0.8133) · [5] Parque Nacional Natural Utría #0 (1.0067) · [6] Parque Nacional Natural Amacayacu #2 (0.8301)

**sentence-aware** (rag, score 1.0086):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Parque Nacional Natural Los Nevados #0 (1.0086) · [2] Puracé y termales de Coconuco #0 (1.0074) · [3] Bahía Solano y El Valle #2 (0.8375) · [4] Parque Nacional Natural El Cocuy #3 (1.0104) · [5] Parque Nacional Natural Amacayacu #0 (1.0086) · [6] Parque Nacional Natural Old Providence McBean Lagoon #0 (1.0078)

**semantic** (rag, score 1.0172):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Parque Nacional Natural Los Nevados #0 (1.0172) · [2] Parque Nacional Natural Utría #0 (1.0161) · [3] Parque Nacional Natural Utría #3 (0.8209) · [4] Parque Nacional Natural Los Nevados #3 (0.8149) · [5] Puracé y termales de Coconuco #0 (1.0128) · [6] Parque Nacional Natural Amacayacu #4 (0.8367)

### Q06 · restricciones
**Pregunta:** Tengo la presión arterial alta: ¿qué cuidados debo tener en destinos de altura con aguas termales?

**fixed-size** (rag, score 0.8315):

> Para viajar a destinos de altura con aguas termales y tener presión arterial alta, ten en cuenta lo siguiente:
> 
> 1. **Evita el agua muy caliente** – El calor intenso puede aumentar la presión arterial.  
> 2. **Alterna baños cortos con pausas** – No te mantengas inmerso por largos periodos.  
> 3. **Mantente hidratado** – Bebe agua entre los baños para evitar deshidratación y mareos.  
> 4. **Descansa entre inmersiones** – Permite que el cuerpo se recupere antes de volver a entrar al agua.  
> 5. **Planifica la llegada a la altitud** – Si es posible, pasa una noche en una ciudad de menor altitud (p. ej., Manizales) antes de subir.  
> 6. **Lleva ropa adecuada** – Abrigo grueso, gorro, guantes y una muda seca para después del baño, ya que la temperatura exterior puede bajar de golpe.  
> 
> Estas precauciones están basadas en las recomendaciones de los textos sobre Puracé y los Termales del Ruiz.

Chunks: [1] Puracé y termales de Coconuco #3 (0.8315) · [2] Puracé y termales de Coconuco #2 (0.7536) · [3] Páramo de Chingaza #1 (0.7537) · [4] Termales del Ruiz #2 (1.007) · [5] Parque Nacional Natural Los Nevados #2 (0.7478) · [6] Nevado del Tolima #1 (0.7439)

**sentence-aware** (rag, score 0.762):

> Para viajar a destinos de altura con aguas termales y tener presión arterial alta, ten en cuenta lo siguiente:
> 
> 1. **Evita inmersiones largas**  
>    - En los termales del Ruiz se aconseja “evitar la inmersión larga si se tiene presión alta” [4].  
>    - En Puracé y termales de Coconuco se recomienda “descansar entre inmersiones” y “evitar el agua muy caliente” si hay problemas cardíacos o de presión [1].
> 
> 2. **Alterna baños cortos con pausas**  
>    - Los termales del Ruiz sugieren “alternar baños cortos con pausas, tomar agua” [4].
> 
> 3. **Mantén la hidratación**  
>    - Se menciona la importancia de “tomar agua” en los termales del Ruiz [4].
> 
> 4. **Considera la altitud**  
>    - La altura puede provocar mareo, dolor de cabeza o cansancio; por eso se recomienda “pasar una noche en Manizales antes de subir” [4].
> 
> 5. **Consulta el estado oficial y las alertas**  
>    - Antes de planear una caminata larga en Puracé, conviene “consultar el estado oficial del parque y las alertas del servicio geológico” [1].
> 
> En resumen, limita el tiempo en el agua caliente, alterna baños con descansos, mantente hidratado y aclimátate gradualmente a la altitud.

Chunks: [1] Puracé y termales de Coconuco #3 (0.762) · [2] Páramo de Chingaza #1 (0.7544) · [3] Lago Calima #3 (0.7566) · [4] Termales del Ruiz #2 (1.0074) · [5] Nevado del Tolima #3 (0.7561) · [6] Parque Nacional Natural Los Nevados #0 (0.7543)

**semantic** (rag, score 0.804):

> Para personas con presión arterial alta, los destinos de altura con aguas termales requieren precauciones específicas:
> 
> 1. **Evitar el agua muy caliente**  
>    - En Puracé y termales de Coconuco, se recomienda evitar el agua muy caliente y descansar entre inmersiones.  
>    - En los Termales del Ruiz, se aconseja evitar la inmersión larga si se tiene presión alta.  
>    [1][2]
> 
> 2. **Alternar baños cortos con pausas**  
>    - Los Termales del Ruiz sugieren alternar baños cortos con pausas, tomar agua y no permanecer demasiado tiempo en la piscina.  
>    [2]
> 
> 3. **Descansar entre inmersiones**  
>    - En Puracé, se indica descansar entre inmersiones para no sobrecargar el sistema cardiovascular.  
>    [1]
> 
> 4. **Mantenerse hidratado**  
>    - Se recomienda tomar agua durante la visita para evitar deshidratación, que puede afectar la presión arterial.  
>    [2]
> 
> 5. **Planificar la visita en horarios adecuados**  
>    - Madrugar en Puracé permite aprovechar el cielo despejado y usar los termales como cierre del día, reduciendo el riesgo de sobrecarga cardiovascular.  
>    [1]
> 
> En resumen, para la presión arterial alta: evita el agua muy caliente, limita la duración de las inmersiones, alterna baños cortos con descansos, mantente hidratado y elige horarios que minimicen el estrés físico.

Chunks: [1] Puracé y termales de Coconuco #7 (0.804) · [2] Termales del Ruiz #5 (1.0179) · [3] Parque Nacional Natural Los Nevados #1 (0.7625) · [4] Termales del Ruiz #3 (0.7614) · [5] Nevado del Tolima #6 (0.7581) · [6] Nevado del Tolima #2 (0.7581)

### Q07 · temporal
**Pregunta:** ¿En qué meses se pueden ver ballenas jorobadas en el Pacífico colombiano?

**fixed-size** (solo_recuperacion, score 0.8551):

> No pude generar la respuesta con el modelo de lenguaje (No se pudo conectar con Groq: fetch failed). Esto NO es una respuesta de IA: te muestro los fragmentos más relevantes que encontré en la base de datos.
> 
> [1] Nuquí: Nuquí es uno de los municipios que más se destacan en Colombia por la gestión de iniciativas de turismo comunitario. Un ejemplo es el trabajo de Josefina Klinger, la colombiana que ganó el premio Mujeres de Coraje en 2022 por crear una iniciativa de gestión territorial a través del turismo. Además d…
> 
> [2] Buenaventura y bahía Málaga: Buenaventura es el mayor puerto marítimo de Colombia sobre el océano Pacífico, y por sus muelles pasa buena parte del comercio exterior del país. La ciudad tiene un carácter muy propio, con una población mayoritariamente afrodescendiente, música de marimba y cantos tradicionales, y una gastronomía b…
> 
> [3] Parque Nacional Natural Utría: sus orillas crecen manglares que sirven de guardería a peces, moluscos y crustáceos. Un sendero de madera permite caminar por el borde de la selva, y desde allí se pueden escuchar monos, aves y anfibios, sobre todo en las horas cercanas al amanecer y al atardecer. Entre julio y octubre, las ballenas…
> 
> [4] Isla Gorgona: tiburones y bancos de peces de colores. Entre los atractivos para los visitantes están las caminatas por senderos con guía, el snorkel en aguas tranquilas y las antiguas edificaciones de la cárcel, que hoy se visitan como parte de la historia del lugar. Gorgona se considera el segundo mejor lugar pa…
> 
> [5] Tumaco y playas del Pacífico nariñense: Tumaco, llamada la Perla del Pacífico, está casi en el extremo sur del litoral pacífico colombiano, cerca de la frontera con Ecuador. Es un destino de playas amplias, avistamiento de ballenas y cultura afrocolombiana, con una de las tradiciones musicales más ricas del país, basada en la marimba de c…
> 
> [6] Desierto de la Tatacoa: recorrerlos se necesita el acompañamiento de un guía, porque los caminos se cruzan, hay pocos puntos de referencia y el calor puede desorientar a quienes se internan por cuenta propia. Es también uno de los mejores lugares de Colombia para observar el cielo nocturno. La falta de nubes y de iluminaci…

Chunks: [1] Nuquí #0 (0.8551) · [2] Buenaventura y bahía Málaga #0 (0.8312) · [3] Parque Nacional Natural Utría #1 (0.8179) · [4] Isla Gorgona #1 (0.811) · [5] Tumaco y playas del Pacífico nariñense #0 (0.8389) · [6] Desierto de la Tatacoa #1 (0.7537)

**sentence-aware** (rag, score 0.8431):

> Se pueden observar ballenas jorobadas en el Pacífico colombiano entre **julio y octubre**. [2]

Chunks: [1] Nuquí #0 (0.8431) · [2] Parque Nacional Natural Utría #1 (0.8314) · [3] Isla Gorgona #2 (0.8256) · [4] Buenaventura y bahía Málaga #0 (0.8121) · [5] Tumaco y playas del Pacífico nariñense #0 (0.8508) · [6] Bahía Solano y El Valle #1 (0.8147)

**semantic** (rag, score 0.8881):

> Los meses en los que se pueden observar ballenas jorobadas en el Pacífico colombiano son:
> 
> - **Julio a octubre** – en el Parque Nacional Natural Utría y en Nuquí.  
> - **Mediados a finales del año** – en la Isla Gorgona.  
> - **Mediados del año a comienzos del otoño** – en Buenaventura y la bahía Málaga.

Chunks: [1] Parque Nacional Natural Utría #3 (0.8881) · [2] Isla Gorgona #3 (0.8503) · [3] Buenaventura y bahía Málaga #2 (0.8492) · [4] Buenaventura y bahía Málaga #0 (0.8347) · [5] Nuquí #0 (0.8334) · [6] Nuquí #2 (0.8122)

### Q08 · presupuesto
**Pregunta:** Tengo poco presupuesto: ¿qué lugar de Antioquia puedo visitar con transporte público como el metro, sin contratar tours?

**fixed-size** (rag, score 0.8001):

> El lugar de Antioquia que puedes visitar usando únicamente el transporte público (metro) y sin necesidad de contratar un tour es el **Parque Arví**.  
> 
> - Se llega tomando el metro hasta la estación **Acevedo** y luego transbordas al cable aéreo que te lleva a la estación **Arví**.  
> - Una vez allí, puedes explorar los senderos y disfrutar del paisaje sin necesidad de contratar guías o tours.  
> 
> [6]

Chunks: [1] Comuna 13 #2 (0.8001) · [2] Cabo de la Vela #2 (0.7791) · [3] Parque Nacional Natural Amacayacu #2 (0.8044) · [4] Bahía Solano y El Valle #1 (0.7538) · [5] San Agustín #1 (0.7536) · [6] Parque Arví #0 (0.7768)

**sentence-aware** (rag, score 0.8118):

> En Antioquia, los lugares que puedes visitar usando únicamente el metro y sin necesidad de contratar un tour son:
> 
> 1. **Comuna 13** – Llegas a la estación San Javier del Metro de Medellín, que está en la parte baja de la comuna. Desde allí puedes explorar el barrio por tu cuenta, siguiendo los recorridos que suelen ofrecer los guías locales, pero sin contratar un servicio.  
> 2. **Parque Arví** – Tomas el metro hasta la estación Acevedo y luego transbordas al cable aéreo que te lleva a la estación Arví, a más de 2 000 m de altitud. El parque es accesible sin tours, aunque puedes optar por guías voluntarios o grupos informales si lo deseas.  
> 
> Ambos destinos son accesibles con transporte público y no requieren la contratación previa de tours.

Chunks: [1] Comuna 13 #2 (0.8118) · [2] San Agustín #2 (0.7964) · [3] Parque Arví #0 (0.7863) · [4] Bahía Solano y El Valle #1 (0.7541) · [5] Cabo de la Vela #3 (0.7553) · [6] Parque Nacional Natural Los Nevados #0 (0.7543)

**semantic** (rag, score 0.8218):

> Puedes visitar la **Comuna 13** en Antioquia. La estación San Javier del Metro de Medellín está en la parte baja de la comuna y allí suelen ofrecer servicios de guías y artistas locales, pero también puedes recorrerla por tu cuenta usando el transporte público del metro sin necesidad de contratar un tour. [1]

Chunks: [1] Comuna 13 #4 (0.8218) · [2] Cañón del Chicamocha #5 (0.7943) · [3] Salto del Sereno, Colosó #1 (0.8134) · [4] Bahía Solano y El Valle #2 (0.7593) · [5] Cerros de Mavecure #2 (0.7647) · [6] Cabo de la Vela #4 (0.8285)

### Q09 · ingles
**Pregunta:** Which place near Bogotá is best for rock climbing, and what gear should I bring?

**fixed-size** (rag, score 2.1457):

> El lugar más cercano a Bogotá que se destaca por la escalada es **Suesca**.  
> La zona cuenta con una larga línea de acantilados de arenisca de hasta 100 m de altura, con rutas para todos los niveles, tanto de escalada deportiva como tradicional. Además, se pueden practicar rappel, slackline y explorar cuevas y túneles con guía.
> 
> **Equipo recomendado**  
> - Zapatos de escalada  
> - Casco de protección  
> - Agua  
> - Protector solar  
> - Capa cálida para la noche (las temperaturas bajan rápidamente)  
> - (Para no escaladores) zapatillas de senderismo  
> 
> Es importante revisar el estado del equipo antes de subir y, si eres principiante, acompañarte de instructores certificados.  
> [1][2]

Chunks: [1] English guide: Suesca climbing cliffs #0 (2.1457) · [2] English guide: Suesca climbing cliffs #1 (1.0048) · [3] English guide: Serranía de Chiribiquete #1 (1.5876) · [4] English guide: Timbiquí river communities #1 (1.5084) · [5] English guide: San Basilio de Palenque #1 (1.0042) · [6] English guide: Páramo de Las Hermosas #0 (1.0041)

**sentence-aware** (rag, score 1.8972):

> El lugar más cercano a Bogotá que se destaca por la escalada es **Suesca** en Cundinamarca. Allí se encuentran cientos de rutas de escalada deportiva y tradicional en acantilados de arenisca de hasta 100 m de altura, con rutas para todos los niveles de dificultad [1].
> 
> **Equipo recomendado**  
> - **Calzado de escalada** (si vas a escalar) o al menos **zapatillas de senderismo** si solo vas a explorar los caminos [2].  
> - **Arnés, cuerdas, mosquetones y protecciones** (puntos de anclaje, camaras, etc.) para la escalada deportiva o tradicional.  
> - **Cuerdas de escalada** y **cascos** si vas a practicar rutas de mayor riesgo.  
> - **Equipo de primeros auxilios** y **botiquín básico**.  
> - **Ropa adecuada**: camiseta de manga corta, pantalones ligeros, gorra o visera, protector solar y una chaqueta ligera para cambios de clima.  
> - **Agua y snacks** para mantenerse hidratado y con energía durante la jornada.  
> 
> Recuerda que, si no eres escalador, basta con un buen par de zapatos de senderismo y seguir las indicaciones de no dejar basura ni hacer ruido excesivo para preservar el entorno [2].

Chunks: [1] English guide: Suesca climbing cliffs #0 (1.8972) · [2] English guide: Suesca climbing cliffs #4 (0.7824) · [3] English guide: Serranía de Chiribiquete #2 (1.2073) · [4] English guide: Timbiquí river communities #3 (1.0109) · [5] English guide: Cerro Tusa #3 (1.2619) · [6] English guide: La Playa de Belén and Los Estoraques #3 (1.0132)

**semantic** (rag, score 1.675):

> El lugar más cercano a Bogotá que se destaca por la escalada es el **cliff de Suesca** en Cundinamarca.  
> Para explorar las rutas de escalada allí, la guía indica que basta con **un buen par de zapatos de senderismo** [1][2].  
> 
> Si planeas hacer escalada deportiva o técnica, la información del contexto no menciona equipos adicionales, por lo que no se puede recomendar más allá de los zapatos.

Chunks: [1] English guide: Suesca climbing cliffs #0 (1.675) · [2] English guide: Suesca climbing cliffs #8 (0.7824) · [3] English guide: Serranía de Chiribiquete #5 (0.9654) · [4] English guide: Timbiquí river communities #6 (1.0208) · [5] English guide: Cerro Tusa #7 (1.0185) · [6] English guide: Cerro Tusa #4 (1.0263)

### Q10 · trampa
**Pregunta:** ¿Cuánto cuesta la entrada al Parque Jaime Duque y a qué hora abre?

**fixed-size** (rag, score 0.7808):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Parque Nacional Natural Amacayacu #1 (0.7808) · [2] Parque Nacional Natural Los Nevados #2 (0.7769) · [3] Parque Nacional Natural Utría #1 (0.7745) · [4] Ciudad Perdida #2 (0.7673) · [5] Reserva Natural y Ecoturística Las Dalias #2 (0.7671) · [6] Villa de Leyva #2 (0.766)

**sentence-aware** (rag, score 0.7817):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Parque Nacional Natural Utría #1 (0.7817) · [2] Parque Nacional Natural Los Nevados #3 (0.78) · [3] Isla Gorgona #2 (0.7797) · [4] Parque Nacional Natural El Cocuy #2 (0.7759) · [5] Bahía Solano y El Valle #1 (0.7725) · [6] Parque Nacional Natural Los Nevados #2 (0.7716)

**semantic** (rag, score 0.78):

> No lo sé: la base de conocimiento no contiene información suficiente sobre eso.

Chunks: [1] Parque Nacional Natural Los Nevados #6 (0.78) · [2] Parque Nacional Natural Utría #3 (0.7793) · [3] Bahía Solano y El Valle #2 (0.7758) · [4] Parque Arví #1 (0.7726) · [5] Páramo de Chingaza #3 (0.7724) · [6] Nevado del Tolima #4 (0.7706)
