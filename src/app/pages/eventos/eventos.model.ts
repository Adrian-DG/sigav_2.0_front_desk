import type { TonoBadge } from '../../shared/components/badge/badge';
import type { AtencionPrehospitalaria } from '../prehospitalaria/prehospitalaria.model';

/** Domain/Enums EstadoEventoEnum. */
export const EstadoEvento = { Pendiente: 1, EnCurso: 2, Completado: 3, EnEsperaApoyo: 4 } as const;
export type EstadoEvento = (typeof EstadoEvento)[keyof typeof EstadoEvento];

/** Domain/Enums CategoriaEventoEnum. */
export const CategoriaEvento = { Asistencia: 1, Accidente: 2 } as const;
export type CategoriaEvento = (typeof CategoriaEvento)[keyof typeof CategoriaEvento];

export const ESTADO_EVENTO: Record<EstadoEvento, { label: string; tono: TonoBadge }> = {
  [EstadoEvento.Pendiente]: { label: 'Pendiente', tono: 'warning' },
  [EstadoEvento.EnCurso]: { label: 'En curso', tono: 'primary' },
  [EstadoEvento.Completado]: { label: 'Completado', tono: 'secondary' },
  [EstadoEvento.EnEsperaApoyo]: { label: 'En espera de apoyo', tono: 'accent' },
};

/** Domain/Enums PrioridadEventoEnum: la calcula el servidor (heridos o ambulancia = crítica; accidente = alta) y la central puede fijarla. */
export const PrioridadEvento = { Normal: 1, Alta: 2, Critica: 3 } as const;
export type PrioridadEvento = (typeof PrioridadEvento)[keyof typeof PrioridadEvento];

export const PRIORIDAD_EVENTO: Record<PrioridadEvento, { label: string; tono: TonoBadge }> = {
  [PrioridadEvento.Normal]: { label: 'Normal', tono: 'neutral' },
  [PrioridadEvento.Alta]: { label: 'Alta', tono: 'warning' },
  [PrioridadEvento.Critica]: { label: 'Crítica', tono: 'danger' },
};

export const CATEGORIA_EVENTO: Record<CategoriaEvento, { label: string; tono: TonoBadge }> = {
  [CategoriaEvento.Asistencia]: { label: 'Asistencia', tono: 'primary' },
  [CategoriaEvento.Accidente]: { label: 'Accidente', tono: 'danger' },
};

/** Mirrors Application/Features/Operaciones/Eventos/EventoViewModels.cs EventoListItemViewModel. */
export type EventoListItem = {
  id: number;
  estado: EstadoEvento;
  tipos: string[];
  categorias: CategoriaEvento[];
  ciudadanoPrincipal: string | null;
  vehiculoDescripcion: string | null;
  direccion: string | null;
  fechaHoraReporte: string;
  unidadFicha: string;
  unidadDenominacion: string;
  /** Agente de la unidad principal (rango, nombre y apellido). */
  agente: string | null;
  tramo: string | null;
  /** Todas las personas y vehículos del evento, el principal incluido. */
  totalPersonas: number;
  totalVehiculos: number;
  /** Unidad principal y su agente (para filtrar el listado por ellos). */
  unidadId: number | null;
  agenteId: number | null;
  /** La unidad en campo pidió apoyo (ambulancia o grúa) y aún no se designa (no es un estado). */
  solicitandoApoyo: boolean;
  /** Tipos de apoyo pedidos sin designar (vacío si no hay o el evento está completado). */
  apoyosPendientes?: TipoApoyo[] | null;
  /** Un backend anterior no la envía: se toma como normal. */
  prioridad?: PrioridadEvento;
  /**
   * Evento abierto cuya unidad principal aún no confirma desde la app que vio el aviso de la central: desde
   * cuándo se le avisó. null si ya lo vio o no tenía que confirmarlo.
   */
  sinAcuseDesde?: string | null;
  /** Evento pendiente cuya unidad principal avisó desde la app que va en camino: desde cuándo. */
  enCaminoDesde?: string | null;
};

