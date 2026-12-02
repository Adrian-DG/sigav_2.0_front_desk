import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';

import { environment } from '../../../environments/environment';
import { AvisosService } from '../../core/services/avisos.service';
import { mensajeDeError } from '../../core/utils/formato';
import { Badge } from '../../shared/components/badge/badge';
import { Busqueda } from '../../shared/components/busqueda/busqueda';
import { Button } from '../../shared/components/button/button';
import { EstadoLista } from '../../shared/components/estado-lista/estado-lista';
import { Filtro } from '../../shared/components/filtro/filtro';
import { Icon } from '../../shared/components/icon/icon';
import { MenuContextual, type OpcionMenu } from '../../shared/components/menu-contextual/menu-contextual';
import { ModulePage, ModuloAcciones, ModuloFiltros } from '../../shared/components/module-page/module-page';
import { Selector, type OpcionSelector } from '../../shared/components/selector/selector';
import type { Hospital } from '../prehospitalaria/prehospitalaria.model';
import { EditarHospital } from './editar-hospital/editar-hospital';

/**
 * Centros de salud que reciben a los pacientes trasladados por las ambulancias (GET /hospitales). Con
 * hospitales.gestionar se crean, editan y activan o desactivan: uno desactivado deja de ofrecerse en
 * los formularios de la app, pero las atenciones registradas lo conservan.
 */
@Component({
  selector: 'app-hospitales',
  standalone: true,
  imports: [
    ModulePage,
    ModuloAcciones,
    ModuloFiltros,
    Filtro,
    Busqueda,
    Selector,
    EstadoLista,
    Badge,
    Button,
    Icon,
    MenuContextual,
    EditarHospital,
  ],
  templateUrl: './hospitales.html',
})
export class Hospitales {
  private readonly http = inject(HttpClient);
  private readonly avisos = inject(AvisosService);
  private readonly menu = viewChild.required(MenuContextual);

  protected readonly busqueda = signal('');
  protected readonly provinciaId = signal<number | null>(null);
  protected readonly incluirInactivos = signal(false);
  protected readonly hayFiltros = computed(() => !!this.busqueda() || this.provinciaId() !== null || this.incluirInactivos());

  protected readonly hospitales = httpResource<Hospital[]>(() => {
    const params: Record<string, string | number | boolean> = { incluirInactivos: this.incluirInactivos() };
    if (this.busqueda()) params['busqueda'] = this.busqueda();
    if (this.provinciaId() !== null) params['provinciaId'] = this.provinciaId()!;
    return { url: `${environment.apiUrl}/hospitales`, params };
  });
  protected readonly lista = linkedSignal<Hospital[] | undefined, Hospital[] | undefined>({
    source: () => (this.hospitales.hasValue() ? this.hospitales.value() : undefined),
    computation: (nuevo, previo) => nuevo ?? previo?.value,
  });
  protected readonly error = computed(() => mensajeDeError(this.hospitales.error()));

  private readonly provinciasCatalogo = httpResource<{ id: number; nombre: string }[]>(() => `${environment.apiUrl}/catalogos/provincias`);
  protected readonly provincias = computed<OpcionSelector[]>(() => (this.provinciasCatalogo.hasValue() ? this.provinciasCatalogo.value() : []));

  /** Hospital en edición: null cerrado, 'nuevo' alta. */
  protected readonly editando = signal<Hospital | 'nuevo' | null>(null);
  protected readonly cambiandoEstado = signal<number | null>(null);

  protected abrirOpciones(evento: MouseEvent, h: Hospital): void {
    const opciones: OpcionMenu[] = [
      { label: 'Editar', icono: 'editar', accion: () => this.editando.set(h) },
      h.isActive
        ? { label: 'Desactivar', icono: 'eliminar', accion: () => this.cambiarEstado(h, false) }
        : { label: 'Activar', icono: 'actualizar', accion: () => this.cambiarEstado(h, true) },
    ];
    this.menu().abrir(evento, opciones, h.nombre);
  }

  protected guardado(texto: string): void {
    this.editando.set(null);
    this.avisos.exito(texto);
    this.hospitales.reload();
  }

  private cambiarEstado(h: Hospital, activo: boolean): void {
    if (this.cambiandoEstado() !== null) return;
    this.cambiandoEstado.set(h.id);
    this.http.patch(`${environment.apiUrl}/hospitales/${h.id}/estado`, { activo }).subscribe({
      next: () => {
        this.cambiandoEstado.set(null);
        this.avisos.exito(
          activo
            ? `${h.nombre} está activo: vuelve a ofrecerse en los traslados.`
            : `${h.nombre} se desactivó: ya no se ofrece en los traslados nuevos.`,
        );
        this.hospitales.reload();
      },
      error: (error: unknown) => {
        this.cambiandoEstado.set(null);
        this.avisos.error(`No se pudo ${activo ? 'activar' : 'desactivar'} ${h.nombre}: ${mensajeDeError(error)}`);
      },
    });
  }

  protected limpiarFiltros(): void {
    this.busqueda.set('');
    this.provinciaId.set(null);
    this.incluirInactivos.set(false);
  }
}
