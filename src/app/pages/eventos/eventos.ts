import { HttpClient, httpResource } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { environment } from '../../../environments/environment';
import { AvisosService } from '../../core/services/avisos.service';
import { alCambiar } from '../../core/services/tiempo-real.service';
import type { PagedResult } from '../../core/models/paged-result';
import { Permisos } from '../../core/permissions/permisos';
import { fechaCorta, fechaHora, mensajeDeError } from '../../core/utils/formato';
import { Badge } from '../../shared/components/badge/badge';
import { Busqueda } from '../../shared/components/busqueda/busqueda';
import { Button } from '../../shared/components/button/button';
import { EstadoLista } from '../../shared/components/estado-lista/estado-lista';
import { Filtro } from '../../shared/components/filtro/filtro';
import { Icon } from '../../shared/components/icon/icon';
import { MenuContextual, type OpcionMenu } from '../../shared/components/menu-contextual/menu-contextual';
import { ModulePage, ModuloAcciones, ModuloFiltros } from '../../shared/components/module-page/module-page';
import { Paginador } from '../../shared/components/paginador/paginador';
import { Selector } from '../../shared/components/selector/selector';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { EventoDetalle } from './evento-detalle/evento-detalle';
import { LineaTiempoEvento } from './linea-tiempo/linea-tiempo-evento';
import { NuevoEvento, type EventoAsignado } from './nuevo-evento/nuevo-evento';
import { DesignarApoyo } from './designar-apoyo/designar-apoyo';
import { HistorialEvento } from './historial-evento/historial-evento';
import { PrioridadEventoDialogo } from './prioridad-evento/prioridad-evento';
import { ReasignarEvento } from './reasignar-evento/reasignar-evento';
import { alertaCriticos } from './alerta-criticos';
import { textoApoyoDesignado, type DesignarApoyoResult } from './asignacion.model';
import { AuthService } from '../../core/services/auth.service';
import {
  CATEGORIA_EVENTO,
  ESTADO_EVENTO,
  EstadoEvento,
  MINUTOS_ALERTA_ACUSE,
  minutosDesde,
  type CambioUnidadEvento,
  type EventoListItem,
  type FiltrosEventos,
  type OpcionFiltro,
  PRIORIDAD_EVENTO,
  PrioridadEvento,
  TIPO_APOYO,
  TipoApoyo,
} from './eventos.model';

const TAMANO_PAGINA = 20;

/** Filtro avanzado aplicado, mostrado como chip mientras el panel está cerrado. */
type FiltroActivo = { etiqueta: string; valor: string; quitar: () => void };

/**
 * Asistencias y accidentes reportados por las unidades (GET /eventos), más recientes primero.
 * A la vista solo la búsqueda por ciudadano; estado, fechas, agente, unidad, denominación y tramo
 * van en el panel de filtros avanzados (aplicados: chips). Las opciones de los selectores vienen
 * de GET /eventos/filtros. Un clic en la fila abre el detalle; clic derecho o ⋯, sus opciones.
 * Los filtros, la página y el evento abierto viven en la URL (estado, desde, hasta, agenteId,
 * unidadId, denominacionId, tramoId, ciudadano, pagina, evento): sobreviven a recargar, se pueden
 * compartir (p. ej. el enlace a un evento) y así abre el panel de estadísticas del inicio.
 * Con el permiso eventos.asignar, el call center crea aquí un evento y lo asigna a una unidad
 * disponible (que lo recibe como pendiente, con notificación).
 * Desde las opciones de la fila se imprime el formulario de asistencia (PDF que genera la API).
 */
@Component({
  selector: 'app-eventos',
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
    MenuContextual,
    EventoDetalle,
    LineaTiempoEvento,
    NuevoEvento,
    DesignarApoyo,
    HistorialEvento,
    ReasignarEvento,
    PrioridadEventoDialogo,
    HasPermissionDirective,
  ],
  templateUrl: './eventos.html',
})
export class Eventos {
  protected readonly estados = Object.values(EstadoEvento).map((valor) => ({ valor, ...ESTADO_EVENTO[valor] }));
  protected readonly ESTADO = ESTADO_EVENTO;
  protected readonly CATEGORIA = CATEGORIA_EVENTO;
  protected readonly PRIORIDAD = PRIORIDAD_EVENTO;
  protected readonly PrioridadEvento = PrioridadEvento;
  protected readonly prioridades = Object.values(PrioridadEvento).map((valor) => ({ valor, ...PRIORIDAD_EVENTO[valor] }));
  protected readonly fechaHora = fechaHora;
  protected readonly tamano = TAMANO_PAGINA;

  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly url = this.ruta.snapshot.queryParamMap;
  private readonly http = inject(HttpClient);

