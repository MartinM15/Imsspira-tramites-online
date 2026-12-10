import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { marca, type DocumentoModelo } from "@imsspira/core";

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
  marcaAgua: { position: "absolute", top: 330, left: 40, fontSize: 96, fontFamily: "Helvetica-Bold", color: "#ececec", transform: "rotate(-35deg)" },
});

export function DocumentoPdf({ modelo, folio, firmanteNombre }: { modelo: DocumentoModelo; folio: string; firmanteNombre: string }) {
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
        <Text style={[e.parrafo, { marginTop: 4 }]}>{modelo.cierre}</Text>

        <View style={e.firmas} wrap={false}>
          <View style={e.firma}><View style={e.linea} /><Text style={e.negrita}>EL CLIENTE</Text><Text>{firmanteNombre}</Text></View>
          <View style={e.firma}><View style={e.linea} /><Text style={e.negrita}>IMSSPIRA</Text><Text>Representante legal</Text></View>
        </View>

        <View style={e.pie} fixed>
          <Text>Folio {folio} · Versión legal {modelo.versionLegal}{modelo.borrador ? " · BORRADOR" : ""}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