/** Minutos sin acuse a partir de los cuales el listado lo marca como alerta (la unidad quizá no se enteró). */
export const MINUTOS_ALERTA_ACUSE = 3;

/** Minutos enteros transcurridos desde `iso` hasta `ahoraMs` (nunca negativos). */
export const minutosDesde = (iso: string, ahoraMs: number) => Math.max(0, Math.floor((ahoraMs - Date.parse(iso)) / 60_000));

/** Opción de un filtro (Application/Features/Operaciones/Eventos/GetFiltrosEventos.cs). */
export type OpcionFiltro = { id: number; nombre: string; detalle: string | null };

/** GET /eventos/filtros */
export type FiltrosEventos = {
  agentes: OpcionFiltro[];
  unidades: OpcionFiltro[];
  denominaciones: OpcionFiltro[];
  tramos: OpcionFiltro[];
};

/** Domain/Enums CanalReporteEnum. */
export const CANAL_REPORTE: Record<number, string> = {
  1: 'Call center',
  2: 'Agente en campo (app)',
  3: 'Agencia 911',
  4: 'WhatsApp',
  5: 'Call center *511',
};

/** Domain/Enums RolUnidadEventoEnum. */
export const ROL_UNIDAD: Record<number, string> = { 1: 'Principal', 2: 'Apoyo', 3: 'Apoyo solicitado' };

/** Domain/Enums RolCiudadanoEnum. */
export const ROL_CIUDADANO: Record<number, string> = {
  1: 'Conductor',
  2: 'Pasajero',
  3: 'Peatón',
  4: 'Paciente',
  5: 'Otro',
};

/** Domain/Enums SexoEnum. */
export const SEXO: Record<number, string> = { 0: '—', 1: 'Masculino', 2: 'Femenino' };

/** Domain/Enums TipoEvidenciaEnum. */
export const TIPO_EVIDENCIA: Record<number, string> = {
  1: 'Foto',
  2: 'Firma del ciudadano',
  3: 'Firma del agente',
  4: 'Foto de la placa',
  5: 'Foto de la cédula',
};