  protected readonly estado = signal<EstadoEvento | null>(estadoDeUrl(this.url.get('estado')));
  protected readonly prioridad = signal<PrioridadEvento | null>(prioridadDeUrl(this.url.get('prioridad')));
  protected readonly desde = signal(fechaDeUrl(this.url.get('desde')));
  protected readonly hasta = signal(fechaDeUrl(this.url.get('hasta')));
  protected readonly agenteId = signal(idDeUrl(this.url.get('agenteId')));
  protected readonly unidadId = signal(idDeUrl(this.url.get('unidadId')));
  protected readonly denominacionId = signal(idDeUrl(this.url.get('denominacionId')));
  protected readonly tramoId = signal(idDeUrl(this.url.get('tramoId')));
  protected readonly ciudadano = signal(this.url.get('ciudadano')?.trim() ?? '');
  /** Botón «Solicitando apoyo»: solo los eventos sin completar con un pedido de ambulancia o grúa sin designar. */
  protected readonly soloSolicitandoApoyo = signal(this.url.get('apoyo') === '1');

  // Vuelve a la primera página cada vez que cambia un filtro
  protected readonly pagina = linkedSignal<unknown[], number>({
    source: () => [
      this.estado(),
      this.prioridad(),
      this.desde(),
      this.hasta(),
      this.agenteId(),
      this.unidadId(),
      this.denominacionId(),
      this.tramoId(),
      this.ciudadano(),
      this.soloSolicitandoApoyo(),
    ],
    // Al entrar, la de la URL; después, cada cambio de filtro vuelve a la 1
    computation: (_filtros, previo) => (previo ? 1 : (idDeUrl(this.url.get('pagina')) ?? 1)),
  });

  protected readonly hayFiltros = computed(
    () => this.filtrosActivos().length > 0 || !!this.ciudadano() || this.soloSolicitandoApoyo(),
  );

  protected readonly eventos = httpResource<PagedResult<EventoListItem>>(() => {
    const params: Record<string, string | number> = { page: this.pagina(), size: TAMANO_PAGINA };
    if (this.estado() !== null) params['estado'] = this.estado()!;
    if (this.prioridad() !== null) params['prioridad'] = this.prioridad()!;
    if (this.desde()) params['desde'] = this.desde();
    if (this.hasta()) params['hasta'] = this.hasta();
    if (this.agenteId() !== null) params['agenteId'] = this.agenteId()!;
    if (this.unidadId() !== null) params['unidadId'] = this.unidadId()!;
    if (this.denominacionId() !== null) params['denominacionId'] = this.denominacionId()!;
    if (this.tramoId() !== null) params['tramoId'] = this.tramoId()!;
    if (this.ciudadano()) params['ciudadano'] = this.ciudadano();
    if (this.soloSolicitandoApoyo()) params['solicitandoApoyo'] = 'true';
    return { url: `${environment.apiUrl}/eventos`, params };
  });

  // Mientras llega la página nueva se sigue mostrando la anterior (atenuada en app-estado-lista)
  protected readonly resultado = linkedSignal<PagedResult<EventoListItem> | undefined, PagedResult<EventoListItem> | undefined>({
    source: () => (this.eventos.hasValue() ? this.eventos.value() : undefined),
    computation: (nuevo, previo) => nuevo ?? previo?.value,
  });
  protected readonly error = computed(() => mensajeDeError(this.eventos.error()));

  /** Cuántos eventos esperan que se designe su apoyo (número del botón «Solicitando apoyo»). */
  private readonly pendientesApoyo = httpResource<PagedResult<EventoListItem>>(() => ({
    url: `${environment.apiUrl}/eventos`,
    params: { page: 1, size: 1, solicitandoApoyo: true },
  }));
  protected readonly totalSolicitandoApoyo = computed(() => (this.pendientesApoyo.hasValue() ? this.pendientesApoyo.value().totalCount : 0));
  protected readonly TIPO_APOYO = TIPO_APOYO;
  protected readonly TipoApoyo = TipoApoyo;

  protected readonly filtros = httpResource<FiltrosEventos>(() => `${environment.apiUrl}/eventos/filtros`);
  protected readonly opciones = computed<FiltrosEventos>(() =>
    this.filtros.hasValue() ? this.filtros.value() : { agentes: [], unidades: [], denominaciones: [], tramos: [] },
  );

