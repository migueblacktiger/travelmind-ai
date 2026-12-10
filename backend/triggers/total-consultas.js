/**
 * Atlas Trigger (opcional, rúbrica: "mantener campos derivados o auditoría").
 *
 * Configuración en Atlas → App Services → Triggers → Add Trigger:
 *   Tipo: Database · Cluster: el tuyo · Database: travelmind · Collection: consultas
 *   Operation Type: Insert Document · Full Document: ON · Function: pega este archivo.
 *
 * Qué hace: por cada consulta registrada con usuario, incrementa usuarios.total_consultas
 * (campo derivado que el validador de `usuarios` ya admite) y guarda la fecha de la última consulta.
 * Las consultas anónimas (sin usuario_id) no tocan nada.
 */
exports = async function (changeEvent) {
  const consulta = changeEvent.fullDocument;
  if (!consulta || !consulta.usuario_id) return { actualizado: false };

  const usuarios = context.services.get('mongodb-atlas').db('travelmind').collection('usuarios');
  const r = await usuarios.updateOne(
    { _id: consulta.usuario_id },
    { $inc: { total_consultas: 1 }, $set: { ultima_consulta: consulta.fecha } }
  );
  return { actualizado: r.modifiedCount === 1 };
};
