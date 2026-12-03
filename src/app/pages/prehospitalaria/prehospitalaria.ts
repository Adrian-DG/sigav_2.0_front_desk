import { httpResource } from '@angular/common/http';
import { Component, computed, linkedSignal, signal } from '@angular/core';

import { environment } from '../../../environments/environment';
import type { PagedResult } from '../../core/models/paged-result';
import { alCambiar } from '../../core/services/tiempo-real.service';
import { fechaCorta, fechaHora, mensajeDeError } from '../../core/utils/formato';
import { Badge } from '../../shared/components/badge/badge';
import { Busqueda } from '../../shared/components/busqueda/busqueda';
import { Button } from '../../shared/components/button/button';
import { EstadoLista } from '../../shared/components/estado-lista/estado-lista';
import { Filtro } from '../../shared/components/filtro/filtro';
import { Icon } from '../../shared/components/icon/icon';
import { ModulePage, ModuloAcciones, ModuloFiltros } from '../../shared/components/module-page/module-page';
import { Paginador } from '../../shared/components/paginador/paginador';
import { Selector, type OpcionSelector } from '../../shared/components/selector/selector';
import { EventoDetalle } from '../eventos/evento-detalle/evento-detalle';
import { ESTADO_EVENTO, ROL_CIUDADANO, SEXO, type FiltrosEventos } from '../eventos/eventos.model';
import {
  CAUSA_ATENCION,
  MOTIVO_NO_TRASLADO,
  TIPO_ATENCION,
  minutosRespuesta,
  opcionesDe,
  FiltroEventosAmbulancia,
  type EventoAmbulanciaListItem,
  type AtencionListItem,
} from './prehospitalaria.model';
import { EventosAmbulancia } from './eventos-ambulancia/eventos-ambulancia';
import { ReporteAtenciones, type FiltrosReporte } from './reporte-atenciones/reporte-atenciones';

const TAMANO_PAGINA = 20;

type FiltroActivo = { etiqueta: string; valor: string; quitar: () => void };

/**
 * Atenciones prehospitalarias (GET /prehospitalaria/atenciones): cada paciente atendido por una
 * ambulancia, más recientes primero. A la vista la búsqueda del paciente; fechas, tipo, causa,
 * traslado, centro de salud y unidad van en los filtros avanzados. Un clic abre el detalle del evento
 * con la atención del paciente resaltada (datos clínicos y signos vitales). "Exportar a Excel" descarga
 * GET /prehospitalaria/reporte con los mismos filtros. Requiere prehospitalaria.ver.
 */
@Component({
  selector: 'app-prehospitalaria',
  standalone: true,
  imports: [
    ModulePage,
    ModuloAcciones,
    ModuloFiltros,
    Filtro,
    Busqueda,
    Selector,
    EstadoLista,
    Paginador,
    Badge,
    Button,
    Icon,
    EventoDetalle,
    ReporteAtenciones,
    EventosAmbulancia,
  ],
  templateUrl: './prehospitalaria.html',
})
export class Prehospitalaria {
  protected readonly ESTADO = ESTADO_EVENTO;
  protected readonly TIPO = TIPO_ATENCION;
  protected readonly CAUSA = CAUSA_ATENCION;
  protected readonly MOTIVO = MOTIVO_NO_TRASLADO;
  protected readonly ROL = ROL_CIUDADANO;
  protected readonly SEXO = SEXO;
  protected readonly fechaHora = fechaHora;
  protected readonly minutosRespuesta = minutosRespuesta;
  protected readonly tamano = TAMANO_PAGINA;
  protected readonly tipos = opcionesDe(TIPO_ATENCION);
  protected readonly causas = opcionesDe(CAUSA_ATENCION);

  protected readonly paciente = signal('');
  protected readonly desde = signal('');
  protected readonly hasta = signal('');
  protected readonly tipo = signal<number | null>(null);
  protected readonly causa = signal<number | null>(null);
  /** null: todos; true/false: solo trasladados o no trasladados. */
  protected readonly trasladado = signal<boolean | null>(null);
  protected readonly hospitalId = signal<number | null>(null);
  protected readonly unidadId = signal<number | null>(null);

  protected readonly pagina = linkedSignal<unknown[], number>({
    source: () => [this.filtros(), this.paciente()],
    computation: () => 1,
  });

  /** Filtros aplicados (sin la página), compartidos con el Excel. */
  protected readonly filtros = computed<FiltrosReporte>(() => ({
    desde: this.desde(),
    hasta: this.hasta(),
    tipoAtencion: this.tipo(),
    causa: this.causa(),
    fueTrasladado: this.trasladado(),
    hospitalId: this.hospitalId(),
    unidadId: this.unidadId(),
    paciente: this.paciente(),
  }));

  protected readonly atenciones = httpResource<PagedResult<AtencionListItem>>(() => {
    const params: Record<string, string | number | boolean> = { page: this.pagina(), size: TAMANO_PAGINA };
    for (const [clave, valor] of Object.entries(this.filtros())) {
      if (valor !== null && valor !== '') params[clave] = valor;
    }
    return { url: `${environment.apiUrl}/prehospitalaria/atenciones`, params };
  });
  protected readonly resultado = linkedSignal<PagedResult<AtencionListItem> | undefined, PagedResult<AtencionListItem> | undefined>({
    source: () => (this.atenciones.hasValue() ? this.atenciones.value() : undefined),
    computation: (nuevo, previo) => nuevo ?? previo?.value,
  });
  protected readonly error = computed(() => mensajeDeError(this.atenciones.error()));

