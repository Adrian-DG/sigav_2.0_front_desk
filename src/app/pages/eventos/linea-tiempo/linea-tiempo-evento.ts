import { httpResource } from '@angular/common/http';
import { Component, computed, input, output, signal } from '@angular/core';

import { environment } from '../../../../environments/environment';
import { alCambiar } from '../../../core/services/tiempo-real.service';
import { duracion, fechaHora, hora, mensajeDeError } from '../../../core/utils/formato';
import { Badge } from '../../../shared/components/badge/badge';
import { Button } from '../../../shared/components/button/button';
import { Dialogo } from '../../../shared/components/dialogo/dialogo';
import { Icon, type IconName } from '../../../shared/components/icon/icon';
import { ESTADO_EVENTO, EstadoTiempo, type LineaTiempoEvento as Linea } from '../eventos.model';

type Indicador = Linea['indicadores'][number];
type Hito = Linea['hitos'][number];

/** Color y texto de un tiempo frente a su meta. */
const ESTADO_TIEMPO: Record<EstadoTiempo, { texto: string; tarjeta: string; valor: string } | null> = {
  [EstadoTiempo.SinMeta]: null,
  [EstadoTiempo.Dentro]: { texto: 'Dentro de la meta', tarjeta: 'border-secondary-200 bg-secondary-50', valor: 'text-secondary-700' },
  [EstadoTiempo.Fuera]: { texto: 'Fuera de la meta', tarjeta: 'border-danger-200 bg-danger-50', valor: 'text-danger-700' },
  [EstadoTiempo.EnEspera]: { texto: 'En espera', tarjeta: 'border-warning-200 bg-warning-50', valor: 'text-warning-800' },
  [EstadoTiempo.Vencido]: { texto: 'En espera · meta vencida', tarjeta: 'border-danger-300 bg-danger-50', valor: 'text-danger-700' },
};

const ICONO_HITO: Record<string, IconName> = {
  reportado: 'notificacion',
  registrado: 'asignar',
  llegada: 'ubicacion',
  apoyoSolicitado: 'notificacion',
  apoyoDesignado: 'asignar',
  apoyoLlegada: 'ubicacion',
  apoyoRetirado: 'salir',
  evidencia: 'camara',
  completado: 'completado',
  recibido: 'notificacion',
  enCamino: 'ubicacion',
};

/**
 * Línea de tiempo de un evento (GET /eventos/{id}/linea-tiempo) en un diálogo; se abre cuando
 * `eventoId` no es null. Arriba los tiempos clave frente a sus metas; abajo los momentos en orden con
 * el tiempo entre uno y otro. Se actualiza en tiempo real mientras el evento sigue abierto.
 */
@Component({
  selector: 'app-linea-tiempo-evento',
  standalone: true,
  imports: [Dialogo, Badge, Button, Icon],
  templateUrl: './linea-tiempo-evento.html',
})
export class LineaTiempoEvento {
  readonly eventoId = input<number | null>(null);
  readonly cerrar = output();

  protected readonly ESTADO = ESTADO_EVENTO;
  protected readonly ESTADO_TIEMPO = ESTADO_TIEMPO;
  protected readonly fechaHora = fechaHora;
  protected readonly hora = hora;
  protected readonly duracion = duracion;

  protected readonly linea = httpResource<Linea>(() => {
    const id = this.eventoId();
    return id === null ? undefined : `${environment.apiUrl}/eventos/${id}/linea-tiempo`;
  });
  protected readonly error = computed(() => mensajeDeError(this.linea.error()));
  protected readonly datos = computed(() =>
    this.linea.hasValue() && this.linea.value().eventoId === this.eventoId() ? this.linea.value() : null,
  );

  /** Las evidencias (fotos, firmas) se pliegan: son muchas y no marcan un paso del evento. */
  protected readonly verEvidencias = signal(false);
  protected readonly totalEvidencias = computed(() => this.datos()?.hitos.filter((h) => h.menor).length ?? 0);
  protected readonly hitos = computed(() => {
    const hitos = this.datos()?.hitos ?? [];
    return this.verEvidencias() ? hitos : hitos.filter((h) => !h.menor);
  });
  /** Los momentos caen en varios días: la fecha completa en el primero y al cambiar de día. */
  protected readonly conFecha = computed(() => {
    const dias = this.hitos().map((h) => new Date(h.fechaUtc).toLocaleDateString('es-DO', { timeZone: 'America/Santo_Domingo' }));
    return dias.map((d, i) => i === 0 || d !== dias[i - 1]);
  });

  protected readonly abierto = computed(() => {
    const d = this.datos();
    return !!d && d.isActive && d.estado !== 3;
  });

  constructor() {
    alCambiar('eventos', () => this.linea.reload(), { id: () => this.eventoId() });
  }

  protected icono(h: Hito): IconName {
    if (h.tipoApoyo === 1 && h.tipo === 'apoyoDesignado') return 'ambulancia';
    if (h.tipoApoyo === 2 && h.tipo === 'apoyoDesignado') return 'grua';
    return ICONO_HITO[h.tipo] ?? 'detalle';
  }

  protected esFinal(h: Hito): boolean {
    return h.tipo === 'completado';
  }

  protected meta(i: Indicador): string | null {
    return i.metaMinutos === null ? null : `Meta ${duracion(i.metaMinutos)}`;
  }
}
