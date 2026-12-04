import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked, type WritableSignal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { mensajeDeError } from '../../../core/utils/formato';
import { Button } from '../../../shared/components/button/button';
import { Dialogo, DialogoAcciones } from '../../../shared/components/dialogo/dialogo';
import { Icon } from '../../../shared/components/icon/icon';
import { ROL_CIUDADANO, SEXO, type CatalogoItem, type EventoDetalle } from '../eventos.model';

type Persona = EventoDetalle['ciudadanos'][number];
type Vehiculo = EventoDetalle['vehiculos'][number];

/** Valor del selector cuando el dato no está en el catálogo y se escribe. */
const OTRO = 'otro';
/** Domain/Enums TipoEvidenciaEnum. */
const FOTO_PLACA = 4;
const FOTO_CEDULA = 5;
const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024;

/** Catálogo cargado solo mientras el diálogo lo necesita. */
function catalogo(ruta: () => string | undefined) {
  const r = httpResource<CatalogoItem[]>(() => {
    const p = ruta();
    return p ? `${environment.apiUrl}/catalogos/${p}` : undefined;
  });
  return computed(() => (r.hasValue() ? r.value() : []));
}

/**
 * La central corrige una persona (PUT /eventos/{id}/personas/{personaId}) o un vehículo (PUT
 * /eventos/{id}/vehiculos/{vehiculoId}) de un evento, con motivo obligatorio (permiso eventos.corregir).
 * El formulario parte de lo registrado y se envía completo: lo que se borra queda vacío. Cada campo
 * cambiado queda en el histórico con su valor anterior. Opcional: subir la foto de la cédula o de la placa.
 * Abierto con `persona` o con `vehiculo`.
 */
@Component({
  selector: 'app-corregir-evento',
  standalone: true,
  imports: [Dialogo, DialogoAcciones, Button, Icon],
  templateUrl: './corregir-evento.html',
})
export class CorregirEvento {
  private readonly http = inject(HttpClient);

  readonly eventoId = input<number | null>(null);
  readonly persona = input<Persona | null>(null);
  readonly vehiculo = input<Vehiculo | null>(null);
  readonly cerrar = output();
  /** cambio = false si los datos ya eran esos (no queda en el histórico); foto = si se subió. */
  readonly corregido = output<{ cambio: boolean; foto: boolean }>();

  protected readonly OTRO = OTRO;
  protected readonly ROL = ROL_CIUDADANO;
  protected readonly sexos = Object.entries(SEXO).map(([valor, label]) => ({ valor: Number(valor), label: valor === '0' ? 'No indicado' : label }));

  protected readonly abierto = computed(() => this.eventoId() !== null && (!!this.persona() || !!this.vehiculo()));
  protected readonly titulo = computed(() => {
    const p = this.persona();
    if (p) return `Corregir persona · ${`${p.nombre ?? ''} ${p.apellido ?? ''}`.trim() || 'sin identificar'}`;
    const v = this.vehiculo();
    return v ? `Corregir vehículo · ${v.placa ?? 'sin placa'}` : 'Corregir';
  });

  // ------------------------------------------------ Catálogos
  protected readonly nacionalidades = catalogo(() => (this.abierto() && this.persona() ? 'nacionalidades' : undefined));
  protected readonly tiposVehiculo = catalogo(() => (this.abierto() && this.vehiculo() ? 'tipos-vehiculo' : undefined));
  protected readonly marcas = catalogo(() => (this.abierto() && this.vehiculo() ? 'marcas' : undefined));
  protected readonly colores = catalogo(() => (this.abierto() && this.vehiculo() ? 'colores' : undefined));
  protected readonly modelos = catalogo(() => {
    const marca = this.marca();
    return this.abierto() && this.vehiculo() && marca !== OTRO && marca ? `marcas/${marca}/modelos` : undefined;
  });

  // ------------------------------------------------ Persona
  protected readonly identificacion = signal('');
  protected readonly nombre = signal('');
  protected readonly apellido = signal('');
  protected readonly sexo = signal(0);
  protected readonly telefono = signal('');
  protected readonly nacionalidadId = signal<number | null>(null);
  protected readonly edad = signal('');

  // ------------------------------------------------ Vehículo (id de catálogo, OTRO con texto, o '' sin dato)
  protected readonly placa = signal('');
  protected readonly tipoVehiculoId = signal<number | null>(null);
  protected readonly marca = signal<string>('');
  protected readonly marcaTexto = signal('');
  protected readonly modelo = signal<string>('');
  protected readonly modeloTexto = signal('');
  protected readonly color = signal<string>('');
  protected readonly colorTexto = signal('');

  protected readonly motivo = signal('');
  protected readonly foto = signal<File | null>(null);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sucio = signal(false);

  protected readonly edadInvalida = computed(() => {
    const e = this.edad().trim();
    return !!e && !(/^\d{1,3}$/.test(e) && Number(e) <= 120);
  });

