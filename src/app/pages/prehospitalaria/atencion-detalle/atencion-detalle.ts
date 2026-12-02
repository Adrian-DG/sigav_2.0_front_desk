import { Component, input } from '@angular/core';

import { fechaHora } from '../../../core/utils/formato';
import { Badge } from '../../../shared/components/badge/badge';
import {
  CAUSA_ATENCION,
  DESPACHO,
  LLENADO_CAPILAR,
  MOTIVO_NO_TRASLADO,
  TIPO_ATENCION,
  type AtencionPrehospitalaria,
} from '../prehospitalaria.model';

/**
 * Datos clínicos de la atención prehospitalaria de un paciente (dentro del detalle del evento): despacho,
 * traslado, clínico, personal y la tabla de signos vitales (una fila por toma, Glasgow con su total).
 */
@Component({
  selector: 'app-atencion-detalle',
  standalone: true,
  imports: [Badge],
  templateUrl: './atencion-detalle.html',
})
export class AtencionDetalle {
  readonly atencion = input.required<AtencionPrehospitalaria>();

  protected readonly DESPACHO = DESPACHO;
  protected readonly TIPO = TIPO_ATENCION;
  protected readonly CAUSA = CAUSA_ATENCION;
  protected readonly MOTIVO = MOTIVO_NO_TRASLADO;
  protected readonly LLENADO = LLENADO_CAPILAR;
  protected readonly fechaHora = fechaHora;

  /** Textos clínicos con contenido, en el orden del formulario. */
  protected clinico(a: AtencionPrehospitalaria): { etiqueta: string; texto: string }[] {
    return [
      { etiqueta: 'Antecedentes', texto: a.antecedentes ?? 'Desconocidos' },
      { etiqueta: 'Hallazgos positivos', texto: a.hallazgosPositivos },
      { etiqueta: 'Diagnóstico presuntivo', texto: a.diagnosticoPresuntivo },
      { etiqueta: 'Procedimientos realizados', texto: a.procedimientosRealizados },
      { etiqueta: 'Insumos y medicamentos', texto: a.insumosUtilizados },
    ].filter((c): c is { etiqueta: string; texto: string } => !!c.texto);
  }

  /** "120/80", "120/—" o "—". */
  protected tension(sistolica: number | null, diastolica: number | null): string {
    if (sistolica === null && diastolica === null) return '—';
    return `${sistolica ?? '—'}/${diastolica ?? '—'}`;
  }

  protected valor(v: number | null): string {
    return v === null ? '—' : String(v);
  }

  /** Glasgow 3-8: grave; 9-12: moderado; 13-15: leve. */
  protected tonoGlasgow(total: number): 'danger' | 'warning' | 'secondary' {
    return total <= 8 ? 'danger' : total <= 12 ? 'warning' : 'secondary';
  }
}
