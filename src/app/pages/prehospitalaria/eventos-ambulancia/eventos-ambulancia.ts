import { httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, model, output, signal } from '@angular/core';

import { environment } from '../../../../environments/environment';
import type { PagedResult } from '../../../core/models/paged-result';
import { Permisos } from '../../../core/permissions/permisos';
import { AuthService } from '../../../core/services/auth.service';
import { AvisosService } from '../../../core/services/avisos.service';
import { alCambiar } from '../../../core/services/tiempo-real.service';
import { fechaHora, mensajeDeError } from '../../../core/utils/formato';
import { Badge } from '../../../shared/components/badge/badge';
import { EstadoLista } from '../../../shared/components/estado-lista/estado-lista';
import { Paginador } from '../../../shared/components/paginador/paginador';
import { textoApoyoDesignado, type DesignarApoyoResult } from '../../eventos/asignacion.model';
import { CATEGORIA_EVENTO, ESTADO_EVENTO, TipoApoyo } from '../../eventos/eventos.model';
import { DesignarApoyo } from '../../eventos/designar-apoyo/designar-apoyo';
import { FiltroEventosAmbulancia, type EventoAmbulanciaListItem } from '../prehospitalaria.model';

const TAMANO_PAGINA = 5;

/**
 * Eventos en los que se pidió una ambulancia o participa una, sean o no accidentes
 * (GET /prehospitalaria/eventos). El call center (R5) los ve en Eventos. Primero los que esperan que se
 * designe la ambulancia ("Solicitando apoyo"); con prehospitalaria.asignar, esos tienen el botón
 * Designar. Un clic en la fila abre el detalle del evento (emite su id).
 */
@Component({
  selector: 'app-eventos-ambulancia',
  standalone: true,
  imports: [Badge, EstadoLista, Paginador, DesignarApoyo],
  template: `
    <section class="overflow-hidden rounded-2xl border border-neutral-100 bg-white shadow-sm" aria-labelledby="eventos-ambulancia-titulo">
      <header class="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3">
        <div>
          <h2 id="eventos-ambulancia-titulo" class="text-sm font-bold text-neutral-900">Eventos con ambulancia</h2>
          <p class="text-xs text-neutral-500">Eventos en que una unidad en campo pidió ambulancia o participa una.</p>
        </div>
        <div class="flex gap-1" role="group" aria-label="Qué eventos mostrar">
          @for (o of opciones; track o.valor) {
            <button
              type="button"
              class="min-h-8 rounded-lg px-3 text-xs font-bold transition-colors"
              [class]="filtro() === o.valor ? 'bg-primary-500 text-white' : 'bg-neutral-50 text-neutral-700 hover:bg-neutral-100'"
              [attr.aria-pressed]="filtro() === o.valor"
              (click)="filtro.set(o.valor)"
            >
              {{ o.label }}
            </button>
          }
        </div>
      </header>

      <app-estado-lista
        [cargando]="eventos.isLoading()"
        [error]="error()"
        [hayDatos]="!!resultado()?.items?.length"
        tituloVacio="No hay eventos"
        [textoVacio]="textoVacio()"
        (reintentar)="eventos.reload()"
      >
        @if (resultado(); as r) {
          <div class="overflow-x-auto">
            <table class="tabla">
              <thead>
                <tr>
                  <th>Evento</th>
                  <th>Ubicación</th>
                  <th>Unidad que reportó</th>
                  <th>Ambulancia</th>
                </tr>
              </thead>
              <tbody>
                @for (a of r.items; track a.eventoId) {
                  <tr class="cursor-pointer" (click)="abrir.emit(a.eventoId)">
                    <td class="min-w-56">
                      <p class="text-xs text-neutral-500">
                        <span class="font-bold text-neutral-900">#{{ a.eventoId }}</span> · {{ fechaHora(a.fechaHoraReporte) }}
                      </p>
                      <div class="mt-1 flex flex-wrap items-center gap-1">
                        <app-badge [tono]="ESTADO[a.estado].tono">{{ ESTADO[a.estado].label }}</app-badge>
                        @if (a.solicitandoApoyo) {
                          <app-badge tono="warning">Solicitando apoyo</app-badge>
                        }
                        @for (c of a.categorias; track c) {
                          <app-badge [tono]="CATEGORIA[c].tono">{{ CATEGORIA[c].label }}</app-badge>
                        }
                      </div>
                      <p class="mt-1 text-xs font-semibold text-neutral-900">{{ a.tipos.join(', ') }}</p>
                    </td>
                    <td class="min-w-48">
                      <p class="text-neutral-900">{{ a.municipio }}, {{ a.provincia }}</p>
                      @if (a.direccion) {
                        <p class="line-clamp-1 max-w-xs text-xs text-neutral-500" [title]="a.direccion">{{ a.direccion }}</p>
                      }
                    </td>
                    <td class="min-w-44">
                      <p class="text-neutral-900">{{ a.unidadFicha }}</p>
                      <p class="text-xs text-neutral-500">{{ a.unidadDenominacion }}</p>
                    </td>
                    <td class="min-w-56">
                      @if (a.ambulancias.length) {
                        @for (amb of a.ambulancias; track amb) {
                          <p class="text-neutral-900">{{ amb }}</p>
                        }
                      } @else if (a.solicitandoApoyo) {
                        <p class="text-xs font-semibold text-warning-700">
                          Solicitada {{ a.cantidadPacientes ? 'para ' + a.cantidadPacientes + (a.cantidadPacientes === 1 ? ' paciente' : ' pacientes') : '' }}
                        </p>
                      }
                      @if (a.comentario && a.solicitandoApoyo) {
                        <p class="line-clamp-2 max-w-xs text-xs text-neutral-500" [title]="a.comentario">{{ a.comentario }}</p>
                      }
                      <p class="text-xs text-neutral-500">
                        {{ a.atenciones }} de {{ a.totalPersonas }} {{ a.totalPersonas === 1 ? 'persona atendida' : 'personas atendidas' }}
                      </p>
                      @if (a.solicitandoApoyo && !puedeDesignar()) {
                        <p class="mt-1 text-xs text-neutral-400">Requiere el permiso «Designar ambulancias» para asignarla.</p>
                      } @else if (a.solicitandoApoyo) {
                        <button
                          type="button"
                          class="mt-1 min-h-8 rounded-lg bg-primary-500 px-3 text-xs font-bold text-white hover:bg-primary-600"
                          (click)="$event.stopPropagation(); designando.set(a.eventoId)"
                        >
                          Asignar ambulancia
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <app-paginador [pagina]="pagina()" [tamano]="tamano" [total]="r.totalCount" (paginaChange)="pagina.set($event)" />
        }
      </app-estado-lista>
    </section>

    <app-designar-apoyo [eventoId]="designando()" [tipo]="TipoApoyo.Ambulancia" (cerrar)="designando.set(null)" (designada)="designada($event)" />
  `,
})
export class EventosAmbulancia {
  private readonly auth = inject(AuthService);
  private readonly avisos = inject(AvisosService);

