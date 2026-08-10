import type React from "react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { COMPANY, COMPANY_LEGAL } from "@/lib/company";
import { EmailsDocument } from "@/components/ui/emails-document";
import { formatEuros, formatDate, clientDisplayName } from "@/lib/format";
import { PrintToolbar } from "./print-toolbar";
import { PageDeGarde } from "./page-de-garde";
import { TamponSDAprint } from "@/components/tampon-sda";
import { CGVAnnexe } from "./cgv-annexe";
import { RichText } from "@/components/ui/rich-text";
import { computeSousTotaux, computeSectionClosures } from "@/lib/devis-subtotals";

// Toujours recalculé à la demande : ce document doit refléter la dernière
// sauvegarde (page de garde, lignes…), jamais une version mise en cache par
// le navigateur ou un CDN.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ApercuDevisPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sansPrix?: string; synthese?: string; descriptif?: string; noPrint?: string; paraphes?: string; locked?: string; clientInitiales?: string }>;
}) {
  const { id } = await params;
  const { sansPrix: sansPrixParam, synthese: syntheseParam, descriptif: descriptifParam, noPrint: noPrintParam, paraphes: paraphesParam, locked: lockedParam, clientInitiales } = await searchParams;
  const sansPrix     = sansPrixParam  === "1";
  const locked       = lockedParam    === "1";
  const showParaphes = locked || paraphesParam === "1";
  const synthese  = syntheseParam  === "1";
  const descriptif = descriptifParam === "1";
  const noPrint   = noPrintParam   === "1";

  const devis = await prisma.devis.findUnique({
    where: { id },
    include: {
      chantier: true,
      client: true,
      lignes: { orderBy: { ordre: "asc" } },
      signature: { select: { nomSignataire: true, dateSignature: true, imageSignature: true } },
    },
  });

  if (!devis) notFound();

  const lignes = devis.lignes;
  const chapitres = lignes.filter(l => l.type === "CHAPITRE");

  function lineStyle(l: (typeof lignes)[0]): React.CSSProperties {
    try {
      const s = JSON.parse(l.styleTexte ?? "{}") as { fontFamily?: string; fontSize?: number; color?: string; bulletStyle?: string; numberStyle?: string; textAlign?: string };
      return {
        fontFamily: s.fontFamily || undefined,
        fontSize: s.fontSize ? `${s.fontSize}px` : undefined,
        color: s.color || undefined,
        textAlign: s.textAlign as React.CSSProperties["textAlign"] || undefined,
        ...(s.bulletStyle ? { "--list-bullet-style": s.bulletStyle } : {}),
        ...(s.numberStyle ? { "--list-number-style": s.numberStyle } : {}),
      } as React.CSSProperties;
    } catch { return {}; }
  }
  const hasTVAReduite = lignes.some(l => l.tauxTVA && l.tauxTVA < 10);
  // descriptif = sans P.U. ni total ligne, mais avec sous-totaux et récap HT/TVA/TTC
  const nbCols = (sansPrix || descriptif) ? 4 : 6;
  const sousTotaux = computeSousTotaux(lignes, (l) => (l.type === "LIGNE" ? l.totalHT ?? 0 : 0));
  const { closingBefore, closingAtEnd } = computeSectionClosures(lignes);

  // Sous-total effectif d'un titre : null si masqué, sinon la valeur manuelle
  // si renseignée, sinon le calcul automatique.
  function sousTotalAffiche(titleIdx: number): number | null {
    const l = lignes[titleIdx];
    if (l.sousTotalMasque) return null;
    return l.sousTotalManuel ?? sousTotaux[titleIdx];
  }

  return (
    <>
      <PrintToolbar label={`Aperçu PDF — ${devis.numero} · ${devis.statut}${sansPrix ? " · Sans prix" : ""}${synthese ? " · Synthèse" : ""}${descriptif ? " · Descriptif + totaux" : ""}`} noPrint={noPrint} showParaphes={showParaphes} lockedParaphes={locked} />

      <div className="mx-auto my-8 w-full max-w-[210mm] bg-white shadow-xl print:my-0 print:shadow-none">
        <PageDeGarde devis={devis} />
      </div>

      {/* Document A4 */}
      <div className="mx-auto my-8 w-full max-w-[210mm] bg-white shadow-xl print:my-0 print:shadow-none">
        <div className="px-12 py-10 print:px-7 print:py-4">

          {sansPrix && (
            <div className="mb-4 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-2 text-center">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Document sans prix — quantités uniquement</p>
            </div>
          )}

          {synthese && (
            <div className="mb-4 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-2 text-center">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Synthèse — sous-totaux et totaux uniquement</p>
            </div>
          )}
          {descriptif && (
            <div className="mb-4 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-2 text-center">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Document descriptif — sous-totaux et totaux HT/TVA/TTC</p>
            </div>
          )}

          {/* En-tête SDA Rénovation */}
          <div className="flex items-start justify-between border-b-2 border-[#F7941E] pb-6 mb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <img src="/logo.png" alt="SDA Rénovation" className="h-10 w-auto object-contain" />
                <p className="text-xs text-slate-500">{COMPANY.activite}</p>
              </div>
              <div className="mt-2 text-xs text-slate-500 space-y-0.5">
                <p>{COMPANY.adresse} — {COMPANY.codePostal} {COMPANY.ville}</p>
                <p><EmailsDocument /> · {COMPANY.site}</p>
                <p>SIREN {COMPANY.siren} · TVA {COMPANY.tvaIntracommunautaire}</p>
              </div>
            </div>

            <div className="text-right">
              <p className="text-2xl font-bold text-[#1E2F6E]">DEVIS</p>
              <p className="mt-1 text-base font-semibold text-slate-700">{devis.numero}</p>
              {devis.version > 1 && (
                <p className="text-xs text-slate-400">Version {devis.version}</p>
              )}
              <div className="mt-2 text-xs text-slate-500 space-y-0.5">
                <p>Date : {formatDate(devis.dateCreation)}</p>
                {devis.dateValidite && <p>Valable jusqu&apos;au : {formatDate(devis.dateValidite)}</p>}
              </div>
              {devis.statut !== "BROUILLON" && (
                <span className={`mt-2 inline-block rounded-full px-3 py-0.5 text-xs font-semibold ${
                  devis.statut === "ACCEPTE" ? "bg-green-100 text-green-700" :
                  devis.statut === "REFUSE"  ? "bg-red-100 text-red-700" :
                  devis.statut === "ENVOYE"  ? "bg-blue-100 text-blue-700" :
                  "bg-slate-100 text-slate-600"
                }`}>
                  {devis.statut === "ACCEPTE" ? "✓ Accepté" :
                   devis.statut === "REFUSE"  ? "✗ Refusé" :
                   devis.statut === "ENVOYE"  ? "Envoyé" : devis.statut}
                </span>
              )}
            </div>
          </div>

          {/* Bloc Chantier / Client */}
          <div className="mb-6 grid grid-cols-2 gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Chantier</p>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <p className="font-semibold text-[#1E2F6E]">{devis.chantier.nom}</p>
                <p className="text-xs text-slate-500">{devis.chantier.reference}</p>
                {devis.chantier.adresse && <p className="text-xs text-slate-500 mt-1">{devis.chantier.adresse}{devis.chantier.codePostal ? ", " + devis.chantier.codePostal : ""}{devis.chantier.ville ? " " + devis.chantier.ville : ""}</p>}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Client / Maître d&apos;ouvrage</p>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <p className="font-semibold text-[#1E2F6E]">{clientDisplayName(devis.client)}</p>
                {devis.client.reference && <p className="text-xs text-slate-500">{devis.client.reference}</p>}
                {devis.client.adresse && <p className="text-xs text-slate-500 mt-0.5">{devis.client.adresse}</p>}
                {(devis.client.codePostal || devis.client.ville) && (
                  <p className="text-xs text-slate-500">{devis.client.codePostal} {devis.client.ville}</p>
                )}
                {devis.client.email && <p className="text-xs text-slate-500">{devis.client.email}</p>}
                {devis.client.telephone && <p className="text-xs text-slate-500">{devis.client.telephone}</p>}
              </div>
            </div>
          </div>

          {/* Infos DCE / objet */}
          {(devis.objet || devis.referenceMarche || devis.lot || devis.maitreOeuvre || devis.delaiExecution || devis.modaliteReglement) && (
            <div className="mb-6 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
                {devis.objet && (
                  <div className="col-span-2">
                    <span className="font-semibold text-slate-500">Objet : </span>
                    <span className="text-slate-700">{devis.objet}</span>
                  </div>
                )}
                {devis.referenceMarche && (
                  <div><span className="font-semibold text-slate-500">Réf. marché : </span><span className="text-slate-700">{devis.referenceMarche}</span></div>
                )}
                {devis.lot && (
                  <div><span className="font-semibold text-slate-500">Lot / corps d&apos;état : </span><span className="text-slate-700">{devis.lot}</span></div>
                )}
                {devis.maitreOeuvre && (
                  <div><span className="font-semibold text-slate-500">Maître d&apos;œuvre : </span><span className="text-slate-700">{devis.maitreOeuvre}</span></div>
                )}
                {devis.delaiExecution && (
                  <div><span className="font-semibold text-slate-500">Délai d&apos;exécution : </span><span className="text-slate-700">{devis.delaiExecution}</span></div>
                )}
                {devis.modaliteReglement && (
                  <div className="col-span-2"><span className="font-semibold text-slate-500">Modalités de règlement : </span><span className="text-slate-700">{devis.modaliteReglement}</span></div>
                )}
              </div>
            </div>
          )}

          {/* Tableau des lignes */}
          <div className="mb-6">
            {synthese ? (
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F7941E] text-white">
                    <th className="px-3 py-2 text-left font-semibold text-xs">Désignation</th>
                    <th className="px-3 py-2 text-right font-semibold text-xs w-32">Sous-total HT</th>
                  </tr>
                </thead>
                <tbody>
                  {lignes.map((ligne, i) => {
                    if (ligne.type !== "CHAPITRE" && ligne.type !== "SOUS_CHAPITRE") return null;
                    const montant = sousTotalAffiche(i);
                    if (montant == null) return null;
                    return (
                      <tr
                        key={ligne.id}
                        className={ligne.type === "CHAPITRE" ? "bg-[#F7941E]/8" : "bg-slate-50"}
                        style={{ breakInside: "avoid", pageBreakInside: "avoid" }}
                      >
                        <td className={`px-3 whitespace-pre-wrap ${
                          ligne.type === "CHAPITRE"
                            ? "py-2 font-bold text-[#1E2F6E] text-sm border-t-2 border-[#F7941E]/50"
                            : "py-1.5 font-semibold text-slate-700 text-xs pl-6 border-t border-slate-200"
                        }`} style={lineStyle(ligne)}>
                          <RichText html={ligne.designation} />
                        </td>
                        <td className={`px-3 text-right font-bold text-[#1E2F6E] ${
                          ligne.type === "CHAPITRE" ? "py-2 border-t-2 border-[#F7941E]/50" : "py-1.5 text-xs border-t border-slate-200"
                        }`}>
                          {formatEuros(montant)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-[#F7941E] text-white">
                  <th className="px-3 py-2 text-left font-semibold text-xs w-16">Code</th>
                  <th className="px-3 py-2 text-left font-semibold text-xs">Désignation</th>
                  <th className="px-3 py-2 text-center font-semibold text-xs w-14">Unité</th>
                  <th className="px-3 py-2 text-right font-semibold text-xs w-16">Qté</th>
                  {!sansPrix && !descriptif && (
                    <>
                      <th className="px-3 py-2 text-right font-semibold text-xs w-24">P.U. HT</th>
                      <th className="px-3 py-2 text-right font-semibold text-xs w-24">Total HT</th>
                    </>
                  )}
                </tr>
              </thead>
              {lignes.map((ligne, i) => {
                  const cr = (ligne as typeof ligne & { clausesReserves?: string | null }).clausesReserves;
                  let clauses: string[] = [];
                  try { if (cr) clauses = JSON.parse(cr) as string[]; } catch { /* noop */ }

                  const subtotalRows = (!sansPrix || descriptif)
                    ? closingBefore[i].map((titleIdx) => {
                        const montant = sousTotalAffiche(titleIdx);
                        if (montant == null) return null;
                        return (
                          <SousTotalRow
                            key={`sous-total-${lignes[titleIdx].id}`}
                            montant={montant}
                            niveau={lignes[titleIdx].type === "SOUS_CHAPITRE" ? "sous_chapitre" : "chapitre"}
                            nbCols={nbCols}
                          />
                        );
                      })
                    : null;

                  if (ligne.type === "CHAPITRE") {
                    return (
                      <tbody key={ligne.id} style={{ breakInside: "avoid", pageBreakInside: "avoid", breakAfter: "avoid", pageBreakAfter: "avoid" }}>
                        {subtotalRows}
                        <tr className="bg-[#F7941E]/8">
                          <td colSpan={nbCols} className="px-3 py-2 font-bold text-[#1E2F6E] text-sm border-t-2 border-[#F7941E]/50 whitespace-pre-wrap" style={lineStyle(ligne)}>
                            <RichText html={ligne.designation} />
                          </td>
                        </tr>
                        {clauses.length > 0 && (
                          <tr className="bg-red-50/30">
                            <td colSpan={nbCols} className="px-3 py-2 pl-6">
                              <p className="text-[9px] font-bold uppercase tracking-widest text-red-600 mb-1">Clauses et Réserves :</p>
                              <ul className="space-y-0.5">
                                {clauses.map((c, ci) => (
                                  <li key={ci} className="flex items-start gap-1.5 text-[10px] italic text-red-600">
                                    <span className="mt-0.5">•</span><span>{c}</span>
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    );
                  }
                  if (ligne.type === "CLAUSE_RESERVE") {
                    return (
                      <tbody key={ligne.id} style={{ breakInside: "avoid", pageBreakInside: "avoid" }}>
                        <tr className="bg-red-50/60">
                          <td colSpan={nbCols} className="px-3 py-2 pl-6 border-t border-red-100">
                            <p className="text-[9px] font-bold uppercase tracking-widest text-red-600 mb-0.5">Clause / réserve</p>
                            <p className="text-xs italic text-red-700 whitespace-pre-wrap" style={lineStyle(ligne)}><RichText html={ligne.designation} /></p>
                          </td>
                        </tr>
                      </tbody>
                    );
                  }
                  if (ligne.type === "SOUS_CHAPITRE") {
                    return (
                      <tbody key={ligne.id} style={{ breakInside: "avoid", pageBreakInside: "avoid", breakAfter: "avoid", pageBreakAfter: "avoid" }}>
                        {subtotalRows}
                        <tr className="bg-slate-50">
                          <td colSpan={nbCols} className="px-3 py-1.5 font-semibold text-slate-700 text-xs pl-6 border-t border-slate-200 whitespace-pre-wrap" style={lineStyle(ligne)}>
                            <RichText html={ligne.designation} />
                          </td>
                        </tr>
                        {clauses.length > 0 && (
                          <tr className="bg-red-50/30">
                            <td colSpan={nbCols} className="px-3 py-1.5 pl-8">
                              <p className="text-[9px] font-bold uppercase tracking-widest text-red-600 mb-1">Clauses et Réserves :</p>
                              <ul className="space-y-0.5">
                                {clauses.map((c, ci) => (
                                  <li key={ci} className="flex items-start gap-1.5 text-[10px] italic text-red-600">
                                    <span className="mt-0.5">•</span><span>{c}</span>
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    );
                  }
                  // PRESTATION_COMPLEMENTAIRE → section dédiée ci-dessous, pas dans le tableau principal
                  if (ligne.type === "PRESTATION_COMPLEMENTAIRE") return null;
                  // LIGNE normale
                  return (
                    <tbody key={ligne.id} style={{ breakInside: "avoid", pageBreakInside: "avoid" }}>
                      <tr className={i % 2 === 0 ? "bg-white" : "bg-slate-50/40"}>
                        <td className="px-3 py-1.5 text-xs text-slate-400 pl-8 align-top">{ligne.codeArticle ?? "—"}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-700 pl-8 whitespace-pre-wrap align-top" style={lineStyle(ligne)}><RichText html={ligne.designation} /></td>
                        <td className="px-3 py-1.5 text-xs text-center text-slate-500 align-top">{ligne.unite ?? "—"}</td>
                        <td className="px-3 py-1.5 text-xs text-right text-slate-700 align-top">{ligne.quantite?.toFixed(2) ?? "—"}</td>
                        {!sansPrix && !descriptif && (
                          <>
                            <td className="px-3 py-1.5 text-xs text-right text-slate-700 align-top">{ligne.prixUnitaireHT != null ? formatEuros(ligne.prixUnitaireHT) : "—"}</td>
                            <td className="px-3 py-1.5 text-xs text-right font-medium text-slate-700 align-top">{ligne.totalHT != null ? formatEuros(ligne.totalHT) : "—"}</td>
                          </>
                        )}
                      </tr>
                      {clauses.length > 0 && (
                        <tr className="bg-red-50/30">
                          <td colSpan={nbCols} className="px-3 py-1.5 pl-10">
                            <p className="text-[9px] font-bold uppercase tracking-widest text-red-600 mb-1">Clauses et Réserves :</p>
                            <ul className="space-y-0.5">
                              {clauses.map((c, ci) => (
                                <li key={ci} className="flex items-start gap-1.5 text-[10px] italic text-red-600">
                                  <span className="mt-0.5">•</span><span>{c}</span>
                                </li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  );
                })}
                {(!sansPrix || descriptif) && closingAtEnd.length > 0 && (
                  <tbody>
                    {closingAtEnd.map((titleIdx) => {
                      const montant = sousTotalAffiche(titleIdx);
                      if (montant == null) return null;
                      return (
                        <SousTotalRow
                          key={`sous-total-${lignes[titleIdx].id}`}
                          montant={montant}
                          niveau={lignes[titleIdx].type === "SOUS_CHAPITRE" ? "sous_chapitre" : "chapitre"}
                          nbCols={nbCols}
                        />
                      );
                    })}
                  </tbody>
                )}
            </table>
            )}
          </div>

          {/* Récapitulatif totaux */}
          {(!sansPrix || descriptif) && (
            <div className="flex justify-end mb-6">
              <div className="w-72">
                <div className="flex justify-between border-t border-slate-200 py-1.5 text-sm">
                  <span className="text-slate-500">Total HT</span>
                  <span className="font-medium">{formatEuros(devis.totalHT)}</span>
                </div>
                {hasTVAReduite ? (
                  <>
                    <div className="flex justify-between py-1.5 text-sm">
                      <span className="text-slate-500">TVA 5,5% (réduite)</span>
                      <span className="font-medium text-slate-700">—</span>
                    </div>
                    <div className="flex justify-between py-1.5 text-sm">
                      <span className="text-slate-500">TVA 10% (intermédiaire)</span>
                      <span className="font-medium text-slate-700">—</span>
                    </div>
                    <div className="flex justify-between py-1.5 text-sm">
                      <span className="text-slate-500">TVA 20% (normale)</span>
                      <span className="font-medium text-slate-700">—</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between py-1.5 text-sm">
                    <span className="text-slate-500">TVA</span>
                    <span className="font-medium">{formatEuros(devis.totalTVA)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t-2 border-[#F7941E] pt-2 mt-1">
                  <span className="text-base font-bold text-[#1E2F6E]">TOTAL TTC</span>
                  <span className="text-base font-bold text-[#1E2F6E]">{formatEuros(devis.totalTTC)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Options / Prestations complémentaires */}
          {(() => {
            const options = lignes.filter(l => l.type === "PRESTATION_COMPLEMENTAIRE" && !l.sousTotalMasque);
            if (options.length === 0) return null;
            const totalOpt = options.reduce((s, l) => s + (l.totalHT ?? 0), 0);
            return (
              <div className="mb-6">
                <div className="mb-2 flex items-center gap-2">
                  <div className="h-px flex-1 bg-teal-200" />
                  <span className="text-[9px] font-bold uppercase tracking-widest text-teal-600">Options / Prestations complémentaires</span>
                  <div className="h-px flex-1 bg-teal-200" />
                </div>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-teal-600 text-white">
                      <th className="px-3 py-1.5 text-left text-[10px] font-semibold w-12">Réf.</th>
                      <th className="px-3 py-1.5 text-left text-[10px] font-semibold">Désignation</th>
                      <th className="px-3 py-1.5 text-center text-[10px] font-semibold w-14">Unité</th>
                      <th className="px-3 py-1.5 text-right text-[10px] font-semibold w-16">Qté</th>
                      {!sansPrix && !descriptif && (
                        <>
                          <th className="px-3 py-1.5 text-right text-[10px] font-semibold w-24">P.U. HT</th>
                          <th className="px-3 py-1.5 text-right text-[10px] font-semibold w-24">Total HT</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {options.map((opt, oi) => (
                      <tr key={opt.id} className={oi % 2 === 0 ? "bg-teal-50/40" : "bg-white"}>
                        <td className="px-3 py-1.5 text-[10px] text-teal-500 font-mono">Opt.{oi + 1}</td>
                        <td className="px-3 py-1.5 text-xs text-teal-800" style={lineStyle(opt)}><RichText html={opt.designation} /></td>
                        <td className="px-3 py-1.5 text-xs text-center text-slate-500">{opt.unite ?? "—"}</td>
                        <td className="px-3 py-1.5 text-xs text-right text-slate-700">{opt.quantite?.toFixed(2) ?? "—"}</td>
                        {!sansPrix && !descriptif && (
                          <>
                            <td className="px-3 py-1.5 text-xs text-right text-slate-700">{opt.prixUnitaireHT != null ? formatEuros(opt.prixUnitaireHT) : "—"}</td>
                            <td className="px-3 py-1.5 text-xs text-right font-medium text-teal-700">{opt.totalHT != null ? formatEuros(opt.totalHT) : "—"}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!sansPrix && !descriptif && (
                  <div className="flex justify-end mt-2">
                    <div className="flex items-center gap-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-700">
                      <span className="text-xs">Total options HT (non inclus dans le devis)</span>
                      <span className="font-bold">{formatEuros(totalOpt)}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Mentions libres */}
          {!synthese && devis.mentionsLibres && (
            <div className="mb-6 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-xs font-semibold text-slate-500 mb-1">Mentions</p>
              <p className="text-xs text-slate-700 whitespace-pre-wrap">{devis.mentionsLibres}</p>
            </div>
          )}

          {/* Bon pour accord */}
          {!sansPrix && !synthese && !descriptif && (
            <div className="mb-8 rounded-lg border-2 border-[#1E2F6E]/20 bg-slate-50 p-5">
              {devis.signature ? (
                <>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-green-600 text-lg">✅</span>
                    <p className="text-sm font-semibold text-green-700">Devis accepté et signé électroniquement</p>
                  </div>
                  <div className="grid grid-cols-2 gap-8">
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Signataire :</p>
                      <p className="text-sm font-semibold text-slate-700">{devis.signature.nomSignataire}</p>
                      <p className="text-xs text-slate-400 mt-2">Date de signature :</p>
                      <p className="text-sm text-slate-700">
                        {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" }).format(new Date(devis.signature.dateSignature))}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-3 italic">
                        Signature électronique conforme à l'article 1367 du Code civil
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-[#1E2F6E] mb-1 tracking-wide">Lu et approuvé — Bon pour accord</p>
                      <div className="rounded border border-slate-200 bg-white p-2 h-20 flex items-center justify-center">
                        <img
                          src={devis.signature.imageSignature}
                          alt="Signature électronique"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-[#1E2F6E] mb-3">Bon pour accord</p>
                  <p className="text-xs text-slate-500 mb-6">
                    En signant ce devis, le client accepte les conditions générales de vente et autorise {COMPANY.nom} à réaliser les travaux décrits ci-dessus.
                  </p>
                  <div className="grid grid-cols-2 gap-8">
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Fait à :</p>
                      <div className="h-px w-full bg-slate-300 mt-8" />
                      <p className="text-xs text-slate-400 mt-1">Lieu et date</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Lu et approuvé — Bon pour accord — Signature du client :</p>
                      <div className="h-16 w-full rounded border border-dashed border-slate-300 bg-white" />
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Pied de page légal */}
          <div className="border-t border-slate-200 pt-4">
            <div className="flex items-end justify-between gap-4">
              <div className="flex-1">
                <p className="text-[10px] text-slate-400">{COMPANY_LEGAL}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Assurance décennale : {COMPANY.assuranceDecennale} · RC Pro : {COMPANY.assureurRC}
                </p>
              </div>
              <TamponSDAprint />
            </div>
          </div>
        </div>
      </div>

      {/* Annexe — Conditions générales de vente */}
      {!sansPrix && <CGVAnnexe />}

      {/* Paraphes sur chaque page */}
      {showParaphes && (
        <div
          aria-hidden
          className="print:flex hidden items-center justify-between"
          style={{ position: "fixed", bottom: 0, left: 0, right: 0, borderTop: "1px solid #e2e8f0", backgroundColor: "white", padding: "3px 28mm", fontSize: "8px", color: "#94a3b8" }}
        >
          <span>Initiales SDA : _______________</span>
          <span>
            Lu et approuvé — Initiales client :{" "}
            {clientInitiales
              ? <strong style={{ color: "#1E2F6E", fontFamily: "serif", fontSize: "9px" }}>{clientInitiales}</strong>
              : "_______________"}
          </span>
        </div>
      )}

      {/* CSS print */}
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: 0 0 8mm 0;
            @bottom-center {
              content: "Page " counter(page) " / " counter(pages);
              font-size: 8px;
              color: #94a3b8;
              margin-bottom: 2mm;
            }
          }
          /* Page de garde : hauteur = A4 - marge basse = 297mm - 8mm */
          .page-break-after-always {
            min-height: 289mm !important;
            break-after: page;
            page-break-after: always;
          }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          table { border-collapse: collapse; }
          tr { break-inside: avoid; page-break-inside: avoid; }
          thead { display: table-header-group; }
        }
      `}</style>
    </>
  );
}

function SousTotalRow({ montant, niveau, nbCols }: { montant: number; niveau: "chapitre" | "sous_chapitre"; nbCols: number }) {
  return (
    <tr className={niveau === "chapitre" ? "bg-[#1E2F6E]/5" : "bg-slate-50"}>
      <td colSpan={nbCols - 1} className="px-3 py-1.5 text-right text-xs font-semibold text-slate-500 border-t border-slate-300">
        Sous-total {niveau === "chapitre" ? "chapitre" : "sous-chapitre"}
      </td>
      <td className="px-3 py-1.5 text-right text-xs font-bold text-[#1E2F6E] border-t border-slate-300">
        {formatEuros(montant)}
      </td>
    </tr>
  );
}
