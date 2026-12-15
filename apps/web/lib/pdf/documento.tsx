import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { formatearCodigo, marca, trazoAPath, type DocumentoModelo, type Trazo } from "@imsspira/core";

// Sin partición silábica: en contratos se lee mejor y evita cortes raros en nombres propios.
Font.registerHyphenationCallback((palabra) => [palabra]);

// El logo viaja con el despliegue (ver outputFileTracingIncludes). Se lee una vez por proceso.
let logo: Buffer | undefined;
const logoPng = () => (logo ??= readFileSync(join(process.cwd(), "lib", "pdf", "logo.png")));

const e = StyleSheet.create({
  pagina: { paddingTop: 40, paddingBottom: 64, paddingHorizontal: 48, fontFamily: "Helvetica", fontSize: 10, color: "#1a1a1a", lineHeight: 1.45 },
  encabezado: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 2, borderBottomColor: marca.verde, paddingBottom: 8, marginBottom: 16 },
  logo: { width: 120, height: 26 },
  eslogan: { fontSize: 8, color: marca.gris },
  titulo: { fontSize: 13, fontFamily: "Helvetica-Bold", color: marca.azul, textAlign: "center", marginBottom: 12 },
  parrafo: { textAlign: "justify", marginBottom: 8 },
  clausula: { textAlign: "justify", marginBottom: 7 },
  negrita: { fontFamily: "Helvetica-Bold", color: marca.azul },
  resumen: { borderWidth: 1, borderColor: marca.gris, borderRadius: 3, marginBottom: 12 },
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#cfcfcf", paddingVertical: 4, paddingHorizontal: 8 },
  etiqueta: { width: "30%", color: marca.gris },
  valor: { width: "70%", fontFamily: "Helvetica-Bold" },
  firmas: { flexDirection: "row", justifyContent: "space-between", marginTop: 34 },
  firma: { width: "44%", alignItems: "center" },
  linea: { width: "100%", borderTopWidth: 1, borderTopColor: "#1a1a1a", marginBottom: 3 },
  pie: { position: "absolute", bottom: 26, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: marca.gris },
  trazoCaja: { width: "100%", height: 54, justifyContent: "flex-end", alignItems: "center" },
  sello: { marginTop: 18, borderWidth: 1, borderColor: marca.verde, borderRadius: 3, padding: 7, fontSize: 8, color: "#333" },
  selloTitulo: { fontFamily: "Helvetica-Bold", color: marca.verde, marginBottom: 2 },
  marcaAgua: { position: "absolute", top: 330, left: 40, fontSize: 96, fontFamily: "Helvetica-Bold", color: "#ececec", transform: "rotate(-35deg)" },
});

/** Datos que se agregan al documento FINAL: la firma del cliente, la del representante y el sello de evidencia. */
export interface FirmaEnPdf {
  trazo: Trazo;
  nombreEscrito: string;
  firmaRepresentante: Buffer | null;
  codigo: string;
  firmadoEn: string; // ya formateado (zona de México)
  url: string; // dirección de verificación
}

export function DocumentoPdf({ modelo, folio, firmanteNombre, firma, anexoImagen }: { modelo: DocumentoModelo; folio: string; firmanteNombre: string; firma?: FirmaEnPdf; anexoImagen?: Uint8Array | null }) {
  return (
    <Document title={modelo.titulo} author="IMSSPIRA" subject={`Folio ${folio}`}>
      <Page size="LETTER" style={e.pagina}>
        {modelo.borrador && <Text fixed style={e.marcaAgua}>BORRADOR</Text>}

        <View style={e.encabezado} fixed>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- el componente Image de react-pdf no genera HTML */}
          <Image src={logoPng()} style={e.logo} />
          <Text style={e.eslogan}>{marca.eslogan}</Text>
        </View>

        <Text style={e.titulo}>{modelo.titulo}</Text>

        {modelo.resumen.length > 0 && (
          <View style={e.resumen}>
            {modelo.resumen.map((r) => (
              <View key={r.etiqueta} style={e.fila} wrap={false}>
                <Text style={e.etiqueta}>{r.etiqueta}</Text>
                <Text style={e.valor}>{r.valor}</Text>
              </View>
            ))}
          </View>
        )}

        <Text style={e.parrafo}>{modelo.preambulo}</Text>
        {modelo.clausulas.map((c) => (
          <Text key={c.ordinal} style={e.clausula} wrap>
            <Text style={e.negrita}>{c.ordinal}. {c.titulo} </Text>
            {c.texto}
          </Text>
        ))}
        <View wrap={false}>
        <Text style={[e.parrafo, { marginTop: 4 }]}>{modelo.cierre}</Text>

        <View style={e.firmas}>
          <View style={e.firma}>
            <View style={e.trazoCaja}>
              {firma && (
                <Svg viewBox="0 0 600 240" style={{ width: 140, height: 56 }}>
                  <Path d={trazoAPath(firma.trazo, 600, 240)} stroke={marca.azul} strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              )}
            </View>
            <View style={e.linea} /><Text style={e.negrita}>EL CLIENTE</Text><Text>{firma?.nombreEscrito ?? firmanteNombre}</Text>
          </View>
          <View style={e.firma}>
            <View style={e.trazoCaja}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf */}
              {firma?.firmaRepresentante && <Image src={firma.firmaRepresentante} style={{ height: 52, objectFit: "contain" }} />}
            </View>
            <View style={e.linea} /><Text style={e.negrita}>IMSSPIRA</Text><Text>Representante legal</Text>
          </View>
        </View>

        {firma && (
          <View style={e.sello}>
            <Text style={e.selloTitulo}>Documento firmado electrónicamente</Text>
            <Text>Firmado el {firma.firmadoEn} · Folio {folio} · Código de verificación {formatearCodigo(firma.codigo)}</Text>
            <Text>Verifica su autenticidad en {firma.url}</Text>
          </View>
        )}
        </View>

        <View style={e.pie} fixed>
          <Text>Folio {folio} · Versión legal {modelo.versionLegal}{modelo.borrador ? " · BORRADOR" : ""}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>

      {/* Anexo: foto del comprobante de domicilio (el domicilio ya no se escribe: es el que consta aquí) */}
      {modelo.anexo && anexoImagen && (
        <Page size="LETTER" style={e.pagina}>
          {modelo.borrador && <Text fixed style={e.marcaAgua}>BORRADOR</Text>}
          <View style={e.encabezado} fixed>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- el componente Image de react-pdf no genera HTML */}
            <Image src={logoPng()} style={e.logo} />
            <Text style={e.eslogan}>{marca.eslogan}</Text>
          </View>
          <Text style={e.titulo}>{modelo.anexo.titulo}</Text>
          <Text style={e.parrafo}>{modelo.anexo.leyenda}</Text>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf */}
          <Image src={Buffer.from(anexoImagen)} style={{ width: "100%", height: 520, objectFit: "contain", marginTop: 6, borderWidth: 1, borderColor: marca.gris }} />
          <Text style={{ fontSize: 7.5, color: marca.gris, marginTop: 8 }}>Huella SHA-256 de la imagen: {modelo.anexo.sha256}</Text>
          <View style={e.pie} fixed>
            <Text>Folio {folio} · Versión legal {modelo.versionLegal}{modelo.borrador ? " · BORRADOR" : ""}</Text>
            <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
          </View>
        </Page>
      )}
    </Document>
  );
}

