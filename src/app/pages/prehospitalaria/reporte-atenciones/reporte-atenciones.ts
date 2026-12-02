import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import { environment } from '../../../../environments/environment';
import { diasDelRango, hoyRD, mensajeDeError } from '../../../core/utils/formato';
import { Button } from '../../../shared/components/button/button';
import { Dialogo, DialogoAcciones } from '../../../shared/components/dialogo/dialogo';
import { Filtro } from '../../../shared/components/filtro/filtro';
import { Icon } from '../../../shared/components/icon/icon';

/** Igual que ExportarAtencionesQueryValidator.MaxDias en la API. */
const MAX_DIAS = 366;

/** Filtros del listado de Prehospitalaria que también aplica el Excel ('' / null: sin filtro). */
export type FiltrosReporte = {
  desde: string;
  hasta: string;
  tipoAtencion: number | null;
  causa: number | null;
  fueTrasladado: boolean | null;
  hospitalId: number | null;
  unidadId: number | null;
  paciente: string;
};

/**
 * Excel de las atenciones prehospitalarias (GET /prehospitalaria/reporte): una hoja con cada paciente
 * atendido, otra con cada toma de signos vitales y los parámetros. El rango de fechas es obligatorio
 * (máx. 366 días); el resto de los filtros son los del listado en ese momento.
 */
@Component({
  selector: 'app-reporte-atenciones',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Button, Filtro, Icon],
  templateUrl: './reporte-atenciones.html',
})
export class ReporteAtenciones {
  private readonly http = inject(HttpClient);

  readonly abierto = input(false);
  readonly filtros = input.required<FiltrosReporte>();
  readonly cerrar = output();

  protected readonly desde = signal('');
  protected readonly hasta = signal('');
  protected readonly descargando = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Cuántos filtros del listado (además de las fechas) se aplican al Excel. */
  protected readonly otrosFiltros = computed(() => {
    const f = this.filtros();
    return [f.tipoAtencion, f.causa, f.fueTrasladado, f.hospitalId, f.unidadId, f.paciente || null].filter((v) => v !== null).length;
  });

  constructor() {
    // Cada vez que se abre: las fechas del listado o, si no tiene, el mes en curso
    effect(() => {
      if (!this.abierto()) return;
      untracked(() => {
        const f = this.filtros();
        this.error.set(null);
        if (f.desde || f.hasta) {
          this.desde.set(f.desde || f.hasta);
          this.hasta.set(f.hasta || hoyRD());
        } else {
          this.usarPeriodo('mes');
        }
      });
    });
  }

  protected usarPeriodo(periodo: 'mes' | 'mes-anterior' | 'anio'): void {
    const hoy = hoyRD();
    const [anio, mes] = hoy.split('-').map(Number);
    this.error.set(null);
    if (periodo === 'mes') {
      this.desde.set(`${hoy.slice(0, 7)}-01`);
      this.hasta.set(hoy);
    } else if (periodo === 'mes-anterior') {
      this.desde.set(new Date(Date.UTC(anio, mes - 2, 1)).toISOString().slice(0, 10));
      this.hasta.set(new Date(Date.UTC(anio, mes - 1, 0)).toISOString().slice(0, 10));
    } else {
      this.desde.set(`${anio}-01-01`);
      this.hasta.set(hoy);
    }
  }

  protected descargar(): void {
    if (this.descargando()) return;
    const desde = this.desde();
    const hasta = this.hasta();
    if (!desde || !hasta) return void this.error.set('Indique el rango de fechas.');
    if (desde > hasta) return void this.error.set('La fecha inicial no puede ser posterior a la final.');
    if (diasDelRango(desde, hasta) > MAX_DIAS) return void this.error.set(`El rango no puede superar ${MAX_DIAS} días.`);

    const params: Record<string, string | number | boolean> = { desde, hasta };
    const f = this.filtros();
    if (f.tipoAtencion !== null) params['tipoAtencion'] = f.tipoAtencion;
    if (f.causa !== null) params['causa'] = f.causa;
    if (f.fueTrasladado !== null) params['fueTrasladado'] = f.fueTrasladado;
    if (f.hospitalId !== null) params['hospitalId'] = f.hospitalId;
    if (f.unidadId !== null) params['unidadId'] = f.unidadId;
    if (f.paciente) params['paciente'] = f.paciente;

    this.error.set(null);
    this.descargando.set(true);
    this.http
      .get(`${environment.apiUrl}/prehospitalaria/reporte`, { params, responseType: 'blob', observe: 'response' })
      .subscribe({
        next: (respuesta) => {
          this.descargando.set(false);
          const nombre =
            /filename="?([^";]+)"?/.exec(respuesta.headers.get('Content-Disposition') ?? '')?.[1] ?? 'atenciones_prehospitalarias.xlsx';
          const url = URL.createObjectURL(respuesta.body!);
          const a = document.createElement('a');
          a.href = url;
          a.download = nombre;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: (error: unknown) => {
          this.descargando.set(false);
          this.error.set(mensajeDeError(error) ?? 'No se pudo generar el reporte.');
        },
      });
  }
}
