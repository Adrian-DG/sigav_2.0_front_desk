/**
 * Permisos del front desk: llegan en SesionViewModel.permisos (claims "permission" del JWT web,
 * que son los roles de Identity / AppPermission del usuario). Copia de
 * Backend/Application/Contracts/Authentication/Permisos.cs, donde se crean y se describen (el
 * módulo Usuarios los lee de GET /usuarios/permisos); único lugar del front donde se escriben.
 */
export const Permisos = {
  Eventos: 'eventos.ver',
  AsignarEventos: 'eventos.asignar',
  /** Corregir identificación, nombres y placas de un evento y agregarle fotos (con motivo). */
  CorregirEventos: 'eventos.corregir',
  /** Ver el histórico de cambios de un evento. */
  HistorialEventos: 'eventos.historial',
  NotificarUnidades: 'unidades.notificar',
  Agentes: 'agentes.ver',
  GestionarAgentes: 'agentes.gestionar',
  UnidadesDenominacion: 'unidades.ver',
  GestionarZonas: 'zonas.gestionar',
  Usuarios: 'usuarios.gestionar',
  Calidad: 'calidad.evaluar',
  EncuestasCalidad: 'calidad.encuestas',
  /** Datos clínicos de las atenciones prehospitalarias (ambulancia). */
  Prehospitalaria: 'prehospitalaria.ver',
  /** Ver los pedidos de ambulancia de las unidades en campo y designar la ambulancia. */
  DesignarAmbulancias: 'prehospitalaria.asignar',
  /** Catálogo de centros de salud que reciben los traslados. */
  GestionarHospitales: 'hospitales.gestionar',
} as const;

export type Permiso = (typeof Permisos)[keyof typeof Permisos];
