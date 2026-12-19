import forge from 'node-forge';
import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString,
} from 'pdf-lib';
import { embedUnicodeFont } from './fonts';

/* ---------- vizuálny podpis (obrázok) ---------- */

export async function placeImage(
  bytes: Uint8Array,
  o: { page: number; rect: [number, number, number, number]; image: Uint8Array; mime: 'image/png' | 'image/jpeg' },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const img = o.mime === 'image/png' ? await doc.embedPng(o.image) : await doc.embedJpg(o.image);
  const page = doc.getPage(o.page);
  const [x1, y1, x2, y2] = o.rect;
  const w = x2 - x1;
  const h = y2 - y1;
  const k = Math.min(w / img.width, h / img.height);
  page.drawImage(img, { x: x1 + (w - img.width * k) / 2, y: y1 + (h - img.height * k) / 2, width: img.width * k, height: img.height * k });
  return doc.save({ updateFieldAppearances: false });
}

/* ---------- digitálny podpis ---------- */

export interface CertInfo {
  name: string;
  issuer: string;
  from: Date;
  to: Date;
  serial: string;
}

export interface SignOptions {
  p12: Uint8Array;
  password: string;
  reason?: string;
  location?: string;
  contact?: string;
  /** Viditeľný podpis na strane (index od 0) a obdĺžnik; bez toho je podpis neviditeľný. */
  visible?: { page: number; rect: [number, number, number, number] };
}

const SIG_BYTES = 12288;

const utf = (v: unknown) => {
  const s = String(v);
  try {
    return forge.util.decodeUtf8(s);
  } catch {
    return s;
  }
};
const cn = (a: forge.pki.CertificateField[]) => utf(a.find((x) => x.shortName === 'CN')?.value ?? a.map((x) => x.value).join(', '));

function certInfo(c: forge.pki.Certificate): CertInfo {
  return { name: cn(c.subject.attributes), issuer: cn(c.issuer.attributes), from: c.validity.notBefore, to: c.validity.notAfter, serial: c.serialNumber };
}

export function openP12(p12: Uint8Array, password: string): { key: forge.pki.PrivateKey; cert: forge.pki.Certificate; chain: forge.pki.Certificate[] } {
  let asn1: forge.asn1.Asn1;
  try {
    asn1 = forge.asn1.fromDer(forge.util.createBuffer(bin(p12)));
  } catch {
    throw new Error('Súbor s certifikátom je poškodený alebo to nie je PKCS#12 (.p12 / .pfx).');
  }
  let p: forge.pkcs12.Pkcs12Pfx;
  try {
    p = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
  } catch {
    throw new Error('Nesprávne heslo k certifikátu alebo nepodporovaný formát súboru.');
  }
  const keyBags = p.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [];
  const plain = p.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [];
  const key = [...keyBags, ...plain][0]?.key;
  const certs = (p.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert!).filter(Boolean);
  if (!key || !certs.length) throw new Error('V súbore chýba súkromný kľúč alebo certifikát.');
  const pub = (key as forge.pki.rsa.PrivateKey).n?.toString(16);
  const cert = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n?.toString(16) === pub) ?? certs[0];
  return { key, cert, chain: certs };
}

export function p12Info(p12: Uint8Array, password: string): CertInfo {
  return certInfo(openP12(p12, password).cert);
}