const k = StyleSheet.create({
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#cfcfcf", paddingVertical: 5 },
  et: { width: "34%", color: marca.gris },
  va: { width: "66%", fontFamily: "Helvetica-Bold" },
  hash: { width: "66%", fontFamily: "Courier", fontSize: 7.5 },
});

export interface DatosConstancia {
  folio: string;
  nombre: string;
  curp: string;
  firmadoEn: string;
  codigo: string;
  urlVerificacion: string;
  qr: string; // data URL (PNG)
  versionLegal: string;
  monto: string;
  aceptadoEn: string;
  videoSha256: string;
  documentos: { etiqueta: string; sha256: string }[];
  ip: string | null;
  dispositivo: string | null;
  borrador: boolean;
  identidad: { ine: string };
  comprobanteSha256: string | null;
}

/** Comprobante del acto de firma: reúne la evidencia y las huellas para poder verificar los documentos. */
export function ConstanciaPdf({ c }: { c: DatosConstancia }) {
  const filas: [string, string, boolean?][] = [
    ["Folio", c.folio], ["Firmante", c.nombre], ["CURP", c.curp], ["Fecha y hora de firma", c.firmadoEn],
    ["Código de verificación", formatearCodigo(c.codigo)], ["Versión de la configuración legal", c.versionLegal],
    ["Honorarios aceptados", c.monto], ["Aceptación (casilla y video)", c.aceptadoEn],
    ["SHA-256 del video", c.videoSha256, true],
    ...(c.comprobanteSha256 ? [["SHA-256 del comprobante de domicilio", c.comprobanteSha256, true] as [string, string, boolean]] : []),
    ...c.documentos.map((d) => [`SHA-256 ${d.etiqueta}`, d.sha256, true] as [string, string, boolean]),
    ["Verificación de la INE al firmar", c.identidad.ine],
    ["Dirección IP", c.ip ?? "No disponible"], ["Dispositivo", c.dispositivo ?? "No disponible"],
  ];
  return (
    <Document title="Constancia de firma electrónica" author="IMSSPIRA" subject={`Folio ${c.folio}`}>
      <Page size="LETTER" style={e.pagina}>
        {c.borrador && <Text fixed style={e.marcaAgua}>BORRADOR</Text>}
        <View style={e.encabezado} fixed>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf */}
          <Image src={logoPng()} style={e.logo} />
          <Text style={e.eslogan}>{marca.eslogan}</Text>
        </View>
        <Text style={e.titulo}>CONSTANCIA DE FIRMA ELECTRÓNICA</Text>
        <Text style={e.parrafo}>
          Esta constancia acredita que la persona indicada firmó electrónicamente los documentos que se listan, y reúne las huellas
          que permiten comprobar que no han sido modificados.
        </Text>
        <View>
          {filas.map(([et, va, esHash]) => (
            <View key={et} style={k.fila} wrap={false}>
              <Text style={k.et}>{et}</Text>
              <Text style={esHash ? k.hash : k.va}>{va}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 20 }} wrap={false}>
          <Image src={c.qr} style={{ width: 96, height: 96 }} />
          <View style={{ marginLeft: 14, flex: 1 }}>
            <Text style={e.negrita}>Verifica estos documentos</Text>
            <Text>Escanea el código o visita {c.urlVerificacion}</Text>
            <Text style={{ marginTop: 4, color: marca.gris }}>
              Ahí puedes subir tu PDF y comprobar que su huella coincide con la registrada el día de la firma.
            </Text>
          </View>
        </View>
        <View style={e.pie} fixed>
          <Text>Folio {c.folio} · Versión legal {c.versionLegal}{c.borrador ? " · BORRADOR" : ""}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