/** Mirrors EventoViewModels.cs EventoDetalleViewModel (GET /eventos/{id}). */
export type EventoDetalle = {
  id: number;
  requestId: string | null;
  estado: EstadoEvento;
  canalReporte: number;
  tipoCierreId: number | null;
  tipoCierre: string | null;
  isActive: boolean;
  latitud: number;
  longitud: number;
  direccion: string | null;
  municipioId: number;
  municipio: string;
  provincia: string;
  tramoId: number | null;
  tramo: string | null;
  comentario: string | null;
  fechaHoraReporte: string;
  fechaHoraLlegada: string | null;
  fechaHoraCompletado: string | null;
  tipos: { id: number; nombre: string; categoria: CategoriaEvento }[];
  unidades: {
    unidadId: number;
    ficha: string;
    denominacionId: number;
    denominacion: string;
    nivelDenominacion: string;
    rol: number;
    agenteId: number;
    agente: string;
    /** Apoyo solicitado (p. ej. una ambulancia): cuándo se pidió. */
    fechaHoraSolicitado?: string | null;
    /** Apoyo: cuándo llegó (la llegada de la principal es la del evento). */
    fechaHoraLlegada?: string | null;
    /** Cuándo el apoyo terminó su parte y se retiró (queda libre). */
    fechaHoraRetirada?: string | null;
    /** Cuándo la central le avisó (asignación, reasignación o apoyo designado); null si no tenía que confirmar. */
    fechaHoraAvisada?: string | null;
    /** Cuándo la unidad confirmó desde la app que vio el aviso; null = aún no. */
    fechaHoraRecibido?: string | null;
    /** Cuándo la unidad avisó que salía hacia el lugar; null = no lo marcó. */
    fechaHoraEnCamino?: string | null;
  }[];
  vehiculos: {
    id: number;
    placa: string | null;
    tipoVehiculo: string | null;
    marca: string | null;
    modelo: string | null;
    color: string | null;
    descripcion: string;
    /** Tipos atendidos al vehículo (ids de `tipos`). */
    tipoEventoIds: number[];
    /** Ids de catálogo (null: no indicado o texto libre en marca/modelo/color), para corregirlo. */
    tipoVehiculoId?: number | null;
    marcaId?: number | null;
    modeloId?: number | null;
    colorId?: number | null;
  }[];
  ciudadanos: {
    id: number;
    rol: number;
    identificacion: string | null;
    nombre: string | null;
    apellido: string | null;
    sexo: number;
    /** Años al momento del evento. */
    edad?: number | null;
    telefono: string | null;
    nacionalidad: string | null;
    nacionalidadId?: number | null;
    vehiculoId: number | null;
    /** Tipos atendidos a la persona (ids de `tipos`); vacío = comparte los de su vehículo. */
    tipoEventoIds: number[];
    /** Atención prehospitalaria; null si no la hubo o si la sesión no tiene el permiso prehospitalaria.ver. */
    atencion?: AtencionPrehospitalaria | null;
  }[];
  /** El archivo: GET /eventos/{id}/evidencias/{evidenciaId}/archivo. */
  evidencias: {
    id: number;
    tipo: number;
    contentType: string;
    tamanoBytes: number;
    ciudadanoId: number | null;
    vehiculoId: number | null;
    registrada: string;
  }[];
  createdAt: string;
  /** Pedidos de apoyo (ambulancia o grúa) de la unidad en campo. */
  solicitudesApoyo?: SolicitudApoyo[] | null;
  prioridad?: PrioridadEvento;
  /** La fijó la central: la regla automática ya no la cambia. */
  prioridadManual?: boolean;
  /** Vehículos que remolcó la grúa. */
  serviciosGrua?: ServicioGrua[] | null;
};

/** Mirrors EventoViewModels.cs ServicioGruaViewModel. */
export type ServicioGrua = {
  id: number;
  unidadId: number;
  unidadFicha: string;
  placa: string | null;
  vehiculo: string | null;
  destino: string;
  comentario: string | null;
  registradoUtc: string;
};

/** GET /catalogos/* (CatalogoItemViewModel). */
export type CatalogoItem = { id: number; nombre: string };

/** Domain/Enums AccionHistorialEventoEnum. */
export const AccionHistorial = {
  Registrado: 1,
  DatosActualizados: 2,
  Correccion: 3,
  EstadoCambiado: 4,
  PrioridadCambiada: 5,
  Reasignado: 6,
  Traspasado: 7,
  AgenteCambiado: 8,
  ApoyoSolicitado: 9,
  ApoyoDesignado: 10,
  ApoyoAgregado: 11,
  ApoyoLlego: 12,
  ApoyoRetirado: 13,
  EvidenciaAgregada: 14,
  AtencionRegistrada: 15,
  ServicioGrua: 16,
  Completado: 17,
  Anulado: 18,
  /** La unidad confirmó desde la app que vio el aviso de la central. */
  Recibido: 19,
  /** La unidad avisó desde la app que va en camino al lugar. */
  EnCamino: 20,
} as const;
export type AccionHistorial = (typeof AccionHistorial)[keyof typeof AccionHistorial];

/** Domain/Enums OrigenCambioEnum. */
export const OrigenCambio = { Sistema: 0, App: 1, Web: 2 } as const;
export type OrigenCambio = (typeof OrigenCambio)[keyof typeof OrigenCambio];

/** GetHistorialEvento.cs FiltroHistorialEventoEnum. */
export const FiltroHistorial = { Todo: 0, Correcciones: 1, Estados: 2, Unidades: 3 } as const;
export type FiltroHistorial = (typeof FiltroHistorial)[keyof typeof FiltroHistorial];

