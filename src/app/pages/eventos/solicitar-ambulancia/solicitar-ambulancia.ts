import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';

import { environment } from '../../../../environments/environment';
import { mensajeDeError } from '../../../core/utils/formato';
import { Badge } from '../../../shared/components/badge/badge';
import { Button } from '../../../shared/components/button/button';
import { Dialogo, DialogoAcciones } from '../../../shared/components/dialogo/dialogo';
import { Icon } from '../../../shared/components/icon/icon';
import { ESTADOS } from '../../unidades-mapa/unidades-mapa.model';
import {
  describirAgente,
  ocupacionAgente,
  type SolicitarApoyoResult,
  type UnidadDisponibilidad,
} from '../asignacion.model';

/**
 * Pide una ambulancia como apoyo de un evento sin completar (POST /eventos/{id}/apoyos). Ofrece las
 * ambulancias con sesión abierta en la app que aún no participan (GET /eventos/{id}/ambulancias):
 * primero las del tramo del evento y las disponibles. La ambulancia queda como "Apoyo solicitado" y
 * recibe la notificación si tiene la app conectada; al llegar lo confirma desde la app.
 */
@Component({
  selector: 'app-solicitar-ambulancia',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Button, Badge, Icon],
  templateUrl: './solicitar-ambulancia.html',
})
export class SolicitarAmbulancia {
  private readonly http = inject(HttpClient);

  /** Evento al que se pide el apoyo; null: cerrado. */
  readonly eventoId = input<number | null>(null);
  readonly cerrar = output();
  readonly solicitada = output<SolicitarApoyoResult>();

  protected readonly ESTADOS = ESTADOS;
  protected readonly describirAgente = describirAgente;
  protected readonly ocupacionAgente = ocupacionAgente;

  protected readonly ambulancias = httpResource<UnidadDisponibilidad[]>(() => {
    const id = this.eventoId();
    return id === null ? undefined : `${environment.apiUrl}/eventos/${id}/ambulancias`;
  });
  protected readonly lista = computed(() => (this.ambulancias.hasValue() ? this.ambulancias.value() : []));
  protected readonly errorLista = computed(() => mensajeDeError(this.ambulancias.error()));

  protected readonly unidadId = signal<number | null>(null);
  /** Al elegir otra ambulancia: su primer agente libre. */
  protected readonly agenteId = linkedSignal<number | null, number | null>({
    source: () => this.unidadId(),
    computation: (id) => this.lista().find((u) => u.unidadId === id)?.agentes.find((a) => a.disponible)?.agenteId ?? null,
  });
  protected readonly elegida = computed(() => this.lista().find((u) => u.unidadId === this.unidadId()) ?? null);

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Cada vez que se abre: sin selección
    effect(() => {
      if (this.eventoId() === null) return;
      untracked(() => {
        this.unidadId.set(null);
        this.error.set(null);
        this.enviando.set(false);
      });
    });
  }

  protected elegir(u: UnidadDisponibilidad): void {
    if (!u.disponible) return;
    this.unidadId.set(u.unidadId);
    this.error.set(null);
  }

  protected solicitar(): void {
    const eventoId = this.eventoId();
    const unidadId = this.unidadId();
    if (eventoId === null || this.enviando()) return;
    if (unidadId === null) {
      this.error.set('Seleccione la ambulancia.');
      return;
    }

    this.enviando.set(true);
    this.error.set(null);
    this.http
      .post<SolicitarApoyoResult>(`${environment.apiUrl}/eventos/${eventoId}/apoyos`, { unidadId, agenteId: this.agenteId() })
      .subscribe({
        next: (resultado) => {
          this.enviando.set(false);
          this.solicitada.emit(resultado);
        },
        error: (error: unknown) => {
          this.enviando.set(false);
          // 409: la ambulancia cerró sesión o tomó otro evento mientras se elegía
          this.error.set(mensajeDeError(error) ?? 'No se pudo solicitar la ambulancia.');
          this.ambulancias.reload();
        },
      });
  }
}