  protected readonly filtrosActivos = computed<FiltroActivo[]>(() => {
    const o = this.opciones();
    const activos: FiltroActivo[] = [];
    const porId = (etiqueta: string, lista: OpcionFiltro[], id: number | null, quitar: () => void) => {
      if (id !== null) activos.push({ etiqueta, valor: lista.find((x) => x.id === id)?.nombre ?? `#${id}`, quitar });
    };

    if (this.estado() !== null)
      activos.push({ etiqueta: 'Estado', valor: ESTADO_EVENTO[this.estado()!].label, quitar: () => this.estado.set(null) });
    if (this.prioridad() !== null)
      activos.push({ etiqueta: 'Prioridad', valor: PRIORIDAD_EVENTO[this.prioridad()!].label, quitar: () => this.prioridad.set(null) });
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
    porId('Agente', o.agentes, this.agenteId(), () => this.agenteId.set(null));
    porId('Unidad', o.unidades, this.unidadId(), () => this.unidadId.set(null));
    porId('Denominación', o.denominaciones, this.denominacionId(), () => this.denominacionId.set(null));
    porId('Tramo', o.tramos, this.tramoId(), () => this.tramoId.set(null));
    return activos;
  });

  /** Abierto de entrada si la URL ya trae filtros avanzados (p. ej. desde el panel del inicio). */
  protected readonly avanzadosAbiertos = signal(this.filtrosActivos().length > 0);

  /** Evento abierto en el diálogo de detalle. */
  protected readonly detalleId = signal<number | null>(idDeUrl(this.url.get('evento')));
  /** Evento abierto en la línea de tiempo. */
  protected readonly lineaTiempoId = signal<number | null>(null);
  /** Evento abierto en el histórico (permiso eventos.historial). */
  protected readonly historialId = signal<number | null>(null);
  /** Evento que se reasigna a otra unidad (null: diálogo cerrado). */
  protected readonly reasignando = signal<{ eventoId: number; unidadId: number | null; ficha: string } | null>(null);
  /** Evento cuya prioridad se cambia (null: diálogo cerrado). */
  protected readonly priorizando = signal<{ eventoId: number; actual: PrioridadEvento } | null>(null);

  // Call center (permiso eventos.asignar): crear un evento y asignarlo a una unidad
  protected readonly permisoAsignar = Permisos.AsignarEventos;
  protected readonly nuevoEventoAbierto = signal(false);
  private readonly avisos = inject(AvisosService);
  private readonly auth = inject(AuthService);

  /** Evento y tipo de apoyo que se está designando (null: diálogo cerrado). */
  protected readonly designando = signal<{ eventoId: number; tipo: TipoApoyo } | null>(null);

  private readonly menu = viewChild.required(MenuContextual);

  /** Reloj del listado (cada 30 s): hace avanzar los minutos sin acuse sin recargar. */
  private readonly ahora = signal(Date.now());

  /**
   * Acuse pendiente de la unidad principal: minutos desde el aviso y si ya es alerta (quizá no se enteró:
   * llamarla por radio). null si ya lo vio o no tenía que confirmarlo.
   */
  protected sinAcuse(evento: EventoListItem): { minutos: number; alerta: boolean } | null {
    if (!evento.sinAcuseDesde) return null;
    const minutos = minutosDesde(evento.sinAcuseDesde, this.ahora());
    return { minutos, alerta: minutos >= MINUTOS_ALERTA_ACUSE };
  }

  /** La unidad principal avisó que va en camino: minutos desde que salió. null si no lo marcó. */
  protected enCamino(evento: EventoListItem): { minutos: number } | null {
    return evento.enCaminoDesde ? { minutos: minutosDesde(evento.enCaminoDesde, this.ahora()) } : null;
  }

  constructor() {
    const reloj = setInterval(() => this.ahora.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));

    // Un evento crítico nuevo suena y avisa aunque el listado esté filtrado o en otra página
    alertaCriticos((id) => this.detalleId.set(id));

    // Eventos nuevos o que cambian de estado aparecen sin recargar (se mantiene la página y los filtros)
    alCambiar('eventos', () => {
      this.eventos.reload();
      this.pendientesApoyo.reload();
    });
    alCambiar('solicitudes-apoyo', () => this.pendientesApoyo.reload());

