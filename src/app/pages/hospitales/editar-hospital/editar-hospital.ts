import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';

import { environment } from '../../../../environments/environment';
import { ApiError } from '../../../core/models/api-error';
import { mensajeDeError } from '../../../core/utils/formato';
import { Button } from '../../../shared/components/button/button';
import { Dialogo, DialogoAcciones } from '../../../shared/components/dialogo/dialogo';
import { Selector, type OpcionSelector } from '../../../shared/components/selector/selector';
import { HOSPITAL_NOMBRE_MAX, type Hospital } from '../../prehospitalaria/prehospitalaria.model';

/**
 * Alta (POST /hospitales) o edición (PUT /hospitales/{id}) de un centro de salud: nombre (único) y
 * provincia opcional. Un nombre repetido lo rechaza la API (409).
 */
@Component({
  selector: 'app-editar-hospital',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Button, Selector],
  templateUrl: './editar-hospital.html',
})
export class EditarHospital {
  private readonly http = inject(HttpClient);

  /** null: cerrado; 'nuevo': alta; un hospital: edición. */
  readonly hospital = input<Hospital | 'nuevo' | null>(null);
  readonly provincias = input<OpcionSelector[]>([]);
  readonly cerrar = output();
  /** Texto del aviso para el listado. */
  readonly guardado = output<string>();

  private readonly dialogo = viewChild.required(Dialogo);

  protected readonly nombreMax = HOSPITAL_NOMBRE_MAX;
  protected readonly esNuevo = computed(() => this.hospital() === 'nuevo');

  protected readonly nombre = signal('');
  protected readonly provinciaId = signal<number | null>(null);
  private readonly inicial = signal('');
  protected readonly sucio = computed(() => this.huella() !== this.inicial());

  protected readonly intentado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errorNombre = signal<string | null>(null);
  protected readonly errorGeneral = signal<string | null>(null);

  protected readonly errorLocal = computed(() => {
    const nombre = this.nombre().trim();
    if (!nombre) return 'El nombre es requerido.';
    if (nombre.length > HOSPITAL_NOMBRE_MAX) return `Máximo ${HOSPITAL_NOMBRE_MAX} caracteres.`;
    return null;
  });

  constructor() {
    effect(() => {
      const h = this.hospital();
      if (h === null) return;
      untracked(() => {
        this.nombre.set(h === 'nuevo' ? '' : h.nombre);
        this.provinciaId.set(h === 'nuevo' ? null : h.provinciaId);
        this.inicial.set(this.huella());
        this.intentado.set(false);
        this.errorNombre.set(null);
        this.errorGeneral.set(null);
      });
    });
  }

  private huella(): string {
    return JSON.stringify([this.nombre().trim(), this.provinciaId()]);
  }

  protected error(): string | null {
    return this.errorNombre() ?? (this.intentado() ? this.errorLocal() : null);
  }

  protected cambiarNombre(valor: string): void {
    this.nombre.set(valor);
    this.errorNombre.set(null);
    this.errorGeneral.set(null);
  }

  protected cancelar(): void {
    this.dialogo().solicitarCierre();
  }

  protected guardar(): void {
    this.intentado.set(true);
    const h = this.hospital();
    if (h === null || this.errorLocal() || this.guardando()) return;

    const cuerpo = { nombre: this.nombre().trim(), provinciaId: this.provinciaId() };
    const peticion = h === 'nuevo'
      ? this.http.post(`${environment.apiUrl}/hospitales`, cuerpo)
      : this.http.put(`${environment.apiUrl}/hospitales/${h.id}`, cuerpo);

    this.guardando.set(true);
    this.errorGeneral.set(null);
    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.guardado.emit(
          h === 'nuevo'
            ? `Se registró ${cuerpo.nombre}: ya se puede elegir como destino de los traslados.`
            : `Se actualizó ${cuerpo.nombre}.`,
        );
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        const errores = error instanceof ApiError ? (error.errors ?? {}) : {};
        const nombre = Object.entries(errores).find(([clave]) => clave.toLowerCase() === 'nombre')?.[1]?.[0];
        if (nombre) this.errorNombre.set(nombre);
        else this.errorGeneral.set(mensajeDeError(error));
      },
    });
  }
}
