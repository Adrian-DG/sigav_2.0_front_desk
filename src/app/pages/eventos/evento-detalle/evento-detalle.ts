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
import { textoApoyoDesignado, type DesignarApoyoResult } from '../asignacion.model';
import {
  CANAL_REPORTE,
  CATEGORIA_EVENTO,
  ESTADO_EVENTO,
  EstadoEvento,
  type CambioUnidadEvento,
  type EventoDetalle as Detalle,
  PRIORIDAD_EVENTO,
  PrioridadEvento,
  ROL_CIUDADANO,
  ROL_UNIDAD,
  SEXO,
  TIPO_APOYO,
  TIPO_EVIDENCIA,
  TipoApoyo,
} from '../eventos.model';
import { DesignarApoyo } from '../designar-apoyo/designar-apoyo';
import { CorregirEvento } from '../corregir-evento/corregir-evento';
import { HistorialEvento } from '../historial-evento/historial-evento';
import { PrioridadEventoDialogo } from '../prioridad-evento/prioridad-evento';
import { ReasignarEvento } from '../reasignar-evento/reasignar-evento';
import { EvidenciaImagen } from './evidencia-imagen';

type Evidencia = Detalle['evidencias'][number];
type Ciudadano = Detalle['ciudadanos'][number];

/**
 * Detalle de un evento (GET /eventos/{id}) en un diálogo; se abre cuando `eventoId` no es null. Con el
 * permiso prehospitalaria.ver la API incluye la atención clínica de los pacientes de la ambulancia
 * (`pacienteId` la resalta). En un evento sin completar se designa la ambulancia (prehospitalaria.asignar)
 * o la grúa (eventos.asignar).
 */
@Component({
  selector: 'app-evento-detalle',
  standalone: true,
  imports: [
    Dialogo,
    DialogoAcciones,
    Badge,
    Button,
    Icon,
    EvidenciaImagen,
    AtencionDetalle,
    DesignarApoyo,
    CorregirEvento,
    HistorialEvento,
    ReasignarEvento,
    PrioridadEventoDialogo,
  ],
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
  protected readonly PRIORIDAD = PRIORIDAD_EVENTO;
  protected readonly PrioridadEvento = PrioridadEvento;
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

  // ------------------------------------------------ Designar apoyo: ambulancia (prehospitalaria.asignar) o grúa (eventos.asignar)

  protected readonly TIPO_APOYO = TIPO_APOYO;
  /** Tipos de apoyo que el usuario puede designar en este evento (activo y sin completar). */
  protected readonly tiposDesignables = computed<TipoApoyo[]>(() => {
    const e = this.detalle();
    if (!e || !e.isActive || e.estado === EstadoEvento.Completado) return [];
    const tipos: TipoApoyo[] = [];
    if (this.auth.hasPermission(Permisos.DesignarAmbulancias)) tipos.push(TipoApoyo.Ambulancia);
    if (this.auth.hasPermission(Permisos.AsignarEventos)) tipos.push(TipoApoyo.Grua);
    return tipos;
  });
  /** Tipo de apoyo cuyo diálogo de designación está abierto (null: cerrado). */
  protected readonly designando = signal<TipoApoyo | null>(null);
  /** Pedidos de la unidad en campo aún sin atender (cualquier tipo: "Solicitando apoyo"). */
  protected readonly solicitudPendiente = computed(() => this.detalle()?.solicitudesApoyo?.find((s) => !s.atendidaUtc) ?? null);
  /** Pedido pendiente del tipo que se está designando (se muestra en el diálogo). */
  protected readonly solicitudADesignar = computed(() => {
    const tipo = this.designando();
    return tipo === null ? null : (this.detalle()?.solicitudesApoyo?.find((s) => !s.atendidaUtc && s.tipo === tipo) ?? null);
  });

  protected apoyoDesignado(rs: DesignarApoyoResult[]): void {
    this.designando.set(null);
    this.avisos.exito(textoApoyoDesignado(rs));
    this.evento.reload();
  }

  // ------------------------------------------------ Acciones de la central: histórico, reasignar, prioridad y correcciones

  protected readonly puedeVerHistorial = this.auth.hasPermission(Permisos.HistorialEventos);
  protected readonly puedeCorregir = this.auth.hasPermission(Permisos.CorregirEventos);
  /** Reasignar y cambiar la prioridad: call center, evento activo sin completar. */
  protected readonly puedeGestionar = computed(() => {
    const e = this.detalle();
    return !!e && e.isActive && e.estado !== EstadoEvento.Completado && this.auth.hasPermission(Permisos.AsignarEventos);
  });
  protected readonly principal = computed(() => this.detalle()?.unidades.find((u) => u.rol === 1) ?? null);

  protected readonly verHistorial = signal(false);
  protected readonly reasignando = signal(false);
  protected readonly priorizando = signal(false);
  protected readonly corrigiendoPersona = signal<Ciudadano | null>(null);
  protected readonly corrigiendoVehiculo = signal<Detalle['vehiculos'][number] | null>(null);

  protected reasignado(r: CambioUnidadEvento): void {
    this.reasignando.set(false);
    this.avisos.exito(
      r.notificada
        ? `Evento No. ${r.eventoId} reasignado a ${r.ficha}. Aviso enviado: falta que la unidad confirme que lo vio.`
        : `Evento No. ${r.eventoId} reasignado a ${r.ficha}. La app de la unidad no está al frente: la alerta le llega con su próximo envío de ubicación (~30 s) o al abrirla.`,
    );
    this.evento.reload();
  }

  protected prioridadCambiada(p: PrioridadEvento): void {
    this.priorizando.set(false);
    this.avisos.exito(`Prioridad ${PRIORIDAD_EVENTO[p].label.toLowerCase()}.`);
    this.evento.reload();
  }

  protected corregido(r: { cambio: boolean; foto: boolean }): void {
    this.corrigiendoPersona.set(null);
    this.corrigiendoVehiculo.set(null);
    const foto = r.foto ? ' Se agregó la foto.' : '';
    this.avisos.exito(r.cambio ? `Corrección guardada en el histórico.${foto}` : `Los datos ya eran esos: no hubo cambios.${foto}`);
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
