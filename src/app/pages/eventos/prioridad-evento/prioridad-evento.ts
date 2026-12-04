import { HttpClient } from '@angular/common/http';
import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { mensajeDeError } from '../../../core/utils/formato';
import { Badge } from '../../../shared/components/badge/badge';
import { Button } from '../../../shared/components/button/button';
import { Dialogo, DialogoAcciones } from '../../../shared/components/dialogo/dialogo';
import { PRIORIDAD_EVENTO, PrioridadEvento } from '../eventos.model';

const DESCRIPCION: Record<PrioridadEvento, string> = {
  [PrioridadEvento.Normal]: 'Asistencia sin heridos ni riesgo.',
  [PrioridadEvento.Alta]: 'Accidente sin heridos, o riesgo en la vía.',
  [PrioridadEvento.Critica]: 'Heridos o ambulancia pedida: se atiende primero y suena en la central.',
};

/**
 * La central fija la prioridad de un evento (PATCH /eventos/{id}/prioridad, permiso eventos.asignar). Desde
 * ese momento la regla automática ya no la cambia. El motivo es opcional y queda en el histórico; las
 * unidades del evento reciben el aviso.
 */
@Component({
  selector: 'app-prioridad-evento',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Button, Badge],
  templateUrl: './prioridad-evento.html',
})
export class PrioridadEventoDialogo {
  private readonly http = inject(HttpClient);

  /** null: cerrado. */
  readonly eventoId = input<number | null>(null);
  readonly actual = input<PrioridadEvento>(PrioridadEvento.Normal);
  readonly cerrar = output();
  readonly cambiada = output<PrioridadEvento>();

  protected readonly opciones = Object.values(PrioridadEvento).map((valor) => ({
    valor,
    ...PRIORIDAD_EVENTO[valor],
    descripcion: DESCRIPCION[valor],
  }));

  protected readonly prioridad = signal<PrioridadEvento>(PrioridadEvento.Normal);
  protected readonly motivo = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (this.eventoId() === null) return;
      const actual = this.actual();
      untracked(() => {
        this.prioridad.set(actual);
        this.motivo.set('');
        this.error.set(null);
        this.enviando.set(false);
      });
    });
  }

  protected async guardar(): Promise<void> {
    const id = this.eventoId();
    if (id === null || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(
        this.http.patch(`${environment.apiUrl}/eventos/${id}/prioridad`, {
          prioridad: this.prioridad(),
          motivo: this.motivo().trim() || null,
        }),
      );
      this.cambiada.emit(this.prioridad());
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error) ?? 'No se pudo cambiar la prioridad.');
    } finally {
      this.enviando.set(false);
    }
  }
}
