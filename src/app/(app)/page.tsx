export const dynamic = "force-dynamic";

import Link from "next/link";
import {
  Building2,
  FileText,
  ReceiptEuro,
  Wallet,
  CalendarClock,
  ClipboardCheck,
  ShieldAlert,
  ShoppingCart,
  Calculator,
  AlertTriangle,
  TrendingUp,
  Clock,
  Users,
  Package,
  ArrowUpRight,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/dal";

function formatEuros(value: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatDateShort(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" }).format(date);
}

export default async function DashboardPage() {
  const user = await getUser();

  const now = new Date();
  const debutMois = new Date(now.getFullYear(), now.getMonth(), 1);
  const debutMoisPrecedent = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const finMoisPrecedent = new Date(now.getFullYear(), now.getMonth(), 0);
  const dans7j = new Date(now.getTime() + 7 * 86400000);
  const isComptable = user?.role === "EXPERT_COMPTABLE";

  const [
    chantiersEnCours,
    devisEnAttente,
    facturesImpayees,
    paiementsMois,
    paiementsMoisPrecedent,
    prochainsEvenements,
    ficheInterventionEnCours,
    ncOuvertes,
    ncCritiques,
    bonsTravauxEnCours,
    etudesDS,
    demandesApproEnAttente,
    // Alertes urgentes
    facturesEnRetard,
    devisExpirantBientot,
    bcConfirmesNonRecus,
    tachesEnRetard,
    retenuesALiberer,
  ] = await Promise.all([
    prisma.chantier.count({ where: { statut: "EN_COURS" } }),
    prisma.devis.count({ where: { statut: "ENVOYE" } }),
    prisma.facture.findMany({
      where: { statut: { in: ["ENVOYEE", "PAYEE_PARTIELLE", "EN_RETARD"] } },
      select: { totalTTC: true, montantPaye: true },
    }),
    prisma.paiement.aggregate({
      where: { date: { gte: debutMois } },
      _sum: { montant: true },
    }),
    prisma.paiement.aggregate({
      where: { date: { gte: debutMoisPrecedent, lte: finMoisPrecedent } },
      _sum: { montant: true },
    }),
    isComptable
      ? Promise.resolve([])
      : prisma.evenement.findMany({
          where: { dateDebut: { gte: now } },
          orderBy: { dateDebut: "asc" },
          take: 5,
          include: { chantier: { select: { id: true, nom: true, reference: true } } },
        }),
    isComptable ? Promise.resolve(0) : prisma.ficheIntervention.count({ where: { statut: { in: ["EN_COURS", "BROUILLON"] } } }),
    isComptable ? Promise.resolve(0) : prisma.ficheNonConformite.count({ where: { statut: { notIn: ["CLOTUREE", "ANNULEE"] } } }),
    isComptable ? Promise.resolve(0) : prisma.ficheNonConformite.count({ where: { statut: { notIn: ["CLOTUREE", "ANNULEE"] }, gravite: "CRITIQUE" } }),
    isComptable ? Promise.resolve(0) : prisma.bonTravaux.count({ where: { statut: { in: ["EN_COURS", "EN_ATTENTE"] } } }),
    isComptable ? Promise.resolve(0) : prisma.etudeDebourse.count(),
    isComptable ? Promise.resolve(0) : prisma.demandeApprovisionnement.count({ where: { statut: { in: ["BROUILLON", "EN_ATTENTE"] } } }),
    // Alertes
    prisma.facture.findMany({
      where: { statut: "EN_RETARD" },
      select: { id: true, numero: true, totalTTC: true, montantPaye: true, dateEcheance: true, client: { select: { nom: true, raisonSociale: true, prenom: true } } },
      orderBy: { dateEcheance: "asc" },
      take: 5,
    }),
    prisma.devis.findMany({
      where: { statut: "ENVOYE", dateValidite: { gte: now, lte: dans7j } },
      select: { id: true, numero: true, totalTTC: true, dateValidite: true, client: { select: { nom: true, prenom: true, raisonSociale: true } } },
      orderBy: { dateValidite: "asc" },
      take: 5,
    }),
    isComptable ? Promise.resolve(0) : prisma.bonCommande.count({
      where: { statut: "CONFIRME", updatedAt: { lte: new Date(now.getTime() - 14 * 86400000) } },
    }),
    isComptable ? Promise.resolve(0) : prisma.tache.count({
      where: { statut: { in: ["A_FAIRE", "EN_COURS"] }, dateEcheance: { lt: now } },
    }).catch(() => 0),
    // Contrats sous-traitance avec retenue de garantie (non annulés)
    prisma.contratSousTraitance.findMany({
      where: { retenueGarantie: { gt: 0 }, statut: { notIn: ["ANNULE", "RESILIE"] } },
      select: { id: true, numero: true, retenueGarantie: true, sousTraitant: { select: { nom: true } }, chantier: { select: { nom: true } } },
      take: 3,
      orderBy: { createdAt: "asc" },
    }).catch(() => []),
  ]);

  const totalImpaye = facturesImpayees.reduce((acc, f) => acc + (f.totalTTC - f.montantPaye), 0);
  const encaisseMois = paiementsMois._sum.montant ?? 0;
  const encaisseMoisPrec = paiementsMoisPrecedent._sum.montant ?? 0;
  const evolutionMensuelle = encaisseMoisPrec > 0 ? ((encaisseMois - encaisseMoisPrec) / encaisseMoisPrec) * 100 : null;

  const nbAlertes = facturesEnRetard.length + devisExpirantBientot.length + retenuesALiberer.length;

  const kpis = [
    { label: "Chantiers en cours", value: chantiersEnCours.toString(), href: "/chantiers?statut=EN_COURS", icon: Building2 },
    { label: "Devis en attente", value: devisEnAttente.toString(), href: "/devis?statut=ENVOYE", icon: FileText },
    { label: "À encaisser", value: formatEuros(totalImpaye), href: "/factures?statut=ENVOYEE", icon: ReceiptEuro },
    { label: "Encaissé ce mois", value: formatEuros(encaisseMois), href: "/finances", icon: Wallet, sub: evolutionMensuelle !== null ? `${evolutionMensuelle >= 0 ? "+" : ""}${evolutionMensuelle.toFixed(0)}% vs mois préc.` : undefined },
  ];

  const clientDisplayName = (c: { nom: string; prenom?: string | null; raisonSociale?: string | null } | null) => {
    if (!c) return "—";
    return c.raisonSociale || (c.prenom ? `${c.prenom} ${c.nom}` : c.nom);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 rounded-xl border border-slate-200 border-l-4 border-l-brand-orange bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="text-xl font-semibold text-brand-navy sm:text-2xl">Activité de SDA Rénovation</h2>
          <p className="mt-1 text-sm capitalize text-slate-500">
            {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isComptable && (
            <Link href="/devis/nouveau" className="inline-flex items-center gap-2 rounded-lg bg-brand-navy px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-blue-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2">
              Nouveau devis <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
          {nbAlertes > 0 && (
            <a href="#alertes-urgentes" className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3.5 py-2.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2">
              <AlertTriangle className="h-4 w-4" />
              {nbAlertes} alerte{nbAlertes > 1 ? "s" : ""}
            </a>
          )}
          {!isComptable && (
            <Link href="/planning" className="inline-flex items-center gap-1 rounded-lg px-3 py-2.5 text-sm font-medium text-brand-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2">
              Planning <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </header>

      {/* KPIs principaux */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              href={kpi.href}
              className="group flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-brand-blue/50 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-600">{kpi.label}</span>
                <Icon className="h-5 w-5 shrink-0 text-brand-blue" aria-hidden="true" />
              </div>
              <div className="flex min-h-8 items-end justify-between gap-2">
                <span className="text-2xl font-semibold tabular-nums text-brand-navy">{kpi.value}</span>
                {kpi.sub && (
                  <span className={`text-xs font-medium tabular-nums ${kpi.sub.startsWith("+") ? "text-emerald-700" : "text-red-700"}`}>
                    {kpi.sub}
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>

      {/* ── ALERTES URGENTES ── */}
      {(facturesEnRetard.length > 0 || devisExpirantBientot.length > 0 || retenuesALiberer.length > 0 || (bcConfirmesNonRecus as number) > 0 || (tachesEnRetard as number) > 0) && (
        <div id="alertes-urgentes" className="scroll-mt-24 rounded-xl border border-red-200 bg-red-50/70 p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-700" />
            <h3 className="font-semibold text-red-900">Alertes urgentes</h3>
          </div>
          <div className="flex flex-col gap-4">

            {/* Factures EN_RETARD */}
            {facturesEnRetard.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-red-800">
                  {facturesEnRetard.length} facture{facturesEnRetard.length > 1 ? "s" : ""} en retard de paiement
                </p>
                <div className="flex flex-col gap-1">
                  {facturesEnRetard.map((f) => (
                    <Link key={f.id} href={`/factures/${f.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-red-100 bg-white px-3 py-2.5 text-sm transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
                      <span className="min-w-0 truncate font-medium text-slate-700">{f.numero} · {clientDisplayName(f.client as Parameters<typeof clientDisplayName>[0])}</span>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-semibold tabular-nums text-red-700">{formatEuros(f.totalTTC - f.montantPaye)}</span>
                        {f.dateEcheance && <span className="text-xs text-slate-500">éch. {formatDateShort(f.dateEcheance)}</span>}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Devis expirant dans 7 jours */}
            {devisExpirantBientot.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-amber-800">
                  {devisExpirantBientot.length} devis expire{devisExpirantBientot.length > 1 ? "nt" : ""} dans moins de 7 jours
                </p>
                <div className="flex flex-col gap-1">
                  {devisExpirantBientot.map((d) => (
                    <Link key={d.id} href={`/devis/${d.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-amber-100 bg-white px-3 py-2.5 text-sm transition-colors hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
                      <span className="min-w-0 truncate font-medium text-slate-700">{d.numero} · {clientDisplayName(d.client as Parameters<typeof clientDisplayName>[0])}</span>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-medium tabular-nums text-slate-700">{formatEuros(d.totalTTC)}</span>
                        {d.dateValidite && <span className="text-xs font-medium text-amber-800">exp. {formatDateShort(d.dateValidite)}</span>}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Retenues à libérer */}
            {retenuesALiberer.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-brand-blue-dark">
                  Retenues de garantie ST à libérer ({retenuesALiberer.length})
                </p>
                <div className="flex flex-col gap-1">
                  {retenuesALiberer.map((r) => (
                    <Link key={r.id} href={`/contrats-sous-traitance/${r.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
                      <span className="min-w-0 truncate font-medium text-slate-700">
                        {r.numero} · {r.sousTraitant?.nom ?? "—"}{r.chantier ? ` — ${r.chantier.nom}` : ""}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-brand-navy">{formatEuros(r.retenueGarantie ?? 0)} retenue</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* BC non reçus */}
            {(bcConfirmesNonRecus as number) > 0 && (
              <Link href="/bons-commande?statut=CONFIRME"
                className="flex items-center gap-3 rounded-lg border border-amber-100 bg-white px-3 py-2.5 text-sm transition-colors hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
                <Package className="h-4 w-4 shrink-0 text-amber-700" />
                <span className="font-medium text-slate-700">{bcConfirmesNonRecus} BC confirmé{(bcConfirmesNonRecus as number) > 1 ? "s" : ""} en attente de réception depuis &gt;14 jours</span>
              </Link>
            )}

            {/* Tâches en retard */}
            {(tachesEnRetard as number) > 0 && (
              <Link href="/taches"
                className="flex items-center gap-3 rounded-lg border border-red-100 bg-white px-3 py-2.5 text-sm transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
                <Clock className="h-4 w-4 shrink-0 text-red-700" />
                <span className="font-medium text-slate-700">{tachesEnRetard} tâche{(tachesEnRetard as number) > 1 ? "s" : ""} en retard</span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* ── ACTIONS RAPIDES ── */}
      {!isComptable && (
        <section>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Actions rapides</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Nouveau devis", href: "/devis/nouveau", icon: FileText },
              { label: "Nouvelle facture", href: "/factures/nouveau", icon: ReceiptEuro },
              { label: "Nouveau chantier", href: "/chantiers/nouveau", icon: Building2 },
              { label: "Nouveau BC", href: "/bons-commande", icon: ShoppingCart },
              { label: "Nouvelle tâche", href: "/taches/nouveau", icon: ClipboardCheck },
              { label: "Nouveau client", href: "/clients/nouveau", icon: Users },
            ].map((action) => (
              <Link
                key={action.label}
                href={action.href}
                className="group flex min-h-24 flex-col items-start justify-between rounded-xl border border-slate-200 bg-white p-4 text-left text-sm font-medium text-slate-700 transition-colors hover:border-brand-blue/50 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
              >
                <span className="flex w-full items-center justify-between">
                  <action.icon className="h-5 w-5 text-brand-blue" aria-hidden="true" />
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition-colors group-hover:text-brand-navy" aria-hidden="true" />
                </span>
                <span>{action.label}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Exploitation & Chantiers ── */}
      {!isComptable && (
        <section>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">
            Exploitation &amp; Chantiers
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Link href="/exploitation/fiches-intervention"
              className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-blue/50 hover:bg-slate-50">
              <div className="mb-3 flex items-center justify-between">
                <ClipboardCheck className="h-5 w-5 text-brand-blue" aria-hidden="true" />
                <span className="text-2xl font-semibold tabular-nums text-brand-navy">{ficheInterventionEnCours}</span>
              </div>
              <p className="text-sm text-slate-600">Interventions en cours</p>
            </Link>

            <Link href="/exploitation/non-conformites"
              className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-blue/50 hover:bg-slate-50">
              <div className="mb-3 flex items-center justify-between">
                <ShieldAlert className={`h-5 w-5 ${ncCritiques > 0 ? "text-red-700" : "text-brand-blue"}`} aria-hidden="true" />
                <span className="text-2xl font-semibold tabular-nums text-brand-navy">{ncOuvertes}</span>
              </div>
              <p className="text-sm text-slate-600">NC ouvertes</p>
              {ncCritiques > 0 && <p className="mt-1 text-xs font-medium text-red-700">{ncCritiques} critique(s)</p>}
            </Link>

            <Link href="/exploitation/bons-travaux"
              className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-blue/50 hover:bg-slate-50">
              <div className="mb-3 flex items-center justify-between">
                <ClipboardCheck className="h-5 w-5 text-brand-blue" aria-hidden="true" />
                <span className="text-2xl font-semibold tabular-nums text-brand-navy">{bonsTravauxEnCours}</span>
              </div>
              <p className="text-sm text-slate-600">Travaux en cours</p>
            </Link>

            <Link href="/exploitation/demandes-appro"
              className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-blue/50 hover:bg-slate-50">
              <div className="mb-3 flex items-center justify-between">
                <ShoppingCart className="h-5 w-5 text-brand-blue" aria-hidden="true" />
                <span className="text-2xl font-semibold tabular-nums text-brand-navy">{demandesApproEnAttente}</span>
              </div>
              <p className="text-sm text-slate-600">Appros en attente</p>
            </Link>

            <Link href="/etude-prix/debourses-secs"
              className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-blue/50 hover:bg-slate-50">
              <div className="mb-3 flex items-center justify-between">
                <Calculator className="h-5 w-5 text-brand-blue" aria-hidden="true" />
                <span className="text-2xl font-semibold tabular-nums text-brand-navy">{etudesDS}</span>
              </div>
              <p className="text-sm text-slate-600">Études déboursés</p>
            </Link>
          </div>
        </section>
      )}

      {/* ── Prochains rendez-vous ── */}
      {!isComptable && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-brand-blue" aria-hidden="true" />
              <h3 className="font-semibold text-brand-navy">Prochains rendez-vous</h3>
            </div>
            <Link href="/planning" className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-brand-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">
              Planning complet
            </Link>
          </div>
          {prochainsEvenements.length === 0 ? (
            <p className="text-sm text-slate-500">Aucun événement à venir</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {prochainsEvenements.map((evt) => (
                <li key={evt.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-700">{evt.titre}</p>
                    {evt.chantier && (
                      <Link href={`/chantiers/${evt.chantier.id}`} className="text-xs text-brand-blue-dark hover:underline">
                        {evt.chantier.reference} — {evt.chantier.nom}
                      </Link>
                    )}
                  </div>
                  <time className="shrink-0 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium tabular-nums text-slate-700">
                    {formatDate(evt.dateDebut)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ── Performance mensuelle ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link href="/factures?statut=EN_RETARD"
          className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50/40">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50">
            <TrendingUp className="h-5 w-5 text-red-700" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-600">Factures en retard</p>
            <p className="text-lg font-semibold tabular-nums text-red-700">{facturesEnRetard.length}</p>
          </div>
        </Link>
        <Link href="/rh"
          className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-blue/40 hover:bg-slate-50">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100">
            <Users className="h-5 w-5 text-brand-blue" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-600">Ressources humaines</p>
            <p className="text-sm font-medium text-brand-navy">Gérer l&apos;équipe</p>
          </div>
        </Link>
        <Link href="/comptabilite/rapprochement"
          className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-brand-blue/40 hover:bg-slate-50">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100">
            <Wallet className="h-5 w-5 text-brand-blue" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-600">Rapprochement bancaire</p>
            <p className="text-sm font-medium text-brand-navy">Vérifier les comptes</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
