import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';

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
  type DesignarApoyoResult,
  type UnidadDisponibilidad,
} from '../asignacion.model';
import { TIPO_APOYO, TipoApoyo, type SolicitudApoyo } from '../eventos.model';

/**
 * Designa una o varias unidades de apoyo del mismo tipo (ambulancias o grúas) a un evento sin completar (POST
 * /eventos/{id}/apoyos, una vez por unidad). Ofrece las unidades del tipo con sesión abierta en la app
 * que aún no participan (GET /eventos/{id}/unidades-apoyo?tipo=): primero las del tramo del evento y las
 * disponibles. Cada una queda como "Apoyo solicitado" y recibe la notificación si tiene la app
 * conectada. Si la unidad en campo pidió el apoyo (`solicitud`), se muestra lo que reportó. Ambulancias:
 * Prehospitalaria (prehospitalaria.asignar); grúas: el call center (eventos.asignar).
 */
@Component({
  selector: 'app-designar-apoyo',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Button, Badge, Icon],
  templateUrl: './designar-apoyo.html',
})
export class DesignarApoyo {
  private readonly http = inject(HttpClient);

  /** Evento al que se designan las unidades; null: cerrado. */
  readonly eventoId = input<number | null>(null);
  /** Pedido de la unidad en campo que se está atendiendo (opcional). */
  readonly solicitud = input<SolicitudApoyo | null>(null);
  /** Tipo de apoyo que se designa (sin indicar, el del pedido o ambulancia). */
  readonly tipo = input<TipoApoyo | null>(null);
  readonly cerrar = output();
  /** Las unidades designadas (al menos una). */
  readonly designada = output<DesignarApoyoResult[]>();

  protected readonly ESTADOS = ESTADOS;
  /** Tipo efectivo: el indicado, el del pedido o ambulancia. */
  protected readonly tipoApoyo = computed<TipoApoyo>(() => this.tipo() ?? this.solicitud()?.tipo ?? TipoApoyo.Ambulancia);
  protected readonly nombre = computed(() => TIPO_APOYO[this.tipoApoyo()]);
  protected readonly describirAgente = describirAgente;
  protected readonly ocupacionAgente = ocupacionAgente;
  protected readonly sinNotificaciones = (u: UnidadDisponibilidad) => !u.conectadaNotificaciones;

  protected readonly unidades = httpResource<UnidadDisponibilidad[]>(() => {
    const id = this.eventoId();
    return id === null ? undefined : { url: `${environment.apiUrl}/eventos/${id}/unidades-apoyo`, params: { tipo: this.tipoApoyo() } };
  });
  protected readonly lista = computed(() => (this.unidades.hasValue() ? this.unidades.value() : []));
  protected readonly errorLista = computed(() => mensajeDeError(this.unidades.error()));

  /** Unidades marcadas, en el orden en que se eligieron. */
  protected readonly seleccion = signal<number[]>([]);
  /** Agente elegido por unidad (sin entrada: su primer agente libre). */
  private readonly agentesElegidos = signal<Record<number, number>>({});
  protected readonly elegidas = computed(() =>
    this.seleccion()
      .map((id) => this.lista().find((u) => u.unidadId === id))
      .filter((u): u is UnidadDisponibilidad => !!u),
  );

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Ya designadas en este intento (si otra falla, no se vuelven a enviar). */
  private hechas: DesignarApoyoResult[] = [];

  constructor() {
    // Cada vez que se abre: sin selección
    effect(() => {
      if (this.eventoId() === null) return;
      untracked(() => {
        this.seleccion.set([]);
        this.agentesElegidos.set({});
        this.error.set(null);
        this.enviando.set(false);
        this.hechas = [];
      });
    });
  }

  protected marcada(u: UnidadDisponibilidad): boolean {
    return this.seleccion().includes(u.unidadId);
  }

  protected alternar(u: UnidadDisponibilidad): void {
    if (!u.disponible || this.enviando()) return;
    this.seleccion.update((s) => (s.includes(u.unidadId) ? s.filter((id) => id !== u.unidadId) : [...s, u.unidadId]));
    this.error.set(null);
  }

  protected agenteDe(u: UnidadDisponibilidad): number | null {
    return this.agentesElegidos()[u.unidadId] ?? u.agentes.find((a) => a.disponible)?.agenteId ?? null;
  }

  protected elegirAgente(u: UnidadDisponibilidad, agenteId: number): void {
    this.agentesElegidos.update((m) => ({ ...m, [u.unidadId]: agenteId }));
  }

  protected async solicitar(): Promise<void> {
    const eventoId = this.eventoId();
    if (eventoId === null || this.enviando()) return;
    const elegidas = this.elegidas();
    if (!elegidas.length) {
      this.error.set(`Seleccione al menos una ${this.nombre().label}.`);
      return;
    }

    this.enviando.set(true);
    this.error.set(null);
    for (const u of elegidas) {
      try {
        const r = await firstValueFrom(
          this.http.post<DesignarApoyoResult>(`${environment.apiUrl}/eventos/${eventoId}/apoyos`, {
            unidadId: u.unidadId,
            agenteId: this.agenteDe(u),
          }),
        );
        this.hechas.push(r);
        this.seleccion.update((s) => s.filter((id) => id !== u.unidadId));
      } catch (error: unknown) {
        // 409: la unidad cerró sesión o tomó otro evento mientras se elegía
        const ya = this.hechas.length ? ` Ya se designó ${this.hechas.map((h) => h.ficha).join(', ')}.` : '';
        this.error.set(`${u.ficha}: ${mensajeDeError(error) ?? `No se pudo designar la ${this.nombre().label}.`}${ya}`);
        this.enviando.set(false);
        this.unidades.reload();
        return;
      }
    }

    this.enviando.set(false);
    this.designada.emit(this.hechas);
    this.hechas = [];
  }

  /** Cerrar después de un fallo parcial también avisa de las que sí se designaron. */
  protected cancelar(): void {
    if (this.hechas.length) {
      this.designada.emit(this.hechas);
      this.hechas = [];
    } else {
      this.cerrar.emit();
    }
  }
}
