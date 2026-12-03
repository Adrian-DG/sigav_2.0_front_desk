import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';

import { environment } from '../../../../environments/environment';
import { Permisos } from '../../../core/permissions/permisos';
import { AuthService } from '../../../core/services/auth.service';
import { AvisosService } from '../../../core/services/avisos.service';
import { alCambiar } from '../../../core/services/tiempo-real.service';
import { fechaHora, mensajeDeError } from '../../../core/utils/formato';
import { Badge } from '../../../shared/components/badge/badge';
import { Button } from '../../../shared/components/button/button';
import { Dialogo, DialogoAcciones } from '../../../shared/components/dialogo/dialogo';
import { Icon } from '../../../shared/components/icon/icon';
import { AtencionDetalle } from '../../prehospitalaria/atencion-detalle/atencion-detalle';
import { minutosRespuesta } from '../../prehospitalaria/prehospitalaria.model';
import { textoAmbulanciasDesignadas, type SolicitarApoyoResult } from '../asignacion.model';
import {
  CANAL_REPORTE,
  CATEGORIA_EVENTO,
  ESTADO_EVENTO,
  EstadoEvento,
  type EventoDetalle as Detalle,
  ROL_CIUDADANO,
  ROL_UNIDAD,
  SEXO,
  TIPO_EVIDENCIA,
} from '../eventos.model';
import { SolicitarAmbulancia } from '../solicitar-ambulancia/solicitar-ambulancia';
import { EvidenciaImagen } from './evidencia-imagen';

type Evidencia = Detalle['evidencias'][number];
type Ciudadano = Detalle['ciudadanos'][number];

/**
 * Detalle de un evento (GET /eventos/{id}) en un diálogo; se abre cuando `eventoId` no es null. Con el
 * permiso prehospitalaria.ver la API incluye la atención clínica de los pacientes de la ambulancia
 * (`pacienteId` la resalta); con prehospitalaria.asignar, un evento sin completar permite designar una ambulancia.
 */
@Component({
  selector: 'app-evento-detalle',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Badge, Button, Icon, EvidenciaImagen, AtencionDetalle, SolicitarAmbulancia],
  templateUrl: './evento-detalle.html',
})
export class EventoDetalle {
  readonly eventoId = input<number | null>(null);
  /** Persona del evento cuya atención prehospitalaria se resalta (al abrirlo desde Prehospitalaria). */
  readonly pacienteId = input<number | null>(null);
  readonly cerrar = output();

  private readonly auth = inject(AuthService);
  private readonly avisos = inject(AvisosService);
  protected readonly minutosRespuesta = minutosRespuesta;

  protected readonly ESTADO = ESTADO_EVENTO;
  protected readonly CATEGORIA = CATEGORIA_EVENTO;
  protected readonly CANAL = CANAL_REPORTE;
  protected readonly ROL_UNIDAD = ROL_UNIDAD;
  protected readonly ROL_CIUDADANO = ROL_CIUDADANO;
  protected readonly SEXO = SEXO;
  protected readonly TIPO_EVIDENCIA = TIPO_EVIDENCIA;
  protected readonly fechaHora = fechaHora;

  protected readonly evento = httpResource<Detalle>(() => {
    const id = this.eventoId();
    return id === null ? undefined : `${environment.apiUrl}/eventos/${id}`;
  });
  protected readonly error = computed(() => mensajeDeError(this.evento.error()));
  /** Solo el del evento pedido: al abrir otro no se ve por un instante el anterior. */
  protected readonly detalle = computed(() =>
    this.evento.hasValue() && this.evento.value().id === this.eventoId() ? this.evento.value() : null,
  );

  constructor() {
    // El evento abierto se actualiza si la unidad lo inicia, agrega evidencias o lo completa
    alCambiar('eventos', () => this.evento.reload(), { id: () => this.eventoId() });
  }

  /** Pacientes con atención prehospitalaria (solo llegan con el permiso prehospitalaria.ver). */
  protected readonly atendidos = computed<Ciudadano[]>(() => (this.detalle()?.ciudadanos ?? []).filter((c) => !!c.atencion));

  // ------------------------------------------------ Designar ambulancia (prehospitalaria.asignar)

  protected readonly puedeSolicitarAmbulancia = computed(() => {
    const e = this.detalle();
    return !!e && e.isActive && e.estado !== EstadoEvento.Completado && this.auth.hasPermission(Permisos.DesignarAmbulancias);
  });
  /** Evento para el que está abierto el diálogo de solicitud (null: cerrado). */
  protected readonly solicitandoAmbulancia = signal<number | null>(null);
  /** Pedido de la unidad en campo aún sin atender (se muestra al designar). */
  protected readonly solicitudPendiente = computed(
    () => this.detalle()?.solicitudesAmbulancia?.find((s) => !s.atendidaUtc) ?? null,
  );

  protected ambulanciaSolicitada(rs: SolicitarApoyoResult[]): void {
    this.solicitandoAmbulancia.set(null);
    this.avisos.exito(textoAmbulanciasDesignadas(rs));
    this.evento.reload();
  }

  /** Evidencia mostrada en grande (null: la cuadrícula de miniaturas). */
  protected readonly ampliada = linkedSignal<number | null, Evidencia | null>({
    source: () => this.eventoId(),
    computation: () => null,
  });

  protected archivo(e: Detalle, ev: Evidencia): string {
    return `${environment.apiUrl}/eventos/${e.id}/evidencias/${ev.id}/archivo`;
  }

  /** "Foto de la cédula · Ramón Gómez", "Foto de la placa · A123456". */
  protected titulo(e: Detalle, ev: Evidencia): string {
    const tipo = TIPO_EVIDENCIA[ev.tipo] ?? 'Evidencia';
    const persona = ev.ciudadanoId === null ? undefined : e.ciudadanos.find((c) => c.id === ev.ciudadanoId);
    const de = persona ? this.nombre(persona) : this.vehiculo(e, ev.vehiculoId);
    return de ? `${tipo} · ${de}` : tipo;
  }

  protected tamano(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  protected mapa(e: Detalle): string {
    return `https://www.google.com/maps?q=${e.latitud},${e.longitud}`;
  }

  protected nombre(c: Ciudadano): string {
    return `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || 'Persona no identificada';
  }

  /** Placa y descripción; sin marca/modelo la API describe el vehículo con la placa, que no se repite. */
  protected describir(v: Detalle['vehiculos'][number]): string {
    if (!v.placa) return v.descripcion || 'Sin placa';
    return v.descripcion && v.descripcion !== v.placa ? `${v.placa} · ${v.descripcion}` : v.placa;
  }

  /** Nombres de los tipos atendidos a un vehículo o persona (un backend anterior no los envía). */
  protected tiposDe(e: Detalle, ids: number[] | undefined): string[] {
    return (ids ?? []).map((id) => e.tipos.find((t) => t.id === id)?.nombre).filter((n): n is string => !!n);
  }

  protected vehiculo(e: Detalle, id: number | null): string | null {
    const v = id === null ? undefined : e.vehiculos.find((x) => x.id === id);
    return v ? this.describir(v) : null;
  }
}
