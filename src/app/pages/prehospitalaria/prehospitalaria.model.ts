import type { TonoBadge } from '../../shared/components/badge/badge';
import type { CategoriaEvento, EstadoEvento } from '../eventos/eventos.model';

// Enums de Domain/Enums/PrehospitalariaEnums.cs (empiezan en 1).

export const DESPACHO: Record<number, string> = { 1: 'Sistema 911', 2: 'MOPC' };

export const TIPO_ATENCION: Record<number, string> = {
  1: 'Asistencia médica',
  2: 'Movimiento',
  3: 'Evento especial',
};

export const CAUSA_ATENCION: Record<number, { label: string; tono: TonoBadge }> = {
  1: { label: 'Traumática', tono: 'danger' },
  2: { label: 'Clínica', tono: 'primary' },
};

export const MOTIVO_NO_TRASLADO: Record<number, string> = {
  1: 'No amerita traslado',
  2: 'Trasladado por el 911',
  3: 'Rechazó la asistencia',
  4: 'Rechazó el traslado',
  5: 'Apoyo a otra unidad alfa',
  6: 'Apoyo al 911',
};

export const LLENADO_CAPILAR: Record<number, string> = { 1: 'Normal (< 2 s)', 2: 'Retrasado (> 2 s)' };

/** Opciones de un select a partir de uno de los mapas de arriba. */
export const opcionesDe = (mapa: Record<number, string | { label: string }>) =>
  Object.entries(mapa).map(([valor, v]) => ({ valor: Number(valor), label: typeof v === 'string' ? v : v.label }));

/** Mirrors AtencionPrehospitalaria.cs TomaSignosVitalesViewModel. */
export type TomaSignosVitales = {
  tomadaUtc: string;
  frecuenciaCardiaca: number | null;
  frecuenciaRespiratoria: number | null;
  tensionSistolica: number | null;
  tensionDiastolica: number | null;
  saturacionOxigeno: number | null;
  temperatura: number | null;
  glucemia: number | null;
  llenadoCapilar: number | null;
  glasgowOcular: number | null;
  glasgowVerbal: number | null;
  glasgowMotor: number | null;
  /** 3-15, o null sin Glasgow. */
  glasgowTotal: number | null;
};

/** Mirrors AtencionPrehospitalaria.cs AtencionPrehospitalariaViewModel (en cada persona del detalle del evento). */
export type AtencionPrehospitalaria = {
  despachadoPor: number;
  tipoAtencion: number;
  nombreEventoEspecial: string | null;
  causa: number;
  fueTrasladado: boolean;
  hospitalId: number | null;
  hospital: string | null;
  recibidoPor: string | null;
  motivoNoTraslado: number | null;
  antecedentes: string | null;
  hallazgosPositivos: string | null;
  diagnosticoPresuntivo: string | null;
  procedimientosRealizados: string | null;
  insumosUtilizados: string | null;
  medicoAgenteId: number | null;
  medico: string | null;
  reguladorAgenteId: number | null;
  regulador: string | null;
  signosVitales: TomaSignosVitales[];
};

/** GET /prehospitalaria/atenciones (Application/Features/Prehospitalaria/GetAtenciones.cs AtencionListItemViewModel). */
export type AtencionListItem = {
  eventoId: number;
  ciudadanoId: number;
  fechaHoraReporte: string;
  estadoEvento: EstadoEvento;
  /** Vacío si el paciente no se identificó. */
  paciente: string;
  identificacion: string | null;
  sexo: number;
  edad: number | null;
  rol: number;
  tipoAtencion: number;
  causa: number;
  fueTrasladado: boolean;
  hospitalId: number | null;
  hospital: string | null;
  motivoNoTraslado: number | null;
  diagnosticoPresuntivo: string | null;
  ambulanciaUnidadId: number | null;
  /** "Ficha · denominación" de la unidad de nivel ambulancia del evento. */
  ambulancia: string | null;
  medico: string | null;
  municipio: string;
  provincia: string;
  /** Si la ambulancia se pidió como apoyo: cuándo se pidió y cuándo llegó. */
  solicitadaUtc: string | null;
  llegadaUtc: string | null;
  tomasSignosVitales: number;
};

/** Minutos entre la solicitud de la ambulancia y su llegada, o null. */
export function minutosRespuesta(solicitada: string | null, llegada: string | null): number | null {
  if (!solicitada || !llegada) return null;
  return Math.max(0, Math.round((Date.parse(llegada) - Date.parse(solicitada)) / 60_000));
}

/** GET /hospitales (Application/Features/Prehospitalaria/Hospitales.cs HospitalViewModel). */
export type Hospital = {
  id: number;
  nombre: string;
  provinciaId: number | null;
  provincia: string | null;
  isActive: boolean;
  /** Traslados registrados a este centro. */
  atenciones: number;
};

/** Hospital.NombreMaxLength. */
export const HOSPITAL_NOMBRE_MAX = 150;

/** Filtro de GET /prehospitalaria/eventos (FiltroEventosAmbulanciaEnum). */
export const FiltroEventosAmbulancia = { Todos: 1, SinCompletar: 2, SolicitandoApoyo: 3 } as const;
export type FiltroEventosAmbulancia = (typeof FiltroEventosAmbulancia)[keyof typeof FiltroEventosAmbulancia];

/**
 * GET /prehospitalaria/eventos (Application/Features/Prehospitalaria/GetEventosAmbulancia.cs
 * EventoAmbulanciaListItemViewModel): eventos en los que se pidió una ambulancia o participa una.
 */
export type EventoAmbulanciaListItem = {
  eventoId: number;
  estado: EstadoEvento;
  /** Pedido de la unidad en campo sin designar (no es un estado del evento). */
  solicitandoApoyo: boolean;
  fechaHoraReporte: string;
  tipos: string[];
  categorias: CategoriaEvento[];
  direccion: string | null;
  municipio: string;
  provincia: string;
  unidadFicha: string;
  unidadDenominacion: string;
  /** Del pedido más reciente. */
  cantidadPacientes: number | null;
  comentario: string | null;
  totalPersonas: number;
  /** Personas con atención prehospitalaria registrada. */
  atenciones: number;
  /** Primer pedido de ambulancia (null si se designó sin pedido). */
  ambulanciaSolicitadaUtc: string | null;
  /** "Ficha · denominación" de cada ambulancia del evento. */
  ambulancias: string[];
};