    // Estado de la página → URL (sin apilar historial: "Atrás" sale de Eventos, no deshace filtros)
    effect(() => {
      const queryParams: Record<string, string | number | null> = {
        estado: this.estado(),
        prioridad: this.prioridad(),
        desde: this.desde() || null,
        hasta: this.hasta() || null,
        agenteId: this.agenteId(),
        unidadId: this.unidadId(),
        denominacionId: this.denominacionId(),
        tramoId: this.tramoId(),
        ciudadano: this.ciudadano() || null,
        apoyo: this.soloSolicitandoApoyo() ? 1 : null,
        pagina: this.pagina() > 1 ? this.pagina() : null,
        evento: this.detalleId(),
      };
      void this.router.navigate([], { relativeTo: this.ruta, queryParams, replaceUrl: true });
    });
  }

  /** Opciones de una fila: desde el botón ⋯ de la columna Opciones o con clic derecho sobre la fila. */
  protected abrirOpciones(evento: MouseEvent, item: EventoListItem): void {
    const opciones: OpcionMenu[] = [
      { label: 'Ver detalle', icono: 'detalle', accion: () => this.detalleId.set(item.id) },
      { label: 'Ver línea de tiempo', icono: 'lineaTiempo', accion: () => this.lineaTiempoId.set(item.id) },
    ];
    if (this.auth.hasPermission(Permisos.HistorialEventos))
      opciones.push({ label: 'Ver histórico', icono: 'detalle', accion: () => this.historialId.set(item.id) });
    // La central cambia la unidad o la prioridad de un evento sin completar
    if (item.estado !== EstadoEvento.Completado && this.auth.hasPermission(Permisos.AsignarEventos)) {
      opciones.push(
        {
          label: 'Reasignar unidad',
          icono: 'asignar',
          accion: () => this.reasignando.set({ eventoId: item.id, unidadId: item.unidadId, ficha: item.unidadFicha }),
        },
        {
          label: 'Cambiar prioridad',
          icono: 'notificacion',
          accion: () => this.priorizando.set({ eventoId: item.id, actual: item.prioridad ?? PrioridadEvento.Normal }),
        },
      );
    }
    opciones.push(
      { label: 'Imprimir formulario (PDF)', icono: 'imprimir', accion: () => this.imprimirFormulario(item.id) },
    );
    // Solo el apoyo que la unidad en campo pidió y aún no se asigna
    for (const tipo of item.apoyosPendientes ?? []) {
      if (!this.puedeDesignar(tipo)) continue;
      opciones.push({
        label: `Asignar ${TIPO_APOYO[tipo].label}`,
        icono: TIPO_APOYO[tipo].icono,
        accion: () => this.designando.set({ eventoId: item.id, tipo }),
      });
    }
    if (item.unidadId !== null && item.unidadId !== this.unidadId()) {
      const unidadId = item.unidadId;
      opciones.push({
        label: `Eventos de la unidad ${item.unidadFicha}`,
        icono: 'unidades',
        accion: () => this.unidadId.set(unidadId),
      });
    }
    if (item.agenteId !== null && item.agenteId !== this.agenteId()) {
      const agenteId = item.agenteId;
      opciones.push({ label: 'Eventos de este agente', icono: 'agentes', accion: () => this.agenteId.set(agenteId) });
    }
    opciones.push({
      label: 'Copiar N.º de evento',
      icono: 'copiar',
      accion: () => this.copiar(item.id),
    });
    this.menu().abrir(evento, opciones, `Evento #${item.id}`);
  }

  /**
   * Formulario de asistencia (APVI-FOR-003) del evento: se abre en otra pestaña, en el visor de PDF
   * del navegador (imprimir, guardar). Si el navegador bloquea la pestaña, se descarga.
   */
  protected imprimirFormulario(id: number): void {
    // La pestaña se abre ya, dentro del clic: abierta al llegar el PDF, el navegador la bloquearía
    const pestana = window.open('', '_blank');
    pestana?.document.write('<p style="font-family: sans-serif; padding: 24px">Generando el formulario de asistencia…</p>');

    this.http.get(`${environment.apiUrl}/eventos/${id}/reporte`, { responseType: 'blob' }).subscribe({
      next: (pdf) => {
        const url = URL.createObjectURL(pdf);
        if (pestana) {
          pestana.location.href = url;
        } else {
          const a = document.createElement('a');
          a.href = url;
          a.download = `asistencia-${id}.pdf`;
          a.click();
        }
        // Margen para que la pestaña termine de cargarlo antes de liberar la URL
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: (error: unknown) => {
        pestana?.close();
        this.avisos.error(`No se pudo generar el formulario del evento #${id}: ${mensajeDeError(error)}`);
      },
    });
  }

  private copiar(id: number): void {
    if (!navigator.clipboard) return void this.avisos.error('El navegador no permite copiar al portapapeles.');
    navigator.clipboard.writeText(String(id)).then(
      () => this.avisos.exito(`N.º de evento ${id} copiado.`),
      () => this.avisos.error('No se pudo copiar al portapapeles.'),
    );
  }

  /** El evento nuevo queda pendiente en la unidad: se avisa si recibió la notificación y se recarga el listado. */
  protected asignado(evento: EventoAsignado): void {
    this.nuevoEventoAbierto.set(false);
    const destino = `${evento.ficha || 'la unidad'}${evento.agente ? ` (${evento.agente})` : ''}`;
    this.avisos.exito(
      evento.notificada
        ? `Evento No. ${evento.id} asignado a ${destino}. Aviso enviado: falta que la unidad confirme que lo vio.`
        : `Evento No. ${evento.id} asignado a ${destino}. La app de la unidad no está al frente: la alerta le llega con su próximo envío de ubicación (~30 s) o al abrirla.`,
    );
    this.eventos.reload();
  }

  protected apoyoDesignado(rs: DesignarApoyoResult[]): void {
    this.designando.set(null);
    this.avisos.exito(textoApoyoDesignado(rs));
    this.eventos.reload();
    this.pendientesApoyo.reload();
  }

  protected cambiarEstado(valor: string): void {
    this.estado.set(valor ? (Number(valor) as EstadoEvento) : null);
  }

  protected cambiarPrioridad(valor: string): void {
    this.prioridad.set(valor ? (Number(valor) as PrioridadEvento) : null);
  }

  protected reasignado(r: CambioUnidadEvento): void {
    this.reasignando.set(null);
    this.avisos.exito(
      r.notificada
        ? `Evento No. ${r.eventoId} reasignado a ${r.ficha}. Aviso enviado: falta que la unidad confirme que lo vio.`
        : `Evento No. ${r.eventoId} reasignado a ${r.ficha}. La app de la unidad no está al frente: la alerta le llega con su próximo envío de ubicación (~30 s) o al abrirla.`,
    );
    this.eventos.reload();
  }

  protected prioridadCambiada(p: PrioridadEvento): void {
    const id = this.priorizando()?.eventoId;
    this.priorizando.set(null);
    this.avisos.exito(`Evento No. ${id}: prioridad ${PRIORIDAD_EVENTO[p].label.toLowerCase()}.`);
    this.eventos.reload();
  }


  /** Si el usuario puede asignar ese tipo de apoyo (ambulancia: prehospitalaria.asignar; grúa: eventos.asignar). */
  protected puedeDesignar(tipo: TipoApoyo): boolean {
    return this.auth.hasPermission(tipo === TipoApoyo.Grua ? Permisos.AsignarEventos : Permisos.DesignarAmbulancias);
  }

  protected designarDesdeFila(evento: MouseEvent, item: EventoListItem, tipo: TipoApoyo): void {
    evento.stopPropagation();
    this.designando.set({ eventoId: item.id, tipo });
  }

  protected limpiarFiltros(): void {
    this.estado.set(null);
    this.prioridad.set(null);
    this.desde.set('');
    this.hasta.set('');
    this.agenteId.set(null);
    this.unidadId.set(null);
    this.denominacionId.set(null);
    this.tramoId.set(null);
    this.ciudadano.set('');
    this.soloSolicitandoApoyo.set(false);
  }
}

/** Id positivo de un query param, o null si falta o no es válido. */
function idDeUrl(valor: string | null): number | null {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Estado de evento de un query param, o null si falta o no es uno conocido. */
function estadoDeUrl(valor: string | null): EstadoEvento | null {
  const estado = Number(valor) as EstadoEvento;
  return Object.values(EstadoEvento).includes(estado) ? estado : null;
}

/** Prioridad de un query param, o null si falta o no es una conocida. */
function prioridadDeUrl(valor: string | null): PrioridadEvento | null {
  const p = Number(valor) as PrioridadEvento;
  return Object.values(PrioridadEvento).includes(p) ? p : null;
}

/** Fecha yyyy-MM-dd de un query param, o vacío si falta o no tiene ese formato. */
function fechaDeUrl(valor: string | null): string {
  return valor && /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : '';
}
