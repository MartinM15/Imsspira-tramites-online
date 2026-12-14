/**
 * Pantalla de éxito tras firmar: grande y fácil de notar. El texto blanco sobre verde va solo en tamaño grande (regla 10
 * de la marca); el resto del mensaje va sobre blanco. Las animaciones se apagan si la persona pidió "reducir movimiento".
 */
const CONFETI = [
  { x: 8, c: "#518F22", d: 0.0, r: 12 }, { x: 18, c: "#0F1B4C", d: 0.25, r: -20 }, { x: 28, c: "#858585", d: 0.1, r: 30 },
  { x: 38, c: "#518F22", d: 0.4, r: -8 }, { x: 48, c: "#0F1B4C", d: 0.05, r: 18 }, { x: 58, c: "#518F22", d: 0.3, r: -26 },
  { x: 68, c: "#858585", d: 0.15, r: 10 }, { x: 78, c: "#0F1B4C", d: 0.45, r: -14 }, { x: 88, c: "#518F22", d: 0.2, r: 24 },
  { x: 13, c: "#858585", d: 0.5, r: -30 }, { x: 53, c: "#518F22", d: 0.55, r: 6 }, { x: 93, c: "#0F1B4C", d: 0.35, r: -10 },
];

export function ExitoFirma({ nombre, codigo }: { nombre: string; codigo?: string | null }) {
  return (
    <section aria-live="polite" className="relative mt-6 overflow-hidden rounded-2xl border-2 border-verde bg-white text-center shadow-lg animate-exito">
      {/* Confeti con los colores de la marca */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {CONFETI.map((p, i) => (
          <span
            key={i}
            className="absolute -top-3 h-2.5 w-1.5 rounded-sm animate-confeti"
            style={{ left: `${p.x}%`, backgroundColor: p.c, animationDelay: `${p.d}s`, rotate: `${p.r}deg` }}
          />
        ))}
      </div>

      <div className="relative bg-verde px-4 pb-6 pt-7">
        <svg viewBox="0 0 80 80" className="mx-auto h-20 w-20" role="img" aria-label="Firma exitosa">
          <circle cx="40" cy="40" r="36" fill="#fff" />
          <path d="M24 41 l12 12 l21 -25" fill="none" stroke="#518F22" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" className="animate-trazo" />
        </svg>
        <h1 className="mt-3 text-3xl font-extrabold leading-tight text-white">¡Documentos firmados con éxito!</h1>
      </div>

      <div className="relative px-4 py-4 text-azul">
        <p className="text-base">Gracias, <strong>{nombre.trim().split(/\s+/)[0]}</strong>. Tu firma quedó registrada.</p>
        {codigo && (
          <p className="mt-2 text-sm text-gris">
            Código de verificación: <strong className="font-mono text-azul">{codigo}</strong>
          </p>
        )}
      </div>
    </section>
  );
}