  /** Evento a abrir en el detalle. */
  readonly abrir = output<number>();

  protected readonly ESTADO = ESTADO_EVENTO;
  protected readonly CATEGORIA = CATEGORIA_EVENTO;
  protected readonly fechaHora = fechaHora;
  protected readonly tamano = TAMANO_PAGINA;
  protected readonly TipoApoyo = TipoApoyo;
  protected readonly opciones = [
    { label: 'Solicitando apoyo', valor: FiltroEventosAmbulancia.SolicitandoApoyo },
    { label: 'Sin completar', valor: FiltroEventosAmbulancia.SinCompletar },
    { label: 'Todos', valor: FiltroEventosAmbulancia.Todos },
  ];

  /** Qué eventos se muestran; la página lo cambia con su botón «Solicitando apoyo». */
  readonly filtro = model<FiltroEventosAmbulancia>(FiltroEventosAmbulancia.SinCompletar);
  /** Se designó una ambulancia (la página actualiza su contador). */
  readonly asignada = output();
  protected readonly pagina = linkedSignal<FiltroEventosAmbulancia, number>({ source: () => this.filtro(), computation: () => 1 });
  protected readonly puedeDesignar = computed(() => this.auth.hasPermission(Permisos.DesignarAmbulancias));
  /** Evento para el que está abierto el diálogo de designar ambulancia (null: cerrado). */
  protected readonly designando = signal<number | null>(null);

  protected readonly eventos = httpResource<PagedResult<EventoAmbulanciaListItem>>(() => ({
    url: `${environment.apiUrl}/prehospitalaria/eventos`,
    params: { page: this.pagina(), size: TAMANO_PAGINA, filtro: this.filtro() },
  }));
  protected readonly resultado = linkedSignal<PagedResult<EventoAmbulanciaListItem> | undefined, PagedResult<EventoAmbulanciaListItem> | undefined>({
    source: () => (this.eventos.hasValue() ? this.eventos.value() : undefined),
    computation: (nuevo, previo) => nuevo ?? previo?.value,
  });
  protected readonly error = computed(() => mensajeDeError(this.eventos.error()));
  protected readonly textoVacio = computed(() => {
    switch (this.filtro()) {
      case FiltroEventosAmbulancia.SolicitandoApoyo:
        return 'Ninguna unidad en campo espera que se le designe una ambulancia.';
      case FiltroEventosAmbulancia.SinCompletar:
        return 'No hay eventos sin completar con ambulancia pedida o asignada.';
      default:
        return 'Aún no hay eventos con ambulancia.';
    }
  });

  constructor() {
    // Un pedido nuevo desde la app o una ambulancia designada aparecen sin recargar
    alCambiar('eventos', () => this.eventos.reload());
    alCambiar('solicitudes-apoyo', () => this.eventos.reload());
  }

  protected designada(rs: DesignarApoyoResult[]): void {
    this.designando.set(null);
    this.avisos.exito(textoApoyoDesignado(rs));
    this.eventos.reload();
    this.asignada.emit();
  }
}
