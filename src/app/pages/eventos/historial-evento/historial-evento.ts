import { httpResource } from '@angular/common/http';
import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';

import { environment } from '../../../../environments/environment';
import { alCambiar } from '../../../core/services/tiempo-real.service';
import { hora, mensajeDeError } from '../../../core/utils/formato';
import { Badge, type TonoBadge } from '../../../shared/components/badge/badge';
import { Button } from '../../../shared/components/button/button';
import { Dialogo } from '../../../shared/components/dialogo/dialogo';
import { Icon, type IconName } from '../../../shared/components/icon/icon';
import { AccionHistorial, FiltroHistorial, OrigenCambio, type HistorialEvento as Linea } from '../eventos.model';

const FILTROS: { valor: FiltroHistorial; label: string }[] = [
  { valor: FiltroHistorial.Todo, label: 'Todo' },
  { valor: FiltroHistorial.Correcciones, label: 'Cambios de datos' },
  { valor: FiltroHistorial.Estados, label: 'Estados y prioridad' },
  { valor: FiltroHistorial.Unidades, label: 'Unidades y apoyos' },
];

const ORIGEN: Record<OrigenCambio, { label: string; tono: TonoBadge }> = {
  [OrigenCambio.Sistema]: { label: 'Sistema', tono: 'neutral' },
  [OrigenCambio.App]: { label: 'App', tono: 'primary' },
  [OrigenCambio.Web]: { label: 'Central', tono: 'accent' },
};

const ICONO: Partial<Record<AccionHistorial, IconName>> = {
  [AccionHistorial.Registrado]: 'agregar',
  [AccionHistorial.DatosActualizados]: 'actualizar',
  [AccionHistorial.Correccion]: 'editar',
  [AccionHistorial.EstadoCambiado]: 'lineaTiempo',
  [AccionHistorial.PrioridadCambiada]: 'notificacion',
  [AccionHistorial.Reasignado]: 'asignar',
  [AccionHistorial.Traspasado]: 'asignar',
  [AccionHistorial.AgenteCambiado]: 'agentes',
  [AccionHistorial.ApoyoSolicitado]: 'notificacion',
  [AccionHistorial.ApoyoDesignado]: 'asignar',
  [AccionHistorial.ApoyoAgregado]: 'unidades',
  [AccionHistorial.ApoyoLlego]: 'ubicacion',
  [AccionHistorial.ApoyoRetirado]: 'salir',
  [AccionHistorial.EvidenciaAgregada]: 'camara',
  [AccionHistorial.AtencionRegistrada]: 'prehospitalaria',
  [AccionHistorial.ServicioGrua]: 'grua',
  [AccionHistorial.Completado]: 'completado',
  [AccionHistorial.Anulado]: 'eliminar',
  [AccionHistorial.Recibido]: 'completado',
  [AccionHistorial.EnCamino]: 'ubicacion',
};

/**
 * Histórico de un evento (GET /eventos/{id}/historial, permiso eventos.historial) en un diálogo: quién cambió
 * qué, desde dónde (app o central) y por qué, de lo más reciente a lo más antiguo y agrupado por día. Las
 * correcciones muestran cada campo antes → después. Los "Datos actualizados" que envía la app se muestran
 * plegados porque son muchos.
 */
@Component({
  selector: 'app-historial-evento',
  standalone: true,
  imports: [Dialogo, Badge, Button, Icon],
  templateUrl: './historial-evento.html',
})
export class HistorialEvento {
  readonly eventoId = input<number | null>(null);
  readonly cerrar = output();

  protected readonly FILTROS = FILTROS;
  protected readonly ORIGEN = ORIGEN;
  protected readonly hora = hora;
  protected readonly filtro = signal<FiltroHistorial>(FiltroHistorial.Todo);
  /** Líneas de "Datos actualizados" desplegadas. */
  protected readonly abiertas = signal<ReadonlySet<number>>(new Set());

  protected readonly historial = httpResource<Linea[]>(() => {
    const id = this.eventoId();
    return id === null ? undefined : { url: `${environment.apiUrl}/eventos/${id}/historial`, params: { tipo: this.filtro() } };
  });
  protected readonly error = computed(() => mensajeDeError(this.historial.error()));

  /** De la más reciente a la más antigua, agrupadas por día (hora de República Dominicana). */
  protected readonly dias = computed(() => {
    if (!this.historial.hasValue()) return null;
    const grupos: { dia: string; lineas: Linea[] }[] = [];
    for (const l of [...this.historial.value()].reverse()) {
      const dia = new Date(l.fechaUtc).toLocaleDateString('es-DO', {
        timeZone: 'America/Santo_Domingo',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      const ultimo = grupos.at(-1);
      if (ultimo?.dia === dia) ultimo.lineas.push(l);
      else grupos.push({ dia, lineas: [l] });
    }
    return grupos;
  });

  constructor() {
    alCambiar('eventos', () => this.historial.reload(), { id: () => this.eventoId() });
    // Cada evento abre con todo y plegado
    effect(() => {
      this.eventoId();
      untracked(() => {
        this.filtro.set(FiltroHistorial.Todo);
        this.abiertas.set(new Set());
      });
    });
  }

  protected icono(l: Linea): IconName {
    return ICONO[l.accion] ?? 'detalle';
  }

  /** Los cambios de la app se pliegan; una corrección de la central se ve completa. */
  protected plegable(l: Linea): boolean {
    return l.accion === AccionHistorial.DatosActualizados && l.cambios.length > 0;
  }

  protected desplegada(l: Linea): boolean {
    return !this.plegable(l) || this.abiertas().has(l.id);
  }

  protected alternar(l: Linea): void {
    this.abiertas.update((s) => {
      const n = new Set(s);
      if (n.has(l.id)) n.delete(l.id);
      else n.add(l.id);
      return n;
    });
  }
}
