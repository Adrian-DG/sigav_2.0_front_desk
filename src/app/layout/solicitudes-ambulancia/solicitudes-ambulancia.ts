import { httpResource } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';

import { environment } from '../../../environments/environment';
import { Permisos } from '../../core/permissions/permisos';
import { AuthService } from '../../core/services/auth.service';
import { AvisosService } from '../../core/services/avisos.service';
import { alCambiar } from '../../core/services/tiempo-real.service';
import { fechaHora } from '../../core/utils/formato';
import { Icon } from '../../shared/components/icon/icon';
import { textoAmbulanciasDesignadas, type SolicitarApoyoResult } from '../../pages/eventos/asignacion.model';
import { EventoDetalle } from '../../pages/eventos/evento-detalle/evento-detalle';
import type { SolicitudAmbulancia, SolicitudAmbulanciaPendiente } from '../../pages/eventos/eventos.model';
import { SolicitarAmbulancia } from '../../pages/eventos/solicitar-ambulancia/solicitar-ambulancia';

/** Además del aviso en tiempo real, se revisa cada tanto por si se perdió alguno. */
const REVISION_MS = 60_000;

/**
 * Pedidos de ambulancia de las unidades en campo (GET /eventos/solicitudes-ambulancia), visibles en
 * todas las páginas para quien puede designarlas (prehospitalaria.asignar). Llegan al momento por el hub de
 * monitoreo (tipo solicitudes-ambulancia); un pedido nuevo también se anuncia con un aviso. Al
 * designar las ambulancias el pedido queda atendido y desaparece de aquí.
 */
@Component({
  selector: 'app-solicitudes-ambulancia',
  standalone: true,
  imports: [Icon, SolicitarAmbulancia, EventoDetalle],
  templateUrl: './solicitudes-ambulancia.html',
})
export class SolicitudesAmbulancia {
  private readonly auth = inject(AuthService);
  private readonly avisos = inject(AvisosService);

  protected readonly fechaHora = fechaHora;
  private readonly puede = computed(() => this.auth.hasPermission(Permisos.DesignarAmbulancias));

  protected readonly solicitudes = httpResource<SolicitudAmbulanciaPendiente[]>(() =>
    this.puede() ? `${environment.apiUrl}/eventos/solicitudes-ambulancia` : undefined,
  );
  protected readonly lista = computed(() => (this.solicitudes.hasValue() ? this.solicitudes.value() : []));

  protected readonly expandido = signal(true);
  /** Pedido que se está atendiendo en el diálogo de designación. */
  protected readonly atendiendo = signal<SolicitudAmbulanciaPendiente | null>(null);
  protected readonly solicitudDialogo = computed<SolicitudAmbulancia | null>(() => {
    const s = this.atendiendo();
    return s
      ? {
          id: s.id,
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
    alCambiar('solicitudes-ambulancia', () => this.recargar(), { esperaMs: 500 });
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
        this.avisos.error(`${s.ficha} pide ambulancia para el evento No. ${s.eventoId}.`, {
          label: 'Designar',
          ejecutar: () => this.atendiendo.set(s),
        });
      }
    });
  }

  private recargar(): void {
    if (this.puede()) this.solicitudes.reload();
  }

  protected minutos(s: SolicitudAmbulanciaPendiente): number {
    return Math.max(0, Math.round((Date.now() - Date.parse(s.solicitadaUtc)) / 60_000));
  }

  protected lugar(s: SolicitudAmbulanciaPendiente): string {
    return [s.direccion, s.municipio, s.provincia].filter(Boolean).join(', ');
  }

  protected designadas(rs: SolicitarApoyoResult[]): void {
    this.atendiendo.set(null);
    this.avisos.exito(textoAmbulanciasDesignadas(rs));
    this.solicitudes.reload();
  }
}