  // Opciones de los selectores: centros de salud (activos) y unidades (las de los filtros de eventos)
  private readonly hospitalesCatalogo = httpResource<{ id: number; nombre: string }[]>(() => `${environment.apiUrl}/catalogos/hospitales`);
  private readonly filtrosEventos = httpResource<FiltrosEventos>(() => `${environment.apiUrl}/eventos/filtros`);
  protected readonly hospitales = computed<OpcionSelector[]>(() => (this.hospitalesCatalogo.hasValue() ? this.hospitalesCatalogo.value() : []));
  protected readonly unidades = computed<OpcionSelector[]>(() => (this.filtrosEventos.hasValue() ? this.filtrosEventos.value().unidades : []));
  protected readonly cargandoOpciones = computed(() => this.hospitalesCatalogo.isLoading() || this.filtrosEventos.isLoading());

  protected readonly filtrosActivos = computed<FiltroActivo[]>(() => {
    const activos: FiltroActivo[] = [];
    if (this.desde() || this.hasta()) {
      const desde = this.desde() ? fechaCorta(this.desde()) : '…';
      const hasta = this.hasta() ? fechaCorta(this.hasta()) : '…';
      activos.push({
        etiqueta: 'Fecha',
        valor: this.desde() === this.hasta() ? desde : `${desde} – ${hasta}`,
        quitar: () => {
          this.desde.set('');
          this.hasta.set('');
        },
      });
    }
    if (this.tipo() !== null) activos.push({ etiqueta: 'Tipo', valor: TIPO_ATENCION[this.tipo()!], quitar: () => this.tipo.set(null) });
    if (this.causa() !== null)
      activos.push({ etiqueta: 'Causa', valor: CAUSA_ATENCION[this.causa()!].label, quitar: () => this.causa.set(null) });
    if (this.trasladado() !== null)
      activos.push({
        etiqueta: 'Traslado',
        valor: this.trasladado() ? 'Trasladados' : 'No trasladados',
        quitar: () => this.trasladado.set(null),
      });
    const porId = (etiqueta: string, lista: OpcionSelector[], id: number | null, quitar: () => void) => {
      if (id !== null) activos.push({ etiqueta, valor: lista.find((x) => x.id === id)?.nombre ?? `#${id}`, quitar });
    };
    porId('Centro de salud', this.hospitales(), this.hospitalId(), () => this.hospitalId.set(null));
    porId('Unidad', this.unidades(), this.unidadId(), () => this.unidadId.set(null));
    return activos;
  });
  protected readonly hayFiltros = computed(() => this.filtrosActivos().length > 0 || !!this.paciente());
  protected readonly avanzadosAbiertos = signal(false);

  /** Atención (o evento, sin paciente) abierta en el detalle del evento. */
  protected readonly abierta = signal<{ eventoId: number; ciudadanoId: number | null } | null>(null);
  protected readonly reporteAbierto = signal(false);

  /** Qué muestra «Eventos con ambulancia»; el botón «Solicitando apoyo» de la barra lo alterna. */
  protected readonly filtroEventos = signal<FiltroEventosAmbulancia>(FiltroEventosAmbulancia.SinCompletar);
  protected readonly soloSolicitandoApoyo = computed(() => this.filtroEventos() === FiltroEventosAmbulancia.SolicitandoApoyo);
  /** Solo para contar los eventos que esperan que se designe una ambulancia. */
  protected readonly pendientesApoyo = httpResource<PagedResult<EventoAmbulanciaListItem>>(() => ({
    url: `${environment.apiUrl}/prehospitalaria/eventos`,
    params: { page: 1, size: 1, filtro: FiltroEventosAmbulancia.SolicitandoApoyo },
  }));
  protected readonly totalSolicitandoApoyo = computed(() => (this.pendientesApoyo.hasValue() ? this.pendientesApoyo.value().totalCount : 0));

  constructor() {
    // Una ambulancia que registra o actualiza una atención la hace aparecer sin recargar
    alCambiar('eventos', () => {
      this.atenciones.reload();
      this.pendientesApoyo.reload();
    });
    alCambiar('solicitudes-apoyo', () => this.pendientesApoyo.reload());
  }

  protected nombre(a: AtencionListItem): string {
    return a.paciente || 'Paciente no identificado';
  }

  protected alternarSolicitandoApoyo(): void {
    this.filtroEventos.set(this.soloSolicitandoApoyo() ? FiltroEventosAmbulancia.SinCompletar : FiltroEventosAmbulancia.SolicitandoApoyo);
  }

  protected numeroONulo(valor: string): number | null {
    return valor ? Number(valor) : null;
  }

  protected cambiarTraslado(valor: string): void {
    this.trasladado.set(valor === '' ? null : valor === 'true');
  }

  protected limpiarFiltros(): void {
    this.paciente.set('');
    this.desde.set('');
    this.hasta.set('');
    this.tipo.set(null);
    this.causa.set(null);
    this.trasladado.set(null);
    this.hospitalId.set(null);
    this.unidadId.set(null);
  }
}
