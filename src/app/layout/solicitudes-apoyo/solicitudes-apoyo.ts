import { httpResource } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';

import { environment } from '../../../environments/environment';
import { Permisos } from '../../core/permissions/permisos';
import { AuthService } from '../../core/services/auth.service';
import { AvisosService } from '../../core/services/avisos.service';
import { alCambiar } from '../../core/services/tiempo-real.service';
import { fechaHora } from '../../core/utils/formato';
import { Icon } from '../../shared/components/icon/icon';
import { textoApoyoDesignado, type DesignarApoyoResult } from '../../pages/eventos/asignacion.model';
import { EventoDetalle } from '../../pages/eventos/evento-detalle/evento-detalle';
import { TIPO_APOYO, type SolicitudApoyo, type SolicitudApoyoPendiente } from '../../pages/eventos/eventos.model';
import { DesignarApoyo } from '../../pages/eventos/designar-apoyo/designar-apoyo';

/** Además del aviso en tiempo real, se revisa cada tanto por si se perdió alguno. */
const REVISION_MS = 60_000;

/**
 * Pedidos de apoyo de las unidades en campo (GET /eventos/solicitudes-apoyo), visibles en todas las
 * páginas para quien puede designarlos: ambulancias con prehospitalaria.asignar, grúas con eventos.asignar
 * (la API solo devuelve los tipos del usuario). Llegan al momento por el hub de
 * monitoreo (tipo solicitudes-apoyo); un pedido nuevo también se anuncia con un aviso. Al
 * designar las unidades el pedido queda atendido y desaparece de aquí.
 */
@Component({
  selector: 'app-solicitudes-apoyo',
  standalone: true,
  imports: [Icon, DesignarApoyo, EventoDetalle],
  templateUrl: './solicitudes-apoyo.html',
})
export class SolicitudesApoyo {
  private readonly auth = inject(AuthService);
  private readonly avisos = inject(AvisosService);

  protected readonly fechaHora = fechaHora;
  private readonly puede = computed(
    () => this.auth.hasPermission(Permisos.DesignarAmbulancias) || this.auth.hasPermission(Permisos.AsignarEventos),
  );
  protected readonly TIPO = TIPO_APOYO;

  protected readonly solicitudes = httpResource<SolicitudApoyoPendiente[]>(() =>
    this.puede() ? `${environment.apiUrl}/eventos/solicitudes-apoyo` : undefined,
  );
  protected readonly lista = computed(() => (this.solicitudes.hasValue() ? this.solicitudes.value() : []));

  protected readonly expandido = signal(true);
  /** Pedido que se está atendiendo en el diálogo de designación. */
  protected readonly atendiendo = signal<SolicitudApoyoPendiente | null>(null);
  protected readonly solicitudDialogo = computed<SolicitudApoyo | null>(() => {
    const s = this.atendiendo();
    return s
      ? {
          id: s.id,
          tipo: s.tipo,
          solicitadaUtc: s.solicitadaUtc,
          unidadId: s.unidadId,
          ficha: s.ficha,
          agenteId: 0,
          agente: s.agente,
          cantidadPacientes: s.cantidadPacientes,
          comentario: s.comentario,
          atendidaUtc: null,
        }
      : null;
  });
  protected readonly viendo = signal<number | null>(null);

  /** Ids ya vistos: un pedido nuevo se anuncia una sola vez (null hasta la primera carga). */
  private conocidas: Set<number> | null = null;

  constructor() {
    alCambiar('solicitudes-apoyo', () => this.recargar(), { esperaMs: 500 });
    // Otro operador designó (el pedido se atiende) o el evento se completó/anuló
    alCambiar('eventos', () => this.recargar());

    const intervalo = setInterval(() => this.recargar(), REVISION_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(intervalo));

    effect(() => {
      if (!this.solicitudes.hasValue()) return;
      const actuales = this.solicitudes.value();
      const nuevas = this.conocidas ? actuales.filter((s) => !this.conocidas!.has(s.id)) : [];
      this.conocidas = new Set(actuales.map((s) => s.id));
      for (const s of nuevas) {
        this.expandido.set(true);
        this.avisos.error(`${s.ficha} pide ${TIPO_APOYO[s.tipo].label} para el evento No. ${s.eventoId}.`, {
          label: 'Designar',
          ejecutar: () => this.atendiendo.set(s),
        });
      }
    });
  }

  private recargar(): void {
    if (this.puede()) this.solicitudes.reload();
  }

  protected minutos(s: SolicitudApoyoPendiente): number {
    return Math.max(0, Math.round((Date.now() - Date.parse(s.solicitadaUtc)) / 60_000));
  }

  protected lugar(s: SolicitudApoyoPendiente): string {
    return [s.direccion, s.municipio, s.provincia].filter(Boolean).join(', ');
  }

  protected designadas(rs: DesignarApoyoResult[]): void {
    this.atendiendo.set(null);
    this.avisos.exito(textoApoyoDesignado(rs));
    this.solicitudes.reload();
  }
}
