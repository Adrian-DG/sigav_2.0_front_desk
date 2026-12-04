import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { mensajeDeError } from '../../../core/utils/formato';
import { Badge } from '../../../shared/components/badge/badge';
import { Button } from '../../../shared/components/button/button';
import { Dialogo, DialogoAcciones } from '../../../shared/components/dialogo/dialogo';
import { Icon } from '../../../shared/components/icon/icon';
import { ESTADOS } from '../../unidades-mapa/unidades-mapa.model';
import { describirAgente, ocupacionAgente, type UnidadDisponibilidad } from '../asignacion.model';
import type { CambioUnidadEvento } from '../eventos.model';
import { unidadesConSesion } from '../unidades-con-sesion';

/** Mínimo del motivo: el histórico debe explicar por qué cambió la unidad. */
const MOTIVO_MINIMO = 5;

/**
 * La central pasa un evento a otra unidad (PATCH /eventos/{id}/reasignar, permiso eventos.asignar), p. ej.
 * de una motorizada a una móvil que puede llevar heridos. Ofrece las unidades con sesión en la app: las
 * libres y las que ya participan en el evento (la ambulancia en el lugar). El motivo es obligatorio y queda
 * en el histórico. Ambas unidades reciben el aviso; la anterior deja de ver el evento.
 */
@Component({
  selector: 'app-reasignar-evento',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Button, Badge, Icon],
  templateUrl: './reasignar-evento.html',
})
export class ReasignarEvento {
  private readonly http = inject(HttpClient);

  /** null: cerrado. */
  readonly eventoId = input<number | null>(null);
  /** Unidad principal actual (no se ofrece). */
  readonly unidadActualId = input<number | null>(null);
  readonly unidadActualFicha = input<string | null>(null);
  readonly cerrar = output();
  readonly reasignado = output<CambioUnidadEvento>();

  protected readonly ESTADOS = ESTADOS;
  protected readonly describirAgente = describirAgente;
  protected readonly ocupacionAgente = ocupacionAgente;

  private readonly unidades = unidadesConSesion(() => this.eventoId() !== null);
  protected readonly cargando = this.unidades.cargando;
  protected readonly errorLista = this.unidades.error;
  protected readonly recargar = this.unidades.recargar;
  /** Las que pueden recibirlo primero; la actual no se ofrece. */
  protected readonly lista = computed(() =>
    this.unidades
      .lista()
      .filter((u) => u.unidadId !== this.unidadActualId())
      .sort((a, b) => Number(this.elegible(b)) - Number(this.elegible(a))),
  );

  protected readonly unidadId = signal<number | null>(null);
  protected readonly agenteId = signal<number | null>(null);
  protected readonly motivo = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly elegida = computed(() => this.lista().find((u) => u.unidadId === this.unidadId()) ?? null);
  protected readonly motivoValido = computed(() => this.motivo().trim().length >= MOTIVO_MINIMO);

  constructor() {
    effect(() => {
      if (this.eventoId() === null) return;
      untracked(() => {
        this.unidadId.set(null);
        this.agenteId.set(null);
        this.motivo.set('');
        this.error.set(null);
        this.enviando.set(false);
      });
    });
  }

  /** Libre, o ya está en este evento (p. ej. la ambulancia que llegó). */
  protected elegible(u: UnidadDisponibilidad): boolean {
    return u.disponible || this.participa(u);
  }

  protected participa(u: UnidadDisponibilidad): boolean {
    return u.agentes.some((a) => a.eventoId === this.eventoId());
  }

  protected elegir(u: UnidadDisponibilidad): void {
    if (!this.elegible(u) || this.enviando()) return;
    this.unidadId.set(u.unidadId);
    this.agenteId.set(u.agentes.find((a) => a.eventoId === this.eventoId())?.agenteId ?? u.agentes.find((a) => a.disponible)?.agenteId ?? null);
    this.error.set(null);
  }

  protected async reasignar(): Promise<void> {
    const id = this.eventoId();
    const u = this.elegida();
    if (id === null || !u || this.enviando()) return;
    if (!this.motivoValido()) {
      this.error.set(`Indique el motivo (al menos ${MOTIVO_MINIMO} caracteres).`);
      return;
    }
    this.enviando.set(true);
    this.error.set(null);
    try {
      const r = await firstValueFrom(
        this.http.patch<CambioUnidadEvento>(`${environment.apiUrl}/eventos/${id}/reasignar`, {
          unidadId: u.unidadId,
          agenteId: this.agenteId(),
          motivo: this.motivo().trim(),
        }),
      );
      this.reasignado.emit(r);
    } catch (error: unknown) {
      // 409: la unidad cerró sesión o tomó otro evento mientras se elegía
      this.error.set(mensajeDeError(error) ?? 'No se pudo reasignar el evento.');
      this.unidades.recargar();
    } finally {
      this.enviando.set(false);
    }
  }
}