  constructor() {
    // Cada apertura parte de lo registrado
    effect(() => {
      const p = this.persona();
      const v = this.vehiculo();
      if (!this.abierto()) return;
      untracked(() => {
        if (p) {
          this.identificacion.set(p.identificacion ?? '');
          this.nombre.set(p.nombre ?? '');
          this.apellido.set(p.apellido ?? '');
          this.sexo.set(p.sexo ?? 0);
          this.telefono.set(p.telefono ?? '');
          this.nacionalidadId.set(p.nacionalidadId ?? null);
          this.edad.set(p.edad != null ? String(p.edad) : '');
        }
        if (v) {
          this.placa.set(v.placa ?? '');
          this.tipoVehiculoId.set(v.tipoVehiculoId ?? null);
          this.inicial(this.marca, this.marcaTexto, v.marcaId, v.marca);
          this.inicial(this.modelo, this.modeloTexto, v.modeloId, v.modelo);
          this.inicial(this.color, this.colorTexto, v.colorId, v.color);
        }
        this.motivo.set('');
        this.foto.set(null);
        this.error.set(null);
        this.enviando.set(false);
        this.sucio.set(false);
      });
    });
  }

  /** Con id: el del catálogo; sin id pero con nombre: texto libre ("otro"); sin nada: vacío. */
  private inicial(sel: WritableSignal<string>, texto: WritableSignal<string>, id: number | null | undefined, nombre: string | null) {
    sel.set(id != null ? String(id) : nombre ? OTRO : '');
    texto.set(id == null && nombre ? nombre : '');
  }

  protected cambiar<T>(s: WritableSignal<T>, valor: T): void {
    s.set(valor);
    this.sucio.set(true);
    this.error.set(null);
  }

  protected cambiarMarca(valor: string): void {
    this.cambiar(this.marca, valor);
    // Los modelos son de la marca: al cambiarla, el modelo de catálogo ya no aplica
    if (this.modelo() !== OTRO) this.modelo.set('');
  }

  protected elegirFoto(input: HTMLInputElement): void {
    const archivo = input.files?.[0] ?? null;
    if (archivo && !TIPOS_IMAGEN.includes(archivo.type)) {
      this.error.set('La foto debe ser JPEG, PNG o WebP.');
      input.value = '';
      return;
    }
    if (archivo && archivo.size > MAX_BYTES) {
      this.error.set('La foto no puede pasar de 10 MB.');
      input.value = '';
      return;
    }
    this.foto.set(archivo);
    this.sucio.set(true);
    this.error.set(null);
  }

  protected async guardar(): Promise<void> {
    const id = this.eventoId();
    const p = this.persona();
    const v = this.vehiculo();
    if (id === null || (!p && !v) || this.enviando()) return;
    if (!this.motivo().trim()) {
      this.error.set('Indique el motivo de la corrección.');
      return;
    }
    if (p && this.edadInvalida()) {
      this.error.set('La edad debe ser un número entre 0 y 120.');
      return;
    }
    if (v && !this.placa().trim() && !this.marca() && !this.tipoVehiculoId()) {
      this.error.set('Indique al menos la placa, el tipo o la marca del vehículo.');
      return;
    }

    this.enviando.set(true);
    this.error.set(null);
    const texto = (s: string) => s.trim() || null;
    const idDe = (s: string) => (s && s !== OTRO ? Number(s) : null);
    const libre = (sel: string, t: string) => (sel === OTRO ? texto(t) : null);
    try {
      const r = p
        ? await firstValueFrom(
            this.http.put<{ cambio: boolean }>(`${environment.apiUrl}/eventos/${id}/personas/${p.id}`, {
              identificacion: texto(this.identificacion().replace(/[^0-9A-Za-z]/g, '')),
              nombre: texto(this.nombre()),
              apellido: texto(this.apellido()),
              sexo: this.sexo(),
              telefono: texto(this.telefono()),
              nacionalidadId: this.nacionalidadId(),
              edad: this.edad().trim() ? Number(this.edad()) : null,
              motivo: this.motivo().trim(),
            }),
          )
        : await firstValueFrom(
            this.http.put<{ cambio: boolean }>(`${environment.apiUrl}/eventos/${id}/vehiculos/${v!.id}`, {
              placa: texto(this.placa().toUpperCase()),
              tipoVehiculoId: this.tipoVehiculoId(),
              marcaId: idDe(this.marca()),
              modeloId: idDe(this.modelo()),
              colorId: idDe(this.color()),
              marcaTexto: libre(this.marca(), this.marcaTexto()),
              modeloTexto: libre(this.modelo(), this.modeloTexto()),
              colorTexto: libre(this.color(), this.colorTexto()),
              motivo: this.motivo().trim(),
            }),
          );

      const foto = this.foto();
      if (foto) {
        const datos = new FormData();
        datos.append('archivo', foto);
        datos.append('tipo', String(p ? FOTO_CEDULA : FOTO_PLACA));
        datos.append('requestId', crypto.randomUUID());
        datos.append(p ? 'ciudadanoId' : 'vehiculoId', String(p ? p.id : v!.id));
        try {
          await firstValueFrom(this.http.post(`${environment.apiUrl}/eventos/${id}/evidencias`, datos));
        } catch (error: unknown) {
          // Los datos ya se corrigieron: solo falta la foto
          this.error.set(`Se guardó la corrección, pero no la foto: ${mensajeDeError(error) ?? 'error desconocido'}.`);
          this.foto.set(null);
          this.sucio.set(false);
          return;
        }
      }
      this.corregido.emit({ cambio: r.cambio, foto: !!foto });
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error) ?? 'No se pudo guardar la corrección.');
    } finally {
      this.enviando.set(false);
    }
  }
}
