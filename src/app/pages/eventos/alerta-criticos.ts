import { httpResource } from '@angular/common/http';
import { effect, inject } from '@angular/core';

import { environment } from '../../../environments/environment';
import type { PagedResult } from '../../core/models/paged-result';
import { AvisosService } from '../../core/services/avisos.service';
import { alCambiar } from '../../core/services/tiempo-real.service';
import { EstadoEvento, PrioridadEvento, type EventoListItem } from './eventos.model';

/**
 * Aviso sonoro y en pantalla cuando aparece un evento crítico sin completar (heridos o ambulancia pedida),
 * sin importar los filtros del listado: consulta aparte los críticos más recientes y se refresca en tiempo
 * real. Los que ya estaban al abrir la página no suenan; solo los nuevos o los que pasan a crítico.
 * Se llama en el constructor de la página; `abrir` muestra el evento desde el aviso.
 */
export function alertaCriticos(abrir: (id: number) => void): void {
  const avisos = inject(AvisosService);
  const criticos = httpResource<PagedResult<EventoListItem>>(() => ({
    url: `${environment.apiUrl}/eventos`,
    params: { page: 1, size: 20, prioridad: PrioridadEvento.Critica },
  }));
  alCambiar('eventos', () => criticos.reload());

  let conocidos: Set<number> | null = null;
  effect(() => {
    if (!criticos.hasValue()) return;
    const abiertos = criticos.value().items.filter((e) => e.estado !== EstadoEvento.Completado);
    // Primera carga: lo que ya había no es novedad
    if (conocidos === null) {
      conocidos = new Set(abiertos.map((e) => e.id));
      return;
    }
    const nuevos = abiertos.filter((e) => !conocidos!.has(e.id));
    nuevos.forEach((e) => conocidos!.add(e.id));
    if (!nuevos.length) return;

    sonar();
    for (const e of nuevos) {
      const lugar = e.direccion ? ` · ${e.direccion}` : '';
      avisos.error(`Evento crítico #${e.id}: ${e.tipos.join(', ') || 'sin tipo'}${lugar}`, {
        label: 'Ver',
        ejecutar: () => abrir(e.id),
      });
    }
  });
}

let contexto: AudioContext | null = null;

/** Tres pitidos agudos con Web Audio (sin archivo). Si el navegador bloquea el audio, queda el aviso. */
function sonar(): void {
  try {
    contexto ??= new AudioContext();
    void contexto.resume();
    const inicio = contexto.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = contexto.createOscillator();
      const gan = contexto.createGain();
      osc.type = 'square';
      osc.frequency.value = i % 2 ? 2_900 : 3_500;
      const t = inicio + i * 0.35;
      gan.gain.setValueAtTime(0.0001, t);
      gan.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gan.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gan).connect(contexto.destination);
      osc.start(t);
      osc.stop(t + 0.27);
    }
  } catch {
    // Sin audio: el aviso en pantalla basta
  }
}