function bin(u: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return s;
}
function unbin(s: string): Uint8Array {
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
const n6 = (v: number) => (Math.round(v * 100) / 100).toString();

function pdfDate(d: Date): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

/** Podpíše dokument certifikátom (PKCS#7 detached, SHA-256, adbe.pkcs7.detached). */
export async function signPdf(bytes: Uint8Array, o: SignOptions): Promise<Uint8Array> {
  const { key, cert, chain } = openP12(o.p12, o.password);
  const info = certInfo(cert);
  const now = new Date();
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = doc.context;
  const PH = '9999999999';
  const sig = ctx.obj({
    Type: 'Sig',
    Filter: 'Adobe.PPKLite',
    SubFilter: 'adbe.pkcs7.detached',
    ByteRange: [0, PDFNumber.of(+PH), PDFNumber.of(+PH), PDFNumber.of(+PH)],
    Contents: PDFHexString.of('0'.repeat(SIG_BYTES * 2)),
    M: PDFString.of(pdfDate(now)),
    Name: PDFHexString.fromText(info.name),
    ...(o.reason ? { Reason: PDFHexString.fromText(o.reason) } : {}),
    ...(o.location ? { Location: PDFHexString.fromText(o.location) } : {}),
    ...(o.contact ? { ContactInfo: PDFHexString.fromText(o.contact) } : {}),
  });
  const sigRef = ctx.register(sig);
  const pageIdx = o.visible?.page ?? 0;
  const page = doc.getPage(pageIdx);
  const rect = o.visible?.rect ?? [0, 0, 0, 0];
  const w = rect[2] - rect[0];
  const h = rect[3] - rect[1];
  const widget = ctx.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    T: PDFHexString.fromText('Podpis' + Date.now().toString(36)),
    Rect: rect,
    F: 132,
    P: page.ref,
    V: sigRef,
  });
  if (o.visible) {
    const font = await embedUnicodeFont(doc);
    const size = Math.max(6, Math.min(10, h / 5));
    const lines = [
      'Digitálne podpísal:',
      info.name,
      `Dátum: ${now.toLocaleString('sk-SK')}`,
      ...(o.reason ? [`Dôvod: ${o.reason}`] : []),
      ...(o.location ? [`Miesto: ${o.location}`] : []),
    ];
    let c = `0.96 0.98 1 rg 0 0 ${n6(w)} ${n6(h)} re f 0.1 0.35 0.6 RG 0.8 w 0.4 0.4 ${n6(w - 0.8)} ${n6(h - 0.8)} re S\nBT 0.05 0.2 0.4 rg\n`;
    let y = h - 3 - size;
    for (const l of lines) {
      if (y < 2) break;
      c += `1 0 0 1 4 ${n6(y)} Tm /F0 ${n6(size)} Tf ${font.encodeText(l)} Tj\n`;
      y -= size * 1.25;
    }
    c += 'ET';
    const ap = ctx.register(
      ctx.stream(c, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h], Resources: { Font: { F0: font.ref } } } as never),
    );
    widget.set(PDFName.of('AP'), ctx.obj({ N: ap }));
  }
  const wref = ctx.register(widget);
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray) ?? ctx.obj([]);
  annots.push(wref);
  page.node.set(PDFName.of('Annots'), annots);
  let acro = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (!acro) {
    acro = ctx.obj({ Fields: [] });
    doc.catalog.set(PDFName.of('AcroForm'), acro);
  }
  const fields = acro.lookupMaybe(PDFName.of('Fields'), PDFArray) ?? ctx.obj([]);
  fields.push(wref);
  acro.set(PDFName.of('Fields'), fields);
  acro.set(PDFName.of('SigFlags'), PDFNumber.of(3));
  void PDFRef;

  const out = await doc.save({ useObjectStreams: false, updateFieldAppearances: false });
  // nájdenie zástupných údajov
  const s = bin(out);
  const brTxt = `/ByteRange [ 0 ${PH} ${PH} ${PH} ]`;
  const brPos = s.indexOf(brTxt);
  const ctPos = s.indexOf('/Contents <' + '0'.repeat(32));
  if (brPos < 0 || ctPos < 0) throw new Error('Nepodarilo sa pripraviť podpisové pole.');
  const hexStart = ctPos + '/Contents <'.length;
  const hexEnd = hexStart + SIG_BYTES * 2;
  if (s[hexEnd] !== '>') throw new Error('Nepodarilo sa pripraviť podpisové pole.');
  const a = 0;
  const b = hexStart - 1;
  const c2 = hexEnd + 1;
  const d = out.length - c2;
  const br = `/ByteRange [ ${a} ${b} ${c2} ${d} ]`.padEnd(brTxt.length, ' ');
  const buf = new Uint8Array(out);
  buf.set(unbin(br), brPos);
  const signed = new Uint8Array(b + d);
  signed.set(buf.subarray(0, b), 0);
  signed.set(buf.subarray(c2), b);

  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(bin(signed));
  for (const c of chain) p7.addCertificate(c);
  p7.addSigner({
    key: key as forge.pki.rsa.PrivateKey,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: now as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  const root = p7.toAsn1();
  // Vydavateľ sa v podpise musí zhodovať s certifikátom bajt po bajte (forge ho inak kóduje znova).
  try {
    const tbs = (cert as unknown as { tbsCertificate?: forge.asn1.Asn1 }).tbsCertificate;
    if (tbs) {
      const parts = tbs.value as forge.asn1.Asn1[];
      const off = parts[0].tagClass === forge.asn1.Class.CONTEXT_SPECIFIC ? 1 : 0;
      const issuerAsn1 = parts[off + 2];
      const sd = ((root.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0];
      const infos = (sd.value as forge.asn1.Asn1[])[(sd.value as forge.asn1.Asn1[]).length - 1];
      const ias = ((infos.value as forge.asn1.Asn1[])[0].value as forge.asn1.Asn1[])[1];
      (ias.value as forge.asn1.Asn1[])[0] = issuerAsn1;
    }
  } catch {
    /* ponechá sa kódovanie z knižnice */
  }
  const der = forge.asn1.toDer(root).getBytes();
  if (der.length > SIG_BYTES) throw new Error('Podpis je príliš veľký (príliš dlhý reťazec certifikátov).');
  const hex = forge.util.bytesToHex(der).padEnd(SIG_BYTES * 2, '0');
  buf.set(unbin(hex), hexStart);
  return buf;
}

/* ---------- overenie podpisov ---------- */

export interface SigStatus {
  name: string;
  signer: string;
  issuer: string;
  date?: string;
  reason?: string;
  intact: boolean;
  covers: boolean;
  certNow: boolean;
  note: string;
}

function derTrim(hex: string): string {
  // dĺžka DER štruktúry z hlavičky
  const b = forge.util.hexToBytes(hex.slice(0, 20));
  let len = b.charCodeAt(1);
  let hdr = 2;
  if (len & 0x80) {
    const nb = len & 0x7f;
    len = 0;
    for (let i = 0; i < nb; i++) len = len * 256 + b.charCodeAt(2 + i);
    hdr = 2 + nb;
  }
  return hex.slice(0, (hdr + len) * 2);
}

/** Vyhľadá a overí podpisy v dokumente (integrita + podpis; dôveryhodnosť reťazca sa nehodnotí). */
export async function verifySignatures(bytes: Uint8Array): Promise<SigStatus[]> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const res: SigStatus[] = [];
  const s = bin(bytes);
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    if (obj.get(PDFName.of('Type'))?.toString() !== '/Sig' && !obj.has(PDFName.of('ByteRange'))) continue;
    const brA = obj.lookupMaybe(PDFName.of('ByteRange'), PDFArray);
    const ct = obj.get(PDFName.of('Contents'));
    if (!brA || !ct) continue;
    const br = brA.asArray().map((x) => (x as PDFNumber).asNumber());
    const nm = obj.get(PDFName.of('Name'));
    const txt = (v: unknown) => {
      try {
        return (v as PDFHexString | PDFString).decodeText();
      } catch {
        return undefined;
      }
    };
    const st: SigStatus = {
      name: nm ? (txt(nm) ?? '') : 'Podpis',
      signer: '',
      issuer: '',
      date: txt(obj.get(PDFName.of('M'))),
      reason: txt(obj.get(PDFName.of('Reason'))),
      intact: false,
      covers: br.length === 4 && br[0] === 0 && br[2] + br[3] === bytes.length,
      certNow: false,
      note: '',
    };
    try {
      const hex = derTrim((ct as PDFHexString).asString());
      const signed = s.slice(br[0], br[0] + br[1]) + s.slice(br[2], br[2] + br[3]);
      const msg = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.hexToBytes(hex))) as forge.pkcs7.PkcsSignedData & {
        rawCapture: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      };
      const cap = msg.rawCapture;
      const cert = msg.certificates[0] as forge.pki.Certificate | undefined;
      // podpisujúci certifikát: podľa sériového čísla zo signerInfo, inak prvý
      let signerCert = cert;
      const sn = cap.issuer && cap.serial ? forge.util.bytesToHex(cap.serial) : '';
      for (const c of msg.certificates as forge.pki.Certificate[]) if (sn && c.serialNumber === sn) signerCert = c;
      if (!signerCert) throw new Error('V podpise chýba certifikát.');
      st.signer = cn(signerCert.subject.attributes);
      st.issuer = cn(signerCert.issuer.attributes);
      const nowD = new Date();
      st.certNow = nowD >= signerCert.validity.notBefore && nowD <= signerCert.validity.notAfter;
      const oid = forge.asn1.derToOid(cap.digestAlgorithm);
      const mk = () =>
        oid === forge.pki.oids.sha256 ? forge.md.sha256.create() : oid === forge.pki.oids.sha1 ? forge.md.sha1.create() : oid === forge.pki.oids.sha384 ? forge.md.sha384.create() : forge.md.sha512.create();
      const mdc = mk();
      mdc.update(signed);
      const digest = mdc.digest().getBytes();
      let docDigestOk = true;
      let toVerify: string;
      if (cap.authenticatedAttributes) {
        const attrs = cap.authenticatedAttributes as forge.asn1.Asn1[];
        const mdAttr = attrs.find((a) => forge.asn1.derToOid((a.value as forge.asn1.Asn1[])[0].value as string) === forge.pki.oids.messageDigest);
        const got = ((((mdAttr!.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0]).value as string);
        docDigestOk = got === digest;
        const set = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attrs);
        const m2 = mk();
        m2.update(forge.asn1.toDer(set).getBytes());
        toVerify = m2.digest().getBytes();
      } else toVerify = digest;
      const sigOk = (signerCert.publicKey as forge.pki.rsa.PublicKey).verify(toVerify, cap.signature as string);
      st.intact = docDigestOk && sigOk;
      st.note = st.intact
        ? st.covers
          ? 'Podpis je platný a dokument od podpisu nebol zmenený.'
          : 'Podpis je platný, ale po ňom boli do dokumentu pridané ďalšie zmeny.'
        : 'Podpis je NEPLATNÝ alebo bol dokument po podpise zmenený.';
    } catch (e) {
      st.note = 'Podpis sa nepodarilo overiť: ' + (e instanceof Error ? e.message : String(e));
    }
    res.push(st);
  }
  return res;
}
