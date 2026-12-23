/** Textos fijos de la web pública. Lo que cambia seguido (precios, equipo, contacto) viene de la API. */

export const HOURS = [
  { days: 'Lunes a viernes', from: '09:00', to: '19:00', weekdays: [1, 2, 3, 4, 5] },
  { days: 'Sábados', from: '10:00', to: '14:00', weekdays: [6] },
  { days: 'Domingos y feriados', from: null, to: null, weekdays: [0] },
] as const;

export const FACTS: { value: string; label: string; count?: number; suffix?: string }[] = [
  { value: '2012', label: 'abrimos el primer consultorio, en Surquillo' },
  { value: '9 400', label: 'historias clínicas, todas en nuestro sistema', count: 9400 },
  { value: '45 min', label: 'dura un turno normal; no atendemos en serie', count: 45, suffix: ' min' },
  { value: '1', label: 'presupuesto por escrito antes de tocar una pieza' },
];

export const TIMELINE = [
  {
    year: '2012',
    title: 'Un sillón en Surquillo',
    text: 'La Dra. Valeria Rojas abre un consultorio de un solo ambiente en la avenida Angamos. Ella misma contestaba el teléfono entre paciente y paciente.',
  },
  {
    year: '2016',
    title: 'Llega la ortodoncia',
    text: 'El Dr. Andrés Mendoza se suma con los casos de brackets. Pasamos a dos sillones y empezamos a dar citas de 45 minutos para no correr con nadie.',
  },
  {
    year: '2019',
    title: 'Mudanza a Miraflores',
    text: 'Nos instalamos en el cuarto piso de Elías Aguirre, con sala de radiografía digital propia y una sala de espera con ventana a la calle.',
  },
  {
    year: '2024',
    title: 'Fichas sin papel',
    text: 'Historia clínica, odontograma y comprobantes electrónicos en un mismo sistema. Si vuelves en cinco años, tu dentista sabe exactamente qué se hizo.',
  },
];

export const FIRST_VISIT = [
  { at: 'Min. 0', title: 'Llegas y te sientas', text: 'Recepción confirma tus datos con tu DNI. Si tienes radiografías o informes anteriores, tráelos.' },
  { at: 'Min. 5', title: 'Conversamos', text: 'Qué te molesta, desde cuándo, qué medicamentos tomas. Sin apuro: es la parte que más dice.' },
  { at: 'Min. 15', title: 'Revisión completa', text: 'Odontograma de todas las piezas y, si hace falta, una radiografía digital ahí mismo.' },
  { at: 'Min. 30', title: 'Te vas con un plan', text: 'Presupuesto por escrito, por etapas y con lo urgente separado de lo que puede esperar.' },
];

export const FAQ = [
  {
    q: '¿Cómo saco una cita?',
    a: 'Escríbenos por WhatsApp, llámanos o déjanos tus datos en el formulario de contacto. Recepción te ofrece los horarios libres, toma tus datos y la hora queda separada cuando recibimos el pago de la consulta por Yape, Plin o transferencia.',
  },
  {
    q: '¿Trabajan con seguros o EPS?',
    a: 'Atendemos de forma particular. Te damos boleta o factura electrónica con el detalle del tratamiento para que puedas pedir el reembolso a tu aseguradora.',
  },
  {
    q: '¿Cómo puedo pagar?',
    a: 'Efectivo, tarjetas de débito y crédito, Yape y Plin. Los tratamientos largos, como ortodoncia, se pagan por control mensual.',
  },
  {
    q: '¿Atienden a niños?',
    a: 'Desde los seis años, y siempre con el papá, la mamá o un apoderado dentro del consultorio.',
  },
  {
    q: 'Tengo una emergencia, ¿qué hago?',
    a: 'Escríbenos por WhatsApp o llama. En horario de atención hacemos espacio el mismo día para dolor fuerte, golpes o una pieza rota.',
  },
  {
    q: '¿Dónde estaciono?',
    a: 'En la misma cuadra hay una playa de estacionamiento. Si vienes en bus, bájate en la avenida Larco y camina dos cuadras.',
  },
];

/** Agrupa el catálogo por código de servicio, como una carta. */
export const SERVICE_GROUPS = [
  { title: 'Para empezar', codes: ['CONS', 'RX', 'PROF'] },
  { title: 'Cuando algo duele', codes: ['RES', 'ENDO', 'EXO'] },
  { title: 'Estética y ortodoncia', codes: ['BLAN', 'ORTO'] },
];

/** Personal de apoyo que no figura como odontólogo en la API. */
export const SUPPORT_STAFF = [
  { name: 'Carmen Quispe', role: 'Recepción', text: 'Quien te contesta el WhatsApp, te ofrece horarios y te agenda.' },
  { name: 'Lucía Paredes', role: 'Administración', text: 'Presupuestos, comprobantes y todo lo que no es el sillón.' },
];

export const MAP = {
  lat: -12.1212,
  lon: -77.0306,
};