/** GET /eventos/{id}/historial (HistorialEventoViewModel), más antiguas primero. */
export type HistorialEvento = {
  id: number;
  fechaUtc: string;
  accion: AccionHistorial;
  titulo: string;
  detalle: string | null;
  origen: OrigenCambio;
  /** Usuario del front desk o agente de la app; null = sistema. */
  autor: string | null;
  unidadFicha: string | null;
  motivo: string | null;
  /** Correcciones: cada campo con su valor anterior y el nuevo. */
  cambios: { campo: string; titulo: string; antes: string | null; despues: string | null }[];
};

/** PATCH /eventos/{id}/reasignar (CambioUnidadEventoResult). */
export type CambioUnidadEvento = {
  eventoId: number;
  unidadId: number;
  ficha: string;
  agenteId: number;
  estado: EstadoEvento;
  notificada: boolean;
};

/** Domain/Enums/TipoApoyoEnum.cs: la ambulancia la designa Prehospitalaria; la grúa, el call center (R5). */
export const TipoApoyo = { Ambulancia: 1, Grua: 2 } as const;
export type TipoApoyo = (typeof TipoApoyo)[keyof typeof TipoApoyo];

export const TIPO_APOYO: Record<TipoApoyo, { label: string; plural: string; icono: 'ambulancia' | 'grua' }> = {
  [TipoApoyo.Ambulancia]: { label: 'ambulancia', plural: 'ambulancias', icono: 'ambulancia' },
  [TipoApoyo.Grua]: { label: 'grúa', plural: 'grúas', icono: 'grua' },
};

/** Mirrors SolicitudesApoyo.cs SolicitudApoyoViewModel. atendidaUtc null = pendiente. */
export type SolicitudApoyo = {
  id: number;
  tipo: TipoApoyo;
  solicitadaUtc: string;
  unidadId: number;
  ficha: string;
  agenteId: number;
  agente: string;
  /** Solo ambulancia. */
  cantidadPacientes: number | null;
  comentario: string | null;
  atendidaUtc: string | null;
};

/** GET /eventos/solicitudes-apoyo (SolicitudApoyoPendienteViewModel): solo los tipos que el usuario designa. */
export type SolicitudApoyoPendiente = {
  id: number;
  tipo: TipoApoyo;
  eventoId: number;
  solicitadaUtc: string;
  unidadId: number;
  ficha: string;
  agente: string;
  cantidadPacientes: number | null;
  comentario: string | null;
  direccion: string | null;
  municipio: string;
  provincia: string;
  tramo: string | null;
  latitud: number;
  longitud: number;
  tipos: string[];
};

/** RolUnidadEventoEnum.ApoyoSolicitado. */
export const ROL_APOYO_SOLICITADO = 3;

/** Mirrors GetLineaTiempoEvento.cs EstadoTiempoEnum: un tiempo frente a su meta. */
export const EstadoTiempo = {
  SinMeta: 0,
  Dentro: 1,
  Fuera: 2,
  EnEspera: 3,
  Vencido: 4,
} as const;
export type EstadoTiempo = (typeof EstadoTiempo)[keyof typeof EstadoTiempo];

/** GET /eventos/{id}/linea-tiempo (LineaTiempoEventoViewModel). */
export type LineaTiempoEvento = {
  eventoId: number;
  estado: EstadoEvento;
  isActive: boolean;
  canalReporte: number;
  calculadoUtc: string;
  /** hastaUtc null = aún no ocurre: minutos es lo que lleva hasta calculadoUtc. */
  indicadores: {
    clave: string;
    titulo: string;
    desdeUtc: string;
    hastaUtc: string | null;
    minutos: number;
    metaMinutos: number | null;
    estado: EstadoTiempo;
  }[];
  /** En orden. menor: detalle plegable (evidencias); aproximado: hora tomada de otra. */
  hitos: {
    tipo: string;
    fechaUtc: string;
    titulo: string;
    detalle: string | null;
    unidadFicha: string | null;
    tipoApoyo: TipoApoyo | null;
    aproximado: boolean;
    menor: boolean;
    minutosDesdeAnterior: number | null;
  }[];
};
